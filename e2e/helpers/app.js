// Drives the real WealthFlow UI. Selectors come from app.js markup.
import {expect} from '@playwright/test';

export const runId = () => `e2e-${Date.now().toString(36)}`;

export function syncChip(page) {
  return page.locator('.sync-chip');
}

export async function waitForCloudSynced(page) {
  await expect(syncChip(page)).toHaveText(/Cloud synced/);
}

/** Queue length the app keeps in localStorage for the signed-in user. */
export async function pendingQueue(page, userId) {
  return page.evaluate(id => JSON.parse(localStorage.getItem('wealthflow_private_queue_v5_' + id) || '[]').length, userId);
}

export function acceptDialogs(page) {
  // signOut() and duplicate checks use confirm().
  page.on('dialog', dialog => dialog.accept());
}

export async function signInUi(page, user) {
  await page.goto('/');
  await expect(page.locator('#auth-form')).toBeVisible();
  await page.locator('#auth-email').fill(user.email);
  await page.locator('#auth-password').fill(user.password);
  await page.locator('#auth-submit').click();
  await waitForCloudSynced(page);
}

export async function signOutUi(page) {
  await page.locator('[data-nav="settings"]').first().click();
  await page.locator('[data-action="sign-out"]').click();
  await expect(page.locator('#auth-form')).toBeVisible();
}

export async function goTo(page, view) {
  await page.locator(`[data-nav="${view}"]`).first().click();
}

export async function addAccountUi(page, name, openingBalance = 100) {
  await goTo(page, 'accounts');
  await page.locator('[data-action="new-account"]').first().click();
  const form = page.locator('#entry-form');
  await form.locator('[name="name"]').fill(name);
  await form.locator('[name="openingBalance"]').fill(String(openingBalance));
  await form.getByRole('button', {name: 'Save record'}).click();
  await expect(form).toBeHidden();
}

/** Uses the Overview quick entry form; the note is the marker the tests look for. */
export async function addQuickExpense(page, {amount, note}) {
  await goTo(page, 'overview');
  const form = page.locator('#quick-form');
  await form.locator('#quick-amount').fill(String(amount));
  await form.locator('#quick-note').fill(note);
  await form.getByRole('button', {name: /Save entry/}).click();
}
