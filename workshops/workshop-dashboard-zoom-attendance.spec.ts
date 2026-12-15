// workshop-dashboard-zoom-attendance.spec.ts — Zoom attendance sheet upload on the workshop dashboard.
//
// WHAT IS TESTED (starlabs-angular, operator 2026-12-15, plan specs/plans/2026-12-15-zoom-attendance-upload.md):
//   An expanded zoom call in the Challenge Progress Overview has an "Attendance" icon button. It opens the Zoom
//   attendance dialog: upload an Excel/CSV sheet (A = Name, B = Email); each row is matched to the people ENROLLED in
//   the workshop (names/emails from participant metadata and new_user_data); 100% = an enrolled email, or an exact
//   name only ONE enrolled person has; rows below 100% are saved only when a person is picked. Upload stores the sheet
//   in Storage and writes workshopsettings/{W}.zoomattendance.<the zoom call's challengeid> = {profileids, zoomsheet
//   (download URL), sheetpath, filename, rows, uploadedat, uploadedby}. Saved per zoom call.
//   WHO (operator 2026-12-15, same day): EVERYONE who can open the dashboard sees who attended; only the shared Clear
//   list (static meta data/Workshop Admin.clearworkshop — the people with the Clear button; seeded: mover) uploads,
//   REPLACES and DELETES. Full dashboard access does not give it; there is no per-workshop tick.
//
//   ZAT-01  upload → match → pick → Upload: the counts, the 100% rows (email; exact unique name), a rejoin row
//           dropped, the not-enrolled person never matched, a picked row saved, an unpicked one not; the saved doc
//           (ids, URL, path, rows, who), the workshop's dashboard access left as it was, the sheet's bytes served back
//           from Storage, the success message, and the zoom row then reads "3 attended".
//   ZAT-02  someone NOT on the Clear list (limited) opens a saved zoom call view-only: the saved people, who uploaded
//           (not enrolled: read by id), the sheet link, no file choice, no Upload, no Replace, no Delete.
//   ZAT-03  the lock is checked when saving: another upload lands while the dialog is open → this one is refused,
//           the dialog shows the other upload, the stored entry is the other one, untouched, and no success message.
//   ZAT-04  permission: full dashboard access (admin) but not on the Clear list → no upload button, just "Not uploaded
//           yet"; put on the Clear list → the button.
//   ZAT-05  files: a non-sheet is refused, a header-only sheet finds nobody, a UTF-8 CSV is read with its accents, an
//           email of one person with the exact name of another is flagged below 100, "Choose another" and Cancel
//           leave nothing saved.
//   ZAT-06  a long result list scrolls (operator 2026-12-15: 27 rows below 100%, only 5 could be seen): the last row
//           is brought into view, the headings stay on screen, and a pick on it counts.
//   ZAT-07  Replace: Back keeps the saved attendance; a new sheet replaces it — new people, new sheet, the old sheet
//           gone from Storage, the success message, the row's new count.
//   ZAT-08  Delete: "Keep it" keeps it; Delete removes this zoom call's attendance and its sheet (other settings left as
//           they were), says so, and the row is back to "Not uploaded yet".
//   ZAT-09  Replace and Delete act only on the attendance the dialog showed: someone else's newer upload is never
//           overwritten or deleted, and the dialog says so.
//   ZAT-10  "N attended" opens the side panel (as a status chip does) with exactly the people who attended — for
//           someone off the Clear list too.
//
// RECON (starlabs-angular working tree, 2026-12-15):
//   · workshop-dashboard.component.html — expanded zoom row: <button wdash-zoom-attendance-btn> (aria-label "Upload the
//     attendance sheet" / "View the attendance sheet"; not a cpo-chip, so WDC-13 still holds), <span
//     wdash-zoom-attendance-count> "N attended" once saved (a button: opens the side panel, status 'zoomAttended',
//     heading "Attended"), else <span wdash-zoom-attendance-note>. Panel hooks wdash-panel-heading / -title and
//     wd-close-participant-panel-61 are long-landed.
//   · zoom-attendance-dialog/ — hook prefix zat; the matching rules in zoom-attendance.ts (unit-tested there).
//   · workshop-dashboard.component.ts — canManageZoomAttendance = access.inClearList(); the button shows for a saved
//     call to everyone, for an unsaved one only to the Clear list. workshop-access.model.ts is unchanged.
//
// THE WORLD (W_DASH): setupOverviewShape() — Module One, Module Two and a zoom call "Live Call: with EIS"
// (challengeid `${RUN}_zoom`), p1 promoted to enrolled; enrollLateNewUsers() — two still-new users enrolled
// (new_user_data only); stampP0DistinctName() — p0's name shares nothing with their email. NOT enrolled on W_DASH:
// p2 (negative control). beforeEach resetDashboardAccess() (whole-doc set: drops any zoomattendance) and
// resetWorkshopAdminLists() — every case starts with no upload, the seeded grants and Clear list = [mover]. afterAll
// undoes all of it.
//
// HOOKS — prefix `wdash` on the dashboard (new: wdash-zoom-attendance-btn / -count / -note) and `zat` for the dialog
// (all new), so the hub-ahead guard skips this FILE on app branches without the feature. wd-toggle-challenge-panel-27
// is long-landed.
//
// STORAGE: the sheet's URL is the Storage emulator's (CI starts it; the app's emulator build connects to it); the
// spec fetches it back and compares bytes.
import { test, expect, Page, Locator } from '@playwright/test';
import {
  wsIds, wsProfileIds, wsActors, wsMetaNames, wsLateIds, wsLatePeople, wsP0SearchName, wsLimitedGrants,
  installWshopStubs, loginAsWshopAdmin, loginAsWshopMover, loginAsWshopLimited, alignWorkshopMetadataNames,
  setupOverviewShape, teardownOverviewShape, enrollLateNewUsers, clearLateEnrollees, stampP0DistinctName,
  resetDashboardAccess, resetWorkshopAdminLists, setWorkshopClearList,
} from './support/wshop';
import { xlsxRows } from './support/xlsx-mini';
import { attachConsoleGuard, assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';
import { db, getDoc } from '../queue/support/firestore-admin';

const RUN = process.env.WSHOP_RUNID || 'wshop';
const KEY = `${RUN}_zoom`;
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/**
 * The sheet ZAT-01 uploads. After the header and the rejoin (same name, same email) are dropped, 6 rows:
 *   p1's email (upper case, another name)   → 100% email
 *   p0's name, words swapped, lower case    → 100% name (only p0 has it)
 *   "Late Joiner One" + an unknown email     → below 100, Late One suggested first → PICKED
 *   "Late Joiner Too"                        → below 100 → left unpicked (Late Two is NOT saved)
 *   p2's email (p2 is not enrolled)          → no match: p2 is never offered
 *   "iPhone (2)"                             → no match
 */
const SHEET_NAME = 'zoom-week1.xlsx';
const LATE_ONE_SHEET_EMAIL = `late.one.personal.${RUN}@example.org`;
const sheet = () => xlsxRows([
  ['Name', 'Email'],
  ['Whoever Person', wsActors.participant1.toUpperCase()],
  [wsP0SearchName.split(' ').reverse().join(' ').toLowerCase(), ''],
  ['Late Joiner One', LATE_ONE_SHEET_EMAIL],
  ['Late Joiner Too', ''],
  ['', wsActors.participant2],
  ['whoever person', wsActors.participant1],   // the same person again (a rejoin): dropped
  ['iPhone (2)', ''],
]);

const expandZoomRow = async (page: Page): Promise<Locator> => {
  const rows = page.locator('.cpo-card');
  await expect(rows, 'three overview rows (setupOverviewShape)').toHaveCount(3, { timeout: 90_000 });
  const zoom = rows.nth(2);
  await expect(zoom).toContainText('Live Call');
  await zoom.getByTestId('wd-toggle-challenge-panel-27').click();
  await expect(zoom.getByTestId('wd-toggle-challenge-panel-27')).toHaveAttribute('aria-expanded', 'true');
  return zoom;
};

/** mover is on the seeded Clear list (uploads, replaces, deletes); admin (full access) and limited are not. */
async function openDashboard(page: Page, as: 'mover' | 'admin' | 'limited' = 'mover'): Promise<Locator> {
  if (as === 'mover') await loginAsWshopMover(page);
  else if (as === 'admin') await loginAsWshopAdmin(page);
  else await loginAsWshopLimited(page);
  await page.goto(`/workshop_dashboard/${wsIds.W_DASH}`, { waitUntil: 'domcontentloaded' });
  await expect(page).toHaveURL(new RegExp(`workshop_dashboard/${wsIds.W_DASH}`), { timeout: 30_000 });
  return expandZoomRow(page);
}

/** Open the dialog from the zoom row once every person is in (the button enables then). */
async function openDialog(page: Page, zoom: Locator): Promise<Locator> {
  const btn = zoom.getByTestId('wdash-zoom-attendance-btn');
  await expect(btn, 'the attendance button enables once every enrolled person is loaded').toBeEnabled({ timeout: 90_000 });
  await btn.click();
  const dialog = page.getByRole('dialog').filter({ has: page.getByTestId('zat-close') });
  await expect(dialog, 'the Zoom attendance dialog opens').toBeVisible({ timeout: 30_000 });
  await expect(dialog).toContainText('Live Call: with EIS');
  return dialog;
}

const saved = async () => ((await getDoc('workshopsettings', wsIds.W_DASH)) as any)?.zoomattendance?.[KEY] ?? null;

/** A one-row sheet: p1 by email (100%). */
const smallSheet = () => xlsxRows([['Name', 'Email'], ['Someone', wsActors.participant1]]);

/** Upload a sheet whose rows are all 100% and wait for the saved view; returns the stored entry. */
async function uploadAllFull(dialog: Locator, name: string, bytes: Buffer, n: number): Promise<any> {
  await dialog.getByTestId('zat-file').setInputFiles({ name, mimeType: XLSX_MIME, buffer: bytes });
  await expect(dialog.getByTestId('zat-count-save')).toHaveText(String(n), { timeout: 30_000 });
  await dialog.getByTestId('zat-upload').click();
  await expect(dialog.getByTestId('zat-saved')).toBeVisible({ timeout: 60_000 });
  await expect(dialog.getByTestId('zat-saved-count')).toHaveText(String(n));
  return saved();
}

/** A stored sheet's download URL answers 200 while it is in Storage, 404 once deleted (deletes are not awaited). */
const sheetStatus = (page: Page, url: string) => page.request.get(url).then(r => r.status());

/** PRECONDITION write: someone else's entry for the zoom call, as their upload would leave it. */
async function writeOtherEntry(tag: string, ids: string[]): Promise<any> {
  const other = {
    profileids: ids, zoomsheet: `https://example.com/${tag}.xlsx`,
    sheetpath: `workshop/zoomattendance/${wsIds.W_DASH}/${KEY}/9_${tag}.xlsx`, filename: `${tag}.xlsx`, rows: ids.length,
    uploadedat: new Date(), uploadedby: wsProfileIds.admin,
  };
  await (db() as any).collection('workshopsettings').doc(wsIds.W_DASH).set({ zoomattendance: { [KEY]: other } }, { merge: true });
  return other;
}
/** A row of the results table, found by its first cell (the sheet's own name/email) — option texts are ignored. */
const rowBySheet = (dialog: Locator, text: string) =>
  dialog.getByTestId('zat-row').filter({ has: dialog.page().locator('td:first-child', { hasText: text }) });

test.describe('Workshop dashboard — Zoom attendance sheet upload (real UI)', () => {
  let guard: ConsoleGuard;
  test.beforeAll(async () => {
    await alignWorkshopMetadataNames();
    await setupOverviewShape();
    await clearLateEnrollees();
    await enrollLateNewUsers({ oneJoinsGroup: false });
    await stampP0DistinctName();
  });
  test.beforeEach(async ({ page }) => {
    await resetDashboardAccess();
    await resetWorkshopAdminLists();
    expect(await saved(), 'precondition: the zoom call has no upload').toBeNull();
    guard = attachConsoleGuard(page);
    await installWshopStubs(page);
  });
  test.afterEach(() => assertNoFatal(guard, 'zoom attendance: no fatal console errors / pageerrors'));
  test.afterAll(async () => {
    await resetDashboardAccess();
    await resetWorkshopAdminLists();
    await clearLateEnrollees();
    await teardownOverviewShape();
    await alignWorkshopMetadataNames();
  });

  // ===========================================================================================
  // ZAT-01 — upload, match, pick, save
  // ===========================================================================================
  test('ZAT-01 a sheet is matched to the enrolled people, a pick is saved, and the sheet is stored', async ({ page }) => {
    test.setTimeout(240_000);
    const zoom = await openDashboard(page);
    await expect(zoom.getByTestId('wdash-zoom-attendance-note'), 'ZAT-01: nothing uploaded yet').toHaveText('Not uploaded yet', { timeout: 90_000 });
    await expect(zoom.getByTestId('wdash-zoom-attendance-count')).toHaveCount(0);
    const dialog = await openDialog(page, zoom);
    await expect(dialog.getByTestId('zat-loading'), 'ZAT-01: the people are in').toHaveCount(0, { timeout: 30_000 });
    await expect(dialog.getByTestId('zat-failed')).toHaveCount(0);

    const bytes = sheet();
    await dialog.getByTestId('zat-file').setInputFiles({ name: SHEET_NAME, mimeType: XLSX_MIME, buffer: bytes });

    // [ASSERT] what the app counted: 6 rows (header and the rejoin dropped); 2 at 100%; 2 to pick; 2 none.
    await expect(dialog.getByTestId('zat-count-full'), 'ZAT-01: p1 by email, p0 by exact name').toHaveText('2', { timeout: 30_000 });
    await expect(dialog.getByTestId('zat-count-partial'), 'ZAT-01: the two Late Joiner rows').toHaveText('2');
    await expect(dialog.getByTestId('zat-count-none'), 'ZAT-01: p2 (not enrolled) and iPhone').toHaveText('2');
    await expect(dialog.getByTestId('zat-count-save'), 'ZAT-01: only the 100% rows before any pick').toHaveText('2');
    await expect(dialog, 'ZAT-01: 6 rows read').toContainText('6 rows read');

    // Filters: the dialog opens on the rows that need a pick.
    await expect(dialog.getByTestId('zat-row'), 'ZAT-01: below-100 rows first').toHaveCount(4);
    await dialog.getByTestId('zat-filter-full').click();
    await expect(dialog.getByTestId('zat-row'), 'ZAT-01: the 100% rows').toHaveCount(2);
    const emailRow = rowBySheet(dialog, wsActors.participant1.toUpperCase());
    await expect(emailRow.getByTestId('zat-pct')).toHaveText('100%');
    await expect(emailRow, 'ZAT-01: matched by email to p1').toContainText(wsMetaNames.p1);
    const nameRow = rowBySheet(dialog, wsP0SearchName.split(' ').reverse().join(' ').toLowerCase());
    await expect(nameRow.getByTestId('zat-pct')).toHaveText('100%');
    await expect(nameRow, 'ZAT-01: matched by exact name to p0').toContainText(wsP0SearchName);
    await dialog.getByTestId('zat-filter-all').click();
    await expect(dialog.getByTestId('zat-row'), 'ZAT-01: every row').toHaveCount(6);
    await dialog.getByTestId('zat-filter-below').click();
    await expect(dialog.getByTestId('zat-row')).toHaveCount(4);

    // [ASSERT] p2 is not enrolled: their email row is 0% and nobody's picker offers p2.
    const p2Row = rowBySheet(dialog, wsActors.participant2);
    await expect(p2Row.getByTestId('zat-pct'), 'ZAT-01: a not-enrolled email is no match').toHaveText('0%');
    const p2Values = await p2Row.getByTestId('zat-pick').locator('option').evaluateAll(os => os.map(o => (o as HTMLOptionElement).value));
    expect(p2Values, 'ZAT-01: only enrolled people are offered').not.toContain(wsProfileIds.p2);
    expect(p2Values, 'ZAT-01: everyone enrolled is offered').toEqual(expect.arrayContaining(
      [wsProfileIds.p0, wsProfileIds.p1, wsLateIds.ONE, wsLateIds.TWO]));
    await expect(rowBySheet(dialog, 'iPhone (2)').getByTestId('zat-pct')).toHaveText('0%');

    // [ASSERT] the close name suggests Late One first; pick them. The typo row stays unpicked.
    const lateRow = rowBySheet(dialog, LATE_ONE_SHEET_EMAIL);
    const lateScore = Number((await lateRow.getByTestId('zat-pct').innerText()).replace('%', ''));
    expect(lateScore, 'ZAT-01: a close name is below 100').toBeLessThan(100);
    expect(lateScore).toBeGreaterThanOrEqual(50);
    const lateSuggested = await lateRow.getByTestId('zat-pick').locator('optgroup[label="Suggested"] option').first().getAttribute('value');
    expect(lateSuggested, 'ZAT-01: Late One is the first suggestion').toBe(wsLateIds.ONE);
    await lateRow.getByTestId('zat-pick').selectOption(wsLateIds.ONE);
    await expect(dialog.getByTestId('zat-count-save'), 'ZAT-01: the pick is counted').toHaveText('3');
    await expect(rowBySheet(dialog, 'Late Joiner Too').getByTestId('zat-pick'), 'ZAT-01: the typo row is left unpicked').toHaveValue('');

    // Upload.
    const upload = dialog.getByTestId('zat-upload');
    await expect(upload).toHaveText(/Upload 3 people/);
    await upload.click();
    await expect(dialog.getByTestId('zat-saved'), 'ZAT-01: saved, now view-only').toBeVisible({ timeout: 60_000 });
    await expect(dialog.getByTestId('zat-saved-count')).toHaveText('3');

    // [ASSERT] the stored entry — the app's write.
    const entry: any = await saved();
    expect(entry, 'ZAT-01: zoomattendance.<the zoom call> written').not.toBeNull();
    expect([...entry.profileids].sort(), 'ZAT-01: p0, p1 and the picked Late One — not Late Two, not p2')
      .toEqual([wsProfileIds.p0, wsProfileIds.p1, wsLateIds.ONE].sort());
    expect(entry.filename).toBe(SHEET_NAME);
    expect(entry.rows).toBe(6);
    expect(entry.uploadedby, 'ZAT-01: who uploaded (on the Clear list)').toBe(wsProfileIds.mover);
    expect(entry.sheetpath.startsWith(`workshop/zoomattendance/${wsIds.W_DASH}/${KEY}/`), `ZAT-01: path ${entry.sheetpath}`).toBe(true);
    expect(typeof entry.uploadedat?.toDate, 'ZAT-01: a server time').toBe('function');
    const settings: any = await getDoc('workshopsettings', wsIds.W_DASH);
    expect(settings?.dashboardaccess?.[wsProfileIds.limited], 'ZAT-01: the dashboard access is left as it was')
      .toEqual([...wsLimitedGrants]);

    // [ASSERT] the link is the stored sheet: the same bytes come back from Storage.
    const href = await dialog.getByTestId('zat-sheet-link').getAttribute('href');
    expect(href, 'ZAT-01: the dialog links the saved URL').toBe(entry.zoomsheet);
    const res = await page.request.get(entry.zoomsheet);
    expect(res.status(), 'ZAT-01: the sheet is in Storage').toBe(200);
    expect(Buffer.compare(await res.body(), bytes), 'ZAT-01: the very bytes uploaded').toBe(0);

    await dialog.getByTestId('zat-done').click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText('3 people saved as attended.'), 'ZAT-01: the success message').toBeVisible({ timeout: 15_000 });
    await expect(zoom.getByTestId('wdash-zoom-attendance-count'), 'ZAT-01: the zoom row reads the count').toHaveText('3 attended', { timeout: 30_000 });
    await expect(zoom.getByTestId('wdash-zoom-attendance-note')).toHaveCount(0);
  });

  // ===========================================================================================
  // ZAT-02 — saved: view only
  // ===========================================================================================
  test('ZAT-02 off the Clear list, a zoom call with an upload opens view-only: its people and sheet, nothing to change', async ({ page }) => {
    test.setTimeout(180_000);
    await (db() as any).collection('workshopsettings').doc(wsIds.W_DASH).set({
      zoomattendance: {
        [KEY]: {
          profileids: [wsProfileIds.p0, wsLateIds.TWO], zoomsheet: 'https://example.com/zat-earlier.xlsx',
          sheetpath: `workshop/zoomattendance/${wsIds.W_DASH}/${KEY}/1_zat-earlier.xlsx`, filename: 'zat-earlier.xlsx', rows: 2,
          uploadedat: new Date(2026, 11, 12, 18, 40), uploadedby: wsProfileIds.admin,
        },
      },
    }, { merge: true });
    const zoom = await openDashboard(page, 'limited');
    await expect(zoom.getByTestId('wdash-zoom-attendance-count'), 'ZAT-02: the row shows the saved count').toHaveText('2 attended', { timeout: 60_000 });
    const btn = zoom.getByTestId('wdash-zoom-attendance-btn');
    await expect(btn).toHaveAttribute('aria-label', 'View the attendance sheet');
    const dialog = await openDialog(page, zoom);
    await expect(dialog.getByTestId('zat-saved')).toBeVisible();
    await expect(dialog.getByTestId('zat-saved-count')).toHaveText('2');
    await expect(dialog.getByTestId('zat-saved-person'), 'ZAT-02: the saved people').toHaveCount(2);
    await expect(dialog.getByTestId('zat-saved-person').filter({ hasText: wsP0SearchName })).toHaveCount(1);
    await expect(dialog.getByTestId('zat-saved-person').filter({ hasText: wsLatePeople.two.name })).toHaveCount(1);
    await expect(dialog.getByTestId('zat-sheet-link')).toHaveAttribute('href', 'https://example.com/zat-earlier.xlsx');
    await expect(dialog.getByTestId('zat-saved'), 'ZAT-02: who uploaded — not enrolled, so read by id').toContainText(`by ${wsActors.admin}`, { timeout: 30_000 });
    await expect(dialog.getByTestId('zat-choose'), 'ZAT-02: no file choice').toHaveCount(0);
    await expect(dialog.getByTestId('zat-upload'), 'ZAT-02: no Upload').toHaveCount(0);
    await expect(dialog.getByTestId('zat-replace'), 'ZAT-02: not on the Clear list → no Replace').toHaveCount(0);
    await expect(dialog.getByTestId('zat-delete'), 'ZAT-02: not on the Clear list → no Delete').toHaveCount(0);
    await dialog.getByTestId('zat-close').click();
    await expect(dialog).toHaveCount(0);
  });

  // ===========================================================================================
  // ZAT-03 — the lock holds at save time
  // ===========================================================================================
  test('ZAT-03 an upload that lands while the dialog is open wins; this one is refused and nothing is overwritten', async ({ page }) => {
    test.setTimeout(180_000);
    const zoom = await openDashboard(page);
    const dialog = await openDialog(page, zoom);
    await dialog.getByTestId('zat-file').setInputFiles({ name: SHEET_NAME, mimeType: XLSX_MIME, buffer: sheet() });
    await expect(dialog.getByTestId('zat-count-save')).toHaveText('2', { timeout: 30_000 });
    // PRECONDITION write: someone else's upload for the same zoom call, after this dialog read "nothing saved".
    const other = {
      profileids: [wsLateIds.TWO], zoomsheet: 'https://example.com/zat-other.xlsx',
      sheetpath: `workshop/zoomattendance/${wsIds.W_DASH}/${KEY}/2_zat-other.xlsx`, filename: 'zat-other.xlsx', rows: 1,
      uploadedat: new Date(), uploadedby: wsProfileIds.admin,
    };
    await (db() as any).collection('workshopsettings').doc(wsIds.W_DASH).set({ zoomattendance: { [KEY]: other } }, { merge: true });
    await dialog.getByTestId('zat-upload').click();
    await expect(dialog.getByTestId('zat-saved'), 'ZAT-03: the dialog shows the upload that won').toBeVisible({ timeout: 60_000 });
    await expect(dialog.getByTestId('zat-other-note'), 'ZAT-03: and says this one was not saved').toContainText('Someone else uploaded');
    await expect(dialog.getByTestId('zat-saved-count')).toHaveText('1');
    await expect(dialog.getByTestId('zat-saved'), 'ZAT-03: by the other person').toContainText(`by ${wsActors.admin}`, { timeout: 30_000 });
    const entry: any = await saved();
    expect(entry.profileids, 'ZAT-03: the stored entry is the other upload, untouched').toEqual([wsLateIds.TWO]);
    expect(entry.zoomsheet).toBe(other.zoomsheet);
    await dialog.getByTestId('zat-done').click();
    await expect(dialog).toHaveCount(0);
    await expect(zoom.getByTestId('wdash-zoom-attendance-count'), 'ZAT-03: the row shows the other upload').toHaveText('1 attended', { timeout: 30_000 });
    await expect(page.getByText(/saved as attended/), 'ZAT-03: no success message for an upload that was not saved').toHaveCount(0);
  });

  // ===========================================================================================
  // ZAT-04 — only the Clear list uploads
  // ===========================================================================================
  test('ZAT-04 full dashboard access is not enough to upload; on the Clear list, the button is there', async ({ page }) => {
    test.setTimeout(180_000);
    const zoom = await openDashboard(page, 'admin');
    // Access is in once Enroll (full access only) shows — before that, "no button" would prove nothing.
    await expect(page.getByTestId('wd-manualenroll-5'), 'ZAT-04: admin has full dashboard access').toBeVisible({ timeout: 90_000 });
    await expect(zoom.getByTestId('wdash-zoom-attendance-note'), 'ZAT-04: told nothing is uploaded').toHaveText('Not uploaded yet', { timeout: 60_000 });
    await expect(zoom.getByTestId('wdash-zoom-attendance-btn'), 'ZAT-04: not on the Clear list → no upload button').toHaveCount(0);

    // PRECONDITION write: put admin on the shared Clear list (beforeEach/afterAll reset it).
    await setWorkshopClearList([wsProfileIds.mover, wsProfileIds.admin]);
    await page.reload({ waitUntil: 'domcontentloaded' });
    const again = await expandZoomRow(page);
    await expect(again.getByTestId('wdash-zoom-attendance-btn'), 'ZAT-04: on the Clear list → the upload button').toBeEnabled({ timeout: 90_000 });
    await expect(again.getByTestId('wdash-zoom-attendance-btn')).toHaveAttribute('aria-label', 'Upload the attendance sheet');
  });

  // ===========================================================================================
  // ZAT-05 — files: refused, empty, CSV, choose another, cancel
  // ===========================================================================================
  test('ZAT-05 a non-sheet is refused, a header-only sheet finds nobody, a CSV is read, Cancel saves nothing', async ({ page }) => {
    test.setTimeout(180_000);
    const zoom = await openDashboard(page);
    const dialog = await openDialog(page, zoom);

    // "Choose file" opens the picker; a .txt is refused.
    let chooser = page.waitForEvent('filechooser');
    await dialog.getByTestId('zat-choose').click();
    await (await chooser).setFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
    await expect(dialog.getByTestId('zat-error')).toHaveText('Choose an Excel (.xlsx, .xls) or .csv file.');

    // A sheet with only the header finds nobody.
    await dialog.getByTestId('zat-file').setInputFiles({ name: 'empty.xlsx', mimeType: XLSX_MIME, buffer: xlsxRows([['Name', 'Email']]) });
    await expect(dialog.getByTestId('zat-error')).toContainText('No names or emails found');
    await expect(dialog.getByTestId('zat-row')).toHaveCount(0);

    // A UTF-8 CSV (no BOM, as Google Sheets saves it): p1's email → 100%; p0's email with Late One's exact name → 99,
    // flagged, both offered; an accented name read as written (not "JosÃ©").
    const csv = Buffer.from(`Name,Email\nSomeone,${wsActors.participant1}\n${wsLatePeople.one.name},${wsActors.participant0}\nJosé Núñez,\n`, 'utf8');
    await dialog.getByTestId('zat-file').setInputFiles({ name: 'zoom.csv', mimeType: 'text/csv', buffer: csv });
    await expect(dialog.getByTestId('zat-count-full'), 'ZAT-05: the CSV row matched').toHaveText('1', { timeout: 30_000 });
    await expect(dialog.getByTestId('zat-count-partial'), 'ZAT-05: the email/name conflict needs a pick').toHaveText('1');
    await expect(dialog.getByTestId('zat-count-none')).toHaveText('1');
    await expect(dialog.getByTestId('zat-error')).toHaveCount(0);
    const conflict = rowBySheet(dialog, wsLatePeople.one.name);
    await expect(conflict.getByTestId('zat-pct'), 'ZAT-05: not 100 — the admin decides').toHaveText('99%');
    await expect(conflict).toContainText('email and name differ');
    const offered = await conflict.getByTestId('zat-pick').locator('optgroup[label="Suggested"] option')
      .evaluateAll(os => os.map(o => (o as HTMLOptionElement).value));
    // Both at 99, first; a close name (Late Two) may follow below them.
    expect(offered.slice(0, 2).sort(), 'ZAT-05: both people offered first').toEqual([wsProfileIds.p0, wsLateIds.ONE].sort());
    await expect(rowBySheet(dialog, 'José Núñez'), 'ZAT-05: the accents survive the CSV').toHaveCount(1);

    // "Choose another" with a bad file keeps the results and says why.
    chooser = page.waitForEvent('filechooser');
    await dialog.getByTestId('zat-choose-another').click();
    await (await chooser).setFiles({ name: 'big.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF') });
    await expect(dialog.getByTestId('zat-error')).toHaveText('Choose an Excel (.xlsx, .xls) or .csv file.');
    await expect(dialog.getByTestId('zat-count-full'), 'ZAT-05: the earlier results stay').toHaveText('1');

    await dialog.getByTestId('zat-cancel').click();
    await expect(dialog).toHaveCount(0);
    expect(await saved(), 'ZAT-05: Cancel saved nothing').toBeNull();
    await expect(zoom.getByTestId('wdash-zoom-attendance-note')).toHaveText('Not uploaded yet');
  });

  // ===========================================================================================
  // ZAT-06 — a long list scrolls to its last row
  // ===========================================================================================
  test('ZAT-06 a long result list scrolls: the last row comes into view, keeps its headings, and can be picked', async ({ page }) => {
    test.setTimeout(180_000);
    const zoom = await openDashboard(page);
    const dialog = await openDialog(page, zoom);
    // 30 rows that match no one (no email, names unlike anyone enrolled) — far taller than the dialog.
    const guests = Array.from({ length: 30 }, (_, k) => [`Qx Guest ${String(k + 1).padStart(2, '0')}`, '']);
    await dialog.getByTestId('zat-file').setInputFiles({ name: 'long.xlsx', mimeType: XLSX_MIME, buffer: xlsxRows([['Name', 'Email'], ...guests]) });
    await expect(dialog.getByTestId('zat-count-none'), 'ZAT-06: 30 rows, none matched').toHaveText('30', { timeout: 30_000 });
    const rows = dialog.getByTestId('zat-row');
    await expect(rows).toHaveCount(30);
    const last = rows.last();
    await expect(last).toContainText('Qx Guest 30');
    // [ASSERT] the regression: the table was squashed to the dialog's height and clipped, with nothing left to scroll.
    // Scroll the way a person does — the mouse wheel over the list. (scrollIntoViewIfNeeded would not do: a script can
    // scroll a clipped box that no wheel can, so it passed on the broken layout.)
    await rows.first().hover();
    for (let k = 0; k < 12; k++) await page.mouse.wheel(0, 400);
    await expect(last, 'ZAT-06: the wheel brings the last row into view').toBeInViewport({ ratio: 0.9 });
    await expect(dialog.locator('th').first(), 'ZAT-06: the headings stay on screen').toBeInViewport();
    await expect(dialog.getByTestId('zat-upload'), 'ZAT-06: Upload stays on screen').toBeInViewport();
    await last.getByTestId('zat-pick').selectOption(wsProfileIds.p1);
    await expect(dialog.getByTestId('zat-count-save'), 'ZAT-06: the pick on the last row counts').toHaveText('1');
    await dialog.getByTestId('zat-cancel').click();
    await expect(dialog).toHaveCount(0);
    expect(await saved(), 'ZAT-06: Cancel saved nothing').toBeNull();
  });

  // ===========================================================================================
  // ZAT-07 — Replace
  // ===========================================================================================
  test('ZAT-07 Replace: Back keeps it; a new sheet replaces the people and the sheet, and the old sheet is removed', async ({ page }) => {
    test.setTimeout(240_000);
    const zoom = await openDashboard(page);
    let dialog = await openDialog(page, zoom);
    const first = await uploadAllFull(dialog, 'zat-first.xlsx', smallSheet(), 1);
    expect(first.profileids).toEqual([wsProfileIds.p1]);
    expect(await sheetStatus(page, first.zoomsheet), 'ZAT-07: the first sheet is stored').toBe(200);
    await dialog.getByTestId('zat-done').click();
    await expect(dialog).toHaveCount(0);
    await expect(zoom.getByTestId('wdash-zoom-attendance-count')).toHaveText('1 attended', { timeout: 30_000 });

    // Reopen: the Clear list gets Replace and Delete. Replace, then Back: nothing changes.
    dialog = await openDialog(page, zoom);
    await expect(dialog.getByTestId('zat-saved')).toBeVisible();
    await expect(dialog.getByTestId('zat-replace')).toBeEnabled({ timeout: 30_000 });
    await dialog.getByTestId('zat-replace').click();
    await expect(dialog.getByTestId('zat-replacing'), 'ZAT-07: says what is being replaced').toContainText('1 person');
    await expect(dialog.getByTestId('zat-choose')).toBeVisible();
    await expect(dialog.getByTestId('zat-done')).toHaveText('Back');
    await dialog.getByTestId('zat-done').click();
    await expect(dialog.getByTestId('zat-saved'), 'ZAT-07: Back → the saved attendance again').toBeVisible();
    await expect(dialog.getByTestId('zat-replacing')).toHaveCount(0);
    expect((await saved()).sheetpath, 'ZAT-07: Back changed nothing').toBe(first.sheetpath);

    // Replace with a sheet of two people.
    await dialog.getByTestId('zat-replace').click();
    const second = xlsxRows([['Name', 'Email'], ['A', wsActors.participant0], ['B', wsActors.participant1]]);
    await dialog.getByTestId('zat-file').setInputFiles({ name: 'zat-second.xlsx', mimeType: XLSX_MIME, buffer: second });
    await expect(dialog.getByTestId('zat-count-save')).toHaveText('2', { timeout: 30_000 });
    await expect(dialog.getByTestId('zat-replacing'), 'ZAT-07: still says it replaces').toBeVisible();
    await expect(dialog.getByTestId('zat-cancel')).toHaveText('Back');
    await expect(dialog.getByTestId('zat-upload')).toHaveText(/Replace with 2 people/);
    await dialog.getByTestId('zat-upload').click();
    await expect(dialog.getByTestId('zat-saved')).toBeVisible({ timeout: 60_000 });
    await expect(dialog.getByTestId('zat-saved-count')).toHaveText('2');
    await expect(dialog.getByTestId('zat-other-note')).toHaveCount(0);

    // [ASSERT] the stored entry is the new one; the new sheet is stored and the old one is gone.
    const entry: any = await saved();
    expect([...entry.profileids].sort(), 'ZAT-07: the new people').toEqual([wsProfileIds.p0, wsProfileIds.p1].sort());
    expect(entry.filename).toBe('zat-second.xlsx');
    expect(entry.sheetpath, 'ZAT-07: a new sheet').not.toBe(first.sheetpath);
    expect(entry.uploadedby).toBe(wsProfileIds.mover);
    expect(await sheetStatus(page, entry.zoomsheet), 'ZAT-07: the new sheet is stored').toBe(200);
    await expect.poll(() => sheetStatus(page, first.zoomsheet), { message: 'ZAT-07: the replaced sheet leaves Storage', timeout: 30_000 }).toBe(404);

    await dialog.getByTestId('zat-done').click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText('2 people saved as attended.'), 'ZAT-07: the success message').toBeVisible({ timeout: 15_000 });
    await expect(zoom.getByTestId('wdash-zoom-attendance-count'), 'ZAT-07: the row reads the new count').toHaveText('2 attended', { timeout: 30_000 });
  });

  // ===========================================================================================
  // ZAT-08 — Delete
  // ===========================================================================================
  test('ZAT-08 Delete: Keep it keeps it; Delete removes the attendance and its sheet, and the call can be uploaded again', async ({ page }) => {
    test.setTimeout(240_000);
    const zoom = await openDashboard(page);
    const dialog = await openDialog(page, zoom);
    const first = await uploadAllFull(dialog, 'zat-del.xlsx', smallSheet(), 1);

    // Delete → the question → Keep it: nothing changes.
    await dialog.getByTestId('zat-delete').click();
    await expect(dialog.getByTestId('zat-delete-question'), 'ZAT-08: asks first').toContainText('1 person');
    await dialog.getByTestId('zat-delete-keep').click();
    await expect(dialog.getByTestId('zat-delete-question')).toHaveCount(0);
    await expect(dialog.getByTestId('zat-saved')).toBeVisible();
    expect(await saved(), 'ZAT-08: Keep it deleted nothing').not.toBeNull();

    // Delete → Delete.
    await dialog.getByTestId('zat-delete').click();
    await dialog.getByTestId('zat-delete-confirm').click();
    await expect(dialog, 'ZAT-08: the dialog closes').toHaveCount(0, { timeout: 30_000 });
    await expect(page.getByText('Zoom attendance deleted.'), 'ZAT-08: says so').toBeVisible({ timeout: 15_000 });
    await expect(zoom.getByTestId('wdash-zoom-attendance-note'), 'ZAT-08: back to nothing uploaded').toHaveText('Not uploaded yet', { timeout: 30_000 });
    await expect(zoom.getByTestId('wdash-zoom-attendance-btn')).toHaveAttribute('aria-label', 'Upload the attendance sheet');

    // [ASSERT] only this zoom call's key went; the rest of the settings doc stayed; the sheet left Storage.
    expect(await saved(), 'ZAT-08: the attendance is gone').toBeNull();
    const settings: any = await getDoc('workshopsettings', wsIds.W_DASH);
    expect(settings?.dashboardaccess?.[wsProfileIds.limited], 'ZAT-08: the dashboard access is left as it was')
      .toEqual([...wsLimitedGrants]);
    await expect.poll(() => sheetStatus(page, first.zoomsheet), { message: 'ZAT-08: the sheet leaves Storage', timeout: 30_000 }).toBe(404);
  });

  // ===========================================================================================
  // ZAT-09 — Replace and Delete never touch someone else's newer upload
  // ===========================================================================================
  test('ZAT-09 Replace and Delete refuse when someone else changed the attendance meanwhile', async ({ page }) => {
    test.setTimeout(240_000);
    const zoom = await openDashboard(page);
    const dialog = await openDialog(page, zoom);
    await uploadAllFull(dialog, 'zat-mine.xlsx', smallSheet(), 1);

    // Replace: a new sheet is matched, then someone else's upload lands before this one is saved.
    await dialog.getByTestId('zat-replace').click();
    await dialog.getByTestId('zat-file').setInputFiles({ name: 'zat-mine-2.xlsx', mimeType: XLSX_MIME, buffer: smallSheet() });
    await expect(dialog.getByTestId('zat-count-save')).toHaveText('1', { timeout: 30_000 });
    const c = await writeOtherEntry('zat-other-c', [wsLateIds.TWO]);
    await dialog.getByTestId('zat-upload').click();
    await expect(dialog.getByTestId('zat-other-note'), 'ZAT-09: the replacement is refused').toContainText('your sheet was not saved', { timeout: 60_000 });
    await expect(dialog.getByTestId('zat-saved-count'), 'ZAT-09: the dialog shows the other upload').toHaveText('1');
    await expect(dialog.getByTestId('zat-saved-person').filter({ hasText: wsLatePeople.two.name })).toHaveCount(1);
    expect((await saved()).sheetpath, 'ZAT-09: the other upload is untouched').toBe(c.sheetpath);

    // Delete: the dialog shows C; someone else replaces it with D before the delete lands.
    await dialog.getByTestId('zat-delete').click();
    const d = await writeOtherEntry('zat-other-d', [wsProfileIds.p0, wsLateIds.TWO]);
    await dialog.getByTestId('zat-delete-confirm').click();
    await expect(dialog.getByTestId('zat-other-note'), 'ZAT-09: the delete is refused').toContainText('nothing was deleted', { timeout: 30_000 });
    await expect(dialog.getByTestId('zat-saved-count'), 'ZAT-09: the dialog shows the newer upload').toHaveText('2');
    expect((await saved())?.sheetpath, 'ZAT-09: the newer upload is still there').toBe(d.sheetpath);
    await dialog.getByTestId('zat-done').click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText('Zoom attendance deleted.'), 'ZAT-09: no delete message').toHaveCount(0);
    await expect(zoom.getByTestId('wdash-zoom-attendance-count')).toHaveText('2 attended', { timeout: 30_000 });
  });

  // ===========================================================================================
  // ZAT-10 — "N attended" opens the side panel with those people
  // ===========================================================================================
  test('ZAT-10 "N attended" opens the side panel with exactly the people who attended', async ({ page }) => {
    test.setTimeout(180_000);
    // PRECONDITION write: an upload of p0 and Late Two (Late Two is in new_user_data only).
    await writeOtherEntry('zat-panel', [wsProfileIds.p0, wsLateIds.TWO]);
    const zoom = await openDashboard(page, 'limited');   // seeing who attended is open to everyone
    const count = zoom.getByTestId('wdash-zoom-attendance-count');
    await expect(count, 'ZAT-10: the saved count').toHaveText('2 attended', { timeout: 60_000 });
    await expect(count, 'ZAT-10: clickable once the names are in').toBeEnabled({ timeout: 90_000 });
    await count.click();
    await expect(page.getByTestId('wd-close-participant-panel-61'), 'ZAT-10: the side panel opens').toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('wdash-panel-heading'), 'ZAT-10: titled Attended').toHaveText('Attended');
    await expect(page.getByTestId('wdash-panel-title'), 'ZAT-10: for this zoom call').toContainText('Zoom attendance');
    const cards = page.locator('.participant-panel mat-card.participant-card');
    await expect(cards, 'ZAT-10: the two who attended').toHaveCount(2, { timeout: 30_000 });
    await expect(cards.filter({ hasText: wsP0SearchName })).toHaveCount(1);
    await expect(cards.filter({ hasText: wsLatePeople.two.name }), 'ZAT-10: a new_user_data name is shown').toHaveCount(1);
    await expect(cards.filter({ hasText: wsMetaNames.p1 }), 'ZAT-10: enrolled but not in the sheet → not listed').toHaveCount(0);
  });
});
