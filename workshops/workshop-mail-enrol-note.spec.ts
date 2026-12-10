// workshop-mail-enrol-note.spec.ts — /workshopconfig/:id → Settings → Mail template, after the enrolment email moved
// to the chosen Email template (starlabs-angular plan specs/plans/2026-12-10-enrolment-email-from-chosen-template.md).
//
// WHAT CHANGED (operator 2026-12-10: "send mail by this Email template not static"; no template → "Send no email"):
//   · the cloud function workshopenrolledwatti now sends the template chosen here, and nothing when none is chosen;
//   · so the old Subject / Description / Live call text boxes, which only that function read, are gone from the
//     section (their stored values are kept);
//   · the Email template block says what it is for (new hook `ws-mail-enrol-note`);
//   · the section's rail dot means "a template is chosen", not "the old boxes have text".
//
//   WME-01  no template chosen, old subject/description/live-call text stored on the workshop: the note reads
//           exactly the new sentence, none of the three old boxes (or their labels) is in the section, and the
//           Mail template rail dot is NOT green — the old rule would have made it green from the stored text.
//   WME-02  [CONTROL] a template saved for the workshop: the rail dot IS green, the note is still there, and the
//           stored old values are untouched by opening the screen.
//   WME-03  Save Settings after editing another message: the edit lands, and the stored old texts go back unchanged
//           (the hidden mailTemplate group still loads them and buildPayload writes them back).
//
// Hooks — prefix `ws` (workshop-settingsv2.component.html): ws-mail-enrol-note is NEW with this change, so the
// hub-ahead guard (scripts/readiness/landed-specs.cjs) skips this FILE on app branches without it. ws-mail-map,
// ws-mail-template-pick, ws-mail-loading and ws-jump-to-9 (the rail items) are long-landed.
//
// THE SEEDED WORLD: the mail workshop and templates of workshop-mail-template.spec.ts (support/wshop.ts → wsMail),
// plus this file's PRECONDITION write of the old `mailTemplate` texts on the mail workshop. cleanMailWorld removes
// the workshop, its settings doc and the templates afterwards.
import { test, expect, Page, Locator } from '@playwright/test';
import {
  wsMail, installWshopStubs, loginAsWshopAdmin, seedMailWorkshop, seedMailTemplates, resetMailSettings,
  workshopConfigStamp, cleanMailWorld,
} from './support/wshop';
import { attachConsoleGuard, assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';
import { db, pollUntil } from '../queue/support/firestore-admin';

const W = wsMail.workshopId;
const NOTE = 'Sent to each person when they enrol. With no template chosen, no enrolment email is sent.';
const OLD_MAIL = { subject: 'Old enrolment subject', description: 'Old enrolment description', liveCallText: 'Old live call text' };

/** Open the editor's Settings tab and wait for the Email template block's saved choice to load. */
async function openMailSection(page: Page): Promise<void> {
  await loginAsWshopAdmin(page);
  await page.goto(`/workshopconfig/${W}`, { waitUntil: 'domcontentloaded' });
  const settingsTab = page.locator('.tabs .tab', { hasText: 'Settings' });
  await expect(settingsTab, 'the Settings tab must render for someone who can edit').toBeVisible({ timeout: 30_000 });
  await settingsTab.click();
  const block = page.getByTestId('ws-mail-map');
  await expect(block, 'the Email template block renders').toBeVisible({ timeout: 30_000 });
  await block.scrollIntoViewIfNeeded();
  await expect(page.getByTestId('ws-mail-template-pick'), 'the saved choice must finish loading').toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('ws-mail-loading'), 'the loading line goes once the saved choice is read').toHaveCount(0);
}

/** The rail item of the Mail template section, matched on its whole name. */
const mailRailItem = (page: Page): Locator => page.getByTestId('ws-jump-to-9')
  .filter({ has: page.locator('.n', { hasText: /^\s*Mail template\s*$/ }) });

test.describe('Workshop Settings — Mail template is the chosen enrolment email (real UI)', () => {
  let guard: ConsoleGuard;
  test.beforeAll(async () => {
    await cleanMailWorld();
    await seedMailWorkshop();
    // PRECONDITION write: the old texts stored on the workshop, as most real workshops have them.
    await (db() as any).collection('workshopconfiguration').doc(W).set({ mailTemplate: OLD_MAIL }, { merge: true });
  });
  test.beforeEach(async ({ page }) => {
    await seedMailTemplates();
    await resetMailSettings();
    guard = attachConsoleGuard(page);
    await installWshopStubs(page);
  });
  test.afterEach(() => assertNoFatal(guard, 'mail enrol note: no fatal console errors / pageerrors'));
  test.afterAll(async () => { await cleanMailWorld(); });

  test('WME-01 no template chosen: the note says no email is sent, the old boxes are gone, the rail dot is not green', async ({ page }) => {
    const before = await workshopConfigStamp(W);
    expect(before.data?.mailTemplate, 'WME-01 precondition: the old texts are stored').toEqual(OLD_MAIL);

    await openMailSection(page);
    await expect(page.getByTestId('ws-mail-enrol-note'), 'WME-01: the Email template says what it is for').toHaveText(NOTE);
    await expect(page.getByTestId('ws-mail-template-pick'), 'WME-01 precondition: nothing chosen').not.toContainText(wsMail.names.welcome);

    // [CONTROL] the selector form works: the same attribute selector finds a box that IS on the page, so the
    // three zero-counts below mean "gone", not "selector never matches".
    await expect(page.locator('textarea[formcontrolname="enrolledcongrats"]'), 'WME-01 control: a kept box is found this way').toHaveCount(1);
    const section = page.locator('#st-mail');
    for (const name of ['subject', 'description', 'liveCallText']) {
      await expect(section.locator(`textarea[formcontrolname="${name}"]`), `WME-01: the old "${name}" box is gone`).toHaveCount(0);
    }
    for (const label of ['Subject', 'Live call text']) {
      await expect(section.locator('.label', { hasText: new RegExp(`^\\s*${label}\\s*$`) }), `WME-01: no "${label}" label`).toHaveCount(0);
    }

    await expect(mailRailItem(page), 'WME-01: the Mail template rail item').toHaveCount(1);
    await expect(mailRailItem(page).locator('.dot'), 'WME-01: stored old texts no longer make the dot green').not.toHaveClass(/\bok\b/);
  });

  test('WME-02 [control] a saved template turns the rail dot green; the stored old texts are untouched', async ({ page }) => {
    await resetMailSettings({ templateid: wsMail.tpl.plain, emailData: {} });

    await openMailSection(page);
    await expect(page.getByTestId('ws-mail-template-pick'), 'WME-02 precondition: the saved template is shown')
      .toContainText(wsMail.names.plain);
    await expect(page.getByTestId('ws-mail-enrol-note')).toHaveText(NOTE);
    await expect(mailRailItem(page).locator('.dot'), 'WME-02: a chosen template makes the dot green').toHaveClass(/\bok\b/);

    const after = await workshopConfigStamp(W);
    expect(after.data?.mailTemplate, 'WME-02: the old texts are kept as stored').toEqual(OLD_MAIL);
  });

  test('WME-03 Save Settings with the old boxes hidden writes the stored old texts back unchanged', async ({ page }) => {
    const congrats = `WME-03 congratulations ${W}`;
    expect((await workshopConfigStamp(W)).data?.mailTemplate, 'WME-03 precondition: the old texts are stored').toEqual(OLD_MAIL);

    await openMailSection(page);
    const box = page.locator('textarea[formcontrolname="enrolledcongrats"]');
    await box.scrollIntoViewIfNeeded();
    await box.fill(congrats);
    const save = page.getByTestId('ws-save-settings-93');
    await expect(save, 'WME-03: editing a message makes the Settings bar dirty').toBeVisible();
    await save.click();
    await expect(page.getByTestId('ws-save-settings-93'), 'WME-03: the bar leaves the dirty state after saving').toHaveCount(0, { timeout: 30_000 });

    // [ASSERT] the edit landed (positive control: the save really ran) …
    const saved = await pollUntil(async () => (await workshopConfigStamp(W)).data, (d: any) => d?.enrolledcongrats === congrats,
      { timeoutMs: 30_000, label: 'WME-03: the congratulations message is saved' });
    // … and the hidden mail texts went back exactly as they were loaded: not dropped, not blanked.
    expect(saved.mailTemplate, 'WME-03: the old texts survive a Settings save').toEqual(OLD_MAIL);
  });
});
