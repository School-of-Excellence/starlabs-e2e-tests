// eiflix-home-config.spec.ts — /eiflixhomeconfig (New-Workshop/upcomingworkshops).
//
// Recon: e2e/recon-allcomp/workshops.md "Addendum — 2026-09-04" (WS-18 / WS-19).
//
// The screen reads ONE collection (`eiflixhomewidgets`) and partitions it CLIENT-SIDE by `widgettype`
// into the "Upcoming Workshops" and "Ads" tabs (upcomingworkshops.component.ts:129,133). The route has
// NO canActivate (app.routes.ts:286), so nothing here asserts reachability.
//
// Anti-circularity — why the 'ads' doc must exist:
//   WS-18 asserts an ads-typed widget does NOT appear in the comingsoon tab. With no ads doc seeded,
//   that assertion passes trivially whether or not the partition runs. The seeded ads widget is the
//   negative control that makes the filter falsifiable.
//
// ── 2026-12-08 — "Daily Question" in the Create / Assign EiFlix Home library (WS-78, WS-79) ──────────
//   WS-78  The library's Widgets section offers Daily Question (fire icon, kind "Widget") after Coming Soon
//          and Masterclass. Adding it appends a row at the END; dragged (CDK handle) to sit right after the Pick
//          of the Week row (position 2) and saved, classify/eiflixwebapp.homeconfig[1] is EXACTLY
//          {type,label,title:'Daily Question',subtitle:'',showto:'both',audiencetype:'',journey:[],tier:[],
//          value:'dailyquestion'}, every other entry is unchanged and in order, and a reload shows it in the
//          same place. NEGATIVE CONTROL: a widget already on the home (Coming Soon) cannot be added again.
//   WS-79  A homeconfig that already stores a (customised) Daily Question at index 1 survives an unrelated edit
//          (Coming Soon's subtitle + show-to) and save exactly as stored; nothing else moves, and the
//          seriesref / adref DocumentReferences come back as references to the same paths (compared by .path).
//          NEGATIVE CONTROL: the stored Daily Question cannot be added a second time (library item disabled, one
//          dailyquestion entry after the save). POSITIVE pair: the edit itself is what the app wrote.
//
//   Recon (starlabs-angular, src/app/New-Workshop/upcomingworkshops/eiflixhomeconfig/eiflixhomeconfig.component):
//     .ts:75-82   staticOptions gains { key:'dailyquestion', label:'Daily Question', type:'dailyquestion' }
//     .ts:368,377 typeIcon → 'local_fire_department', typeLabel → 'Widget'
//     .ts:328-338 addOption pushes makeItem(key, label) at the END and expands that row
//     .ts:231,258 hydrate: key = entry.type for non-series entries (so a stored dailyquestion re-hydrates)
//     .ts:475     dropGroup reorders whole rows; .ts:539-559 save writes {type,label,title,subtitle,showto,
//                 audiencetype,journey,tier,value:type}; .ts:566 setDoc(classify/eiflixwebapp, merge)
//     .html:25 library (eif2-add-option-1), :81-90 cdkDropList / cdkDrag rows, drag handle eif2-event-6,
//     :133 expand chevron eif2-event-8, :165 show-to eif2-set-show-to-10, :75 Save eif2-button-4.
//
//   THE WORLD (emulator only; the live homeconfig is never touched): a run-tagged Pick of the Week series
//   (eiflixhomeseries/<RUN>_hs_dq_potw, pickoftheweek:true) and classify/eiflixwebapp.homeconfig seeded in the
//   app's own saved shape — [Pick of the Week series (journey audience, tags, seriesref), (Daily Question in
//   WS-79 only), Coming Soon, Masterclass (tier audience), one-ad row (adref → the seeded HW_ADS ad)].
//   Cleanup: resetEiflixHomeConfig() (the file's existing reset) + delete the series doc, in afterEach.
//
// Hooks — prefixes: upc (upcomingworkshops), cre (createupcomingworkshops), hom (homeseries),
//   eif2 (eiflixhomeconfig). WS-78/79 reuse eif2-add-option-1, eif2-toggle-group-5, eif2-event-6, eif2-event-8,
//   eif2-set-show-to-10, eif2-button-4. The Daily Question change added NO new hook, so the hub-ahead guard
//   (scripts/readiness/landed-specs.cjs) does NOT gate this file: on an app branch without the option, WS-78/79
//   fail rather than skip — land the app change before (or with) this spec.
import { test, expect, Page, Locator } from '@playwright/test';
import {
  wsAddIds, wsAddNames, installWshopStubs, loginAsWshopAdmin, resetHomeWidgetAds,
  wsUpcomingCostTitle, cleanUpcomingCostWidget,
  wsHomeSeriesTitle, wsHomeSeriesFields, wsHomeSeriesEpisodeTitle, cleanHomeSeriesFieldsDoc,
  wsHomeSeriesLink, seedHomeSeriesLinkDoc, cleanHomeSeriesLinkDoc,
  wsAudienceNames, eiflixHomeConfig, resetEiflixHomeConfig,
} from './support/wshop';
import { attachConsoleGuard, assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';
import { db, getDoc, queryWhere, pollUntil } from '../queue/support/firestore-admin';

const RUN = process.env.WSHOP_RUNID || 'wshop';

/** Open the "Upcoming Workshops" tab — tab 1 is "Create / Assign EiFlix Home", not a table. */
async function openComingSoonTab(page: import('@playwright/test').Page) {
  await page.getByRole('tab', { name: 'Upcoming Workshops' }).click();
  await expect(page.locator('table.upcoming-table').first()).toBeVisible({ timeout: 30_000 });
}

// ── Daily Question (WS-78 / WS-79) world + helpers ────────────────────────────────────────────────

/** The run-tagged Pick of the Week series the Daily Question is placed after. */
const DQ_POTW = { id: `${RUN}_hs_dq_potw`, title: `WS DQ Pick ${RUN}` };

/** The exact entry the app must write for a Daily Question added from the library and saved unedited. */
const DQ_SAVED_UNEDITED = {
  type: 'dailyquestion', label: 'Daily Question', title: 'Daily Question', subtitle: '', showto: 'both',
  audiencetype: '', journey: [], tier: [], value: 'dailyquestion',
};

/** What WS-79 types into Coming Soon's Subtitle — the seed stores '' there. */
const DQ_UNRELATED_SUBTITLE = `WS-79 edited ${RUN}`;

/**
 * Admin-SDK values → plain data: a DocumentReference becomes { ref: <path> }, recursively, so a seeded entry and
 * the one the app wrote back compare with toEqual while still proving the field is a REFERENCE (a string path
 * would stay a string and fail the comparison).
 */
function plainRefs(v: any): any {
  if (Array.isArray(v)) return v.map(plainRefs);
  if (v && typeof v === 'object') {
    if (typeof v.path === 'string' && typeof v.id === 'string' && 'firestore' in v) return { ref: v.path };
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plainRefs(x)]));
  }
  return v;
}

/**
 * The seeded homeconfig, in exactly the shape the editor saves (save(), ts:539-559), so an untouched entry must
 * round-trip unchanged. Index 0 is the Pick of the Week series row; the Daily Question sits at index 1 only when
 * `withDailyQuestion` (WS-79).
 */
function dqHomeEntries(withDailyQuestion: boolean): any[] {
  const fs = db() as any;
  const potw = {
    type: 'homeseries', label: DQ_POTW.title, title: 'Pick of the week', subtitle: 'Hand-picked', showto: 'both',
    audiencetype: 'journey', journey: [wsAddIds.JRN_AUD], tier: [],
    value: DQ_POTW.id, seriesref: fs.doc(`eiflixhomeseries/${DQ_POTW.id}`), enabletag: true, tags: ['New', 'Hot'],
  };
  const dailyQuestion = {
    type: 'dailyquestion', label: 'Daily Question', title: 'Question of the day', subtitle: 'Keep your streak',
    showto: 'exist', audiencetype: 'tier', journey: [], tier: [wsAddIds.TIER_AUD], value: 'dailyquestion',
  };
  const comingSoon = {
    type: 'comingsoon', label: 'Coming Soon', title: 'Coming up', subtitle: '', showto: 'new',
    audiencetype: '', journey: [], tier: [], value: 'comingsoon',
  };
  const masterclass = {
    type: 'masterclass', label: 'Masterclass', title: 'Masterclass', subtitle: 'Live', showto: 'exist',
    audiencetype: 'tier', journey: [], tier: [wsAddIds.TIER_AUD], value: 'masterclass',
  };
  const adRow = {
    type: 'ads', label: 'Ads', ads: [{
      value: wsAddIds.HW_ADS, label: wsAddNames.hwAds, adref: fs.doc(`eiflixhomewidgets/${wsAddIds.HW_ADS}`),
      title: 'Ad slot', subtitle: '', showto: 'both', audiencetype: '', journey: [], tier: [],
    }],
  };
  return withDailyQuestion
    ? [potw, dailyQuestion, comingSoon, masterclass, adRow]
    : [potw, comingSoon, masterclass, adRow];
}

/** PRECONDITION write (emulator only): the Pick of the Week series, the referenced ad, and the homeconfig. */
async function seedDqWorld(withDailyQuestion: boolean): Promise<any[]> {
  const fs = db() as any;
  await resetHomeWidgetAds();   // the ad the one-ad row references, in its seeded shape (label = its title)
  await fs.collection('eiflixhomeseries').doc(DQ_POTW.id).set({
    docid: DQ_POTW.id, title: DQ_POTW.title, pickoftheweek: true, heading: 'Pick of the week',
    homeseries: [{ title: 'Ep 1', footer: '', headtag: '', subtitle: '' }],
    created: new Date(), testrunid: RUN, _testdata: true,
  });
  const entries = dqHomeEntries(withDailyQuestion);
  await fs.collection('classify').doc('eiflixwebapp')
    .set({ homeconfig: entries, testrunid: RUN, _testdata: true }, { merge: true });
  return plainRefs(entries);
}

async function cleanDqWorld(): Promise<void> {
  await resetEiflixHomeConfig();
  await (db() as any).collection('eiflixhomeseries').doc(DQ_POTW.id).delete().catch(() => { });
}

/** The homeconfig array as the app left it, refs flattened to { ref: path }. */
async function dqHomeconfigNow(): Promise<any[]> {
  const d: any = await getDoc('classify', 'eiflixwebapp');
  return plainRefs(Array.isArray(d?.homeconfig) ? d.homeconfig : []);
}

/** Open the Create / Assign EiFlix Home tab and wait for the hydrated rows. */
async function openHomeLayout(page: Page, rowCount: number): Promise<void> {
  await page.getByRole('tab', { name: 'Create / Assign EiFlix Home' }).click();
  await expect(page.getByTestId('eif2-toggle-group-5'), 'the stored home rows hydrate')
    .toHaveCount(rowCount, { timeout: 30_000 });
}

/** The row names top to bottom, as the layout list shows them. */
async function homeRowNames(page: Page): Promise<string[]> {
  return (await page.getByTestId('eif2-toggle-group-5').locator('.row-name').allTextContents()).map((s) => s.trim());
}

/** A box that has stopped moving (addOption scrolls the new row into view smoothly). */
async function settledBox(loc: Locator, label: string): Promise<{ x: number; y: number; width: number; height: number }> {
  let last = '';
  await expect.poll(async () => {
    const b = await loc.boundingBox();
    const k = b ? `${Math.round(b.x)},${Math.round(b.y)},${Math.round(b.width)},${Math.round(b.height)}` : 'none';
    const settled = k !== 'none' && k === last;
    last = k;
    return settled;
  }, { message: `${label}: position settles`, timeout: 10_000, intervals: [150] }).toBe(true);
  return (await loc.boundingBox())!;
}

/**
 * CDK drag by the row's handle: press, pass the 5px drag-start threshold, then travel in small steps to the
 * middle of the target row's slot (each sibling the pointer enters swaps with the dragged row), then release.
 */
async function dragByHandle(page: Page, handle: Locator, targetRow: Locator, label: string): Promise<void> {
  await targetRow.scrollIntoViewIfNeeded();
  const from = await settledBox(handle, `${label}: drag handle`);
  const to = await settledBox(targetRow, `${label}: target row`);
  const x = from.x + from.width / 2;
  const y0 = from.y + from.height / 2;
  const y1 = to.y + to.height / 2;
  await page.mouse.move(x, y0);
  await page.mouse.down();
  await page.mouse.move(x, y0 - 8, { steps: 4 });
  await page.mouse.move(x, y1, { steps: 30 });
  await page.mouse.move(x, y1 - 2, { steps: 2 });
  await page.mouse.up();
}

test.describe('Workshops — eiflix home config (real UI, anti-circular)', () => {
  let guard: ConsoleGuard;
  test.beforeEach(async ({ page }) => {
    guard = attachConsoleGuard(page);
    await installWshopStubs(page);
  });
  test.afterEach(() => assertNoFatal(guard, 'eiflixhomeconfig: no fatal console errors / pageerrors'));

  // ===========================================================================================
  // WS-18 — the widgettype partition is real: comingsoon renders, ads does NOT (same collection)
  // ===========================================================================================
  test('WS-18 the comingsoon tab shows comingsoon widgets and excludes ads widgets', async ({ page }) => {
    await loginAsWshopAdmin(page);
    await page.goto('/eiflixhomeconfig', { waitUntil: 'domcontentloaded' });
    await openComingSoonTab(page);

    // [REAL-UI] the comingsoon-typed widget the app drew from its stream.
    await expect(
      page.locator('tr.mat-mdc-row, tr[mat-row]').filter({ hasText: wsAddNames.hwFirst }),
      'WS-18: a widgettype:comingsoon widget must render in the Upcoming Workshops tab',
    ).toHaveCount(1, { timeout: 30_000 });

    // [ASSERT] the ads-typed widget from the SAME collection must be absent here. This is the whole
    // case: both docs live in `eiflixhomewidgets`, so the only thing that can keep them apart is the
    // app's own `w.widgettype === 'comingsoon'` filter (ts:129).
    await expect(
      page.locator('tr.mat-mdc-row, tr[mat-row]').filter({ hasText: wsAddNames.hwAds }),
      'WS-18: a widgettype:ads widget must NOT leak into the comingsoon tab (partition, ts:129)',
    ).toHaveCount(0);

    // And it IS present in the Ads tab — proving the doc exists and only the partition moved it.
    await page.getByRole('tab', { name: 'Ads' }).click();
    await expect(
      page.locator('tr.mat-mdc-row, tr[mat-row]').filter({ hasText: wsAddNames.hwAds }),
      'WS-18: the same ads widget MUST render in the Ads tab (proves it was seeded, not missing)',
    ).toHaveCount(1, { timeout: 30_000 });
  });

  // ===========================================================================================
  // WS-19 — rows render in `order` sequence; a widget with NO order field sorts last
  // ===========================================================================================
  test('WS-19 comingsoon rows sort by order, and an order-less widget sorts last', async ({ page }) => {
    await loginAsWshopAdmin(page);
    await page.goto('/eiflixhomeconfig', { waitUntil: 'domcontentloaded' });
    await openComingSoonTab(page);

    await expect(
      page.locator('tr.mat-mdc-row, tr[mat-row]').filter({ hasText: wsAddNames.hwFirst }),
    ).toHaveCount(1, { timeout: 30_000 });

    // [ASSERT] read the rendered row sequence and check OUR three widgets' relative positions. The seed
    // stores order:1, order:2 and NO order at all; the sequence is the app's sort (ts:130) with
    // orderOf() falling back to MAX_SAFE_INTEGER for the missing field (ts:260). The "sorts last"
    // behaviour is a real branch — it is only observable because one seeded doc omits `order`.
    const rows = await page.locator('table.upcoming-table tr.mat-mdc-row, table.upcoming-table tr[mat-row]').allTextContents();
    const idx = (needle: string) => rows.findIndex((r) => r.includes(needle));
    const iFirst = idx(wsAddNames.hwFirst);
    const iSecond = idx(wsAddNames.hwSecond);
    const iUnordered = idx(wsAddNames.hwUnordered);

    expect(iFirst, 'WS-19: the order:1 widget rendered').toBeGreaterThanOrEqual(0);
    expect(iSecond, 'WS-19: the order:2 widget rendered').toBeGreaterThanOrEqual(0);
    expect(iUnordered, 'WS-19: the order-less widget rendered').toBeGreaterThanOrEqual(0);
    expect(iFirst, `WS-19: order:1 (${iFirst}) must precede order:2 (${iSecond})`).toBeLessThan(iSecond);
    expect(
      iSecond,
      `WS-19: order:2 (${iSecond}) must precede the order-less widget (${iUnordered}) — orderOf() falls back to MAX_SAFE_INTEGER`,
    ).toBeLessThan(iUnordered);
  });

  // ===========================================================================================
  // WS-20 — deleting a widget accepts the confirm() and removes the doc (write path)
  // ===========================================================================================
  // DIALOG TRAP: deleteFrom() early-returns unless window.confirm returns true (ts:381). Playwright
  // AUTO-DISMISSES an unhandled dialog, so with no handler the deleteDoc never runs and a test that
  // merely checked "no error appeared" would still go green. The handler is registered before the
  // click, and the assertion is the Firestore post-state — which an auto-dismissed dialog cannot produce.
  //
  // Deletes the ADS widget rather than a comingsoon one: it is the disposable member of the seed (its
  // other job, as WS-18's negative control, is re-established by the reset helper on every run).
  test('WS-20 deleting an ads widget removes the eiflixhomewidgets doc', async ({ page }) => {
    // [PRECONDITION] re-create the target so the case is order- and re-run-independent.
    await resetHomeWidgetAds();
    const before = await getDoc('eiflixhomewidgets', wsAddIds.HW_ADS);
    expect(before, 'WS-20: the delete target must exist before the action').toBeTruthy();

    await loginAsWshopAdmin(page);
    await page.goto('/eiflixhomeconfig', { waitUntil: 'domcontentloaded' });
    await page.getByRole('tab', { name: 'Ads' }).click();

    const row = page.locator('tr.mat-mdc-row, tr[mat-row]').filter({ hasText: wsAddNames.hwAds });
    await expect(row, 'WS-20: the ads row must render').toHaveCount(1, { timeout: 30_000 });

    page.once('dialog', (d) => d.accept());   // deleteFrom()'s confirm (ts:381) — see DIALOG TRAP above
    await row.locator('button.del-btn').click();

    // [ASSERT] the doc is gone — the post-state the APP produced via deleteDoc (ts:383).
    const after = await pollUntil(
      () => getDoc('eiflixhomewidgets', wsAddIds.HW_ADS),
      (d) => d === null,
      { label: 'WS-20: eiflixhomewidgets doc deleted by the app', timeoutMs: 30_000 },
    );
    expect(after, 'WS-20: the app deleted the widget doc').toBeNull();
    await expect(row, 'WS-20: the deleted row must leave the table').toHaveCount(0, { timeout: 15_000 });

    // Restore it so a later WS-18 run still has its negative control (suite order is serial, but this
    // keeps the file independent of ordering).
    await resetHomeWidgetAds();
  });
  // ===========================================================================================
  // WS-38 — Cost is optional on an upcoming workshop, and an unset Cost is stored as ""
  // ===========================================================================================
  // Two branches in one action, both falsifiable:
  //   · Cost carried Validators.required until 2026-09-24. If it still did, save() would
  //     early-return on form.invalid (createupcomingworkshops.component.ts:777) and NO document
  //     would ever appear — the poll below would time out rather than pass.
  //   · The save normalises with `(raw.cost || '').toLowerCase()` (ts:808). A strict toBe('')
  //     fails on null, on undefined and on a missing field, which is exactly the distinction
  //     asked for: empty string, never null.
  // The Cost control is never touched — this is the "did not select anything" path.
  test('WS-38 an upcoming workshop saves with no Cost chosen, and stores it as an empty string', async ({ page }) => {
    // [PRECONDITION] no leftover from an earlier run; the app generates the id, so title is the handle.
    await cleanUpcomingCostWidget();

    await loginAsWshopAdmin(page);
    await page.goto('/eiflixhomeconfig', { waitUntil: 'domcontentloaded' });
    await openComingSoonTab(page);

    await page.getByTestId('upc-open-dialog-1').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog, 'WS-38: the add dialog must open').toBeVisible({ timeout: 30_000 });

    // Event date — the input is readonly and opens the picker; take today's cell.
    await dialog.getByTestId('cre-picker-2').click();
    await page.locator('.mat-calendar-body-today').first().click();
    await expect(dialog.getByTestId('cre-picker-2'), 'WS-38: a date was chosen').not.toHaveValue('');

    // The other two required fields. Cost is deliberately left alone.
    await dialog.locator('input[formcontrolname="type"]').fill('workshop');
    await dialog.locator('input[formcontrolname="title"]').fill(wsUpcomingCostTitle);

    // [REAL-UI] with Cost untouched, the form is submittable — the button is the app's own
    // readout of the remaining validators.
    const submit = dialog.getByTestId('cre-button-9');
    await expect(submit, 'WS-38: Cost does not block the save').toBeEnabled();
    await submit.click();
    await expect(dialog, 'WS-38: the dialog closes on a successful save').toBeHidden({ timeout: 30_000 });

    // [ASSERT] the document the APP created, found by the title we typed — read back from
    // Firestore, never from the screen.
    const created = await pollUntil(
      async () => (await queryWhere('eiflixhomewidgets', [['title', '==', wsUpcomingCostTitle]]))[0] || null,
      (d: any) => d !== null,
      { label: 'WS-38: the app created the upcoming workshop', timeoutMs: 30_000 },
    );
    expect(created, 'WS-38: the save went through with no Cost chosen').toBeTruthy();
    expect((created as any).widgettype, 'WS-38: it is a comingsoon widget').toBe('comingsoon');
    // The whole point: an empty string, and not null, undefined or a missing key.
    expect((created as any).cost, 'WS-38: an unset Cost is stored as an empty string').toBe('');
    expect((created as any).cost, 'WS-38: an unset Cost is NOT null').not.toBeNull();

    await cleanUpcomingCostWidget();
  });
  // ===========================================================================================
  // WS-39 — the Add Home Series dialog carries the six series-level fields, and saves them
  // ===========================================================================================
  // Added 2026-09-29: pickoftheweek (toggle) + heading / headleft / headright / subtitle /
  // buttontext (inputs), beside the series Title. This Subtitle belongs to the SERIES — each episode card in the same
  // dialog has its own `subtitle`, and the two must not be confused, so the case asserts the series
  // subtitle at the TOP level of the document while the episode row keeps its own.
  //
  // Anti-circularity: every value below is typed BY the test and read back out of Firestore from
  // the document the APP created. The seed writes none of them, so a passing assertion can only
  // come from the dialog's own save path (homeseries.component.ts:206).
  test('WS-39 Add Home Series stores pick of the week, heading, head left, head right, subtitle and button text', async ({ page }) => {
    // [PRECONDITION] no leftover from an earlier run; the app generates the id, so title is the handle.
    await cleanHomeSeriesFieldsDoc();

    await loginAsWshopAdmin(page);
    await page.goto('/eiflixhomeconfig', { waitUntil: 'domcontentloaded' });
    await page.getByRole('tab', { name: 'Home Series' }).click();

    await page.getByTestId('upc-open-home-series-dialog-8').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog, 'WS-39: the Add Home Series dialog must open').toBeVisible({ timeout: 30_000 });

    // Series title, then the five fields under test.
    await dialog.locator('input[formcontrolname="title"]').first().fill(wsHomeSeriesTitle);
    await dialog.getByTestId('hom-heading').fill(wsHomeSeriesFields.heading);
    await dialog.getByTestId('hom-subtitle').fill(wsHomeSeriesFields.subtitle);
    await dialog.getByTestId('hom-headleft').fill(wsHomeSeriesFields.headleft);
    await dialog.getByTestId('hom-headright').fill(wsHomeSeriesFields.headright);
    await dialog.getByTestId('hom-buttontext').fill(wsHomeSeriesFields.buttontext);

    // The toggle is a mat-slide-toggle: click its own button, then read the app's state back.
    const pick = dialog.getByTestId('hom-pickoftheweek');
    await pick.locator('button[role="switch"]').click();
    await expect(pick.locator('button[role="switch"]'), 'WS-39: the toggle turned on')
      .toHaveAttribute('aria-checked', 'true');

    // At least one episode is required before the dialog will save (ts:188).
    await dialog.locator('mat-select[formcontrolname="selectedEpisodes"]').click();
    const option = page.getByRole('option', { name: wsHomeSeriesEpisodeTitle });
    await expect(option, 'WS-39: the seeded episode must be offered').toBeVisible({ timeout: 30_000 });
    await option.click();
    await page.keyboard.press('Escape');

    await dialog.getByTestId('hom-button-5').click();
    await expect(dialog, 'WS-39: the dialog closes on a successful save').toBeHidden({ timeout: 30_000 });

    // [ASSERT] the document the APP created, found by the title we typed.
    const created: any = await pollUntil(
      async () => (await queryWhere('eiflixhomeseries', [['title', '==', wsHomeSeriesTitle]]))[0] || null,
      (d: any) => d !== null,
      { label: 'WS-39: the app created the home series', timeoutMs: 30_000 },
    );
    expect(created, 'WS-39: the save went through').toBeTruthy();

    // The six fields, each compared to the value this test supplied.
    expect(created.pickoftheweek, 'WS-39: pick of the week is stored as a boolean true').toBe(true);
    expect(created.heading, 'WS-39: heading is stored').toBe(wsHomeSeriesFields.heading);
    expect(created.headleft, 'WS-39: head left is stored').toBe(wsHomeSeriesFields.headleft);
    expect(created.headright, 'WS-39: head right is stored').toBe(wsHomeSeriesFields.headright);
    expect(created.subtitle, 'WS-39: the SERIES subtitle is stored at the top level')
      .toBe(wsHomeSeriesFields.subtitle);
    expect(created.buttontext, 'WS-39: button text is stored').toBe(wsHomeSeriesFields.buttontext);

    // [ASSERT] the per-episode row still owns its own subtitle — the series subtitle did not
    // overwrite it, and the episode picked is the one we chose.
    expect(Array.isArray(created.homeseries), 'WS-39: the episode rows are still written').toBe(true);
    expect(created.homeseries.length, 'WS-39: one episode was picked').toBe(1);
    expect(created.homeseries[0].subtitle, 'WS-39: the episode row keeps its own (empty) subtitle').toBe('');

    await cleanHomeSeriesFieldsDoc();
  });
  // ===========================================================================================
  // WS-40 — a home row is narrowed to journeys OR tiers, never both, and stores document ids
  // ===========================================================================================
  // Added 2026-09-29 to the "Create / Assign EiFlix Home" tab, after Show to: a two-way chooser
  // (Journey / Tier) and a searchable multi-select of whichever was picked.
  //
  // The two halves that are easy to get wrong, and are therefore what this case pins:
  //   · the dropdown shows `journey.journey` / `tier.tier` but must store the DOCUMENT ID. The
  //     seeded name and id differ visibly, so storing the label instead would fail here.
  //   · the two are exclusive. The case picks a journey, saves, then switches the SAME row to
  //     Tier and saves again — the journey array must come back empty, which a test that only
  //     ever set one of them could never detect.
  test('WS-40 an EiFlix Home row stores journey ids, then swaps to tier ids exclusively', async ({ page }) => {
    // [PRECONDITION] the seeded ids must actually exist. Without this, a constant
    // read from the wrong export object is `undefined`, and the assertions below
    // compare ['someid'] against [undefined] — a confusing one-element diff rather
    // than a clear failure (this is what run 99045513373 reported).
    expect(wsAddIds.JRN_AUD, 'WS-40: the seeded journey id must be defined').toBeTruthy();
    expect(wsAddIds.TIER_AUD, 'WS-40: the seeded tier id must be defined').toBeTruthy();

    // [PRECONDITION] start from an empty home config so the row under test is index 0.
    await resetEiflixHomeConfig();

    await loginAsWshopAdmin(page);
    await page.goto('/eiflixhomeconfig', { waitUntil: 'domcontentloaded' });
    await page.getByRole('tab', { name: 'Create / Assign EiFlix Home' }).click();

    // Add one static widget from the library — the tab refuses to save with no rows.
    const libItem = page.getByTestId('eif2-add-option-1').first();
    await expect(libItem, 'WS-40: the library must offer a widget').toBeVisible({ timeout: 30_000 });
    await libItem.click();

    // ── Journey ──
    await page.getByTestId('eif2-audience-journey').first().click();
    const journeySelect = page.getByTestId('eif2-journey-select').first();
    await expect(journeySelect, 'WS-40: choosing Journey reveals the journey picker').toBeVisible();
    await expect(page.getByTestId('eif2-tier-select'), 'WS-40: and not the tier picker').toHaveCount(0);

    await journeySelect.click();
    // The search box narrows the list — the feature asked for, and the fastest way to the option.
    // ngx-mat-select-search marks its host <mat-option> aria-disabled (so it can never be SELECTED)
    // while keeping it interactive, and renders a hidden helper <input> beside the visible one. A
    // plain `fill` therefore waits the full timeout on "element is not enabled" (this is what failed
    // run 99003855355, and the same trap cost WS-31 a run earlier). Address the visible input by its
    // placeholder, click with the actionability check bypassed, and type — which drives the
    // component's real keyup handler.
    const journeySearch = page.getByPlaceholder('Search journeys');
    // Wait for the panel's box first: a forced click on a box not yet laid out lands at the page's
    // top-left — the toolbar's menu button — and the navigation drawer's backdrop then blocks Save.
    await expect(journeySearch, 'WS-40: the journey search box is open').toBeVisible({ timeout: 15_000 });
    await journeySearch.click({ force: true });
    await page.keyboard.type(wsAudienceNames.journey);
    const journeyOption = page.getByRole('option', { name: wsAudienceNames.journey });
    await expect(journeyOption, 'WS-40: the seeded journey is offered by NAME').toBeVisible({ timeout: 15_000 });
    await journeyOption.click();
    await page.keyboard.press('Escape');

    await page.getByTestId('eif2-button-4').click();

    // [ASSERT] the app stored the journey's DOCUMENT ID, and left tier empty.
    const afterJourney: any = await pollUntil(
      async () => (await eiflixHomeConfig())[0] || null,
      (e: any) => e !== null && e.audiencetype === 'journey',
      { label: 'WS-40: the app saved a journey audience', timeoutMs: 30_000 },
    );
    expect(afterJourney.audiencetype, 'WS-40: the chosen kind is stored').toBe('journey');
    expect(afterJourney.journey, 'WS-40: the journey DOCUMENT ID is stored, not its name')
      .toEqual([wsAddIds.JRN_AUD]);
    expect(afterJourney.tier, 'WS-40: the other list is written empty, not left out').toEqual([]);

    // ── Tier, on the SAME row ──
    await page.getByTestId('eif2-audience-tier').first().click();
    const tierSelect = page.getByTestId('eif2-tier-select').first();
    await expect(tierSelect, 'WS-40: choosing Tier reveals the tier picker').toBeVisible();
    await expect(page.getByTestId('eif2-journey-select'), 'WS-40: and hides the journey picker').toHaveCount(0);

    await tierSelect.click();
    // Same ngx-mat-select-search handling as the journey picker above.
    const tierSearch = page.getByPlaceholder('Search tiers');
    // Wait for the panel's box first: a forced click on a box not yet laid out lands at the page's
    // top-left — the toolbar's menu button — and the navigation drawer's backdrop then blocks Save.
    await expect(tierSearch, 'WS-40: the tier search box is open').toBeVisible({ timeout: 15_000 });
    await tierSearch.click({ force: true });
    await page.keyboard.type(wsAudienceNames.tier);
    const tierOption = page.getByRole('option', { name: wsAudienceNames.tier });
    await expect(tierOption, 'WS-40: the seeded tier is offered by NAME').toBeVisible({ timeout: 15_000 });
    await tierOption.click();
    await page.keyboard.press('Escape');

    await page.getByTestId('eif2-button-4').click();

    // [ASSERT] the swap is real: tier now holds the id and the journey list was CLEARED.
    const afterTier: any = await pollUntil(
      async () => (await eiflixHomeConfig())[0] || null,
      (e: any) => e !== null && e.audiencetype === 'tier',
      { label: 'WS-40: the app saved a tier audience', timeoutMs: 30_000 },
    );
    expect(afterTier.audiencetype, 'WS-40: the chosen kind swapped').toBe('tier');
    expect(afterTier.tier, 'WS-40: the tier DOCUMENT ID is stored').toEqual([wsAddIds.TIER_AUD]);
    expect(afterTier.journey, 'WS-40: the previous journey selection was cleared — the two are exclusive')
      .toEqual([]);

    await resetEiflixHomeConfig();
  });
  // ===========================================================================================
  // WS-74 — Edit Home Series: each episode card copies its EiFlix player link
  // ===========================================================================================
  // Added 2026-11-04. Link = https://eiflix.com/eiflix/play/<eiflixhomeseries id>/<episode id>.
  //
  // Anti-circularity: the seed writes ids only — no link anywhere. The clipboard stub just records
  // what the app hands it, so the asserted URL can only come from the app joining the two ids.
  // Negative controls: a row with no episode gets no button, and the Add dialog (no series id yet)
  // shows none even with an episode picked.
  test('WS-74 Edit Home Series copies each episode\'s EiFlix play link', async ({ page }) => {
    await seedHomeSeriesLinkDoc();
    await page.addInitScript(() => {
      const copied: string[] = [];
      (window as any).__copied = copied;
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: (t: string) => { copied.push(t); return Promise.resolve(); } },
      });
    });

    await loginAsWshopAdmin(page);
    await page.goto('/eiflixhomeconfig', { waitUntil: 'domcontentloaded' });
    await page.getByRole('tab', { name: 'Home Series' }).click();

    // [NEGATIVE] Add mode: an episode picked, but the series has no id yet → no link to copy.
    await page.getByTestId('upc-open-home-series-dialog-8').click();
    const addDialog = page.getByRole('dialog');
    await expect(addDialog, 'WS-74: the Add Home Series dialog must open').toBeVisible({ timeout: 30_000 });
    await addDialog.locator('mat-select[formcontrolname="selectedEpisodes"]').click();
    await page.getByRole('option', { name: wsHomeSeriesEpisodeTitle }).click();
    await page.keyboard.press('Escape');
    await expect(addDialog.locator('.episode-card'), 'WS-74: the picked episode shows as a card').toHaveCount(1);
    await expect(addDialog.getByTestId('hom-copy-link'), 'WS-74: an unsaved series offers no link')
      .toHaveCount(0);
    await addDialog.getByTestId('hom-cancel-4').click();
    await expect(addDialog, 'WS-74: the Add dialog closes').toBeHidden({ timeout: 30_000 });

    // Edit the seeded series.
    const row = page.locator('tr.mat-mdc-row, tr[mat-row]').filter({ hasText: wsHomeSeriesLink.title });
    await expect(row, 'WS-74: the seeded series is listed').toHaveCount(1, { timeout: 30_000 });
    await row.getByTestId('upc-open-home-series-dialog-9').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Edit Home Series' })).toBeVisible({ timeout: 30_000 });

    // [NEGATIVE] two cards, but only the one with an episode gets a link.
    await expect(dialog.locator('.episode-card'), 'WS-74: both stored rows render').toHaveCount(2);
    const copy = dialog.getByTestId('hom-copy-link');
    await expect(copy, 'WS-74: only the row with an episode can be copied').toHaveCount(1);
    await expect(dialog.locator('.episode-card').first().getByTestId('hom-copy-link'),
      'WS-74: the copy button sits on the episode row').toBeVisible();

    await copy.click();
    await expect(page.getByText('Link copied.'), 'WS-74: the app confirms the copy').toBeVisible();

    // [ASSERT] exactly the agreed URL: series doc id, then the episode doc id.
    await expect.poll(() => page.evaluate(() => (window as any).__copied as string[]),
      { message: 'WS-74: the clipboard got the EiFlix play link' })
      .toEqual([`https://eiflix.com/eiflix/play/${wsHomeSeriesLink.id}/${wsAddIds.EP_HS}`]);

    await cleanHomeSeriesLinkDoc();
  });

  // ===========================================================================================
  // WS-78 / WS-79 — the "Daily Question" widget on Create / Assign EiFlix Home (2026-12-08)
  // ===========================================================================================
  // The EiFlix web shows the daily question beside the pick card when its row comes right after the Pick of
  // the Week row, so position matters as much as the entry: WS-78 pins both, and the reload proves the editor
  // reads back what it wrote. WS-79 is the survival side: a stored (customised) Daily Question, and the
  // DocumentReference fields of its neighbours, must come through an unrelated save untouched.
  test.describe('Daily Question', () => {
    test.afterEach(async () => {
      await cleanDqWorld();
    });

    test('WS-78 Daily Question is offered, appends last, drags to sit after the Pick of the Week row, and saves exactly', async ({ page }) => {
      const seeded = await seedDqWorld(false);
      // [PRECONDITION] nothing stored is a Daily Question — whatever lands there below, the app wrote.
      const before = await dqHomeconfigNow();
      expect(before.some((e: any) => e?.type === 'dailyquestion' || e?.value === 'dailyquestion'),
        'WS-78 precondition: no Daily Question is stored yet').toBe(false);
      expect(before, 'WS-78 precondition: the seeded layout is in place').toEqual(seeded);

      await loginAsWshopAdmin(page);
      await page.goto('/eiflixhomeconfig', { waitUntil: 'domcontentloaded' });
      await openHomeLayout(page, 4);
      await expect.poll(() => homeRowNames(page), { message: 'WS-78: the stored layout hydrates in order' })
        .toEqual([DQ_POTW.title, 'Coming Soon', 'Masterclass', 'Ad row']);

      // [REAL-UI] the library: Daily Question is the third widget, with its own icon chip.
      await expect(page.getByTestId('eif2-add-option-1').locator('.lib-label'),
        'WS-78: the Widgets section offers Coming Soon, Masterclass and Daily Question')
        .toHaveText(['Coming Soon', 'Masterclass', 'Daily Question']);
      const dqLib = page.getByTestId('eif2-add-option-1').filter({ hasText: 'Daily Question' });
      await expect(dqLib.locator('.type-ico'), 'WS-78: the library item carries the daily-question chip')
        .toHaveClass(/(^|\s)type-dailyquestion(\s|$)/);
      await expect(dqLib.locator('.type-ico mat-icon'), 'WS-78: with the fire icon').toHaveText('local_fire_department');
      await expect(dqLib, 'WS-78: not on the home yet, so it can be added').toBeEnabled();
      // [NEGATIVE] the pair: a widget the home already has is checked off and cannot be added again.
      await expect(page.getByTestId('eif2-add-option-1').filter({ hasText: 'Coming Soon' }),
        'WS-78: [NEGATIVE CONTROL] Coming Soon is already on the home, so it is disabled').toBeDisabled();

      // ── Add: the row is appended at the END ──
      await dqLib.click();
      await expect(page.getByTestId('eif2-toggle-group-5'), 'WS-78: one row was added').toHaveCount(5);
      await expect.poll(() => homeRowNames(page), { message: 'WS-78: Daily Question is appended as the last row' })
        .toEqual([DQ_POTW.title, 'Coming Soon', 'Masterclass', 'Ad row', 'Daily Question']);
      const dqHead = page.getByTestId('eif2-toggle-group-5').filter({ hasText: 'Daily Question' });
      await expect(dqHead.locator('.row-index'), 'WS-78: numbered 5 of 5').toHaveText('5');
      await expect(dqHead.locator('.row-sub'), 'WS-78: its kind reads "Widget"').toHaveText('Widget');
      await expect(dqHead.locator('.type-ico mat-icon'), 'WS-78: the row shows the fire icon').toHaveText('local_fire_department');
      await expect(dqLib, 'WS-78: once on the home, the library item is checked off').toBeDisabled();
      await expect(dqLib.locator('.lib-add'), 'WS-78: with a check mark').toHaveText('check');
      // addOption opens the new row's editor with the label as its title (ts:330,338).
      await expect(dqHead.getByTestId('eif2-event-8'), 'WS-78: the new row opens for editing')
        .toHaveAttribute('aria-expanded', 'true');
      await expect(page.locator('.row-body input[formcontrolname="title"]'), 'WS-78: titled "Daily Question"')
        .toHaveValue('Daily Question');

      // Collapse it so every row is one header high for the drag.
      await dqHead.getByTestId('eif2-event-8').click();
      await expect(dqHead.getByTestId('eif2-event-8'), 'WS-78: the row collapses').toHaveAttribute('aria-expanded', 'false');
      await expect(page.locator('.row-body'), 'WS-78: no editor is open').toHaveCount(0);

      // ── Drag it to position 2, right after the Pick of the Week row ──
      await dragByHandle(
        page,
        dqHead.getByTestId('eif2-event-6'),
        page.getByTestId('eif2-toggle-group-5').filter({ hasText: 'Coming Soon' }),
        'WS-78',
      );
      await expect.poll(() => homeRowNames(page), { message: 'WS-78: the drag put Daily Question right after the Pick of the Week row' })
        .toEqual([DQ_POTW.title, 'Daily Question', 'Coming Soon', 'Masterclass', 'Ad row']);
      await expect(dqHead.locator('.row-index'), 'WS-78: now numbered 2').toHaveText('2');

      await page.getByTestId('eif2-button-4').click();
      await expect(page.getByText('Home configuration saved.'), 'WS-78: the app confirms the save')
        .toBeVisible({ timeout: 30_000 });

      // [ASSERT] what the APP wrote, read back with the admin SDK.
      const saved = await pollUntil(
        dqHomeconfigNow,
        (h: any[]) => h.length === 5 && h[1]?.type === 'dailyquestion',
        { label: 'WS-78: the app saved the Daily Question at index 1', timeoutMs: 30_000 },
      );
      expect(saved[1], 'WS-78: the unedited Daily Question is saved exactly').toEqual(DQ_SAVED_UNEDITED);
      expect(Object.keys(saved[1]).sort(), 'WS-78: and carries no other field')
        .toEqual(Object.keys(DQ_SAVED_UNEDITED).sort());
      expect(saved.filter((e: any) => e?.type === 'dailyquestion'), 'WS-78: exactly one Daily Question').toHaveLength(1);
      // It sits right after the Pick of the Week row: index 0 is the series the seed flagged pickoftheweek.
      expect(saved[0].type, 'WS-78: index 0 is a home series row').toBe('homeseries');
      expect(saved[0].seriesref, 'WS-78: …referencing the Pick of the Week series (a reference, by path)')
        .toEqual({ ref: `eiflixhomeseries/${DQ_POTW.id}` });
      const potw: any = await getDoc('eiflixhomeseries', DQ_POTW.id);
      expect(potw?.pickoftheweek, 'WS-78: that series is the Pick of the Week').toBe(true);
      // Every other entry survives the reorder unchanged and in order (refs compared by path).
      expect([saved[0], saved[2], saved[3], saved[4]], 'WS-78: the other rows are unchanged and in order')
        .toEqual(seeded);
      expect(saved[4].ads[0].adref, 'WS-78: the ad keeps its reference').toEqual({ ref: `eiflixhomewidgets/${wsAddIds.HW_ADS}` });

      // ── Reload: the editor reads it back in the same place ──
      await page.reload({ waitUntil: 'domcontentloaded' });
      await openHomeLayout(page, 5);
      await expect.poll(() => homeRowNames(page), { message: 'WS-78: after a reload, Daily Question is still row 2' })
        .toEqual([DQ_POTW.title, 'Daily Question', 'Coming Soon', 'Masterclass', 'Ad row']);
      await expect(page.getByTestId('eif2-toggle-group-5').filter({ hasText: 'Daily Question' }).locator('.row-index'),
        'WS-78: numbered 2 after the reload').toHaveText('2');
      await expect(page.getByTestId('eif2-add-option-1').filter({ hasText: 'Daily Question' }),
        'WS-78: and the library still knows it is on the home').toBeDisabled();
    });

    test('WS-79 a stored Daily Question survives an unrelated edit and save, and nothing else changes', async ({ page }) => {
      const seeded = await seedDqWorld(true);
      expect(seeded[1].type, 'WS-79 precondition: index 1 is the stored Daily Question').toBe('dailyquestion');

      await loginAsWshopAdmin(page);
      await page.goto('/eiflixhomeconfig', { waitUntil: 'domcontentloaded' });
      await openHomeLayout(page, 5);
      await expect.poll(() => homeRowNames(page), { message: 'WS-79: the stored Daily Question hydrates at row 2' })
        .toEqual([DQ_POTW.title, 'Daily Question', 'Coming Soon', 'Masterclass', 'Ad row']);
      const dqHead = page.getByTestId('eif2-toggle-group-5').filter({ hasText: 'Daily Question' });
      await expect(dqHead.locator('.row-sub'), 'WS-79: as a Widget with its stored title')
        .toHaveText(/Widget[\s\S]*Question of the day/);
      await expect(dqHead.locator('.chip-soft'), 'WS-79: and its stored show-to').toHaveText('Exist');
      // [NEGATIVE] it is already on the home, so the library will not add a second one.
      await expect(page.getByTestId('eif2-add-option-1').filter({ hasText: 'Daily Question' }),
        'WS-79: [NEGATIVE CONTROL] a stored Daily Question cannot be added again').toBeDisabled();

      // ── The unrelated edit: Coming Soon's subtitle and show-to ──
      const csHead = page.getByTestId('eif2-toggle-group-5').filter({ hasText: 'Coming Soon' });
      await csHead.getByTestId('eif2-event-8').click();
      await expect(csHead.getByTestId('eif2-event-8'), 'WS-79: Coming Soon opens for editing')
        .toHaveAttribute('aria-expanded', 'true');
      const editor = page.locator('.row-body');
      await expect(editor, 'WS-79: one editor is open').toHaveCount(1);
      await editor.locator('input[formcontrolname="subtitle"]').fill(DQ_UNRELATED_SUBTITLE);
      const both = editor.getByTestId('eif2-set-show-to-10').filter({ hasText: 'Both' });
      await both.click();
      await expect(both, 'WS-79: show-to switched to Both').toHaveAttribute('aria-pressed', 'true');

      await page.getByTestId('eif2-button-4').click();
      await expect(page.getByText('Home configuration saved.'), 'WS-79: the app confirms the save')
        .toBeVisible({ timeout: 30_000 });

      // [ASSERT] the POSITIVE half: the edit is what the app wrote (the seed stored '' and 'new').
      const saved = await pollUntil(
        dqHomeconfigNow,
        (h: any[]) => h[2]?.subtitle === DQ_UNRELATED_SUBTITLE,
        { label: 'WS-79: the app saved the Coming Soon edit', timeoutMs: 30_000 },
      );
      expect(saved[2], 'WS-79: Coming Soon carries the edit and nothing else changed in it')
        .toEqual({ ...seeded[2], subtitle: DQ_UNRELATED_SUBTITLE, showto: 'both' });

      // [ASSERT] the survival half: the Daily Question comes back exactly as stored, in the same place, once.
      expect(saved, 'WS-79: still five rows').toHaveLength(5);
      expect(saved[1], 'WS-79: the stored Daily Question survives exactly').toEqual(seeded[1]);
      expect(saved.filter((e: any) => e?.type === 'dailyquestion'), 'WS-79: still exactly one Daily Question')
        .toHaveLength(1);
      // …and so does every other entry, references included (compared by path).
      expect([saved[0], saved[3], saved[4]], 'WS-79: the other rows are unchanged')
        .toEqual([seeded[0], seeded[3], seeded[4]]);
      expect(saved[0].seriesref, 'WS-79: the Pick of the Week row keeps its series reference')
        .toEqual({ ref: `eiflixhomeseries/${DQ_POTW.id}` });
      expect(saved[4].ads[0].adref, 'WS-79: the ad keeps its reference')
        .toEqual({ ref: `eiflixhomewidgets/${wsAddIds.HW_ADS}` });
    });
  });
});
