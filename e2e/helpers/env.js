import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const envFile = path.join(here, '..', '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

// The live site's project. The suite deletes every row of its test users, so it
// must never point here.
const PRODUCTION_REFS = ['rjzdsxcljxfspfqpvpxl'];

function required(name) {
  const value = String(process.env[name] || '').trim();
  if (!value) throw new Error(`Missing ${name}. Copy e2e/.env.example to e2e/.env and fill it in.`);
  return value;
}

export function testEnv() {
  const url = required('WF_TEST_SUPABASE_URL').replace(/\/+$/, '');
  const key = required('WF_TEST_SUPABASE_KEY');
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url)) {
    // app.js only accepts *.supabase.co project URLs (cloudReady), so a local
    // `supabase start` stack cannot be used without changing the app.
    throw new Error('WF_TEST_SUPABASE_URL must be a https://<ref>.supabase.co project URL.');
  }
  if (PRODUCTION_REFS.some(ref => url.includes(ref))) {
    throw new Error('WF_TEST_SUPABASE_URL points at the production project. Use a separate test project.');
  }
  if (/service_role|sb_secret_/i.test(key)) {
    throw new Error('WF_TEST_SUPABASE_KEY must be the public publishable/anon key, never a secret key.');
  }
  const users = {
    A: {label: 'A', email: required('WF_TEST_USER_A_EMAIL'), password: required('WF_TEST_USER_A_PASSWORD')},
    B: {label: 'B', email: required('WF_TEST_USER_B_EMAIL'), password: required('WF_TEST_USER_B_PASSWORD')},
  };
  if (users.A.email.toLowerCase() === users.B.email.toLowerCase()) {
    throw new Error('Users A and B must be different accounts.');
  }
  return {url, key, users, port: Number(process.env.WF_E2E_PORT || 4173)};
}
