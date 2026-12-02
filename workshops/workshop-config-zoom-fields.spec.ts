// workshop-config-zoom-fields.spec.ts — the workshop editor no longer writes Zoom attendance (starlabs-angular
// 2026-12-01: attendance is no longer recorded; specs/journals/2026-12-01-dashboard-enroll-and-table-filters.md).
//
//   WZA-01  Saving the Challenges tab writes the curriculum WITHOUT `zoomattend` (the empty key the editor used to put on
//           every set and activity) and without `zoomattended` (the old attendance list), and keeps everything else:
//           the edited heading, the other set's Zoom link and the activity's name and type.
//
// Recon: starlabs-angular src/app/New-Workshop/workshop-configurationv2/challenges/workshop-challengesv2.component.ts —
//   the Challenges tab rebuilds the whole `challenges` array from its form on save (saveChallengesPage); the form no
//   longer has a `zoomattend` control on sets or activities, and never had `zoomattended`. Save bar hooks:
//   wc1-save-challenges-page-61 (dirty → Save), wc1-button-65 (saved).
//
// THE WORLD: one throwaway workshopconfiguration doc (inactive, triggerFunction off) whose challenges still carry
// zoomattend: [] on a set and an activity, and zoomattended: [...] on a Zoom set — the shape production docs had.
// Removed after the test.
//
// Hooks — wc1 (workshop-challengesv2.component.html): wc1-save-scope (landed with this change, so the hub-ahead guard
// runs this file only on app builds that have it), wc1-toggle-set-10, wc1-save-challenges-page-61, wc1-button-65.
import { test, expect, Page } from '@playwright/test';
import { installWshopStubs, loginAsWshopAdmin } from './support/wshop';
import { attachConsoleGuard, assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';
import { db, getDoc } from '../queue/support/firestore-admin';

const RUN = process.env.WSHOP_RUNID || 'wshop';
const W = `${RUN}_W_wza`;
const HEADING = `WZA Day One ${RUN}`;

async function seedWorkshop(): Promise<void> {
  const now = new Date();
  await (db() as any).collection('workshopconfiguration').doc(W).set({
    docid: W, active: false, webactive: false, workshoptype: 'liveworkshop', workshopcompleted: false,
    triggerFunction: false, created: now, testrunid: RUN,
    detailpage: { type: 'workshop', title: `WZA Workshop ${RUN}`, description: '<p>Seeded for WZA.</p>',
      registrationStartDate: now, registrationEndDate: now, workshopStartDate: now, workshopEndDate: now },
    challenges: [
      { type: 'challenge', challengeid: `${RUN}_wza_c0`, heading: HEADING, subheading: 'Start', zoomattend: [],
        challenges: [{ type: 'video', challengeid: `${RUN}_wza_c0_a0`, name: `WZA Video ${RUN}`, description: '', zoomattend: null }] },
      { type: 'zoomcall', challengeid: `${RUN}_wza_z0`, heading: `WZA Live ${RUN}`, subheading: 'Call',
        zoomlink: 'https://example.com/wza-zoom', zoomattend: [], zoomattended: [`${RUN}_pf_p0`, `${RUN}_pf_p1`], challenges: [] },
    ],
  });
}

async function openChallengesTab(page: Page): Promise<void> {
  await page.goto(`/workshopconfig/${W}`, { waitUntil: 'domcontentloaded' });
  const tab = page.locator('.tabs .tab', { hasText: 'Challenges' });
  await expect(tab, 'the Challenges tab renders for someone who can edit').toBeVisible({ timeout: 60_000 });
  await tab.click();
  // Sets start collapsed: open the first one (its header) to reach its fields.
  const firstSet = page.getByTestId('wc1-toggle-set-10').filter({ hasText: HEADING });
  await expect(firstSet, 'the first set is loaded').toBeVisible({ timeout: 30_000 });
  await firstSet.click();
  await expect(page.locator('input[formcontrolname="heading"]').first(), 'its heading field shows').toHaveValue(HEADING, { timeout: 15_000 });
}

test.describe('Workshop editor — Zoom attendance is no longer written', () => {
  let guard: ConsoleGuard;
  test.beforeEach(async ({ page }) => {
    guard = attachConsoleGuard(page);
    await installWshopStubs(page);
    await seedWorkshop();
  });
  test.afterEach(async () => {
    await (db() as any).collection('workshopconfiguration').doc(W).delete();
    assertNoFatal(guard, 'workshop editor zoom fields: no fatal console errors / pageerrors');
  });

  test('WZA-01 saving the Challenges tab drops zoomattend / zoomattended and keeps everything else', async ({ page }) => {
    const before: any = await getDoc('workshopconfiguration', W);
    expect(JSON.stringify(before?.challenges), 'WZA-01 precondition: the seed carries both keys').toContain('"zoomattend"');
    expect(JSON.stringify(before?.challenges)).toContain('"zoomattended"');

    await loginAsWshopAdmin(page);
    await openChallengesTab(page);
    const heading = page.locator('input[formcontrolname="heading"]').first();
    await heading.fill(`${HEADING} (edited)`);
    await expect(page.getByTestId('wc1-save-scope'), 'WZA-01: the save bar says what is saved').toContainText('Saves the whole curriculum');
    const save = page.getByTestId('wc1-save-challenges-page-61');
    await expect(save, 'WZA-01: the edit makes the curriculum saveable').toBeVisible({ timeout: 15_000 });
    await save.click();
    await expect(page.getByTestId('wc1-button-65'), 'WZA-01: saved').toBeVisible({ timeout: 30_000 });

    const after: any = await getDoc('workshopconfiguration', W);
    const json = JSON.stringify(after?.challenges);
    expect(json, 'WZA-01: no zoomattend anywhere').not.toContain('"zoomattend"');
    expect(json, 'WZA-01: no zoomattended anywhere').not.toContain('"zoomattended"');
    expect(after.challenges[0].heading, 'WZA-01: the edit was saved').toBe(`${HEADING} (edited)`);
    expect(after.challenges[0].challenges?.[0]?.name, 'WZA-01: the activity keeps its name').toBe(`WZA Video ${RUN}`);
    expect(after.challenges[0].challenges?.[0]?.type).toBe('video');
    expect(after.challenges[1].type, 'WZA-01: the Zoom set is still a Zoom set').toBe('zoomcall');
    expect(after.challenges[1].zoomlink, 'WZA-01: and keeps its link').toBe('https://example.com/wza-zoom');
  });
});
