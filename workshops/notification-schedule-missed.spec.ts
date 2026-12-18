// notification-schedule-missed.spec.ts — the Notification dialog's saved table (ah-notification), opened from
// /newusersprofile: a scheduled notification the 5-minute job left unsent is marked "Missed" (operator 2026-12-18,
// plan starlabs-angular specs/plans/2026-12-18-scheduled-notifications.md).
//
// Hooks: `ahn-*` (ah-notification.component.html), plus the new users screen's `new-*` to open the dialog. Its own
// file: the hub-ahead guard skips a whole file on app branches without `ahn-schedule-missed` / `ahn-table-filter`.
//
// THE RULE UNDER TEST
//   · The cloud function sends a scheduled notification at the first run after its time and catches up to 30 minutes
//     late; anything later stays unsent. The table marks a row "Missed — was due …" when it is still scheduled, not
//     sent, and more than 30 minutes past its time. The job itself (onSchedule) does not run in the emulator; it has
//     its own unit test in the cloud function repo.
import { test, expect, Page } from '@playwright/test';
import { wsAddNames, installWshopStubs, loginAsWshopAdmin } from './support/wshop';
import { attachConsoleGuard, assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';
import { db } from '../queue/support/firestore-admin';

const RUN = process.env.WSHOP_RUNID || 'wshop';
const USERS_ROW = 'table.users-table tr.mat-mdc-row, table.users-table tr[mat-row]';
const SAVED_ROW = 'mat-dialog-container tr.mat-mdc-row, mat-dialog-container tr[mat-row]';
const TAG = `WNS ${RUN}`;   // every seeded title starts with this, so the table filter shows exactly these rows
const HOUR = 60 * 60 * 1000;

// Seeded saved notifications, times relative to the seeding moment. Only `overdue` must be marked.
const IDS = ['overdue', 'recent', 'future', 'sent', 'off'].map(name => `${RUN}_wns_${name}`);
function seedDocs(now: number): Record<string, Record<string, unknown>> {
  return {
    [IDS[0]]: { title: `${TAG} overdue`, schedule: true, sent: false, scheduledat: new Date(now - 2 * HOUR) },
    [IDS[1]]: { title: `${TAG} recent`, schedule: true, sent: false, scheduledat: new Date(now - 10 * 60 * 1000) },
    [IDS[2]]: { title: `${TAG} future`, schedule: true, sent: false, scheduledat: new Date(now + 24 * HOUR) },
    [IDS[3]]: { title: `${TAG} sent`, schedule: false, sent: true, scheduledat: new Date(now - 2 * HOUR) },
    [IDS[4]]: { title: `${TAG} off`, schedule: false, sent: false, scheduledat: new Date(now - 2 * HOUR) },
  };
}

async function seed(): Promise<void> {
  const col = (db() as any).collection('savednotifications');
  for (const [id, over] of Object.entries(seedDocs(Date.now()))) {
    await col.doc(id).set({
      broadcastname: '', subtitle: '', message: 'Seeded by the scheduled-missed spec.', landingpage: '',
      sticky: false, logged: true, receivingapp: 'breakthroughsapp', profiles: [`${RUN}_nu_a`],
      created: new Date(), ...over,
    });
  }
}

async function unseed(): Promise<void> {
  const col = (db() as any).collection('savednotifications');
  for (const id of IDS) await col.doc(id).delete();
}

/** Ticks one person on the new users screen and opens the Notification dialog for them. */
async function openDialog(page: Page): Promise<void> {
  await page.goto('/newusersprofile', { waitUntil: 'domcontentloaded' });
  const row = page.locator(USERS_ROW).filter({ hasText: wsAddNames.nuAlpha });
  await expect(row, 'the table must render').toHaveCount(1, { timeout: 30_000 });
  await row.getByTestId('new-change-selection-24').locator('input').click();
  await page.getByTestId('new-toggle-comm-31').click();
  await page.getByTestId('new-send-notificationin-breakthrough-34').click();
  await expect(page.getByTestId('ahn-apps'), 'the Notification dialog opens').toBeVisible({ timeout: 30_000 });
}

test.describe('Notification dialog — missed scheduled notifications', () => {
  let guard: ConsoleGuard;
  test.beforeAll(() => seed());
  test.afterAll(() => unseed());
  test.beforeEach(async ({ page }) => {
    guard = attachConsoleGuard(page);
    await installWshopStubs(page);
    await loginAsWshopAdmin(page);
  });
  test.afterEach(() => assertNoFatal(guard, 'notification schedule missed: no fatal console errors / pageerrors'));

  test('WNS-01 only a scheduled, unsent row more than 30 minutes overdue is marked Missed', async ({ page }) => {
    await openDialog(page);
    const filter = page.getByTestId('ahn-table-filter');
    await filter.fill(TAG);
    await filter.press('End');   // the table filters on keyup
    const rows = page.locator(SAVED_ROW);
    await expect(rows, 'WNS-01: the five seeded rows').toHaveCount(5, { timeout: 30_000 });

    const overdue = rows.filter({ hasText: `${TAG} overdue` });
    await expect(overdue.getByTestId('ahn-schedule-missed'), 'WNS-01: 2 h overdue is marked')
      .toHaveText(/^Missed — was due \d{1,2} [A-Z][a-z]{2}, \d{1,2}:\d{2} [AP]M$/);

    // [NEGATIVE CONTROL] the job can still send it (10 min), it is not due yet, it was sent, or it was turned off.
    for (const name of ['recent', 'future', 'sent', 'off']) {
      await expect(rows.filter({ hasText: `${TAG} ${name}` }).getByTestId('ahn-schedule-missed'), `WNS-01: ${name} is not marked`)
        .toHaveCount(0);
    }
    await expect(page.getByTestId('ahn-schedule-missed'), 'WNS-01: exactly one Missed mark').toHaveCount(1);
  });
});
