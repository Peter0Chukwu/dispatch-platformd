import { expect, test } from 'playwright/test';

/**
 * THE RIDER'S CASH-COMMISSION SCREEN
 *
 * A five-second browser check to prove the screen the riders were promised
 * actually exists and renders: the debt, the way to clear it, and the statement of
 * cash jobs. The money rules themselves (offsetting, the automatic pause, the
 * ledger) are proved in `backend/test/cash-commission.e2e.spec.ts`, which can point
 * a clock two weeks into the future — something a browser test cannot.
 *
 * Prerequisites: API on :4000, web on :5173, demo rider seeded
 * (`node scripts/seed-demo-phase4.mjs`).
 */

const WEB = process.env.WEB_URL ?? 'http://127.0.0.1:5173';
const RIDER = { email: 'demo.rider@dispatch.test', password: 'Rider@12345' };

test('the rider sees what he owes the company for cash jobs', async ({ page }) => {
  await page.goto(`${WEB}/login?portal=rider`, { waitUntil: 'networkidle' });
  await page.getByLabel(/email/i).fill(RIDER.email);
  await page.getByLabel(/^password$/i).fill(RIDER.password);
  await page.getByRole('button', { name: /sign in/i }).click();
  await page.waitForURL('**/rider', { timeout: 30_000 });

  // The nav entry is how a rider finds it without knowing the URL.
  await page.getByRole('link', { name: 'Cash owed' }).first().click();
  await page.waitForURL('**/rider/cash', { timeout: 30_000 });

  await expect(page.getByRole('heading', { name: 'Cash commission' })).toBeVisible();
  await expect(page.getByText('You owe')).toBeVisible();
  await expect(page.getByText('How to clear it')).toBeVisible();
  await expect(page.getByRole('button', { name: /enter reference/i })).toBeVisible();
  // Whether or not he owes anything today, the statement of cash jobs is on screen.
  await expect(page.getByText(/Cash jobs/i)).toBeVisible();

  /*
   * The figures rendered here came from `/rider/cash` — the screen has no fixtures
   * and no hardcoded money, so a formatted naira amount is proof the endpoint
   * answered for this rider.
   */
  await expect(page.getByText(/₦/).first()).toBeVisible();
  await expect(page.getByText('Cleared to date')).toBeVisible();

  await page.screenshot({ path: 'test-results/cash-owed-screen.png', fullPage: true });
});
