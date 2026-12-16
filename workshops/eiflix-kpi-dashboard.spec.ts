// eiflix-kpi-dashboard.spec.ts — marketing's EiFlix KPI dashboard (/eiflixkpidashboard, starlabs-angular 2026-12-07;
// plan specs/plans/2026-12-07-eiflix-kpi-dashboard.md, journal specs/journals/2026-12-07-eiflix-kpi-dashboard.md;
// redesigned 2026-12-09 — journal Round 8: Sign-ups hero + area chart, Installs bars, ring cards, custom date range;
// the Top cities card is gone).
//
//   EKD-01  Today: every number card equals an INDEPENDENT oracle computed here from the emulator's own documents —
//           Sign-ups, First video within 24 h, Avg watch time per user (+ active users), Video completion — total and
//           Website | Android | iPhone | TV (a platform with nothing to show has no chip; Sign-ups always lists
//           Website, Android and iPhone). The seeded app watcher whose only login is a WEBSITE login is "phone not
//           known" (negative control: a web login never names a phone). The header's date line follows the period.
//           No Top cities anywhere; Installs has its number (store reports — see EKD-06).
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
//           new users + iPhone first-time downloads; TV its own chip, "not in total"; no Website cell. Equals the
//           oracle for Last 7 days, Today and Last 30 days. NEGATIVE CONTROLS: a doc for today (never counted), the
//           two newest days with only the App Store (the period must not end there), a day 40 back (outside Last 30
//           days). Every card and Top videos has an (i): keyboard focus shows what it counts, Esc closes it.
//   EKD-07  Installs read fails → only the Installs card says so (Sign-ups keeps its number); Try again brings it
//           back. No store numbers at all → the card says so.
//   EKD-08  Charts: the Sign-ups area chart has one point per day (Last 7 days) / per India hour (Today) and its points
//           are the oracle's buckets — they add up to the card's total, the peak is marked with its value; the Installs
//           chart has one stacked bar per day of the installs window whose Android / iPhone numbers add up to the card.
//           Hovering a Sign-ups point shows "<its axis label> · <its count>" (Last 7 days: every day; Today: the
//           latest hour) and leaving the chart hides it. No NaN in any chart and no sideways scroll at 1440, 1280, 1024.
//   EKD-09  Ring cards: the % in the centre, the ring filled to it, platform chips = the oracle. Avg watch: one bar per
//           platform, the longest at full length and the others in proportion. Top videos rows: rank badges (top 3
//           gold), a play tile per row, the watch-time bar split by platform (hovering a piece shows "<platform> ·
//           <time>"), a completion mini ring. "How these are counted" is folded until opened.
//   EKD-10  Custom range: the popover opens from the current period with the earliest day named; the quick picks fill
//           From / To; Last month → Apply: the button and the header line show the range and every card equals the
//           oracle for exactly those days (Installs: the chosen days when the stores have reported them all). A range
//           ending today: every card = the oracle, Installs keeps the chosen start and stops on the latest day both
//           stores reported; today alone → Installs "No store numbers yet".
//   EKD-11  Custom range calendar: Monday-first months inside the allowed span only, today marked; first click =
//           From, second = To (swapped when earlier); days before the earliest and after today can't be picked; a
//           start before the earliest → the field goes red, the error line, Apply disabled; From after To → Apply
//           disabled. Esc, Cancel and an outside click close it without changing the period; focus returns.
//   EKD-12  An older range (70–60 days back, seeded data there) reads ONLY the missing days, per collection exactly the
//           span its cards need (nothing the open-time read already has), the numbers equal the oracle, and a second
//           visit to the same range reads nothing.
//   EKD-13  Switching period while an older read is in flight: the watch cards wait, Sign-ups does not; Last 7 days
//           then shows its own numbers at once, and the late read never overwrites them.
//   EKD-14  Sign-ups peak tag vs the hover tag (Last 7 days, 1440 wide): hovering the peak day hides the peak's count
//           tag (its dot stays); hovering any day whose pill is well clear of the peak's leaves it shown (days two or
//           more from the peak must be clear — precondition); moving on to a far day, and leaving the chart, bring it
//           back with its count. (Days here are ~90+ units apart, so no other day's pill reaches the peak's: EKD-15.)
//   EKD-15  Sign-ups peak tag vs a NEIGHBOUR's hover tag (Last 30 days, 1440 wide; own seed: 5 sign-ups 20 days back =
//           the peak, 4 the day after, none the day before): the day after's pill lands on the peak's (precondition)
//           and hides its tag; the day before is level with it sideways but far lower (precondition) and leaves it
//           shown — the app weighs height, not just "next to the peak"; every one of the 30 days: covering → hidden,
//           well clear → shown; moving off, and leaving the chart, bring it back with its count.
//   EKD-16  Installs, the two lines under the number (2026-12-16): the change against the same number of days before, and
//           the share of installs that signed up (Android + iPhone accounts made on the same days). Equal to the oracle
//           for Last 7 days (a rise), Today ("vs the day before") and a 3-day range (a fall). NEGATIVE CONTROLS: website
//           sign-ups on those days and an app sign-up 2 days back (not yet reported by both stores) are not in the rate;
//           a range that is whole itself but has gaps in the days before it, and Last 30 days, show no change at all.
//   EKD-17  Those two lines never hold the card back: while the sign-up read is held the Installs number shows without
//           the rate, which appears once it lands; when the read of the earlier store days fails, the number and the rate
//           still show and only the change is missing — and a later range over those very days reads them and shows its
//           number (the failure does not stick to the card). While that read is held, the number shows at once too.
//   EKD-18  Day-7 retention says "n/a" in its ring for Today and for a custom range of today alone (no %, no arc, no
//           platform chips) and has its number again for Last 7 days. Video completion names the average watched = the oracle.
//           Top videos name each video's length; a video whose length was never recorded has none.
//   EKD-19  Free → Paid conversion (2026-12-16; the EiFlix operations dashboard's "New Users to Paid" ÷ the period's
//           sign-ups): % , count, sign-ups and the sign-up platforms equal the oracle for Last 7 days, Today, Last 30 days
//           and the older range. NEGATIVE CONTROLS: a new user dated but NOT marked as moved, and one marked but without a
//           date, are not counted; someone who signed up months ago and moved this week is. The card waits for its own
//           read, fails alone, and Try again brings it back.
//   EKD-20  Master Class purchases (the operations dashboard's "Master Class Purchase"): purchases, the ₹ total and the
//           different buyers equal the oracle for the same periods. NEGATIVE CONTROLS: a failed payment with a far larger
//           amount, and a captured one 35 days back, are not in Last 7 / Last 30 days. Fails alone; no payments → says so.
//           On a phone the (i) panel of both new cards stays on the screen.
//   EKD-21  The same 7 days give the same numbers here and on the EiFlix operations dashboard itself (typed as a range
//           there): the people moved to paid, the Master Class purchases and their ₹ total.
//   EKD-22  Top videos on a phone (375) and an upright tablet (768): each video is a block — no word of a name is broken,
//           every number is on the screen with its word (1 viewer / 3 viewers), nothing scrolls sideways, and the values
//           are the laptop's. On a phone no (i) panel leaves the screen. Back at 1440 it is the table again, one line a row.
//
// Recon (starlabs-angular src/app/New-Workshop/eiflix-kpi-dashboard/): eiflix-kpi.engine.ts (the math), eiflix-kpi.data.ts
// (REST runQuery reads: new_user_data.created and .movedon, workshoppaymentlog.datetime, `content analytics`.logdate,
// loginlog.date, eiflixinstalls.date — select
// masks, date ranges; older days for a custom range read as separate spans), eiflix-kpi.range.ts (the allowed span, the
// calendar), eiflix-kpi.charts.ts (the SVG geometry), eiflix-kpi-dashboard.component.{ts,html}. The oracle below
// re-implements the definitions from the plan in plain code; it never imports the app.
//
// THE WORLD (seeded per test, removed after): profiles `${RUN}_kpi_*` in new_user_data, `content analytics` sessions
// and loginlog rows, timed relative to now (plus a small world 60–72 days back for the older-range cases and one in
// last month); eiflixinstalls days (doc id = the India date, as the cloud function writes them) relative to today in
// India. Hooks: `ekd-*` (eiflix-kpi-dashboard.component.html) — all new with this screen, so the hub-ahead guard
// (scripts/readiness/landed-specs.cjs) skips this file on app branches without it.
// EKD_SHOTS_DIR (local only, unset in CI): EKD-08 / EKD-10 / EKD-18 also save built-full.png, built-hover.png, built-1024.png, built-range.png, built-today.png.
import { test, expect, Page, Route, Locator } from '@playwright/test';
import { installWshopStubs, loginAsWshopAdmin } from './support/wshop';
import { attachConsoleGuard, assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';
import { db } from '../queue/support/firestore-admin';

const RUN = process.env.WSHOP_RUNID || 'wshop';
const SHOTS = process.env.EKD_SHOTS_DIR || '';
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR, IST = 330 * MIN;
const P = {
  web: `${RUN}_kpi_web`, android: `${RUN}_kpi_and`, ios: `${RUN}_kpi_ios`, unknown: `${RUN}_kpi_unk`, tv: `${RUN}_kpi_tv`,
  back: `${RUN}_kpi_back`, gone: `${RUN}_kpi_gone`, old: `${RUN}_kpi_old`, app5: `${RUN}_kpi_app5`, app2: `${RUN}_kpi_app2`,
  // moved to paid (EKD-19): signed up long ago, moved now / this week / in the older range; and two that must not count
  paid0: `${RUN}_kpi_paid0`, paid4: `${RUN}_kpi_paid4`, paid63: `${RUN}_kpi_paid63`, unmarked: `${RUN}_kpi_unmarked`, undated: `${RUN}_kpi_undated`,
  // older-range world (EKD-10..13)
  anc: `${RUN}_kpi_anc`, anc2: `${RUN}_kpi_anc2`, coh: `${RUN}_kpi_coh`, lm: `${RUN}_kpi_lm`,
};
const V = {
  top: { id: `${RUN}_kpi_v_top`, name: `KPI Top Video ${RUN}` },
  done: { id: `${RUN}_kpi_v_done`, name: `KPI Done Video ${RUN}` },
  few: { id: `${RUN}_kpi_v_few`, name: `KPI One Play Video ${RUN}` },
  unk: { id: `${RUN}_kpi_v_unk`, name: `KPI Unknown Phone Video ${RUN}` },
  bt: { id: `${RUN}_kpi_v_bt`, name: `KPI Breakthroughs Video ${RUN}` },
  nop: { id: `${RUN}_kpi_v_nop`, name: `KPI No Platform Video ${RUN}` },
  old: { id: `${RUN}_kpi_v_old`, name: `KPI Old Range Video ${RUN}` },
  nol: { id: `${RUN}_kpi_v_nol`, name: `KPI No Length Video ${RUN}` },
};
const SURFACES = ['web', 'android', 'ios', 'tv'] as const;
type Surface = typeof SURFACES[number];
type Bucket = Surface | 'unknown';
const LABEL: Record<Surface, string> = { web: 'Website', android: 'Android', ios: 'iPhone', tv: 'TV' };
/** A period as the screen offers it: a preset, or a custom range of India days (yyyy-MM-dd, both inclusive). */
type Per = 'today' | '7d' | '30d' | { from: string; to: string };
/** The older range EKD-12 / EKD-13 apply (days back from today, India time). */
const OLD_FROM_BACK = 70, OLD_TO_BACK = 60;

// ─────────────────────────── days (India time) ───────────────────────────

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_NAME = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const pad2 = (n: number) => String(n).padStart(2, '0');
const istMidnight = (now: number, back: number) => {
  const d = new Date(now + IST);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - back) - IST;
};
const istDate = (now: number, back: number) => new Date(istMidnight(now, back) + IST).toISOString().slice(0, 10);
const dayStart = (d: string) => Date.parse(`${d}T00:00:00Z`) - IST;
const addDay = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const daysApart = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);
const lastDayOf = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const fmtDay = (d: string, year = false) => `${+d.slice(8, 10)} ${MON[+d.slice(5, 7) - 1]}${year ? ' ' + d.slice(0, 4) : ''}`;
/** "3 Dec" · "27 Nov – 3 Dec" · "29 Dec 2026 – 4 Jan 2027". */
const fmtRange = (a: string, b: string) => {
  if (a === b) return fmtDay(b);
  const years = a.slice(0, 4) !== b.slice(0, 4);
  return `${fmtDay(a, years)} – ${fmtDay(b, years)}`;
};
/** The header's date line: "3 Dec – 9 Dec 2026" · "9 Dec 2026". */
const fmtTitle = (a: string, b: string) => (a === b ? fmtDay(b, true) : a.slice(0, 4) !== b.slice(0, 4) ? fmtRange(a, b) : `${fmtRange(a, b)} ${b.slice(0, 4)}`);
const monthTitle = (d: string) => `${MONTH_NAME[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}`;
/** The earliest start a custom range allows: the same day 3 months before today (clamped to the month's last day). */
function earliestOf(today: string): string {
  let y = +today.slice(0, 4), m = +today.slice(5, 7) - 3;
  if (m < 1) { m += 12; y -= 1; }
  return `${y}-${pad2(m)}-${pad2(Math.min(+today.slice(8, 10), lastDayOf(y, m)))}`;
}
function lastMonthOf(today: string): { from: string; to: string } {
  const y = +today.slice(0, 4), m = +today.slice(5, 7);
  const py = m === 1 ? y - 1 : y, pm = m === 1 ? 12 : m - 1;
  return { from: `${py}-${pad2(pm)}-01`, to: `${py}-${pad2(pm)}-${pad2(lastDayOf(py, pm))}` };
}
const oldRange = (now = Date.now()) => ({ from: istDate(now, OLD_FROM_BACK), to: istDate(now, OLD_TO_BACK) });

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
  // An app sign-up on a day both stores have reported: the only one in the Last 7 days installs window (EKD-16).
  await put('new_user_data', P.app5, { created: at(5 * DAY), platform_name: 'eiflixandroid', name: `KPI App 5 ${RUN}` });
  // … and one on a day only the App Store has reported: never in the installs window, so never in its sign-up share.
  await put('new_user_data', P.app2, { created: at(2 * DAY), platform_name: 'eiflixios', name: `KPI App 2 ${RUN}` });
  await put('new_user_data', P.back, { created: at(9 * DAY), platform_name: 'eiflixweb', name: `KPI Back ${RUN}` });
  await put('new_user_data', P.gone, { created: at(10 * DAY), platform_name: 'eiflixandroid', name: `KPI Gone ${RUN}` });

  // Moved to paid: sign-ups from 100 days back (in no period's sign-ups or cohort), placed by the day they were MOVED.
  const longAgo = at(100 * DAY);
  const inOldRange = new Date(istMidnight(now, 63) + 6 * HOUR);
  await put('new_user_data', P.paid0, { created: longAgo, platform_name: 'eiflixweb', name: `KPI Paid Today ${RUN}`, movedtoexist: true, movedon: at(45 * MIN) });
  await put('new_user_data', P.paid4, { created: longAgo, platform_name: 'eiflixandroid', name: `KPI Paid 4 ${RUN}`, movedtoexist: true, movedon: at(4 * DAY) });
  await put('new_user_data', P.paid63, { created: longAgo, platform_name: 'eiflixios', name: `KPI Paid 63 ${RUN}`, movedtoexist: true, movedon: inOldRange });
  await put('new_user_data', P.unmarked, { created: longAgo, platform_name: 'eiflixweb', name: `KPI Unmarked ${RUN}`, movedtoexist: false, movedon: at(2 * DAY) });
  await put('new_user_data', P.undated, { created: longAgo, platform_name: 'eiflixweb', name: `KPI Undated ${RUN}`, movedtoexist: true });

  // Master Class payments, as the checkout's cloud function logs them.
  const pay = (key: string, profileid: string, rupees: number, status: string, datetime: Date) =>
    put('workshoppaymentlog', `${RUN}_kpi_pay_${key}`, { profileid, amountRupees: rupees, amount: rupees * 100, currency: 'INR', status, datetime });
  await pay('today', P.web, 4_999, 'captured', at(50 * MIN));
  await pay('again', P.web, 1_499.5, 'captured', at(3 * DAY));          // the same buyer again; a price with paise
  await pay('four', P.paid4, 125_000, 'captured', at(4 * DAY));
  await pay('failed', P.old, 900_000, 'failed', at(2 * DAY));           // NOT a purchase
  await pay('month', P.gone, 50_000, 'captured', at(35 * DAY));         // before Last 30 days
  await pay('old', P.anc, 2_500, 'captured', inOldRange);               // the older range only

  // App logins name the phone; a WEBSITE login (unknown's only one) must not.
  await put('loginlog', `${RUN}_kpi_l_and`, { app: 'EiFlix', device_os: 'Android 14', profileid: P.android, uid: P.android, date: at(1 * HOUR) });
  await put('loginlog', `${RUN}_kpi_l_ios`, { app: 'EiFlix', device_os: 'iOS 17.4', profileid: P.ios, uid: P.ios, date: at(1 * HOUR) });
  await put('loginlog', `${RUN}_kpi_l_unk`, { app: 'EiFlix Web', profileid: P.unknown, uid: P.unknown, date: at(1 * HOUR) });

  let n = 0;
  const sessionAt = (profileid: string, v: { id: string; name: string }, platform: string | null, seconds: number, playhead: number, runtime: number, when: Date) =>
    put('content analytics', `${RUN}_kpi_s${++n}`, {
      profileid, videoid: v.id, videoname: v.name, totaltimespend: seconds, lastwatchedtime: dur(playhead),
      totalruntime: runtime, ...(platform ? { platform_name: platform } : {}), logdate: when, from: 'eiflixcontent',
    });
  const session = (profileid: string, v: { id: string; name: string }, platform: string | null, seconds: number, playhead: number, runtime: number, ago: number) =>
    sessionAt(profileid, v, platform, seconds, playhead, runtime, at(ago));
  await session(P.web, V.top, 'Eiflixweb', 200_000, 600, 3600, 20 * MIN);         // the top video, on the website
  await session(P.android, V.top, 'eiflixapp', 1_200, 3500, 3600, 15 * MIN);      // … on an Android phone (finished)
  await session(P.tv, V.top, 'Android TV', 900, 300, 3600, 25 * MIN);             // … on TV
  for (let i = 0; i < 5; i++) await session(P.ios, V.done, 'eiflixapp', 570, 570, 600, (11 + i) * MIN);   // 5 plays, all finished
  await session(P.web, V.few, 'Eiflixweb', 100, 100, 100, 18 * MIN);              // 1 play at 100%: not "top by completion"
  await session(P.unknown, V.unk, 'eiflixapp', 400, 100, 600, 22 * MIN);          // app watcher, phone not known
  await session(P.back, V.unk, 'Eiflixweb', 300, 100, 600, 1 * DAY);               // came back on day 8
  await session(P.web, V.nol, 'Eiflixweb', 5_000, 100, 0, 17 * MIN);              // its length was never recorded
  await session(P.web, V.bt, 'Breakthroughs', 900_000, 600, 600, 12 * MIN);       // NOT EiFlix
  await session(P.web, V.nop, null, 800_000, 600, 600, 13 * MIN);                 // no platform: NOT counted

  // The older world (60–72 days back — never read on open): two sign-ups in the old range (an Android one who watched
  // within a day, on a phone named by an app login there; a website one who did not) and a website sign-up in its
  // retention cohort (a week earlier) who came back on day 8.
  const morning = (back: number) => new Date(istMidnight(now, back) + 6 * HOUR);
  await put('new_user_data', P.anc, { created: morning(65), platform_name: 'eiflixandroid', name: `KPI Ancient ${RUN}` });
  await put('new_user_data', P.anc2, { created: morning(66), platform_name: 'eiflixweb', name: `KPI Ancient 2 ${RUN}` });
  await put('new_user_data', P.coh, { created: morning(72), platform_name: 'eiflixweb', name: `KPI Cohort ${RUN}` });
  await put('loginlog', `${RUN}_kpi_l_anc`, { app: 'EiFlix', device_os: 'Android 13', profileid: P.anc, uid: P.anc, date: new Date(morning(65).getTime() + HOUR) });
  await sessionAt(P.anc, V.old, 'eiflixapp', 1_800, 1_700, 1_800, new Date(morning(65).getTime() + 2 * HOUR));   // finished, within 24 h
  await sessionAt(P.coh, V.old, 'Eiflixweb', 300, 100, 600, morning(64));                                        // came back on day 8

  // Last month (EKD-10): an iPhone sign-up two days into it who watched an hour later.
  const lm = lastMonthOf(istDate(now, 0));
  const lmAt = new Date(dayStart(addDay(lm.from, 2)) + 4 * HOUR);
  await put('new_user_data', P.lm, { created: lmAt, platform_name: 'eiflixios', name: `KPI Last Month ${RUN}` });
  await put('loginlog', `${RUN}_kpi_l_lm`, { app: 'EiFlix', device_os: 'iOS 18.1', profileid: P.lm, uid: P.lm, date: new Date(lmAt.getTime() + 30 * MIN) });
  await sessionAt(P.lm, V.old, 'eiflixapp', 600, 590, 600, new Date(lmAt.getTime() + HOUR));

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
  // the 7 days before Last 7 days' window (EKD-16's change), inside Last 30 days
  [10, 2, 1, 0], [11, 0, 1, 0], [12, 3, 2, 1], [13, 4, 3, 0], [14, 1, 0, 0], [15, 5, 2, 0], [16, 2, 2, 0],
  [40, 500, 500, 500],      // read on open (40 days back) but outside Last 30 days: NOT counted
  [62, 7, 3, 1], [65, 4, 6, 0],   // the older range only: read when EKD-12 asks for it
];

async function removeWorld(): Promise<void> {
  for (const [c, id] of written.splice(0)) await (db() as any).collection(c).doc(id).delete().catch(() => undefined);
}

// ─────────────────────────── the oracle (independent of the app) ───────────────────────────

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

/** The period's days and moments: a preset or a range ending today ends now; an older range at its last day's end. */
function spanOf(per: Per, now: number): { from: string; to: string; start: number; end: number } {
  const today = istDate(now, 0);
  if (per === 'today' || per === '7d' || per === '30d') {
    const back = per === 'today' ? 0 : per === '7d' ? 6 : 29;
    return { from: istDate(now, back), to: today, start: istMidnight(now, back), end: now };
  }
  return { ...per, start: dayStart(per.from), end: per.to >= today ? now : dayStart(addDay(per.to, 1)) - 1 };
}

async function oracle(per: Per, now = Date.now()) {
  const { from, to, start, end } = spanOf(per, now);
  const watchBase = istMidnight(now, 29), signupBase = watchBase - 7 * DAY;
  // The app cuts watches and app logins at the period's start (or the 30-day window, whichever is older); sign-ups
  // reach 7 days before the period (the retention cohort).
  const floor = Math.min(start, watchBase);
  const signupFrom = Math.min(start - 7 * DAY, signupBase);
  const fs = db() as any;
  const [su, ca, ll, mv, pl] = await Promise.all([
    fs.collection('new_user_data').where('created', '>=', new Date(signupFrom)).get(),
    fs.collection('content analytics').where('logdate', '>=', new Date(floor)).get(),
    fs.collection('loginlog').where('date', '>=', new Date(floor)).get(),
    fs.collection('new_user_data').where('movedtoexist', '==', true).get(),
    fs.collection('workshoppaymentlog').where('status', '==', 'captured').get(),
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
  const inP = (t: number) => t >= start && t <= end;

  const cohort = signups.filter((s: any) => inP(s.t));
  const signupsBy = (sel: any[]) => {
    const by: Record<string, number> = { web: 0, android: 0, ios: 0, tv: 0, unknown: 0 };
    sel.forEach(s => by[s.s ?? 'unknown']++);
    return by;
  };
  // The Sign-ups chart's buckets: India hours from midnight up to now (Today), else India days.
  const hourly = per === 'today';
  const nBuckets = hourly ? Math.floor((now - start) / HOUR) + 1 : daysApart(from, to) + 1;
  const buckets = new Array<number>(Math.max(1, nBuckets)).fill(0);
  for (const s of cohort) buckets[Math.min(buckets.length - 1, Math.floor((s.t - start) / (hourly ? HOUR : DAY)))]++;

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
  const avgOf = (s: Bucket) => (perUsers[s]?.size ? perSecs[s] / perUsers[s].size : null);
  const plays = watches.filter(w => w.sec > 0 && w.run > 0 && inP(w.t));
  const doneBy: Record<string, [number, number]> = { web: [0, 0], android: [0, 0], ios: [0, 0], tv: [0, 0], unknown: [0, 0] };
  for (const w of plays) { doneBy[w.bucket][1]++; if (w.head / w.run >= 0.9) doneBy[w.bucket][0]++; }
  const done = plays.filter(w => w.head / w.run >= 0.9).length;
  const avgWatched = plays.length ? (plays.reduce((a, w) => a + Math.min(1, w.head / w.run), 0) / plays.length) * 100 : null;

  const cStart = start - 7 * DAY, cEnd = end - 7 * DAY;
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
    const bySec: Record<string, number> = {};
    rows.forEach(w => (bySec[w.bucket] = (bySec[w.bucket] || 0) + w.sec));
    const runs = measured.map(w => w.run).sort((a: number, b: number) => a - b);
    const length = runs.length ? (runs[(runs.length - 1) >> 1] + runs[runs.length >> 1]) / 2 : null;
    return { length, seconds: rows.reduce((a, w) => a + w.sec, 0), plays: rows.length, viewers: new Set(rows.filter(w => w.pid).map(w => w.pid)).size,
      completion: pct(measured.filter(w => w.head / w.run >= 0.9).length, measured.length), bySec };
  };
  // Free → Paid and Master Class: the operations dashboard's own rules (marked as moved, by move day; captured, by payment day).
  const moved = mv.docs.map((d: any) => ({ t: ms(d.get('movedon')), s: signupSurface(d.get('platform_name')) })).filter((x: any) => x.t !== null && inP(x.t));
  const movedBy = signupsBy(moved);
  const pays = pl.docs.map((d: any) => ({ t: ms(d.get('datetime')), rs: Number(d.get('amountRupees')) || 0, pid: (d.get('profileid') ?? '').toString().trim() }))
    .filter((x: any) => x.t !== null && inP(x.t));
  const rupees = '₹' + pays.reduce((a: number, x: any) => a + x.rs, 0).toLocaleString('en-IN');   // paise kept, as on the operations card
  const buyers = new Set(pays.map((x: any) => x.pid).filter(Boolean)).size;
  const nOf = (n: number, one: string, many: string) => `${fmtCount(n)} ${n === 1 ? one : many}`;
  const users1 = (n: number) => `${fmtCount(n)} ${n === 1 ? 'user' : 'users'}`;
  return {
    from, to,
    buckets,
    /** Android + iPhone accounts made on the India days from..to (both inclusive), whatever the period. */
    appSignups: (a: string, b: string) => signups.filter((s: any) => (s.s === 'android' || s.s === 'ios') && s.t >= dayStart(a) && s.t < dayStart(addDay(b, 1))).length,
    signups: { total: fmtCount(cohort.length), split: Object.fromEntries(SURFACES.map(s => [s, fmtCount(signupsBy(cohort)[s])])) },
    first: cohort.length ? { total: fmtPct(pct(fNum, cohort.length)), raw: pct(fNum, cohort.length)!, split: Object.fromEntries(SURFACES.map(s => [s, firstBy[s][1] ? fmtPct(pct(firstBy[s][0], firstBy[s][1])) : '—'])) } : null,
    avg: users.size ? {
      total: fmtMin(secs / users.size), users: fmtCount(users.size), unknownUsers: perUsers['unknown']?.size || 0,
      split: Object.fromEntries(SURFACES.map(s => [s, perUsers[s]?.size ? `${fmtMin(avgOf(s))} · ${users1(perUsers[s].size)}` : '—'])),
      avgBy: Object.fromEntries(SURFACES.map(s => [s, avgOf(s)])) as Record<Surface, number | null>,
    } : null,
    completion: plays.length ? { total: fmtPct(pct(done, plays.length)), raw: pct(done, plays.length)!, average: fmtPct(avgWatched), plays: fmtCount(plays.length), split: Object.fromEntries(SURFACES.map(s => [s, doneBy[s][1] ? fmtPct(pct(doneBy[s][0], doneBy[s][1])) : '—'])) } : null,
    retention: rCohort.length ? { total: fmtPct(pct(rNum, rCohort.length)), raw: pct(rNum, rCohort.length)!, of: `${fmtCount(rNum)} of ${fmtCount(rCohort.length)}`, split: Object.fromEntries(SURFACES.map(s => [s, retBy[s][1] ? fmtPct(pct(retBy[s][0], retBy[s][1])) : '—'])) } : null,
    /** Null: nobody signed up and nobody moved (the card says so). */
    paid: moved.length || cohort.length ? {
      n: moved.length, total: fmtPct(pct(moved.length, cohort.length)),
      line: `${nOf(moved.length, 'new user', 'new users')} moved to paid · ${cohort.length ? fmtCount(cohort.length) : 'no'} ${cohort.length === 1 ? 'sign-up' : 'sign-ups'} in the same period`,
      split: Object.fromEntries(SURFACES.map(s => [s, !moved.length || (s === 'tv' && !movedBy.tv) ? '—' : fmtCount(movedBy[s])])),
    } : null,
    masterclass: pays.length ? { n: pays.length, rupees, total: nOf(pays.length, 'purchase', 'purchases'), line: `${rupees} in total · ${nOf(buyers, 'buyer', 'buyers')}` } : null,
    video: (vid: string) => { const v = video(vid); return { ...v, watch: fmtHours(v.seconds), completionText: fmtPct(v.completion) }; },
  };
}
type Oracle = Awaited<ReturnType<typeof oracle>>;

/**
 * Installs oracle: a preset = N days ending on the newest day (before today) that has BOTH stores; TV apart. A custom
 * range keeps its own start and stops on that day (operator 2026-12-09: 9 Sep – 9 Dec → 9 Sep – 4 Dec); one that ends
 * on or before it is exactly its own days. (A custom range wholly after that day shows "No store numbers yet.".)
 */
function installsOracle(per: Per) {
  const now = Date.now();
  const days = INSTALL_DAYS.map(([back, a, i, t]) => ({ date: istDate(now, back), back, a, i, t }));
  const latest = istDate(now, Math.min(...days.filter(d => d.back > 0 && d.a !== null && d.i !== null).map(d => d.back)));
  const chosen = spanOf(per, now);
  const custom = typeof per === 'object';
  const w = custom
    ? { from: chosen.from, to: chosen.to <= latest ? chosen.to : latest }
    : { from: addDay(latest, -daysApart(chosen.from, chosen.to)), to: latest };
  const inside = days.filter(d => d.date >= w.from && d.date <= w.to);
  const sum = (f: (d: typeof days[number]) => number | null) => inside.reduce((n, d) => n + (f(d) ?? 0), 0);
  const android = sum(d => d.a), ios = sum(d => d.i), tv = sum(d => d.t);
  const shifted = w.to !== chosen.to;
  const line = `Play Store + App Store · ${fmtRange(w.from, w.to)}${shifted ? (w.from === w.to ? ', the latest day both reported' : ', to the latest day both reported') : ''}`;
  // the chart: one bar per day of the window (a day without a doc or a store is 0)
  const bars: string[] = [];
  for (let d = w.from; d <= w.to; d = addDay(d, 1)) {
    const x = days.find(y => y.date === d);
    bars.push(`${fmtDay(d)}: Android ${x?.a ?? 0} · iPhone ${x?.i ?? 0}`);
  }
  // the change: the same number of days right before; both stores must have reported every day of both
  const n = daysApart(w.from, w.to) + 1;
  const whole = (a: string, b: string): number | null => {
    let sumOf = 0;
    for (let d = a; d <= b; d = addDay(d, 1)) {
      const x = days.find(y => y.date === d);
      if (!x || x.a === null || x.i === null) return null;
      sumOf += x.a + x.i;
    }
    return sumOf;
  };
  const cur = whole(w.from, w.to), prev = whole(addDay(w.from, -n), addDay(w.from, -1));
  const p = cur !== null && prev ? ((cur - prev) / prev) * 100 : null;
  const change = p === null ? null
    : `${Math.abs(p) < 0.05 ? 'No change' : `${p > 0 ? '+' : '−'}${fmtPct(Math.abs(p))}`} ${n === 1 ? 'vs the day before' : `vs previous ${n} days`}`;
  const rate = (o: { appSignups: (a: string, b: string) => number }) => {
    const su = o.appSignups(w.from, w.to);
    return `${fmtPct((su / (android + ios)) * 100)} of installs signed up · ${fmtCount(su)} app ${su === 1 ? 'sign-up' : 'sign-ups'}`;
  };
  return { total: fmtCount(android + ios), android: fmtCount(android), ios: fmtCount(ios), tv: fmtCount(tv), line, bars, change, rate, from: w.from, to: w.to };
}

// ─────────────────────────── page helpers ───────────────────────────

const flat = (s: string | null) => (s ?? '').replace(/\s+/g, ' ').trim();
const splitCell = (c: Locator, s: Surface) => c.getByTestId('ekd-split-cell').filter({ hasText: LABEL[s] });
const splitValue = (c: Locator, s: Surface) => splitCell(c, s).getByTestId('ekd-split-value');
const totalOf = async (c: Locator) => flat(await c.getByTestId('ekd-total').textContent()).replace(/\s/g, '');
/** A platform value, or no chip at all when the oracle has nothing for it ('—'). */
async function expectSplit(card: Locator, s: Surface, value: string, msg: string): Promise<void> {
  if (value === '—') await expect(splitCell(card, s), `${msg}: no ${LABEL[s]} chip`).toHaveCount(0);
  else await expect(splitValue(card, s), `${msg}: ${LABEL[s]}`).toHaveText(value);
}
/** What a card shows right now: 'loading' / 'failed' / 'empty' or its total (no spaces). */
async function cardValue(card: Locator): Promise<string> {
  if (await card.getByTestId('ekd-card-loading').count()) return 'loading';
  if (await card.getByTestId('ekd-card-error').count()) return 'failed';
  if (await card.getByTestId('ekd-card-empty').count()) return 'empty';
  if (await card.getByTestId('ekd-total').count()) return flat(await card.getByTestId('ekd-total').first().textContent()).replace(/\s/g, '');
  return '?';
}
const want = (total: string | null | undefined) => (total ? total.replace(/\s/g, '') : 'empty');

/** Every number card equals the oracle `o` (and Installs equals `io`), waiting for any older read. */
async function expectCards(page: Page, o: Oracle, io: ReturnType<typeof installsOracle>, tag: string): Promise<void> {
  const card = (id: string) => page.getByTestId(id);
  const T = { timeout: 90_000 };
  await expect.poll(() => cardValue(card('ekd-card-signups')), { message: `${tag}: sign-ups`, ...T }).toBe(o.signups.total);
  for (const s of ['web', 'android', 'ios'] as const) await expect(splitValue(card('ekd-card-signups'), s), `${tag}: sign-ups ${s}`).toHaveText(o.signups.split[s]);
  await expect.poll(() => cardValue(card('ekd-card-firstvideo')), { message: `${tag}: first video within 24 h`, ...T }).toBe(want(o.first?.total));
  await expect.poll(() => cardValue(card('ekd-card-avgwatch')), { message: `${tag}: avg watch time`, ...T }).toBe(want(o.avg?.total));
  if (o.avg) await expect(card('ekd-card-avgwatch').getByTestId('ekd-extra'), `${tag}: active users`).toContainText(`${o.avg.users} active users`);
  await expect.poll(() => cardValue(card('ekd-card-completion')), { message: `${tag}: completion`, ...T }).toBe(want(o.completion?.total));
  await expect.poll(() => cardValue(card('ekd-card-retention')), { message: `${tag}: Day-7 retention`, ...T }).toBe(want(o.retention?.total));
  if (o.retention) await expect(card('ekd-card-retention').getByTestId('ekd-what'), `${tag}: retention cohort`).toContainText(o.retention.of);
  for (const [id, v] of [['ekd-card-firstvideo', o.first], ['ekd-card-completion', o.completion], ['ekd-card-retention', o.retention]] as const) {
    if (v) for (const s of SURFACES) await expectSplit(card(id), s, v.split[s], `${tag}: ${id}`);
  }
  if (o.avg) for (const s of SURFACES) await expectSplit(card('ekd-card-avgwatch'), s, o.avg.split[s], `${tag}: avg watch`);
  await expectPaid(page, o, tag);
  const ins = card('ekd-card-installs');
  await expect.poll(() => cardValue(ins), { message: `${tag}: installs`, ...T }).toBe(io.total);
  await expect(splitValue(ins, 'android'), `${tag}: installs Android`).toHaveText(io.android);
  await expect(splitValue(ins, 'ios'), `${tag}: installs iPhone`).toHaveText(io.ios);
  await expect(splitValue(ins, 'tv'), `${tag}: installs TV`).toHaveText(io.tv);
  await expect(ins.getByTestId('ekd-what'), `${tag}: installs days`).toHaveText(io.line);
}

/** The Free → Paid and Master Class cards equal the oracle `o`, waiting for any older read. */
async function expectPaid(page: Page, o: Oracle, tag: string): Promise<void> {
  const T = { timeout: 90_000 };
  const pa = page.getByTestId('ekd-card-paid'), mc = page.getByTestId('ekd-card-masterclass');
  await expect.poll(() => cardValue(pa), { message: `${tag}: Free → Paid`, ...T }).toBe(want(o.paid?.total));
  if (o.paid) {
    await expect(pa.getByTestId('ekd-what'), `${tag}: who moved, out of how many sign-ups`).toHaveText(o.paid.line);
    for (const s of SURFACES) await expectSplit(pa, s, o.paid.split[s], `${tag}: Free → Paid`);
    // The split is where they JOINED, not where they paid: the card says so, and only when there is a split.
    if (o.paid.n) await expect(pa.getByTestId('ekd-split-label'), `${tag}: what the split is`).toHaveText('Where they signed up:');
    else await expect(pa.getByTestId('ekd-split-label'), `${tag}: nobody moved, nothing to split`).toHaveCount(0);
  }
  await expect.poll(() => cardValue(mc), { message: `${tag}: Master Class purchases`, ...T }).toBe(want(o.masterclass?.total));
  if (o.masterclass) await expect(mc.getByTestId('ekd-what'), `${tag}: the amount and the buyers`).toHaveText(o.masterclass.line);
}

async function openKpis(page: Page): Promise<void> {
  await loginAsWshopAdmin(page);
  await page.goto('/eiflixkpidashboard', { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('ekd-page'), 'the KPI dashboard opens for someone the route config allows').toBeVisible({ timeout: 60_000 });
}
async function waitReady(page: Page): Promise<void> {
  await expect(page.getByTestId('ekd-card-signups').getByTestId('ekd-total'), 'sign-ups has its number').toBeVisible({ timeout: 90_000 });
  await expect(page.getByTestId('ekd-card-avgwatch').getByTestId('ekd-total'), 'avg watch has its number').toBeVisible({ timeout: 90_000 });
  await expect(page.getByTestId('ekd-card-completion').getByTestId('ekd-total'), 'completion has its number').toBeVisible({ timeout: 90_000 });
  await expect(page.getByTestId('ekd-card-installs').getByTestId('ekd-total'), 'installs has its number').toBeVisible({ timeout: 90_000 });
}

/** Open the Custom range popover, type From / To and Apply. */
async function applyRange(page: Page, from: string, to: string): Promise<void> {
  await page.getByTestId('ekd-period-custom').click();
  await expect(page.getByTestId('ekd-range-pop')).toBeVisible();
  await page.getByTestId('ekd-range-from').fill(from);
  await page.getByTestId('ekd-range-to').fill(to);
  await expect(page.getByTestId('ekd-range-apply')).toBeEnabled();
  await page.getByTestId('ekd-range-apply').click();
  await expect(page.getByTestId('ekd-range-pop')).toHaveCount(0);
}

/** The Sign-ups chart's points, read back from the SVG geometry (dot height against the 0 and top gridlines). */
async function chartValues(chart: Locator): Promise<{ values: number[]; peak: string | null; markup: string }> {
  return chart.evaluate((svg: Element) => {
    const num = (e: Element | null | undefined, a: string) => Number(e?.getAttribute(a));
    const grid = Array.from(svg.querySelectorAll('line')).filter(l => !svg.querySelector('[data-testid="ekd-signups-hover"]')?.contains(l));
    const ticks = Array.from(svg.querySelectorAll('text[text-anchor="end"]')).map(t => Number(t.textContent));
    const y0 = num(grid[0], 'y1'), yTop = num(grid[grid.length - 1], 'y1'), top = ticks[ticks.length - 1];
    const peak = svg.querySelector('[data-testid="ekd-signups-peak"]');
    const hover = svg.querySelector('[data-testid="ekd-signups-hover"]');
    const dots = Array.from(svg.querySelectorAll('circle')).filter(c => (!peak || !peak.contains(c)) && (!hover || !hover.contains(c)));
    return {
      values: dots.map(c => Math.round(((y0 - num(c, 'cy')) / (y0 - yTop)) * top)),
      peak: peak ? (peak.textContent || '').trim() : null,
      markup: svg.outerHTML,
    };
  });
}
const dashOf = async (ring: Locator) => Number(((await ring.locator('circle').nth(1).getAttribute('stroke-dasharray')) || '').split(' ')[0]);

/** A Sign-ups tag pill as drawn, in the chart's own units: its group's translate(x,y) plus the pill rect inside it. */
interface Pill { x0: number; x1: number; y0: number; y1: number; }
async function pillOf(owner: Locator): Promise<Pill> {
  return owner.locator(':scope > g').evaluate((g: Element) => {
    const m = /translate\(\s*(-?[\d.]+)[\s,]+(-?[\d.]+)\s*\)/.exec(g.getAttribute('transform') || '');
    const r = g.querySelector('rect');
    const n = (a: string) => Number(r?.getAttribute(a));
    const x = Number(m?.[1]) + n('x'), y = Number(m?.[2]) + n('y');
    return { x0: x, x1: x + n('width'), y0: y, y1: y + n('height') };
  });
}
/** The space between two pills on each axis (negative = they overlap on that axis). */
const gapOf = (a: Pill, b: Pill) => ({ x: Math.max(a.x0 - b.x1, b.x0 - a.x1), y: Math.max(a.y0 - b.y1, b.y0 - a.y1) });

/** runQuery requests: which collection and which date span (timestamps for the date fields, strings for installs). */
interface Q { collection: string; field?: string; from?: string; to?: string; }
function parseQuery(body: string | null): Q {
  try {
    const sq = JSON.parse(body || '{}')?.structuredQuery || {};
    const w = sq.where || {};
    const filters: any[] = w.compositeFilter ? w.compositeFilter.filters : w.fieldFilter ? [w] : [];
    const val = (f: any) => { const v = f?.fieldFilter?.value || {}; return v.timestampValue ?? v.stringValue; };
    return {
      collection: sq.from?.[0]?.collectionId || '',
      field: filters[0]?.fieldFilter?.field?.fieldPath,
      from: val(filters.find(f => f?.fieldFilter?.op === 'GREATER_THAN_OR_EQUAL')),
      to: val(filters.find(f => f?.fieldFilter?.op === 'LESS_THAN')),
    };
  } catch { return { collection: '' }; }
}
const isRunQuery = (method: string, url: string) => method === 'POST' && url.includes('documents:runQuery');

/** runQuery requests by collection (and optionally by span): hold them, fail them or answer them empty. */
async function interceptRunQuery(page: Page, collection: string, mode: 'hold' | 'fail' | 'empty', match: (q: Q) => boolean = () => true) {
  let open!: () => void;
  const gate = new Promise<void>(r => { open = r; });
  let seen = 0;
  const pattern = '**/documents:runQuery**';
  const handler = async (route: Route) => {
    const q = parseQuery(route.request().postData());
    if (route.request().method() !== 'POST' || q.collection !== collection || !match(q)) return route.fallback();
    seen++;
    if (mode === 'fail') return route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":{"message":"test"}}' });
    if (mode === 'empty') return route.fulfill({ status: 200, contentType: 'application/json', body: '[{"readTime":"2026-01-01T00:00:00Z"}]' });
    await gate;
    return route.fallback().catch(() => undefined);
  };
  await page.route(pattern, handler);
  return { seen: () => seen, release: () => open(), dispose: () => page.unroute(pattern, handler) };
}

/** EKD_SHOTS_DIR only: the whole dashboard in one picture (the app shell scrolls an inner box, so the window is made tall enough). */
async function shoot(page: Page, file: string): Promise<void> {
  if (!SHOTS) return;
  const size = page.viewportSize() || { width: 1440, height: 900 };
  const h = await page.getByTestId('ekd-page').evaluate(e => Math.ceil(e.getBoundingClientRect().top + window.scrollY + e.scrollHeight + 40));
  await page.setViewportSize({ width: size.width, height: Math.max(size.height, h) });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/${file}`, fullPage: true });
  await page.setViewportSize(size);
}

/** No sideways scroll on the page or inside the dashboard. */
const noSidewaysScroll = (page: Page) => page.evaluate(() => {
  const d = document.documentElement, p = document.querySelector('[data-testid="ekd-page"]') as HTMLElement | null;
  return d.scrollWidth <= d.clientWidth + 1 && (!p || p.scrollWidth <= p.clientWidth + 1);
});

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
    await expect(page.getByTestId('ekd-period-custom')).toHaveAttribute('aria-selected', 'false');
    const now = Date.now();
    await expect(page.getByTestId('ekd-range-line'), 'EKD-01: the header names the days').toHaveText(`${fmtTitle(istDate(now, 6), istDate(now, 0))} · India time`);
    await waitReady(page);
    await expect(page.getByTestId('ekd-updated')).toContainText('Updated');
    await page.getByTestId('ekd-period-today').click();
    await expect(page.getByTestId('ekd-period-today')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('ekd-range-line'), 'EKD-01: Today is one day').toHaveText(`${fmtDay(istDate(now, 0), true)} · India time`);
    const o = await oracle('today');

    const su = page.getByTestId('ekd-card-signups');
    expect(await totalOf(su), 'EKD-01: sign-ups today').toBe(o.signups.total);
    for (const s of ['web', 'android', 'ios'] as const) await expect(splitValue(su, s), `EKD-01: sign-ups ${s}`).toHaveText(o.signups.split[s]);
    // TV is listed only when someone signed up on TV.
    await expectSplit(su, 'tv', o.signups.split.tv === '0' ? '—' : o.signups.split.tv, 'EKD-01: sign-ups');
    await expect(su.getByTestId('ekd-what')).toHaveText('new accounts');

    const fv = page.getByTestId('ekd-card-firstvideo');
    expect(o.first, 'EKD-01 precondition: there are sign-ups today').not.toBeNull();
    expect(await totalOf(fv), 'EKD-01: first video within 24 h').toBe(o.first!.total);
    for (const s of SURFACES) await expectSplit(fv, s, o.first!.split[s], 'EKD-01: first video');

    const aw = page.getByTestId('ekd-card-avgwatch');
    expect(o.avg, 'EKD-01 precondition: someone watched today').not.toBeNull();
    expect(await totalOf(aw), 'EKD-01: avg watch time').toBe(o.avg!.total.replace(/\s/g, ''));
    await expect(aw.getByTestId('ekd-extra'), 'EKD-01: active users').toContainText(`${o.avg!.users} active users`);
    for (const s of SURFACES) await expectSplit(aw, s, o.avg!.split[s], 'EKD-01: avg watch');
    // [NEGATIVE CONTROL] the app watcher whose only login is a website login: phone not known.
    expect(o.avg!.unknownUsers, 'EKD-01 oracle: at least the seeded unknown-phone watcher').toBeGreaterThanOrEqual(1);
    await expect(aw.getByTestId('ekd-unknown'), 'EKD-01: the unknown phone is said, not guessed').toContainText('phone not known');

    const co = page.getByTestId('ekd-card-completion');
    expect(await totalOf(co), 'EKD-01: completion').toBe(o.completion!.total);
    await expect(co.getByTestId('ekd-what')).toContainText(`of ${o.completion!.plays} plays reached 90%`);
    for (const s of SURFACES) await expectSplit(co, s, o.completion!.split[s], 'EKD-01: completion');

    await expect(page.getByTestId('ekd-card-installs').getByTestId('ekd-total'), 'EKD-01: installs has its number (EKD-06 checks it)').toBeVisible();
    await expect(page.getByTestId('ekd-card-installs'), 'EKD-01: installs is no longer coming soon').not.toContainText('Coming soon');
    await expect(page.getByTestId('ekd-page'), 'EKD-01: Top cities was removed (2026-12-09)').not.toContainText('Top cities');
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
    for (const s of SURFACES) await expectSplit(re, s, o.retention!.split[s], 'EKD-02: retention');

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
      await expect(page.getByTestId('ekd-card-paid').getByTestId('ekd-card-empty')).toContainText('No sign-ups, and nobody moved to paid, in this period yet');
      await expect(page.locator('[data-testid="ekd-page"]'), 'EKD-05: never NaN').not.toContainText('NaN');
      // An all-zero chart is still drawn, flat on the baseline, with nothing marked as the peak.
      const g = await chartValues(page.getByTestId('ekd-signups-chart'));
      expect(g.values, 'EKD-05: seven zero points').toEqual([0, 0, 0, 0, 0, 0, 0]);
      expect(g.peak, 'EKD-05: no peak when nobody signed up').toBeNull();
      expect(g.markup, 'EKD-05: no NaN in the chart').not.toContain('NaN');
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
      await expect(splitCell(ins, 'tv'), `EKD-06 ${period}: TV is not in the total`).toContainText('not in total');
      await expect(splitCell(ins, 'web'), `EKD-06 ${period}: no website installs`).toHaveCount(0);
      await expect(ins.getByTestId('ekd-what'), `EKD-06 ${period}: the days it covers`).toHaveText(o.line);
    }
    // [NEGATIVE CONTROLS] today's doc (50+50), the App-Store-only days and the day 40 back never reach the total.
    expect(installsOracle('30d').total, 'EKD-06 oracle sanity: 30 days excludes today and day 40').toBe(fmtCount(9 + 2 + 6 + 4 + 4 + 4 + 9 + 8 + 9 + 8 + 5 + 6 + 8 + 7 + 3 + 1 + 5 + 7 + 1 + 7 + 4 + 0 + 0));

    // Every card and Top videos explains itself: keyboard focus shows the (i) panel, Esc closes it.
    await expect(page.getByTestId('ekd-info'), 'EKD-06: eight cards + Top videos have an (i)').toHaveCount(9);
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
      await expect(page.getByTestId('ekd-installs-chart'), 'EKD-07: no chart without numbers').toHaveCount(0);
      await expect(page.locator('[data-testid="ekd-page"]'), 'EKD-07: never NaN').not.toContainText('NaN');
    } finally {
      await none.dispose();
    }
  });

  test('EKD-08 Charts: sign-ups points are the oracle buckets and add up to the card, the peak is marked; installs bars add up', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openKpis(page);
    await waitReady(page);
    await expect(page.getByTestId('ekd-top-row').first()).toBeVisible({ timeout: 60_000 });
    const o7 = await oracle('7d');

    // Sign-ups, Last 7 days: one point per day, each the oracle's count, adding up to the card.
    const chart = page.getByTestId('ekd-signups-chart');
    await expect(chart, 'EKD-08: the sign-ups chart is drawn').toBeVisible();
    const g7 = await chartValues(chart);
    expect(g7.values, 'EKD-08: one point per day, each the oracle\'s sign-ups that day').toEqual(o7.buckets);
    expect(String(g7.values.reduce((a, b) => a + b, 0)), 'EKD-08: the points add up to the card').toBe(await totalOf(page.getByTestId('ekd-card-signups')));
    expect(g7.markup, 'EKD-08: no NaN in the sign-ups chart').not.toContain('NaN');
    const max7 = Math.max(...o7.buckets);
    if (max7 > 0) await expect(chart.getByTestId('ekd-signups-peak'), 'EKD-08: the peak day is marked with its count').toHaveText(String(max7));
    else await expect(chart.getByTestId('ekd-signups-peak')).toHaveCount(0);

    // Hover: every day's point shows "<its axis label> · <its count>"; leaving the chart hides it.
    const hits = chart.getByTestId('ekd-signups-hit');
    const hover = chart.getByTestId('ekd-signups-hover');
    await expect(hits, 'EKD-08: one hover strip per day').toHaveCount(o7.buckets.length);
    await page.mouse.move(2, 2);   // the pointer may still rest on the chart from an earlier click
    await expect(hover, 'EKD-08: nothing is shown while the pointer is off the chart').toHaveCount(0);
    const axis = (await chart.locator(':scope > text').allTextContents()).map(t => flat(t));
    expect(axis.length, 'EKD-08 precondition: Last 7 days labels every day').toBe(o7.buckets.length);
    for (let i = 0; i < o7.buckets.length; i++) {
      await hits.nth(i).hover();
      await expect(hover, `EKD-08: hovering ${axis[i]} shows its count`).toHaveText(`${axis[i]} · ${o7.buckets[i]}`);
    }
    await hits.nth(Math.max(0, o7.buckets.indexOf(Math.max(...o7.buckets)) - 1)).hover();
    await shoot(page, 'built-hover.png');
    await page.mouse.move(2, 2);
    await expect(hover, 'EKD-08: leaving the chart hides the count').toHaveCount(0);

    // Installs: one stacked bar per day of the installs window; Android / iPhone per day add up to the card.
    const io = installsOracle('7d');
    const bars = page.getByTestId('ekd-installs-chart');
    await expect(bars, 'EKD-08: the installs chart is drawn').toBeVisible();
    const titles = (await bars.locator('title').allTextContents()).map(t => flat(t));
    expect(titles, 'EKD-08: one bar per day of the window, Android / iPhone per day').toEqual(io.bars);
    const per = (re: RegExp) => titles.reduce((n, t) => n + Number(re.exec(t)?.[1] || 0), 0);
    expect(fmtCount(per(/Android (\d+)/)), 'EKD-08: the Android bars add up to the card').toBe(io.android);
    expect(fmtCount(per(/iPhone (\d+)/)), 'EKD-08: the iPhone bars add up to the card').toBe(io.ios);
    expect(await bars.evaluate(e => e.outerHTML), 'EKD-08: no NaN in the installs chart').not.toContain('NaN');

    // The layout holds at 1440, 1280 and 1024 wide: no sideways scroll, no NaN.
    await shoot(page, 'built-full.png');
    for (const width of [1440, 1280, 1024]) {
      await page.setViewportSize({ width, height: 900 });
      await expect.poll(() => noSidewaysScroll(page), { message: `EKD-08: no sideways scroll at ${width}` }).toBe(true);
      await expect(page.getByTestId('ekd-page'), `EKD-08: never NaN at ${width}`).not.toContainText('NaN');
      expect((await chartValues(chart)).values, `EKD-08: the chart redraws at ${width} with the same points`).toEqual(o7.buckets);
    }
    await shoot(page, 'built-1024.png');
    await page.setViewportSize({ width: 1440, height: 900 });

    // Today: one point per India hour from midnight up to now.
    await page.getByTestId('ekd-period-today').click();
    const ot = await oracle('today');
    const gt = await chartValues(chart);
    expect(gt.values.length, 'EKD-08: Today has one point per hour so far').toBeGreaterThanOrEqual(ot.buckets.length - 1);
    expect(gt.values.length).toBeLessThanOrEqual(ot.buckets.length);
    expect(gt.values, 'EKD-08: each hour is the oracle\'s sign-ups that hour').toEqual(ot.buckets.slice(0, gt.values.length));
    expect(String(gt.values.reduce((a, b) => a + b, 0)), 'EKD-08: Today\'s points add up to the card').toBe(await totalOf(page.getByTestId('ekd-card-signups')));
    expect(gt.markup).not.toContain('NaN');
    await expect(chart.getByTestId('ekd-signups-hit'), 'EKD-08: Today has one hover strip per hour').toHaveCount(gt.values.length);
    await chart.getByTestId('ekd-signups-hit').last().hover();
    await expect(chart.getByTestId('ekd-signups-hover'), 'EKD-08: hovering the latest hour shows its count')
      .toHaveText(new RegExp(`^\\d{2}:00 · ${gt.values[gt.values.length - 1]}$`));
    await page.mouse.move(2, 2);
    // Installs for Today: the one latest day both stores reported, one bar.
    expect((await bars.locator('title').allTextContents()).map(t => flat(t)), 'EKD-08: Today = one bar').toEqual(installsOracle('today').bars);
  });

  test('EKD-09 Ring cards, avg-watch bars, Top videos rows and the folded notes', async ({ page }) => {
    await openKpis(page);
    await waitReady(page);
    const o = await oracle('7d');
    const C = 2 * Math.PI * 48;

    // Ring cards: the % in the centre, the ring filled to it, one chip per platform with a value.
    for (const [id, v] of [['ekd-card-firstvideo', o.first], ['ekd-card-completion', o.completion], ['ekd-card-retention', o.retention]] as const) {
      const card = page.getByTestId(id);
      expect(v, `EKD-09 precondition: ${id} has a number in Last 7 days`).not.toBeNull();
      await expect(card.getByTestId('ekd-ring'), `EKD-09: ${id} draws one ring`).toHaveCount(1);
      expect(await totalOf(card), `EKD-09: ${id} shows the % in the ring`).toBe(v!.total);
      expect(await dashOf(card.getByTestId('ekd-ring')), `EKD-09: ${id} ring filled to ${v!.total}`).toBeCloseTo((v!.raw / 100) * C, 0);
      for (const s of SURFACES) await expectSplit(card, s, v!.split[s], `EKD-09: ${id} chips`);
    }

    // Avg watch: one bar per platform with watchers; the longest average fills the track to 90%, the rest in proportion.
    const aw = page.getByTestId('ekd-card-avgwatch');
    const shown = SURFACES.filter(s => o.avg!.avgBy[s] !== null);
    await expect(aw.getByTestId('ekd-watch-bar'), 'EKD-09: one bar per platform with watchers').toHaveCount(shown.length);
    const topAvg = Math.max(...shown.map(s => o.avg!.avgBy[s]!));
    for (const s of shown) {
      const width = await splitCell(aw, s).getByTestId('ekd-watch-bar').evaluate(e => parseFloat((e.firstElementChild as HTMLElement).style.width));
      expect(width, `EKD-09: the ${s} bar is in proportion`).toBeCloseTo((o.avg!.avgBy[s]! / topAvg) * 90, 1);
    }

    // Top videos: rank badges (top 3 gold), a play tile per row, the watch-time bar split by platform, a mini ring.
    const rows = page.getByTestId('ekd-top-videos').getByTestId('ekd-top-row');
    const n = await rows.count();
    expect(n, 'EKD-09 precondition: several videos were watched').toBeGreaterThanOrEqual(4);
    expect(await page.getByTestId('ekd-top-rank').allTextContents(), 'EKD-09: ranks 1..n').toEqual(Array.from({ length: n }, (_, i) => String(i + 1)));
    for (let i = 0; i < n; i++) {
      const rank = rows.nth(i).getByTestId('ekd-top-rank');
      if (i < 3) await expect(rank, `EKD-09: #${i + 1} is gold`).toHaveClass(/kpi-rank--gold/);
      else await expect(rank, `EKD-09: #${i + 1} is not gold`).not.toHaveClass(/kpi-rank--gold/);
    }
    await expect(page.getByTestId('ekd-top-thumb'), 'EKD-09: a play tile per row').toHaveCount(n);
    const first = rows.first();
    const tv = o.video(V.top.id);
    await expect(first.getByTestId('ekd-top-name')).toHaveText(V.top.name);
    const segs = first.getByTestId('ekd-top-split').locator('span[class*="kpi-c-"]');
    await expect(segs, 'EKD-09: the #1 watch-time bar has one piece per platform it was played on').toHaveCount(Object.keys(tv.bySec).length);
    const widths = await segs.evaluateAll(els => els.map(e => parseFloat((e as HTMLElement).style.width)));
    expect(widths.reduce((a, b) => a + b, 0), 'EKD-09: the #1 bar is full length').toBeCloseTo(100, 0);
    // Hovering a piece of the bar names its platform and time ("Website · 40 h"), pieces in the order Website,
    // Android, iPhone, TV, phone not known — one label at a time, hidden again when the pointer leaves.
    const NAME: Record<string, string> = { ...LABEL, unknown: 'Phone not known' };
    const order = ['web', 'android', 'ios', 'tv', 'unknown'].filter(b => (tv.bySec[b] || 0) > 0);
    const tips = first.getByTestId('ekd-top-tip');
    const shownTips = first.locator('[data-testid="ekd-top-tip"]:visible');
    await expect(shownTips, 'EKD-09: no platform label before hovering').toHaveCount(0);
    for (let i = 0; i < order.length; i++) {
      await segs.nth(i).hover();
      await expect(segs.nth(i), `EKD-09: piece ${i + 1} is ${NAME[order[i]]}'s colour`).toHaveClass(new RegExp(`kpi-c-${order[i]}`));
      await expect(tips.nth(i), `EKD-09: hovering piece ${i + 1} shows ${NAME[order[i]]}`).toBeVisible();
      await expect(tips.nth(i)).toHaveText(`${NAME[order[i]]} · ${fmtHours(tv.bySec[order[i]])}`);
      await expect(shownTips, 'EKD-09: one platform label at a time').toHaveCount(1);
      if (i === 0 && SHOTS) await page.screenshot({ path: `${SHOTS}/built-top-hover.png` });   // viewport only: a resize would drop :hover
    }
    await page.mouse.move(2, 2);
    await expect(shownTips, 'EKD-09: the label hides when the pointer leaves').toHaveCount(0);
    expect(await dashOf(first.getByTestId('ekd-top-ring')), 'EKD-09: the mini ring is filled to the completion').toBeCloseTo(((tv.completion ?? 0) / 100) * 2 * Math.PI * 14, 0);

    // A 0% ring draws no arc (a round line cap would leave a dot): the Unknown Phone video, 0 of 2 plays finished.
    expect(o.video(V.unk.id).completion, 'EKD-09 precondition: the seeded 0% video').toBe(0);
    const zeroRow = rows.filter({ has: page.getByTestId('ekd-top-name').filter({ hasText: V.unk.name }) });
    await expect(zeroRow.getByTestId('ekd-top-completion')).toHaveText('0%');
    await expect(zeroRow.getByTestId('ekd-top-ring').locator('circle').nth(1), 'EKD-09: a 0% mini ring has no arc').toBeHidden();
    await expect(first.getByTestId('ekd-top-ring').locator('circle').nth(1), 'EKD-09: a 33% mini ring has its arc').toBeVisible();

    // "How these are counted" is folded until opened.
    const notes = page.getByTestId('ekd-notes');
    expect(await notes.evaluate(e => (e as HTMLDetailsElement).open), 'EKD-09: the notes start folded').toBe(false);
    await page.getByTestId('ekd-notes-toggle').click();
    expect(await notes.evaluate(e => (e as HTMLDetailsElement).open), 'EKD-09: the toggle opens them').toBe(true);
    await expect(notes.getByText('phone not known').first(), 'EKD-09: and the list shows').toBeVisible();
  });

  test('EKD-10 Custom range: quick picks fill From / To; Last month applies and every card equals the oracle for those days', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openKpis(page);
    await waitReady(page);
    const now = Date.now();
    const today = istDate(now, 0), earliest = earliestOf(today), lm = lastMonthOf(today);
    const btn = page.getByTestId('ekd-period-custom');
    await expect(btn).toHaveText('Custom range');
    await expect(btn).toHaveAttribute('aria-expanded', 'false');
    await btn.click();
    await expect(page.getByTestId('ekd-range-pop'), 'EKD-10: the popover opens').toBeVisible();
    await expect(btn).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByTestId('ekd-range-earliest'), 'EKD-10: the allowed span is named').toHaveText(`Earliest ${fmtDay(earliest, true)} · latest today`);
    // The draft starts from the current period (Last 7 days).
    await expect(page.getByTestId('ekd-range-from')).toHaveValue(istDate(now, 6));
    await expect(page.getByTestId('ekd-range-to')).toHaveValue(today);
    // The quick picks fill From / To.
    const picks: Array<[string, string, string]> = [
      ['ekd-range-quick-14d', addDay(today, -13), today],
      ['ekd-range-quick-month', `${today.slice(0, 8)}01`, today],
      ['ekd-range-quick-3m', earliest, today],
      ['ekd-range-quick-lastmonth', lm.from, lm.to],
    ];
    for (const [id, from, to] of picks) {
      if (id === 'ekd-range-quick-14d') await page.getByTestId('ekd-range-quick-14d').click();
      if (id === 'ekd-range-quick-month') await page.getByTestId('ekd-range-quick-month').click();
      if (id === 'ekd-range-quick-3m') await page.getByTestId('ekd-range-quick-3m').click();
      if (id === 'ekd-range-quick-lastmonth') await page.getByTestId('ekd-range-quick-lastmonth').click();
      await expect(page.getByTestId('ekd-range-from'), `EKD-10: ${id} → From`).toHaveValue(from);
      await expect(page.getByTestId('ekd-range-to'), `EKD-10: ${id} → To`).toHaveValue(to);
      await expect(page.getByTestId(id), `EKD-10: ${id} is the pressed pick`).toHaveAttribute('aria-pressed', 'true');
    }
    await expect(page.getByTestId('ekd-range-quick-14d')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByTestId('ekd-range-error')).toHaveCount(0);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/built-range.png` });

    await page.getByTestId('ekd-range-apply').click();
    await expect(page.getByTestId('ekd-range-pop'), 'EKD-10: Apply closes it').toHaveCount(0);
    await expect(btn, 'EKD-10: the button shows the range').toHaveText(fmtRange(lm.from, lm.to));
    await expect(btn).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('ekd-period-7d'), 'EKD-10: Last 7 days is no longer selected').toHaveAttribute('aria-selected', 'false');
    await expect(page.getByTestId('ekd-range-line'), 'EKD-10: the header shows the range').toHaveText(`${fmtTitle(lm.from, lm.to)} · India time`);
    await expect(btn, 'EKD-10: focus returns to the button').toBeFocused();

    const o = await oracle(lm);
    expect(o.first, 'EKD-10 precondition: the seeded last-month sign-up').not.toBeNull();
    await expectCards(page, o, installsOracle(lm), 'EKD-10 last month');
    // The chart follows the range: one point per day of last month.
    const g = await chartValues(page.getByTestId('ekd-signups-chart'));
    expect(g.values.length, 'EKD-10: one point per day of the month (no dots past 31, but never more)').toBeLessThanOrEqual(31);
    if (g.values.length) expect(g.values, 'EKD-10: the points are last month\'s sign-ups per day').toEqual(o.buckets);
    expect(g.markup).not.toContain('NaN');
    await expect(page.getByTestId('ekd-page'), 'EKD-10: never NaN').not.toContainText('NaN');

    // A range ending today (the stores have not reported the last days yet): Installs keeps the chosen start and stops
    // on the latest day both stores reported — "<chosen start> – <latest>, to the latest day both reported".
    const f14 = addDay(today, -13);
    await applyRange(page, f14, today);
    await expect(btn, 'EKD-10: the button shows the 14-day range').toHaveText(fmtRange(f14, today));
    const io14 = installsOracle({ from: f14, to: today });
    expect(io14.line, 'EKD-10 oracle sanity: Installs starts on the chosen day').toContain(`· ${fmtDay(f14)} – `);
    await expectCards(page, await oracle({ from: f14, to: today }), io14, 'EKD-10 range ending today');
    // A range wholly after the latest reported day: nothing to show yet.
    await applyRange(page, today, today);
    await expect(page.getByTestId('ekd-card-installs').getByTestId('ekd-card-empty'), 'EKD-10: today only → no store numbers yet')
      .toContainText('No store numbers yet', { timeout: 60_000 });
  });

  test('EKD-11 Custom range calendar: two clicks (swapped when earlier), only allowed days, the earliest-day guard; Esc / Cancel / outside close', async ({ page }) => {
    await openKpis(page);
    await waitReady(page);
    const now = Date.now();
    const today = istDate(now, 0), earliest = earliestOf(today);
    const line7 = `${fmtTitle(istDate(now, 6), today)} · India time`;
    const btn = page.getByTestId('ekd-period-custom');
    const day = (d: string) => page.getByTestId('ekd-cal-day').and(page.locator(`[data-day="${d}"]`));
    const from = page.getByTestId('ekd-range-from'), to = page.getByTestId('ekd-range-to'), apply = page.getByTestId('ekd-range-apply');
    /** Every day shown can be picked exactly when it lies between the earliest day and today. */
    const checkDays = async (msg: string) => {
      const days = await page.getByTestId('ekd-cal-day').evaluateAll(els => els.map(e => ({ day: e.getAttribute('data-day') || '', off: (e as HTMLButtonElement).disabled })));
      expect(days.length, `${msg}: two months of days`).toBeGreaterThanOrEqual(56);
      for (const d of days) expect(d.off, `${msg}: ${d.day} ${d.off ? 'disabled' : 'enabled'}`).toBe(d.day < earliest || d.day > today);
    };

    await btn.click();
    await expect(page.getByTestId('ekd-range-pop')).toBeVisible();
    // Two months: last month and this one; nothing after this month.
    const prevMonthDay = `${lastMonthOf(today).from}`;
    await expect(page.getByTestId('ekd-cal-month'), 'EKD-11: last month and this month').toHaveText([monthTitle(prevMonthDay), monthTitle(today)]);
    await expect(page.getByTestId('ekd-cal-next'), 'EKD-11: no month after this one').toBeDisabled();
    await expect(page.getByTestId('ekd-cal-prev')).toBeEnabled();
    await checkDays('EKD-11 this view');
    await expect(day(today), 'EKD-11: today is marked').toHaveAttribute('aria-current', 'date');

    // First click = From, second (an earlier day) = To after swapping.
    const late = addDay(today, -3), early = addDay(today, -5);
    await day(late).click();
    await expect(from, 'EKD-11: the first click sets From').toHaveValue(late);
    await expect(to, 'EKD-11: … and clears To').toHaveValue('');
    await expect(apply, 'EKD-11: no To yet → Apply disabled').toBeDisabled();
    await day(early).click();
    await expect(from, 'EKD-11: an earlier second click becomes From').toHaveValue(early);
    await expect(to, 'EKD-11: … and the first click becomes To').toHaveValue(late);
    await expect(apply).toBeEnabled();
    for (const d of [early, addDay(today, -4), late]) await expect(day(d).locator('..'), `EKD-11: ${d} is in the selected range`).toHaveAttribute('aria-selected', 'true');
    await expect(day(addDay(today, -6)).locator('..'), 'EKD-11: the day before From is not').toHaveAttribute('aria-selected', 'false');

    // A disabled day (after today here, if this month has one) can't be picked.
    const off = page.getByTestId('ekd-cal-day').and(page.locator('[disabled]'));
    if (await off.count()) {
      await off.first().click({ force: true });
      await expect(from, 'EKD-11: a disabled day changes nothing').toHaveValue(early);
      await expect(to).toHaveValue(late);
    }
    // Back to the earliest month: the days before the earliest day are disabled, the earliest day itself is not.
    const monthNo = (d: string) => +d.slice(0, 4) * 12 + +d.slice(5, 7) - 1;
    for (let m = monthNo(today) - 2; m >= monthNo(earliest); m--) {
      await page.getByTestId('ekd-cal-prev').click();
      const shown = `${Math.floor(m / 12)}-${pad2((m % 12) + 1)}-01`;
      await expect(page.getByTestId('ekd-cal-month').first(), `EKD-11: Previous month → ${monthTitle(shown)}`).toHaveText(monthTitle(shown));
    }
    await expect(page.getByTestId('ekd-cal-prev'), 'EKD-11: no month before the earliest one').toBeDisabled();
    await expect(page.getByTestId('ekd-cal-next')).toBeEnabled();
    await expect(page.getByTestId('ekd-cal-month').first(), 'EKD-11: the first month is the earliest day\'s').toHaveText(monthTitle(earliest));
    await checkDays('EKD-11 earliest view');
    await expect(day(earliest)).toBeEnabled();
    if (earliest.slice(8) !== '01') {
      await expect(day(addDay(earliest, -1)), 'EKD-11: the day before the earliest is disabled').toBeDisabled();
      await day(addDay(earliest, -1)).click({ force: true });
      await expect(from, 'EKD-11: … and picking it changes nothing').toHaveValue(early);
    }

    // A start before the earliest day: the field goes red, the error line, Apply disabled.
    await from.fill(addDay(earliest, -1));
    await expect(page.getByTestId('ekd-range-error'), 'EKD-11: the error names the earliest day').toHaveText(`Pick a start on or after ${fmtDay(earliest, true)}.`);
    await expect(from).toHaveAttribute('aria-invalid', 'true');
    await expect(apply, 'EKD-11: Apply disabled').toBeDisabled();
    await from.fill(earliest);
    await expect(page.getByTestId('ekd-range-error'), 'EKD-11: the earliest day itself is fine').toHaveCount(0);
    await expect(apply).toBeEnabled();
    // From after To: Apply disabled, no new sentence.
    await from.fill(today);
    await to.fill(addDay(today, -1));
    await expect(apply, 'EKD-11: From after To → Apply disabled').toBeDisabled();
    await expect(page.getByTestId('ekd-range-error')).toHaveCount(0);

    // Esc closes without changing the period, and focus returns to the button.
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('ekd-range-pop'), 'EKD-11: Esc closes it').toHaveCount(0);
    await expect(btn).toBeFocused();
    await expect(page.getByTestId('ekd-period-7d'), 'EKD-11: Esc keeps Last 7 days').toHaveAttribute('aria-selected', 'true');
    await expect(btn).toHaveText('Custom range');
    await expect(page.getByTestId('ekd-range-line')).toHaveText(line7);
    // Cancel: the same.
    await btn.click();
    await page.getByTestId('ekd-range-quick-14d').click();
    await page.getByTestId('ekd-range-cancel').click();
    await expect(page.getByTestId('ekd-range-pop'), 'EKD-11: Cancel closes it').toHaveCount(0);
    await expect(btn).toBeFocused();
    await expect(page.getByTestId('ekd-period-7d'), 'EKD-11: Cancel keeps Last 7 days').toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('ekd-range-line')).toHaveText(line7);
    // An outside click: the same.
    await btn.click();
    await page.getByTestId('ekd-range-quick-3m').click();
    await page.getByRole('heading', { name: 'EiFlix KPIs', exact: true }).click();
    await expect(page.getByTestId('ekd-range-pop'), 'EKD-11: an outside click closes it').toHaveCount(0);
    await expect(page.getByTestId('ekd-period-7d')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('ekd-range-line')).toHaveText(line7);
  });

  test('EKD-12 an older range reads only the missing days, once; its numbers equal the oracle', async ({ page }) => {
    const reads: Q[] = [];
    page.on('request', r => { if (isRunQuery(r.method(), r.url())) reads.push(parseQuery(r.postData())); });
    await openKpis(page);
    await waitReady(page);
    const now = Date.now();
    const { from, to } = oldRange(now);
    const watchBase = istMidnight(now, 29), signupBase = watchBase - 7 * DAY;
    const base = reads.length;
    expect(base, 'EKD-12 precondition: the open-time reads were seen').toBeGreaterThan(0);

    await applyRange(page, from, to);
    await expect(page.getByTestId('ekd-period-custom')).toHaveText(fmtRange(from, to));
    await expect(page.getByTestId('ekd-range-line')).toHaveText(`${fmtTitle(from, to)} · India time`);
    const o = await oracle({ from, to });
    // [PRECONDITIONS] the seeded older world is what the cards must show.
    expect(o.signups.total, 'EKD-12 precondition: the two seeded sign-ups in the range').not.toBe('0');
    expect(o.first && o.avg && o.completion && o.retention, 'EKD-12 precondition: every card has a number in the range').toBeTruthy();
    const io = installsOracle({ from, to });
    expect(io.total, 'EKD-12 precondition: the seeded store days 62 and 65 back').toBe(fmtCount(7 + 3 + 4 + 6));
    await expectCards(page, o, io, 'EKD-12 older range');
    expect(io.line, 'EKD-12: a fully reported range is exactly its own days').toBe(`Play Store + App Store · ${fmtRange(from, to)}`);
    // The Android watcher's phone is named by an app login inside the range — read only for this range.
    if (o.avg!.unknownUsers === 0) await expect(page.getByTestId('ekd-card-avgwatch').getByTestId('ekd-unknown'), 'EKD-12: the phone comes from the older login read').toHaveCount(0);
    await expect(splitValue(page.getByTestId('ekd-card-avgwatch'), 'android'), 'EKD-12: the seeded Android watcher is on Android').toHaveText(o.avg!.split.android);

    // Exactly the missing days, per collection: nothing the open-time read already has.
    const older = reads.slice(base);
    const of = (c: string) => older.filter(q => q.collection === c);
    const t = (s?: string) => (s ? Date.parse(s) : NaN);
    const span = (c: string) => ({ from: Math.min(...of(c).map(q => t(q.from))), to: Math.max(...of(c).map(q => t(q.to))) });
    const startMs = dayStart(from), endMs = dayStart(addDay(to, 1));
    expect(of('content analytics').length, 'EKD-12: watches read once more').toBeGreaterThan(0);
    expect(span('content analytics'), 'EKD-12: watches — the range plus the 7 days retention looks ahead').toEqual({ from: startMs, to: endMs + 7 * DAY });
    expect(span('new_user_data'), 'EKD-12: sign-ups — the range plus its retention cohort (7 days before)').toEqual({ from: startMs - 7 * DAY, to: endMs });
    expect(of('workshoppaymentlog').map(q => [t(q.from), t(q.to)]), 'EKD-12: Master Class payments — the range itself, once').toEqual([[startMs, endMs]]);
    expect(of('new_user_data').filter(q => q.field === 'movedon').map(q => [t(q.from), t(q.to)]), 'EKD-12: moves to paid — the range itself, once').toEqual([[startMs, endMs]]);
    expect(span('loginlog'), 'EKD-12: app logins — from the range up to where the open-time read starts').toEqual({ from: startMs, to: watchBase });
    expect(of('eiflixinstalls').map(q => [q.from, q.to]), 'EKD-12: store days — the range up to the open-time read (40 days back), and the 11 days before it (the change line)')
      .toEqual([[from, istDate(now, 40)], [istDate(now, OLD_FROM_BACK + 11), from]]);
    for (const q of older.filter(x => ['content analytics', 'new_user_data', 'loginlog', 'workshoppaymentlog'].includes(x.collection))) {
      const limit = q.collection === 'new_user_data' ? signupBase : watchBase;
      expect(t(q.to), `EKD-12: ${q.collection} ${q.from}–${q.to} stays before the open-time read`).toBeLessThanOrEqual(limit);
    }

    // A second visit to the same range reads nothing.
    await page.getByTestId('ekd-period-7d').click();
    await expect.poll(() => cardValue(page.getByTestId('ekd-card-signups')), { message: 'EKD-12: Last 7 days again' }).toBe((await oracle('7d')).signups.total);
    const again = reads.length;
    await applyRange(page, from, to);
    await expectCards(page, o, io, 'EKD-12 older range again');
    expect(reads.length, 'EKD-12: the older days are kept — nothing read the second time').toBe(again);
    // [NEGATIVE CONTROL] the stores did not report every one of those days: no change is claimed.
    expect(io.change, 'EKD-12 precondition: the older store days have gaps').toBeNull();
    await expect(page.getByTestId('ekd-installs-change'), 'EKD-12: no change line').toHaveCount(0);
  });

  test('EKD-13 switching period while an older read is in flight never shows stale numbers', async ({ page }) => {
    let finished = 0;
    await openKpis(page);
    await waitReady(page);
    const now = Date.now();
    const watchBase = istMidnight(now, 29);
    const older = (q: Q) => !!q.from && Date.parse(q.from) < watchBase;
    page.on('requestfinished', r => {
      if (!isRunQuery(r.method(), r.url())) return;
      const q = parseQuery(r.postData());
      if (q.collection === 'content analytics' && older(q)) finished++;
    });
    const hold = await interceptRunQuery(page, 'content analytics', 'hold', older);
    const { from, to } = oldRange(now);
    const oOld = await oracle({ from, to });
    const o7 = await oracle('7d');
    try {
      await applyRange(page, from, to);
      await expect.poll(() => hold.seen(), { message: 'EKD-13: the older watch read is held' }).toBeGreaterThan(0);
      await expect(page.getByTestId('ekd-card-avgwatch').getByTestId('ekd-card-loading'), 'EKD-13: avg watch waits for it').toBeVisible();
      await expect(page.getByTestId('ekd-card-completion').getByTestId('ekd-card-loading')).toBeVisible();
      await expect(page.getByTestId('ekd-top-loading'), 'EKD-13: top videos waits for it').toBeVisible();
      await expect.poll(() => cardValue(page.getByTestId('ekd-card-signups')), { message: 'EKD-13: sign-ups does not wait for the watch read', timeout: 60_000 }).toBe(oOld.signups.total);

      // Switch while the read is in flight: Last 7 days shows its own numbers at once.
      await page.getByTestId('ekd-period-7d').click();
      await expect.poll(() => cardValue(page.getByTestId('ekd-card-avgwatch')), { message: 'EKD-13: Last 7 days at once', timeout: 10_000 }).toBe(want(o7.avg?.total));
      await expect.poll(() => cardValue(page.getByTestId('ekd-card-completion')), { timeout: 10_000 }).toBe(want(o7.completion?.total));

      // The late read lands — and changes nothing on Last 7 days.
      const held = hold.seen();
      hold.release();
      await expect.poll(() => finished, { message: 'EKD-13: the held read finishes', timeout: 60_000 }).toBeGreaterThanOrEqual(held);
      await page.waitForTimeout(500);
      expect(await cardValue(page.getByTestId('ekd-card-avgwatch')), 'EKD-13: the late read never overwrites Last 7 days').toBe(want(o7.avg?.total));
      expect(await cardValue(page.getByTestId('ekd-card-completion'))).toBe(want(o7.completion?.total));
      expect(await cardValue(page.getByTestId('ekd-card-signups'))).toBe(o7.signups.total);
    } finally {
      hold.release();
      await hold.dispose();
    }
    // Back to the older range: the late read was kept, so its numbers show without reading again.
    await applyRange(page, from, to);
    await expectCards(page, oOld, installsOracle({ from, to }), 'EKD-13 older range after the switch');
  });

  test('EKD-14 Sign-ups: the peak\'s count tag steps aside while a hover tag would cover it, and comes back after', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openKpis(page);
    await waitReady(page);
    const o7 = await oracle('7d');
    const max7 = Math.max(...o7.buckets), pk = o7.buckets.indexOf(max7);   // the app marks the first day with the most
    expect(max7, 'EKD-14 precondition: the world has sign-ups in the last 7 days, so a peak is marked').toBeGreaterThan(0);

    const chart = page.getByTestId('ekd-signups-chart');
    await expect(chart, 'EKD-14: the sign-ups chart is drawn').toBeVisible();
    expect((await chartValues(chart)).values, 'EKD-14 precondition: the chart shows the oracle\'s Last 7 days').toEqual(o7.buckets);
    const peak = chart.getByTestId('ekd-signups-peak');
    const peakTag = peak.locator('text');
    const hits = chart.getByTestId('ekd-signups-hit');
    const hover = chart.getByTestId('ekd-signups-hover');
    await expect(hits, 'EKD-14: one hover strip per day').toHaveCount(o7.buckets.length);
    const axis = (await chart.locator(':scope > text').allTextContents()).map(t => flat(t));
    expect(axis.length, 'EKD-14 precondition: Last 7 days labels every day').toBe(o7.buckets.length);

    await page.mouse.move(2, 2);   // the pointer may still rest on the chart
    await expect(hover, 'EKD-14: nothing is hovered').toHaveCount(0);
    await expect(peakTag, 'EKD-14: with nothing hovered the peak shows its count').toBeVisible();
    await expect(peakTag, 'EKD-14: the peak tag is the day\'s count').toHaveText(String(max7));

    // Every day: the peak day's own hover pill hides the peak's tag; a pill well clear of it leaves it shown (the few
    // units between "touching" and "well clear" are the app's breathing room — no assertion there). On Last 7 days the
    // days are ~90+ units apart at 1440, so no OTHER day's pill can reach the peak's: that path is EKD-15 (Last 30 days).
    for (let i = 0; i < o7.buckets.length; i++) {
      await hits.nth(i).hover();
      await expect(hover, `EKD-14: hovering ${axis[i]} shows its tag`).toHaveText(`${axis[i]} · ${o7.buckets[i]}`);
      await expect(peak.locator('circle'), `EKD-14: hovering ${axis[i]} keeps the peak's dot`).toBeVisible();
      const g = gapOf(await pillOf(peak), await pillOf(hover));
      expect(Number.isFinite(g.x) && Number.isFinite(g.y), `EKD-14 precondition: both pills are drawn (${axis[i]})`).toBe(true);
      const covers = g.x < 0 && g.y < 0;
      const clear = g.x >= 6 || g.y >= 4;
      if (i === pk) expect(covers, `EKD-14 precondition: the peak day's hover pill sits on the peak pill (gap ${g.x}, ${g.y})`).toBe(true);
      if (Math.abs(i - pk) >= 2) expect(clear, `EKD-14 precondition: at 1440 wide ${axis[i]} draws its pill clear of the peak's (gap ${g.x}, ${g.y})`).toBe(true);
      if (i === pk) await expect(peakTag, `EKD-14: hovering the peak day (${axis[i]}), its own count tag steps aside`).toBeHidden();
      else if (clear) await expect(peakTag, `EKD-14: hovering ${axis[i]}, clear of the peak, leaves the peak tag shown`).toBeVisible();
    }

    // Comes back: moving from the peak day to a far day shows it again while still hovering; leaving the chart too.
    const far = pk >= 2 ? 0 : o7.buckets.length - 1;
    await hits.nth(pk).hover();
    await expect(peakTag, 'EKD-14: back on the peak day, its tag steps aside again').toBeHidden();
    await hits.nth(far).hover();
    await expect(hover, `EKD-14: hovering ${axis[far]} shows its tag`).toHaveText(`${axis[far]} · ${o7.buckets[far]}`);
    await expect(peakTag, `EKD-14: moving on to ${axis[far]} brings the peak tag back`).toBeVisible();
    await hits.nth(pk).hover();
    await expect(peakTag, 'EKD-14: on the peak day once more, the tag steps aside').toBeHidden();
    await page.mouse.move(2, 2);
    await expect(hover, 'EKD-14: leaving the chart hides the hover tag').toHaveCount(0);
    await expect(peakTag, 'EKD-14: the peak tag comes back when the hover ends').toBeVisible();
    await expect(peakTag, 'EKD-14: still the peak\'s count').toHaveText(String(max7));
  });

  test('EKD-15 Sign-ups, Last 30 days: a neighbour\'s hover pill drawn over the peak\'s hides its tag; one a day away but far lower does not', async ({ page }) => {
    // Its own sign-ups (removed with the world by afterEach): 5 on the day 20 back — the peak, so the axis top is
    // niceMax(5) = 10 — and 4 on the day after. On Last 30 days the days are ~20–24 units apart at 1440, so the next
    // day's pill ("<day> · 4", 83–90 wide) sits one day to the right and only ~14 units below the peak's: on top of it.
    // The day before has no sign-ups: its pill is as close sideways but ~72 units lower — clear of it.
    const now = Date.now();
    const PEAK_BACK = 20;
    const at = (back: number, k: number) => new Date(istMidnight(now, back) + 6 * HOUR + k * MIN);
    for (let k = 0; k < 5; k++) await put('new_user_data', `${RUN}_kpi_pk${k}`, { created: at(PEAK_BACK, k), platform_name: 'eiflixweb', name: `KPI Peak ${k} ${RUN}` });
    for (let k = 0; k < 4; k++) await put('new_user_data', `${RUN}_kpi_nx${k}`, { created: at(PEAK_BACK - 1, k), platform_name: 'eiflixandroid', name: `KPI Next ${k} ${RUN}` });

    await page.setViewportSize({ width: 1440, height: 900 });
    await openKpis(page);
    await waitReady(page);
    await page.getByTestId('ekd-period-30d').click();
    await expect(page.getByTestId('ekd-period-30d'), 'EKD-15: Last 30 days is selected').toHaveAttribute('aria-selected', 'true');
    const o30 = await oracle('30d', now);
    const max30 = Math.max(...o30.buckets), pk = o30.buckets.indexOf(max30);   // the app marks the first day with the most
    expect(o30.buckets.length, 'EKD-15 precondition: Last 30 days is 30 days').toBe(30);
    expect(pk, `EKD-15 precondition: the seeded day 20 back (${fmtDay(addDay(o30.from, 29 - PEAK_BACK))}) is the peak`).toBe(29 - PEAK_BACK);

    const chart = page.getByTestId('ekd-signups-chart');
    await expect(chart, 'EKD-15: the sign-ups chart is drawn').toBeVisible();
    await expect.poll(async () => (await chartValues(chart)).values, { message: 'EKD-15 precondition: the chart shows the oracle\'s Last 30 days' }).toEqual(o30.buckets);
    const peak = chart.getByTestId('ekd-signups-peak');
    const peakTag = peak.locator('text');
    const hits = chart.getByTestId('ekd-signups-hit');
    const hover = chart.getByTestId('ekd-signups-hover');
    await expect(hits, 'EKD-15: one hover strip per day').toHaveCount(o30.buckets.length);
    // Longer than a week the labels are "20 Nov" (and thinned on the axis), so the expected tag is built from the day.
    const label = (i: number) => fmtDay(addDay(o30.from, i));

    await page.mouse.move(2, 2);   // the pointer may still rest on the chart
    await expect(hover, 'EKD-15: nothing is hovered').toHaveCount(0);
    await expect(peakTag, 'EKD-15: with nothing hovered the peak shows its count').toBeVisible();
    await expect(peakTag, 'EKD-15: the peak tag is the day\'s count').toHaveText(String(max30));

    // Every day: a hover pill drawn on top of the peak's hides its tag; one well clear of it leaves it shown. The
    // preconditions pin both paths to real days so neither branch can go quietly dead: the peak day and the day after
    // cover it; the day before overlaps it sideways only.
    for (let i = 0; i < o30.buckets.length; i++) {
      await hits.nth(i).hover();
      await expect(hover, `EKD-15: hovering ${label(i)} shows its tag`).toHaveText(`${label(i)} · ${o30.buckets[i]}`);
      await expect(peak.locator('circle'), `EKD-15: hovering ${label(i)} keeps the peak's dot`).toBeVisible();
      const g = gapOf(await pillOf(peak), await pillOf(hover));
      expect(Number.isFinite(g.x) && Number.isFinite(g.y), `EKD-15 precondition: both pills are drawn (${label(i)})`).toBe(true);
      const covers = g.x < 0 && g.y < 0;
      const clear = g.x >= 6 || g.y >= 4;
      if (i === pk || i === pk + 1) expect(covers, `EKD-15 precondition: ${label(i)}'s hover pill is drawn over the peak's (gap ${g.x}, ${g.y})`).toBe(true);
      if (i === pk - 1) expect(g.x < 0 && g.y >= 4, `EKD-15 precondition: ${label(i)}'s pill is level with the peak's sideways but well below it (gap ${g.x}, ${g.y})`).toBe(true);
      if (covers) await expect(peakTag, `EKD-15: hovering ${label(i)}, whose pill covers it, the peak tag steps aside`).toBeHidden();
      else if (clear) await expect(peakTag, `EKD-15: hovering ${label(i)}, clear of the peak, leaves the peak tag shown`).toBeVisible();
    }

    // Comes back: from the covering neighbour to the low one beside the peak, and when the hover ends.
    await hits.nth(pk + 1).hover();
    await expect(hover, `EKD-15: hovering ${label(pk + 1)} shows its tag`).toHaveText(`${label(pk + 1)} · ${o30.buckets[pk + 1]}`);
    await expect(peakTag, `EKD-15: on ${label(pk + 1)} the peak tag steps aside again`).toBeHidden();
    await hits.nth(pk - 1).hover();
    await expect(hover, `EKD-15: hovering ${label(pk - 1)} shows its tag`).toHaveText(`${label(pk - 1)} · ${o30.buckets[pk - 1]}`);
    await expect(peakTag, `EKD-15: moving on to ${label(pk - 1)} brings the peak tag back`).toBeVisible();
    await hits.nth(pk + 1).hover();
    await expect(peakTag, `EKD-15: back on ${label(pk + 1)}, it steps aside once more`).toBeHidden();
    await page.mouse.move(2, 2);
    await expect(hover, 'EKD-15: leaving the chart hides the hover tag').toHaveCount(0);
    await expect(peakTag, 'EKD-15: the peak tag comes back when the hover ends').toBeVisible();
    await expect(peakTag, 'EKD-15: still the peak\'s count').toHaveText(String(max30));
  });

  test('EKD-16 Installs: the change against the days before and the share that signed up equal the oracle', async ({ page }) => {
    await openKpis(page);
    await waitReady(page);
    const ins = page.getByTestId('ekd-card-installs');
    const change = ins.getByTestId('ekd-installs-change'), rate = ins.getByTestId('ekd-installs-rate');
    const now = Date.now();

    // Last 7 days: a rise, and the one app sign-up on those days (the website ones 3 and 9 days back are not in it).
    const i7 = installsOracle('7d'), o7 = await oracle('7d');
    expect(i7.change, 'EKD-16 precondition: Last 7 days is a rise against 7 whole days').toMatch(/^\+\d.* vs previous 7 days$/);
    expect(o7.appSignups(i7.from, i7.to), 'EKD-16 precondition: an app sign-up on those days').toBeGreaterThanOrEqual(1);
    expect(o7.appSignups(i7.from, istDate(now, 0)), 'EKD-16 precondition: … and another after them, which must not count').toBeGreaterThan(o7.appSignups(i7.from, i7.to));
    await expect(change, 'EKD-16 7d: the change').toHaveText(i7.change!);
    await expect(change.locator('b'), 'EKD-16 7d: a rise is green').toHaveClass(/kpi-delta--up/);
    await expect(rate, 'EKD-16 7d: the share that signed up').toHaveText(i7.rate(o7));

    // Today = the latest reported day: against the day before.
    await page.getByTestId('ekd-period-today').click();
    const it = installsOracle('today'), ot = await oracle('today');
    expect(it.change, 'EKD-16 precondition: one day against one day').toMatch(/vs the day before$/);
    await expect(change, 'EKD-16 today: the change').toHaveText(it.change!);
    await expect(rate, 'EKD-16 today: the share that signed up').toHaveText(it.rate(ot));

    // Last 30 days: the stores did not report every earlier day → no change is claimed; the rate stays.
    const landed = page.waitForResponse(r => { const q = parseQuery(r.request().postData()); return isRunQuery(r.request().method(), r.url()) && q.collection === 'eiflixinstalls' && !!q.to; });
    await page.getByTestId('ekd-period-30d').click();
    await (await landed).finished();   // the days before are in: a wrong change would show now
    const i30 = installsOracle('30d');
    expect(i30.change, 'EKD-16 precondition: gaps in the 30 days before').toBeNull();
    await expect(rate, 'EKD-16 30d: the share that signed up').toHaveText(i30.rate(await oracle('30d')));
    await expect(change, 'EKD-16 30d: no change over days with gaps').toHaveCount(0);

    // A range whose own days are whole and in memory, with gaps only in the days before it: no change either.
    const r8 = { from: istDate(now, 10), to: istDate(now, 3) };
    await applyRange(page, r8.from, r8.to);
    const i8 = installsOracle(r8);
    expect(i8.change, 'EKD-16 precondition: gaps only in the 8 days before').toBeNull();
    await expect(rate, 'EKD-16 8 days: the share that signed up').toHaveText(i8.rate(await oracle(r8)));
    await expect(ins.getByTestId('ekd-what')).toHaveText(i8.line);
    await expect(change, 'EKD-16 8 days: no change against days with gaps').toHaveCount(0);

    // A 3-day range the stores have fully reported: a fall.
    const r3 = { from: istDate(now, 5), to: istDate(now, 3) };
    await applyRange(page, r3.from, r3.to);
    const i3 = installsOracle(r3);
    expect(i3.change, 'EKD-16 precondition: the 3 days are a fall').toMatch(/^−\d.* vs previous 3 days$/);
    await expect(change, 'EKD-16 range: the change').toHaveText(i3.change!);
    await expect(change.locator('b'), 'EKD-16 range: a fall is red').toHaveClass(/kpi-delta--down/);
    await expect(rate, 'EKD-16 range: the share that signed up').toHaveText(i3.rate(await oracle(r3)));
    await expect(page.getByTestId('ekd-page'), 'EKD-16: never NaN').not.toContainText('NaN');
  });

  test('EKD-17 Installs never waits for, or fails with, its two extra lines', async ({ page }) => {
    expected = [/EiFlix KPIs: the older installs read failed/, /status of 500/];
    const ins = page.getByTestId('ekd-card-installs');
    const change = ins.getByTestId('ekd-installs-change'), rate = ins.getByTestId('ekd-installs-rate');
    const hold = await interceptRunQuery(page, 'new_user_data', 'hold');
    // Only a read of older store days has an end date; the open-time read does not.
    const fail = await interceptRunQuery(page, 'eiflixinstalls', 'fail', q => !!q.to);
    try {
      await openKpis(page);
      await expect(ins.getByTestId('ekd-total'), 'EKD-17: the number shows while the sign-ups are still being read').toHaveText(installsOracle('7d').total, { timeout: 60_000 });
      await expect.poll(() => hold.seen(), { message: 'EKD-17: the sign-up read is held' }).toBeGreaterThan(0);
      await expect(change, 'EKD-17: the change needs no sign-ups').toHaveText(installsOracle('7d').change!);
      await expect(rate, 'EKD-17: no share before the sign-ups are in').toHaveCount(0);
      hold.release();
      await expect(rate, 'EKD-17: … and it appears once they are').toHaveText(installsOracle('7d').rate(await oracle('7d')), { timeout: 60_000 });

      // Last 30 days needs older store days for the change: that read fails → the card is fine without the line.
      expect(fail.seen(), 'EKD-17 precondition: Last 7 days reads no older store days').toBe(0);
      await page.getByTestId('ekd-period-30d').click();
      await expect.poll(() => fail.seen(), { message: 'EKD-17: the older store days are asked for' }).toBeGreaterThan(0);
      await expect(ins.getByTestId('ekd-total'), 'EKD-17: the number is there').toHaveText(installsOracle('30d').total);
      await expect(rate, 'EKD-17: the share is there').toHaveText(installsOracle('30d').rate(await oracle('30d')));
      await expect(ins.getByTestId('ekd-card-error'), 'EKD-17: the card does not say it failed').toHaveCount(0);
      await expect(change, 'EKD-17: only the change is missing').toHaveCount(0);

      // That failure must not stick: a range over those very days reads them itself and shows its number.
      await fail.dispose();
      const r = { from: istDate(Date.now(), 45), to: istDate(Date.now(), 35) };
      await applyRange(page, r.from, r.to);
      await expect(ins.getByTestId('ekd-what'), 'EKD-17: the range has its own days').toHaveText(installsOracle(r).line, { timeout: 30_000 });
      await expect(ins.getByTestId('ekd-total'), 'EKD-17: … and its number').toHaveText(installsOracle(r).total);

      // Back on Last 30 days the days before are asked for again. Held this time: the number does not wait for them.
      const slow = await interceptRunQuery(page, 'eiflixinstalls', 'hold', q => !!q.to);
      try {
        await page.getByTestId('ekd-period-30d').click();
        await expect.poll(() => slow.seen(), { message: 'EKD-17: the days before are read again' }).toBeGreaterThan(0);
        await expect(ins.getByTestId('ekd-card-loading'), 'EKD-17: the card does not go back to loading').toHaveCount(0);
        await expect(ins.getByTestId('ekd-total'), 'EKD-17: the number shows at once').toHaveText(installsOracle('30d').total, { timeout: 2_000 });
        await expect(rate, 'EKD-17: and the share').toHaveText(installsOracle('30d').rate(await oracle('30d')));
      } finally {
        slow.release();
        await slow.dispose();
      }
    } finally {
      hold.release();
      await hold.dispose();
      await fail.dispose().catch(() => undefined);
    }
  });

  test('EKD-18 Day-7 retention is n/a for Today; completion names the average watched; Top videos name the length', async ({ page }) => {
    await openKpis(page);
    await waitReady(page);
    const re = page.getByTestId('ekd-card-retention'), co = page.getByTestId('ekd-card-completion');
    const isNa = async (msg: string) => {
      await expect(re.getByTestId('ekd-none'), `${msg}: n/a in the ring`).toHaveText('n/a');
      await expect(re.getByTestId('ekd-card-empty'), `${msg}: and why`).toHaveText('Too soon to tell for Today. Pick Last 7 days or Last 30 days.');
      await expect(re.getByTestId('ekd-total'), `${msg}: no %`).toHaveCount(0);
      await expect(re.getByTestId('ekd-split-cell'), `${msg}: no platform chips`).toHaveCount(0);
      await expect(re.getByTestId('ekd-ring').locator('circle').nth(1), `${msg}: an empty ring`).toBeHidden();
    };
    const o7 = await oracle('7d');
    expect(await totalOf(re), 'EKD-18: Last 7 days has its number').toBe(o7.retention!.total);
    await expect(co.getByTestId('ekd-extra'), 'EKD-18: the average watched, Last 7 days').toHaveText(`Average watched: ${o7.completion!.average} of a video`);
    expect(o7.completion!.average, 'EKD-18 precondition: the average is not the 90% share').not.toBe(o7.completion!.total);

    // Top videos: each length as the oracle has it; none for the video whose length was never recorded.
    const row = (name: string) => page.getByTestId('ekd-top-row').filter({ has: page.getByTestId('ekd-top-name').filter({ hasText: name }) });
    expect([o7.video(V.top.id).length, o7.video(V.done.id).length, o7.video(V.nol.id).length], 'EKD-18 precondition: the seeded lengths').toEqual([3600, 600, null]);
    await expect(row(V.top.name).getByTestId('ekd-top-length'), 'EKD-18: an hour').toHaveText('Length: 1 h');
    await expect(row(V.done.name).getByTestId('ekd-top-length'), 'EKD-18: ten minutes').toHaveText('Length: 10 min');
    await expect(row(V.nol.name), 'EKD-18: the video without a length is listed').toHaveCount(1);
    await expect(row(V.nol.name).getByTestId('ekd-top-length'), 'EKD-18: … and claims none').toHaveCount(0);

    await page.getByTestId('ekd-period-today').click();
    await isNa('EKD-18 Today');
    await shoot(page, 'built-today.png');
    const ot = await oracle('today');
    if (ot.completion) await expect(co.getByTestId('ekd-extra'), 'EKD-18: the average watched, Today').toHaveText(`Average watched: ${ot.completion.average} of a video`);
    else await expect(co.getByTestId('ekd-card-empty'), 'EKD-18: just after midnight nothing was played yet').toBeVisible();
    await page.getByTestId('ekd-period-7d').click();
    await expect.poll(() => cardValue(re), { message: 'EKD-18: back on Last 7 days it has its number again' }).toBe(o7.retention!.total);
    const today = istDate(Date.now(), 0);
    await applyRange(page, today, today);
    await isNa('EKD-18 a range of today alone');
  });

  test('EKD-19 Free → Paid conversion: people moved to paid ÷ sign-ups of the same period; waits and fails alone', async ({ page }) => {
    expected = [/EiFlix KPIs: the paid read failed/, /status of 500/];
    const pa = page.getByTestId('ekd-card-paid');
    const isMove = (q: Q) => q.field === 'movedon';
    const hold = await interceptRunQuery(page, 'new_user_data', 'hold', isMove);
    try {
      await openKpis(page);
      await expect(page.getByTestId('ekd-card-signups').getByTestId('ekd-total'), 'EKD-19: Sign-ups does not wait for it').toBeVisible({ timeout: 60_000 });
      await expect.poll(() => hold.seen(), { message: 'EKD-19: the read of the moves is held' }).toBeGreaterThan(0);
      await expect(pa.getByTestId('ekd-card-loading'), 'EKD-19: the card waits for its own read').toBeVisible();
    } finally {
      hold.release();
      await hold.dispose();
    }
    const o7 = await oracle('7d');
    // [PRECONDITIONS] the two seeded moves of the week are in; the unmarked and the undated people are in the database.
    expect(o7.paid!.n, 'EKD-19 precondition: the seeded moves').toBeGreaterThanOrEqual(2);
    const fs = db() as any;
    const unmarked = (await fs.collection('new_user_data').doc(P.unmarked).get()).data();
    expect([unmarked.movedtoexist, !!unmarked.movedon], 'EKD-19 precondition: dated but not marked').toEqual([false, true]);
    const allMarked = (await fs.collection('new_user_data').where('movedtoexist', '==', true).get()).docs;
    expect(allMarked.some((d: any) => d.id === P.undated && !d.get('movedon')), 'EKD-19 precondition: marked but not dated').toBe(true);
    await expectPaid(page, o7, 'EKD-19 Last 7 days');
    await expect(pa, 'EKD-19: the card is named').toContainText('Free → Paid conversion');
    await page.getByTestId('ekd-period-today').click();
    await expectPaid(page, await oracle('today'), 'EKD-19 Today');
    await page.getByTestId('ekd-period-30d').click();
    await expectPaid(page, await oracle('30d'), 'EKD-19 Last 30 days');
    const old = oldRange();
    const oOld = await oracle(old);
    expect([oOld.paid!.n, oOld.masterclass!.n], 'EKD-19 precondition: one move and one payment in the older range').toEqual([1, 1]);
    await applyRange(page, old.from, old.to);
    await expectPaid(page, oOld, 'EKD-19 older range');

    // Its read fails: only this card says so, and Try again brings it back.
    await page.getByTestId('ekd-period-7d').click();
    const fail = await interceptRunQuery(page, 'new_user_data', 'fail', isMove);
    try {
      await page.getByTestId('ekd-refresh').click();
      await expect(pa.getByTestId('ekd-card-error'), 'EKD-19: the card says it failed').toBeVisible({ timeout: 60_000 });
      await expect(page.getByTestId('ekd-card-signups').getByTestId('ekd-total'), 'EKD-19: Sign-ups is fine').toBeVisible({ timeout: 60_000 });
      await expect(page.getByTestId('ekd-card-masterclass').getByTestId('ekd-total'), 'EKD-19: Master Class is fine').toBeVisible({ timeout: 60_000 });
      await fail.dispose();
      await pa.getByTestId('ekd-retry').click();
      await expectPaid(page, await oracle('7d'), 'EKD-19 after Try again');
    } finally {
      await fail.dispose().catch(() => undefined);
    }
  });

  test('EKD-20 Master Class purchases: captured payments, their total and the buyers; fails alone; none says so', async ({ page }) => {
    expected = [/EiFlix KPIs: the payments read failed/, /status of 500/];
    const mc = page.getByTestId('ekd-card-masterclass');
    const fail = await interceptRunQuery(page, 'workshoppaymentlog', 'fail');
    try {
      await openKpis(page);
      await expect(mc.getByTestId('ekd-card-error'), 'EKD-20: the card says it failed').toBeVisible({ timeout: 60_000 });
      await expect(page.getByTestId('ekd-card-paid').getByTestId('ekd-total'), 'EKD-20: Free → Paid does not depend on it').toBeVisible({ timeout: 60_000 });
      await fail.dispose();
      await mc.getByTestId('ekd-retry').click();
      const o7 = await oracle('7d');
      // [PRECONDITIONS] three seeded payments this week by two people; the failed one and the 35-day-old one are there too.
      expect(o7.masterclass!.n, 'EKD-20 precondition: the seeded payments').toBeGreaterThanOrEqual(3);
      const fs = db() as any;
      expect((await fs.collection('workshoppaymentlog').doc(`${RUN}_kpi_pay_failed`).get()).get('status'), 'EKD-20 precondition: a failed payment this week').toBe('failed');
      await expectPaid(page, o7, 'EKD-20 Last 7 days');
      await expect(mc, 'EKD-20: the card is named').toContainText('Master Class purchases');
    } finally {
      await fail.dispose().catch(() => undefined);
    }
    for (const p of ['today', '30d'] as const) {
      if (p === 'today') await page.getByTestId('ekd-period-today').click();
      else await page.getByTestId('ekd-period-30d').click();
      await expectPaid(page, await oracle(p), `EKD-20 ${p}`);
    }
    // On a phone the (i) panel of both cards stays on the screen.
    const size = page.viewportSize()!;
    await page.setViewportSize({ width: 375, height: 812 });
    for (const c of [mc, page.getByTestId('ekd-card-paid')]) {
      await c.getByTestId('ekd-info').focus();
      await expect(c.getByTestId('ekd-info-text')).toBeVisible();
      const box = (await c.getByTestId('ekd-info-text').boundingBox())!;
      expect(box.x, 'EKD-20 phone: the (i) panel is not cut off on the left').toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, 'EKD-20 phone: … nor on the right').toBeLessThanOrEqual(375);
      await page.keyboard.press('Escape');
    }
    await shoot(page, 'built-phone.png');
    await page.setViewportSize(size);
    const none = await interceptRunQuery(page, 'workshoppaymentlog', 'empty');
    try {
      await page.getByTestId('ekd-refresh').click();
      await expect(mc.getByTestId('ekd-card-empty'), 'EKD-20: no purchases says so').toHaveText('No Master Class purchases in this period yet.', { timeout: 60_000 });
      await expect(page.getByTestId('ekd-page'), 'EKD-20: never NaN').not.toContainText('NaN');
    } finally {
      await none.dispose();
    }
  });

  test('EKD-21 the same days give the same Free → Paid and Master Class numbers on the EiFlix operations dashboard', async ({ page }) => {
    // The operations dashboard counts days in the browser's own time zone; its users are in India, and so is this screen.
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setTimezoneOverride', { timezoneId: 'Asia/Kolkata' });
    await openKpis(page);
    await waitReady(page);
    const pa = page.getByTestId('ekd-card-paid'), mc = page.getByTestId('ekd-card-masterclass');
    const read = async () => ({
      paid: Number(/^([\d,]+) new users? moved to paid/.exec(flat(await pa.getByTestId('ekd-what').textContent()))?.[1].replace(/,/g, '')),
      purchases: Number(/^([\d,]+)/.exec(flat(await mc.getByTestId('ekd-total').textContent()))?.[1].replace(/,/g, '')),
      rupees: /^(₹[\d,.]+)/.exec(flat(await mc.getByTestId('ekd-what').textContent()))?.[1],
    });
    const now = Date.now();
    const from = istDate(now, 6), to = istDate(now, 0);
    await expectPaid(page, await oracle('7d'), 'EKD-21 here');
    const here = await read();
    expect(here.paid, 'EKD-21 precondition: people moved this week').toBeGreaterThanOrEqual(2);
    expect(here.purchases, 'EKD-21 precondition: purchases this week').toBeGreaterThanOrEqual(3);
    expect(here.rupees, 'EKD-21 precondition: a total with paise, so rounding on one screen would show').toMatch(/\.\d+$/);

    await page.goto('/eiflixoperationsdashboard', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('eif-users-range-from'), 'EKD-21: the operations dashboard opens').toBeVisible({ timeout: 60_000 });
    const opsCard = (title: string) => page.getByTestId('eif-open-panel-1').filter({ hasText: title });
    await page.getByTestId('eif-users-range-from').fill(from);
    await page.getByTestId('eif-users-range-to').fill(to);
    await expect(opsCard('New Users to Paid'), 'EKD-21: the same people').toHaveAttribute('aria-label', `New Users to Paid, ${here.paid} users. Open details panel`, { timeout: 60_000 });
    await expect(opsCard('Master Class Purchase'), 'EKD-21: the same payments').toHaveAttribute('aria-label', `Master Class Purchase, ${here.purchases} users. Open details panel`, { timeout: 60_000 });
    await expect(opsCard('Master Class Purchase').getByTestId('eif-mc-card-amount'), 'EKD-21: the same amount').toHaveText(here.rupees!);
  });

  test('EKD-22 Top videos on a phone or a tablet: one readable block per video, nothing cut off; the laptop keeps its table', async ({ page }) => {
    await openKpis(page);
    await waitReady(page);
    const top = page.getByTestId('ekd-top-videos');
    const rows = top.getByTestId('ekd-top-row');
    await expect(rows.filter({ has: page.getByTestId('ekd-top-name').filter({ hasText: V.unk.name }) }), 'EKD-22 precondition: a long name is listed').toHaveCount(1);
    const read = async () => {
      const out: Array<Record<string, string>> = [];
      for (let i = 0, n = await rows.count(); i < n; i++) {
        const r = rows.nth(i);
        out.push({
          name: flat(await r.getByTestId('ekd-top-name').textContent()), watch: flat(await r.getByTestId('ekd-top-watch').textContent()),
          viewers: flat(await r.getByTestId('ekd-top-viewers').textContent()), plays: flat(await r.getByTestId('ekd-top-plays').textContent()),
          completion: flat(await r.getByTestId('ekd-top-completion').textContent()),
        });
      }
      return out;
    };
    const laptop = await read();
    expect(laptop.some(r => r.viewers === '1') && laptop.some(r => Number(r.viewers) > 1), 'EKD-22 precondition: one viewer, and several').toBe(true);
    const size = page.viewportSize()!;
    /** The word a narrow screen adds after a number (the laptop has column titles instead). */
    const word = (l: Locator, where = '::after') => l.evaluate((e, w) => getComputedStyle(e, w).content.replace(/["·]/g, '').trim(), where);
    expect(laptop.some(r => r.completion === '—'), 'EKD-22 precondition: a video with no completion figure').toBe(true);

    for (const width of [375, 768]) {
      const at = `EKD-22 at ${width}`;
      await page.setViewportSize({ width, height: 1000 });
      expect(await read(), `${at}: the same videos and numbers as on a laptop`).toEqual(laptop);
      for (let i = 0; i < laptop.length; i++) {
        const r = rows.nth(i), what = `${at}, "${laptop[i].name}"`;
        const broken = await r.getByTestId('ekd-top-name').evaluate(e => {
          const t = e.firstChild as Text, bad: string[] = [];
          for (const m of t.data.matchAll(/\S+/g)) {
            const g = document.createRange();
            g.setStart(t, m.index!); g.setEnd(t, m.index! + m[0].length);
            if (new Set([...g.getClientRects()].map(b => Math.round(b.top))).size > 1) bad.push(m[0]);
          }
          return bad;
        });
        expect(broken, `${what}: no word of the name is broken`).toEqual([]);
        const cells = { watch: r.getByTestId('ekd-top-watch'), viewers: r.getByTestId('ekd-top-viewers'), plays: r.getByTestId('ekd-top-plays'), completion: r.getByTestId('ekd-top-completion') };
        for (const [k, c] of Object.entries(cells)) {
          const b = (await c.boundingBox())!;
          expect(b.x >= 0 && b.x + b.width <= width, `${what}: ${k} is on the screen (${Math.round(b.x)}–${Math.round(b.x + b.width)})`).toBe(true);
        }
        expect(await word(cells.viewers), `${what}: the number says what it is`).toBe(laptop[i].viewers === '1' ? 'viewer' : 'viewers');
        expect(await word(cells.plays), `${what}: the number says what it is`).toBe(laptop[i].plays === '1' ? 'play' : 'plays');
        if (laptop[i].completion === '—') expect(await word(cells.completion, '::before'), `${what}: no figure reads "completion —"`).toBe('completion');
        else expect(await word(cells.completion), `${what}: the number says what it is`).toBe('completed');
      }
      const [inner, outer] = await top.locator('table').evaluate(e => [e.parentElement!.scrollWidth, e.parentElement!.clientWidth]);
      expect(inner, `${at}: the list does not scroll sideways`).toBeLessThanOrEqual(outer);
      await shoot(page, `built-top-${width}.png`);
    }

    // A phone: every (i) panel, open or closed, stays inside the screen, so the dashboard is no wider than the phone.
    await page.setViewportSize({ width: 375, height: 1000 });
    const infos = await page.getByTestId('ekd-info').count();
    for (let i = 0; i < infos; i++) {
      await page.getByTestId('ekd-info').nth(i).focus();
      const b = (await page.getByTestId('ekd-info-text').nth(i).boundingBox())!;
      expect(b.x >= 0 && b.x + b.width <= 375, `EKD-22: (i) panel ${i + 1} is on the screen (${Math.round(b.x)}–${Math.round(b.x + b.width)})`).toBe(true);
      await page.keyboard.press('Escape');
    }
    expect(await page.getByTestId('ekd-page').evaluate(e => e.scrollWidth), 'EKD-22: the dashboard is no wider than the phone').toBeLessThanOrEqual(375);

    await page.setViewportSize(size);
    await expect(top.locator('thead'), 'EKD-22: the laptop has its column titles').toBeVisible();
    const tops = await rows.first().evaluate(e => [...e.children].map(c => Math.round(c.getBoundingClientRect().top)));
    expect(new Set(tops).size, 'EKD-22: on a laptop a video is one line').toBe(1);
    expect(await rows.first().getByTestId('ekd-top-viewers').evaluate(e => getComputedStyle(e, '::after').content), 'EKD-22: no extra word there').toBe('none');
  });
});
