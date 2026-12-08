// workshop-dashboard-move-next-claimed.spec.ts — the workshop dashboard's "Move to next" keeps `claimed`.
//
// WHAT IS TESTED (starlabs-angular, operator 2026-12-08):
//   When staff move a person on, the step they are on is REWRITTEN from the workshop's copy and marked completed by
//   hand. `claimed: true` on the person's step is written only by the claimWorkshopCallPopup function (offer
//   "Enable send message": the first tap claims and sends the WhatsApp/email, any later tap finds it claimed and
//   sends nothing). The rewrite used to drop it, so the person's next tap sent everything again. It is now kept.
//
//   WMC-01  p0's CURRENT step carries claimed: true → Move next → the app's write marks it completed by hand
//           (status 'completed', manualcompletion true, a server Timestamp in `completed`, the workshop copy's
//           heading over the person's stale one) AND it still carries claimed: true; nothing else of the person's
//           step comes along.
//   WMC-02  [NEGATIVE CONTROL] p0's current step has NO claimed (the step before it does) → Move next → the same
//           completed write with NO `claimed` key at all; the claimed flag on the earlier step is untouched (the
//           move rewrites the current step only, and never borrows a neighbour's flag).
//
// RECON (starlabs-angular working tree, 2026-12-08):
//   · route — app.routes.ts:303  workshop_dashboard/:id → WorkshopDashboardComponent (authGuard).
//   · workshop-dashboard.component.ts:3334 moveParticipantToNext — can('movenext') gate (:3335), no confirm dialog;
//     updateChallengeProgress (:3390) builds the step with completedSubChallengeFrom (:3398) and, once every step of
//     the set is done, rewrites the set from the workshop copy too (:3404, the step array goes with it); one
//     updateDoc on the enrolled doc's participantworkshopref (:3358).
//   · workshop-dashboard.engine.ts:878 completedSubChallengeFrom(workshopSub, personSub, now) — the merge, with its
//     unit cases in workshop-dashboard.engine.unit.spec.ts ("completedSubChallengeFrom — Move to next keeps claimed").
//   · the progress table lists only enrolled docs with status 'enrolled' (rebuildProgressFromMap, :1669/:1674), so
//     on W_DASH the table has exactly one row: p0 (p1 is 'enrollednotstarted').
//   · workshop-dashboardv2.component.ts carries the same merge, but v2 is not routed or imported anywhere (only
//     comments name it) — it is covered by the unit cases only.
//
// THE SEEDED WORLD (seed-workshops.js §4c/§5 + this file):
//   · W_DASH (workshopconfiguration): one set "Module One" with two video steps; step [1] is `${RUN}_ch0_s1`
//     "Deep Dive". Read here as the oracle for the rewrite, never written.
//   · PW_A (participant workshop of p0, enrolled 'enrolled' via ENR_A): this file overwrites its `challenges`
//     before each case — step [0] completed, step [1] current (status '') with a STALE person heading, and
//     `claimed: true` on [1] (WMC-01) or on [0] only (WMC-02). Restored to the seed shape after every case
//     (resetParticipantWorkshopP0). Nothing else is created; nothing to delete.
//   · actor: the seeded `admin` — on "Workshop Admin".workshopdashboardadmin, so every dashboard action incl. Move next.
//
// ANTI-CIRCULARITY: the oracle for every rewritten field is what the APP wrote into PW_A, read back with the admin
// SDK, compared with the WORKSHOP copy (which the test never writes): status / manualcompletion / the Timestamp
// are absent from the seeded step, and the heading the test seeds differs from the workshop's. `claimed: true`
// is a value the test seeded — WMC-01 is a SURVIVES check, made meaningful by the rest of the step being provably
// rewritten in the same write. WMC-02 pairs it with the negative (no claimed in → no claimed key out) and carries
// its own positive half (the same completed write landed).
//
// HOOKS — prefix `wd` (workshop-dashboard.component.html): wd-on-participant-click-39 (the progress-table row),
// wd-move-participant-to-next-37 (its Move next button). Both are long-landed; this change adds NO hook, so the
// hub-ahead guard (scripts/readiness/landed-specs.cjs) cannot gate this file: on an app branch without the fix
// WMC-01 fails. Land the app change in `development` before this spec reaches hub main.
//
// Single-doc reads only — NO composite index needed.
import { test, expect, Page, Locator } from '@playwright/test';
import {
  wsIds, wsProfileIds, installWshopStubs, loginAsWshopAdmin, resetParticipantWorkshopP0, workshopAdminLists,
} from './support/wshop';
import { attachConsoleGuard, assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';
import { db, getDoc, pollUntil } from '../queue/support/firestore-admin';

const RUN = process.env.WSHOP_RUNID || 'wshop';
/** The person's own, stale copy of the step's heading — the workshop copy's heading must replace it. */
const PERSON_HEADING = `Deep Dive (person copy) ${RUN}`;

/** p0's steps before the move: [0] completed, [1] current. `claimed: true` on whichever step the case names. */
async function seedP0Steps(claimedOn: 'current' | 'previous'): Promise<void> {
  const claimed = { claimed: true };
  await (db() as any).collection('participant workshop').doc(wsIds.PW_A).set({
    challenges: [
      {
        type: 'challenge', challengeid: `${RUN}_ch0`, heading: 'Module One',
        challenges: [
          { type: 'video', challengeid: `${RUN}_ch0_s0`, heading: 'Intro Video', status: 'completed',
            ...(claimedOn === 'previous' ? claimed : {}) },
          { type: 'video', challengeid: `${RUN}_ch0_s1`, heading: PERSON_HEADING, status: '',
            ...(claimedOn === 'current' ? claimed : {}) },
        ],
      },
    ],
  }, { merge: true });
}

/** The workshop's own copy of step [0][1] — what the app rewrites the person's step from. */
async function workshopStep(): Promise<any> {
  const ws: any = await getDoc('workshopconfiguration', wsIds.W_DASH);
  return ws?.challenges?.[0]?.challenges?.[1];
}

/** Open W_DASH and return its one progress row (p0's). */
async function openP0Row(page: Page): Promise<Locator> {
  await loginAsWshopAdmin(page);
  await page.goto(`/workshop_dashboard/${wsIds.W_DASH}`, { waitUntil: 'domcontentloaded' });
  await expect(page).toHaveURL(new RegExp(`workshop_dashboard/${wsIds.W_DASH}`), { timeout: 30_000 });
  const rows = page.getByTestId('wd-on-participant-click-39');
  await expect(rows.first(), 'the progress table must render its row').toBeVisible({ timeout: 90_000 });
  // Only p0 is 'enrolled' with a participant workshop doc on W_DASH — so this row is p0's, and the click below
  // can never move anyone else. (The read-back of PW_A proves it again.)
  await expect(rows, 'precondition: the progress table lists p0 only').toHaveCount(1);
  return rows.first();
}

/** Wait for the app's write on step [0][1], then return that step and its neighbour. */
async function movedSteps(label: string): Promise<{ s0: any; s1: any }> {
  const after: any = await pollUntil(
    () => getDoc('participant workshop', wsIds.PW_A),
    (d: any) => d?.challenges?.[0]?.challenges?.[1]?.status === 'completed',
    { label, timeoutMs: 30_000 },
  );
  return { s0: after.challenges[0].challenges[0], s1: after.challenges[0].challenges[1] };
}

test.describe('Workshop dashboard — Move to next keeps claimed (real UI, anti-circular)', () => {
  let guard: ConsoleGuard;
  test.beforeEach(async ({ page }) => {
    guard = attachConsoleGuard(page);
    await installWshopStubs(page);
  });
  test.afterEach(async () => {
    try {
      await resetParticipantWorkshopP0();
    } finally {
      assertNoFatal(guard, 'move next keeps claimed: no fatal console errors / pageerrors');
    }
  });

  // ===========================================================================================
  // WMC-01 — claimed: true on the current step survives the rewrite
  // ===========================================================================================
  test('WMC-01 Move next completes the current step from the workshop copy and keeps its claimed: true', async ({ page }) => {
    test.setTimeout(180_000);
    expect((await workshopAdminLists()).dashboardAdmins, 'WMC-01 precondition: admin has full dashboard access')
      .toContain(wsProfileIds.admin);
    const wStep = await workshopStep();
    expect(wStep?.heading, 'WMC-01 precondition: the workshop copy of step [0][1] exists').toBeTruthy();
    expect(wStep.heading, 'WMC-01 precondition: the person heading differs from the workshop one').not.toBe(PERSON_HEADING);
    expect('claimed' in wStep, 'WMC-01 precondition: the workshop copy carries no claimed of its own').toBe(false);

    await seedP0Steps('current');
    const before: any = await getDoc('participant workshop', wsIds.PW_A);
    const b1 = before?.challenges?.[0]?.challenges?.[1];
    expect(b1?.claimed, 'WMC-01 precondition: the current step is claimed').toBe(true);
    expect(b1?.status, 'WMC-01 precondition: the current step is not completed').not.toBe('completed');
    expect('manualcompletion' in b1, 'WMC-01 precondition: no manualcompletion yet').toBe(false);

    const row = await openP0Row(page);
    const move = row.getByTestId('wd-move-participant-to-next-37');
    await expect(move, 'WMC-01: p0 is at 50% — Move Next is offered').toContainText('Move Next', { timeout: 30_000 });
    await expect(move).toBeEnabled();
    await move.click();

    // [ASSERT] the app's write — read back from the emulator.
    const { s1 } = await movedSteps('WMC-01: step [0][1] → status "completed"');
    expect(s1.status, 'WMC-01: completed').toBe('completed');
    expect(s1.manualcompletion, 'WMC-01: completed by hand').toBe(true);
    expect(typeof s1.completed?.toDate, 'WMC-01: the app stamped a Timestamp').toBe('function');
    expect(s1.heading, 'WMC-01: rewritten from the workshop copy, not the person\'s').toBe(wStep.heading);
    // [SURVIVES] the fix: the person's claim is still there, so their next tap on the offer sends nothing.
    expect(s1.claimed, 'WMC-01: claimed: true kept through the rewrite').toBe(true);
    // [ASSERT] nothing else of the person's step came along: the workshop copy's keys + the completion triple + claimed.
    expect(Object.keys(s1).sort(), 'WMC-01: only claimed is carried over from the person\'s step').toEqual(
      [...new Set([...Object.keys(wStep), 'status', 'completed', 'manualcompletion', 'claimed'])].sort());

    // [REAL-UI] the dashboard took its own write: p0 is now at 100%.
    await expect(move, 'WMC-01: the row now reads Completed').toContainText('Completed', { timeout: 30_000 });
  });

  // ===========================================================================================
  // WMC-02 — [NEGATIVE CONTROL] no claimed on the current step → no claimed key after the move
  // ===========================================================================================
  test('WMC-02 Move next on a step without claimed writes no claimed key, and leaves the earlier step\'s claim alone', async ({ page }) => {
    test.setTimeout(180_000);
    const wStep = await workshopStep();
    expect(wStep?.heading, 'WMC-02 precondition: the workshop copy of step [0][1] exists').toBeTruthy();
    expect('claimed' in wStep, 'WMC-02 precondition: the workshop copy carries no claimed of its own').toBe(false);

    await seedP0Steps('previous');
    const before: any = await getDoc('participant workshop', wsIds.PW_A);
    expect(before?.challenges?.[0]?.challenges?.[0]?.claimed, 'WMC-02 precondition: the EARLIER step is claimed').toBe(true);
    expect('claimed' in before.challenges[0].challenges[1], 'WMC-02 precondition: the current step is not').toBe(false);

    const row = await openP0Row(page);
    const move = row.getByTestId('wd-move-participant-to-next-37');
    await expect(move, 'WMC-02: p0 is at 50% — Move Next is offered').toContainText('Move Next', { timeout: 30_000 });
    await expect(move).toBeEnabled();
    await move.click();

    const { s0, s1 } = await movedSteps('WMC-02: step [0][1] → status "completed"');
    // [ASSERT] the positive half: the same completed write landed.
    expect(s1.manualcompletion, 'WMC-02: completed by hand').toBe(true);
    expect(s1.heading, 'WMC-02: rewritten from the workshop copy').toBe(wStep.heading);
    // [ASSERT] the negative: nothing to keep → no claimed key at all (not false, not borrowed from step [0]).
    expect('claimed' in s1, 'WMC-02: no claimed key on the moved step').toBe(false);
    expect(Object.keys(s1).sort(), 'WMC-02: the workshop copy\'s keys + the completion triple only').toEqual(
      [...new Set([...Object.keys(wStep), 'status', 'completed', 'manualcompletion'])].sort());
    // [SURVIVES] the move rewrites the current step only: the earlier step keeps its claim and its status.
    expect(s0.claimed, 'WMC-02: the earlier step\'s claim is untouched').toBe(true);
    expect(s0.status, 'WMC-02: the earlier step is still completed').toBe('completed');

    await expect(move, 'WMC-02: the row now reads Completed').toContainText('Completed', { timeout: 30_000 });
  });
});
