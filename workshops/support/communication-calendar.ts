// The world of communication-calendar.spec.ts (CMC, 2026-12-21). EMULATOR / test project only (the shared admin init).
//
// All days are in NEXT month: never past, always there, one click from the month the screen opens on.
// A message is { title, text }; title '' = not named (the dialog shows "Message N").
//   5th   FULL     four categories (Notification with two messages, the second one named) → three listed, "+1 more"
//   6th   ONE      Wati only, with an unmanaged field
//   8th   EMPTY    nothing: the Add target
//   10th  REPEAT   Wati twice (evening written first, then morning) and a Notification without a time → listed by time
//   12th  RETIRED  a category id that is no longer in the list → "Removed category"
//   14th  BLANK    a doc with no messages (negative control: the day stays empty)
// The month after: OTHER (negative control: never in next month's cells).
// classify/communicationcategories is a FIXED id: snapshotted before the seed and put back exactly after.
// The app's own docs carry no run tag, so the teardown removes every doc on this world's days.
import { db as adminDb } from '../../queue/support/firestore-admin';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { initAdminAuto } = require('../../lib/seed-common');

const RUN = process.env.WSHOP_RUNID || 'wshop';
const db = (): any => { initAdminAuto(); return adminDb(); };
const COL = 'workshopcommunicationcalendar';
const DOC = 'communicationcategories';

export const cmcCat = {
  N: { id: `${RUN}_cmc_n`, name: `CMC Push ${RUN}` },
  W: { id: `${RUN}_cmc_w`, name: `CMC Whats ${RUN}` },
  E: { id: `${RUN}_cmc_e`, name: `CMC Mail ${RUN}` },
  C: { id: `${RUN}_cmc_c`, name: `CMC Group ${RUN}` },
};
export const cmcRetired = `${RUN}_cmc_retired`;
export const cmcDayNo = { FULL: 5, ONE: 6, EMPTY: 8, REPEAT: 10, RETIRED: 12, BLANK: 14 } as const;
export const cmcText = {
  N1: 'Prerequisites are open', N2: 'Ten minutes today', W: 'Hi there\nStart here', E: 'Subject: Open now\n\nHello', C: 'Share it in the group',
  N2NAME: 'Evening reminder', ONE: 'Only one here', RETIRED: 'From an old category', AM: 'Morning one', PM: 'Evening one', NOTIME: 'Some time today', OTHER: 'Another month',
};

/** Titles of two seeded workshops (seed-workshops.js: wsIds.W_ACTIVE, W_DASH). */
export const cmcWs = { ACTIVE: `Active Workshop ${RUN}`, DASH: `Dashboard Workshop ${RUN}` };

export interface CmcMessage { title: string; text: string; }
export const cmcMsg = (text: string, title = ''): CmcMessage => ({ title, text });

const pad = (n: number) => String(n).padStart(2, '0');
/** `YYYY-MM-DD` of day `n`, `plus` months after `today`'s month. */
export function cmcKey(today: string, n: number, plus = 1): string {
  const d = new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1 + plus, n));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}
/** The day `n` days after (before) `today`; -1..1 are wiped with this world. */
export const cmcNear = (today: string, n: number): string => cmcKey(today, +today.slice(8) + n, 0);
export const cmcId = (date: string, category: string): string => `${date}_${category}`;

let before: { data: Record<string, any> | null } | null = null;
let days: string[] = [];

export async function seedCmc(today: string, opts: { categories: boolean }): Promise<void> {
  const cats = db().collection('classify').doc(DOC);
  const snap = await cats.get();
  before = { data: snap.exists ? snap.data() : null };
  days = [cmcNear(today, -1), today, cmcNear(today, 1), ...Object.values(cmcDayNo).map(n => cmcKey(today, n)), cmcKey(today, 5, 2)];
  await wipeDays();
  if (!opts.categories) { await cats.delete(); return; }
  await cats.set({ categories: [{ ...cmcCat.N, note: 'keep me' }, cmcCat.W, cmcCat.E, cmcCat.C], legacyfield: 'keep', testrunid: RUN, _testdata: true });
  const put = (date: string, category: string, messages: CmcMessage[], more = {}) =>
    db().collection(COL).doc(cmcId(date, category)).set({ date, category, messages, testrunid: RUN, _testdata: true, ...more });
  const D = (k: keyof typeof cmcDayNo) => cmcKey(today, cmcDayNo[k]);
  await Promise.all([
    put(D('FULL'), cmcCat.E.id, [cmcMsg(cmcText.E)]), put(D('FULL'), cmcCat.C.id, [cmcMsg(cmcText.C)]),
    put(D('FULL'), cmcCat.N.id, [cmcMsg(cmcText.N1), cmcMsg(cmcText.N2, cmcText.N2NAME)]), put(D('FULL'), cmcCat.W.id, [cmcMsg(cmcText.W)]),
    put(D('ONE'), cmcCat.W.id, [cmcMsg(cmcText.ONE)], { legacyfield: 'keep' }),
    cmcBlockBehind(D('REPEAT'), cmcCat.W.id, 'pm', { time: '18:05', order: 0, messages: [cmcMsg(cmcText.PM)] }),
    cmcBlockBehind(D('REPEAT'), cmcCat.W.id, 'am', { time: '09:30', order: 1, messages: [cmcMsg(cmcText.AM)] }),
    put(D('REPEAT'), cmcCat.N.id, [cmcMsg(cmcText.NOTIME)]),
    put(D('RETIRED'), cmcRetired, [cmcMsg(cmcText.RETIRED)]),
    put(D('BLANK'), cmcCat.N.id, []),
    put(cmcKey(today, 5, 2), cmcCat.N.id, [cmcMsg(cmcText.OTHER)]),
  ]);
}

async function wipeDays(): Promise<void> {
  const s = await db().collection(COL).where('date', 'in', [...new Set(days)]).get();
  await Promise.all(s.docs.map((d: any) => d.ref.delete()));
}

export async function clearCmc(): Promise<void> {
  if (!before) return;
  await wipeDays();
  const cats = db().collection('classify').doc(DOC);
  if (before.data) await cats.set(before.data); else await cats.delete();
  before = null;
}

/** Every stored block of a day, by time ('' last), for days where a category repeats; `at` = its last write. */
export async function cmcBlocks(date: string): Promise<Array<{ id: string; data: Record<string, any>; at: string }>> {
  const s = await db().collection(COL).where('date', '==', date).get();
  return s.docs.map((d: any) => ({ id: d.id, data: d.data(), at: `${d.updateTime.seconds}.${d.updateTime.nanoseconds}` }))
    .sort((a: any, b: any) => +!a.data.time - +!b.data.time || String(a.data.time).localeCompare(String(b.data.time)));
}
/** Every stored doc of a day by category id (days where no category repeats); `at` = its last write (to prove a doc was left alone). */
export async function cmcDay(date: string): Promise<Record<string, { data: Record<string, any>; at: string }>> {
  const s = await db().collection(COL).where('date', '==', date).get();
  return Object.fromEntries(s.docs.map((d: any) => [d.data().category, { data: { ...d.data(), id: d.id }, at: `${d.updateTime.seconds}.${d.updateTime.nanoseconds}` }]));
}
export async function cmcCategories(): Promise<Record<string, any> | null> {
  const s = await db().collection('classify').doc(DOC).get();
  return s.exists ? s.data() : null;
}
/** Another admin adds one more block of a category (`key` makes its id). */
export const cmcBlockBehind = (date: string, category: string, key: string, more: Record<string, any>): Promise<unknown> =>
  db().collection(COL).doc(`${cmcId(date, category)}_${key}`).set({ date, category, notes: '', time: '', order: 0, testrunid: RUN, _testdata: true, ...more });
/** Gives a block made by cmcBlockBehind its workshop. */
export const cmcSetWorkshop = (date: string, category: string, key: string, workshopid: string): Promise<unknown> =>
  db().collection(COL).doc(`${cmcId(date, category)}_${key}`).update({ workshopid });
/** Another admin, behind the open page's back. */
export const cmcSetBehind = (date: string, category: string, messages: CmcMessage[]): Promise<unknown> =>
  db().collection(COL).doc(cmcId(date, category)).set({ date, category, messages, testrunid: RUN, _testdata: true }, { merge: true });
/** Another admin takes a category out of the list. */
export async function cmcRemoveCategoryBehind(id: string): Promise<void> {
  const ref = db().collection('classify').doc(DOC);
  await ref.update({ categories: (await ref.get()).data().categories.filter((c: any) => c.id !== id) });
}
/** Three workshops with one title: two start dates and an evergreen one. Seed before the screen opens (it reads the list once). */
export const cmcTwin = { title: `CMC Twin ${RUN}`, NEW: `${RUN}_cmc_twin_new`, OLD: `${RUN}_cmc_twin_old`, EVER: `${RUN}_cmc_twin_ever` };
export async function seedCmcTwins(): Promise<void> {
  const put = (id: string, page: Record<string, any>, more = {}) =>
    db().collection('workshopconfiguration').doc(id).set({ docid: id, active: false, detailpage: { title: cmcTwin.title, ...page }, challenges: [], testrunid: RUN, _testdata: true, ...more });
  await Promise.all([                                                                // noon: the same day in every time zone CI may have
    put(cmcTwin.OLD, { workshopStartDate: new Date('2026-01-05T12:00:00Z') }),
    put(cmcTwin.NEW, { workshopStartDate: new Date('2026-03-09T12:00:00Z') }),
    put(cmcTwin.EVER, {}, { evergreenWorkshop: true }),
  ]);
}
export const clearCmcTwins = (): Promise<unknown> =>
  Promise.all([cmcTwin.NEW, cmcTwin.OLD, cmcTwin.EVER].map(id => db().collection('workshopconfiguration').doc(id).delete()));
export async function cmcAddCategoryBehind(row: Record<string, any>): Promise<void> {
  const ref = db().collection('classify').doc(DOC);
  await ref.update({ categories: [...((await ref.get()).data().categories), row] });
}
