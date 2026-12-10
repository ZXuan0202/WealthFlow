// Release checklist step 6: a slow cloud read must not drop a new entry, and an
// entry made offline is saved exactly once after reconnecting.
import {test, expect} from '@playwright/test';
import {env} from '../helpers/supabase.js';
import {signInApi, transactionsWithNote} from '../helpers/supabase.js';
import {acceptDialogs, addAccountUi, addQuickExpense, goTo, pendingQueue, runId, signInUi, syncChip, waitForCloudSynced} from '../helpers/app.js';

test.describe('offline and slow-network sync', () => {
  let A;
  test.beforeAll(async () => { A = await signInApi(env.users.A); });

  test('entry made offline is saved exactly once after reconnecting', async ({page, context}) => {
    acceptDialogs(page);
    const run = runId();
    const note = `${run} offline lunch`;
    await signInUi(page, env.users.A);
    await addAccountUi(page, `${run} wallet`);
    await waitForCloudSynced(page);

    await context.setOffline(true);
    await expect(syncChip(page)).toHaveText(/Sync needs attention|Sync pending/);
    await addQuickExpense(page, {amount: 12.34, note});

    // Kept locally and queued, not in the cloud yet.
    await goTo(page, 'transactions');
    await expect(page.locator('#app')).toContainText(note);
    await expect.poll(() => pendingQueue(page, A.id)).toBe(1);
    expect(await transactionsWithNote(A, note)).toHaveLength(0);

    // "Sync now" after a failed request keeps the saved copy and the queue.
    await goTo(page, 'settings');
    await page.locator('[data-action="sync-now"]').click();
    await expect(page.locator('#toast-root')).toContainText('Unable to sync');
    expect(await pendingQueue(page, A.id)).toBe(1);

    await context.setOffline(false);
    // The app's 'online' listener starts the sync; Sync now is the user's fallback.
    await waitForCloudSynced(page);
    expect(await pendingQueue(page, A.id)).toBe(0);
    await expect.poll(async () => (await transactionsWithNote(A, note)).length).toBe(1);

    // Still exactly one after a reload and another full read.
    await page.reload();
    await waitForCloudSynced(page);
    await goTo(page, 'transactions');
    await expect(page.locator('#app tr', {hasText: note})).toHaveCount(1);
    expect(await transactionsWithNote(A, note)).toHaveLength(1);
  });

  test('entry saved during a slow cloud read stays visible and syncs once', async ({page}) => {
    acceptDialogs(page);
    const run = runId();
    const first = `${run} first`, during = `${run} during slow read`;
    await signInUi(page, env.users.A);
    await addAccountUi(page, `${run} bank`);
    await waitForCloudSynced(page);

    // Hold the next cloud read until the second entry has been saved.
    let readStarted, releaseRead;
    const started = new Promise(r => { readStarted = r; });
    const release = new Promise(r => { releaseRead = r; });
    let held = false;
    await page.route(`${env.url}/rest/v1/finance_records?*`, async route => {
      if (route.request().method() === 'GET' && !held) {
        held = true;
        readStarted();
        await release;
      }
      await route.continue();
    });

    await addQuickExpense(page, {amount: 5.5, note: first});
    await started;
    await addQuickExpense(page, {amount: 7.25, note: during});
    releaseRead();

    await waitForCloudSynced(page);
    await page.unroute(`${env.url}/rest/v1/finance_records?*`);
    await goTo(page, 'transactions');
    for (const note of [first, during]) {
      await expect(page.locator('#app tr', {hasText: note})).toHaveCount(1);
      await expect.poll(async () => (await transactionsWithNote(A, note)).length).toBe(1);
    }
  });
});
