// workshop-dashboard-move-next-no-scroll.spec.ts — Move next only moves; the ROW opens Participant Data.
//
// WHAT IS TESTED (starlabs-angular, operator 2026-12-09):
//   "when click the move next ... its scrolling to bottom Participant Data ... i dont want ... only scroll when click
//   the row". The Move next button sits inside the progress-table row, whose (click) is onParticipantClick(row):
//   select the person, fill Participant Data, and 500 ms later scrollToParticipantData() (scrollIntoView on
//   #participantDataCard). The button's click used to bubble to the row, so every move also opened Participant Data
//   and scrolled the page away. The enabled button now stops its click ($event.stopPropagation()).
//
//   WMN-01  Move next on p0 → the app's write lands (step [0][1] completed, the row reads Completed) but nobody is
//           selected, Participant Data still says "No Participant Selected", and #participantDataCard was never
//           scrolled to (checked well past the row's 500 ms timer).
//   WMN-02  [CONTROL] a click on the row's name cell still selects p0, fills Participant Data with p0 and scrolls to
//           it. Then, with p0 open, Move next scrolls nowhere and keeps p0 selected (the move only refreshes the
//           open card).
//   WMN-03  [KEPT] a DISABLED Move next (p0 at 100% → "Completed") takes no pointer events, so a click on it lands on
//           its wrapper and goes through to the row as before: p0 is selected and Participant Data scrolls into view.
//
// RECON (starlabs-angular working tree, 2026-12-09):
//   · route — app.routes.ts:303 workshop_dashboard/:id → WorkshopDashboardComponent (authGuard; W_DASH granted).
//   · workshop-dashboard.component.html — the `action` column: <span wd-move-next-wrap class="wdx-act-tip"> (the
//     tooltip wrapper) around <button wd-move-participant-to-next-37 (click)="$event.stopPropagation();
//     moveParticipantToNext(participant)">; the row <tr wd-on-participant-click-39 (click)="onParticipantClick(row)"
//     [class.wdx-is-picked]>. CSS `.wdx-root.wdx-r2 .wdx-act:disabled{pointer-events:none}`.
//   · workshop-dashboard.component.ts — onParticipantClick (:1693) → setTimeout(scrollToParticipantData, 500);
//     scrollToParticipantData (:1933) → document.querySelector('#participantDataCard').scrollIntoView(...);
//     moveParticipantToNext (:3334) never scrolls or selects; it refreshes Participant Data only when the moved
//     person is the one already open.
//   · the only other caller of onParticipantClick is the side panel's "View participant data" (WDP-02), not driven here.
//
// THE SEEDED WORLD (seed-workshops.js §5, unchanged): on W_DASH only p0 is 'enrolled' with a participant workshop
// doc (PW_A), so the progress table has exactly one row. PW_A is set to the 1-of-2 shape (resetParticipantWorkshopP0)
// before AND after every case; WMN-03 overwrites it with both steps completed as its precondition. Nothing is
// created, nothing to delete. Actor: the seeded `admin` (full dashboard access, so the Move next column shows).
//
// HOW "NO SCROLL" IS OBSERVED: an init script wraps Element.prototype.scrollIntoView and records the id of every
// element scrolled to, so the check does not depend on where the table sits on the page (auto-scrolling to the
// button can bring the top of Participant Data into the viewport on its own). WMN-02 proves the recorder sees the
// app's real call, and WMN-01's write read-back proves the button's click did run.
//
// HOOKS — prefix `wd` (workshop-dashboard.component.html): wd-move-next-wrap is NEW with this change, so the
// hub-ahead guard (scripts/readiness/landed-specs.cjs) skips this FILE on app branches without the fix;
// wd-move-participant-to-next-37 and wd-on-participant-click-39 are long-landed.
//
// Single-doc reads only — NO composite index needed.
import { test, expect, Page, Locator } from '@playwright/test';
import {
  wsIds, wsMetaNames, wsProfileIds, installWshopStubs, loginAsWshopAdmin, alignWorkshopMetadataNames,
  resetParticipantWorkshopP0, workshopAdminLists,
} from './support/wshop';
import { attachConsoleGuard, assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';
import { db, getDoc, pollUntil } from '../queue/support/firestore-admin';

const RUN = process.env.WSHOP_RUNID || 'wshop';
/** Longer than the row's 500 ms scroll timer, with room for a slow CI box. */
const PAST_ROW_TIMER_MS = 1_500;

/** Record every element the page scrolls to (by id), from the first script on. */
async function installScrollRecorder(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as any;
    w.__wmnScrolls = [];
    const orig = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element, ...args: any[]) {
      w.__wmnScrolls.push(this.id || '');
      return (orig as any).apply(this, args);
    };
  });
}
const resetScrolls = (page: Page) => page.evaluate(() => { (window as any).__wmnScrolls = []; });
const scrollsToParticipantData = (page: Page) =>
  page.evaluate(() => ((window as any).__wmnScrolls as string[]).filter((id) => id === 'participantDataCard').length);

/** Open W_DASH and return its one progress row (p0's). */
async function openP0Row(page: Page): Promise<Locator> {
  await loginAsWshopAdmin(page);
  await page.goto(`/workshop_dashboard/${wsIds.W_DASH}`, { waitUntil: 'domcontentloaded' });
  await expect(page).toHaveURL(new RegExp(`workshop_dashboard/${wsIds.W_DASH}`), { timeout: 30_000 });
  const rows = page.getByTestId('wd-on-participant-click-39');
  await expect(rows.first(), 'the progress table must render its row').toBeVisible({ timeout: 90_000 });
  await expect(rows, 'precondition: the progress table lists p0 only').toHaveCount(1);
  return rows.first();
}

const pickedRows = (page: Page) => page.locator('tr[data-testid="wd-on-participant-click-39"].wdx-is-picked');

/** Wait for the app's write on p0's step [0][1]. */
async function stepMoved(label: string): Promise<any> {
  const after: any = await pollUntil(
    () => getDoc('participant workshop', wsIds.PW_A),
    (d: any) => d?.challenges?.[0]?.challenges?.[1]?.status === 'completed',
    { label, timeoutMs: 30_000 },
  );
  return after.challenges[0].challenges[1];
}

test.describe('Workshop dashboard — Move next does not open or scroll to Participant Data (real UI)', () => {
  let guard: ConsoleGuard;
  test.beforeAll(async () => {
    await alignWorkshopMetadataNames();
  });
  test.beforeEach(async ({ page }) => {
    guard = attachConsoleGuard(page);
    await installWshopStubs(page);
    await installScrollRecorder(page);
    await resetParticipantWorkshopP0();
  });
  test.afterEach(async () => {
    try {
      await resetParticipantWorkshopP0();
    } finally {
      assertNoFatal(guard, 'move next no scroll: no fatal console errors / pageerrors');
    }
  });

  // ===========================================================================================
  // WMN-01 — Move next moves, and nothing else
  // ===========================================================================================
  test('WMN-01 Move next moves p0 on but does not select the row, open Participant Data or scroll to it', async ({ page }) => {
    test.setTimeout(180_000);
    expect((await workshopAdminLists()).dashboardAdmins, 'WMN-01 precondition: admin has full dashboard access')
      .toContain(wsProfileIds.admin);
    const before: any = await getDoc('participant workshop', wsIds.PW_A);
    expect(before?.challenges?.[0]?.challenges?.[1]?.status, 'WMN-01 precondition: step [0][1] is not completed')
      .not.toBe('completed');

    const row = await openP0Row(page);
    const pd = page.locator('#participantDataCard');
    await expect(pd, 'WMN-01 precondition: nobody selected yet').toContainText('No Participant Selected', { timeout: 45_000 });
    await expect(pickedRows(page), 'WMN-01 precondition: no picked row').toHaveCount(0);

    const move = row.getByTestId('wd-move-participant-to-next-37');
    await expect(move, 'WMN-01: p0 is at 50% — Move Next is offered').toContainText('Move Next', { timeout: 30_000 });
    await expect(move).toBeEnabled();
    await expect(row.getByTestId('wd-move-next-wrap'), 'WMN-01: the button sits in its tooltip wrapper').toBeVisible();
    await resetScrolls(page);
    await move.click();

    // [ASSERT] the button's own click ran: the app wrote the move, and the row took it.
    const s1 = await stepMoved('WMN-01: step [0][1] → status "completed"');
    expect(s1.manualcompletion, 'WMN-01: completed by hand').toBe(true);
    await expect(move, 'WMN-01: the row now reads Completed').toContainText('Completed', { timeout: 30_000 });

    // [ASSERT] the click stopped at the button: past the row's 500 ms timer, still nothing selected or scrolled.
    await page.waitForTimeout(PAST_ROW_TIMER_MS);
    expect(await scrollsToParticipantData(page), 'WMN-01: Participant Data was never scrolled to').toBe(0);
    await expect(pd, 'WMN-01: Participant Data still has nobody').toContainText('No Participant Selected');
    await expect(pd.locator('.wdx-pd-name'), 'WMN-01: no person card opened').toHaveCount(0);
    await expect(pickedRows(page), 'WMN-01: the row was not picked').toHaveCount(0);
  });

  // ===========================================================================================
  // WMN-02 — [CONTROL] the row still opens Participant Data and scrolls; Move next on the open person does not
  // ===========================================================================================
  test('WMN-02 a row click still opens and scrolls to Participant Data; Move next on that person scrolls nowhere', async ({ page }) => {
    test.setTimeout(180_000);
    const row = await openP0Row(page);
    const pd = page.locator('#participantDataCard');
    await expect(pd, 'WMN-02 precondition: nobody selected yet').toContainText('No Participant Selected', { timeout: 45_000 });

    // [CONTROL] the row's click: select, fill, scroll — the recorder sees the app's real call.
    await resetScrolls(page);
    await row.locator('td.wdx-c-name').click();
    await expect(pd.locator('.wdx-pd-name'), 'WMN-02: Participant Data shows p0').toContainText(wsMetaNames.p0, { timeout: 30_000 });
    await expect(pickedRows(page), 'WMN-02: p0 is picked in the table').toHaveCount(1);
    await expect.poll(() => scrollsToParticipantData(page), { message: 'WMN-02: the row scrolled to Participant Data', timeout: 10_000 })
      .toBeGreaterThanOrEqual(1);
    await expect(pd, 'WMN-02: Participant Data is in view').toBeInViewport({ timeout: 10_000 });

    // Then Move next on the same, open person: it moves, keeps p0 open, and scrolls nowhere.
    const move = row.getByTestId('wd-move-participant-to-next-37');
    await expect(move, 'WMN-02: p0 is at 50% — Move Next is offered').toContainText('Move Next', { timeout: 30_000 });
    await expect(move).toBeEnabled();
    await resetScrolls(page);
    await move.click();
    await stepMoved('WMN-02: step [0][1] → status "completed"');
    await expect(move, 'WMN-02: the row now reads Completed').toContainText('Completed', { timeout: 30_000 });
    await page.waitForTimeout(PAST_ROW_TIMER_MS);
    expect(await scrollsToParticipantData(page), 'WMN-02: Move next did not scroll again').toBe(0);
    await expect(pd.locator('.wdx-pd-name'), 'WMN-02: p0 stays open').toContainText(wsMetaNames.p0);
    await expect(pickedRows(page), 'WMN-02: p0 stays picked').toHaveCount(1);
  });

  // ===========================================================================================
  // WMN-03 — [KEPT] a disabled Move next lets the click through to the row
  // ===========================================================================================
  test('WMN-03 a disabled Move next ("Completed") passes the click to the row: Participant Data opens and scrolls', async ({ page }) => {
    test.setTimeout(180_000);
    // PRECONDITION write: both of p0's steps completed → 100% → the button is disabled and reads Completed.
    await (db() as any).collection('participant workshop').doc(wsIds.PW_A).set({
      challenges: [
        {
          type: 'challenge', challengeid: `${RUN}_ch0`, heading: 'Module One',
          challenges: [
            { type: 'video', challengeid: `${RUN}_ch0_s0`, heading: 'Intro Video', status: 'completed' },
            { type: 'video', challengeid: `${RUN}_ch0_s1`, heading: 'Deep Dive', status: 'completed' },
          ],
        },
      ],
    }, { merge: true });

    const row = await openP0Row(page);
    const pd = page.locator('#participantDataCard');
    await expect(pd, 'WMN-03 precondition: nobody selected yet').toContainText('No Participant Selected', { timeout: 45_000 });
    const move = row.getByTestId('wd-move-participant-to-next-37');
    await expect(move, 'WMN-03 precondition: p0 is at 100%').toContainText('Completed', { timeout: 30_000 });
    await expect(move, 'WMN-03 precondition: the button is disabled').toBeDisabled();

    await resetScrolls(page);
    await row.getByTestId('wd-move-next-wrap').click();
    await expect(pd.locator('.wdx-pd-name'), 'WMN-03: the click reached the row — p0 is open').toContainText(wsMetaNames.p0, { timeout: 30_000 });
    await expect(pickedRows(page), 'WMN-03: p0 is picked').toHaveCount(1);
    await expect.poll(() => scrollsToParticipantData(page), { message: 'WMN-03: the row scrolled to Participant Data', timeout: 10_000 })
      .toBeGreaterThanOrEqual(1);
  });
});
