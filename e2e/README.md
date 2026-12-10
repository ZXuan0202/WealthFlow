# WealthFlow browser and database-API tests

Playwright tests that sign two disposable users into the real app and call the
Supabase REST API with each user's own token. They automate parts of the
live checks in [`wealthflow-app/RELEASE-V5.2.md`](../wealthflow-app/RELEASE-V5.2.md).
They do **not** replace running `SECURITY-CHECK.sql`, which needs the SQL editor.

| File | Release step | What it checks |
| --- | --- | --- |
| `tests/api-isolation.spec.js` | 1 (anon part), 3 | Anonymous reads get nothing. In both directions, the other user's SELECT by ID or user_id returns no rows; INSERT with the owner's `user_id` fails; the app's own upsert (`on_conflict=id`) aimed at the owner's ID fails; UPDATE and DELETE affect zero rows; the owner's record is unchanged afterwards. `Content-Range` counts only the caller's rows. |
| `tests/ui-isolation.spec.js` | 2, 7 | A and B in separate browsers each see only their own account. Signing out removes A's local copy and signing in as B in the same browser shows none of A's records. |
| `tests/offline-sync.spec.js` | 6 | An entry made offline is kept and queued, "Sync now" while offline keeps it, and after reconnecting it is saved exactly once. An entry saved while a cloud read is held open stays visible and is saved once. |

Not covered yet: email confirmation and password reset (step 4), the 1,000+ record
load (step 5), live security headers (step 8), phones and the installed PWA update (step 9).

## One-time setup

1. Create a **separate** Supabase project for testing. Never point this at the live
   project: every run deletes all rows owned by the two test users, and the suite
   refuses to start if the URL is the production project.
2. Run `wealthflow-app/database.sql` in the test project's SQL editor, then run
   `SECURITY-CHECK.sql` there too.
3. Create two users in the test project (Authentication → Users → Add user, with
   "Auto confirm" on). Use them for nothing else.
4. Copy `.env.example` to `.env` (git-ignored) and fill in the test project URL, its
   **publishable** key and the two users' credentials. Never use a secret or
   `service_role` key.

## Run

Requires Node.js 22 or later.

```sh
cd e2e
npm ci
npx playwright install chromium   # first time only
npm test
```

`serve.js` serves `wealthflow-app/` on port 4173 and replaces `cloud-config.js` with
the test project's settings, so the committed production config is never used or
changed. The HTML report is written to `playwright-report/`.

Each run signs in about 10 times. Supabase rate-limits password sign-ins per IP, so
back-to-back runs may hit that limit.
