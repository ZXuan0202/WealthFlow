// Direct calls to the Supabase Auth and REST (PostgREST) APIs, using only the
// public key and each test user's own access token, exactly as a browser could.
import {testEnv} from './env.js';

const env = testEnv();
const TABLE = '/rest/v1/finance_records';

async function call(path, {token, method = 'GET', headers = {}, body} = {}) {
  const res = await fetch(env.url + path, {
    method,
    headers: {
      apikey: env.key,
      'Content-Type': 'application/json',
      ...(token ? {Authorization: 'Bearer ' + token} : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return {status: res.status, ok: res.ok, body: json, headers: res.headers};
}

export async function signInApi(user) {
  const res = await call('/auth/v1/token?grant_type=password', {
    method: 'POST',
    body: {email: user.email, password: user.password},
  });
  if (!res.ok || !res.body?.access_token) {
    throw new Error(`Could not sign in test user ${user.label} (${res.status}). Is the user created and email-confirmed?`);
  }
  return {...user, token: res.body.access_token, id: res.body.user.id};
}

export const rest = {
  /** Rows visible to the token, optionally filtered with PostgREST query params. */
  select: (session, query = '') =>
    call(`${TABLE}?select=id,user_id,kind,payload,updated_at${query ? '&' + query : ''}`, {token: session?.token}),
  insert: (session, rows) =>
    call(TABLE, {token: session.token, method: 'POST', headers: {Prefer: 'return=representation'}, body: rows}),
  /** The same upsert the app sends from flushQueue. */
  upsert: (session, rows) =>
    call(`${TABLE}?on_conflict=id`, {
      token: session.token, method: 'POST',
      headers: {Prefer: 'resolution=merge-duplicates,return=representation'}, body: rows,
    }),
  update: (session, id, patch) =>
    call(`${TABLE}?id=eq.${encodeURIComponent(id)}`, {
      token: session.token, method: 'PATCH', headers: {Prefer: 'return=representation'}, body: patch,
    }),
  remove: (session, query) =>
    call(`${TABLE}?${query}`, {token: session.token, method: 'DELETE', headers: {Prefer: 'return=representation'}}),
  anonSelect: () => call(`${TABLE}?select=id,user_id&limit=5`),
};

/** Deletes every row the user owns. Only for the disposable test users. */
export async function wipeOwnRows(session) {
  const res = await rest.remove(session, `user_id=eq.${session.id}`);
  if (!res.ok) throw new Error(`Cleanup for user ${session.label} failed (${res.status}): ${JSON.stringify(res.body)}`);
  return res.body?.length || 0;
}

/** Transactions whose note equals the marker, as the owner sees them in the cloud. */
export async function transactionsWithNote(session, note) {
  const res = await rest.select(session, `kind=eq.transactions&payload->>note=eq.${encodeURIComponent(note)}`);
  if (!res.ok) throw new Error(`Lookup failed (${res.status}): ${JSON.stringify(res.body)}`);
  return res.body;
}

export async function accountsNamed(session, name) {
  const res = await rest.select(session, `kind=eq.accounts&payload->>name=eq.${encodeURIComponent(name)}`);
  if (!res.ok) throw new Error(`Lookup failed (${res.status}): ${JSON.stringify(res.body)}`);
  return res.body;
}

export {env};
