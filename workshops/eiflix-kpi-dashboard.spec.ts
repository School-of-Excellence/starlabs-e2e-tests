// eiflix-kpi-dashboard.spec.ts — marketing's EiFlix KPI dashboard (/eiflixkpidashboard, starlabs-angular 2026-12-07;
// plan specs/plans/2026-12-07-eiflix-kpi-dashboard.md, journal specs/journals/2026-12-07-eiflix-kpi-dashboard.md).
//
//   EKD-01  Today: every number card equals an INDEPENDENT oracle computed here from the emulator's own documents —
//           Sign-ups, First video within 24 h, Avg watch time per user (+ active users), Video completion — total and
//           Website | Android | iPhone | TV. The seeded app watcher whose only login is a WEBSITE login is "phone not
//           known" (negative control: a web login never names a phone). Top cities says Coming soon; Installs has
//           its number (store reports, 2026-12-08 — see EKD-06).
//   EKD-02  Last 7 days: Day-7 retention equals the oracle (a seeded sign-up 9 days ago who came back on day 8 counts,
//           one 10 days ago who did not come back does not). Top videos by watch time: the seeded top video is #1 with
//           the oracle's plays, viewers and watch time and a Website · Android · TV split. NEGATIVE CONTROLS: a
//           Breakthroughs session and a session with no platform — both with far more time than anything else — are
//           not listed. By completion: the 5-play video at 100% is listed, the 1-play video at 100% is not.
//   EKD-03  Each card loads on its own: while the watch-session read is held, the watch cards and Top videos show
//           their loading state and Sign-ups already shows its number.
//   EKD-04  A failed watch-session read: the watch cards and Top videos say so (Sign-ups still shows its number);
//           Try again re-reads, and once the read works the numbers come back.
//   EKD-05  An empty period: no sessions and no sign-ups → the cards say so instead of showing 0% or "NaN"; Refresh
//           reads again.
//   EKD-06  Installs (eiflixinstalls, written daily by the cloud function eiflixStoreInstalls from the Play / App Store
//           reports): each period is that many days ENDING ON THE LATEST DAY BOTH STORES REPORTED; total = Android
//           new users + iPhone first-time downloads; TV its own number; Website "—". Equals the oracle for Last 7
//           days, Today and Last 30 days. NEGATIVE CONTROLS: a doc for today (never counted), the two newest days
//           with only the App Store (the period must not end there), a day 40 back (outside Last 30 days).
//           Every card and Top videos has an (i) (2026-12-08): keyboard focus shows what it counts, Esc closes it.
//   EKD-07  Installs read fails → only the Installs card says so (Sign-ups keeps its number); Try again brings it
//           back. No store numbers at all → the card says so.
//
// Recon (starlabs-angular src/app/New-Workshop/eiflix-kpi-dashboard/): eiflix-kpi.engine.ts (the math), eiflix-kpi.data.ts
// (three REST runQuery reads: new_user_data.created, `content analytics`.logdate, loginlog.date — select masks, date
// ranges), eiflix-kpi-dashboard.component.{ts,html}. The oracle below re-implements the definitions from the plan in
// plain code; it never imports the app.
//
// THE WORLD (seeded per test, removed after): profiles `${RUN}_kpi_*` in new_user_data, `content analytics` sessions
// and loginlog rows, timed relative to now; eiflixinstalls days (doc id = the India date, as the cloud function
// writes them) relative to today in India. Hooks: `ekd-*` (eiflix-kpi-dashboard.component.html) — all new with this
// screen, so the hub-ahead guard (scripts/readiness/landed-specs.cjs) skips this file on app branches without it.
import { test, expect, Page, Route, Locator } from '@playwright/test';
import { installWshopStubs, loginAsWshopAdmin } from './support/wshop';
import { attachConsoleGuard, assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';
import { db } from '../queue/support/firestore-admin';

const RUN = process.env.WSHOP_RUNID || 'wshop';
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR, IST = 330 * MIN;
const P = {
  web: `${RUN}_kpi_web`, android: `${RUN}_kpi_and`, ios: `${RUN}_kpi_ios`, unknown: `${RUN}_kpi_unk`, tv: `${RUN}_kpi_tv`,
  back: `${RUN}_kpi_back`, gone: `${RUN}_kpi_gone`, old: `${RUN}_kpi_old`,
};
const V = {
  top: { id: `${RUN}_kpi_v_top`, name: `KPI Top Video ${RUN}` },
  done: { id: `${RUN}_kpi_v_done`, name: `KPI Done Video ${RUN}` },
  few: { id: `${RUN}_kpi_v_few`, name: `KPI One Play Video ${RUN}` },
  unk: { id: `${RUN}_kpi_v_unk`, name: `KPI Unknown Phone Video ${RUN}` },
  bt: { id: `${RUN}_kpi_v_bt`, name: `KPI Breakthroughs Video ${RUN}` },
  nop: { id: `${RUN}_kpi_v_nop`, name: `KPI No Platform Video ${RUN}` },
};
const SURFACES = ['web', 'android', 'ios', 'tv'] as const;
type Surface = typeof SURFACES[number];
type Bucket = Surface | 'unknown';
const LABEL: Record<Surface, string> = { web: 'Website', android: 'Android', ios: 'iPhone', tv: 'TV' };

// ─────────────────────────── the world ───────────────────────────

const written: Array<[string, string]> = [];
async function put(collection: string, id: string, data: Record<string, unknown>): Promise<void> {
  await (db() as any).collection(collection).doc(id).set({ ...data, testrunid: RUN, _testdata: true });
  written.push([collection, id]);
}
const dur = (s: number) => `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}.000000`;

async function seedWorld(): Promise<void> {
  const now = Date.now();
  const at = (ms: number) => new Date(now - ms);
  // Today's sign-ups (website, Android, iPhone), one 3 days ago (7-day period only), and the retention cohort.
  await put('new_user_data', P.web, { created: at(30 * MIN), platform_name: 'eiflixweb', name: `KPI Web ${RUN}` });
  await put('new_user_data', P.android, { created: at(40 * MIN), platform_name: 'eiflixandroid', name: `KPI Android ${RUN}` });
  await put('new_user_data', P.ios, { created: at(35 * MIN), platform_name: 'eiflixios', name: `KPI iPhone ${RUN}` });
  await put('new_user_data', P.old, { created: at(3 * DAY), platform_name: 'eiflixweb', name: `KPI Old ${RUN}` });
  await put('new_user_data', P.back, { created: at(9 * DAY), platform_name: 'eiflixweb', name: `KPI Back ${RUN}` });
  await put('new_user_data', P.gone, { created: at(10 * DAY), platform_name: 'eiflixandroid', name: `KPI Gone ${RUN}` });

  // App logins name the phone; a WEBSITE login (unknown's only one) must not.
  await put('loginlog', `${RUN}_kpi_l_and`, { app: 'EiFlix', device_os: 'Android 14', profileid: P.android, uid: P.android, date: at(1 * HOUR) });
  await put('loginlog', `${RUN}_kpi_l_ios`, { app: 'EiFlix', device_os: 'iOS 17.4', profileid: P.ios, uid: P.ios, date: at(1 * HOUR) });
  await put('loginlog', `${RUN}_kpi_l_unk`, { app: 'EiFlix Web', profileid: P.unknown, uid: P.unknown, date: at(1 * HOUR) });

  let n = 0;
  const session = (profileid: string, v: { id: string; name: string }, platform: string | null, seconds: number, playhead: number, runtime: number, ago: number) =>
    put('content analytics', `${RUN}_kpi_s${++n}`, {
      profileid, videoid: v.id, videoname: v.name, totaltimespend: seconds, lastwatchedtime: dur(playhead),
      totalruntime: runtime, ...(platform ? { platform_name: platform } : {}), logdate: at(ago), from: 'eiflixcontent',
    });
  await session(P.web, V.top, 'Eiflixweb', 200_000, 600, 3600, 20 * MIN);         // the top video, on the website
  await session(P.android, V.top, 'eiflixapp', 1_200, 3500, 3600, 15 * MIN);      // … on an Android phone (finished)
  await session(P.tv, V.top, 'Android TV', 900, 300, 3600, 25 * MIN);             // … on TV
  for (let i = 0; i < 5; i++) await session(P.ios, V.done, 'eiflixapp', 570, 570, 600, (11 + i) * MIN);   // 5 plays, all finished
  await session(P.web, V.few, 'Eiflixweb', 100, 100, 100, 18 * MIN);              // 1 play at 100%: not "top by completion"
  await session(P.unknown, V.unk, 'eiflixapp', 400, 100, 600, 22 * MIN);          // app watcher, phone not known
  await session(P.back, V.unk, 'Eiflixweb', 300, 100, 600, 1 * DAY);               // came back on day 8
  await session(P.web, V.bt, 'Breakthroughs', 900_000, 600, 600, 12 * MIN);       // NOT EiFlix
  await session(P.web, V.nop, null, 800_000, 600, 600, 13 * MIN);                 // no platform: NOT counted

  // Store installs, by India day (0 = today). Both stores up to 3 days back; the App Store alone for the 2 newest.
  for (const [back, android, ios, tv] of INSTALL_DAYS) {
    const date = istDate(now, back);
    const doc: Record<string, unknown> = { date };
    if (android !== null) doc['android'] = { newusers: android, installevents: android + 1, activedevices: 400 };
    if (ios !== null) doc['ios'] = { firsttimedownloads: ios, redownloads: 1, updates: 3, bycountry: { IN: ios } };
    if (tv !== null) doc['androidtv'] = { newusers: tv, installevents: tv };
    if (android !== null && ios !== null) doc['installs'] = android + ios;
    await put('eiflixinstalls', date, doc);
  }
}

/** [India days back, Android new users, iPhone first-time downloads, TV new users]; null = that store has not reported. */
const INSTALL_DAYS: Array<[number, number | null, number | null, number | null]> = [
  [0, 50, 50, 50],          // today: NEVER counted
  [1, null, 9, null],       // App Store only (Play reports ~4 days late): the period must not end here
  [2, null, 8, null],
  [3, 9, 2, 0], [4, 6, 4, 1], [5, 4, 4, 2], [6, 9, 8, 0], [7, 9, 8, 0], [8, 5, 6, 1], [9, 8, 7, 0],
  [12, 3, 2, 1],            // inside Last 30 days only
  [40, 500, 500, 500],      // read (40 days back) but outside Last 30 days: NOT counted
];
const istDate = (now: number, back: number) => new Date(istMidnight(now, back) + IST).toISOString().slice(0, 10);

async function removeWorld(): Promise<void> {
  for (const [c, id] of written.splice(0)) await (db() as any).collection(c).doc(id).delete().catch(() => undefined);
}

// ─────────────────────────── the oracle (independent of the app) ───────────────────────────

const istMidnight = (now: number, back: number) => {
  const d = new Date(now + IST);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - back) - IST;
};
const lower = (v: any) => (v ?? '').toString().trim().toLowerCase();
const ms = (v: any): number | null => (v && typeof v.toDate === 'function' ? v.toDate().getTime() : v instanceof Date ? v.getTime() : null);
const head = (s: any): number => {
  const m = /^(\d+):(\d{1,2}):(\d{1,2})(?:\.(\d+))?$/.exec((s ?? '').toString().trim());
  return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] + (m[4] ? Number('0.' + m[4]) : 0) : typeof s === 'number' ? s : 0;
};
function signupSurface(v: any): Surface | null {
  const s = lower(v);
  return s === 'eiflixweb' ? 'web' : s === 'eiflixandroid' ? 'android' : s === 'eiflixios' ? 'ios' : s.includes('tv') ? 'tv' : null;
}
function watchKind(v: any): 'web' | 'app' | 'tv' | null {
  const s = lower(v);
  return s === 'eiflixweb' ? 'web' : s === 'eiflixapp' ? 'app' : /\btv\b/.test(s) ? 'tv' : null;
}
const fmtCount = (n: number) => Math.round(n).toLocaleString('en-IN');
const fmtPct = (p: number | null) => (p === null ? '—' : p.toFixed(1).replace(/\.0$/, '') + '%');
const fmtMin = (s: number | null) => {
  if (s === null) return '—';
  const m = Math.round(s / 60);
  if (m < 600) return `${m} min`;
  return m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${Math.floor(m / 60)} h`;
};
const fmtHours = (s: number) => (s < 3600 ? `${Math.round(s / 60)} min` : `${fmtCount(s / 3600)} h`);
const pct = (a: number, b: number) => (b ? (a / b) * 100 : null);

async function oracle(period: 'today' | '7d', now = Date.now()) {
  const start = istMidnight(now, period === 'today' ? 0 : 6);
  const watchFrom = istMidnight(now, 29), signupFrom = watchFrom - 7 * DAY;
  const fs = db() as any;
  const [su, ca, ll] = await Promise.all([
    fs.collection('new_user_data').where('created', '>=', new Date(signupFrom)).get(),
    fs.collection('content analytics').where('logdate', '>=', new Date(watchFrom)).get(),
    fs.collection('loginlog').where('date', '>=', new Date(watchFrom)).get(),
  ]);
  const signups = su.docs.map((d: any) => ({ id: d.id, t: ms(d.get('created')), s: signupSurface(d.get('platform_name')) })).filter((x: any) => x.t !== null && x.t <= now);
  const phone = new Map<string, { t: number; os: 'android' | 'ios' }>();
  for (const d of ll.docs) {
    const x = d.data();
    if (lower(x.app) !== 'eiflix' || x.eiflixweb === true || !x.profileid) continue;
    const os = lower(x.device_os).includes('android') ? 'android' : /ios|iphone|ipad/.test(lower(x.device_os)) ? 'ios' : null;
    const t = ms(x.date);
    if (!os || t === null) continue;
    const prev = phone.get(x.profileid);
    if (!prev || t > prev.t) phone.set(x.profileid, { t, os });
  }
  const watches = ca.docs.map((d: any) => {
    const x = d.data();
    const kind = watchKind(x.platform_name), t = ms(x.logdate);
    if (!kind || t === null) return null;
    const pid = (x.profileid ?? '').toString().trim();
    const bucket: Bucket = kind === 'web' ? 'web' : kind === 'tv' ? 'tv' : phone.get(pid)?.os ?? 'unknown';
    return { pid, vid: (x.videoid ?? '').toString(), name: (x.videoname ?? '').toString(), sec: Number(x.totaltimespend) || 0,
      head: head(x.lastwatchedtime), run: Number(x.totalruntime) || 0, t, bucket };
  }).filter(Boolean) as any[];
  const inP = (t: number) => t >= start && t <= now;

  const cohort = signups.filter((s: any) => inP(s.t));
  const signupsBy = (sel: any[]) => {
    const by: Record<string, number> = { web: 0, android: 0, ios: 0, tv: 0, unknown: 0 };
    sel.forEach(s => by[s.s ?? 'unknown']++);
    return by;
  };
  const played = watches.filter(w => w.pid && w.sec > 0);
  const firstBy: Record<string, [number, number]> = { web: [0, 0], android: [0, 0], ios: [0, 0], tv: [0, 0], unknown: [0, 0] };
  let fNum = 0;
  for (const s of cohort) {
    const hit = played.some(w => w.pid === s.id && w.t >= s.t - 5 * MIN && w.t <= s.t + DAY);
    firstBy[s.s ?? 'unknown'][1]++;
    if (hit) { fNum++; firstBy[s.s ?? 'unknown'][0]++; }
  }
  const watchIn = played.filter(w => inP(w.t));
  const users = new Set(watchIn.map(w => w.pid));
  const secs = watchIn.reduce((a, w) => a + w.sec, 0);
  const perUsers: Record<string, Set<string>> = {}, perSecs: Record<string, number> = {};
  for (const w of watchIn) { (perUsers[w.bucket] ||= new Set()).add(w.pid); perSecs[w.bucket] = (perSecs[w.bucket] || 0) + w.sec; }
  const plays = watches.filter(w => w.sec > 0 && w.run > 0 && inP(w.t));
  const doneBy: Record<string, [number, number]> = { web: [0, 0], android: [0, 0], ios: [0, 0], tv: [0, 0], unknown: [0, 0] };
  for (const w of plays) { doneBy[w.bucket][1]++; if (w.head / w.run >= 0.9) doneBy[w.bucket][0]++; }
  const done = plays.filter(w => w.head / w.run >= 0.9).length;

  const cStart = start - 7 * DAY, cEnd = now - 7 * DAY;
  const rCohort = signups.filter((s: any) => s.t >= cStart && s.t <= cEnd);
  const retBy: Record<string, [number, number]> = { web: [0, 0], android: [0, 0], ios: [0, 0], tv: [0, 0], unknown: [0, 0] };
  let rNum = 0;
  for (const s of rCohort) {
    const back = played.some(w => w.pid === s.id && w.t >= s.t + 7 * DAY && w.t < s.t + 14 * DAY);
    retBy[s.s ?? 'unknown'][1]++;
    if (back) { rNum++; retBy[s.s ?? 'unknown'][0]++; }
  }
  const video = (vid: string) => {
    const rows = watches.filter(w => w.vid === vid && w.sec > 0 && inP(w.t));
    const measured = rows.filter(w => w.run > 0);
    return { seconds: rows.reduce((a, w) => a + w.sec, 0), plays: rows.length, viewers: new Set(rows.filter(w => w.pid).map(w => w.pid)).size,
      completion: pct(measured.filter(w => w.head / w.run >= 0.9).length, measured.length) };
  };
  return {
    signups: { total: fmtCount(cohort.length), split: Object.fromEntries(SURFACES.map(s => [s, fmtCount(signupsBy(cohort)[s])])) },
    first: cohort.length ? { total: fmtPct(pct(fNum, cohort.length)), split: Object.fromEntries(SURFACES.map(s => [s, firstBy[s][1] ? fmtPct(pct(firstBy[s][0], firstBy[s][1])) : '—'])) } : null,
    avg: users.size ? {
      total: fmtMin(secs / users.size), users: fmtCount(users.size), unknownUsers: perUsers['unknown']?.size || 0,
      split: Object.fromEntries(SURFACES.map(s => [s, perUsers[s]?.size ? `${fmtMin(perSecs[s] / perUsers[s].size)} · ${fmtCount(perUsers[s].size)} users` : '—'])),
    } : null,
    completion: plays.length ? { total: fmtPct(pct(done, plays.length)), plays: fmtCount(plays.length), split: Object.fromEntries(SURFACES.map(s => [s, doneBy[s][1] ? fmtPct(pct(doneBy[s][0], doneBy[s][1])) : '—'])) } : null,
    retention: rCohort.length ? { total: fmtPct(pct(rNum, rCohort.length)), of: `${fmtCount(rNum)} of ${fmtCount(rCohort.length)}`, split: Object.fromEntries(SURFACES.map(s => [s, retBy[s][1] ? fmtPct(pct(retBy[s][0], retBy[s][1])) : '—'])) } : null,
    video: (vid: string) => { const v = video(vid); return { ...v, watch: fmtHours(v.seconds), completionText: fmtPct(v.completion) }; },
  };
}

/** Installs oracle: N days ending on the newest day (before today) that has BOTH stores; TV apart. */
function installsOracle(period: 'today' | '7d' | '30d') {
  const now = Date.now();
  const days = INSTALL_DAYS.map(([back, a, i, t]) => ({ back, a, i, t }));
  const latest = Math.min(...days.filter(d => d.back > 0 && d.a !== null && d.i !== null).map(d => d.back));
  const len = period === 'today' ? 1 : period === '7d' ? 7 : 30;
  const inside = days.filter(d => d.back >= latest && d.back < latest + len);
  const sum = (f: (d: typeof days[number]) => number | null) => inside.reduce((n, d) => n + (f(d) ?? 0), 0);
  const android = sum(d => d.a), ios = sum(d => d.i), tv = sum(d => d.t);
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const fmt = (back: number) => { const d = istDate(now, back); return `${+d.slice(8, 10)} ${MON[+d.slice(5, 7) - 1]}`; };
  const from = latest + len - 1;
  const range = len === 1 ? fmt(latest) : `${fmt(from)} – ${fmt(latest)}`;   // same year: true for these offsets except around 1 Jan
  return { total: fmtCount(android + ios), android: fmtCount(android), ios: fmtCount(ios), tv: fmtCount(tv), range, crossesYear: istDate(now, from).slice(0, 4) !== istDate(now, latest).slice(0, 4) };
}

// ─────────────────────────── page helpers ───────────────────────────

const flat = (s: string | null) => (s ?? '').replace(/\s+/g, ' ').trim();
const splitValue = (c: Locator, s: Surface) => c.getByTestId('ekd-split-cell').filter({ hasText: LABEL[s] }).getByTestId('ekd-split-value');
const totalOf = async (c: Locator) => flat(await c.getByTestId('ekd-total').textContent()).replace(/\s/g, '');

async function openKpis(page: Page): Promise<void> {
  await loginAsWshopAdmin(page);
  await page.goto('/eiflixkpidashboard', { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('ekd-page'), 'the KPI dashboard opens for someone the route config allows').toBeVisible({ timeout: 60_000 });
}
async function waitReady(page: Page): Promise<void> {
  await expect(page.getByTestId('ekd-card-signups').getByTestId('ekd-total'), 'sign-ups has its number').toBeVisible({ timeout: 90_000 });
  await expect(page.getByTestId('ekd-card-avgwatch').getByTestId('ekd-total'), 'avg watch has its number').toBeVisible({ timeout: 90_000 });
  await expect(page.getByTestId('ekd-card-completion').getByTestId('ekd-total'), 'completion has its number').toBeVisible({ timeout: 90_000 });
}

/** runQuery requests by collection: hold them, fail them or answer them empty. */
const collectionOf = (route: Route): string => {
  try { return JSON.parse(route.request().postData() || '{}')?.structuredQuery?.from?.[0]?.collectionId || ''; } catch { return ''; }
};
async function interceptRunQuery(page: Page, collection: string, mode: 'hold' | 'fail' | 'empty') {
  let open!: () => void;
  const gate = new Promise<void>(r => { open = r; });
  let seen = 0;
  const pattern = '**/documents:runQuery**';
  const handler = async (route: Route) => {
    if (route.request().method() !== 'POST' || collectionOf(route) !== collection) return route.fallback();
    seen++;
    if (mode === 'fail') return route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":{"message":"test"}}' });
    if (mode === 'empty') return route.fulfill({ status: 200, contentType: 'application/json', body: '[{"readTime":"2026-01-01T00:00:00Z"}]' });
    await gate;
    return route.fallback().catch(() => undefined);
  };
  await page.route(pattern, handler);
  return { seen: () => seen, release: () => open(), dispose: () => page.unroute(pattern, handler) };
}

// ─────────────────────────── the cases ───────────────────────────

test.describe('EiFlix KPI dashboard (/eiflixkpidashboard)', () => {
  let guard: ConsoleGuard;
  /** Errors a case causes on purpose (EKD-04 fails the read); everything else must stay quiet. */
  let expected: RegExp[] = [];
  test.beforeEach(async ({ page }) => {
    guard = attachConsoleGuard(page);
    expected = [];
    await installWshopStubs(page);
    await seedWorld();
  });
  test.afterEach(async () => {
    await removeWorld();
    assertNoFatal(guard, 'EiFlix KPI dashboard: no fatal console errors / pageerrors', expected);
  });

  test('EKD-01 Today: every number card equals the oracle, split Website | Android | iPhone | TV', async ({ page }) => {
    await openKpis(page);
    await expect(page.getByTestId('ekd-period-7d'), 'EKD-01: opens on Last 7 days').toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('ekd-period-30d')).toHaveAttribute('aria-selected', 'false');
    await waitReady(page);
    await expect(page.getByTestId('ekd-updated')).toContainText('Updated');
    await page.getByTestId('ekd-period-today').click();
    await expect(page.getByTestId('ekd-period-today')).toHaveAttribute('aria-selected', 'true');
    const o = await oracle('today');

    const su = page.getByTestId('ekd-card-signups');
    expect(await totalOf(su), 'EKD-01: sign-ups today').toBe(o.signups.total);
    for (const s of SURFACES) await expect(splitValue(su, s), `EKD-01: sign-ups ${s}`).toHaveText(o.signups.split[s]);
    await expect(su.getByTestId('ekd-what')).toContainText('today');

    const fv = page.getByTestId('ekd-card-firstvideo');
    expect(o.first, 'EKD-01 precondition: there are sign-ups today').not.toBeNull();
    expect(await totalOf(fv), 'EKD-01: first video within 24 h').toBe(o.first!.total);
    for (const s of SURFACES) await expect(splitValue(fv, s), `EKD-01: first video ${s}`).toHaveText(o.first!.split[s]);

    const aw = page.getByTestId('ekd-card-avgwatch');
    expect(o.avg, 'EKD-01 precondition: someone watched today').not.toBeNull();
    expect(await totalOf(aw), 'EKD-01: avg watch time').toBe(o.avg!.total.replace(/\s/g, ''));
    await expect(aw.getByTestId('ekd-extra'), 'EKD-01: active users').toContainText(`${o.avg!.users} active users`);
    for (const s of SURFACES) await expect(splitValue(aw, s), `EKD-01: avg watch ${s}`).toHaveText(o.avg!.split[s]);
    // [NEGATIVE CONTROL] the app watcher whose only login is a website login: phone not known.
    expect(o.avg!.unknownUsers, 'EKD-01 oracle: at least the seeded unknown-phone watcher').toBeGreaterThanOrEqual(1);
    await expect(aw.getByTestId('ekd-unknown'), 'EKD-01: the unknown phone is said, not guessed').toContainText('phone not known');

    const co = page.getByTestId('ekd-card-completion');
    expect(await totalOf(co), 'EKD-01: completion').toBe(o.completion!.total);
    await expect(co.getByTestId('ekd-what')).toContainText(`of ${o.completion!.plays} plays reached 90%`);
    for (const s of SURFACES) await expect(splitValue(co, s), `EKD-01: completion ${s}`).toHaveText(o.completion!.split[s]);

    await expect(page.getByTestId('ekd-card-installs').getByTestId('ekd-total'), 'EKD-01: installs has its number (EKD-06 checks it)').toBeVisible();
    await expect(page.getByTestId('ekd-card-installs'), 'EKD-01: installs is no longer coming soon').not.toContainText('Coming soon');
    await expect(page.getByTestId('ekd-card-cities'), 'EKD-01: top cities is coming soon').toContainText('Coming soon');
    await expect(page.getByTestId('ekd-notes'), 'EKD-01: how it is counted').toContainText('phone not known');
  });

  test('EKD-02 Last 7 days: Day-7 retention; Top videos by watch time and by completion leave other apps out', async ({ page }) => {
    await openKpis(page);
    await waitReady(page);
    await page.getByTestId('ekd-period-7d').click();
    const o = await oracle('7d');

    const re = page.getByTestId('ekd-card-retention');
    expect(o.retention, 'EKD-02 precondition: a cohort a week before the period').not.toBeNull();
    expect(await totalOf(re), 'EKD-02: Day-7 retention').toBe(o.retention!.total);
    await expect(re.getByTestId('ekd-what')).toContainText(o.retention!.of);
    for (const s of SURFACES) await expect(splitValue(re, s), `EKD-02: retention ${s}`).toHaveText(o.retention!.split[s]);

    const top = page.getByTestId('ekd-top-videos');
    await page.getByTestId('ekd-top-by-watch').click();
    const first = top.getByTestId('ekd-top-row').first();
    await expect(first.getByTestId('ekd-top-name'), 'EKD-02: the seeded top video is #1 by watch time').toHaveText(V.top.name);
    const tv = o.video(V.top.id);
    await expect(first.getByTestId('ekd-top-watch')).toHaveText(tv.watch);
    await expect(first.getByTestId('ekd-top-plays')).toHaveText(String(tv.plays));
    await expect(first.getByTestId('ekd-top-viewers')).toHaveText(String(tv.viewers));
    await expect(first.getByTestId('ekd-top-completion')).toHaveText(tv.completionText);
    for (const where of ['Website', 'Android', 'TV']) await expect(first.getByTestId('ekd-top-split'), `EKD-02: played on ${where}`).toContainText(where);
    // [NEGATIVE CONTROLS] far more time than anything else, yet not EiFlix / no platform → never listed.
    await expect(top.getByTestId('ekd-top-name').filter({ hasText: V.bt.name }), 'EKD-02: a Breakthroughs session is not EiFlix').toHaveCount(0);
    await expect(top.getByTestId('ekd-top-name').filter({ hasText: V.nop.name }), 'EKD-02: a session with no platform is not counted').toHaveCount(0);

    await page.getByTestId('ekd-top-by-completion').click();
    await expect(top, 'EKD-02: ranked by completion, with the minimum plays named').toContainText('at least 5 plays');
    const doneRow = top.getByTestId('ekd-top-row').filter({ has: page.getByTestId('ekd-top-name').filter({ hasText: V.done.name }) });
    await expect(doneRow, 'EKD-02: the 5-play video at 100% is listed').toHaveCount(1);
    await expect(doneRow.getByTestId('ekd-top-completion')).toHaveText('100%');
    await expect(doneRow.getByTestId('ekd-top-plays')).toHaveText('5');
    await expect(top.getByTestId('ekd-top-name').filter({ hasText: V.few.name }), 'EKD-02: one play at 100% is not a top video').toHaveCount(0);
  });

  test('EKD-03 each card loads on its own: watch cards wait, Sign-ups does not', async ({ page }) => {
    const hold = await interceptRunQuery(page, 'content analytics', 'hold');
    try {
      await openKpis(page);
      await expect(page.getByTestId('ekd-card-signups').getByTestId('ekd-total'), 'EKD-03: sign-ups shows its number').toBeVisible({ timeout: 60_000 });
      await expect.poll(() => hold.seen(), { message: 'EKD-03: the watch-session read is held' }).toBeGreaterThan(0);
      await expect(page.getByTestId('ekd-card-avgwatch').getByTestId('ekd-card-loading'), 'EKD-03: avg watch is loading').toBeVisible();
      await expect(page.getByTestId('ekd-card-completion').getByTestId('ekd-card-loading')).toBeVisible();
      await expect(page.getByTestId('ekd-top-loading'), 'EKD-03: top videos is loading').toBeVisible();
      hold.release();
      await expect(page.getByTestId('ekd-card-avgwatch').getByTestId('ekd-total'), 'EKD-03: and fills in once the read lands').toBeVisible({ timeout: 60_000 });
      await expect(page.getByTestId('ekd-top-loading')).toHaveCount(0);
    } finally {
      hold.release();
      await hold.dispose();
    }
  });

  test('EKD-04 a failed read: the dependent cards say so, Try again re-reads, and the numbers come back', async ({ page }) => {
    expected = [/EiFlix KPIs: the watches read failed/, /status of 500/];
    const fail = await interceptRunQuery(page, 'content analytics', 'fail');
    try {
      await openKpis(page);
      await expect(page.getByTestId('ekd-card-avgwatch').getByTestId('ekd-card-error'), 'EKD-04: avg watch says it failed').toBeVisible({ timeout: 60_000 });
      await expect(page.getByTestId('ekd-top-error'), 'EKD-04: top videos says it failed').toBeVisible();
      await expect(page.getByTestId('ekd-card-signups').getByTestId('ekd-total'), 'EKD-04: sign-ups does not depend on it').toBeVisible();
      // Try again while it still fails: it really reads again.
      const before = fail.seen();
      await page.getByTestId('ekd-card-avgwatch').getByTestId('ekd-retry').click();
      await expect.poll(() => fail.seen(), { message: 'EKD-04: Try again re-reads' }).toBeGreaterThan(before);
      await expect(page.getByTestId('ekd-card-avgwatch').getByTestId('ekd-card-error')).toBeVisible({ timeout: 30_000 });
      // Now let it through, and retry from the Top videos card.
      await fail.dispose();
      await page.getByTestId('ekd-top-retry').click();
      await expect(page.getByTestId('ekd-card-avgwatch').getByTestId('ekd-total'), 'EKD-04: the numbers come back').toBeVisible({ timeout: 60_000 });
      await expect(page.getByTestId('ekd-top-row').first()).toBeVisible();
    } finally {
      await fail.dispose().catch(() => undefined);
    }
  });

  test('EKD-05 an empty period says so; Refresh reads again', async ({ page }) => {
    const noWatch = await interceptRunQuery(page, 'content analytics', 'empty');
    const noSignups = await interceptRunQuery(page, 'new_user_data', 'empty');
    try {
      await openKpis(page);
      await expect(page.getByTestId('ekd-card-signups').getByTestId('ekd-total'), 'EKD-05: no sign-ups is a plain 0').toHaveText('0', { timeout: 60_000 });
      await expect(page.getByTestId('ekd-card-firstvideo').getByTestId('ekd-card-empty')).toContainText('No sign-ups in this period yet');
      await expect(page.getByTestId('ekd-card-avgwatch').getByTestId('ekd-card-empty')).toContainText('Nobody watched a video in this period yet');
      await expect(page.getByTestId('ekd-card-completion').getByTestId('ekd-card-empty')).toContainText('No plays in this period yet');
      await expect(page.getByTestId('ekd-card-retention').getByTestId('ekd-card-empty')).toContainText('Nobody signed up in the week before this period');
      await expect(page.getByTestId('ekd-top-empty')).toContainText('No videos were watched in this period yet');
      await expect(page.locator('[data-testid="ekd-page"]'), 'EKD-05: never NaN').not.toContainText('NaN');
    } finally {
      await noWatch.dispose();
      await noSignups.dispose();
    }
    await page.getByTestId('ekd-refresh').click();
    await expect(page.getByTestId('ekd-card-avgwatch').getByTestId('ekd-total'), 'EKD-05: Refresh reads again').toBeVisible({ timeout: 60_000 });
  });

  test('EKD-06 Installs: N days ending on the latest day both stores reported; Android + iPhone, TV apart', async ({ page }) => {
    await openKpis(page);
    const ins = page.getByTestId('ekd-card-installs');
    await expect(ins.getByTestId('ekd-total'), 'EKD-06: installs has its number').toBeVisible({ timeout: 60_000 });
    for (const period of ['7d', 'today', '30d'] as const) {
      if (period === 'today') await page.getByTestId('ekd-period-today').click();
      if (period === '30d') await page.getByTestId('ekd-period-30d').click();
      const tab = period === 'today' ? page.getByTestId('ekd-period-today') : period === '7d' ? page.getByTestId('ekd-period-7d') : page.getByTestId('ekd-period-30d');
      await expect(tab, `EKD-06 ${period}: the period is selected`).toHaveAttribute('aria-selected', 'true');
      const o = installsOracle(period);
      await expect.poll(() => totalOf(ins), { message: `EKD-06 ${period}: total = Android + iPhone` }).toBe(o.total);
      await expect(splitValue(ins, 'android'), `EKD-06 ${period}: Android`).toHaveText(o.android);
      await expect(splitValue(ins, 'ios'), `EKD-06 ${period}: iPhone`).toHaveText(o.ios);
      await expect(splitValue(ins, 'tv'), `EKD-06 ${period}: TV, its own number`).toHaveText(o.tv);
      await expect(splitValue(ins, 'web'), `EKD-06 ${period}: no website installs`).toHaveText('—');
      if (!o.crossesYear) await expect(ins.getByTestId('ekd-what'), `EKD-06 ${period}: the days it covers`).toHaveText(`Android + iPhone · ${o.range}`);
    }
    // [NEGATIVE CONTROLS] today's doc (50+50), the App-Store-only days and the day 40 back never reach the total.
    expect(installsOracle('30d').total, 'EKD-06 oracle sanity: 30 days excludes today and day 40').toBe(fmtCount(9 + 2 + 6 + 4 + 4 + 4 + 9 + 8 + 9 + 8 + 5 + 6 + 8 + 7 + 3 + 2));

    // Every card and Top videos explains itself: keyboard focus shows the (i) panel, Esc closes it.
    await expect(page.getByTestId('ekd-info'), 'EKD-06: six cards + Top videos have an (i)').toHaveCount(7);
    const tip = ins.getByTestId('ekd-info-text');
    await expect(tip, 'EKD-06: the panel is closed at first').toBeHidden();
    await ins.getByTestId('ekd-info').focus();
    await expect(tip, 'EKD-06: focus opens it').toBeVisible();
    await expect(tip).toContainText('first-time downloads by an Apple ID');
    await page.keyboard.press('Escape');
    await expect(tip, 'EKD-06: Esc closes it').toBeHidden();
    for (const text of await page.getByTestId('ekd-info-text').allTextContents()) expect(text.trim().length, 'EKD-06: no empty (i) panel').toBeGreaterThan(40);
  });

  test('EKD-07 Installs: a failed read says so on that card only, Try again brings it back; no store numbers says so', async ({ page }) => {
    expected = [/EiFlix KPIs: the installs read failed/, /status of 500/];
    const fail = await interceptRunQuery(page, 'eiflixinstalls', 'fail');
    try {
      await openKpis(page);
      await expect(page.getByTestId('ekd-card-installs').getByTestId('ekd-card-error'), 'EKD-07: installs says it failed').toBeVisible({ timeout: 60_000 });
      await expect(page.getByTestId('ekd-card-signups').getByTestId('ekd-total'), 'EKD-07: sign-ups does not depend on it').toBeVisible({ timeout: 60_000 });
      await fail.dispose();
      await page.getByTestId('ekd-card-installs').getByTestId('ekd-retry').click();
      await expect(page.getByTestId('ekd-card-installs').getByTestId('ekd-total'), 'EKD-07: Try again brings it back').toHaveText(installsOracle('7d').total, { timeout: 60_000 });
    } finally {
      await fail.dispose().catch(() => undefined);
    }
    const none = await interceptRunQuery(page, 'eiflixinstalls', 'empty');
    try {
      await page.getByTestId('ekd-refresh').click();
      await expect(page.getByTestId('ekd-card-installs').getByTestId('ekd-card-empty'), 'EKD-07: no store numbers yet').toContainText('No store numbers yet', { timeout: 60_000 });
      await expect(page.locator('[data-testid="ekd-page"]'), 'EKD-07: never NaN').not.toContainText('NaN');
    } finally {
      await none.dispose();
    }
  });
});
