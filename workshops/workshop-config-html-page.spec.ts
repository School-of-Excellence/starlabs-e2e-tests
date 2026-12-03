// workshop-config-html-page.spec.ts — the workshop editor's HTML page section (starlabs-angular 2026-12-03).
//
//   WHP-01  A workshop that already stores detailpage.htmlpage = true and detailpage.pagelink (the shape production
//           has, e.g. the 7-Day A&H Breakthrough Challenge) opens with HTML page ON, the link and both switches as
//           stored — and saving an unrelated edit keeps them exactly. (Before this change the Enrollment save rebuilt
//           the whole detailpage map from a form that did not know these fields, so it dropped them.)
//   WHP-02  A workshop without them shows HTML page OFF with no fields. Turning it on shows the page link, Show enroll
//           button and Show top; an empty link blocks the save; with a link and only Show enroll button on, the save
//           writes detailpage.htmlpage = true and detailpage.pagelink { link, showenrollbutton: true, showtop: false }.
//           NEGATIVE CONTROL: nothing is written at the document root (htmlpage lives in detailpage).
//   WHP-03  Show top switched on and HTML page switched off: the fields hide, and the save writes htmlpage = false
//           while keeping the page link and its switches.
//
// Recon: starlabs-angular src/app/New-Workshop/workshop-configurationv2/workshop-configurationv2.component.{ts,html} —
//   detailPageForm.htmlpage + detailPageForm.pagelink {link, showenrollbutton, showtop}; buildDetailPageData() always
//   writes both (link trimmed); pageLinkRequired blocks the save while HTML page is on with an empty link (save bar
//   reason "Page link is required while HTML page is on", Save disabled — wc2-button-62). Saved state: wc2-button-63.
//
// THE WORLD: throwaway workshopconfiguration docs (inactive, triggerFunction off, a description so the page can save),
// removed after each test.
//
// Hooks — wc2 (workshop-configurationv2.component.html). New with this change, so the hub-ahead guard
// (scripts/readiness/landed-specs.cjs) skips this file on app branches without it: wc2-html-page-section,
// wc2-html-page-state, wc2-html-page-toggle, wc2-html-page-fields, wc2-html-page-link, wc2-html-page-link-error,
// wc2-html-page-enroll, wc2-html-page-top. Reused: wc2-save-detail-page-59, wc2-button-62, wc2-button-63.
import { test, expect, Page } from '@playwright/test';
import { installWshopStubs, loginAsWshopAdmin } from './support/wshop';
import { attachConsoleGuard, assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';
import { db, getDoc } from '../queue/support/firestore-admin';

const RUN = process.env.WSHOP_RUNID || 'wshop';
const LINK = 'https://example.com/whp-page';

async function seedWorkshop(id: string, detailExtra: Record<string, unknown> = {}): Promise<void> {
  const now = new Date();
  await (db() as any).collection('workshopconfiguration').doc(id).set({
    docid: id, active: false, webactive: false, workshoptype: 'liveworkshop', workshopcompleted: false,
    triggerFunction: false, created: now, testrunid: RUN,
    detailpage: {
      type: 'workshop', title: `WHP Workshop ${RUN}`, description: '<p>Seeded for WHP.</p>',
      registrationStartDate: now, registrationEndDate: now, workshopStartDate: now, workshopEndDate: now,
      ...detailExtra,
    },
  });
}

async function openEditor(page: Page, id: string): Promise<void> {
  await page.goto(`/workshopconfig/${id}`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('wc2-html-page-section'), 'the HTML page section renders under Workshop type')
    .toBeVisible({ timeout: 60_000 });
  await expect(page.locator('input[formcontrolname="title"]'), 'the workshop loaded into the form')
    .toHaveValue(`WHP Workshop ${RUN}`, { timeout: 30_000 });
}

async function saveAndWait(page: Page, label: string): Promise<void> {
  await page.getByTestId('wc2-save-detail-page-59').click();
  await expect(page.getByTestId('wc2-button-63'), `${label}: saved`).toBeVisible({ timeout: 30_000 });
}

const isOn = /(^|\s)on(\s|$)/;

test.describe('Workshop editor — HTML page (detailpage.htmlpage + detailpage.pagelink)', () => {
  let guard: ConsoleGuard;
  const ids: string[] = [];
  test.beforeEach(async ({ page }) => {
    guard = attachConsoleGuard(page);
    await installWshopStubs(page);
  });
  test.afterEach(async () => {
    for (const id of ids.splice(0)) await (db() as any).collection('workshopconfiguration').doc(id).delete();
    assertNoFatal(guard, 'workshop editor HTML page: no fatal console errors / pageerrors');
  });

  test('WHP-01 a stored HTML page opens as stored, and an unrelated save keeps it', async ({ page }) => {
    const W = `${RUN}_W_whp1`; ids.push(W);
    await seedWorkshop(W, { htmlpage: true, pagelink: { link: LINK, showenrollbutton: false, showtop: true } });

    await loginAsWshopAdmin(page);
    await openEditor(page, W);
    await expect(page.getByTestId('wc2-html-page-state'), 'WHP-01: shown as on').toHaveText('On');
    await expect(page.getByTestId('wc2-html-page-toggle')).toHaveClass(isOn);
    await expect(page.getByTestId('wc2-html-page-fields'), 'WHP-01: its fields show').toBeVisible();
    await expect(page.getByTestId('wc2-html-page-link'), 'WHP-01: the stored link').toHaveValue(LINK);
    await expect(page.getByTestId('wc2-html-page-enroll'), 'WHP-01: Show enroll button off, as stored').not.toHaveClass(isOn);
    await expect(page.getByTestId('wc2-html-page-top'), 'WHP-01: Show top on, as stored').toHaveClass(isOn);

    // [REAL-UI] an unrelated edit, then the Enrollment save (which rewrites the whole detailpage map).
    await page.locator('input[formcontrolname="title"]').fill(`WHP Workshop ${RUN} (edited)`);
    await saveAndWait(page, 'WHP-01');
    const after: any = await getDoc('workshopconfiguration', W);
    expect(after.detailpage.title, 'WHP-01: the edit was saved').toBe(`WHP Workshop ${RUN} (edited)`);
    expect(after.detailpage.htmlpage, 'WHP-01: htmlpage kept').toBe(true);
    expect(after.detailpage.pagelink, 'WHP-01: pagelink kept exactly').toEqual({ link: LINK, showenrollbutton: false, showtop: true });
  });

  test('WHP-02 turning HTML page on needs a link, and the save writes the page link map inside detailpage', async ({ page }) => {
    const W = `${RUN}_W_whp2`; ids.push(W);
    await seedWorkshop(W);
    const before: any = await getDoc('workshopconfiguration', W);
    expect(before.detailpage.htmlpage, 'WHP-02 precondition: no htmlpage stored').toBeUndefined();

    await loginAsWshopAdmin(page);
    await openEditor(page, W);
    await expect(page.getByTestId('wc2-html-page-state'), 'WHP-02: off by default').toHaveText('Off');
    await expect(page.getByTestId('wc2-html-page-fields'), 'WHP-02: no fields while off').toHaveCount(0);

    await page.getByTestId('wc2-html-page-toggle').click();
    await expect(page.getByTestId('wc2-html-page-state')).toHaveText('On');
    await expect(page.getByTestId('wc2-html-page-fields'), 'WHP-02: the fields appear').toBeVisible();
    // [ASSERT] the order the operator asked for: Show enroll button, then Show top.
    const enrollBox = await page.getByTestId('wc2-html-page-enroll').boundingBox();
    const topBox = await page.getByTestId('wc2-html-page-top').boundingBox();
    expect(enrollBox && topBox && (topBox.x > enrollBox.x || topBox.y > enrollBox.y), 'WHP-02: Show top comes after Show enroll button').toBeTruthy();

    // [ASSERT] the NEGATIVE: on with no link → the save is blocked and says why.
    // Each tab has its own save bar: find the one that gives the reason.
    await expect(page.locator('.savebar', { hasText: 'Page link is required while HTML page is on' }), 'WHP-02: blocked without a link')
      .toBeVisible();
    await expect(page.getByTestId('wc2-button-62'), 'WHP-02: Save is disabled').toBeDisabled();
    await page.getByTestId('wc2-html-page-link').focus();
    await page.getByTestId('wc2-html-page-link').blur();
    await expect(page.getByTestId('wc2-html-page-link-error'), 'WHP-02: the field says it too').toBeVisible();

    await page.getByTestId('wc2-html-page-link').fill(`  ${LINK}  `);
    await expect(page.getByTestId('wc2-html-page-link-error')).toHaveCount(0);
    await page.getByTestId('wc2-html-page-enroll').click();
    await expect(page.getByTestId('wc2-html-page-enroll')).toHaveClass(isOn);
    await saveAndWait(page, 'WHP-02');

    const after: any = await getDoc('workshopconfiguration', W);
    expect(after.detailpage.htmlpage, 'WHP-02: detailpage.htmlpage').toBe(true);
    expect(after.detailpage.pagelink, 'WHP-02: detailpage.pagelink, link trimmed').toEqual({ link: LINK, showenrollbutton: true, showtop: false });
    expect(after.htmlpage, 'WHP-02: nothing at the document root').toBeUndefined();
    expect(after.pagelink).toBeUndefined();
  });

  test('WHP-03 Show top on and HTML page off: the fields hide, and the save keeps the link', async ({ page }) => {
    const W = `${RUN}_W_whp3`; ids.push(W);
    await seedWorkshop(W, { htmlpage: true, pagelink: { link: LINK, showenrollbutton: false, showtop: false } });

    await loginAsWshopAdmin(page);
    await openEditor(page, W);
    await page.getByTestId('wc2-html-page-top').click();
    await expect(page.getByTestId('wc2-html-page-top'), 'WHP-03: Show top switched on').toHaveClass(isOn);
    await page.getByTestId('wc2-html-page-toggle').click();
    await expect(page.getByTestId('wc2-html-page-state'), 'WHP-03: off').toHaveText('Off');
    await expect(page.getByTestId('wc2-html-page-fields'), 'WHP-03: the fields hide').toHaveCount(0);
    await saveAndWait(page, 'WHP-03');

    const after: any = await getDoc('workshopconfiguration', W);
    expect(after.detailpage.htmlpage, 'WHP-03: off is saved').toBe(false);
    expect(after.detailpage.pagelink, 'WHP-03: the link and switches stay for next time')
      .toEqual({ link: LINK, showenrollbutton: false, showtop: true });
  });
});
