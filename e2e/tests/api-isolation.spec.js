// Release checklist step 3: RLS checked through the REST API directly, with each
// user's own token, in both directions. Also covers part of step 1 (anonymous access).
import {test, expect} from '@playwright/test';
import {env} from '../helpers/supabase.js';
import {signInApi, rest} from '../helpers/supabase.js';
import {runId} from '../helpers/app.js';

const fixture = (owner, run) => {
  const id = crypto.randomUUID();
  const payload = {id, name: `${run} ${owner.label} fixture`, type: 'bank', usable: true, openingBalance: 123.45};
  return {id, user_id: owner.id, kind: 'accounts', payload};
};

test.describe('database API keeps users apart', () => {
  let A, B;
  test.beforeAll(async () => {
    A = await signInApi(env.users.A);
    B = await signInApi(env.users.B);
  });

  test('anonymous requests read no rows', async () => {
    const res = await rest.anonSelect();
    // database.sql revokes anon access, so 401/403 is expected. An empty list
    // would also mean no exposure; any row at all is a failure.
    if (res.ok) expect(res.body).toEqual([]);
    else expect([401, 403]).toContain(res.status);
  });

  for (const [ownerKey, otherKey] of [['A', 'B'], ['B', 'A']]) {
    test(`${otherKey} cannot read, create, change or delete ${ownerKey}'s records`, async () => {
      const owner = ownerKey === 'A' ? A : B;
      const other = ownerKey === 'A' ? B : A;
      const run = runId();
      const row = fixture(owner, run);

      // Owner creates its own record: proves the token and policies work at all.
      const created = await rest.insert(owner, [row]);
      expect(created.status, JSON.stringify(created.body)).toBe(201);
      const original = (await rest.select(owner, `id=eq.${row.id}`)).body[0];
      expect(original.payload.name).toBe(row.payload.name);

      try {
        // SELECT targeting the owner's record ID and user_id returns nothing.
        const byId = await rest.select(other, `id=eq.${row.id}`);
        expect(byId.status).toBe(200);
        expect(byId.body).toEqual([]);
        const byOwner = await rest.select(other, `user_id=eq.${owner.id}`);
        expect(byOwner.body).toEqual([]);
        const everything = await rest.select(other);
        expect(everything.body.filter(r => r.user_id !== other.id)).toEqual([]);

        // INSERT claiming the owner's user_id fails.
        const forged = fixture(owner, run);
        const insertAsOwner = await rest.insert(other, [forged]);
        expect(insertAsOwner.ok, `insert returned ${insertAsOwner.status}`).toBe(false);
        expect((await rest.select(owner, `id=eq.${forged.id}`)).body).toEqual([]);

        // The app's own upsert path (on_conflict=id) aimed at the owner's ID,
        // once as the other user and once claiming the owner's user_id.
        // GUESS: Postgres rejects ON CONFLICT DO UPDATE on a row the caller's UPDATE
        // policy hides, so we expect an error rather than a silent no-op.
        for (const user_id of [other.id, owner.id]) {
          const hijack = await rest.upsert(other, [{id: row.id, user_id, kind: 'accounts', payload: {...row.payload, name: 'hijacked'}}]);
          expect(hijack.ok, `upsert with user_id=${user_id === owner.id ? 'owner' : 'other'} returned ${hijack.status}`).toBe(false);
        }

        // UPDATE and DELETE affect zero rows or fail.
        const patch = await rest.update(other, row.id, {payload: {...row.payload, name: 'changed by other user'}});
        if (patch.ok) expect(patch.body).toEqual([]);
        const steal = await rest.update(other, row.id, {user_id: other.id});
        if (steal.ok) expect(steal.body).toEqual([]);
        const del = await rest.remove(other, `id=eq.${row.id}`);
        if (del.ok) expect(del.body).toEqual([]);

        // From the owner's side, the record is unchanged.
        const after = (await rest.select(owner, `id=eq.${row.id}`)).body;
        expect(after).toHaveLength(1);
        expect(after[0].user_id).toBe(owner.id);
        expect(after[0].payload).toEqual(original.payload);
        expect(after[0].updated_at).toBe(original.updated_at);
      } finally {
        await rest.remove(owner, `id=eq.${row.id}`);
      }
    });
  }

  test('Content-Range count only counts the caller\'s rows', async () => {
    // The app trusts exact counts for pagination (fetchCloudRecords).
    const run = runId();
    const rowA = fixture(A, run);
    expect((await rest.insert(A, [rowA])).status).toBe(201);
    try {
      const res = await fetch(`${env.url}/rest/v1/finance_records?select=id&limit=1`, {
        headers: {apikey: env.key, Authorization: 'Bearer ' + B.token, Prefer: 'count=exact'},
      });
      expect(res.ok).toBe(true);
      const total = Number(String(res.headers.get('content-range')).split('/')[1]);
      const own = (await rest.select(B, `user_id=eq.${B.id}`)).body.length;
      expect(total).toBe(own);
    } finally {
      await rest.remove(A, `id=eq.${rowA.id}`);
    }
  });
});
