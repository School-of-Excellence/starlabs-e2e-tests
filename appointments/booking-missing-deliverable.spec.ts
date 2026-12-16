// booking-missing-deliverable.spec.ts — /bookappointment when the participant's list names a deleted deliverable.
//
// Production 2026-12-16: one such entry threw "Cannot read properties of undefined (reading 'data')", so no appointment
// was listed and the "Getting Appointments..." spinner never closed.
// starlabs-angular specs/journals/2026-12-16-book-appointment-missing-deliverable.md
//
// World: the p1 booking subject (resetBookingSubject) plus ONE entry, placed FIRST, whose deliverables doc does not exist.
// ANTI-CIRCULARITY: the count and the surviving radio are computed by the app; the healthy entry comes after the bad one,
// so it is only reached if the bad one no longer stops the loop. The subject is reset afterwards for deep.spec.ts.
import { test, expect } from '@playwright/test';
import { apptDocIds, apptProfileIds, installApptStubs, loginAsApptAdmin, resetBookingSubject } from './support/appt';
import { attachConsoleGuard, assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';
import { db, getDoc } from '../queue/support/firestore-admin';

const GONE = `${process.env.APPT_RUNID || 'appt'}_D_GONE`;

test.describe('Appointments — Book Appointment (a missing delivery record is skipped, not fatal)', () => {
  let guard: ConsoleGuard;
  test.beforeEach(async ({ page }) => {
    guard = attachConsoleGuard(page);
    await installApptStubs(page);
    await resetBookingSubject();
    const seqRef = db().collection('participantdeliverysequence').doc(apptProfileIds.participant1);
    const products = (await seqRef.get()).data()!.products;
    products[0].delivery.unshift({ type: 'appointment', status: 'ready', sequenceref: db().collection('deliverables').doc(GONE) });
    await seqRef.update({ products });
  });
  test.afterEach(async () => {
    await resetBookingSubject();
    assertNoFatal(guard, 'booking with a missing deliverable: no fatal console errors / pageerrors');
  });

  test('APPT-21 the other appointment stays bookable, A&H sees how many can\'t be booked, the spinner closes', async ({ page }) => {
    expect(await getDoc('deliverables', GONE), 'precondition: no record behind the first entry').toBeNull();
    expect((await getDoc('deliverables', apptDocIds.DB))!.status, 'precondition: the second entry is bookable').toBe('ready');

    await loginAsApptAdmin(page);
    await page.goto(`/bookappointment?pid=${apptProfileIds.participant1}`, { waitUntil: 'domcontentloaded' });

    await expect(page.locator('mat-radio-button').filter({ hasText: 'Test Diagnostic' })).toHaveCount(1, { timeout: 30_000 });
    await expect(page.getByText("1 appointment(s) can't be booked: the delivery record is missing")).toBeVisible();
    await expect(page.getByText('Getting Appointments...')).toHaveCount(0);
  });
});
