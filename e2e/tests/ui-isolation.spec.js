// Release checklist steps 2 and 7: two users in separate browsers see only their
// own records, and switching accounts in one browser leaves nothing behind.
import {test, expect} from '@playwright/test';
import {env} from '../helpers/supabase.js';
import {signInApi, accountsNamed} from '../helpers/supabase.js';
import {acceptDialogs, addAccountUi, goTo, runId, signInUi, signOutUi, waitForCloudSynced} from '../helpers/app.js';

test.describe('each user sees only their own workspace', () => {
  test('A and B in separate browsers never see each other\'s records', async ({browser}) => {
    const run = runId();
    const nameA = `${run} A bank`, nameB = `${run} B bank`;
    const ctxA = await browser.newContext(), ctxB = await browser.newContext();
    const pageA = await ctxA.newPage(), pageB = await ctxB.newPage();
    try {
      await signInUi(pageA, env.users.A);
      await addAccountUi(pageA, nameA);
      await waitForCloudSynced(pageA);

      // B starts empty of A's data even though A's record is already in the cloud.
      await signInUi(pageB, env.users.B);
      const A = await signInApi(env.users.A);
      expect(await accountsNamed(A, nameA)).toHaveLength(1);
      await goTo(pageB, 'accounts');
      await expect(pageB.locator('#app')).not.toContainText(nameA);

      await addAccountUi(pageB, nameB);
      await waitForCloudSynced(pageB);

      // Reload both so each view comes from a fresh cloud read, not memory.
      for (const page of [pageA, pageB]) {
        await page.reload();
        await waitForCloudSynced(page);
        await goTo(page, 'accounts');
      }
      await expect(pageA.locator('#app')).toContainText(nameA);
      await expect(pageA.locator('#app')).not.toContainText(nameB);
      await expect(pageB.locator('#app')).toContainText(nameB);
      await expect(pageB.locator('#app')).not.toContainText(nameA);
    } finally {
      await ctxA.close();
      await ctxB.close();
    }
  });

  test('signing out and in as another user in the same browser shows no previous records', async ({page}) => {
    acceptDialogs(page);
    const run = runId();
    const nameA = `${run} A switch`;
    const A = await signInApi(env.users.A);

    await signInUi(page, env.users.A);
    await addAccountUi(page, nameA);
    await waitForCloudSynced(page);
    await signOutUi(page);

    // Nothing of A's is left in this browser's storage after sign-out.
    const leftovers = await page.evaluate(id => Object.keys(localStorage).filter(k => k.includes(id)), A.id);
    expect(leftovers).toEqual([]);
    await expect(page.locator('#app')).not.toContainText(nameA);

    await signInUi(page, env.users.B);
    for (const view of ['overview', 'accounts', 'transactions']) {
      await goTo(page, view);
      await expect(page.locator('#app')).not.toContainText(nameA);
    }
  });
});
