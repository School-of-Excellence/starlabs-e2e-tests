// participant-videoask.spec.ts — /participantvideoask (REAL-UI).
//
// Recon: e2e/recon-allcomp/profiles-analytics.md (PA-47 — route assigned to this suite 2026-09-08).
//
// The module was unclaimed by any suite until this pass: a change to src/app/participant-videoask/**
// routed ZERO gates. It now belongs to profiles.
//
// SCOPE: a mount + empty-state case, labelled as one. The screen reads `arenavideoask`,
// `event collection`, `participant tags` and `participant tag logs`; this suite seeds none of them, so it
// renders its empty state. That is worth pinning because it proves the screen does not THROW on absent
// data — the failure mode that took /bigProfile and /bigchatscreen down elsewhere in this branch, both
// found only once someone finally opened the route.
//
// PA-48..PA-54 PORTED 2026-12-22 to the redesigned screen (app 33a65a2d; journal
// specs/journals/2026-12-22-participant-videoask-redesign-port.md). What changed under the cases:
//   - no "Showing newest N" line and no Search button: filters apply as picked and the list is LIVE
//     (onSnapshot). openScreen waits for the pva-statusline count to equal the seeded rows instead.
//   - the paginator defaults to 25 (options 5..50), so all seven seeded rows sit on page 1.
//   - the Product / Workshop pickers became one Type select (pva-etype) + one event select (pva-event);
//     changing the Type clears the event picks, so a product+workshop OR can no longer be built.
//     PA-50 now proves each pick matches the row's OWN ref field (a row with both refs is under each).
//   - the Event cell is <b>title</b><small>kind</small> (was "title (Kind)").
//   - the answer plays inline (pva-inline-video [src]), not through a <source> child.
//   - PA-53: the list is live, so a record that converts meanwhile loses its status line and Retry in
//     place; the old "stale Retry is refused" path is now only a race and is no longer staged.
//     PA-53 adds the Conversion failed card (all-time server count) and its failed-only view.
//
// Seed (seed-profiles.js §3c): P_VA (delivery sequence has an arenavideoask step), P_NOVA (negative
// control: appointmenttype step only), seven participantvideoask rows uploaded minutes ago (inside the
// default 30-day window): PVA_PROD (productref), PVA_BOTH (workshopref+productref), PVA_WS (workshopref,
// video question), PVA_NOVA (productref -> P_NOVA, image question), PVA_HLS (converted, hls.id),
// PVA_NOHLS (no status, not converted), PVA_FAILED (hlsstatus failed + hlserror).
// Anti-circularity: expected counts are read back from the seeded docs (queryWhere/countWhere); the
// screen computes which products are offered, which rows a pick matches, labels, status and Retry.
//
// Hook prefix: pva (app-participant-videoask).
import { test, expect, Page } from '@playwright/test';
import { installProfileStubs, loginAsProfileAdmin, setVideoAskFields, getVideoAskDoc } from './support/profiles';
const { TESTRUNID, ID } = require('./seed-profiles');
import { attachConsoleGuard, assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';
import { countWhere, getDoc, queryWhere } from '../queue/support/firestore-admin';
import { openSelect } from '../content/support/ui';

let guard: ConsoleGuard;

test.beforeEach(async ({ page }) => {
  guard = attachConsoleGuard(page);
  await installProfileStubs(page);
  // Question-video thumbnails preload their questionurl and answers play from Publitio: keep it off the network.
  await page.route('https://media.publit.io/**', (route) =>
    route.fulfill({ status: 200, contentType: 'video/mp4', body: '' }));
});
test.afterEach(() => assertNoFatal(guard, 'participant-videoask: no fatal console errors / pageerrors'));

test.describe('Profiles — participant videoask (real UI)', () => {
  // ===========================================================================================
  // PA-47 — /participantvideoask mounts over its four unseeded reads
  // ===========================================================================================
  test('PA-47 participantvideoask mounts without throwing on empty collections', async ({ page }) => {
    await loginAsProfileAdmin(page);
    await page.goto('/participantvideoask', { waitUntil: 'domcontentloaded' });

    await expect(
      page.locator('app-participant-videoask'),
      'PA-47: the screen must mount — if this fails on a correct URL, check the /participantvideoask ' +
      'grant in profiles/seed-profiles.js ROUTES (authGuard denies unlisted screens)',
    ).toBeAttached({ timeout: 30_000 });

    // The afterEach console guard is what gives this case its teeth: mounting proves the route resolves,
    // and a clean console proves none of the four reads threw on an absent collection.
    await expect(
      page.locator('app-participant-videoask'),
      'PA-47: the screen must still be attached once its reads settle',
    ).toBeAttached({ timeout: 30_000 });
  });

  // ===========================================================================================
  // PA-48..PA-54 — the redesigned list (live, filters apply as picked)
  // ===========================================================================================
  const VA_PRODUCT = `TEST VA Product ${TESTRUNID}`;
  const NOVA_PRODUCT = `TEST NoVA Product ${TESTRUNID}`;
  const VA_WORKSHOP = `TEST VA Workshop ${TESTRUNID}`;

  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const exactly = (s: string) => new RegExp(`^\\s*${esc(s)}\\s*$`);
  // "7 answers" is followed directly by the "Live" badge ("7 answersLive"), so no \b after "answers".
  const answersText = (n: number) => new RegExp(`^\\s*${n} answers?(?=$|\\s|·|Live)`);

  const answerRows = (page: Page) => page.getByTestId('pva-answer-row');

  /** One Event-cell entry: <b>title</b><small>kind</small>. */
  const eventRef = (page: Page, title: string, kind: string) => page.getByTestId('pva-eventref')
    .filter({ has: page.locator('b', { hasText: exactly(title) }) })
    .filter({ has: page.locator('small', { hasText: exactly(kind) }) });

  async function seededRows(): Promise<any[]> {
    return (await queryWhere('participantvideoask', [['testrunid', '==', TESTRUNID]])) as any[];
  }

  /** Opens the screen and waits until the default 30-day view lists every seeded row (all uploaded minutes ago). */
  async function openScreen(page: Page): Promise<number> {
    const seeded = (await seededRows()).length;
    await loginAsProfileAdmin(page);
    await page.goto('/participantvideoask', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('pva-statusline'), 'bootstrap + default load must finish with every seeded row')
      .toHaveText(answersText(seeded), { timeout: 60_000 });
    await expect(answerRows(page), 'all seeded rows on page 1 (paginator default 25)').toHaveCount(seeded);
    return seeded;
  }

  /** Type select (single) -> the event select for that type, narrowed to this run, one option picked. */
  async function pickEvent(page: Page, typeLabel: string, eventTitle: string) {
    await (await openSelect(page, page.getByTestId('pva-etype')))
      .getByRole('option', { name: typeLabel, exact: true }).click();
    const panel = await openSelect(page, page.getByTestId('pva-event'));
    await panel.getByTestId('pva-type-to-search').fill(TESTRUNID);
    await panel.getByRole('option', { name: eventTitle, exact: true }).click();
    await page.keyboard.press('Escape');
  }

  test('PA-48 the DFU Product list offers only products with a videoask step in their delivery sequence', async ({ page }) => {
    await openScreen(page);
    await (await openSelect(page, page.getByTestId('pva-etype')))
      .getByRole('option', { name: 'DFU Product', exact: true }).click();
    const panel = await openSelect(page, page.getByTestId('pva-event'));
    await panel.getByTestId('pva-type-to-search').fill(TESTRUNID);
    await expect(panel.getByRole('option', { name: VA_PRODUCT, exact: true }),
      'PA-48: P_VA (delivery sequence has an arenavideoask step) is offered').toHaveCount(1);
    await expect(panel.getByRole('option', { name: NOVA_PRODUCT, exact: true }),
      'PA-48: P_NOVA (appointmenttype step only) is not offered').toHaveCount(0);
    await page.keyboard.press('Escape');
  });

  test('PA-49 Event cell shows every reference a row carries', async ({ page }) => {
    await openScreen(page);
    const bothRow = answerRows(page)
      .filter({ has: eventRef(page, VA_WORKSHOP, 'Workshop') })
      .filter({ has: eventRef(page, VA_PRODUCT, 'Product') });
    await expect(bothRow, 'PA-49: the workshopref+productref row lists both refs').toHaveCount(1);
    await expect(eventRef(page, VA_PRODUCT, 'Product'),
      'PA-49: the productref-only row and the workshop+product row both name the product').toHaveCount(2);
    // P_NOVA is not a videoask product, so it is never loaded: shown as-is, by its raw id.
    await expect(eventRef(page, ID.P_NOVA, 'Product'),
      'PA-49: a product outside the videoask set shows its raw id').toHaveCount(1);

    const refless = (await seededRows())
      .filter((r) => !r.productref && !r.workshopref && !r.arenaevent && !r.queueref).length;
    await expect(answerRows(page).filter({ hasText: 'No event' }),
      'PA-49: rows with no reference say "No event"').toHaveCount(refless);
  });

  test('PA-50 an event pick matches the row\'s own ref field: a row with both refs is under each', async ({ page }) => {
    const rows = await seededRows();
    const withProduct = rows.filter((r) => r.productref?.id === ID.P_VA).length;    // PVA_PROD, PVA_BOTH
    const withWorkshop = rows.filter((r) => r.workshopref?.id === ID.VA_WS).length; // PVA_BOTH, PVA_WS
    expect([withProduct, withWorkshop], 'PA-50 precondition: two rows per pick, one shared').toEqual([2, 2]);
    await openScreen(page);

    await pickEvent(page, 'DFU Product', VA_PRODUCT);
    await expect(page.getByTestId('pva-statusline'), 'PA-50: the product pick')
      .toHaveText(answersText(withProduct), { timeout: 30_000 });
    await expect(answerRows(page)).toHaveCount(withProduct);
    await expect(answerRows(page).filter({ has: eventRef(page, VA_PRODUCT, 'Product') }),
      'PA-50: every row shown carries the product').toHaveCount(withProduct);
    await expect(eventRef(page, ID.P_NOVA, 'Product'), 'PA-50: the other product\'s row is excluded').toHaveCount(0);
    await expect(eventRef(page, VA_WORKSHOP, 'Workshop'), 'PA-50: only the shared row names the workshop').toHaveCount(1);

    // Changing the Type clears the event pick (no cross-type OR any more).
    await pickEvent(page, 'Workshop', VA_WORKSHOP);
    await expect(page.getByTestId('pva-statusline'), 'PA-50: the workshop pick')
      .toHaveText(answersText(withWorkshop), { timeout: 30_000 });
    await expect(answerRows(page)).toHaveCount(withWorkshop);
    await expect(answerRows(page).filter({ has: eventRef(page, VA_WORKSHOP, 'Workshop') }),
      'PA-50: every row shown carries the workshop').toHaveCount(withWorkshop);
    await expect(eventRef(page, VA_PRODUCT, 'Product'), 'PA-50: only the shared row names the product').toHaveCount(1);
  });

  // ===========================================================================================
  // PA-51 — signed-URL migration (M-5): play ONLY the Publitio 480p (hls.id) file, never fileurl
  // ===========================================================================================
  // PVA_HLS carries a Storage path in fileurl AND hls.id. If the screen ever used fileurl as a source, the
  // browser would request it relative to the app origin. Publitio is stubbed (beforeEach).
  test('PA-51 plays the HLS file; a Storage path is never used as the video source', async ({ page }) => {
    await openScreen(page);

    await expect(page.getByTestId('pva-playvideo'), 'PA-51: only the converted row offers Play').toHaveCount(1);
    await expect(page.getByText('Not converted yet'), 'PA-51: the old duplicate text is gone').toHaveCount(0);

    await page.getByTestId('pva-playvideo').click();
    const video = page.getByTestId('pva-inline-video');
    await expect(video, 'PA-51: clicking Play mounts the inline player').toHaveCount(1);
    await expect(video, 'PA-51: the source is the Publitio 480p file built from hls.id')
      .toHaveAttribute('src', `https://media.publit.io/file/h_480/E2EHLS${TESTRUNID}.mp4`);
    await expect(page.locator('app-participant-videoask video[src*="videoask/videoask/"], app-participant-videoask source[src*="videoask/videoask/"]'),
      'PA-51: the Storage path in fileurl is never a video source').toHaveCount(0);
  });

  // ===========================================================================================
  // PA-52 — conversion status + Retry (M-5): Retry only where the record is not converted
  // ===========================================================================================
  // Read-only on purpose: clicking Retry writes hlsstatus and starts the videoAskHLS trigger, which
  // belongs to the CF unit tests and the manual test on starlabs-test, not to this UI suite.
  test('PA-52 shows the conversion status and offers Retry only on an unconverted record', async ({ page }) => {
    await openScreen(page);

    const converted = answerRows(page).filter({ has: page.getByTestId('pva-playvideo') });
    await expect(converted, 'PA-52: the converted row').toHaveCount(1);
    await expect(converted.getByTestId('pva-hlsstatus'), 'PA-52: a converted row shows only the video, no status text').toHaveCount(0);
    await expect(converted.getByTestId('pva-retry'), 'PA-52: no Retry on a converted row').toHaveCount(0);

    // Unconverted rows with no status: PVA_NOHLS + the four PA-48..50 rows. (PVA_FAILED is PA-53's.)
    const pending = answerRows(page).filter({
      has: page.getByTestId('pva-hlsstatus').filter({ hasText: exactly('Not converted') }),
    });
    await expect(pending, 'PA-52: every unconverted row without a status shows "Not converted"').toHaveCount(5);
    for (const row of await pending.all()) {
      await expect(row.getByTestId('pva-hlsstatus'), 'PA-52: exactly one status line').toHaveCount(1);
      await expect(row.getByTestId('pva-hlsstatus')).toHaveAttribute('data-status', 'none');
      await expect(row.getByText('No video', { exact: true }), 'PA-52: no player, a "No video" placeholder').toBeVisible();
      await expect(row.getByTestId('pva-playvideo'), 'PA-52: nothing to play').toHaveCount(0);
      await expect(row.getByTestId('pva-retry'), 'PA-52: Retry offered and enabled').toBeEnabled();
    }
  });

  // ===========================================================================================
  // PA-53 — failed conversion: status, hlserror on hover, Retry, the failed card; live update
  // ===========================================================================================
  // PVA_FAILED is seeded with hlsstatus 'failed' + hlserror and NO fileurl, so the real videoAskHLS trigger
  // in the emulator leaves it alone. The later admin write stands in for "the function finished
  // meanwhile"; what is asserted is the APP's live list dropping the status line and Retry in place.
  test('PA-53 shows a conversion failure with its error, Retry and the failed view; a record that converts updates live', async ({ page }) => {
    const docId = ID.PVA_FAILED;
    const hlserror = `E2E forced failure ${TESTRUNID}`;
    await setVideoAskFields(docId, { hlsstatus: 'failed', hlserror });   // re-run safe precondition
    try {
      const failedTotal = await countWhere('participantvideoask', [['hlsstatus', '==', 'failed']]);
      const seeded = await openScreen(page);

      const failedRow = answerRows(page).filter({
        has: page.getByTestId('pva-hlsstatus').filter({ hasText: 'Conversion failed' }),
      });
      await expect(failedRow, 'PA-53: exactly one failed row').toHaveCount(1);
      await expect(failedRow.getByTestId('pva-hlsstatus'), 'PA-53: one status line').toHaveCount(1);
      await expect(failedRow.getByTestId('pva-hlsstatus')).toHaveAttribute('data-status', 'failed');
      await expect(failedRow.getByTestId('pva-retry'), 'PA-53: Retry offered and enabled').toBeEnabled();
      await expect(failedRow.getByTestId('pva-retry-error'), 'PA-53: no error shown').toHaveCount(0);

      // hlserror on hover (matTooltip on the status line).
      await failedRow.getByTestId('pva-hlsstatus').hover();
      await expect(page.locator('.mat-mdc-tooltip, .mdc-tooltip').filter({ hasText: hlserror }),
        'PA-53: hovering the status shows hlserror').toBeVisible({ timeout: 10_000 });

      // The Conversion failed card: the all-time server count, and a view of just those rows.
      await expect(page.getByTestId('pva-failed'), 'PA-53: the card counts every failed record')
        .toHaveText(new RegExp(`^\\s*${failedTotal}\\s+Conversion failed`), { timeout: 30_000 });
      await page.getByTestId('pva-failed').click();
      await expect(page.getByTestId('pva-failed-bar'), 'PA-53: the failed-only view').toBeVisible();
      await expect(answerRows(page), 'PA-53: only failed rows').toHaveCount(failedTotal, { timeout: 30_000 });
      await expect(answerRows(page).filter({ hasText: 'Not converted' }), 'PA-53: the unconverted rows are excluded').toHaveCount(0);
      await expect(page.getByTestId('pva-playvideo'), 'PA-53: the converted row is excluded').toHaveCount(0);
      await page.getByTestId('pva-failed-back').click();
      await expect(page.getByTestId('pva-failed-bar')).toHaveCount(0);
      await expect(answerRows(page), 'PA-53: back to every row').toHaveCount(seeded, { timeout: 30_000 });

      // Meanwhile the record converts: the live list drops its status line and Retry without a reload.
      await setVideoAskFields(docId, { hlsstatus: 'success', hlserror: null });
      await expect(failedRow, 'PA-53: no failed row once the record converted').toHaveCount(0, { timeout: 20_000 });
      await expect(answerRows(page), 'PA-53: the row itself stays').toHaveCount(seeded);
      await expect(page.getByTestId('pva-retry'), 'PA-53: Retry left only on the five unconverted rows').toHaveCount(5);
    } finally {
      await setVideoAskFields(docId, { hlsstatus: 'failed', hlserror });   // leave the seed as found
    }
  });

  // ===========================================================================================
  // PA-54 — Video Ask Question column: the question each row answered, from its template
  // ===========================================================================================
  // Seed: PVA_NOVA → image-question template, PVA_WS → video-question template, the other five rows → VA_TPL,
  // which has no questionurl (negative control: they show "No question video"). Expected counts are read
  // back from the seeded rows + templates here, not assumed.
  test('PA-54 Video Ask Question column: image enlarges and closes, video plays only on click, no question → none', async ({ page }) => {
    const rows = await seededRows();
    const tpl = async (id: string) => (await getDoc('arenavideoask', id)) as any;
    let imgRows = 0, vidRows = 0;
    for (const r of rows) {
      const t = await tpl(r.videoaskid);
      if (t?.questionurl && t.questiontype === 'image') imgRows++;
      if (t?.questionurl && t.questiontype === 'video') vidRows++;
    }
    expect([imgRows, vidRows, rows.length - imgRows - vidRows], 'PA-54 precondition: 1 image, 1 video, the rest without a question').toEqual([1, 1, rows.length - 2]);

    await openScreen(page);
    await expect(page.getByTestId('pva-question-image'), 'PA-54: one image question').toHaveCount(imgRows, { timeout: 30_000 });
    await expect(page.getByTestId('pva-playquestion'), 'PA-54: one video question, as a thumbnail').toHaveCount(vidRows);
    await expect(page.getByTestId('pva-question-video'), 'PA-54: no question player until clicked').toHaveCount(0);
    await expect(answerRows(page).filter({ hasText: 'No question video' }), 'PA-54: rows whose template has no question')
      .toHaveCount(rows.length - imgRows - vidRows);

    const overlay = page.getByTestId('pva-question-overlay');
    // Each click has its own timeout so a failure names the step, not the 120 s test timeout.
    await page.getByTestId('pva-question-image').click({ timeout: 15_000 });
    await expect(overlay, 'PA-54: clicking the image opens it large').toBeVisible();
    await expect(overlay.locator('img'), 'PA-54: the overlay shows that template\'s image')
      .toHaveAttribute('src', /^data:image\/png;base64,/);
    await page.keyboard.press('Escape');
    await expect(overlay, 'PA-54: Esc closes it').toHaveCount(0);

    await page.getByTestId('pva-question-image').click({ timeout: 15_000 });
    await expect(overlay).toBeVisible();
    await page.getByTestId('pva-question-close').click({ timeout: 15_000 });
    await expect(overlay, 'PA-54: the close button closes it').toHaveCount(0);

    // A click on the backdrop (outside the box) closes it. Dispatched on the overlay itself: a real click at its
    // (5,5) corner timed out in CI run 51035507256 attempt 5, most likely because app chrome sits above it there.
    await page.getByTestId('pva-question-image').click({ timeout: 15_000 });
    await expect(overlay).toBeVisible();
    await overlay.dispatchEvent('click');
    await expect(overlay, 'PA-54: a click on the backdrop closes it').toHaveCount(0);
    // … and a click inside the box does not (the box stops propagation).
    await page.getByTestId('pva-question-image').click({ timeout: 15_000 });
    await page.getByTestId('pva-question-box').click({ timeout: 15_000 });
    await expect(overlay, 'PA-54: a click inside the box keeps it open').toBeVisible();
    await page.keyboard.press('Escape');
    await expect(overlay).toHaveCount(0);

    await page.getByTestId('pva-playquestion').click({ timeout: 15_000 });
    const qv = page.getByTestId('pva-question-video');
    await expect(qv, 'PA-54: clicking the thumbnail opens the question video').toHaveCount(1);
    await expect(qv, 'PA-54: it plays the template\'s questionurl')
      .toHaveAttribute('src', `https://media.publit.io/file/VideoAsk/E2EQ${TESTRUNID}.mp4`);
    await page.keyboard.press('Escape');
    await expect(overlay).toHaveCount(0);
    await expect(page.getByTestId('pva-playvideo'), 'PA-54: the answer-video Play (PA-51) is untouched').toHaveCount(1);
  });
});
