// scope-enhancement-map.spec.ts — /scope-enhancement-atc-map (SEM-01..19), EMULATOR ONLY.
// Plan: specs/plans/2026-11-30-scope-enhancement-atc-map.md · app: src/app/ATC-Ops/scope-enhancement-map/
//
// Hook prefixes (one per component): `sem` — screen · `sem-import` — import dialog · `sem-fv` — forms dialog ·
// `sem-tx` — transcript dialog · `sem-em` — queue ↔ event map dialog · `sem-vc` — confirm-a-video-change dialog ·
// `sem-va` — approve-manual-overrides dialog. Literal getByTestId only.
//
// SEM-13..19 (plan specs/plans/2026-12-04-sem-video-map.md): the Mapped videos column, the queue ↔ event map
// (classify/sequeueeventmap) and the SE video links saved on the episode. Their world — two queue docs, four
// events, seven participant videos — lives in the DEFAULT emulator DB and is rebuilt per case (seedVideoWorld).
//
// The screen reads ONE collection, firestore-atc/atc_se_transcript (one doc per ATC episode). The episodes are
// not seeded: SEM-01/02 build the export files and drive the real Import dialog; every other case writes the
// same doc shape with the Admin SDK (seedEpisodes) so it does not depend on another case. Rows are found by
// participant NAME — the screen renders no document id (SEM-10 asserts that).
import { test, expect, Page, TestInfo, Locator } from '@playwright/test';
import * as fs from 'fs';
import {
  SEM, SEM_FORM_ID, RUN, installAtcGuards, assertNoRealDb, loginAsAtc, atcDb, atcDoc, waitFor, pickOptions, AtcGuard, defaultDb,
} from './support/atc';
import { attachConsoleGuard, assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';

const { Timestamp } = require('firebase-admin/firestore');

const COLL = 'atc_se_transcript';
const ROUTE = '/scope-enhancement-atc-map';

// ---- synthetic episodes ------------------------------------------------------------------------------
const P = {
  anika: `SEM Anika ${RUN}`, rohan: `SEM Rohan ${RUN}`, kavya: `SEM Kavya ${RUN}`, dev: `SEM Dev ${RUN}`,
};
const ID = {
  e1: `${RUN}_sem_E1`, e2: `${RUN}_sem_E2`, e3: `${RUN}_sem_E3`, l1: `${RUN}_sem_L1`,
  e1b: `${RUN}_sem_E1b`, e1c: `${RUN}_sem_E1c`,
};
const titleCase = (s: string) => s.replace(/\S+/g, (w) => w.charAt(0).toUpperCase() + w.slice(1));

const fg = (queueId: string, queueName: string, date: string, gapDays: number, keys: Array<keyof typeof SEM.form>) => ({
  queueId, queueName, date, gapDays,
  formIds: [...new Set(keys.map((k) => SEM_FORM_ID[k === 'pre2' ? 'pre' : k]))],
  formNames: keys.map((k) => SEM.formName[k === 'pre2' ? 'pre' : k]),
  formDocIds: keys.map((k) => SEM.form[k]),
});

const CORE_EPISODES = [
  { anchorAtcId: ID.e1, atcIds: [ID.e1, ID.e1b, ID.e1c], profileid: `${RUN}_sem_p_anika`, participantName: P.anika,
    class: 'first_cycle', skipReason: null, product: 'uP!', rxStart: '2025-11-04T10:00:00.000Z', rxEnd: '2025-12-30T10:00:00.000Z',
    authorIds: [SEM.authorA], authorNames: [SEM.authorAName],
    formGroup: fg(SEM.queue, SEM.queueName, '2025-10-20T10:00:00.000Z', 15, ['pre', 'asp']) },
  { anchorAtcId: ID.e2, atcIds: [ID.e2], profileid: `${RUN}_sem_p_rohan`, participantName: P.rohan,
    class: 'second_cycle', skipReason: null, product: 'LYL', rxStart: '2025-12-19T10:00:00.000Z', rxEnd: '2025-12-19T10:00:00.000Z',
    authorIds: [SEM.authorA, SEM.authorB], authorNames: [SEM.authorAName, SEM.authorBName],
    formGroup: fg(SEM.queue2, SEM.queue2Name, '2025-11-30T10:00:00.000Z', 19, ['pre2', 'big']) },
  // rx at 20:00 UTC = the next day in IST — the screen shows IST days
  { anchorAtcId: ID.e3, atcIds: [ID.e3], profileid: `${RUN}_sem_p_kavya`, participantName: P.kavya,
    class: 'standalone_preatc', skipReason: null, product: 'uP!', rxStart: '2025-09-25T20:00:00.000Z', rxEnd: '2025-09-25T20:00:00.000Z',
    authorIds: [SEM.authorB], authorNames: [SEM.authorBName],
    formGroup: fg(SEM.queue, SEM.queueName, '2025-09-01T10:00:00.000Z', 24, ['pre']) },
];
// LFL (any author): the export stored the author ID as the name — the screen must look the name up in profile_data
const LFL_EPISODES = [
  { anchorAtcId: ID.l1, atcIds: [ID.l1], profileid: `${RUN}_sem_p_dev`, participantName: P.dev,
    class: 'second_cycle', skipReason: null, product: 'LFL', rxStart: '2025-12-20T10:00:00.000Z', rxEnd: '2025-12-20T10:00:00.000Z',
    authorIds: [SEM.lflAuthor], authorNames: [SEM.lflAuthor],
    formGroup: fg(SEM.queue2, SEM.queue2Name, '2025-12-01T10:00:00.000Z', 19, ['pre2', 'big']) },
];
const META = (over: Record<string, unknown>) => ({
  kind: 'scope-enhancement-episodes', version: 1, builtAt: '2026-11-30T09:54:41.431Z', rxBefore: '2026-02-01',
  products: ['uP!', 'LYL'], anyAuthor: false, groupDate: 'latest_before_rx', episodeGapDays: 60, matchWindowDays: 60,
  counts: {}, ...over,
});
const CORE_META = META({});
const LFL_META = META({ products: ['LFL'], anyAuthor: true, builtAt: '2026-11-30T09:54:29.563Z' });

function writeExport(info: TestInfo, name: string, meta: any, episodes: any[]): string {
  const f = info.outputPath(name);
  fs.writeFileSync(f, JSON.stringify({ meta, episodes, skipped: [] }));
  return f;
}

/** The doc the app's import writes (scope-enhancement-map.ts episodeMetadata) — written directly for set-up. */
function episodeDoc(e: any, meta: any) {
  const g = e.formGroup;
  return {
    anchoratcid: e.anchorAtcId, atcids: e.atcIds, profileid: e.profileid, participantname: e.participantName,
    class: e.class, product: e.product,
    rxstart: Timestamp.fromDate(new Date(e.rxStart)), rxend: Timestamp.fromDate(new Date(e.rxEnd)),
    authorids: e.authorIds, authornames: e.authorNames,
    formgroup: { queueid: g.queueId, queuename: g.queueName, date: Timestamp.fromDate(new Date(g.date)), gapdays: g.gapDays,
      formids: g.formIds, formnames: g.formNames, formdocids: g.formDocIds },
    source: { set: meta.products.includes('LFL') ? 'lfl' : 'core', products: meta.products, anyauthor: meta.anyAuthor,
      groupdate: meta.groupDate, rxbefore: meta.rxBefore, gapdays: meta.episodeGapDays, windowdays: meta.matchWindowDays,
      builtat: meta.builtAt },
    importedat: Timestamp.now(),
  };
}
async function clearEpisodes() { await atcDb().recursiveDelete(atcDb().collection(COLL)); await clearVideoWorld(); }
async function seedEpisodes(withLfl = true) {
  await clearEpisodes();
  for (const e of CORE_EPISODES) await atcDb().collection(COLL).doc(e.anchorAtcId).set(episodeDoc(e, CORE_META));
  if (withLfl) for (const e of LFL_EPISODES) await atcDb().collection(COLL).doc(e.anchorAtcId).set(episodeDoc(e, LFL_META));
}

// ---- SE video world (default emulator DB; rebuilt per case) ----------------------------------------------
// Queue windows: Prep 2025-09-01 → 2025-10-31 (+60 d margin → 2025-12-30) · Diagnostics 2025-11-15 → 2025-12-31.
// Queue creation's own links (the pre-fill): Prep.liveeventid = prep · arena-jan.mappedqueue = [Diagnostics].
const TAG = { testrunid: RUN };
const EV = { prep: `${RUN}_sem_ev_prep`, diag: `${RUN}_sem_ev_diag`, extra: `${RUN}_sem_ev_extra`, far: `${RUN}_sem_ev_far` };
const EVN = {
  prep: `SEM SE Arena Oct ${RUN}`,       // 2025-10-15: Prep's window; before Diagnostics starts (⚠ there)
  diag: `SEM SE Arena Jan ${RUN}`,       // 2026-01-20: after Diagnostics ends, inside the margin (⚑); outside Prep (⚠)
  extra: `SEM SE Bonus Nov ${RUN}`,      // 2025-11-20: Diagnostics' window; after Prep ends (⚑) — not pre-ticked
  far: `SEM Far Live 2024 ${RUN}`,       // 2024-03-01: outside every window — only search / Show all lists it
};
const PV = {
  a1: `${RUN}_sem_pv_a1`, a2: `${RUN}_sem_pv_a2`, a3: `${RUN}_sem_pv_a3`,
  r1: `${RUN}_sem_pv_r1`, r2: `${RUN}_sem_pv_r2`, k1: `${RUN}_sem_pv_k1`, k2: `${RUN}_sem_pv_k2`,
};
const dbx = (id: string, file: string) => `https://www.dropbox.com/scl/fi/${id}/${file}?rlkey=${id}k&dl=0`;
const VURL = {
  a1: dbx('semA1', 'Anika%20SE.mp4'), a2: dbx('semA2', 'Anika%20bonus.mp4'), a3: dbx('semA3', 'Anika%20intro.mp4'),
  r1: 'https://drive.google.com/file/d/semR1/view',              // not Dropbox → saved as is, flagged ⚠
  r2: dbx('semR2', 'Rohan%20SE%202.mp4'), k2: dbx('semK2', 'Kavya%20SE.mp4'),
};
const VT = { a1: 'Anika SE take', a2: 'Anika bonus', a3: 'Anika intro', r1: 'Rohan SE drive', r2: 'Rohan SE part 2',
  k1: 'Kavya SE blank', k2: 'Kavya SE bonus' };
const PID = { anika: `${RUN}_sem_p_anika`, rohan: `${RUN}_sem_p_rohan`, kavya: `${RUN}_sem_p_kavya` };
const ts = (iso: string) => Timestamp.fromDate(new Date(iso));
const keyOf = (...ids: string[]) => [...ids].sort().join(',');
/** What the screen saves for a Dropbox participant video (toSavedLink) — written directly for set-up. */
const autoLink = (pvid: string, url: string, file: string, eventid: string | null) =>
  ({ pvid, url: url.replace('www.dropbox.com', 'dl.dropboxusercontent.com').replace('dl=0', 'dl=1'), shared: url, filename: file, eventid, linkok: true });
function linkFields(links: any[], source: 'auto' | 'manual', matchkey: string | null) {
  const f = links[0];
  return { video_links: links, video_url: f.url, video_url_shared: f.shared, video_filename: f.filename, video_linkok: f.linkok,
    video_pvid: f.pvid, video_eventid: f.eventid, video_source: source, video_matchkey: matchkey, video_setat: Timestamp.now(),
    video_setby: { uid: 'seed', pid: 'seed', name: 'seed' } };
}
const MAP_DOC = 'classify/sequeueeventmap';
const SEEDED_MAP = () => ({ [SEM.queue]: [EV.prep], [SEM.queue2]: [EV.diag] });

async function clearVideoWorld() {
  const db = defaultDb();
  for (const col of ['participant videos', 'event collection']) {
    const s = await db.collection(col).where('testrunid', '==', RUN).get();
    await Promise.all(s.docs.filter((d) => d.id.startsWith(`${RUN}_sem_`)).map((d) => d.ref.delete()));
  }
  await Promise.all([db.doc(`queue generation/${SEM.queue}`).delete(), db.doc(`queue generation/${SEM.queue2}`).delete(), db.doc(MAP_DOC).delete()]);
}
/** Queues + events + videos; `map` = a saved classify/sequeueeventmap (null = nothing saved → the screen pre-fills). */
async function seedVideoWorld(map: Record<string, string[]> | null = null) {
  await clearVideoWorld();
  const db = defaultDb();
  const qref = (id: string) => db.doc(`queue generation/${id}`);
  const eref = (id: string) => db.doc(`event collection/${id}`);
  await qref(SEM.queue).set({ docid: SEM.queue, queuename: SEM.queueName, queuestartdate: ts('2025-09-01T04:00:00Z'),
    queueenddate: ts('2025-10-31T04:00:00Z'), liveeventid: EV.prep, ...TAG });
  await qref(SEM.queue2).set({ docid: SEM.queue2, queuename: SEM.queue2Name, queuestartdate: ts('2025-11-15T04:00:00Z'),
    queueenddate: ts('2025-12-31T04:00:00Z'), ...TAG });
  const ev = (id: string, name: string, start: string, mapped: string[] = []) =>
    eref(id).set({ name, start_date: ts(start), mappedqueue: mapped.map(qref), ...TAG });
  await ev(EV.prep, EVN.prep, '2025-10-15T10:00:00Z');
  await ev(EV.diag, EVN.diag, '2026-01-20T10:00:00Z', [SEM.queue2]);
  await ev(EV.extra, EVN.extra, '2025-11-20T10:00:00Z');
  await ev(EV.far, EVN.far, '2024-03-01T10:00:00Z');
  const pv = (id: string, profileid: string, title: string, url: string, eventid: string | null, recorded: string | null) =>
    db.doc(`participant videos/${id}`).set({ profileid, title, type: 'SE', videourl: url, delete: false,
      eventref: eventid ? eref(eventid) : null, recordeddate: recorded ? ts(recorded) : null, ...TAG });
  await pv(PV.a1, PID.anika, VT.a1, VURL.a1, EV.prep, '2025-10-15T10:00:00Z');
  await pv(PV.a2, PID.anika, VT.a2, VURL.a2, EV.extra, '2025-11-20T10:00:00Z');
  await pv(PV.a3, PID.anika, VT.a3, VURL.a3, null, '2025-08-01T10:00:00Z');        // on no event
  await pv(PV.r1, PID.rohan, VT.r1, VURL.r1, EV.diag, '2026-01-20T10:00:00Z');
  await pv(PV.r2, PID.rohan, VT.r2, VURL.r2, EV.diag, '2026-01-21T10:00:00Z');     // newer → first link
  await pv(PV.k1, PID.kavya, VT.k1, '', EV.prep, null);                              // mapped event, blank link, no date
  await pv(PV.k2, PID.kavya, VT.k2, VURL.k2, EV.extra, '2025-11-20T10:00:00Z');    // matches only once Bonus Nov is ticked
  // a deleted video never shows (negative control)
  await db.doc(`participant videos/${RUN}_sem_pv_deleted`).set({ profileid: PID.anika, title: 'SEM deleted video', type: 'SE',
    videourl: VURL.a1, delete: true, eventref: eref(EV.prep), recordeddate: null, ...TAG });
  if (map) await db.doc(MAP_DOC).set({ queues: map, margindays: 60 });
}
const A1_AUTO = () => linkFields([autoLink(PV.a1, VURL.a1, 'Anika SE.mp4', EV.prep)], 'auto', PV.a1);
const mapDoc = async () => (await defaultDb().doc(MAP_DOC).get()).data() ?? null;
const pvItem = (r: Locator, title: string) => r.getByTestId('sem-row-pv-item').filter({ hasText: title });

// ---- page helpers -------------------------------------------------------------------------------------
async function open(page: Page) {
  await loginAsAtc(page, 'admin');
  await page.goto(ROUTE);
}
async function openLoaded(page: Page, rows: number) {
  await open(page);
  await expect(page.getByTestId('sem-count')).toContainText(`/ ${rows}`, { timeout: 60_000 });
}
const row = (page: Page, name: string) => page.getByTestId('sem-row').filter({ hasText: name });
/** The number on a tile. Callers pass a LITERAL getByTestId(...) — the readiness gate only counts literal ids. */
const num = async (t: Locator) => parseInt((await t.innerText()).trim(), 10);
const exact = (s: string) => new RegExp(`^\\s*${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
const TRANSCRIPT = (who: string) => Array.from({ length: 8 }, (_, i) => `Coach: ${who} scope line ${i + 1} — goals, blockers, next step.`).join('\n');
const SCL = 'https://www.dropbox.com/scl/fi/sem123abc/SE%20session%201.mp4?rlkey=k9k9k9&st=s1&dl=0';

test.describe('ATC — Scope Enhancement ↔ ATC map (real UI, emulator only)', () => {
  let guard: AtcGuard;
  let cguard: ConsoleGuard;
  test.beforeEach(async ({ page }) => {
    cguard = attachConsoleGuard(page);
    guard = await installAtcGuards(page);
  });
  test.afterEach(() => {
    assertNoRealDb(guard);
    assertNoFatal(cguard, 'scope enhancement map: no fatal console errors');
  });

  test('SEM-01 empty → older export rejected → uP!/LYL import fills the table, tiles and rules strip', async ({ page }, info) => {
    await clearEpisodes();
    await open(page);
    await expect(page.getByTestId('sem-empty')).toBeVisible({ timeout: 60_000 });

    // cancel leaves the collection empty
    await page.getByTestId('sem-import').click();
    await page.getByTestId('sem-import-cancel').click();
    await expect(page.getByTestId('sem-import-file')).toHaveCount(0);   // the cancelled dialog is fully gone
    await expect(page.getByTestId('sem-empty')).toBeVisible();

    // an export from before §12 (no products / groupDate) is refused — negative control: nothing written
    const old: any = META({}); delete old.products; delete old.groupDate;
    await page.getByTestId('sem-import').click();
    await page.getByTestId('sem-import-file').setInputFiles(writeExport(info, 'old.json', old, CORE_EPISODES));
    await expect(page.getByTestId('sem-import-error')).toContainText('re-run');
    await expect(page.getByTestId('sem-import-confirm')).toBeDisabled();

    await page.getByTestId('sem-import-file').setInputFiles(writeExport(info, 'core.json', CORE_META, CORE_EPISODES));
    await expect(page.getByTestId('sem-import-preview')).toBeVisible();
    await expect(page.getByTestId('sem-import-set')).toHaveText('uP! / LYL');
    await expect(page.getByTestId('sem-import-preview')).not.toContainText(/core/i);
    await page.getByTestId('sem-import-confirm').click();

    await expect(page.getByTestId('sem-count')).toContainText('3 / 3', { timeout: 30_000 });
    await expect(page.getByTestId('sem-progress')).toHaveCount(0);
    expect(await num(page.getByTestId('sem-tile-episodes'))).toBe(3);
    expect(await num(page.getByTestId('sem-tile-first'))).toBe(1);
    expect(await num(page.getByTestId('sem-tile-second'))).toBe(1);
    expect(await num(page.getByTestId('sem-tile-standalone'))).toBe(1);
    expect(await num(page.getByTestId('sem-tile-no-tx'))).toBe(3);
    await expect(page.getByTestId('sem-rules')).toContainText('uP! / LYL');
    await expect(page.getByTestId('sem-rules')).toContainText('required authors only');
    await expect(page.getByTestId('sem-rules')).toContainText('2026-01-31');
    // the stored doc carries the export's rules
    const d = await atcDoc(`${COLL}/${ID.e1}`);
    expect(d?.source).toMatchObject({ set: 'core', products: ['uP!', 'LYL'], groupdate: 'latest_before_rx' });
    // IST day: 2025-09-25T20:00Z is 2025-09-26 in India
    await expect(row(page, P.kavya)).toContainText('2025-09-26');
    await expect(row(page, P.anika).getByTestId('sem-row-product')).toHaveText('uP!');
    await expect(row(page, P.anika).getByTestId('sem-row-name')).toContainText(P.anika);
  });

  test('SEM-02 LFL import adds a second rules line; Product filter scopes rows and tiles', async ({ page }, info) => {
    await seedEpisodes(false);
    await openLoaded(page, 3);
    await page.getByTestId('sem-import').click();
    await page.getByTestId('sem-import-file').setInputFiles(writeExport(info, 'lfl.json', LFL_META, LFL_EPISODES));
    await expect(page.getByTestId('sem-import-set')).toHaveText('LFL');
    await page.getByTestId('sem-import-confirm').click();
    await expect(page.getByTestId('sem-count')).toContainText('4 / 4', { timeout: 30_000 });
    await expect(page.getByTestId('sem-rules')).toContainText('any author');
    await expect(page.locator('body')).not.toContainText(/\bcore\b/i);

    await pickOptions(page, page.getByTestId('sem-filter-product'), [exact('LFL')], false);
    await expect(page.getByTestId('sem-count')).toContainText('1 / 4');
    expect(await num(page.getByTestId('sem-tile-episodes'))).toBe(1);
    expect(await num(page.getByTestId('sem-tile-second'))).toBe(1);
    await expect(row(page, P.anika)).toHaveCount(0);           // negative control
    // a tile click keeps the product
    await page.getByTestId('sem-tile-no-tx').click();
    await expect(page.getByTestId('sem-count')).toContainText('1 / 4');
    await page.getByTestId('sem-tile-episodes').click();
    await expect(page.getByTestId('sem-count')).toContainText('1 / 4');
    await page.getByTestId('sem-clear').click();
    await expect(page.getByTestId('sem-count')).toContainText('4 / 4');
  });

  test('SEM-03 an LFL author stored with the id as name shows the profile_data name, never the id', async ({ page }) => {
    await seedEpisodes();
    await openLoaded(page, 4);
    const want = titleCase(SEM.lflAuthorName);
    await expect(row(page, P.dev)).toContainText(want);
    await expect(row(page, P.dev)).not.toContainText(SEM.lflAuthor);
    await pickOptions(page, page.getByTestId('sem-filter-specialist'), [want], false);
    await expect(page.getByTestId('sem-count')).toContainText('1 / 4');
    await expect(page.getByTestId('sem-row')).toContainText(P.dev);
    // stored real names are used as they are
    await page.getByTestId('sem-clear').click();
    await expect(row(page, P.rohan)).toContainText(titleCase(SEM.authorAName));
    await expect(row(page, P.rohan)).toContainText(titleCase(SEM.authorBName));
  });

  test('SEM-04 search, class, queue, transcript and video filters (with negative controls)', async ({ page }) => {
    await seedEpisodes();
    await atcDb().collection(COLL).doc(ID.e2).set({ transcript_text: TRANSCRIPT('seeded'), chars: 400, transcriptsource: 'paste',
      video_url: 'https://dl.dropboxusercontent.com/s/a/b.mp4?dl=1', video_filename: 'b.mp4' }, { merge: true });
    await openLoaded(page, 4);

    await page.getByTestId('sem-search').fill('kavya');
    await expect(page.getByTestId('sem-count')).toContainText('1 / 4');
    await page.getByTestId('sem-search').fill(ID.e1);              // ids are not searchable (never shown)
    await expect(page.getByTestId('sem-count')).toContainText('0 / 4');
    await page.getByTestId('sem-clear').click();

    await pickOptions(page, page.getByTestId('sem-filter-class'), ['First cycle'], false);
    await expect(page.getByTestId('sem-count')).toContainText('1 / 4');
    await expect(page.getByTestId('sem-row')).toContainText(P.anika);
    await page.getByTestId('sem-clear').click();

    await pickOptions(page, page.getByTestId('sem-filter-queue'), [SEM.queue2Name], false);
    await expect(page.getByTestId('sem-count')).toContainText('2 / 4');
    await expect(row(page, P.kavya)).toHaveCount(0);
    await page.getByTestId('sem-clear').click();

    await pickOptions(page, page.getByTestId('sem-filter-transcript'), ['Saved'], false);
    await expect(page.getByTestId('sem-count')).toContainText('1 / 4');
    await expect(row(page, P.rohan).getByTestId('sem-row-tx-yes')).toBeVisible();
    await page.getByTestId('sem-clear').click();

    await pickOptions(page, page.getByTestId('sem-filter-video'), ['Missing'], false);
    await expect(page.getByTestId('sem-count')).toContainText('3 / 4');
    await expect(row(page, P.rohan)).toHaveCount(0);
    await page.getByTestId('sem-clear').click();
    expect(await num(page.getByTestId('sem-tile-has-tx'))).toBe(1);
    await page.getByTestId('sem-tile-has-tx').click();
    await expect(page.getByTestId('sem-count')).toContainText('1 / 4');
  });

  test('SEM-05 View forms: why line, toggles and the Q&A (label / empty fields dropped)', async ({ page }) => {
    await seedEpisodes();
    await openLoaded(page, 4);
    await row(page, P.anika).getByTestId('sem-row-view-forms').click();
    const why = page.getByTestId('sem-fv-why');
    await expect(why).toContainText(SEM.queueName);
    await expect(why).toContainText('15 days');
    await expect(why).toContainText('latest form on/before');
    await expect(page.getByTestId('sem-fv-qa').first()).toContainText('SEM answer pre', { timeout: 20_000 });
    await expect(page.getByTestId('sem-fv-qa').first()).not.toContainText('never shown');
    await page.getByTestId('sem-fv-form-toggle').nth(1).click();
    await expect(page.getByTestId('sem-fv-qa').filter({ hasText: 'SEM answer asp' })).toBeVisible();
    await expect(page.locator('mat-dialog-container')).not.toContainText(SEM.form.pre);   // no doc id
    await page.getByTestId('sem-fv-close').click();
    await expect(page.getByTestId('sem-fv-why')).toHaveCount(0);
  });

  test('SEM-06 Paste: too short blocks Save; the Dropbox video link is format-checked; save writes the doc', async ({ page }) => {
    await seedEpisodes();
    await openLoaded(page, 4);
    await row(page, P.rohan).getByTestId('sem-row-paste').click();
    await expect(page.getByTestId('sem-tx-remove')).toHaveCount(0);     // nothing saved yet
    await page.getByTestId('sem-tx-input').fill('too short');
    await expect(page.getByTestId('sem-tx-save')).toBeDisabled();
    await page.getByTestId('sem-tx-input').fill(TRANSCRIPT('rohan'));
    await expect(page.getByTestId('sem-tx-save')).toBeEnabled();

    const bad = async (url: string, msg: string | RegExp) => {
      await page.getByTestId('sem-tx-video-input').fill(url);
      await expect(page.getByTestId('sem-tx-video-error')).toContainText(msg);
      await expect(page.getByTestId('sem-tx-save')).toBeDisabled();
    };
    await bad('https://www.dropbox.com/scl/fo/abc/xyz?rlkey=k&dl=0', 'FOLDER');
    await bad('https://www.dropbox.com/scl/fi/abc/rec.mp4?dl=0', 'rlkey');
    await bad('https://www.dropbox.com/scl/fi/abc/notes.pdf?rlkey=k&dl=0', 'not a video');
    await bad('https://drive.google.com/file/d/abc/view', 'Not a Dropbox');

    await page.getByTestId('sem-tx-video-input').fill(SCL);
    await expect(page.getByTestId('sem-tx-video-ok')).toContainText('dl.dropboxusercontent.com');
    await page.getByTestId('sem-tx-save').click();
    await expect(page.getByTestId('sem-vc-to')).toContainText('SE session 1.mp4 (manual)');   // a pasted link is manual
    await page.getByTestId('sem-vc-confirm').click();
    await expect(row(page, P.rohan).getByTestId('sem-row-tx-yes')).toBeVisible({ timeout: 20_000 });
    await expect(row(page, P.rohan).getByTestId('sem-row-video-yes')).toHaveAttribute('href', /^https:\/\/dl\.dropboxusercontent\.com\/scl\/fi\/sem123abc\//);

    const d = await waitFor(async () => { const x = await atcDoc(`${COLL}/${ID.e2}`); return x?.transcript_text ? x : null; }, 'transcript saved');
    expect(d.transcript_text).toBe(TRANSCRIPT('rohan'));
    expect(d.transcriptsource).toBe('paste');
    expect(d.video_url_shared).toBe(SCL);
    expect(d.video_url).toContain('dl=1');
    expect(d.video_filename).toBe('SE session 1.mp4');
    expect(d.savedby?.name).toBeTruthy();
    expect(d.class).toBe('second_cycle');                                // metadata untouched
  });

  test('SEM-07 View / Edit: saved link shown, Edit pre-fills, change only the link, then clear it', async ({ page }) => {
    await seedEpisodes();
    await atcDb().collection(COLL).doc(ID.e1).set({ transcript_text: TRANSCRIPT('anika'), chars: 400, transcriptsource: 'paste',
      video_url: 'https://dl.dropboxusercontent.com/scl/fi/sem123abc/SE%20session%201.mp4?rlkey=k9k9k9&st=s1&dl=1',
      video_url_shared: SCL, video_filename: 'SE session 1.mp4' }, { merge: true });
    await openLoaded(page, 4);
    await row(page, P.anika).getByTestId('sem-row-view-tx').click();
    await expect(page.getByTestId('sem-tx-existing')).toContainText('Coach: anika scope line 1');
    await expect(page.getByTestId('sem-tx-video-saved')).toContainText('SE session 1.mp4');

    await page.getByTestId('sem-tx-replace').click();
    await expect(page.getByTestId('sem-tx-video-input')).toHaveValue(SCL);
    await expect(page.getByTestId('sem-tx-video-unchanged')).toBeVisible();     // pre-filled = not a change
    await expect(page.getByTestId('sem-tx-input')).toHaveValue(TRANSCRIPT('anika'));
    await page.getByTestId('sem-tx-video-input').fill('https://www.dropbox.com/s/zzz/take2.mov?dl=0');
    await expect(page.getByTestId('sem-tx-video-unchanged')).toHaveCount(0);
    await page.getByTestId('sem-tx-save').click();
    await page.getByTestId('sem-vc-confirm').click();
    await expect(row(page, P.anika).getByTestId('sem-row-video-yes')).toHaveAttribute('href', /\/s\/zzz\/take2\.mov/, { timeout: 20_000 });
    expect((await atcDoc(`${COLL}/${ID.e1}`))?.transcript_text).toBe(TRANSCRIPT('anika'));   // text unchanged

    await row(page, P.anika).getByTestId('sem-row-view-tx').click();
    await page.getByTestId('sem-tx-replace').click();
    await page.getByTestId('sem-tx-video-input').fill('');
    await page.getByTestId('sem-tx-save').click();
    await expect(page.getByTestId('sem-vc-to')).toHaveText('no link (manual)');
    await page.getByTestId('sem-vc-confirm').click();
    await expect(row(page, P.anika).getByTestId('sem-row-video-no')).toBeVisible({ timeout: 20_000 });
    await row(page, P.anika).getByTestId('sem-row-view-tx').click();
    await expect(page.getByTestId('sem-tx-video-none')).toBeVisible();
    await page.getByTestId('sem-tx-cancel').click();
  });

  test('SEM-08 Remove clears a wrongly saved transcript + video link; the episode stays', async ({ page }) => {
    await seedEpisodes();
    await atcDb().collection(COLL).doc(ID.e3).set({ transcript_text: 'WRONG transcript. '.repeat(20), chars: 360, transcriptsource: 'paste',
      savedby: { uid: 'u', pid: 'p', name: 'n' }, video_url: 'https://dl.dropboxusercontent.com/s/a/wrong.mp4?dl=1',
      video_url_shared: 'https://www.dropbox.com/s/a/wrong.mp4?dl=0', video_filename: 'wrong.mp4' }, { merge: true });
    await openLoaded(page, 4);
    await row(page, P.kavya).getByTestId('sem-row-view-tx').click();
    await page.getByTestId('sem-tx-remove').click();                     // confirm() accepted by the guard
    await expect(row(page, P.kavya).getByTestId('sem-row-tx-no')).toBeVisible({ timeout: 20_000 });
    await expect(row(page, P.kavya).getByTestId('sem-row-video-no')).toBeVisible();
    expect(guard.dialogs.some((m) => /Remove the saved transcript/.test(m))).toBe(true);
    const d = await atcDoc(`${COLL}/${ID.e3}`);
    for (const k of ['transcript_text', 'chars', 'transcriptsource', 'savedby', 'video_url', 'video_url_shared', 'video_filename']) {
      expect(d, k).not.toHaveProperty(k);
    }
    expect(d?.removedby?.name).toBeTruthy();
    expect(d?.class).toBe('standalone_preatc');                          // episode kept
    await row(page, P.kavya).getByTestId('sem-row-paste').click();       // and can be pasted again
    await expect(page.getByTestId('sem-tx-input')).toHaveValue('');
    await page.getByTestId('sem-tx-cancel').click();
  });

  test('SEM-09 re-importing a file keeps a saved transcript', async ({ page }, info) => {
    await seedEpisodes();
    await atcDb().collection(COLL).doc(ID.l1).set({ transcript_text: TRANSCRIPT('dev'), chars: 400, transcriptsource: 'paste' }, { merge: true });
    await openLoaded(page, 4);
    await page.getByTestId('sem-import').click();
    await page.getByTestId('sem-import-file').setInputFiles(writeExport(info, 'lfl-again.json', LFL_META, LFL_EPISODES));
    await expect(page.getByTestId('sem-import-preview')).toContainText('already exist');
    await page.getByTestId('sem-import-confirm').click();
    await page.getByTestId('sem-load').click();
    await expect(row(page, P.dev).getByTestId('sem-row-tx-yes')).toBeVisible({ timeout: 30_000 });
    expect((await atcDoc(`${COLL}/${ID.l1}`))?.transcript_text).toBe(TRANSCRIPT('dev'));
  });

  test('SEM-10 no document id in the page or the console; a doc without export info asks for a re-import', async ({ page }) => {
    await seedEpisodes();
    const untagged = episodeDoc({ ...CORE_EPISODES[0], anchorAtcId: `${RUN}_sem_U1`, atcIds: [`${RUN}_sem_U1`], participantName: `SEM Untagged ${RUN}` }, CORE_META);
    delete (untagged as any).source;
    await atcDb().collection(COLL).doc(`${RUN}_sem_U1`).set(untagged);
    const logs: string[] = [];
    page.on('console', (m) => logs.push(m.text()));
    await openLoaded(page, 5);
    await expect(page.getByTestId('sem-untagged')).toContainText('1 episodes have no export info');
    await expect(page.getByTestId('sem-load-error')).toHaveCount(0);

    await row(page, P.anika).getByTestId('sem-row-view-forms').click();
    await expect(page.getByTestId('sem-fv-qa').first()).toBeVisible({ timeout: 20_000 });
    const ids = [...Object.values(ID), `${RUN}_sem_U1`, SEM.lflAuthor, SEM.authorA, SEM.authorB, SEM.queue, SEM.queue2,
      ...Object.values(SEM.form), ...CORE_EPISODES.map((e) => e.profileid), ...LFL_EPISODES.map((e) => e.profileid)];
    const text = await page.evaluate(() => document.body.innerText + ' ' + [...document.querySelectorAll('[title],[aria-label]')]
      .map((e) => `${e.getAttribute('title') ?? ''} ${e.getAttribute('aria-label') ?? ''}`).join(' '));
    expect(ids.filter((i) => text.includes(i)), 'no document id on the page').toEqual([]);
    await page.getByTestId('sem-fv-close').click();
    expect(ids.filter((i) => logs.some((l) => l.includes(i))), 'no document id in the console').toEqual([]);
  });

  test('SEM-12 a video link alone can be saved (transcript optional), and shows as "No transcript saved"', async ({ page }) => {
    await seedEpisodes();
    await openLoaded(page, 4);
    await row(page, P.kavya).getByTestId('sem-row-paste').click();
    await expect(page.getByTestId('sem-tx-save')).toBeDisabled();          // nothing entered yet
    await page.getByTestId('sem-tx-video-input').fill(SCL);
    await expect(page.getByTestId('sem-tx-video-ok')).toBeVisible();
    await expect(page.getByTestId('sem-tx-save')).toBeEnabled();           // link alone is enough
    await page.getByTestId('sem-tx-input').fill('too short');              // a filled-in transcript must still be valid
    await expect(page.getByTestId('sem-tx-save')).toBeDisabled();
    await page.getByTestId('sem-tx-input').fill('');
    await page.getByTestId('sem-tx-save').click();
    await page.getByTestId('sem-vc-confirm').click();

    await expect(row(page, P.kavya).getByTestId('sem-row-video-yes')).toBeVisible({ timeout: 20_000 });
    await expect(row(page, P.kavya).getByTestId('sem-row-tx-no')).toBeVisible();
    const d = await waitFor(async () => { const x = await atcDoc(`${COLL}/${ID.e3}`); return x?.video_url ? x : null; }, 'video saved');
    expect(d.video_url_shared).toBe(SCL);
    expect(d).not.toHaveProperty('transcript_text');
    expect(d.savedby?.name).toBeTruthy();

    // reopening shows the saved link and "No transcript saved"; the transcript can be added later
    await row(page, P.kavya).getByTestId('sem-row-view-tx').click();
    await expect(page.getByTestId('sem-tx-video-saved')).toContainText('SE session 1.mp4');
    await expect(page.getByTestId('sem-tx-text-none')).toBeVisible();
    await page.getByTestId('sem-tx-replace').click();
    await expect(page.getByTestId('sem-tx-video-input')).toHaveValue(SCL);
    await page.getByTestId('sem-tx-input').fill(TRANSCRIPT('kavya'));
    await page.getByTestId('sem-tx-save').click();                         // link unchanged → no confirm
    await expect(row(page, P.kavya).getByTestId('sem-row-tx-yes')).toBeVisible({ timeout: 20_000 });
    expect((await atcDoc(`${COLL}/${ID.e3}`))?.video_url_shared).toBe(SCL);   // link kept
  });

  test('SEM-11 a healthy load shows no error banner; the transcript dialog shows no error before a save', async ({ page }) => {
    await seedEpisodes();
    await openLoaded(page, 4);
    await expect(page.getByTestId('sem-load-error')).toHaveCount(0);
    await expect(page.getByTestId('sem-progress')).toHaveCount(0);
    await row(page, P.anika).getByTestId('sem-row-paste').click();
    await expect(page.getByTestId('sem-tx-error')).toHaveCount(0);
    await page.getByTestId('sem-tx-cancel').click();
  });

  // ---- SEM-13..19: Mapped videos column · queue ↔ event map · saved SE video links -------------------------
  /** Open with the video world and wait until the videos AND the queue ↔ event map are in (Anika's ★ needs both). */
  async function openWorld(page: Page) {
    await openLoaded(page, 4);
    await expect(row(page, P.anika).getByTestId('sem-row-se-match')).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId('sem-open-event-map')).toBeEnabled();
  }

  test('SEM-13 Mapped videos column: pre-filled map → ★ match, multi, blank-link and none rows; opening writes nothing', async ({ page }) => {
    await seedEpisodes();
    await seedVideoWorld();                                                   // no saved map → pre-filled from queue creation
    await openWorld(page);
    await expect(page.getByTestId('sem-row-pv-loading')).toHaveCount(0);
    await expect(page.getByTestId('sem-row-pv-error')).toHaveCount(0);
    await expect(page.getByTestId('sem-event-map-unsaved')).toBeVisible();

    const anika = row(page, P.anika);
    await expect(anika.getByTestId('sem-row-pv')).toContainText(VT.a1);
    await expect(anika.getByTestId('sem-row-pv-item')).toHaveCount(3);      // the deleted video is not listed
    await expect(anika).not.toContainText('SEM deleted video');
    await expect(anika.getByTestId('sem-row-se-multi')).toHaveCount(0);
    const a1 = pvItem(anika, VT.a1);
    await expect(anika.getByTestId('sem-row-pv-item').first()).toContainText(VT.a1);   // ★ match listed first
    await expect(a1.getByTestId('sem-row-pv-se')).toBeVisible();
    await expect(pvItem(anika, VT.a3).getByTestId('sem-row-pv-se')).toHaveCount(0);
    await expect(a1.getByTestId('sem-row-pv-date')).toHaveText('2025-10-15');
    await expect(a1.getByTestId('sem-row-pv-type')).toHaveText('SE');
    await expect(a1.getByTestId('sem-row-pv-title')).toHaveAttribute('href', VURL.a1);
    await expect(a1.getByTestId('sem-row-pv-event')).toHaveText(EVN.prep);
    await expect(pvItem(anika, VT.a3).getByTestId('sem-row-pv-event')).toHaveCount(0);
    await expect(anika.getByTestId('sem-row-saved')).toBeVisible();
    await expect(anika.getByTestId('sem-row-saved-label')).toContainText('no link');
    await expect(anika.getByTestId('sem-row-saved-link')).toHaveCount(0);
    await expect(anika.getByTestId('sem-row-pv-saved')).toHaveCount(0);
    await expect(anika.getByTestId('sem-row-pv-add')).toHaveCount(3);
    await expect(anika.getByTestId('sem-row-clear-video')).toHaveText('Mark no video');
    await expect(anika.getByTestId('sem-row-back-auto')).toHaveCount(0);
    await expect(anika.getByTestId('sem-row-stale')).toBeVisible();

    await expect(row(page, P.rohan).getByTestId('sem-row-se-multi')).toContainText('2 videos');
    const kavya = row(page, P.kavya);
    await expect(kavya.getByTestId('sem-row-se-none')).toBeVisible();
    await expect(kavya.getByTestId('sem-row-se-nolink')).toContainText('1 video on a mapped event has no link');
    await expect(pvItem(kavya, VT.k1).getByTestId('sem-row-pv-title-nolink')).toBeVisible();
    await expect(pvItem(kavya, VT.k1).getByTestId('sem-row-pv-title')).toHaveCount(0);
    await expect(pvItem(kavya, VT.k1).getByTestId('sem-row-pv-date')).toHaveText('—');
    await expect(pvItem(kavya, VT.k1).getByTestId('sem-row-pv-add')).toHaveCount(0);   // nothing to add without a link
    await expect(kavya.getByTestId('sem-row-stale')).toHaveCount(0);
    await expect(row(page, P.dev).getByTestId('sem-row-pv-none')).toBeVisible();
    await expect(row(page, P.dev).getByTestId('sem-row-se-none')).toBeVisible();
    await expect(page.getByTestId('sem-row-se-unmapped')).toHaveCount(0);

    await expect(page.getByTestId('sem-sync-banner')).toBeVisible();
    await expect(page.getByTestId('sem-sync-stale')).toHaveText('2');
    await expect(page.getByTestId('sem-sync-conflict')).toHaveCount(0);
    await pickOptions(page, page.getByTestId('sem-filter-video'), ['Out of date'], false);
    await expect(page.getByTestId('sem-count')).toContainText('2 / 4');
    await expect(row(page, P.kavya)).toHaveCount(0);

    // opening the screen writes nothing
    expect(await mapDoc()).toBeNull();
    expect(await atcDoc(`${COLL}/${ID.e1}`)).not.toHaveProperty('video_url');
  });

  test('SEM-14 Apply saves every matched link as auto (2 links for Rohan, the non-Dropbox one flagged); filters follow', async ({ page }) => {
    await seedEpisodes();
    await seedVideoWorld(SEEDED_MAP());
    await openWorld(page);
    await expect(page.getByTestId('sem-event-map-unsaved')).toHaveCount(0);   // map saved
    await page.getByTestId('sem-sync-apply').click();
    await expect(page.getByTestId('sem-sync-banner')).toHaveCount(0, { timeout: 30_000 });
    await expect(page.getByTestId('sem-sync-busy')).toHaveCount(0);

    const anika = row(page, P.anika);
    await expect(anika.getByTestId('sem-row-saved-label')).toContainText('auto');
    await expect(anika.getByTestId('sem-row-saved-link')).toHaveCount(1);
    await expect(anika.getByTestId('sem-row-saved-link-open')).toContainText(VT.a1);
    await expect(anika.getByTestId('sem-row-saved-link-open')).toHaveAttribute('href', /^https:\/\/dl\.dropboxusercontent\.com\/scl\/fi\/semA1\//);
    await expect(pvItem(anika, VT.a1).getByTestId('sem-row-pv-saved')).toBeVisible();
    await expect(pvItem(anika, VT.a1).getByTestId('sem-row-pv-add')).toHaveCount(0);
    await expect(anika.getByTestId('sem-row-video-yes')).toBeVisible();
    await expect(anika.getByTestId('sem-row-clear-video')).toHaveText('Clear link');
    await expect(anika.getByTestId('sem-row-saved-notdropbox')).toHaveCount(0);

    const rohan = row(page, P.rohan);
    await expect(rohan.getByTestId('sem-row-saved-label')).toContainText('(2 links)');
    await expect(rohan.getByTestId('sem-row-saved-link').first()).toContainText(VT.r2);   // newest recorded first
    await expect(rohan.getByTestId('sem-row-saved-notdropbox')).toHaveCount(1);
    await expect(rohan.getByTestId('sem-row-saved-link').nth(1).getByTestId('sem-row-saved-notdropbox')).toBeVisible();
    await expect(rohan.getByTestId('sem-row-clear-video')).toHaveText('Clear all');

    const d = await waitFor(async () => { const x = await atcDoc(`${COLL}/${ID.e2}`); return x?.video_links ? x : null; }, 'rohan links');
    expect(d.video_source).toBe('auto');
    expect(d.video_links.map((l: any) => l.pvid)).toEqual([PV.r2, PV.r1]);
    expect(d.video_links[1]).toMatchObject({ shared: VURL.r1, url: VURL.r1, linkok: false });
    expect(d.video_url).toMatch(/^https:\/\/dl\.dropboxusercontent\.com\/scl\/fi\/semR2\//);   // mirrors the first link
    expect(d.video_matchkey).toBe(keyOf(PV.r1, PV.r2));
    expect(await atcDoc(`${COLL}/${ID.e3}`)).not.toHaveProperty('video_links');               // Kavya: no match, untouched

    await pickOptions(page, page.getByTestId('sem-filter-video'), ['Auto'], false);
    await expect(page.getByTestId('sem-count')).toContainText('2 / 4');
    await pickOptions(page, page.getByTestId('sem-filter-video'), ['Multiple links'], false);
    await expect(page.getByTestId('sem-count')).toContainText('1 / 4');
    await expect(page.getByTestId('sem-row')).toContainText(P.rohan);
    await pickOptions(page, page.getByTestId('sem-filter-video'), [exact('✘ Missing')], false);
    await expect(page.getByTestId('sem-count')).toContainText('2 / 4');
    await expect(row(page, P.anika)).toHaveCount(0);
  });

  test('SEM-15 event map dialog: pre-fill, flags, search all events, Cancel writes nothing, Save maps + saves links', async ({ page }) => {
    await seedEpisodes();
    await seedVideoWorld();
    await openWorld(page);
    await page.getByTestId('sem-open-event-map').click();
    await expect(page.getByTestId('sem-em-prefilled')).toBeVisible();
    await expect(page.getByTestId('sem-em-queue')).toHaveCount(2);
    await expect(page.getByTestId('sem-em-queue').first()).toContainText(SEM.queueName);   // ordered by queue start
    await expect(page.getByTestId('sem-em-queue').nth(1)).toContainText(SEM.queue2Name);
    await expect(page.getByTestId('sem-em-count')).toContainText('2 / 4');
    await expect(page.getByTestId('sem-em-error')).toHaveCount(0);

    const emRow = (name: string) => page.getByTestId('sem-em-row').filter({ has: page.getByTestId('sem-em-event-name').filter({ hasText: name }) });
    const prep = emRow(EVN.prep), diag = emRow(EVN.diag), extra = emRow(EVN.extra);
    await expect(emRow(EVN.far)).toHaveCount(0);                               // outside every window
    // pre-ticked from queue creation, marked as existing links
    await expect(prep.getByTestId('sem-em-cell').first().locator('input')).toBeChecked();
    await expect(diag.getByTestId('sem-em-cell').nth(1).locator('input')).toBeChecked();
    await expect(extra.getByTestId('sem-em-cell').first().locator('input')).not.toBeChecked();
    await expect(prep.getByTestId('sem-em-existing')).toHaveCount(1);
    await expect(diag.getByTestId('sem-em-existing')).toHaveCount(1);
    await expect(extra.getByTestId('sem-em-existing')).toHaveCount(0);
    // ⚑ after the queue's end (inside the margin) · ⚠ outside the window
    await expect(diag.getByTestId('sem-em-late')).toHaveCount(1);
    await expect(diag.getByTestId('sem-em-outside')).toHaveCount(1);
    await expect(extra.getByTestId('sem-em-late')).toHaveCount(1);
    await expect(extra.getByTestId('sem-em-outside')).toHaveCount(0);
    await expect(prep.getByTestId('sem-em-late')).toHaveCount(0);
    await expect(prep.getByTestId('sem-em-outside')).toHaveCount(1);

    // search looks through every event
    await page.getByTestId('sem-em-search').fill('Far Live 2024');
    await expect(page.getByTestId('sem-em-row')).toHaveCount(1);
    await expect(emRow(EVN.far).getByTestId('sem-em-outside')).toHaveCount(2);
    await page.getByTestId('sem-em-search').fill('zzz no such event');
    await expect(page.getByTestId('sem-em-none')).toBeVisible();
    await page.getByTestId('sem-em-search').fill('');
    await expect(page.getByTestId('sem-em-none')).toHaveCount(0);
    await page.getByTestId('sem-em-show-all').click();
    await expect(emRow(EVN.far)).toHaveCount(1);
    await page.getByTestId('sem-em-show-all').click();
    await expect(emRow(EVN.far)).toHaveCount(0);

    // the live count follows the ticks; Cancel saves nothing
    await diag.getByTestId('sem-em-cell').nth(1).click();
    await expect(page.getByTestId('sem-em-count')).toContainText('1 / 4');
    await page.getByTestId('sem-em-cancel').click();
    await expect(page.getByTestId('sem-em-save')).toHaveCount(0);
    expect(await mapDoc()).toBeNull();
    await expect(page.getByTestId('sem-event-map-unsaved')).toBeVisible();

    // tick Bonus Nov for Prep → Kavya now matches (and Anika gets a 2nd video); Save
    await page.getByTestId('sem-open-event-map').click();
    await expect(page.getByTestId('sem-em-count')).toContainText('2 / 4');    // the cancelled untick is gone
    await extra.getByTestId('sem-em-cell').first().click();
    await expect(page.getByTestId('sem-em-count')).toContainText('3 / 4');
    await page.getByTestId('sem-em-save').click();
    await expect(page.getByTestId('sem-em-save')).toHaveCount(0, { timeout: 30_000 });
    await expect(page.getByTestId('sem-event-map-unsaved')).toHaveCount(0);

    const m = await waitFor(mapDoc, 'map saved');
    expect([...m.queues[SEM.queue]].sort()).toEqual([EV.extra, EV.prep].sort());
    expect(m.queues[SEM.queue2]).toEqual([EV.diag]);
    expect(m.margindays).toBe(60);
    expect(m.updatedby?.name).toBeTruthy();
    // Save runs Apply: every auto/empty row gets its links (no manual rows → no approval dialog)
    await expect(row(page, P.kavya).getByTestId('sem-row-saved-label')).toContainText('auto', { timeout: 30_000 });
    await expect(row(page, P.anika).getByTestId('sem-row-saved-label')).toContainText('(2 links)');
    await expect(row(page, P.anika).getByTestId('sem-row-se-multi')).toContainText('2 videos');
    await expect(page.getByTestId('sem-va-row')).toHaveCount(0);
    await expect(page.getByTestId('sem-sync-banner')).toHaveCount(0);
    expect((await atcDoc(`${COLL}/${ID.e3}`))?.video_pvid).toBe(PV.k2);
  });

  test('SEM-16 manual changes confirm first: Cancel keeps the row; + add, ✕ remove, Clear link, Back to auto', async ({ page }) => {
    await seedEpisodes();
    await seedVideoWorld(SEEDED_MAP());
    await atcDb().collection(COLL).doc(ID.e1).set(A1_AUTO(), { merge: true });
    await openWorld(page);
    const anika = row(page, P.anika);
    await expect(anika.getByTestId('sem-row-stale')).toHaveCount(0);

    // + add → confirm dialog; Cancel changes nothing
    await pvItem(anika, VT.a3).getByTestId('sem-row-pv-add').click();
    await expect(page.getByTestId('sem-vc-participant')).toHaveText(P.anika);
    await expect(page.getByTestId('sem-vc-from')).toContainText(`${VT.a1} · 2025-10-15 · ${EVN.prep}`);
    await expect(page.getByTestId('sem-vc-from')).toContainText('(auto)');
    await expect(page.getByTestId('sem-vc-to')).toContainText(`${VT.a1}`);
    await expect(page.getByTestId('sem-vc-to')).toContainText(`+ ${VT.a3}`);
    await expect(page.getByTestId('sem-vc-to')).toContainText('(manual)');
    await expect(page.getByTestId('sem-vc-manual-note')).toBeVisible();
    await page.getByTestId('sem-vc-cancel').click();
    await expect(page.getByTestId('sem-vc-confirm')).toHaveCount(0);
    await expect(anika.getByTestId('sem-row-saved-link')).toHaveCount(1);
    expect((await atcDoc(`${COLL}/${ID.e1}`))?.video_links).toHaveLength(1);

    await pvItem(anika, VT.a3).getByTestId('sem-row-pv-add').click();
    await page.getByTestId('sem-vc-confirm').click();
    await expect(anika.getByTestId('sem-row-saved-label')).toContainText('(2 links)', { timeout: 20_000 });
    await expect(anika.getByTestId('sem-row-saved-label')).toContainText('manual');
    await expect(anika.getByTestId('sem-row-back-auto')).toBeVisible();
    await expect(anika.getByTestId('sem-row-conflict')).toHaveCount(0);         // decided against this match
    await pickOptions(page, page.getByTestId('sem-filter-video'), ['Manual'], false);
    await expect(page.getByTestId('sem-count')).toContainText('1 / 4');
    await page.getByTestId('sem-clear').click();

    // ✕ on the first link → the next one moves up
    await anika.getByTestId('sem-row-saved-remove').first().click();
    await page.getByTestId('sem-vc-confirm').click();
    await expect(anika.getByTestId('sem-row-saved-link')).toHaveCount(1, { timeout: 20_000 });
    await expect(anika.getByTestId('sem-row-saved-link-open')).toContainText(VT.a3);
    let d = await atcDoc(`${COLL}/${ID.e1}`);
    expect(d).toMatchObject({ video_source: 'manual', video_pvid: PV.a3, video_matchkey: PV.a1 });

    // Clear link → no link, still manual
    await anika.getByTestId('sem-row-clear-video').click();
    await expect(page.getByTestId('sem-vc-to')).toHaveText('no link (manual)');
    await page.getByTestId('sem-vc-confirm').click();
    await expect(anika.getByTestId('sem-row-video-no')).toBeVisible({ timeout: 20_000 });
    await expect(anika.getByTestId('sem-row-clear-video')).toHaveCount(0);
    await expect(page.getByTestId('sem-sync-conflict')).toHaveCount(0);        // a manual "no video" is not re-asked

    // Back to auto → the current match, auto again
    await anika.getByTestId('sem-row-back-auto').click();
    await expect(page.getByTestId('sem-vc-to')).toContainText('(auto)');
    await expect(page.getByTestId('sem-vc-manual-note')).toHaveCount(0);
    await page.getByTestId('sem-vc-confirm').click();
    await expect(anika.getByTestId('sem-row-back-auto')).toHaveCount(0, { timeout: 20_000 });
    d = await atcDoc(`${COLL}/${ID.e1}`);
    expect(d).toMatchObject({ video_source: 'auto', video_pvid: PV.a1 });
    expect(d.video_links).toHaveLength(1);
  });

  test('SEM-17 manual links the mapping would change: approval per participant; Cancel keeps all', async ({ page }) => {
    await seedEpisodes();
    await seedVideoWorld(SEEDED_MAP());
    const pasted = { pvid: null, url: SCL.replace('www.dropbox.com', 'dl.dropboxusercontent.com').replace('dl=0', 'dl=1'), shared: SCL,
      filename: 'SE session 1.mp4', eventid: null, linkok: true };
    const anikaManual = () => atcDb().collection(COLL).doc(ID.e1).set(linkFields([pasted], 'manual', 'an-older-match'), { merge: true });
    await anikaManual();
    // Rohan: a link saved before video_source existed → counts as manual
    await atcDb().collection(COLL).doc(ID.e2).set({ video_url: pasted.url, video_url_shared: SCL, video_filename: 'SE session 1.mp4' }, { merge: true });
    await openWorld(page);
    await expect(page.getByTestId('sem-sync-conflict')).toHaveText('2');
    await expect(page.getByTestId('sem-sync-stale')).toHaveText('0');
    await expect(row(page, P.anika).getByTestId('sem-row-conflict')).toBeVisible();
    await expect(row(page, P.rohan).getByTestId('sem-row-conflict')).toBeVisible();

    await page.getByTestId('sem-sync-apply').click();
    await expect(page.getByTestId('sem-va-row')).toHaveCount(2);
    await expect(page.getByTestId('sem-va-name').filter({ hasText: P.anika })).toBeVisible();
    await expect(page.getByTestId('sem-va-apply')).toContainText('Apply (0 changes)');   // default = keep manual
    await page.getByTestId('sem-va-use-all').click();
    await expect(page.getByTestId('sem-va-apply')).toContainText('Apply (2 changes)');
    await page.getByTestId('sem-va-keep-all').click();
    await expect(page.getByTestId('sem-va-apply')).toContainText('Apply (0 changes)');
    await page.getByTestId('sem-va-row').filter({ hasText: P.anika }).getByTestId('sem-va-use').click();
    await page.getByTestId('sem-va-row').filter({ hasText: P.rohan }).getByTestId('sem-va-keep').click();
    await expect(page.getByTestId('sem-va-apply')).toContainText('Apply (1 change)');
    await page.getByTestId('sem-va-apply').click();
    await expect(page.getByTestId('sem-va-row')).toHaveCount(0);
    await expect(page.getByTestId('sem-sync-banner')).toHaveCount(0, { timeout: 30_000 });

    const a = await waitFor(async () => { const x = await atcDoc(`${COLL}/${ID.e1}`); return x?.video_source === 'auto' ? x : null; }, 'anika → auto');
    expect(a.video_pvid).toBe(PV.a1);
    const r = await atcDoc(`${COLL}/${ID.e2}`);
    expect(r.video_url_shared).toBe(SCL);                                        // kept
    expect(r.video_matchkey).toBe(keyOf(PV.r1, PV.r2));                          // …and not asked again for this match
    await expect(row(page, P.rohan).getByTestId('sem-row-conflict')).toHaveCount(0);

    // Cancel = keep every manual link (remembered against the current match)
    await anikaManual();
    await page.getByTestId('sem-load').click();
    await expect(page.getByTestId('sem-sync-conflict')).toHaveText('1', { timeout: 60_000 });
    await page.getByTestId('sem-sync-apply').click();
    await expect(page.getByTestId('sem-va-row')).toHaveCount(1);
    await page.getByTestId('sem-va-cancel').click();
    await expect(page.getByTestId('sem-va-row')).toHaveCount(0);
    await expect(page.getByTestId('sem-sync-banner')).toHaveCount(0, { timeout: 30_000 });
    const a2 = await waitFor(async () => { const x = await atcDoc(`${COLL}/${ID.e1}`); return x?.video_matchkey === PV.a1 ? x : null; }, 'anika kept');
    expect(a2).toMatchObject({ video_source: 'manual', video_url_shared: SCL });
  });

  test('SEM-18 transcript dialog: an unchanged auto link is not re-written (no confirm), even when it is not Dropbox', async ({ page }) => {
    await seedEpisodes();
    await seedVideoWorld(SEEDED_MAP());
    await atcDb().collection(COLL).doc(ID.e1).set(A1_AUTO(), { merge: true });
    const drive = { pvid: PV.r1, url: VURL.r1, shared: VURL.r1, filename: VT.r1, eventid: EV.diag, linkok: false };
    await atcDb().collection(COLL).doc(ID.e2).set(linkFields([drive], 'auto', PV.r1), { merge: true });
    await openWorld(page);

    await row(page, P.anika).getByTestId('sem-row-view-tx').click();
    await page.getByTestId('sem-tx-replace').click();
    await expect(page.getByTestId('sem-tx-video-unchanged')).toBeVisible();
    await expect(page.getByTestId('sem-tx-video-ok')).toHaveCount(0);
    await page.getByTestId('sem-tx-input').fill(TRANSCRIPT('anika'));
    await page.getByTestId('sem-tx-save').click();
    await expect(row(page, P.anika).getByTestId('sem-row-tx-yes')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('sem-vc-confirm')).toHaveCount(0);
    const a = await atcDoc(`${COLL}/${ID.e1}`);
    expect(a).toMatchObject({ video_source: 'auto', video_pvid: PV.a1, transcript_text: TRANSCRIPT('anika') });

    await row(page, P.rohan).getByTestId('sem-row-view-tx').click();
    await page.getByTestId('sem-tx-replace').click();
    await expect(page.getByTestId('sem-tx-video-input')).toHaveValue(VURL.r1);
    await expect(page.getByTestId('sem-tx-video-unchanged')).toBeVisible();
    await expect(page.getByTestId('sem-tx-video-error')).toHaveCount(0);           // a non-Dropbox auto link doesn't block Save
    await page.getByTestId('sem-tx-input').fill(TRANSCRIPT('rohan'));
    await expect(page.getByTestId('sem-tx-save')).toBeEnabled();
    await page.getByTestId('sem-tx-save').click();
    await expect(row(page, P.rohan).getByTestId('sem-row-tx-yes')).toBeVisible({ timeout: 20_000 });
    expect(await atcDoc(`${COLL}/${ID.e2}`)).toMatchObject({ video_source: 'auto', video_pvid: PV.r1 });
  });

  test('SEM-19 a queue with no events mapped says so — and offers no "no SE video" hint', async ({ page }) => {
    await seedEpisodes();
    await seedVideoWorld({ [SEM.queue]: [EV.prep], [SEM.queue2]: [] });
    await openWorld(page);
    await expect(row(page, P.rohan).getByTestId('sem-row-se-unmapped')).toBeVisible();
    await expect(row(page, P.dev).getByTestId('sem-row-se-unmapped')).toBeVisible();
    await expect(row(page, P.rohan).getByTestId('sem-row-se-none')).toHaveCount(0);
    await expect(row(page, P.rohan).getByTestId('sem-row-se-match')).toHaveCount(0);
    await expect(row(page, P.anika).getByTestId('sem-row-se-unmapped')).toHaveCount(0);   // negative control
    await expect(page.getByTestId('sem-sync-stale')).toHaveText('1');                     // Anika only
    await expect(page.getByTestId('sem-row-pv-error')).toHaveCount(0);
  });
});
