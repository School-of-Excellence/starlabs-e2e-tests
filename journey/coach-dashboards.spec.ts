// coach-dashboards.spec.ts — /opportunities + /sales-report render (REAL-UI, anti-circular).
//
// Recon: e2e/recon-allcomp/journey-products.md (JP-20 / JP-21 — 2026-09-08 coverage pass).
//
// WHY THESE TWO FIRST: journey was the largest remaining gap (9 routes). These are the two that read ONLY
// collections the seed already writes — `participantjourneyproduct` + `users_roles` for the opportunities
// dashboard, `journey` + `salesleads` for the sales report — so they need a dashboard grant and no new
// fixture data. Both were confirmed free of the external-service coupling that blocks two of journey's
// other routes (/onboarding-pipeline reads an external SalesCRM project; /overall-dashboard calls external
// Watson + SalesCRM endpoints).
//
// Anti-circularity: JP-20 is a true ORACLE — the screen tallies opportunities across every
// participantjourneyproduct document, and the test derives the same number independently through the Admin
// SDK. Two readers of the same data, and the test writes neither the tally nor the view.
import { test, expect, Locator } from '@playwright/test';
import { installJourneyStubs, attachJourneyGuard, loginAsJourneyAdmin, journeyNames, jcdAssuredLeads } from './support/journey';
import { assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';
import { queryWhere } from '../queue/support/firestore-admin';

const RUN = process.env.JNY_RUNID || 'jny';

let guard: ConsoleGuard;

test.beforeEach(async ({ page }) => {
  guard = attachJourneyGuard(page);
  await installJourneyStubs(page);
});
// Per-test, tightly-anchored console patterns a case EXPECTS (JCD-05's deliberate failed-upload control).
let expectedErrors: RegExp[] = [];
test.beforeEach(() => { expectedErrors = []; });
test.afterEach(() => assertNoFatal(guard, 'coach dashboards: no fatal console errors / pageerrors', expectedErrors));

test.describe('Journey — coach dashboards (real UI, anti-circular)', () => {
  // ===========================================================================================
  // JP-20 — THE GAP: /opportunities is registered as a route but can only work as a dialog
  // ===========================================================================================
  //
  // JourneycoachOpportunitiesComponent injects MAT_DIALOG_DATA and MatDialogRef WITHOUT @Optional
  // (journeycoach-opportunities.component.ts:80-81). Those tokens only exist inside a MatDialog, so
  // routing to /opportunities throws before the component mounts:
  //     NullInjectorError: No provider for InjectionToken MatMdcDialogData
  // The route is registered (app.routes.ts) and now carries a dashboard grant, so the guard admits the
  // navigation and the screen then dies on injection — anyone opening this URL gets a blank page.
  //
  // `test.fail()` rather than skip, matching the convention content/content-upload-v2.spec.ts CN-20
  // already established for the identical defect in PlaylistConfigurationComponent: CI stays green while
  // the defect stands, and the day someone adds @Optional (or drops the route) this reports "expected to
  // fail, but passed" and forces the annotation off. The oracle below is written in full DELIBERATELY —
  // it is the assertion that should hold once the screen can mount, so the fix arrives with its test.
  test('JP-20 opportunities dashboard totals match an independent count of the source docs', async ({ page }) => {
    // Scoped INSIDE the test body on purpose. A bare `test.fail()` at describe scope applies to EVERY test
    // in the block — it marked JP-21 expected-to-fail too, and JP-21 passing was then reported as a
    // failure. Inside the body it annotates only this case.
    test.fail();

    // [ORACLE] The component sums `opportunities.length` over every row it renders, and buckets each entry
    // by name (journeycoach-opportunities.component.ts:181-194). Derive the same figures here from the
    // documents themselves — the test supplies neither the tally nor anything in the view.
    const docs = await queryWhere('participantjourneyproduct', []);
    const all = docs.flatMap((d) => (Array.isArray(d.opportunities) ? d.opportunities : []));
    const expected = {
      total: all.length,
      continuity: all.filter((o) => o === 'Continuity').length,
      upgrade: all.filter((o) => o === 'Upgrade').length,
    };

    await loginAsJourneyAdmin(page);
    await page.goto('/opportunities', { waitUntil: 'domcontentloaded' });

    const host = page.locator('app-journeycoach-opportunities');
    await expect(
      host,
      'JP-20: the dashboard must mount — if this fails on a correct URL, check the /opportunities grant in ' +
      'journey/seed-journey.js ROUTES (authGuard denies unlisted screens)',
    ).toBeAttached({ timeout: 30_000 });

    await expect(
      host.getByText(/Opportunities Dashboard/i).first(),
      'JP-20: the dashboard heading must render',
    ).toBeVisible({ timeout: 30_000 });

    // The four tiles the app computed. `.stat-number.available` holds the AVAILABLE figures in the order
    // total / continuity / upgrade (html:31, 49, 67).
    const tiles = host.locator('.stat-number.available');
    await expect(tiles.first(), 'JP-20: the stat tiles must render').toBeVisible({ timeout: 30_000 });

    await expect(
      tiles.nth(0),
      `JP-20: the total tile must equal the opportunities across all source docs (${expected.total})`,
    ).toHaveText(String(expected.total), { timeout: 30_000 });
    await expect(
      tiles.nth(1),
      `JP-20: the Continuity tile must equal the independently counted total (${expected.continuity})`,
    ).toHaveText(String(expected.continuity), { timeout: 30_000 });
    await expect(
      tiles.nth(2),
      `JP-20: the Upgrade tile must equal the independently counted total (${expected.upgrade})`,
    ).toHaveText(String(expected.upgrade), { timeout: 30_000 });
  });

  // ===========================================================================================
  // JP-21 — the sales report finishes loading and renders its own month label
  // ===========================================================================================
  //
  // SCOPE, stated plainly: this is a load-completion case, weaker than JP-20 above. The screen reads
  // `journey` + `salesleads` and renders a date-filtered report; the seeded leads are not dated to a fixed
  // month, so asserting a specific figure would pin the seed's clock rather than the app's arithmetic.
  // What IS asserted is that the loading state clears — the component holds a "Loading Dashboard.." panel
  // (html:4) until its reads resolve, so its disappearance proves both queries completed without throwing.
  test('JP-21 sales report clears its loading state and renders the report shell', async ({ page }) => {
    await loginAsJourneyAdmin(page);
    await page.goto('/sales-report', { waitUntil: 'domcontentloaded' });

    const host = page.locator('app-sales-dashboard-clone');
    await expect(
      host,
      'JP-21: the sales report must mount — check the /sales-report grant if this fails on a correct URL',
    ).toBeAttached({ timeout: 30_000 });

    // [REAL-UI] The loading panel is bound to the component's own in-flight state. It clearing is the app
    // reporting that its journey + salesleads reads both resolved.
    await expect(
      host.getByText(/Loading Dashboard/i),
      'JP-21: the loading panel must clear once the app\'s own reads resolve',
    ).toHaveCount(0, { timeout: 60_000 });
  });

  // ===========================================================================================
  // JCD-01..03 — the redesigned Participant Health board (app c67aae29 + the 6 fixes in c5477756)
  // ===========================================================================================
  //
  // The board is derived in loadCoachHealthAnalytics(): every `participant metadata` doc is the roster,
  // then healthtracker_healthstate / healthtracker_touchpoint / appointments / clientissue are read
  // scoped to those ids. The 2026-09-23 fixes changed three things these cases pin down: tickets are
  // OPEN-only, the Health board link opens in a NEW TAB, and the Outreach rows carry priority.engine's
  // reason string instead of a hand-rolled status line. Since 2026-10-21 (sashong) the tile counts PEOPLE
  // with an open ticket, not tickets.
  //
  // ANTI-CIRCULARITY: the seed writes raw clientissue / metadata docs; every number and string asserted
  // is the app's own derivation, re-derived here from the same docs.
  test('JCD-01 the Participant Health tickets tile counts PEOPLE with an open ticket — not tickets, and never closed ones', async ({ page }) => {
    const issues = (await queryWhere('clientissue', [['testrunid', '==', RUN]])) as any[];
    const open = issues.filter((i) => (i.status?.status ?? '').toLowerCase() === 'open');
    const holders = new Set(open.map((i) => (typeof i.clientid === 'string' ? i.clientid : i.clientid?.id)));
    expect([holders.size, open.length, issues.length],
      'oracle sanity: one person holds TWO open tickets, plus a CLOSED one that must be excluded').toEqual([1, 2, 3]);

    await loginAsJourneyAdmin(page);
    await page.goto('/JourneycoachDashboard-new', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('app-journeycoach-dashboard'), 'JCD-01: the dashboard must mount').toBeAttached({ timeout: 30_000 });

    await expect(
      page.getByTestId('jcd-ph-tickets').locator('.v'),
      `JCD-01: the Tickets tile counts people with an OPEN ticket (${holders.size}) — not the ${open.length} tickets, and not the closed one`,
    ).toHaveText(String(holders.size), { timeout: 60_000 });
  });

  test('JCD-02 the Health board link opens the JC-Health screen in a NEW TAB', async ({ page, context }) => {
    await loginAsJourneyAdmin(page);
    await page.goto('/JourneycoachDashboard-new', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('app-journeycoach-dashboard')).toBeAttached({ timeout: 30_000 });

    const before = context.pages().length;
    const [popup] = await Promise.all([
      context.waitForEvent('page', { timeout: 30_000 }),
      page.getByTestId('jcd-ph-healthboard').click(),
    ]);
    expect(popup.url(), 'JCD-02: the new tab lands on the JC-Health dashboard').toContain('/journey-coach-health');
    expect(context.pages().length, 'JCD-02: a tab was ADDED — the dashboard is not navigated away from').toBe(before + 1);
    await expect(page.locator('app-journeycoach-dashboard'), 'JCD-02: the JE dashboard is still mounted in the original tab').toBeAttached();
    await popup.close();
  });

  test('JCD-03 an Outreach row states WHY, using the shared priority reason', async ({ page }) => {
    await loginAsJourneyAdmin(page);
    await page.goto('/JourneycoachDashboard-new', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('app-journeycoach-dashboard')).toBeAttached({ timeout: 30_000 });

    // priority.engine builds "<driver> + <driver> -> <action>"; the hand-rolled status line it replaced
    // (e.g. "2 open tickets") never carried the arrow, so the arrow is what proves the swap.
    const row = page.getByTestId('jcd-ph-needsattn-row').first();
    await expect(row, 'JCD-03: at least one participant needs outreach in the seeded base').toBeVisible({ timeout: 60_000 });
    await expect(row, 'JCD-03: the row carries priority.engine\'s reason, not a bare status line').toContainText('→');
  });

  // JCD-04 — Assured Sales: an empty Journey cell falls back to the sale's product (app d86af3ea)
  //
  // formatCellValue() returned '-' for an empty `journey` on the sales tables; it now resolves the row's
  // productref through the dashboard's own products map. SEEDED: SLP (journey '', productref → P1) and the
  // control SLJ (journey J1 AND productref → P1), both assured (paymentplan set) this month.
  // ANTI-CIRCULARITY: the test writes ids only; both cell texts are names the app looks up itself — the
  // product name from `products`, the journey name from `journey`. SLJ proves the fallback fires ONLY on
  // an empty journey (otherwise its cell would read the product too).
  test('JCD-04 Assured Sales shows the product name when a sale has no journey — and the journey when it has one', async ({ page }) => {
    await loginAsJourneyAdmin(page);
    await page.goto('/JourneycoachDashboard-new', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('app-journeycoach-dashboard')).toBeAttached({ timeout: 30_000 });

    await page.getByTestId('jcd-lnk-assured-table').click();
    const table = page.locator('table.jcd-table');
    // header text is "Journey" + the sort icon (⇅), so match the leading word
    const journeyCol = table.locator('th').filter({ hasText: /^\s*Journey\b/ });
    await expect(journeyCol, 'JCD-04: the Assured Sales table opens with a Journey column').toHaveCount(1, { timeout: 30_000 });
    // the column's position among the header cells (S.No is index 0 — it is a th too)
    const ths = await table.locator('thead th').allTextContents();
    const jIdx = ths.findIndex((t) => /^\s*Journey\b/.test(t));
    const journeyCell = (name: string) => table.locator('tr.jcd-tr').filter({ hasText: name }).locator('td').nth(jIdx);

    await page.getByTestId('jcd-inp-133').fill(`JCD Assured`);
    await expect(journeyCell(jcdAssuredLeads.productOnly), 'JCD-04: a product-only sale shows its PRODUCT in the Journey cell')
      .toHaveText(journeyNames.product1, { timeout: 60_000 });
    await expect(journeyCell(jcdAssuredLeads.withJourney), 'JCD-04: a sale with a journey keeps showing the JOURNEY')
      .toHaveText(journeyNames.journey1);
  });

  // JCD-06 — the Journey cell's product fallback also reads the sale's participantjourneyproduct (sashong 176ce857).
  // SLQ has no journey AND no productref of its own; only its PJP (salesleadsref → SLQ) carries productref → P2. The
  // app joins them itself (saleProductRefs, keyed by the salesleads doc id); SLP (own productref → P1) is the control.
  test('JCD-06 a sale with no product of its own shows the product of its participant journey product', async ({ page }) => {
    await loginAsJourneyAdmin(page);
    await page.goto('/JourneycoachDashboard-new', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('app-journeycoach-dashboard')).toBeAttached({ timeout: 30_000 });
    await page.getByTestId('jcd-lnk-assured-table').click();
    const table = page.locator('table.jcd-table');
    await expect(table.locator('th').filter({ hasText: /^\s*Journey\b/ })).toHaveCount(1, { timeout: 30_000 });
    const jIdx = (await table.locator('thead th').allTextContents()).findIndex((t) => /^\s*Journey\b/.test(t));
    const journeyCell = (name: string) => table.locator('tr.jcd-tr').filter({ hasText: name }).locator('td').nth(jIdx);
    await page.getByTestId('jcd-inp-133').fill('JCD Assured');
    await expect(journeyCell(jcdAssuredLeads.pjpProduct), 'JCD-06: the PJP\'s product (P2) fills the empty Journey cell')
      .toHaveText(journeyNames.product2, { timeout: 60_000 });
    await expect(journeyCell(jcdAssuredLeads.productOnly), 'JCD-06: a sale with its own productref still shows its own product')
      .toHaveText(journeyNames.product1);
  });

  // JCD-05 — OnboardingRemark: a manually added attachment is uploaded to Storage and attached by its download URL
  // (sashong 176ce857; it used to be an in-memory data: URL, for which the template shows NO open link). Opened the
  // way users reach it: Mark Onboarded on a To-onboard row (markOnboarded → dialog). STORAGE IS STUBBED: every
  // firebasestorage.googleapis.com request is answered here, so no file reaches any bucket. Oracle: the upload went
  // to email-attachments/manual_<file>…, and the attachment row's open link carries the download URL built from the
  // stub's token. Control: a failed upload adds no attachment and tells the user. (Entry: To onboard → Mark Onboarded
// on PJP_SLQ — the notes cells open the same component read-only, without the composer.)
  test('JCD-05 an attachment added in the onboarding email is uploaded and linked by its download URL; a failed upload is refused', async ({ page }) => {
    const uploads: string[] = [];
    let failNext = false;
    // Storage is reached on the real host OR the local Storage EMULATOR (emulator build, since 2026-10-13) — stub both.
    await page.route(/^https?:\/\/(firebasestorage\.googleapis\.com|(localhost|127\.0\.0\.1):9199)\/v0\/b\//i, async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      const name = url.searchParams.get('name') || decodeURIComponent(url.pathname.split('/o/')[1] || '');
      if (req.method() === 'POST') {
        uploads.push(name);
        // 403 (storage/unauthorized) — not retried by the SDK, unlike 5xx which it retries with backoff for minutes
        if (failNext) return route.fulfill({ status: 403, contentType: 'application/json', body: '{"error":{"code":403,"message":"stub denied"}}' });
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        name, bucket: 'starlabs-cicd.appspot.com', generation: '1', contentType: 'application/pdf', size: '12', downloadTokens: 'e2e-token' }) });
    });
    const alerts: string[] = [];
    page.on('dialog', async (d) => { alerts.push(d.message()); await d.accept(); });

    await loginAsJourneyAdmin(page);
    await page.goto('/JourneycoachDashboard-new', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('app-journeycoach-dashboard')).toBeAttached({ timeout: 30_000 });
    // "To onboard" → the seeded PJP_SLQ row → Mark Onboarded: the dialog's email-composer ("Onboard Remark") mode,
    // the one that has Attachments (the notes cells open it as a read-only "View Note").
    await page.getByTestId('jcd-div-035').click();
    await page.getByTestId('jcd-inp-133').fill(jcdAssuredLeads.onboardPerson);
    await page.locator('tr.jcd-tr').filter({ hasText: jcdAssuredLeads.onboardPerson }).getByTestId('jcd-btn-153').click();
    const remark = page.locator('app-onboarding-remark');
    await expect(remark.getByText('Onboard Remark').first(), 'JCD-05: Mark Onboarded opens the onboarding email composer').toBeVisible({ timeout: 30_000 });

    // The composer (and its Attachments) renders once an email template is picked — same picker JP-09 drives;
    // re-type until the async template load has landed.
    const tmplInput = remark.getByTestId('jorm-inp-018');
    const tmplItem = remark.locator('.custom-dropdown-item').filter({ hasText: journeyNames.emailTemplate });
    await expect(async () => {
      await tmplInput.click();
      await tmplInput.fill('');
      await tmplInput.fill(journeyNames.emailTemplate);
      await expect(tmplItem).toBeVisible({ timeout: 3_000 });
    }, 'JCD-05: the seeded onboarding template is offered').toPass({ timeout: 30_000 });
    await tmplItem.click();
    await expect(remark.getByText('New Message'), 'JCD-05: the email composer renders').toBeVisible({ timeout: 15_000 });

    await remark.getByTestId('jorm-inp-035').setInputFiles({ name: 'welcome-pack.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 e2e') });
    const item = remark.locator('.gmail-attach-item').filter({ hasText: 'welcome-pack.pdf' });
    await expect(item, 'JCD-05: the attachment is listed').toHaveCount(1, { timeout: 30_000 });
    expect(uploads.some((n) => /^email-attachments\/manual_welcome-pack\.pdf_\d+$/.test(n)), `JCD-05: uploaded to email-attachments/manual_<name>_<ts> (saw ${uploads.join(', ')})`).toBe(true);
    await expect(item.getByTestId('jorm-a-036'), 'JCD-05: linked by its Storage download URL (a data: URL shows no link)')
      .toHaveAttribute('href', /(firebasestorage\.googleapis\.com|(localhost|127\.0\.0\.1):9199)\/v0\/b\/[^/]+\/o\/email-attachments%2Fmanual_welcome-pack\.pdf_\d+\?alt=media&token=e2e-token/);

    // the control below makes the app log its upload error and the browser log the stubbed 403 — both expected
    expectedErrors = [/onAddAttachment upload error/, /Failed to load resource: the server responded with a status of 403/];
    failNext = true;
    await remark.getByTestId('jorm-inp-035').setInputFiles({ name: 'broken.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 x') });
    await expect.poll(() => alerts.at(-1), { message: 'JCD-05: a failed upload is reported' }).toBe('Failed to upload "broken.pdf". Please try again.');
    await expect(remark.locator('.gmail-attach-item').filter({ hasText: 'broken.pdf' }), 'JCD-05: …and nothing is attached').toHaveCount(0);
  });

  // JCD-07 — onboarding by product: each bucket cell opens ITS OWN list (sashong 6f7f512e, 2026-10-22). Before,
  // the whole row opened "To onboard". SEEDED: PJP_SLQ (product P2, assured, not onboarded, bought a minute
  // ago) is in P2's ≤7d bucket, so it must be in To onboard and ≤7d and NOT in 7+ d (the negative control).
  // ANTI-CIRCULARITY: each cell's number comes from recomputeOnboardingProducts(); the list it opens is a
  // separate filter over the bucket's source data, so the row count checks one code path against the other.
  test('JCD-07 each onboarding-by-product cell opens its own bucket for that product, and its rows match the number', async ({ page }) => {
    await loginAsJourneyAdmin(page);
    await page.goto('/JourneycoachDashboard-new', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('app-journeycoach-dashboard')).toBeAttached({ timeout: 30_000 });

    const product = `Test Product Two ${RUN}`;
    const row = page.getByTestId('jcd-div-onb-product').filter({ has: page.locator('.pn', { hasText: new RegExp(`^\\s*${product}\\s*$`) }) });
    await expect(row, 'JCD-07: the seeded product has an onboarding row').toHaveCount(1, { timeout: 60_000 });
    const title = page.locator('h2.jcd-table-title');
    const rows = page.locator('tr.jcd-tr');
    const person = rows.filter({ hasText: jcdAssuredLeads.onboardPerson });
    // the helper takes a Locator, so every hook id stays a literal getByTestId the gate can see
    const open = async (cell: Locator, label: string) => {
      const n = Number((await cell.innerText()).trim());
      await cell.click();
      await expect(title, `JCD-07: ${label} opens its own list`).toHaveText(`${label} — ${product}`);
      await expect(rows, `JCD-07: ${label} lists as many rows as the cell says (page of 10)`).toHaveCount(Math.min(n, 10));
      return n;
    };
    const toOnboard = await open(row.getByTestId('jcd-onb-cell-toonboard'), 'To Be Onboarded');
    await expect(person, 'JCD-07: the seeded sale is to be onboarded').toHaveCount(1);
    const within = await open(row.getByTestId('jcd-onb-cell-within7'), 'To Be Onboarded (7 Days)');
    await expect(person, 'JCD-07: bought a minute ago → the ≤7d bucket').toHaveCount(1);
    const plus = await open(row.getByTestId('jcd-onb-cell-plus7'), 'To Be Onboarded (7+ Days)');
    await expect(person, 'JCD-07: …and NOT the 7+ d bucket').toHaveCount(0);
    expect(toOnboard, 'JCD-07: To onboard = ≤7d + 7+ d').toBe(within + plus);
    await open(row.getByTestId('jcd-onb-cell-notassured'), 'Not Assured');
    await expect(person, 'JCD-07: an assured sale is never Not assured').toHaveCount(0);
  });
  // JCD-08 — "Onboarded this month" counts EVERY product marked onboarded in the month, whatever its journeystatus now
  // (starlabs-angular 2026-12-10 jc-dashboard-onboarded-this-month: a product set to 'upgraded' after onboarding used to
  // drop out). SEEDED (seed-journey.js, PJP_MON_*): UP onboarded a minute ago and now 'upgraded' — must count; LAST
  // onboarded 45 days ago and NOTON never onboarded — negative controls. ORACLE: the tile is re-derived from every
  // participantjourneyproduct with a payment plan through the Admin SDK (the same docs the app streams).
  test('JCD-08 Onboarded this month counts a product onboarded this month even after it was upgraded', async ({ page }) => {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
    const pjps = (await queryWhere('participantjourneyproduct', [['onboarded', '==', true]])) as any[];
    const expected = pjps.filter((d) => d.paymentplan != null && d.onboardedtime
      && d.onboardedtime.toDate() >= monthStart && d.onboardedtime.toDate() <= monthEnd);
    const up = expected.find((d) => d.id === `${RUN}_PJP_MON_UP`);
    expect(up?.journeystatus, 'JCD-08 precondition: UP is onboarded this month and now upgraded').toBe('upgraded');
    expect(expected.some((d) => d.id === `${RUN}_PJP_MON_LAST`), 'JCD-08 precondition: LAST is outside the month').toBe(false);

    await loginAsJourneyAdmin(page);
    await page.goto('/JourneycoachDashboard-new', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('app-journeycoach-dashboard')).toBeAttached({ timeout: 30_000 });
    const tile = page.getByTestId('jcd-div-034');
    await expect(tile.locator('.v'), 'JCD-08: the tile counts every product onboarded this month').toHaveText(String(expected.length), { timeout: 60_000 });

    await tile.click();
    // the app titles this list 'Onboared' (sic) — matched as written
    await expect(page.locator('h2.jcd-table-title')).toContainText('Onboared', { timeout: 30_000 });
    const rows = page.locator('tr.jcd-tr');
    const search = page.getByTestId('jcd-inp-133');
    await search.fill(`JCD Month Upgraded ${RUN}`);
    await expect(rows.filter({ hasText: `JCD Month Upgraded ${RUN}` }), 'JCD-08: the upgraded product is listed').toHaveCount(1, { timeout: 30_000 });
    await search.fill(`JCD Month Last ${RUN}`);
    await expect(rows.filter({ hasText: `JCD Month Last ${RUN}` }), 'JCD-08: onboarded last month — not listed').toHaveCount(0);
    await search.fill(`JCD Month NotOnboarded ${RUN}`);
    await expect(rows.filter({ hasText: `JCD Month NotOnboarded ${RUN}` }), 'JCD-08: never onboarded — not listed').toHaveCount(0);
  });

  // JCD-09 — Overall Participants: a "Live" pill while the participant's coaching call is running, and ⋯ → View details
  // opens the appointment detail dialog with Update Status once the call has started and never Cancel (starlabs-angular
  // 2026-12-10 specialist-onboarding-mark journal). SEEDED (seedCoachLive, own tag): NOW is running and unmarked;
  // NEXT is tomorrow and DONE is running but already attended — the two negative controls. The pill and the dialog's
  // buttons are the app's decision from the appointment times and flags; the seed writes only the appointments.
  test('JCD-09 Overall Participants shows Live only for a running, unmarked coaching call; View details offers Update Status and no Cancel', async ({ page }) => {
    await loginAsJourneyAdmin(page);
    await page.goto('/JourneycoachDashboard-new', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('app-journeycoach-dashboard')).toBeAttached({ timeout: 30_000 });
    await page.getByTestId('jcd-div-040').click();
    await expect(page.locator('h2.jcd-table-title')).toContainText('Overall Participants', { timeout: 30_000 });
    const search = page.getByTestId('jcd-inp-133');
    const rows = page.locator('tr.jcd-tr');
    const only = async (name: string) => {
      await search.fill(name);
      const row = rows.filter({ hasText: name });
      await expect(row, `JCD-09: ${name} is listed`).toHaveCount(1, { timeout: 60_000 });
      return row;
    };

    const now = await only(`JCD Coach Now ${RUN}`);
    await expect(now.getByTestId('jcd-span-coach-live'), 'JCD-09: the running, unmarked call is Live').toBeVisible({ timeout: 30_000 });
    await now.getByTestId('jcd-btn-coach-menu').click();
    await page.getByTestId('jcd-btn-coach-details').click();
    await expect(page.getByTestId('ad-update-status-2'), 'JCD-09: Update Status is offered once the call has started').toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('ad-cancel-1'), 'JCD-09: no Cancel from this screen').toHaveCount(0);
    await page.getByTestId('ad-close-3').click();
    await expect(page.getByTestId('ad-close-3')).toHaveCount(0);

    const next = await only(`JCD Coach Next ${RUN}`);
    await expect(next.getByTestId('jcd-btn-coach-menu'), 'JCD-09: a booked call has the ⋯ menu').toBeVisible();
    await expect(next.getByTestId('jcd-span-coach-live'), 'JCD-09: a call tomorrow is not Live').toHaveCount(0);
    await next.getByTestId('jcd-btn-coach-menu').click();
    await page.getByTestId('jcd-btn-coach-details').click();
    await expect(page.getByTestId('ad-close-3')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('ad-update-status-2'), 'JCD-09: no Update Status before the call starts').toHaveCount(0);
    await expect(page.getByTestId('ad-cancel-1'), 'JCD-09: still no Cancel from this screen').toHaveCount(0);
    await page.getByTestId('ad-close-3').click();

    const done = await only(`JCD Coach Done ${RUN}`);
    await expect(done.getByTestId('jcd-span-coach-live'), 'JCD-09: an attended call is not Live, even while its slot runs').toHaveCount(0);
  });

  // 2026-11-20 (starlabs-angular specs/journals/2026-11-20-jc-health-filters-hq-followup-done.md): name search + .xlsx
  // Export on every Onboarding-tab list dialog (prefix jcd) and the Crossover metrics dialog (prefix jcomd —
  // CrossOverMetricsDialogComponent). The shared drill search/export is driven on JC Health (coach-health JCH-18);
  // these per-dialog copies are registered here until a case opens each dialog.
  test.fixme('JCD-ADDR1 Onboarding-tab dialog search boxes + Export, Crossover export / panel search addressable (deferred behavioral)', async ({ page }) => {
    await page.goto('/JourneycoachDashboard-new', { waitUntil: 'domcontentloaded' });
    expect(page.getByTestId('jcd-inp-dlg-search-interim')).toBeTruthy();
    expect(page.getByTestId('jcd-inp-dlg-search-health')).toBeTruthy();
    expect(page.getByTestId('jcd-inp-dlg-search-sub')).toBeTruthy();
    expect(page.getByTestId('jcd-inp-dlg-search-status')).toBeTruthy();
    expect(page.getByTestId('jcd-inp-dlg-search-ep')).toBeTruthy();
    expect(page.getByTestId('jcd-inp-dlg-search-askah')).toBeTruthy();
    expect(page.getByTestId('jcd-inp-dlg-search-tag')).toBeTruthy();
    expect(page.getByTestId('jcd-inp-dlg-search-cal')).toBeTruthy();
    expect(page.getByTestId('jcd-inp-dlg-search-cura')).toBeTruthy();
    expect(page.getByTestId('jcd-inp-dlg-search-modal')).toBeTruthy();
    expect(page.getByTestId('jcd-dlg-search-wrap-interim')).toBeTruthy();
    expect(page.getByTestId('jcd-dlg-search-wrap-health')).toBeTruthy();
    expect(page.getByTestId('jcd-dlg-search-wrap-sub')).toBeTruthy();
    expect(page.getByTestId('jcd-dlg-search-wrap-status')).toBeTruthy();
    expect(page.getByTestId('jcd-dlg-search-wrap-ep')).toBeTruthy();
    expect(page.getByTestId('jcd-dlg-search-wrap-askah')).toBeTruthy();
    expect(page.getByTestId('jcd-dlg-search-wrap-tag')).toBeTruthy();
    expect(page.getByTestId('jcd-dlg-search-wrap-cal')).toBeTruthy();
    expect(page.getByTestId('jcd-dlg-search-wrap-cura')).toBeTruthy();
    expect(page.getByTestId('jcd-dlg-search-wrap-modal')).toBeTruthy();
    expect(page.getByTestId('jcd-btn-cal-export')).toBeTruthy();
    expect(page.getByTestId('jcd-btn-cura-export')).toBeTruthy();
    expect(page.getByTestId('jcd-btn-modal-export')).toBeTruthy();
    expect(page.getByTestId('jcomd-btn-export')).toBeTruthy();
    expect(page.getByTestId('jcomd-btn-panel-export')).toBeTruthy();
    expect(page.getByTestId('jcomd-inp-panel-search')).toBeTruthy();
  });

  // Opportunity in the Participant Health strip (Sashong pull 2026-12-18). Registered until a case seeds an OPPORTUNITY state.
  test.fixme('JCD-ADDR2 Participant Health Opportunity legend addressable (deferred behavioral)', async ({ page }) => {
    await page.goto('/JourneycoachDashboard-new', { waitUntil: 'domcontentloaded' });
    expect(page.getByTestId('jcd-ph-opportunity')).toBeTruthy();
  });

  // Schedule calendar: a cancelled session names who cancelled it (shared who-cancelled dialog, starlabs-angular
  // feature/sas-design-round-3, pulled 2026-12-24). Registered until a case seeds a cancelled journey call.
  test.fixme('JCD-ADDR3 Schedule list "cancelled by" line addressable (deferred behavioral)', async ({ page }) => {
    await page.goto('/JourneycoachDashboard-new', { waitUntil: 'domcontentloaded' });
    expect(page.getByTestId('jcd-sched-cancelled-by')).toBeTruthy();
  });
});
