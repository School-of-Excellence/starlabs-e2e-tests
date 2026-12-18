// notification-app-checkboxes.spec.ts — the Notification dialog (ah-notification), opened from /newusersprofile:
// "Choose the apps to send the notification to" as checkboxes (operator 2026-12-18).
//
// Hooks: `ahn-*` (ah-notification.component.html), plus the new users screen's `new-*` to open it. Its own file: the
// hub-ahead guard (scripts/readiness/landed-specs.cjs) skips a whole file on app branches without the `ahn-*` hooks.
// The workshops suite owns this dialog too (suites-manifest appPaths), so no other suite is touched.
//
// THE RULES UNDER TEST
//   · Three checkboxes (Breakthroughs, EiFlix, Solar Voice), no "All"; Breakthroughs alone is ticked by default.
//   · With no app ticked, the dialog says so and Send is disabled.
//   · The choice reaches notificationrecord.receivingapp as ONE text value: one app -> that app, all three -> 'all',
//     two -> joined by a comma in that order (the cloud function notifyMobileApp reads the same forms).
import { test, expect, Page } from '@playwright/test';
import { wsAddNames, installWshopStubs, loginAsWshopAdmin } from './support/wshop';
import { attachConsoleGuard, assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';
import { db, queryWhere } from '../queue/support/firestore-admin';

const RUN = process.env.WSHOP_RUNID || 'wshop';
const ROW = 'table.users-table tr.mat-mdc-row, table.users-table tr[mat-row]';
const TITLES = [`WNA two apps ${RUN}`, `WNA all apps ${RUN}`, `WNA default app ${RUN}`];

async function clearRecords(): Promise<void> {
  for (const title of TITLES) {
    for (const r of await queryWhere('notificationrecord', [['title', '==', title]])) {
      await (db() as any).collection('notificationrecord').doc(r.id).delete();
    }
  }
}

/** The stored receivingapp of the one record sent with `title`. */
async function receivingAppOf(title: string): Promise<unknown> {
  const recs = await queryWhere('notificationrecord', [['title', '==', title]]);
  return recs.length === 1 ? (recs[0] as any).receivingapp : `${recs.length} records`;
}

/** Ticks one person on the new users screen and opens the Notification dialog for them. */
async function openDialog(page: Page): Promise<void> {
  await page.goto('/newusersprofile', { waitUntil: 'domcontentloaded' });
  const row = page.locator(ROW).filter({ hasText: wsAddNames.nuAlpha });
  await expect(row, 'the table must render').toHaveCount(1, { timeout: 30_000 });
  await row.getByTestId('new-change-selection-24').locator('input').click();
  await page.getByTestId('new-toggle-comm-31').click();
  await page.getByTestId('new-send-notificationin-breakthrough-34').click();
  await expect(page.getByTestId('ahn-apps'), 'the Notification dialog opens').toBeVisible({ timeout: 30_000 });
}

/** The three app checkboxes (the hook is on the checkbox laid over each app card since the 2026-12-18 redesign;
 *  literal hook ids: the readiness scanner skips built ones). */
const boxes = (page: Page) => ({
  breakthroughs: page.getByTestId('ahn-app-breakthroughs'),
  eiflix: page.getByTestId('ahn-app-eiflix'),
  solarvoice: page.getByTestId('ahn-app-solarvoice'),
});
const box = (page: Page, app: 'breakthroughs' | 'eiflix' | 'solarvoice') => boxes(page)[app];

async function write(page: Page, title: string): Promise<void> {
  await page.getByTestId('ahn-title').fill(title);
  await page.getByTestId('ahn-message').fill('Sent by the notification app checkboxes spec.');
}

async function sendAndWait(page: Page, title: string, want: string, label: string): Promise<void> {
  await expect(page.getByTestId('ahn-send-now')).toBeEnabled();
  await page.getByTestId('ahn-send-now').click();
  await expect(page.getByTestId('ahn-apps'), `${label}: the dialog closes`).toHaveCount(0, { timeout: 30_000 });
  await expect.poll(() => receivingAppOf(title), { message: `${label}: notificationrecord.receivingapp`, timeout: 30_000 })
    .toBe(want);
}

test.describe('Notification dialog — apps as checkboxes', () => {
  let guard: ConsoleGuard;
  test.beforeAll(() => clearRecords());
  test.afterAll(() => clearRecords());
  test.beforeEach(async ({ page }) => {
    guard = attachConsoleGuard(page);
    page.on('dialog', d => d.accept());   // the screen's "A&H Update sent to App user N" alert
    await installWshopStubs(page);
    await loginAsWshopAdmin(page);
  });
  test.afterEach(() => assertNoFatal(guard, 'notification app checkboxes: no fatal console errors / pageerrors'));

  test('WNA-01 three boxes, Breakthroughs by default, none ticked is refused, two apps are stored joined', async ({ page }) => {
    await openDialog(page);
    // [NEGATIVE CONTROL] no "All" any more: exactly the three apps.
    await expect(page.getByTestId('ahn-apps').locator('.ahn-app-name'), 'WNA-01: three apps, no All')
      .toHaveText(['Breakthroughs', 'EiFlix', 'Solar Voice']);
    await expect(box(page, 'breakthroughs'), 'WNA-01: Breakthroughs ticked by default').toBeChecked();
    await expect(box(page, 'eiflix')).not.toBeChecked();
    await expect(box(page, 'solarvoice')).not.toBeChecked();
    await expect(page.getByTestId('ahn-apps-error')).toHaveCount(0);

    await write(page, TITLES[0]);
    await expect(page.getByTestId('ahn-send-now')).toBeEnabled();
    await box(page, 'breakthroughs').click();
    await expect(page.getByTestId('ahn-apps-error'), 'WNA-01: no app, no send').toHaveText('Choose at least one app.');
    await expect(page.getByTestId('ahn-send-now')).toBeDisabled();

    await box(page, 'solarvoice').click();
    await box(page, 'eiflix').click();
    await expect(page.getByTestId('ahn-apps-error')).toHaveCount(0);
    await sendAndWait(page, TITLES[0], 'eiflixapp,solarvoiceapp', 'WNA-01');
  });

  test('WNA-02 all three are stored as "all"; Breakthroughs alone as before', async ({ page }) => {
    await openDialog(page);
    await write(page, TITLES[1]);
    await box(page, 'eiflix').click();
    await box(page, 'solarvoice').click();
    await expect(box(page, 'breakthroughs')).toBeChecked();
    await sendAndWait(page, TITLES[1], 'all', 'WNA-02 all three');

    await openDialog(page);
    await expect(box(page, 'breakthroughs'), 'WNA-02: a new dialog starts at the default again').toBeChecked();
    await expect(box(page, 'eiflix')).not.toBeChecked();
    await write(page, TITLES[2]);
    await sendAndWait(page, TITLES[2], 'breakthroughsapp', 'WNA-02 default');
  });
});
