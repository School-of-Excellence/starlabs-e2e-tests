// template-postmark-status.spec.ts — /email-templates says whether Postmark really has each template (PMS-01..06).
//
// Hook prefix: cet (create-email-template.component — one prefix per component).
//
// WHY (2026-12-18): Approve used to say "Approved" at once while createPostMarkEmailTemplate only LOGGED Postmark's
// refusals; 77 production templates were "approved" yet never existed in Postmark, so no picker listed them. The
// screen now (1) shows the true state per template with a count strip and a Needs fixing filter, (2) waits after
// Approve / Send again for the cloud function's answer, and (3) blocks Save on HTML Postmark always refuses.
// Plan + why: starlabs-angular specs/journals/2026-12-18-postmark-eiflix-server.md (Round 5).
//
// THE CLOUD FUNCTION IS NOT IN THE EMULATOR: index.emulator.js does not load communication.js, so nothing answers
// an Approve here. PMS-03/04 therefore play the function's part with ONE admin write of exactly what it writes in
// production (success: Postmark id + postmarksyncedat; refusal: approval undone + postmarkerror/postmarkerrorat),
// AFTER asserting the write the APP made (the approval the real function acts on). What is asserted after that is
// the screen's own work: it waits, compares the answer's time with its own approval (an OLDER reason must not end
// the wait — negative control in PMS-04), words the reason, and re-reads the list. The function's own logic is
// covered by its local fake-Postmark check (cloud-function repo, 2026-12-18 journal).
//
// World (seed-comms.js pmTemplateDocs, reset before each case): Stuck (approved, no Postmark id), Refused (old
// reason saved), Bad Html (Google Fonts link + an open "{{name,"), Removed Template (deleted stuck, negative control), plus the
// existing Approved Email (has a Postmark id → In Postmark) and Pending Email (waiting).
import { test, expect, Page, Locator } from '@playwright/test';
import {
  commsIds, commsUids, installCommsStubs, loginAsCommsAdmin, pmTemplateNames, resetPostmarkTemplates,
} from './support/comms';
import { attachConsoleGuard, assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';
import { selectMatOption } from '../_shared/mat-select';
import { getDoc, pollUntil } from '../queue/support/firestore-admin';

const RUN = process.env.COMM_RUNID || 'comm';
const APPROVED = `Approved Email ${RUN}`;
const PENDING = `Pending Email ${RUN}`;

// eslint-disable-next-line @typescript-eslint/no-var-requires
const seed = require('../fixtures/seed-test-project');
function admin() { return seed.initAdmin(); }
function db() { return admin().firestore(); }

function row(page: Page, name: string): Locator {
  return page.locator('tr.mat-mdc-row, tr[mat-row]').filter({ hasText: name });
}

async function openList(page: Page): Promise<void> {
  await loginAsCommsAdmin(page);
  await page.goto('/email-templates', { waitUntil: 'domcontentloaded' });
  await expect(page).toHaveURL(/email-templates/, { timeout: 30_000 });
  await expect(row(page, APPROVED), 'the template list must render').toBeVisible({ timeout: 30_000 });
}

/** A Firestore Timestamp read through the admin helper (typed unknown) → ms; 0 when absent. */
const ms = (v: unknown): number => (v as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;

// Filtered by its text: the 'Sending…' message is still leaving (exit animation) when the answer opens, so an
// unfiltered locator can briefly match two containers and fail strict mode without retrying.
const snack = (page: Page, text: string) => page.locator('mat-snack-bar-container').filter({ hasText: text });

/** Wait until the name and alias uniqueness checks (async validators) are done, so Save's state is final. */
async function formSettled(page: Page): Promise<void> {
  await expect(page.getByTestId('cet-templatename'), 'the name check must finish').not.toHaveClass(/ng-pending/, { timeout: 15_000 });
  await expect(page.getByTestId('cet-templatealias'), 'the alias check must finish').not.toHaveClass(/ng-pending/, { timeout: 15_000 });
}

test.describe('Comms — email templates show whether Postmark has them (PMS)', () => {
  let guard: ConsoleGuard;
  test.beforeEach(async ({ page }) => {
    await resetPostmarkTemplates();
    guard = attachConsoleGuard(page);
    await installCommsStubs(page);
  });
  test.afterEach(() => assertNoFatal(guard, 'email templates Postmark status: no fatal console errors / pageerrors'));

  // ===========================================================================================
  // PMS-01 — each template's Status says what Postmark really has
  // ===========================================================================================
  test('PMS-01 the Status column tells In Postmark, Not in Postmark, refused and waiting apart', async ({ page }) => {
    await openList(page);

    const live = row(page, APPROVED);
    await expect(live.getByTestId('cet-postmark-state'), 'PMS-01: a template with a Postmark id reads In Postmark')
      .toHaveText(/In Postmark/);
    await expect(live.getByTestId('cet-sendagain'), 'PMS-01: a live template offers no Send again').toHaveCount(0);
    await expect(live.getByTestId('cet-postmark-error'), 'PMS-01: a live template shows no reason').toHaveCount(0);

    const stuck = row(page, pmTemplateNames.stuck);
    await expect(stuck.getByTestId('cet-postmark-state'), 'PMS-01: approved without a Postmark id is NOT "In Postmark"')
      .toHaveText(/Not in Postmark/);
    await expect(stuck, 'PMS-01: it says why it can\'t be used').toContainText("Postmark never got it");
    await expect(stuck.getByTestId('cet-sendagain'), 'PMS-01: a stuck template offers Send again').toBeVisible();

    const refused = row(page, pmTemplateNames.refused);
    await expect(refused.getByTestId('cet-postmark-state')).toHaveText(/Postmark refused it/);
    // The saved reason is Postmark's raw "The 'HtmlBody' could not be parsed." — the app words it plainly.
    await expect(refused.getByTestId('cet-postmark-error'), 'PMS-01: the reason is in plain words')
      .toContainText("Postmark couldn't read the HTML");
    await expect(refused.getByTestId('cet-postmark-error'), 'PMS-01: not Postmark\'s raw wording')
      .not.toContainText('HtmlBody');
    await expect(refused.getByTestId('cet-sendagain'), 'PMS-01: refused offers Edit, not Send again').toHaveCount(0);

    await expect(row(page, PENDING).getByTestId('cet-postmark-state'), 'PMS-01: new and unapproved is waiting')
      .toHaveText(/Waiting for approval/);

    // Edit to fix opens that template in the editor.
    await refused.getByTestId('cet-edittofix').click();
    await expect(page.getByTestId('cet-onsubmit'), 'PMS-01: Edit to fix opens the edit view').toContainText('Update Template');
    await expect(page.getByTestId('cet-templatename'), 'PMS-01: …with that template loaded').toHaveValue(pmTemplateNames.refused);
  });

  // ===========================================================================================
  // PMS-02 — the strip counts what Postmark doesn't have; Show them lists exactly those
  // ===========================================================================================
  test('PMS-02 the strip lists only templates Postmark does not have (deleted and live left out)', async ({ page }) => {
    await openList(page);

    // Stuck + Refused = 2; Removed Template (deleted, also stuck) must not be counted.
    await expect(page.getByTestId('cet-postmark-strip'), 'PMS-02: the strip counts the 2 stuck/refused, not the deleted one')
      .toContainText(/(?<!\d)2 templates are not in Postmark\./); // the icon's text 'warning' runs straight into the 2
    await page.getByTestId('cet-postmark-strip-show').click();

    await expect(row(page, pmTemplateNames.stuck), 'PMS-02: the stuck template is listed').toBeVisible();
    await expect(row(page, pmTemplateNames.refused), 'PMS-02: the refused template is listed').toBeVisible();
    await expect(row(page, APPROVED), 'PMS-02: a live template is not listed').toHaveCount(0);
    await expect(row(page, PENDING), 'PMS-02: a template still waiting for approval is not listed').toHaveCount(0);
    await expect(row(page, pmTemplateNames.deleted), 'PMS-02: a deleted template is not listed').toHaveCount(0);

    // The Status filter offers the same states; picking In Postmark shows the live one and hides the stuck one.
    await selectMatOption(page, page.getByTestId('cet-mat-select-3'), 'In Postmark');
    await expect(row(page, APPROVED)).toBeVisible();
    await expect(row(page, pmTemplateNames.stuck)).toHaveCount(0);
  });

  // ===========================================================================================
  // PMS-03 — Send again re-approves, the screen waits, then reads Postmark's yes
  // ===========================================================================================
  test('PMS-03 Send again re-approves and the row turns In Postmark only after Postmark answers', async ({ page }) => {
    test.setTimeout(120_000);
    await openList(page);
    const stuck = row(page, pmTemplateNames.stuck);
    const before = await getDoc('email templates', commsIds.EMAIL_PM_STUCK);
    const approvedBefore = ms(before!.approvedDate);

    await stuck.getByTestId('cet-sendagain').click();

    // [APP WRITE] the approval the real cloud function acts on: approved by this admin, at a NEW approval time (the
    // seed has neither; its status is already 'created', as on the 77 real ones, so status proves nothing here).
    const after = await pollUntil(
      () => getDoc('email templates', commsIds.EMAIL_PM_STUCK),
      (d) => !!d && d.templatevalidated === true && ms(d.approvedDate) > approvedBefore,
      { label: 'PMS-03: Send again writes a fresh approval', timeoutMs: 20_000, intervalMs: 500 },
    );
    expect(after!.approvedby, 'PMS-03: approved by the signed-in admin').toBe(commsUids.admin);
    await expect(stuck.getByTestId('cet-postmark-state'), 'PMS-03: the screen waits instead of claiming success')
      .toHaveText(/Sending to Postmark/);
    await expect(stuck.getByTestId('cet-sendagain'), 'PMS-03: no second Send again while waiting').toHaveCount(0);

    // Stand-in for createPostMarkEmailTemplate's success write (see header).
    const FieldValue = admin().firestore.FieldValue;
    await db().collection('email templates').doc(commsIds.EMAIL_PM_STUCK).update({
      postmarktemplateid: '90777', active: true, postmarkstatus: 'approved', postmarksyncedat: FieldValue.serverTimestamp(),
    });

    await expect(snack(page, 'is in Postmark'), 'PMS-03: the screen reports Postmark\'s yes').toBeVisible({ timeout: 20_000 });
    await expect(stuck.getByTestId('cet-postmark-state'), 'PMS-03: the row now reads In Postmark').toHaveText(/In Postmark/);
  });

  // ===========================================================================================
  // PMS-04 — Approve a refused template; an old reason doesn't end the wait, a new one does
  // ===========================================================================================
  test('PMS-04 Approve waits past the old reason and shows Postmark\'s new one in plain words', async ({ page }) => {
    test.setTimeout(120_000);
    await openList(page);
    const refused = row(page, pmTemplateNames.refused);
    const before = await getDoc('email templates', commsIds.EMAIL_PM_REFUSED);
    const approvedBefore = ms(before!.approvedDate);

    await refused.getByTestId('cet-approvetemplate').click();
    await pollUntil(
      () => getDoc('email templates', commsIds.EMAIL_PM_REFUSED),
      (d) => !!d && d.templatevalidated === true && ms(d.approvedDate) > approvedBefore,
      { label: 'PMS-04: Approve writes a fresh approval', timeoutMs: 20_000, intervalMs: 500 },
    );
    // NEGATIVE CONTROL: the doc still carries the OLD reason (older than this approval) — the screen must keep
    // waiting, not report that stale refusal.
    await expect(refused.getByTestId('cet-postmark-state')).toHaveText(/Sending to Postmark/);
    await page.waitForTimeout(2_000);
    await expect(refused.getByTestId('cet-postmark-state'), 'PMS-04: an older reason does not end the wait')
      .toHaveText(/Sending to Postmark/);

    // Stand-in for createPostMarkEmailTemplate's refusal write (see header).
    const FieldValue = admin().firestore.FieldValue;
    await db().collection('email templates').doc(commsIds.EMAIL_PM_REFUSED).update({
      templatevalidated: false, templatestatus: 'created',
      postmarkerror: 'Invalid server name: POSTMARK_STARLABS_V9', postmarkerrorat: FieldValue.serverTimestamp(),
    });

    await expect(snack(page, "server isn't connected"), 'PMS-04: the screen reports the refusal in plain words')
      .toBeVisible({ timeout: 20_000 });
    await expect(refused.getByTestId('cet-postmark-state')).toHaveText(/Postmark refused it/);
    await expect(refused.getByTestId('cet-postmark-error')).toContainText("server isn't connected");
  });

  // ===========================================================================================
  // PMS-05 — Save checks the HTML first
  // ===========================================================================================
  test('PMS-05 Save is blocked on HTML Postmark always refuses, and only then', async ({ page }) => {
    await openList(page);

    // NEGATIVE CONTROL first: a template with clean HTML and a valid name/alias — no check, Save enabled. (Not
    // Pending Email: its alias has spaces, so its Save is disabled for another reason.)
    await row(page, pmTemplateNames.stuck).getByTestId('cet-edittemplate').click();
    await expect(page.getByTestId('cet-templatename')).toHaveValue(pmTemplateNames.stuck);
    await formSettled(page);
    await page.waitForTimeout(800); // the check runs 300 ms after the content settles
    await expect(page.getByTestId('cet-html-check'), 'PMS-05: clean HTML is not flagged').toHaveCount(0);
    await expect(page.getByTestId('cet-html-check-note')).toHaveCount(0);
    await expect(page.getByTestId('cet-onsubmit'), 'PMS-05: clean HTML can be saved').toBeEnabled({ timeout: 15_000 });

    await page.getByTestId('cet-switchtolistview').first().click();
    await expect(row(page, pmTemplateNames.badHtml)).toBeVisible({ timeout: 30_000 });
    await row(page, pmTemplateNames.badHtml).getByTestId('cet-edittemplate').click();
    await expect(page.getByTestId('cet-templatename')).toHaveValue(pmTemplateNames.badHtml);
    await formSettled(page); // so a disabled Save below can only be the HTML check

    const check = page.getByTestId('cet-html-check');
    await expect(check, 'PMS-05: the check lists what Postmark refuses').toBeVisible({ timeout: 10_000 });
    await expect(check).toContainText('2 things to fix');
    // Seeded body: the <link> is on line 3, "<p>Dear {{name," on line 6.
    await expect(check.locator('li').filter({ hasText: 'fonts.googleapis.com' }), 'PMS-05: the Google Fonts stylesheet, by line')
      .toContainText('Line 3:');
    await expect(check.locator('li').filter({ hasText: '{{name,' }), 'PMS-05: the open placeholder, by line')
      .toContainText('Line 6:');
    await expect(check, 'PMS-05: a closed placeholder is not flagged').not.toContainText('login_link');
    await expect(page.getByTestId('cet-onsubmit'), 'PMS-05: Save is blocked').toBeDisabled();
    await expect(page.getByTestId('cet-html-check-note')).toBeVisible();
  });

  // ===========================================================================================
  // PMS-06 — Preview shows the reason next to Approve, and Send again for a stuck one
  // ===========================================================================================
  test('PMS-06 Preview shows the reason beside Approve, and Send again for a stuck template', async ({ page }) => {
    await openList(page);

    await row(page, pmTemplateNames.refused).getByTestId('cet-switchtopreviewview').click();
    await expect(page.getByTestId('cet-postmark-state-2')).toHaveText(/Postmark refused it/);
    await expect(page.getByTestId('cet-postmark-error-2'), 'PMS-06: the reason sits in the preview')
      .toContainText("Postmark couldn't read the HTML");
    await expect(page.getByTestId('cet-approvetemplate-2'), 'PMS-06: Approve is offered again').toBeVisible();
    await expect(page.getByTestId('cet-sendagain-2'), 'PMS-06: refused is fixed by Edit, not Send again').toHaveCount(0);

    await page.getByTestId('cet-switchtolistview-2').click();
    await row(page, pmTemplateNames.stuck).getByTestId('cet-switchtopreviewview').click();
    await expect(page.getByTestId('cet-postmark-state-2')).toHaveText(/Not in Postmark/);
    await expect(page.getByTestId('cet-sendagain-2'), 'PMS-06: a stuck template offers Send again').toBeVisible();
    await expect(page.getByTestId('cet-postmark-error-2'), 'PMS-06: no refusal box for a stuck one').toHaveCount(0);
  });
});
