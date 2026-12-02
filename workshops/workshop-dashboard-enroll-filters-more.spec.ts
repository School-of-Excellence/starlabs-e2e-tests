// workshop-dashboard-enroll-filters-more.spec.ts — what workshop-dashboard-enroll-filters.spec.ts (WEF) cannot see from
// the screen alone: WHICH reads the dashboard makes, the Enroll dialog's in-between states, the table Tag filter staying
// live, and the filter dropdowns wrapping long names (starlabs-angular 2026-12-01,
// specs/journals/2026-12-01-dashboard-enroll-and-table-filters.md).
//
//   WEX-01  The Enroll list comes from the LIGHT directory read: one REST runQuery on `participant metadata` that
//           selects only name + email (no whole documents), answered 200; no fall-back to the whole-document read.
//   WEX-02  Dashboard load reads the enrolled people's details as parallel REST requests (Firestore Lite runQuery on
//           `participant metadata` with profileid IN [...]), not on the shared Listen channel.
//   WEX-03  While the directory read is out, the dialog already lists the new users and says "Loading existing
//           participants…"; when it lands, existing participants appear and the note goes.
//   WEX-04  While new_user_data is out, the dialog lists existing participants and says "Loading new users…"; when it
//           lands, the new users appear (tagged) and the note goes.
//   WEX-05  More than a page of matches: "Showing 100 of 105" and Show more draws the rest.
//   WEX-06  A slow save: after 10 s the dialog says "Still saving…", Enroll stays off; when the write gets through the
//           dialog closes, and exactly one enrolment was written.
//   WEX-07  The table's Tag filter stays live: a tag added to someone after the filter was first opened is offered on
//           the next open and filters correctly.
//   WEX-08  Filter dropdowns wrap long names instead of cutting them off.
//
// Recon (starlabs-angular):
//   • workshop-access/participant-directory-light.ts — runQuery body {from: participant metadata, select: name, email,
//     orderBy __name__, limit 5000}; workshop-access.service.ts readDirectoryRows → console.warn on fall-back.
//   • workshop-dashboard.new-user-data.ts readParticipantMetaByProfileIds — Lite getDocs(where profileid in [...]).
//   • enroll/enroll.component.* — enr-loading-existing / enr-loading-new notes, enr-more / enr-more-count (PAGE 100),
//     enr-slow after 10 s while `saving`.
//   • workshop-dashboard.component.ts refreshTable → rebuildTableTagNames: unknown tag ids are read as they appear.
//   • Holding one runQuery stalls nothing else (each is its own fetch); see workshop-dashboard-new-users-panel.spec.ts.
//     Writes go on the Write channel; holding it delays only the save.
//
// THE WORLD (W_DASH, removed by clearWorld; p2's enrolment by cleanEnrollmentForP2):
//   X1 — participant metadata, enrolled, tagged WS Segment, journey JRN_AUD
//   Y1 — new_user_data (still new), enrolled, no tag (WEX-07 gives it a long new tag)
//   p2 (participant metadata) and NU_B (new_user_data) not enrolled — the people the dialog offers
//   WEX-05 adds 105 participant metadata docs "WEX Bulk NNN <run>" (removed after)
//
// Hooks — enr (enroll/enroll.component.html): enr-dialog, enr-search, enr-option, enr-option-new, enr-option-check,
//   enr-loading-existing, enr-loading-new, enr-more, enr-more-count, enr-enroll-1, enr-slow.
//   wd (workshop-dashboard.component.html): wd-manualenroll-5, wd-table-filter-tag, wd-table-tag-option.
import { test, expect, Page, Route } from '@playwright/test';
import {
  wsIds, wsProfileIds, wsAddIds, wsMetaNames, wsExportTags, installWshopStubs, loginAsWshopMover,
  cleanEnrollmentForP2, alignWorkshopMetadataNames,
} from './support/wshop';
import { attachConsoleGuard, assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';
import { db, getDoc, queryWhere, pollUntil } from '../queue/support/firestore-admin';

const RUN = process.env.WSHOP_RUNID || 'wshop';
const IDS = {
  X1: `${RUN}_pf_wex_x1`, Y1: `${RUN}_pf_wex_y1`,
  ENR_X1: `${RUN}_enr_wex_x1`, ENR_Y1: `${RUN}_enr_wex_y1`,
  PW_X1: `${RUN}_pw_wex_x1`, PW_Y1: `${RUN}_pw_wex_y1`,
  LONG_TAG: `${RUN}_nut_wex_long`,
};
const PEOPLE = {
  x1: { name: `WEX Existing ${RUN}`, email: `wex.existing.${RUN}@example.com` },
  y1: { name: `WEX New ${RUN}`, email: `wex.new.${RUN}@example.com` },
};
const LONG_TAG_NAME = `WEX long tag ${RUN} — this tag name is deliberately long so that it cannot fit on one line of the menu`;
const BULK = 105;
const bulkId = (i: number) => `${RUN}_pf_wexbulk_${String(i).padStart(3, '0')}`;
const ROW = 'table.progress-table tr.mat-mdc-row, table.progress-table tr[mat-row]';

async function seedWorld(): Promise<void> {
  const fs = db() as any;
  const now = new Date();
  const dash = fs.collection('workshopconfiguration').doc(wsIds.W_DASH);
  const enr = (id: string) => fs.collection('workshop participant enrolled').doc(id);
  const pw = (id: string) => fs.collection('participant workshop').doc(id);
  const module = [{ type: 'challenge', challengeid: `${RUN}_ch0`, heading: 'Module One', subheading: 'Foundations',
    challenges: [{ type: 'video', challengeid: `${RUN}_ch0_s0`, heading: 'Intro Video', status: 'completed' },
      { type: 'video', challengeid: `${RUN}_ch0_s1`, heading: 'Deep Dive', status: '' }] }];
  await Promise.all([
    fs.collection('participant metadata').doc(IDS.X1).set({ docid: IDS.X1, profileid: IDS.X1, name: PEOPLE.x1.name,
      email: PEOPLE.x1.email, customerstatus: 'active', activejourney: wsAddIds.JRN_AUD, testrunid: RUN }),
    fs.collection('new_user_data').doc(IDS.Y1).set({ docid: IDS.Y1, name: PEOPLE.y1.name, email: PEOPLE.y1.email,
      created: now, testrunid: RUN }),
    enr(IDS.ENR_X1).set({ docid: IDS.ENR_X1, profileid: IDS.X1, status: 'enrolled', workshopref: dash,
      participantworkshopref: pw(IDS.PW_X1), enrollmentdate: now, tags: [wsExportTags.segment.id], testrunid: RUN }),
    enr(IDS.ENR_Y1).set({ docid: IDS.ENR_Y1, profileid: IDS.Y1, status: 'enrolled', workshopref: dash,
      participantworkshopref: pw(IDS.PW_Y1), enrollmentdate: now, testrunid: RUN }),
    pw(IDS.PW_X1).set({ docid: IDS.PW_X1, profileid: IDS.X1, workshopref: dash, challenges: module, created: now, testrunid: RUN }),
    pw(IDS.PW_Y1).set({ docid: IDS.PW_Y1, profileid: IDS.Y1, workshopref: dash, challenges: module, created: now, testrunid: RUN }),
    fs.collection('newusertags').doc(IDS.LONG_TAG).set({ docid: IDS.LONG_TAG, type: 'newusersegments', name: LONG_TAG_NAME, testrunid: RUN }),
  ]);
}

async function clearWorld(): Promise<void> {
  const fs = db() as any;
  const dels = [
    fs.collection('participant metadata').doc(IDS.X1), fs.collection('new_user_data').doc(IDS.Y1),
    fs.collection('workshop participant enrolled').doc(IDS.ENR_X1), fs.collection('workshop participant enrolled').doc(IDS.ENR_Y1),
    fs.collection('participant workshop').doc(IDS.PW_X1), fs.collection('participant workshop').doc(IDS.PW_Y1),
    fs.collection('newusertags').doc(IDS.LONG_TAG),
    ...Array.from({ length: BULK }, (_, i) => fs.collection('participant metadata').doc(bulkId(i + 1))),
  ];
  for (let i = 0; i < dels.length; i += 400) {
    const batch = fs.batch();
    dels.slice(i, i + 400).forEach((r: any) => batch.delete(r));
    await batch.commit();
  }
}

/** Every runQuery POST the page sends, with its parsed structured query and (once it lands) its status. */
function watchRunQueries(page: Page) {
  const seen: { from: string; q: any; status: () => number | undefined }[] = [];
  page.on('request', (req) => {
    if (req.method() !== 'POST' || !req.url().includes(':runQuery')) return;
    let q: any = {};
    try { q = JSON.parse(req.postData() || '{}')?.structuredQuery || {}; } catch { q = {}; }
    let status: number | undefined;
    req.response().then(r => { status = r?.status(); }).catch(() => undefined);
    seen.push({ from: String(q?.from?.[0]?.collectionId || ''), q, status: () => status });
  });
  return seen;
}

/** Hold every runQuery POST whose structured query matches, until release(). Everything else goes straight on. */
async function holdRunQuery(page: Page, match: (q: any) => boolean) {
  let open!: () => void;
  const gate = new Promise<void>(r => { open = r; });
  let caught = 0;
  const pattern = '**/documents:runQuery**';
  const handler = async (route: Route) => {
    const req = route.request();
    let q: any = {};
    try { q = JSON.parse(req.postData() || '{}')?.structuredQuery || {}; } catch { q = {}; }
    if (req.method() !== 'POST' || !match(q)) return route.fallback();
    caught++;
    await gate;
    return route.fallback().catch(() => undefined);
  };
  await page.route(pattern, handler);
  return { caught: () => caught, release: () => open(), dispose: () => page.unroute(pattern, handler) };
}

const isDirectoryRead = (q: any) => q?.from?.[0]?.collectionId === 'participant metadata'
  && Array.isArray(q?.select?.fields) && !q?.where;
const isNewUserRead = (q: any) => q?.from?.[0]?.collectionId === 'new_user_data';

async function openDashboard(page: Page): Promise<void> {
  await loginAsWshopMover(page);
  await page.goto(`/workshop_dashboard/${wsIds.W_DASH}`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator(ROW).filter({ hasText: PEOPLE.x1.name }).first(), 'the seeded rows render').toBeVisible({ timeout: 90_000 });
}

async function openEnroll(page: Page): Promise<void> {
  await page.getByTestId('wd-manualenroll-5').click();
  await expect(page.getByTestId('enr-dialog'), 'the Enroll dialog opens').toBeVisible({ timeout: 20_000 });
}

const search = (page: Page, text: string) => page.getByTestId('enr-search').fill(text);
const p2Email = () => wsMetaNames.p2.toLowerCase();

test.describe('Workshop dashboard — reads, dialog states, live tags, wrapping', () => {
  let guard: ConsoleGuard;
  let consoleLines: string[];
  test.beforeEach(async ({ page }) => {
    guard = attachConsoleGuard(page);
    consoleLines = [];
    page.on('console', (m) => consoleLines.push(`${m.type()}: ${m.text()}`));
    await installWshopStubs(page);
    await cleanEnrollmentForP2();
    await alignWorkshopMetadataNames();
    await seedWorld();
  });
  test.afterEach(async () => {
    await cleanEnrollmentForP2();
    await clearWorld();
    assertNoFatal(guard, 'enroll/filters (more): no fatal console errors / pageerrors');
  });

  test('WEX-01 the Enroll list comes from the light directory read (name and email only)', async ({ page }) => {
    const seen = watchRunQueries(page);
    await openDashboard(page);
    await openEnroll(page);
    await search(page, p2Email());
    await expect(page.getByTestId('enr-option'), 'WEX-01: the list works').toHaveCount(1, { timeout: 30_000 });
    const dir = seen.filter(s => isDirectoryRead(s.q));
    expect(dir.length, 'WEX-01: one light directory read was sent').toBeGreaterThan(0);
    const fields = dir[0].q.select.fields.map((f: any) => f.fieldPath).sort();
    expect(fields, 'WEX-01: it asks for name and email only').toEqual(['email', 'name']);
    await expect.poll(() => dir[0].status(), { message: 'WEX-01: answered 200', timeout: 20_000 }).toBe(200);
    expect(consoleLines.filter(l => /Light participant directory read failed/.test(l)),
      'WEX-01: no fall-back to the whole-document read').toEqual([]);
  });

  test('WEX-02 dashboard load reads the enrolled people\'s details as parallel REST requests', async ({ page }) => {
    const seen = watchRunQueries(page);
    await openDashboard(page);
    const details = seen.filter(s => s.from === 'participant metadata' && JSON.stringify(s.q?.where || {}).includes('"IN"')
      && JSON.stringify(s.q?.where || {}).includes('profileid'));
    expect(details.length, 'WEX-02: the details came by REST runQuery (profileid IN …)').toBeGreaterThan(0);
    for (const d of details) {
      await expect.poll(() => d.status(), { message: 'WEX-02: each answered 200', timeout: 20_000 }).toBe(200);
    }
    // The rows show the details those requests brought: X1 by name, with its email.
    await expect(page.locator(ROW).filter({ hasText: PEOPLE.x1.name }).first()).toContainText(PEOPLE.x1.email);
  });

  test('WEX-03 while the directory read is out the dialog lists new users and says existing ones are loading', async ({ page }) => {
    const nuB: any = await getDoc('new_user_data', wsAddIds.NU_B);
    const hold = await holdRunQuery(page, isDirectoryRead);
    try {
      await openDashboard(page);
      await openEnroll(page);
      await expect.poll(() => hold.caught(), { message: 'WEX-03: the directory read is being held', timeout: 30_000 }).toBeGreaterThan(0);
      await expect(page.getByTestId('enr-loading-existing'), 'WEX-03: says existing participants are loading').toBeVisible({ timeout: 30_000 });
      await search(page, nuB.email);
      await expect(page.getByTestId('enr-option'), 'WEX-03: new users are already listed').toHaveCount(1, { timeout: 30_000 });
      await expect(page.getByTestId('enr-option-new')).toHaveCount(1);
      await search(page, p2Email());
      await expect(page.getByTestId('enr-option'), 'WEX-03: existing participants are not listed yet').toHaveCount(0);
      hold.release();
      await expect(page.getByTestId('enr-loading-existing'), 'WEX-03: the note goes when the read lands').toHaveCount(0, { timeout: 30_000 });
      await expect(page.getByTestId('enr-option'), 'WEX-03: existing participants appear').toHaveCount(1, { timeout: 30_000 });
    } finally {
      hold.release();
      await hold.dispose();
    }
  });

  test('WEX-04 while new_user_data is out the dialog lists existing participants and says new users are loading', async ({ page }) => {
    const nuB: any = await getDoc('new_user_data', wsAddIds.NU_B);
    const hold = await holdRunQuery(page, isNewUserRead);
    try {
      await openDashboard(page);           // the dashboard paints without new_user_data
      await openEnroll(page);
      await expect(page.getByTestId('enr-loading-new'), 'WEX-04: says new users are loading').toBeVisible({ timeout: 30_000 });
      await search(page, p2Email());
      await expect(page.getByTestId('enr-option'), 'WEX-04: existing participants are listed').toHaveCount(1, { timeout: 30_000 });
      await search(page, nuB.email);
      await expect(page.getByTestId('enr-option'), 'WEX-04: new users are not listed yet').toHaveCount(0);
      hold.release();
      await expect(page.getByTestId('enr-loading-new'), 'WEX-04: the note goes when new_user_data lands').toHaveCount(0, { timeout: 60_000 });
      await expect(page.getByTestId('enr-option'), 'WEX-04: the new user appears').toHaveCount(1, { timeout: 30_000 });
      await expect(page.getByTestId('enr-option-new'), 'WEX-04: tagged New user').toHaveCount(1);
    } finally {
      hold.release();
      await hold.dispose();
    }
  });

  test('WEX-05 more than a page of matches: Showing 100 of 105, and Show more draws the rest', async ({ page }) => {
    const fs = db() as any;
    const batch = fs.batch();
    for (let i = 1; i <= BULK; i++) {
      const n = String(i).padStart(3, '0');
      batch.set(fs.collection('participant metadata').doc(bulkId(i)), { docid: bulkId(i), profileid: bulkId(i),
        name: `WEX Bulk ${n} ${RUN}`, email: `wex.bulk.${n}.${RUN}@example.com`, testrunid: RUN });
    }
    await batch.commit();
    await openDashboard(page);
    await openEnroll(page);
    await search(page, `WEX Bulk ${RUN}`);
    await expect(page.getByTestId('enr-option'), 'WEX-05: the first page is drawn').toHaveCount(100, { timeout: 30_000 });
    await expect(page.getByTestId('enr-more-count'), 'WEX-05: says how many in all').toContainText(`Showing 100 of ${BULK}`);
    await page.getByTestId('enr-more').click();
    await expect(page.getByTestId('enr-option'), 'WEX-05: Show more draws the rest').toHaveCount(BULK);
    await expect(page.getByTestId('enr-more'), 'WEX-05: nothing more to show').toHaveCount(0);
    await search(page, `WEX Bulk 007 ${RUN}`);
    await expect(page.getByTestId('enr-option'), 'WEX-05: search still narrows').toHaveCount(1);
  });

  test('WEX-06 a slow save says "still saving", keeps Enroll off, and writes one enrolment when it gets through', async ({ page }) => {
    const dash = (db() as any).collection('workshopconfiguration').doc(wsIds.W_DASH);
    let holding = false;
    let held = 0;
    const pattern = '**/google.firestore.v1.Firestore/Write/channel**';
    const handler = async (route: Route) => {
      if (holding) { held++; while (holding) await new Promise(r => setTimeout(r, 250)); }
      return route.fallback().catch(() => undefined);
    };
    await page.route(pattern, handler);
    try {
      await openDashboard(page);
      await openEnroll(page);
      await search(page, p2Email());
      await expect(page.getByTestId('enr-option')).toHaveCount(1, { timeout: 30_000 });
      await page.getByTestId('enr-option-check').check();
      holding = true;
      await page.getByTestId('enr-enroll-1').click();
      await expect(page.getByTestId('enr-enroll-1'), 'WEX-06: Enroll is off while saving').toBeDisabled();
      await expect(page.getByTestId('enr-slow'), 'WEX-06: after 10 s it says it is still saving').toBeVisible({ timeout: 25_000 });
      expect(held, 'WEX-06: the write really was held').toBeGreaterThan(0);
      await expect(page.getByTestId('enr-dialog'), 'WEX-06: the dialog stays open meanwhile').toBeVisible();
    } finally {
      holding = false;
    }
    await expect(page.getByTestId('enr-dialog'), 'WEX-06: closes once the write gets through').toHaveCount(0, { timeout: 60_000 });
    await page.unroute(pattern, handler);
    await pollUntil(() => queryWhere('workshop participant enrolled', [['workshopref', '==', dash], ['profileid', '==', wsProfileIds.p2]]),
      (r: any[]) => r.length >= 1, { label: 'WEX-06: p2 enrolled', timeoutMs: 20_000 });
    await page.waitForTimeout(2_000);
    const enr = await queryWhere('workshop participant enrolled', [['workshopref', '==', dash], ['profileid', '==', wsProfileIds.p2]]);
    expect(enr.length, 'WEX-06: exactly one enrolment').toBe(1);
  });

  test('WEX-07 the Tag filter stays live: a tag added later is offered on the next open and filters', async ({ page }) => {
    await openDashboard(page);
    const pill = page.getByTestId('wd-table-filter-tag');
    await pill.click();
    await expect(page.getByTestId('wd-table-tag-option').filter({ hasText: wsExportTags.segment.name }),
      'WEX-07: the existing tag is offered').toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('wd-table-tag-option').filter({ hasText: LONG_TAG_NAME }), 'WEX-07: not the new one yet').toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.locator('.mat-mdc-select-panel')).toHaveCount(0);

    // Someone tags Y1 elsewhere (live enrolled snapshot).
    await (db() as any).collection('workshop participant enrolled').doc(IDS.ENR_Y1).set({ tags: [IDS.LONG_TAG] }, { merge: true });

    await expect.poll(async () => {
      await pill.click();
      const n = await page.getByTestId('wd-table-tag-option').filter({ hasText: LONG_TAG_NAME }).count();
      if (!n) await page.keyboard.press('Escape');
      return n;
    }, { message: 'WEX-07: the new tag is offered on a later open', timeout: 30_000, intervals: [1000, 2000, 3000] }).toBe(1);
    await page.getByTestId('wd-table-tag-option').filter({ hasText: LONG_TAG_NAME }).click();
    await page.keyboard.press('Escape');
    const rows = page.locator(ROW);
    await expect(rows.filter({ hasText: PEOPLE.y1.name }), 'WEX-07: the new tag keeps Y1').toHaveCount(1);
    await expect(rows.filter({ hasText: PEOPLE.x1.name }), 'WEX-07: and drops X1').toHaveCount(0);
  });

  test('WEX-08 filter dropdowns wrap long names instead of cutting them off', async ({ page }) => {
    await (db() as any).collection('workshop participant enrolled').doc(IDS.ENR_Y1).set({ tags: [IDS.LONG_TAG] }, { merge: true });
    await openDashboard(page);
    await page.getByTestId('wd-table-filter-tag').click();
    const opt = page.getByTestId('wd-table-tag-option').filter({ hasText: LONG_TAG_NAME });
    await expect(opt, 'WEX-08: the long tag is offered').toBeVisible({ timeout: 30_000 });
    const panel = page.locator('.mat-mdc-select-panel.wdx-menu--wrap');
    await expect(panel, 'WEX-08: the filter panel is the wrapping kind').toBeVisible();
    const text = opt.locator('.mdc-list-item__primary-text');
    expect(await text.evaluate(el => getComputedStyle(el).whiteSpace), 'WEX-08: long names wrap').toBe('normal');
    const box = await text.boundingBox();
    const lineHeight = await text.evaluate(el => parseFloat(getComputedStyle(el).lineHeight) || 18);
    expect(box!.height, 'WEX-08: the long name takes more than one line').toBeGreaterThan(lineHeight * 1.5);
    const panelBox = await panel.boundingBox();
    expect(panelBox!.width, 'WEX-08: the panel stays within its cap').toBeLessThanOrEqual(381);
    expect(await text.evaluate(el => el.scrollWidth <= el.clientWidth + 1), 'WEX-08: nothing is cut off sideways').toBe(true);
  });
});
