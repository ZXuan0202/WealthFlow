import {testEnv} from './helpers/env.js';
import {signInApi, wipeOwnRows} from './helpers/supabase.js';

// Start every run from two empty workspaces.
export default async function globalSetup() {
  const {users} = testEnv();
  for (const user of [users.A, users.B]) {
    const session = await signInApi(user);
    const removed = await wipeOwnRows(session);
    console.log(`Test user ${user.label}: removed ${removed} leftover row(s).`);
  }
}
