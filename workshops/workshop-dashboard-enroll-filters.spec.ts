// workshop-dashboard-enroll-filters.spec.ts — the workshop dashboard's new Enroll dialog, the side panel's email line and
// name-or-email search, and the Participant Progress Details filters (starlabs-angular 2026-12-01,
// specs/journals/2026-12-01-dashboard-enroll-and-table-filters.md).
//
//   WEF-01  Enroll dialog lists the not-yet-enrolled: existing participants (p2) AND still-new users (NU_B, tagged
//           "New user"); searching by email narrows to that person; an enrolled person (p0) is never offered; the
//           Existing / New users switch splits the list; picking shows a chip and the count; Cancel writes nothing.
//   WEF-02  Enroll writes ONE enrolled doc (status 'enrolled') + ONE participant-workshop doc even when Enroll is
//           double-clicked; the dialog closes; the person is no longer offered on the next open. [was workshops-deep WS-08]
//   WEF-03  Someone picked in the dialog who gets enrolled elsewhere meanwhile drops out of the list and the selection.
//   WEF-04  Side panel: each person's email under the name; the search matches an email.
//   WEF-05  Table filters: Show (New / Existing users), Status, Journey (incl. "No journey"), Current challenge, Customer
//           status, Tag (incl. "No tag"); the count says "x of y"; Clear brings every row back.
//
// Recon: starlabs-angular src/app/New-Workshop/workshop-dashboard/
//   • enroll/enroll.component.{ts,html} — list = participant directory (participant metadata) + the dashboard's still-new
//     new_user_data people, minus everyone with an enrolled doc for the workshop (live). Enroll is disabled while saving;
//     just before writing it re-checks each pick on the server; one batch per save.
//   • enroll/enroll-candidates.ts, workshop-dashboard.table-filters.ts — the rules, unit-tested in the app.
//   • The progress table shows only status 'enrolled' rows that have a participant workshop doc (rebuildProgressFromMap).
//
// THE WORLD (seedWorld, on W_DASH, removed by clearWorld):
//   p0  — seeded: participant metadata, enrolled, 50% (Module One 1/2), journey JRN_BIG, customer status 'active', no tag
//   E1  — participant metadata "WEF Existing <run>", enrolled, 100%, journey JRN_AUD (named), customer status 'lapsed',
//         enrolled doc tagged WS Segment
//   N1  — new_user_data "WEF New <run>" (still new), enrolled, 0%, no journey, no tag
//   p2  — seeded participant metadata, NOT enrolled (WEF-02 enrolls and then removes it)
//   NU_B — seeded new_user_data, still new, NOT enrolled
//
// Hooks — one prefix per component:
//   enr (enroll/enroll.component.html): enr-dialog, enr-close, enr-search, enr-search-clear, enr-who-all,
//     enr-who-existing, enr-who-new, enr-option, enr-option-check, enr-option-name, enr-option-email, enr-option-new,
//     enr-selected, enr-chip, enr-chip-remove, enr-clear-selection, enr-count, enr-cancel-2, enr-enroll-1, enr-empty,
//     and the states no seeded world reaches (asserted absent): enr-loading, enr-loading-existing, enr-loading-new,
//     enr-load-error, enr-existing-failed, enr-new-failed, enr-more, enr-more-count, enr-error, enr-slow.
//   wd / wdash (workshop-dashboard.component.html): wdash-progress-wait, wdash-progress-wait-block (asserted gone once
//     progress is in — the wait itself cannot be held: holding a Listen request stalls every later read), wd-manualenroll-5, wd-side-email, wd-side-search-85, wd-table-count,
//     wd-table-filter-people, wd-table-people-new, wd-table-people-existing, wd-table-filter-status,
//     wd-table-filter-journey, wd-table-journey-option, wd-table-journey-none, wd-table-filter-challenge,
//     wd-table-challenge-option, wd-table-filter-cstatus, wd-table-cstatus-option, wd-table-filter-tag,
//     wd-table-tag-option, wd-table-tag-none, wd-clear-table-filters-36.
import { test, expect, Page, Locator } from '@playwright/test';
import {
  wsIds, wsProfileIds, wsAddIds, wsMetaNames, wsAudienceNames, wsExportTags, installWshopStubs, loginAsWshopMover,
  cleanEnrollmentForP2, alignWorkshopMetadataNames,
} from './support/wshop';
import { attachConsoleGuard, assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';
import { db, getDoc, countWhere, queryWhere, pollUntil } from '../queue/support/firestore-admin';

const RUN = process.env.WSHOP_RUNID || 'wshop';
const IDS = {
  E1: `${RUN}_pf_wef_e1`,
  N1: `${RUN}_pf_wef_n1`,
  ENR_E1: `${RUN}_enr_wef_e1`,
  ENR_N1: `${RUN}_enr_wef_n1`,
  PW_E1: `${RUN}_pw_wef_e1`,
  PW_N1: `${RUN}_pw_wef_n1`,
};
const PEOPLE = {
  e1: { name: `WEF Existing ${RUN}`, email: `wef.existing.${RUN}@example.com` },
  n1: { name: `WEF New ${RUN}`, email: `wef.new.${RUN}@example.com` },
};
const ROW = 'table.progress-table tr.mat-mdc-row, table.progress-table tr[mat-row]';

const module = (done: [boolean, boolean]) => [{
  type: 'challenge', challengeid: `${RUN}_ch0`, heading: 'Module One', subheading: 'Foundations',
  challenges: [
    { type: 'video', challengeid: `${RUN}_ch0_s0`, heading: 'Intro Video', status: done[0] ? 'completed' : '' },
    { type: 'video', challengeid: `${RUN}_ch0_s1`, heading: 'Deep Dive', status: done[1] ? 'completed' : '' },
  ],
}];

async function seedWorld(): Promise<void> {
  const fs = db() as any;
  const now = new Date();
  const dash = fs.collection('workshopconfiguration').doc(wsIds.W_DASH);
  const enr = (id: string) => fs.collection('workshop participant enrolled').doc(id);
  const pw = (id: string) => fs.collection('participant workshop').doc(id);
  await Promise.all([
    fs.collection('participant metadata').doc(IDS.E1).set({
      docid: IDS.E1, profileid: IDS.E1, name: PEOPLE.e1.name, email: PEOPLE.e1.email,
      phonenumber: '9999900077', countrycode: '+91', customerstatus: 'lapsed', activejourney: wsAddIds.JRN_AUD, testrunid: RUN,
    }),
    fs.collection('new_user_data').doc(IDS.N1).set({
      docid: IDS.N1, name: PEOPLE.n1.name, email: PEOPLE.n1.email, phonenumber: '9999900078', created: now, testrunid: RUN,
    }),
    enr(IDS.ENR_E1).set({
      docid: IDS.ENR_E1, profileid: IDS.E1, status: 'enrolled', workshopref: dash, participantworkshopref: pw(IDS.PW_E1),
      enrollmentdate: now, tags: [wsExportTags.segment.id], testrunid: RUN,
    }),
    enr(IDS.ENR_N1).set({
      docid: IDS.ENR_N1, profileid: IDS.N1, status: 'enrolled', workshopref: dash, participantworkshopref: pw(IDS.PW_N1),
      enrollmentdate: now, testrunid: RUN,
    }),
    pw(IDS.PW_E1).set({
      docid: IDS.PW_E1, profileid: IDS.E1, workshopref: dash, workshopparticipantenrolledRef: enr(IDS.ENR_E1),
      challenges: module([true, true]), created: now, testrunid: RUN,
    }),
    pw(IDS.PW_N1).set({
      docid: IDS.PW_N1, profileid: IDS.N1, workshopref: dash, workshopparticipantenrolledRef: enr(IDS.ENR_N1),
      challenges: module([false, false]), created: now, testrunid: RUN,
    }),
  ]);
}

async function clearWorld(): Promise<void> {
  const fs = db() as any;
  await Promise.all([
    fs.collection('participant metadata').doc(IDS.E1).delete(),
    fs.collection('new_user_data').doc(IDS.N1).delete(),
    fs.collection('workshop participant enrolled').doc(IDS.ENR_E1).delete(),
    fs.collection('workshop participant enrolled').doc(IDS.ENR_N1).delete(),
    fs.collection('participant workshop').doc(IDS.PW_E1).delete(),
    fs.collection('participant workshop').doc(IDS.PW_N1).delete(),
  ]);
}

async function openDashboard(page: Page): Promise<void> {
  await loginAsWshopMover(page);
  await page.goto(`/workshop_dashboard/${wsIds.W_DASH}`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator(ROW).filter({ hasText: PEOPLE.e1.name }).first(), 'the seeded rows render').toBeVisible({ timeout: 90_000 });
}

async function openEnroll(page: Page): Promise<Locator> {
  await page.getByTestId('wd-manualenroll-5').click();
  const dialog = page.getByTestId('enr-dialog');
  await expect(dialog, 'the Enroll dialog opens').toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('enr-loading'), 'the list has loaded').toHaveCount(0, { timeout: 30_000 });
  return dialog;
}

const option = (page: Page, text: string) => page.getByTestId('enr-option').filter({ hasText: text });

async function search(page: Page, text: string): Promise<void> {
  await page.getByTestId('enr-search').fill(text);
}

/**
 * Search, wait until the list has narrowed to exactly one row, then tick it. The app redraws on the next animation
 * frame (coalesced change detection), so acting straight after fill() can hit the old, longer list.
 */
async function pickOne(page: Page, text: string): Promise<void> {
  await search(page, text);
  await expect(page.getByTestId('enr-option'), `exactly one person matches ${text}`).toHaveCount(1, { timeout: 30_000 });
  await page.getByTestId('enr-option-check').check();
}

// participant metadata's name / email are CF-owned (rewritten to the actor's email); alignWorkshopMetadataNames() in
// beforeEach makes that true whichever lands first. The dialog reads participant metadata, so search by that.
const p2Email = () => wsMetaNames.p2.toLowerCase();

test.describe('Workshop dashboard — Enroll dialog, side panel email, table filters', () => {
  let guard: ConsoleGuard;
  test.beforeEach(async ({ page }) => {
    guard = attachConsoleGuard(page);
    await installWshopStubs(page);
    await cleanEnrollmentForP2();
    await alignWorkshopMetadataNames();
    await seedWorld();
  });
  test.afterEach(async () => {
    await cleanEnrollmentForP2();
    await clearWorld();
    assertNoFatal(guard, 'enroll + filters: no fatal console errors / pageerrors');
  });

  test('WEF-01 Enroll lists existing participants and new users, searchable by email; enrolled people are left out', async ({ page }) => {
    const p2Meta: any = await getDoc('participant metadata', wsProfileIds.p2);
    const nuB: any = await getDoc('new_user_data', wsAddIds.NU_B);
    expect(nuB?.movedtoexist, 'precondition: NU_B is still new').not.toBe(true);
    await openDashboard(page);
    await openEnroll(page);

    // Every state no seeded world reaches is absent once loaded.
    await expect(page.getByTestId('enr-loading-existing')).toHaveCount(0);
    await expect(page.getByTestId('enr-loading-new')).toHaveCount(0);
    await expect(page.getByTestId('enr-load-error')).toHaveCount(0);
    await expect(page.getByTestId('enr-existing-failed')).toHaveCount(0);
    await expect(page.getByTestId('enr-new-failed')).toHaveCount(0);
    await expect(page.getByTestId('enr-error')).toHaveCount(0);
    await expect(page.getByTestId('enr-slow')).toHaveCount(0);
    await expect(page.getByTestId('enr-more'), 'fewer than a page of people: no Show more').toHaveCount(0);
    await expect(page.getByTestId('enr-more-count')).toHaveCount(0);
    await expect(page.getByTestId('enr-selected'), 'nothing picked yet').toHaveCount(0);
    await expect(page.getByTestId('enr-enroll-1'), 'WEF-01: Enroll is off until someone is picked').toBeDisabled();
    await expect(page.getByTestId('enr-count')).toHaveText(/Pick one or more people/);

    // An existing participant, found by email: one row, name + email, no New user tag.
    await search(page, p2Email());
    await expect(page.getByTestId('enr-option'), 'WEF-01: the email narrows to one person').toHaveCount(1);
    await expect(page.getByTestId('enr-option-name')).toHaveText(p2Meta.name);
    await expect(page.getByTestId('enr-option-email')).toHaveText(p2Meta.email);
    await expect(page.getByTestId('enr-option-new'), 'WEF-01: p2 is not a new user').toHaveCount(0);

    // A still-new user (never offered by the old dialog), tagged.
    await search(page, nuB.email);
    await expect(page.getByTestId('enr-option'), 'WEF-01: the new user is offered').toHaveCount(1);
    await expect(page.getByTestId('enr-option-new'), 'WEF-01: tagged New user').toHaveText(/New user/);

    // Negative controls: enrolled people (p0, E1 and the new user N1) are never offered.
    const p0Meta: any = await getDoc('participant metadata', wsProfileIds.p0);
    for (const email of [p0Meta.email, PEOPLE.e1.email, PEOPLE.n1.email]) {
      await search(page, email);
      await expect(page.getByTestId('enr-option'), `WEF-01: enrolled ${email} is not offered`).toHaveCount(0);
      await expect(page.getByTestId('enr-empty')).toHaveText(/No one matches/);
    }
    await page.getByTestId('enr-search-clear').click();
    await expect(page.getByTestId('enr-search')).toHaveValue('');

    // Existing / New users split.
    await page.getByTestId('enr-who-new').click();
    await expect(option(page, nuB.email), 'WEF-01: New users keeps NU_B').toHaveCount(1);
    await expect(option(page, p2Meta.email), 'WEF-01: New users drops p2').toHaveCount(0);
    const rows = page.getByTestId('enr-option');
    const n = await rows.count();
    expect(n, 'WEF-01: some new users are listed').toBeGreaterThan(0);
    await expect(page.getByTestId('enr-option-new'), 'WEF-01: every row under New users is tagged').toHaveCount(n);
    await page.getByTestId('enr-who-existing').click();
    await expect(option(page, p2Meta.email), 'WEF-01: Existing keeps p2').toHaveCount(1);
    await expect(page.getByTestId('enr-option-new'), 'WEF-01: no tag under Existing').toHaveCount(0);
    await page.getByTestId('enr-who-all').click();

    // Pick, chip, remove, pick again, clear all.
    await pickOne(page, p2Email());
    await expect(page.getByTestId('enr-chip'), 'WEF-01: the pick shows as a chip').toHaveCount(1);
    await expect(page.getByTestId('enr-count')).toHaveText('1 selected');
    await expect(page.getByTestId('enr-enroll-1')).toBeEnabled();
    await page.getByTestId('enr-chip-remove').click();
    await expect(page.getByTestId('enr-chip')).toHaveCount(0);
    await expect(page.getByTestId('enr-option-check')).not.toBeChecked();
    await page.getByTestId('enr-option-check').check();
    await page.getByTestId('enr-clear-selection').click();
    await expect(page.getByTestId('enr-selected')).toHaveCount(0);

    // Cancel writes nothing.
    await page.getByTestId('enr-option-check').check();
    await page.getByTestId('enr-cancel-2').click();
    await expect(page.getByTestId('enr-dialog')).toHaveCount(0);
    const dash = (db() as any).collection('workshopconfiguration').doc(wsIds.W_DASH);
    expect(await countWhere('workshop participant enrolled', [['workshopref', '==', dash], ['profileid', '==', wsProfileIds.p2]]),
      'WEF-01: Cancel enrolled nobody').toBe(0);

    // The ✕ closes it too.
    await openEnroll(page);
    await page.getByTestId('enr-close').click();
    await expect(page.getByTestId('enr-dialog')).toHaveCount(0);
  });

  test('WEF-02 a double-clicked Enroll writes one enrolment; the person is not offered again', async ({ page }) => {
    const dash = (db() as any).collection('workshopconfiguration').doc(wsIds.W_DASH);
    const before = await countWhere('workshop participant enrolled', [['workshopref', '==', dash]]);
    const pwBefore = await countWhere('participant workshop', [['workshopref', '==', dash]]);
    await openDashboard(page);
    await openEnroll(page);
    await pickOne(page, p2Email());
    await page.getByTestId('enr-enroll-1').dblclick();
    await expect(page.getByTestId('enr-dialog'), 'WEF-02: the dialog closes after saving').toHaveCount(0, { timeout: 30_000 });
    await pollUntil(() => countWhere('workshop participant enrolled', [['workshopref', '==', dash]]), (c) => c === before + 1,
      { label: `WEF-02: enrolled → ${before + 1}`, timeoutMs: 20_000 });
    // Settle, then make sure no second write trails in.
    await page.waitForTimeout(2_000);
    const enr = await queryWhere('workshop participant enrolled', [['workshopref', '==', dash], ['profileid', '==', wsProfileIds.p2]]);
    expect(enr.length, 'WEF-02: exactly one enrolled doc for p2').toBe(1);
    expect((enr[0] as any).status, "WEF-02: enrolled with status 'enrolled' (as the old dialog)").toBe('enrolled');
    const pwDoc = await queryWhere('participant workshop', [['workshopref', '==', dash], ['profileid', '==', wsProfileIds.p2]]);
    expect(pwDoc.length, 'WEF-02: one participant workshop doc for p2').toBe(1);
    expect(Array.isArray((pwDoc[0] as any).challenges), 'WEF-02: it carries the workshop challenges').toBe(true);
    expect(await countWhere('participant workshop', [['workshopref', '==', dash]]), 'WEF-02: exactly one participant workshop doc')
      .toBe(pwBefore + 1);

    await openEnroll(page);
    await search(page, p2Email());
    await expect(page.getByTestId('enr-option'), 'WEF-02: p2 is enrolled now, so not offered').toHaveCount(0);
  });

  test('WEF-03 a pick enrolled elsewhere meanwhile drops out of the list and the selection', async ({ page }) => {
    await openDashboard(page);
    await openEnroll(page);
    await pickOne(page, p2Email());
    await expect(page.getByTestId('enr-chip')).toHaveCount(1);
    // Another admin enrols p2 while this dialog is open.
    const fs = db() as any;
    await fs.collection('workshop participant enrolled').add({
      profileid: wsProfileIds.p2, status: 'enrolled', workshopref: fs.collection('workshopconfiguration').doc(wsIds.W_DASH),
      enrollmentdate: new Date(),
    });
    await expect(page.getByTestId('enr-option'), 'WEF-03: p2 leaves the list').toHaveCount(0, { timeout: 20_000 });
    await expect(page.getByTestId('enr-chip'), 'WEF-03: and the selection').toHaveCount(0);
    await expect(page.getByTestId('enr-enroll-1')).toBeDisabled();
  });

  test('WEF-04 the side panel shows each email and searches by it', async ({ page }) => {
    await openDashboard(page);
    await page.getByTestId('wd-on-metric-click-6').click();
    const card = (text: string) => page.locator('.participant-panel mat-card.participant-card').filter({ hasText: text });
    await expect(card(PEOPLE.e1.name).getByTestId('wd-side-email'), 'WEF-04: email under the name').toHaveText(PEOPLE.e1.email, { timeout: 30_000 });
    await expect(card(PEOPLE.n1.name).getByTestId('wd-side-email'), 'WEF-04: a new user\'s email too').toHaveText(PEOPLE.n1.email);
    await page.getByTestId('wd-side-search-85').fill(PEOPLE.n1.email.toUpperCase());
    await expect(page.locator('.participant-panel mat-card.participant-card'), 'WEF-04: the email finds one person').toHaveCount(1);
    await expect(card(PEOPLE.n1.name)).toBeVisible();
    await page.getByTestId('wd-side-search-85').fill(`wef.existing.${RUN}`);
    await expect(page.locator('.participant-panel mat-card.participant-card')).toHaveCount(1);
    await expect(card(PEOPLE.e1.name)).toBeVisible();
  });

  test('WEF-05 the progress table filters by people, status, journey, challenge, customer status and tag', async ({ page }) => {
    const p0Meta: any = await getDoc('participant metadata', wsProfileIds.p0);
    await openDashboard(page);
    const rows = page.locator(ROW);
    const row = (name: string) => rows.filter({ hasText: name });
    const all = await rows.count();
    expect(all, 'WEF-05: p0, E1 and N1 are rows').toBeGreaterThanOrEqual(3);
    // The page now shows before the progress docs land (2026-12-01): their figures carry wdash-progress-wait and their
    // sections wdash-progress-wait-block until then. Once rows are in, neither is left anywhere on the page.
    await expect(page.getByTestId('wdash-progress-wait'), 'WEF-05: no progress figure still loading').toHaveCount(0);
    await expect(page.getByTestId('wdash-progress-wait-block'), 'WEF-05: no section still loading progress').toHaveCount(0);
    await expect(page.getByTestId('wd-clear-table-filters-36'), 'WEF-05: nothing to clear yet').toHaveCount(0);

    const pick = async (pill: string, opt: Locator) => {
      if (pill === 'wd-table-filter-people') await page.getByTestId('wd-table-filter-people').click();
      if (pill === 'wd-table-filter-status') await page.getByTestId('wd-table-filter-status').click();
      if (pill === 'wd-table-filter-journey') await page.getByTestId('wd-table-filter-journey').click();
      if (pill === 'wd-table-filter-challenge') await page.getByTestId('wd-table-filter-challenge').click();
      if (pill === 'wd-table-filter-cstatus') await page.getByTestId('wd-table-filter-cstatus').click();
      if (pill === 'wd-table-filter-tag') await page.getByTestId('wd-table-filter-tag').click();
      await opt.click();
      if (await page.locator('.mat-mdc-select-panel').count()) await page.keyboard.press('Escape');
      await expect(page.locator('.mat-mdc-select-panel')).toHaveCount(0);
    };
    const clear = async () => {
      await page.getByTestId('wd-clear-table-filters-36').click();
      await expect(rows).toHaveCount(all);
    };

    // Show: New users / Existing users.
    await expect(page.getByTestId('wd-table-filter-people')).not.toHaveClass(/mat-mdc-select-disabled/, { timeout: 60_000 });
    await pick('wd-table-filter-people', page.getByTestId('wd-table-people-new'));
    await expect(row(PEOPLE.n1.name), 'WEF-05: New users keeps N1').toHaveCount(1);
    await expect(row(PEOPLE.e1.name), 'WEF-05: New users drops E1').toHaveCount(0);
    await expect(row(p0Meta.name), 'WEF-05: New users drops p0').toHaveCount(0);
    await expect(page.getByTestId('wd-table-count'), 'WEF-05: the count says x of y').toContainText(` of ${all} participants`);
    await pick('wd-table-filter-people', page.getByTestId('wd-table-people-existing'));
    await expect(row(PEOPLE.n1.name), 'WEF-05: Existing drops N1').toHaveCount(0);
    await expect(row(PEOPLE.e1.name)).toHaveCount(1);
    await expect(row(p0Meta.name)).toHaveCount(1);
    await clear();

    // Status, on a workshop that is not category-based.
    await pick('wd-table-filter-status', page.getByRole('option', { name: 'Completed' }));
    await expect(row(PEOPLE.e1.name), 'WEF-05: Completed keeps E1 (100%)').toHaveCount(1);
    await expect(row(p0Meta.name), 'WEF-05: Completed drops p0 (50%)').toHaveCount(0);
    await pick('wd-table-filter-status', page.getByRole('option', { name: 'Not Started' }));
    await expect(row(PEOPLE.n1.name), 'WEF-05: Not Started keeps N1 (0%)').toHaveCount(1);
    await expect(row(PEOPLE.e1.name)).toHaveCount(0);
    await clear();

    // Journey: a named journey, and "No journey".
    await pick('wd-table-filter-journey', page.getByTestId('wd-table-journey-option').filter({ hasText: wsAudienceNames.journey }));
    await expect(row(PEOPLE.e1.name), 'WEF-05: the journey keeps E1').toHaveCount(1);
    await expect(row(p0Meta.name), 'WEF-05: p0 is on another journey').toHaveCount(0);
    await expect(row(PEOPLE.n1.name)).toHaveCount(0);
    await clear();
    await pick('wd-table-filter-journey', page.getByTestId('wd-table-journey-none'));
    await expect(row(PEOPLE.n1.name), 'WEF-05: No journey keeps N1').toHaveCount(1);
    await expect(row(PEOPLE.e1.name)).toHaveCount(0);
    await clear();

    // Current challenge: the workshop's one challenge, numbered from 1 — everyone is on it.
    await pick('wd-table-filter-challenge', page.getByTestId('wd-table-challenge-option').filter({ hasText: '1. Module One' }));
    await expect(rows, 'WEF-05: everyone is on challenge 1').toHaveCount(all);
    await clear();

    // Customer status.
    await pick('wd-table-filter-cstatus', page.getByTestId('wd-table-cstatus-option').filter({ hasText: /^\s*lapsed\s*$/ }));
    await expect(row(PEOPLE.e1.name), 'WEF-05: lapsed keeps E1').toHaveCount(1);
    await expect(row(p0Meta.name), 'WEF-05: p0 is active').toHaveCount(0);
    await clear();

    // Tag (names are read when the filter first opens), and "No tag".
    await pick('wd-table-filter-tag', page.getByTestId('wd-table-tag-option').filter({ hasText: wsExportTags.segment.name }));
    await expect(row(PEOPLE.e1.name), 'WEF-05: the tag keeps E1').toHaveCount(1);
    await expect(row(PEOPLE.n1.name)).toHaveCount(0);
    await clear();
    await pick('wd-table-filter-tag', page.getByTestId('wd-table-tag-none'));
    await expect(row(PEOPLE.n1.name), 'WEF-05: No tag keeps N1').toHaveCount(1);
    await expect(row(PEOPLE.e1.name)).toHaveCount(0);
    await clear();
    await expect(page.getByTestId('wd-table-count')).not.toContainText(' of ');
  });
});
