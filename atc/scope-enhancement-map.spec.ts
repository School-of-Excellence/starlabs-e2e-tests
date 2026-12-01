// scope-enhancement-map.spec.ts — /scope-enhancement-atc-map (SEM-01..12), EMULATOR ONLY.
// Plan: specs/plans/2026-11-30-scope-enhancement-atc-map.md · app: src/app/ATC-Ops/scope-enhancement-map/
//
// Hook prefixes (one per component): `sem` — screen · `sem-import` — import dialog · `sem-fv` — forms dialog ·
// `sem-tx` — transcript dialog. Literal getByTestId only.
//
// The screen reads ONE collection, firestore-atc/atc_se_transcript (one doc per ATC episode). The episodes are
// not seeded: SEM-01/02 build the export files and drive the real Import dialog; every other case writes the
// same doc shape with the Admin SDK (seedEpisodes) so it does not depend on another case. Rows are found by
// participant NAME — the screen renders no document id (SEM-10 asserts that).
import { test, expect, Page, TestInfo, Locator } from '@playwright/test';
import * as fs from 'fs';
import {
  SEM, SEM_FORM_ID, RUN, installAtcGuards, assertNoRealDb, loginAsAtc, atcDb, atcDoc, waitFor, pickOptions, AtcGuard,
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
async function clearEpisodes() { await atcDb().recursiveDelete(atcDb().collection(COLL)); }
async function seedEpisodes(withLfl = true) {
  await clearEpisodes();
  for (const e of CORE_EPISODES) await atcDb().collection(COLL).doc(e.anchorAtcId).set(episodeDoc(e, CORE_META));
  if (withLfl) for (const e of LFL_EPISODES) await atcDb().collection(COLL).doc(e.anchorAtcId).set(episodeDoc(e, LFL_META));
}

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
    await expect(page.getByTestId('sem-tx-input')).toHaveValue(TRANSCRIPT('anika'));
    await page.getByTestId('sem-tx-video-input').fill('https://www.dropbox.com/s/zzz/take2.mov?dl=0');
    await page.getByTestId('sem-tx-save').click();
    await expect(row(page, P.anika).getByTestId('sem-row-video-yes')).toHaveAttribute('href', /\/s\/zzz\/take2\.mov/, { timeout: 20_000 });
    expect((await atcDoc(`${COLL}/${ID.e1}`))?.transcript_text).toBe(TRANSCRIPT('anika'));   // text unchanged

    await row(page, P.anika).getByTestId('sem-row-view-tx').click();
    await page.getByTestId('sem-tx-replace').click();
    await page.getByTestId('sem-tx-video-input').fill('');
    await page.getByTestId('sem-tx-save').click();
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
    await page.getByTestId('sem-tx-save').click();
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
});
