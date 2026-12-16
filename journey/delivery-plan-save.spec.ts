// delivery-plan-save.spec.ts — "Update Delivery Plan" on /participantdeliverysequence/:pid (hook prefix `pds`).
//
// Production 2026-12-16: the participant's stored list named deliverables that had been deleted. The save threw
// "Cannot set properties of undefined (setting 'status')", after its deletes had already gone out one by one, so every
// failed try left more bad entries. starlabs-angular specs/journals/2026-12-16-book-appointment-missing-deliverable.md
//
// World: seed-journey.js resetDeliveryPlan() — an active and a cancelled product; two entries of the cancelled one have
// no deliverables doc. ANTI-CIRCULARITY: the seed writes the BAD list; the cleaned list, NEXT → ready and the deleted
// REMOVE record are written by the app and read back with the Admin SDK. KEPT (same product as the bad entries) is the
// control: a save that simply dropped the cancelled product's list would lose it.
// Row buttons are found by prefix: the app numbers them in code ('pds-product-select-' + i), and CI skips a whole spec file
// that names an id it can't find written out in the app (scripts/readiness/landed-specs.cjs).
// The failed-save message needs a rejected commit, which the emulator can't give; it is unit-tested in the app.
import { test, expect } from '@playwright/test';
import { installJourneyStubs, attachJourneyGuard, loginAsJourneyAdmin, journeyNames } from './support/journey';
import { assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';
import { getDoc, pollUntil } from '../queue/support/firestore-admin';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { DPL, resetDeliveryPlan } = require('./seed-journey.js');

const listed = (seq: any, productid: string): string[] =>
  (seq?.products ?? []).find((p: any) => p.participantproductid === productid)?.delivery.map((e: any) => e.sequenceref.id) ?? [];

test.describe('Journey — Delivery plan (a list naming deleted records can be opened and saved)', () => {
  let guard: ConsoleGuard;
  test.beforeEach(async ({ page }) => {
    await resetDeliveryPlan();
    guard = attachJourneyGuard(page);
    await installJourneyStubs(page);
  });
  test.afterEach(() => assertNoFatal(guard, 'delivery plan: no fatal console errors / pageerrors'));

  test('DPS-01 entries with no record are left out; the save removes them, deletes the removed step and keeps the rest', async ({ page }) => {
    const before = await getDoc('participantdeliverysequence', DPL.PF);
    expect(listed(before, DPL.CANCELLED), 'precondition: the stored list names the deleted records').toEqual([DPL.D.GONE1, DPL.D.KEPT, DPL.D.GONE2]);
    expect(await getDoc('deliverables', DPL.D.GONE1), 'precondition: no record behind it').toBeNull();

    await loginAsJourneyAdmin(page);
    await page.goto(`/participantdeliverysequence/${DPL.PF}`, { waitUntil: 'domcontentloaded' });

    const products = page.locator('[data-testid^="pds-product-select-"]');
    const steps = page.locator('[data-testid^="pds-delivery-delete-"]');   // one per step of the open product

    // The cancelled product opens and shows only the entry that has a record.
    await expect(page.getByText(`${journeyNames.product2} - cancelled`)).toBeVisible({ timeout: 30_000 });
    await products.nth(1).click();
    await expect(steps).toHaveCount(1);

    // Remove one step of the active product; nothing is deleted until the save.
    await products.nth(0).click();
    await expect(steps).toHaveCount(3);
    page.once('dialog', (d) => d.accept());
    await steps.nth(2).click();
    await expect(steps).toHaveCount(2);
    expect(await getDoc('deliverables', DPL.D.REMOVE), 'the record stays until the plan is saved').not.toBeNull();

    await page.getByTestId('pds-submit').click();

    const after = await pollUntil(
      () => getDoc('participantdeliverysequence', DPL.PF),
      (d) => listed(d, DPL.CANCELLED).length === 1,
      { label: 'DPS-01: the stored list is saved without the deleted records', timeoutMs: 30_000 },
    );
    expect(listed(after, DPL.CANCELLED)).toEqual([DPL.D.KEPT]);
    expect(listed(after, DPL.ACTIVE)).toEqual([DPL.D.DONE, DPL.D.NEXT]);
    expect(await getDoc('deliverables', DPL.D.REMOVE), 'the removed step is deleted with the save').toBeNull();
    expect(await getDoc('deliverables', DPL.D.GONE1), 'the save does not bring a deleted record back').toBeNull();
    expect((await getDoc('deliverables', DPL.D.NEXT))!.status, 'the step after a completed one becomes ready').toBe('ready');
    await expect(page, 'a good save leaves the screen').not.toHaveURL(/participantdeliverysequence/, { timeout: 20_000 });
  });
});
