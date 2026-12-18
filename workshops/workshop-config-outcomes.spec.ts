// workshop-config-outcomes.spec.ts — /workshopconfig/:id, Enrollment Page → Outcomes (operator 2026-12-18).
//
// Hooks: `wc2-*` (workshop-configurationv2.component.html). Its own file: the hub-ahead guard
// (scripts/readiness/landed-specs.cjs) skips a whole file on app branches without `wc2-outcome-title`, and the fix
// came with that hook.
//
// THE BUG: each outcome row carried the help line of the workshop's own Title field. In the half-width Outcomes card
// that text took the whole row and squeezed the outcome's Title box to 0 px, so nobody could click or type in it
// (reported on an evergreen workshop, WB7ljrWAXtwFbnsgEzbA; every workshop had it).
//
// THE RULES UNDER TEST
//   · Every outcome row has a Title box wide enough to use; the workshop Title's help is not repeated in the rows.
//   · Typing a title into stored rows and into a new row saves value + title pairs to detailpage.outcome.
import { test, expect, Page, Locator } from '@playwright/test';
import { installWshopStubs, loginAsWshopAdmin } from './support/wshop';
import { attachConsoleGuard, assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';
import { db, getDoc } from '../queue/support/firestore-admin';

const RUN = process.env.WSHOP_RUNID || 'wshop';
const TITLE_HELP = 'The big heading on the enrollment page';

/** The values of every input a locator finds (toHaveValues is only for one <select multiple>). */
const valuesOf = (l: Locator) => l.evaluateAll(els => els.map(e => (e as HTMLInputElement).value));

async function seedWorkshop(id: string): Promise<void> {
  const now = new Date();
  await (db() as any).collection('workshopconfiguration').doc(id).set({
    docid: id, active: false, webactive: false, workshoptype: 'evergreenworkshop', workshopcompleted: false,
    triggerFunction: false, created: now, testrunid: RUN,
    detailpage: {
      type: 'workshop', title: `WCO Workshop ${RUN}`, description: '<p>Seeded for WCO.</p>',
      registrationStartDate: now, registrationEndDate: now, workshopStartDate: now, workshopEndDate: now,
      // As stored on the reported workshop: values only, empty titles.
      outcome: [{ value: '10 Modules', title: '' }, { value: '3 Altitudes', title: '' }],
    },
  });
}

async function openEditor(page: Page, id: string): Promise<void> {
  await page.goto(`/workshopconfig/${id}`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('input[formcontrolname="title"]').first(), 'the workshop loaded into the form')
    .toHaveValue(`WCO Workshop ${RUN}`, { timeout: 60_000 });
}

async function saveAndWait(page: Page, label: string): Promise<void> {
  await page.getByTestId('wc2-save-detail-page-59').click();
  await expect(page.getByTestId('wc2-button-63'), `${label}: saved`).toBeVisible({ timeout: 30_000 });
}

test.describe('Workshop editor — Outcomes rows', () => {
  let guard: ConsoleGuard;
  const ids: string[] = [];
  test.beforeEach(async ({ page }) => {
    guard = attachConsoleGuard(page);
    await installWshopStubs(page);
  });
  test.afterEach(async () => {
    for (const id of ids.splice(0)) await (db() as any).collection('workshopconfiguration').doc(id).delete();
    assertNoFatal(guard, 'workshop editor outcomes: no fatal console errors / pageerrors');
  });

  test('WCO-01 the Title box of every outcome can be typed in, and the pairs save', async ({ page }) => {
    const W = `${RUN}_W_wco1`; ids.push(W);
    await seedWorkshop(W);
    await loginAsWshopAdmin(page);
    await openEditor(page, W);

    const sec = page.locator('#sec-outcome');
    await sec.scrollIntoViewIfNeeded();
    const titles = page.getByTestId('wc2-outcome-title');
    const values = sec.locator('input[formcontrolname="value"]');
    await expect(titles, 'WCO-01: one Title box per stored outcome').toHaveCount(2);
    await expect.poll(() => valuesOf(values)).toEqual(['10 Modules', '3 Altitudes']);
    // [NEGATIVE CONTROL] the workshop Title's help stays under the workshop Title, not in every outcome row.
    await expect(sec.getByText(TITLE_HELP), 'WCO-01: no workshop-title help inside Outcomes').toHaveCount(0);
    for (let i = 0; i < 2; i++) {
      const box = await titles.nth(i).boundingBox();
      expect(box?.width ?? 0, `WCO-01: Title box ${i + 1} is wide enough to type in`).toBeGreaterThan(100);
    }

    await titles.nth(0).click();
    await page.keyboard.type('Participants');
    await titles.nth(1).click();
    await page.keyboard.type('Levels');
    await expect.poll(() => valuesOf(titles)).toEqual(['Participants', 'Levels']);

    // A new row works the same way.
    await page.getByTestId('wc2-event-46').click();
    await expect(titles).toHaveCount(3);
    await values.nth(2).click();
    await page.keyboard.type('500+');
    await titles.nth(2).click();
    await page.keyboard.type('Learners');
    const box = await titles.nth(2).boundingBox();
    expect(box?.width ?? 0, 'WCO-01: the new row\'s Title box is wide enough too').toBeGreaterThan(100);

    await saveAndWait(page, 'WCO-01');
    await expect.poll(async () => ((await getDoc('workshopconfiguration', W)) as any)?.detailpage?.outcome,
      { message: 'WCO-01: value + title pairs saved', timeout: 20_000 })
      .toEqual([
        { value: '10 Modules', title: 'Participants' },
        { value: '3 Altitudes', title: 'Levels' },
        { value: '500+', title: 'Learners' },
      ]);

    await openEditor(page, W);
    await expect.poll(() => valuesOf(page.getByTestId('wc2-outcome-title')), { message: 'WCO-01: and they come back after a reload' })
      .toEqual(['Participants', 'Levels', 'Learners']);
  });
});
