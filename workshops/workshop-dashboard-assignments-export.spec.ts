// workshop-dashboard-assignments-export.spec.ts — the workshop dashboard's "Export Excel" on All Assignments
// (starlabs-angular 2026-11-26, specs/journals/2026-11-26-dashboard-assignments-export.md).
//
//   WAX-01  Export downloads workshop-assignments-<title>-<date>.xlsx with one sheet per assignment and one row per
//           person the section lists (completed / in review / rework): Name · Email · Status · Completed on · Answer ·
//           Files · Previous submissions · Completion notes. A typed answer is written in full; an upload is a count
//           of files; previous submissions and notes are counts. NEGATIVE CONTROL: p1's upload is only 'finished'
//           (not completed / in review / rework), so p1 has no row on the upload sheet.
//   WAX-02  The button needs BOTH rights: someone with All Assignments but not Export sees the section and no button;
//           given Export as well, the button appears.
//
// Recon: starlabs-angular src/app/New-Workshop/workshop-dashboard/workshop-dashboard.component.ts —
//   exportAssignmentsToExcel(): confirm() first; names / emails from the dashboard's profile map; statusLabel
//   completed → 'Completed', inreview → 'In review', rework → 'Rework'; 'Completed on' = formatDate (en-IN,
//   "15 Sept 2026"); Answer only for a question assignment with submissionformat 'text'; Files =
//   assignmentresult.length; sheet name = title with \/?*[]: replaced, trimmed, cut to 28 characters.
//   prepareAssignmentsList(): one group per (challenge, step) of type 'assignment' whose status is completed /
//   inreview / rework, from the participant workshop docs of people whose enrolled status is 'enrolled'.
//   canExportAssignments = can('export') && can('allassignments').
//
// THE WORLD (on W_DASH; teardownOverviewShape + resetDashboardAccess put it back):
//   p0 (PW_A) — Reflection: completed typed answer, 1 previous submission, 2 completion notes
//               Upload: in review, 2 files
//   p1 (PW_B) — enrolled status promoted to 'enrolled' (the seed's 'enrollednotstarted' keeps p1 out of progress)
//               Reflection: rework, typed answer
//               Upload: 'finished' only — the negative control
//
// Hooks — wdash (workshop-dashboard.component.html): wdash-export-assignments.
import { test, expect, Page } from '@playwright/test';
import { readFileSync } from 'fs';
import {
  wsIds, wsProfileIds, wsP0CompletedAt, installWshopStubs, loginAsWshopAdmin, loginAsWshopLimited,
  alignWorkshopMetadataNames, teardownOverviewShape, resetDashboardAccess,
} from './support/wshop';
import { readXlsx } from './support/xlsx-read';
import { attachConsoleGuard, assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';
import { db, getDoc } from '../queue/support/firestore-admin';

const RUN = process.env.WSHOP_RUNID || 'wshop';
const NAMES = { text: `Reflection WAX ${RUN}`, upload: `Upload WAX ${RUN}` };
const ANSWER = { p0: `WAX answer from p0 ${RUN} — with "quotes" & <brackets>`, p1: `WAX rework answer from p1 ${RUN}` };
const HEADER = ['Name', 'Email', 'Status', 'Completed on', 'Answer', 'Files', 'Previous submissions', 'Completion notes'];

/** The app's sheet name for an assignment title (exportAssignmentsToExcel). */
const sheetName = (title: string) => title.replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 28) || 'Assignment';

async function seedWorld(): Promise<void> {
  const fs = db() as any;
  const done = wsP0CompletedAt;   // the admin SDK stores a Date as a Firestore Timestamp
  const module = (steps: any[]) => [{
    type: 'challenge', challengeid: `${RUN}_ch0`, heading: 'Module One', subheading: 'Foundations',
    challenges: [
      { type: 'video', challengeid: `${RUN}_ch0_s0`, heading: 'Intro Video', status: 'completed' },
      { type: 'video', challengeid: `${RUN}_ch0_s1`, heading: 'Deep Dive', status: '' },
      ...steps,
    ],
  }];
  const text = (over: any) => ({ type: 'assignment', assignmenttype: 'question', submissionformat: 'text',
    challengeid: `${RUN}_ch0_wax_t`, name: NAMES.text, heading: NAMES.text, ...over });
  const upload = (over: any) => ({ type: 'assignment', assignmenttype: 'question', submissionformat: 'upload', uploadtype: 'pdf',
    challengeid: `${RUN}_ch0_wax_u`, name: NAMES.upload, heading: NAMES.upload, ...over });
  await Promise.all([
    fs.collection('participant workshop').doc(wsIds.PW_A).set({ challenges: module([
      text({ status: 'completed', completed: done, result: ANSWER.p0,
        oldresult: [{ result: 'an earlier answer', date: done, notes: [] }], completionNotes: ['Clear', 'Well argued'] }),
      upload({ status: 'inreview', completed: done, assignmentresult: [`wax/${RUN}/a.pdf`, `wax/${RUN}/b.pdf`] }),
    ]) }, { merge: true }),
    fs.collection('participant workshop').doc(wsIds.PW_B).set({ challenges: module([
      text({ status: 'rework', completed: done, result: ANSWER.p1 }),
      upload({ status: 'finished', assignmentresult: [`wax/${RUN}/c.pdf`] }),
    ]) }, { merge: true }),
    fs.collection('workshop participant enrolled').doc(wsIds.ENR_B).set({ status: 'enrolled' }, { merge: true }),
  ]);
}

async function openDashboard(page: Page): Promise<void> {
  await page.goto(`/workshop_dashboard/${wsIds.W_DASH}`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.arc-card').filter({ hasText: NAMES.text }), 'the text assignment is listed under All Assignments')
    .toBeVisible({ timeout: 90_000 });
}

test.describe('Workshop dashboard — All Assignments export', () => {
  let guard: ConsoleGuard;
  test.beforeEach(async ({ page }) => {
    guard = attachConsoleGuard(page);
    await installWshopStubs(page);
    await alignWorkshopMetadataNames();
    await seedWorld();
  });
  test.afterEach(async () => {
    await teardownOverviewShape();     // W_DASH challenges, PW_A, PW_B and p1's enrolled status back to the seed
    await resetDashboardAccess();
    assertNoFatal(guard, 'assignments export: no fatal console errors / pageerrors');
  });

  test('WAX-01 Export writes one sheet per assignment, one row per listed person, with the answer and the counts', async ({ page }) => {
    const p0: any = await getDoc('participant metadata', wsProfileIds.p0);
    const p1: any = await getDoc('participant metadata', wsProfileIds.p1);
    expect(p0?.email && p1?.email, 'precondition: p0 and p1 have participant metadata').toBeTruthy();
    const ws: any = await getDoc('workshopconfiguration', wsIds.W_DASH);
    const title = ws?.detailpage?.title;
    expect(title, 'precondition: the workshop has a title').toBeTruthy();

    await loginAsWshopAdmin(page);
    await openDashboard(page);
    await expect(page.locator('.arc-card').filter({ hasText: NAMES.upload }), 'WAX-01: the upload assignment is listed').toBeVisible();
    const btn = page.getByTestId('wdash-export-assignments');
    await expect(btn, 'WAX-01: Export Excel shows for someone with Export + All Assignments').toBeVisible();
    await expect(btn).toBeEnabled();
    await expect(btn).toContainText('Export Excel');

    page.once('dialog', (d) => d.accept());   // "Export all assignment submissions as an Excel file?"
    const downloadP = page.waitForEvent('download', { timeout: 60_000 });
    await btn.click();
    const download = await downloadP;
    const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    expect(download.suggestedFilename(), 'WAX-01: named for the workshop and the day')
      .toMatch(new RegExp(`^workshop-assignments-${esc(title)}-\\d{4}-\\d{2}-\\d{2}\\.xlsx$`));
    const sheets = readXlsx(readFileSync((await download.path())!));
    const sheet = (title: string) => sheets.find(s => s.name === sheetName(title));
    const textSheet = sheet(NAMES.text);
    const uploadSheet = sheet(NAMES.upload);
    expect(textSheet, `WAX-01: a sheet for "${NAMES.text}" (got ${sheets.map(s => s.name).join(', ')})`).toBeTruthy();
    expect(uploadSheet, `WAX-01: a sheet for "${NAMES.upload}"`).toBeTruthy();
    const row = (s: { rows: string[][] }, email: string) => s.rows.find(r => r[1] === email);

    // Typed answers: p0 completed (with counts), p1 in rework.
    expect(textSheet!.rows[0], 'WAX-01: the header').toEqual(HEADER);
    expect(textSheet!.rows.length, 'WAX-01: one row per listed person').toBe(3);
    const t0 = row(textSheet!, p0.email)!;
    expect(t0, 'WAX-01: p0 has a row').toBeTruthy();
    expect(t0[0], 'WAX-01: the name from the profile').toBe(p0.name);
    expect(t0[2]).toBe('Completed');
    expect(t0[3], 'WAX-01: completed on, as the dashboard shows dates').toMatch(/^15 Sep[a-z]* 2026$/);
    expect(t0[4], 'WAX-01: the typed answer in full').toBe(ANSWER.p0);
    expect(t0[5] || '', 'WAX-01: no files on a typed answer').toBe('');
    expect(t0[6], 'WAX-01: one previous submission').toBe('1');
    expect(t0[7], 'WAX-01: two completion notes').toBe('2');
    const t1 = row(textSheet!, p1.email)!;
    expect(t1, 'WAX-01: p1 (rework) has a row').toBeTruthy();
    expect(t1[2]).toBe('Rework');
    expect(t1[4]).toBe(ANSWER.p1);
    expect(t1[6] || '', 'WAX-01: no previous submissions').toBe('');
    expect(t1[7] || '', 'WAX-01: no notes').toBe('');

    // Upload: p0 in review with 2 files; p1 only 'finished' → no row (negative control).
    expect(uploadSheet!.rows[0]).toEqual(HEADER);
    const u0 = row(uploadSheet!, p0.email)!;
    expect(u0, 'WAX-01: p0 has an upload row').toBeTruthy();
    expect(u0[2]).toBe('In review');
    expect(u0[4] || '', 'WAX-01: an upload has no typed answer').toBe('');
    expect(u0[5], 'WAX-01: the number of files').toBe('2');
    expect(row(uploadSheet!, p1.email), 'WAX-01: a finished-only upload is not listed').toBeUndefined();
    expect(uploadSheet!.rows.length, 'WAX-01: only p0 on the upload sheet').toBe(2);
  });

  test('WAX-02 Export needs both rights: All Assignments alone shows the section without the button', async ({ page }) => {
    const fs = db() as any;
    const settings = fs.collection('workshopsettings').doc(wsIds.W_DASH);
    await settings.set({ dashboardaccess: { [wsProfileIds.limited]: ['allassignments'] } }, { merge: true });
    await loginAsWshopLimited(page);
    await openDashboard(page);
    await expect(page.getByTestId('wdash-export-assignments'), 'WAX-02: no Export right → no button').toHaveCount(0);

    // Positive pair: give Export too, reload → the button appears.
    await settings.set({ dashboardaccess: { [wsProfileIds.limited]: ['allassignments', 'export'] } }, { merge: true });
    await openDashboard(page);
    await expect(page.getByTestId('wdash-export-assignments'), 'WAX-02: with both rights the button shows').toBeVisible();
  });
});
