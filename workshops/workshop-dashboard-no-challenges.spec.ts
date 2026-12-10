// workshop-dashboard-no-challenges.spec.ts — the workshop dashboard with a workshop that has no challenges yet.
//
// WHAT IS TESTED (starlabs-angular, 2026-12-10):
//   A workshop whose Challenges tab was never saved has no `challenges` field (only that tab writes it). Once
//   someone is enrolled — the dashboard's Enroll dialog writes their participant workshop with `challenges: null` —
//   the dashboard used to throw "Cannot read properties of undefined (reading '0')": the progress row's current
//   step cell and Move next button read the workshop's challenges by index with no guard. Found by the hub CI run
//   of workshop-enrol-email.spec.ts (run 48530104264), whose workshop had no challenges. The reads are now guarded.
//
//   WNC-01  the row renders for the enrolled person: their name, an empty current-step cell, "Move Next" — and no
//           fatal console error (afterEach guard: the old crash logged 3).
//   WNC-02  the table search still works: the person's name keeps the row, a name nobody has hides it (the search
//           ran its filter on every row — the old filter threw on this workshop and stopped filtering).
//   WNC-03  Move next does nothing — no write, no "Failed to move participant" message (it used to fail with the
//           same TypeError).
//   WNC-04  [CONTROL] the same workshop and person once challenges exist: the current-step cell shows "1.1" and
//           Move next writes the step — so WNC-01/03's empty cell and no-write are the no-challenges case, not a
//           dead hook or a dead button.
//
// RECON (starlabs-angular working tree, 2026-12-10):
//   · route — app.routes.ts workshop_dashboard/:id → WorkshopDashboardComponent (the seeded admin has full
//     dashboard access: workshopAdminLists().dashboardAdmins, the same global list WMN relies on).
//   · workshop-dashboard.component.html — the `current` column: <div wd-cur-cell class="wdx-cur"> with
//     <span class="wdx-cur-i"> "{challenge}.{step}" shown only when the workshop has that challenge; the `action`
//     column: <button wd-move-participant-to-next-37> with getButtonText(participant).
//   · workshop-dashboard.component.ts — rebuildProgressFromMap turns the person's `challenges: null` into [];
//     moveParticipantToNext returns before any write when the workshop has no challenge at the current index;
//     the search box (no hook: placeholder "Search by name or email") filters on keyup via filterPredicate.
//
// THE WORLD (own docs, run-tagged, deleted in afterAll): workshop W_NOCHAL = a copy of W_DASH without
// `challenges`; p1 'enrolled' on it (ENR) with a participant workshop (PW) of `challenges: null` — the exact shape
// the Enroll dialog writes. beforeEach puts both back to that shape (WNC-04 adds challenges).
//
// HOOKS — prefix `wd` (workshop-dashboard.component.html): wd-cur-cell is NEW with this fix, so the hub-ahead guard
// (scripts/readiness/landed-specs.cjs) skips this FILE on app branches without it; wd-on-participant-click-39 and
// wd-move-participant-to-next-37 are long-landed.
//
// Single-doc reads + the dashboard's own workshopref == query — NO composite index needed.
import { test, expect, Page, Locator } from '@playwright/test';
import {
  wsIds, wsMetaNames, wsProfileIds, installWshopStubs, loginAsWshopAdmin, alignWorkshopMetadataNames,
  workshopAdminLists,
} from './support/wshop';
import { attachConsoleGuard, assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';
import { db, getDoc, pollUntil } from '../queue/support/firestore-admin';

const RUN = process.env.WSHOP_RUNID || 'wshop';
const W = `${RUN}_W_nochal`;
const ENR = `${RUN}_enr_nochal`;
const PW = `${RUN}_pw_nochal`;
const P1 = wsProfileIds.p1;
const TITLE = `No Challenges Workshop ${RUN}`;
const TAG = { testrunid: RUN, _testdata: true };
/** Long enough for a click's write (or its error) to have landed. */
const SETTLE_MS = 2_500;

const fsdb = () => db() as any;
const wRef = () => fsdb().collection('workshopconfiguration').doc(W);
// eslint-disable-next-line @typescript-eslint/no-var-requires
const FV = () => require('firebase-admin').firestore.FieldValue;   // the hub's copy — the same one db() uses

/** The challenges WNC-04 gives the workshop and the person: one challenge, two steps, none done. */
const CONTROL_CHALLENGES = [
  {
    type: 'challenge', challengeid: `${RUN}_nochal_ch0`, heading: 'Module One', subheading: 'Foundations',
    challenges: [
      { type: 'video', challengeid: `${RUN}_nochal_ch0_s0`, heading: 'Intro Video', status: '' },
      { type: 'video', challengeid: `${RUN}_nochal_ch0_s1`, heading: 'Deep Dive', status: '' },
    ],
  },
];

async function seedWorld(): Promise<void> {
  const base: any = (await fsdb().collection('workshopconfiguration').doc(wsIds.W_DASH).get()).data();
  if (!base) throw new Error('WNC precondition: the seeded W_DASH workshop must exist');
  delete base.challenges;
  await wRef().set({ ...base, docid: W, detailpage: { ...(base.detailpage || {}), title: TITLE }, ...TAG });
  await fsdb().collection('workshop participant enrolled').doc(ENR).set({
    docid: ENR, profileid: P1, status: 'enrolled', workshopref: wRef(),
    participantworkshopref: fsdb().collection('participant workshop').doc(PW), enrollmentdate: new Date(), ...TAG,
  });
  await fsdb().collection('participant workshop').doc(PW).set({
    docid: PW, profileid: P1, workshopref: wRef(),
    workshopparticipantenrolledRef: fsdb().collection('workshop participant enrolled').doc(ENR),
    challenges: null, created: new Date(), ...TAG,
  });
}

/** PRECONDITION reset: the workshop has no `challenges` field; the person's are null (the Enroll dialog's shape). */
async function resetWorld(): Promise<void> {
  await wRef().update({ challenges: FV().delete() });
  await fsdb().collection('participant workshop').doc(PW).set({ challenges: null }, { merge: true });
}

async function cleanWorld(): Promise<void> {
  await fsdb().collection('participant workshop').doc(PW).delete().catch(() => { });
  await fsdb().collection('workshop participant enrolled').doc(ENR).delete().catch(() => { });
  await wRef().delete().catch(() => { });
}

/** Open W_NOCHAL's dashboard and return its one progress row (p1's). */
async function openRow(page: Page): Promise<Locator> {
  await loginAsWshopAdmin(page);
  await page.goto(`/workshop_dashboard/${W}`, { waitUntil: 'domcontentloaded' });
  await expect(page).toHaveURL(new RegExp(`workshop_dashboard/${W}`), { timeout: 30_000 });
  const rows = page.getByTestId('wd-on-participant-click-39');
  await expect(rows.first(), 'the progress table must render the enrolled person').toBeVisible({ timeout: 90_000 });
  await expect(rows, 'precondition: the progress table lists p1 only').toHaveCount(1);
  return rows.first();
}

test.describe('Workshop dashboard — a workshop with no challenges yet (real UI)', () => {
  let guard: ConsoleGuard;
  test.beforeAll(async () => {
    await cleanWorld();
    await seedWorld();
    await alignWorkshopMetadataNames();
  });
  test.beforeEach(async ({ page }) => {
    await resetWorld();
    const w: any = (await getDoc('workshopconfiguration', W)) || {};
    expect('challenges' in w, 'precondition: the workshop has no challenges field').toBe(false);
    guard = attachConsoleGuard(page);
    await installWshopStubs(page);
  });
  test.afterEach(() => assertNoFatal(guard, 'dashboard with no challenges: no fatal console errors / pageerrors'));
  test.afterAll(async () => { await cleanWorld(); });

  // ===========================================================================================
  // WNC-01 — the row renders, with no current step
  // ===========================================================================================
  test('WNC-01 the enrolled person\'s row renders with no current step and Move Next, without a console error', async ({ page }) => {
    test.setTimeout(180_000);
    expect((await workshopAdminLists()).dashboardAdmins, 'WNC-01 precondition: admin has full dashboard access')
      .toContain(wsProfileIds.admin);
    const row = await openRow(page);
    await expect(row.locator('td.wdx-c-name'), 'WNC-01: the row is p1\'s').toContainText(wsMetaNames.p1, { timeout: 30_000 });
    const cur = row.getByTestId('wd-cur-cell');
    await expect(cur, 'WNC-01: the current-step cell is there').toHaveCount(1);
    await expect(cur.locator('.wdx-cur-i'), 'WNC-01: no current step to show').toHaveCount(0);
    await expect(row.getByTestId('wd-move-participant-to-next-37'), 'WNC-01: the button renders its text')
      .toContainText('Move Next', { timeout: 30_000 });
    // Past the dashboard's recalculation (the old crash logged during it) before the afterEach guard reads the console.
    await page.waitForTimeout(SETTLE_MS);
  });

  // ===========================================================================================
  // WNC-02 — the table search still filters
  // ===========================================================================================
  test('WNC-02 the table search keeps the row for the person\'s name and hides it for a name nobody has', async ({ page }) => {
    test.setTimeout(180_000);
    await openRow(page);
    const rows = page.getByTestId('wd-on-participant-click-39');
    const search = page.getByPlaceholder('Search by name or email');
    await search.click();
    await search.pressSequentially(wsMetaNames.p1.slice(0, 6));
    await expect(rows, 'WNC-02: the person\'s name keeps the row').toHaveCount(1, { timeout: 15_000 });
    await search.fill('');
    await search.pressSequentially(`zz-nobody-${RUN}`);
    await expect(rows, 'WNC-02: a name nobody has hides the row (the filter ran)').toHaveCount(0, { timeout: 15_000 });
  });

  // ===========================================================================================
  // WNC-03 — Move next has nothing to move
  // ===========================================================================================
  test('WNC-03 Move next writes nothing and shows no "Failed to move participant" message', async ({ page }) => {
    test.setTimeout(180_000);
    const row = await openRow(page);
    const move = row.getByTestId('wd-move-participant-to-next-37');
    await expect(move, 'WNC-03 precondition: Move Next is offered').toContainText('Move Next', { timeout: 30_000 });
    await expect(move).toBeEnabled();
    await move.click();
    await page.waitForTimeout(SETTLE_MS);
    const pw: any = await getDoc('participant workshop', PW);
    expect(pw?.challenges, 'WNC-03: nothing was written to the person\'s progress').toBeNull();
    await expect(page.getByText('Failed to move participant'), 'WNC-03: no failure message').toHaveCount(0);
    await expect(row, 'WNC-03: the row is still there').toBeVisible();
  });

  // ===========================================================================================
  // WNC-04 — [CONTROL] the same workshop once it has challenges
  // ===========================================================================================
  test('WNC-04 [CONTROL] with challenges, the same row shows its current step and Move next writes it', async ({ page }) => {
    test.setTimeout(180_000);
    await wRef().update({ challenges: CONTROL_CHALLENGES });
    await fsdb().collection('participant workshop').doc(PW).set({ challenges: CONTROL_CHALLENGES }, { merge: true });
    const row = await openRow(page);
    await expect(row.getByTestId('wd-cur-cell').locator('.wdx-cur-i'), 'WNC-04: the current step is challenge 1, step 1')
      .toHaveText('1.1', { timeout: 30_000 });
    const move = row.getByTestId('wd-move-participant-to-next-37');
    await expect(move, 'WNC-04: Move Next is offered').toContainText('Move Next', { timeout: 30_000 });
    await move.click();
    const after: any = await pollUntil(
      () => getDoc('participant workshop', PW),
      (d: any) => d?.challenges?.[0]?.challenges?.[0]?.status === 'completed',
      { label: 'WNC-04: step [0][0] → status "completed"', timeoutMs: 30_000 },
    );
    expect(after.challenges[0].challenges[0].manualcompletion, 'WNC-04: completed by hand').toBe(true);
    await expect(row.getByTestId('wd-cur-cell').locator('.wdx-cur-i'), 'WNC-04: the row moved on to step 2')
      .toHaveText('1.2', { timeout: 30_000 });
  });
});
