// eiflix-daily-question.spec.ts — StarLabs "Daily Question" (/eiflixdailyquestion, starlabs-angular 2026-12-08;
// plan specs/plans/2026-12-08-eiflix-daily-question-config.md, journal specs/journals/2026-12-08-eiflix-daily-question-config.md,
// approved mockup B). The screen configures the EiFlix daily question: classify/eiflixstreak (settings) and
// ciquestions/{autoId} (one question per date; answers in ciquestions/{id}/responses/{profileId}).
//
//   EDQ-01  Settings load the stored doc (zone, Restore, numbers, chips, wording; every wording placeholder is the
//           APP default). Save writes ONLY what changed: another admin's switch-on made after the load is NOT written
//           back, a cleared wording key is DELETED (the app default returns), a changed one is set, and the unknown
//           top-level field, the unknown restore sub-field and the unknown texts key all survive. A reload shows it.
//   EDQ-02  First run (no settings doc): the app defaults, no error. "Show in app", the time zone and the Restore switch
//           each save exactly their own path (the doc is exactly {changed paths, updatedat}).
//   EDQ-03  Calendar (Monday first): today ringed with the Today pill; a date lists ALL its questions, the enabled one
//           first and the switched-off spare dimmed with Off; gap days "No question"; after the last enabled day a
//           dashed "+"; a past empty day plain (no "+", not a button); a past switched-off question listed with Off.
//           NEGATIVE CONTROLS: a dateless doc and the reserved ciquestions/_streaks doc (which carries a gap day's
//           date) are never listed — that day stays a gap.
//   EDQ-04  Add on a future gap day → the exact new doc (trimmed text, blank option dropped, removed option gone,
//           Required off, no maxlength on a choice type, createdat + updatedat).
//   EDQ-05  One switched-on question per date: a clash written by another admin while the dialog is open is caught by
//           the fresh re-check right before the write (nothing written); a date with an enabled question disables
//           Save question and shows the clash line; "Open it" opens that question; switched off, the duplicate saves.
//   EDQ-06  Edit an unanswered question: move its date, new text, max length, switch off → exactly those fields change
//           (the unmanaged legacy field survives); the old day becomes a gap, the new day shows it dimmed with Off.
//   EDQ-07  Delete fails closed: an answered question — date locked, Delete → "Answered questions can't be deleted.",
//           "Switch off instead" saves it off with its answers intact. An unanswered one — the native confirm
//           'Delete "<question>"?': dismissed keeps it, accepted deletes it.
//   EDQ-08  The past: a new question on a past day and moving a date into the past are blocked; a question whose day
//           is over is VIEW ONLY (2026-12-10: every field, the type and both switches disabled, no Delete, Save off,
//           nothing written; a past CHOICE question's option rows, Remove option and Add option too). Text max length
//           must be 1..5000 and is written as a number with no options. The reserved _streaks doc on that date is no
//           clash.
//   EDQ-09  Restore any day: chips show NAME · EMAIL (an id only when the person is in no directory); search offers
//           only people not already picked; add + remove + Save writes exactly the ids.
//   EDQ-10  Load errors: the settings read failing → "Could not load the daily question" + Try again, Save disabled;
//           a month read failing → its own error while Save still works; Try again recovers both.
// 2026-12-10 (journal specs/journals/2026-12-10-eiflix-daily-question-responses.md; mockups in the two
// specs/journals/2026-12-10-eiflix-daily-question-{responses,streaks}/ folders):
//   EDQ-11  Answers: every question dated today or before with answers carries its count in the calendar (none at 0
//           or on later days). The Responses tab (Option A, chosen 2026-12-10 over the dialog view): the month's
//           questions dated today or before, newest first, switched-off ones too (Off), each with its count (0 shown),
//           the day without the year, Today; later questions never listed; today's month first, no later month;
//           today's question picked first. The picked question's answers: its day and wording, Answers / On time /
//           Restored, one bar per option in order + a bar for a wording that is no longer an option, rows in
//           answer-time order (name over email, the id when unknown, New only for a new_user_data person not moved
//           to existing, chips, time in the settings zone with the day in front when answered on another day,
//           Restored, Web / Widget / App / —), search, a long text answer's Show more. A past
//           question with no answers says "No answers yet". Leaving and coming back keeps the picked question; a
//           month change picks the newest. The question dialog has no tabs any more.
//           Sorting + pages (2026-12-10, Option A of specs/journals/2026-12-10-eiflix-daily-question-tables/mockup.html):
//           opens by Answered (earliest first, aria-sort); a head sorts, again flips (Name / Answer / From A→Z first,
//           Answered latest first), no value last both ways; a phone has no heads but a Sort by menu + direction
//           button; the pager (more than 25 rows): 1 – 50 of 52, first / previous / next / last switched off at the
//           ends, Items per page 25 / 50 / 100; a sort, a size or a search goes back to page 1; another question keeps
//           the sort and the size.
//   EDQ-12  Streaks: ONLY the people in ciquestions/_streaks/responses (a record without lastanswereddate is never
//           listed); each status from the apps' rule with the saved settings (Answered today / Not answered yet /
//           Can restore + "Missed N days" (+ " · last day") / Streak lost shown 0 — over the missed-day limit or
//           restores used up); the missed days are the apps' own read (the first maxmisseddays + 1 docs by date,
//           a switched-off doc filling a slot); any-day people restore any number of days; cells (streak, best, last answered,
//           answers, first answer, restores used/month); cards count and filter (New users = the shared rule); search;
//           the pager (1 – 50 of 59, the ends switched off, 25 / 50 / 100; a card, a search or a size goes back to page 1);
//           sorting by every head (Status first, as before; Name A→Z first, numbers and days largest / latest first,
//           again flips; ties in the usual order), and where the table stacks a Sort by menu + direction button;
//           the records are never written.
//   EDQ-13  The Streaks and Responses reads (the streaks; the Responses list; the picked question's answers):
//           Loading…, a failure says so with Try again, which recovers; no streak records → "No streaks yet".
// 2026-12-10, the coverage gaps of the Streaks tab and the tables' re-reads:
//   EDQ-14  Streaks: a sort — a head, again on it, the Sort by menu, the direction button — goes back to page 1 and
//           sorts EVERY page, not only the one shown (the top row comes up from the last page).
//   EDQ-15  Streaks: the tab reads again on every open — the old list stays meanwhile (no Loading), a record written
//           since shows up, the card (Answered today, not the default All), the search and the page are kept (clamped
//           when the rows shrink); a failed re-read keeps the list (no error over it).
//   EDQ-16  Responses: back on the tab the picked question's answers are read again — its page, search and sort kept
//           (the page clamped when the answers shrink).
//   EDQ-17  Streaks: the email under the name (none for a name-only person or an id; a search by email). Statuses use
//           the SAVED settings: Restore switched off but not saved changes nothing; the header Save on the Streaks tab
//           re-works the list in place (its re-read held: the old rows stay, no Loading; then Can restore → Streak lost,
//           shown 0; the search kept).
//   EDQ-18  Streaks: "today" is the saved zone's day — with the browser on another calendar day (Honolulu / Kiritimati,
//           picked when the case starts) the statuses are still India's.
// 2026-12-10, the coverage gaps of the Responses tab:
//   EDQ-19  A failed answer count (the aggregation call aborted) shows "—" with no aria-label — never 0, never the old
//           number — in the calendar and the Responses list; reading the picked question's answers puts the real number
//           back (in the list and the calendar) while every count still fails.
//   EDQ-20  The time zone: changed in Settings but not saved, a re-read keeps India's answer times; the header Save on the
//           Responses tab reads the tab again and the times follow the saved zone (Today, the pick and "—" kept).
//   EDQ-21  Responses: back on the tab the LIST is read again (the old list stays meanwhile, no Loading): a question
//           written since is listed with its count, an unpicked question's count is fresh, the pick is kept.
//   EDQ-22  Answers are read only for the picked question (the calendar and the list only count them: aggregation
//           calls, no Listen read); of 52 text answers only the long one folds with Show more.
//   EDQ-23  A multiple-choice answer (the `answers` array) shows every picked wording as its own chip in one row; each
//           bar's % is of all answers (100 % + 50 %), and the Answer sort uses every wording.
// 2026-12-10, the coverage gaps of the closed day (the page clock moved a day ahead with page.clock, as WDG-09):
//   EDQ-24  Midnight passes while today's ANSWERED question is open: until a click the dialog still looks editable;
//           Save (an edit made on the day) and "Switch off instead" are then refused — "Could not save the question.",
//           the dialog back to the saved question and view only, the banner gone, nothing written.
//   EDQ-25  … while an UNANSWERED question of today is open: Delete is refused before the answer count (no native
//           confirm), and after an accepted confirm when midnight passes while its re-count is out (held) — the
//           same message, view only, nothing deleted.
//
// Every case also checks the reserved ciquestions/_streaks doc and its response were never written (updateTime).
//
// Recon (starlabs-angular src/app/New-Workshop/eiflix-daily-question/): .model.ts (rules: buildCalendar/classifyDay,
// checkDraft, questionPayload, changedMergeFields/settingsWrite, chipFor), .data.ts (server-only reads, mergeFields
// write, aggregate count, assertWritableId), .component.{ts,html}. The oracles below re-state the rules from the plan
// and the apps (Dart StreakSettings.defaultTexts, mobile kDailyQuestionWidgetTexts); they never import the app.
//
// THE WORLD: workshops/support/wshop.ts "EiFlix Daily Question" — seeded per test, removed after; days are India days
// (utcoffsetminutes 330) relative to today. The route grant /eiflixdailyquestion is in seed-workshops.js ROUTES.
// Hooks: prefix `edq` (eiflix-daily-question.component.html) — all new with this screen, so the hub-ahead guard
// (scripts/readiness/landed-specs.cjs) skips this file on app branches without it.
//
// EDQ_SHOTS_DIR=<dir> (optional, local only): saves built-questions.png / built-dialog.png / built-settings.png
// at 1280×900 for the visual check. Unset in CI.
import { test, expect, Page, Locator, Route } from '@playwright/test';
import * as path from 'path';
import {
  installWshopStubs, loginAsWshopAdmin, wsDq, seedDailyQuestionWorld, clearDailyQuestionWorld, dqSeededSettings,
  dqSettingsDoc, dqSettingsSetBehindTheScreen, dqQuestion, dqQuestionsByText, dqResponseCount, dqWriteRaceQuestion,
  dqStreaksState, wsDqIn, seedDailyQuestionInsights, dqForeignStreakCount, dqStreakUpdateTimes, dqIstAt,
  dqBehindPutStreak, dqBehindDropStreaks, dqBehindPutTextAnswer, dqBehindDropAnswers,
} from './support/wshop';
import { attachConsoleGuard, assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';
import { pollUntil, db } from '../queue/support/firestore-admin';

const RUN = process.env.WSHOP_RUNID || 'wshop';
const SHOTS = process.env.EDQ_SHOTS_DIR || '';
const DAY_MS = 86_400_000;
const IST_MS = 330 * 60_000;

// ─────────────────────────── days (India) ───────────────────────────

let TODAY = '';
const addDays = (key: string, n: number) => new Date(Date.parse(`${key}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const day = (k: keyof typeof wsDq.day) => addDays(TODAY, wsDq.day[k]);
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monthTitleOf = (key: string) => `${MONTHS[+key.slice(5, 7) - 1]} ${key.slice(0, 4)}`;
/** `9 Dec 2026` — the clash line's date. */
const shortDay = (key: string) => `${+key.slice(8, 10)} ${MONTHS[+key.slice(5, 7) - 1].slice(0, 3)} ${key.slice(0, 4)}`;
/** Position in the Monday-first grid of key's month (0 = the Monday on or before the 1st). */
const gridIndex = (key: string) => (new Date(`${key.slice(0, 8)}01T00:00:00Z`).getUTCDay() + 6) % 7 + (+key.slice(8, 10)) - 1;

/** The app defaults, from the apps (web StreakSettings.defaultTexts + mobile kDailyQuestionWidgetTexts). */
const APP_DEFAULTS: Record<string, string> = {
  title: 'Daily Question', today: 'Today', answer: 'Answer', streak: 'day streak', history: 'History',
  signin: 'Sign in to answer', answered: 'Answered', restoretitle: 'Restore your streak',
  restoremessage: 'Answer the questions you missed to keep your streak going.', skip: 'Skip', submit: 'Submit',
  error: "Couldn't save your answer. Please try again.",
  widgetopen: 'Tap to answer in EiFlix', widgetnone: 'No question today', widgetsaving: 'Saving…',
  widgetload: "Tap to load today's question", widgetloading: 'Loading…',
};

// ─────────────────────────── page helpers ───────────────────────────

/** One input per wording key (each hook written out, so the readiness check sees every one). */
const wording = (page: Page): Record<string, Locator> => ({
  title: page.getByTestId('edq-text-title'),
  today: page.getByTestId('edq-text-today'),
  answer: page.getByTestId('edq-text-answer'),
  streak: page.getByTestId('edq-text-streak'),
  history: page.getByTestId('edq-text-history'),
  signin: page.getByTestId('edq-text-signin'),
  answered: page.getByTestId('edq-text-answered'),
  restoretitle: page.getByTestId('edq-text-restoretitle'),
  restoremessage: page.getByTestId('edq-text-restoremessage'),
  skip: page.getByTestId('edq-text-skip'),
  submit: page.getByTestId('edq-text-submit'),
  error: page.getByTestId('edq-text-error'),
  widgetopen: page.getByTestId('edq-text-widgetopen'),
  widgetnone: page.getByTestId('edq-text-widgetnone'),
  widgetsaving: page.getByTestId('edq-text-widgetsaving'),
  widgetload: page.getByTestId('edq-text-widgetload'),
  widgetloading: page.getByTestId('edq-text-widgetloading'),
});

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** A chip reads NAME · EMAIL; the gap before the dot is CSS margin, so textContent may carry no space there. */
const chipText = (name: string, email: string) => new RegExp(`^\\s*${esc(name)}\\s*·\\s*${esc(email)}\\s*$`);

const isTs = (v: any) => !!v && typeof v.toDate === 'function';
const tsMs = (v: any) => (isTs(v) ? v.toDate().getTime() : NaN);
/** Timestamps → '<ts>' so a whole doc compares with toEqual (the Timestamps are checked separately). */
const plain = (d: Record<string, any> | null) => (d ? Object.fromEntries(Object.entries(d).map(([k, v]) => [k, isTs(v) ? '<ts>' : v])) : d);

async function openDq(page: Page): Promise<void> {
  await loginAsWshopAdmin(page);
  await page.goto('/eiflixdailyquestion', { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('edq-page'), 'the Daily Question screen opens for someone the route config allows').toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('edq-calendar'), 'the month calendar is shown').toBeVisible({ timeout: 60_000 });
}

async function openSettings(page: Page): Promise<void> {
  await page.getByTestId('edq-tab-settings').click();
  await expect(page.getByTestId('edq-tab-settings')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('edq-timezone')).toBeVisible();
}

const MONTH_RE = new RegExp(`^(${MONTHS.join('|')}) \\d{4}$`);
const monthHeading = (page: Page) => page.getByRole('heading', { level: 2, name: MONTH_RE });

/** Bring key's month into view with the prev / next arrows. */
async function showMonth(page: Page, key: string): Promise<void> {
  const want = monthTitleOf(key);
  const wantN = +key.slice(0, 4) * 12 + +key.slice(5, 7);
  for (let i = 0; i < 24; i++) {
    const cur = ((await monthHeading(page).textContent()) || '').trim();
    if (cur === want) break;
    const [m, y] = cur.split(' ');
    const curN = +y * 12 + MONTHS.indexOf(m) + 1;
    const arrow = curN < wantN ? page.getByTestId('edq-month-next') : page.getByTestId('edq-month-prev');
    await arrow.click();
    await expect(monthHeading(page)).not.toHaveText(cur);
  }
  await expect(monthHeading(page), `month of ${key}`).toHaveText(want);
  await expect(page.getByTestId('edq-month-loading')).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByTestId('edq-calendar')).toBeVisible();
}

/** The grid cell of `key` (the 7 weekday heads come first); its number proves the position. */
async function dayCell(page: Page, key: string): Promise<Locator> {
  await showMonth(page, key);
  const cell = page.getByTestId('edq-calendar').locator(':scope > *').nth(7 + gridIndex(key));
  await expect(cell, `grid cell of ${key}`).toHaveText(new RegExp(`^\\s*${+key.slice(8, 10)}(?!\\d)`));
  return cell;
}

const editor = (page: Page) => page.getByTestId('edq-editor');

/**
 * Open a listed question from its day; for an unanswered one, wait until the answer count landed (date unlocked).
 * `closed`: its day is over — view only, the date never unlocks.
 */
async function openListed(page: Page, key: string, text: string, opts: { answered?: boolean; closed?: boolean } = {}): Promise<void> {
  const cell = await dayCell(page, key);
  await cell.getByTestId('edq-day-question').filter({ hasText: text }).click();
  await expect(page.getByRole('dialog', { name: 'Edit question' })).toBeVisible();
  await expect(page.getByTestId('edq-q-question')).toHaveValue(text);
  await expect(page.getByTestId('edq-q-date')).toHaveValue(key);
  if (opts.closed) await expect(page.getByTestId('edq-q-date'), 'a closed day: the date stays locked').toBeDisabled();
  else if (!opts.answered) await expect(page.getByTestId('edq-q-date'), 'unanswered: the date unlocks once the count is 0').toBeEnabled({ timeout: 30_000 });
}

/** Every control of the Question view (each hook written out). */
const questionControls = (page: Page): Locator[] => [
  page.getByTestId('edq-q-question'), page.getByTestId('edq-q-description'), page.getByTestId('edq-q-date'),
  page.getByTestId('edq-q-type-text'), page.getByTestId('edq-q-type-radio'), page.getByTestId('edq-q-type-checkbox'),
  page.getByTestId('edq-q-required'), page.getByTestId('edq-q-enabled'),
];

/**
 * A question whose day is over: every control disabled, no Delete, Save off. The type's own block must be there first
 * — a text question's Max length, a choice question's Add option and option rows — so the loop below never checks
 * nothing (a text question renders no option rows at all).
 */
async function expectViewOnly(page: Page, label: string): Promise<void> {
  for (const c of questionControls(page)) await expect(c, `${label}: view only`).toBeDisabled();
  if ((await page.getByTestId('edq-q-type-text').getAttribute('aria-checked')) === 'true') {
    await expect(page.getByTestId('edq-q-maxlength'), `${label}: a text question shows its Max length`).toHaveCount(1);
  } else {
    await expect(page.getByTestId('edq-q-option-add'), `${label}: a choice question shows Add option`).toHaveCount(1);
    expect(await page.getByTestId('edq-q-option').count(), `${label}: … and its option rows`).toBeGreaterThan(0);
  }
  for (const c of [page.getByTestId('edq-q-maxlength'), page.getByTestId('edq-q-option'), page.getByTestId('edq-q-option-add'), page.getByTestId('edq-q-option-remove')]) {
    for (const one of await c.all()) await expect(one, `${label}: view only`).toBeDisabled();
  }
  await expect(page.getByTestId('edq-q-delete'), `${label}: no Delete`).toHaveCount(0);
  await expect(page.getByTestId('edq-q-save'), `${label}: Save question is off`).toBeDisabled();
}

// The oracles for the Responses / Streaks cells (re-stated from the plan, never imported from the app).
const MON3 = MONTHS.map(m => m.slice(0, 3));
/** `9 Dec` (+ the year when it is not today's year). */
const dayLabel = (key: string) => `${+key.slice(8, 10)} ${MON3[+key.slice(5, 7) - 1]}${key.slice(0, 4) === TODAY.slice(0, 4) ? '' : ` ${key.slice(0, 4)}`}`;
/** India time of `ms`: `6:12 am`, with `10 Dec, ` in front when not the question's day (+ the year when that differs). */
const answerTime = (ms: number, questionDate: string): string => answerTimeIn(ms, questionDate, 330);
/** The same in any saved zone (`offsetMin` minutes east of UTC). */
function answerTimeIn(ms: number, questionDate: string, offsetMin: number): string {
  const t = new Date(ms + offsetMin * 60_000);
  const h = t.getUTCHours();
  const time = `${h % 12 || 12}:${String(t.getUTCMinutes()).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
  const key = t.toISOString().slice(0, 10);
  if (key === questionDate) return time;
  return `${+key.slice(8, 10)} ${MON3[+key.slice(5, 7) - 1]}${key.slice(0, 4) === questionDate.slice(0, 4) ? '' : ` ${key.slice(0, 4)}`}, ${time}`;
}
const bar = (label: string, n: number, pct: number) => new RegExp(`^\\s*${esc(label)}\\s*${n}\\s*·\\s*${pct}%\\s*$`);
const WD3 = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** `Wed, 9 Dec` — a Responses list row. */
const rowDay = (key: string) => `${WD3[new Date(`${key}T00:00:00Z`).getUTCDay()]}, ${+key.slice(8, 10)} ${MON3[+key.slice(5, 7) - 1]}`;
/** `Wed, 9 Dec 2026` — the picked question's day. */
const longDay = (key: string) => `${rowDay(key)} ${key.slice(0, 4)}`;

const respMonth = (page: Page) => page.getByTestId('edq-resp-month');

/** The Responses list showing key's month (prev / next arrows), loaded. */
async function showRespMonth(page: Page, key: string): Promise<void> {
  const want = monthTitleOf(key);
  const wantN = +key.slice(0, 4) * 12 + +key.slice(5, 7);
  await expect(respMonth(page)).toHaveText(MONTH_RE);
  for (let i = 0; i < 24; i++) {
    const cur = ((await respMonth(page).textContent()) || '').trim();
    if (cur === want) break;
    const [m, y] = cur.split(' ');
    const curN = +y * 12 + MONTHS.indexOf(m) + 1;
    const arrow = curN < wantN ? page.getByTestId('edq-resp-month-next') : page.getByTestId('edq-resp-month-prev');
    await arrow.click();
    await expect(respMonth(page)).not.toHaveText(cur);
  }
  await expect(respMonth(page), `Responses month of ${key}`).toHaveText(want);
  await expect(page.getByTestId('edq-resp-list-loading')).toHaveCount(0, { timeout: 30_000 });
}

/** The Responses list row of a question (by its wording) in key's month. */
async function respRow(page: Page, key: string, text: string): Promise<Locator> {
  await showRespMonth(page, key);
  const row = page.getByTestId('edq-resp-q').filter({ hasText: text });
  await expect(row, `the Responses row of ${text}`).toHaveCount(1, { timeout: 30_000 });
  return row;
}

async function saveQuestion(page: Page): Promise<void> {
  await expect(page.getByTestId('edq-q-save')).toBeEnabled();
  await page.getByTestId('edq-q-save').click();
  await expect(editor(page), 'the dialog closes after the write').toHaveCount(0, { timeout: 30_000 });
}

async function saveSettings(page: Page): Promise<void> {
  await expect(page.getByTestId('edq-save-state')).toHaveText('Unsaved changes');
  await expect(page.getByTestId('edq-save')).toBeEnabled();
  await page.getByTestId('edq-save').click();
  await expect(page.getByTestId('edq-save-state')).toHaveText('Saved just now', { timeout: 30_000 });
}

/** One element (the pager and sort pictures; keep it shorter than the window — the app scrolls an inner panel, so a
 *  taller element comes out blank below the fold). Only with EDQ_SHOTS_DIR. */
async function shotOf(el: Locator, name: string): Promise<void> {
  if (!SHOTS) return;
  await el.screenshot({ path: path.join(SHOTS, name), animations: 'disabled' });
}

async function shot(page: Page, name: string): Promise<void> {
  if (!SHOTS) return;
  const prev = page.viewportSize();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(SHOTS, name) });
  if (prev) await page.setViewportSize(prev);
}

/** Hold the Firestore Listen-channel POSTs whose body carries `needle` (one read) until released; then fail them. */
async function holdListen(page: Page, needle: string) {
  let open!: () => void;
  const gate = new Promise<void>(r => { open = r; });
  let seen = 0;
  const pattern = '**/google.firestore.v1.Firestore/Listen/channel**';
  const handler = async (route: any) => {
    const req = route.request();
    if (req.method() !== 'POST' || !(req.postData() || '').includes(needle)) return route.fallback();
    seen++;
    await gate;
    return route.abort('failed').catch(() => undefined);
  };
  await page.route(pattern, handler);
  return { seen: () => seen, release: () => open(), dispose: async () => { open(); await page.unroute(pattern, handler); } };
}

/** Like holdListen, but a held read then goes THROUGH on dispose (a slow re-read, not a failed one). */
async function pauseListen(page: Page, needle: string) {
  let open!: () => void;
  const gate = new Promise<void>(r => { open = r; });
  let seen = 0;
  const held = new Set<Promise<unknown>>();
  const pattern = '**/google.firestore.v1.Firestore/Listen/channel**';
  const handler = async (route: any) => {
    const req = route.request();
    if (req.method() !== 'POST' || !(req.postData() || '').includes(needle)) return route.fallback();
    seen++;
    const go = gate.then(() => route.fallback()).catch(() => undefined);
    held.add(go);
    await go;
  };
  await page.route(pattern, handler);
  return { seen: () => seen, dispose: async () => { open(); await Promise.all([...held]); await page.unroute(pattern, handler); } };
}

/**
 * An answer count (getCountFromServer) is one REST POST to …/documents/ciquestions/<question id>:runAggregationQuery —
 * the counted collection's parent is in the URL path (this SDK drops `parent` from the body), the structured query in
 * the body. Never the Listen channel.
 */
const COUNT_URL = /:runAggregationQuery/;
const safeDecode = (s: string): string => { try { return decodeURIComponent(s); } catch { return s; } };

/** India's 15:30. Honolulu (UTC−10) is on India's day before until then, Kiritimati (UTC+14) on India's day after from
 *  then to midnight: the two are exactly a day apart, so one of them is always on another day than India. */
const IST_FLIP_MS = (15 * 60 + 30) * 60_000;

/**
 * EDQ-18: a browser zone on another calendar day than India for the whole case. Within 10 minutes of a flip (15:30 or
 * midnight, India) it first waits until just past it — the same guard as seedWorld's for midnight.
 */
async function otherDayZone(info: ReturnType<typeof test.info>): Promise<string> {
  const msOfDay = () => (Date.now() + IST_MS) % DAY_MS;
  for (const edge of [IST_FLIP_MS, DAY_MS]) {
    const left = edge - msOfDay();
    if (left > 0 && left < 10 * 60_000) {
      info.setTimeout(info.timeout + left + 30_000);
      await new Promise(r => setTimeout(r, left + 15_000));
    }
  }
  return msOfDay() < IST_FLIP_MS ? 'Pacific/Honolulu' : 'Pacific/Kiritimati';
}

/** EDQ-24/25: the message the dialog shows when its question's day closed while it was open (dayClosedMeanwhile). */
const DAY_OVER = 'Could not save the question.';

/**
 * EDQ-24/25: move the PAGE's wall clock by `ms` (page.clock.install() before the load: the real time, flowing). No timer
 * fires and the test process's own clock is untouched, so the seeds and the admin reads stay on the real day.
 */
async function shiftPageClock(page: Page, ms: number): Promise<void> {
  const t = await page.evaluate(() => Date.now());
  await page.clock.setSystemTime(t + ms);
}

/** EDQ-24/25: from now on, whether a Firestore write (a Write-channel POST, the doc's name in its body) named `id`. */
function watchWrites(page: Page): (id: string) => boolean {
  const bodies: string[] = [];
  page.on('request', req => {
    if (req.method() === 'POST' && req.url().includes('/google.firestore.v1.Firestore/Write/channel')) bodies.push(safeDecode(req.postData() || ''));
  });
  return id => bodies.some(b => b.includes(id));
}

// ─────────────────────────── the cases ───────────────────────────

test.describe('EiFlix Daily Question (/eiflixdailyquestion)', () => {
  let guard: ConsoleGuard;
  /** Errors a case causes on purpose (EDQ-10 takes the network away); everything else must stay quiet. */
  let expected: RegExp[] = [];
  let streaksBefore: Awaited<ReturnType<typeof dqStreaksState>>;

  async function seedWorld(settings: boolean): Promise<void> {
    // A case must not straddle India midnight: "today" decides the gap / past rules on both sides.
    const left = DAY_MS - ((Date.now() + IST_MS) % DAY_MS);
    if (left < 150_000) {
      test.setTimeout(test.info().timeout + left + 10_000);
      await new Promise(r => setTimeout(r, left + 2_000));
    }
    TODAY = await seedDailyQuestionWorld({ settings });
    streaksBefore = await dqStreaksState();
  }

  test.beforeEach(async ({ page }) => {
    guard = attachConsoleGuard(page);
    expected = [];
    streaksBefore = undefined as any;
    await installWshopStubs(page);
  });
  test.afterEach(async ({ page }) => {
    await page.context().setOffline(false).catch(() => undefined);
    try {
      // The reserved streak doc and its response: never written by the screen.
      const s = await dqStreaksState();
      if (streaksBefore?.ours) {
        expect(s.docUpdate, 'ciquestions/_streaks was never written').toBe(streaksBefore.docUpdate);
        expect(s.respUpdate, 'ciquestions/_streaks/responses was never written').toBe(streaksBefore.respUpdate);
        expect(s.doc).toEqual(streaksBefore.doc);
      }
    } finally {
      await clearDailyQuestionWorld();
    }
    assertNoFatal(guard, 'Daily Question: no fatal console errors / pageerrors', expected);
  });

  test('EDQ-01 Settings: loads the stored doc; Save writes only what changed — a stale master stays, a cleared wording is deleted, unknown fields kept', async ({ page }) => {
    await seedWorld(true);
    const seeded = dqSeededSettings();
    await openDq(page);
    await expect(page.getByTestId('edq-show-switch'), 'EDQ-01: Show in app is the stored value (off), never changed on load').toHaveAttribute('aria-checked', 'false');
    await expect(page.getByTestId('edq-save-state')).toHaveText('No changes');
    await expect(page.getByTestId('edq-save'), 'EDQ-01: nothing to save yet').toBeDisabled();

    await openSettings(page);
    await expect(page.getByTestId('edq-timezone').locator('option:checked')).toHaveText('UTC+05:30 · India');
    await expect(page.getByTestId('edq-restore-switch')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('edq-restore-max')).toHaveValue('3');
    await expect(page.getByTestId('edq-restore-month')).toHaveValue('4');
    const words = wording(page);
    for (const [key, input] of Object.entries(words)) {
      await expect(input, `EDQ-01: placeholder of ${key} = the app default`).toHaveAttribute('placeholder', APP_DEFAULTS[key]);
      await expect(input, `EDQ-01: stored wording of ${key}`).toHaveValue(seeded.texts[key] ?? '');
    }

    // Another admin switches the daily question on AFTER this page loaded (the stale-tab case).
    await dqSettingsSetBehindTheScreen({ enabled: true });

    const newTitle = `EDQ Title ${RUN}`, newNone = `EDQ None Today ${RUN}`;
    await words.title.fill(newTitle);
    await words.skip.fill('');
    await words.widgetnone.fill(newNone);
    await page.getByTestId('edq-restore-month').fill('7');
    const before = Date.now();
    await saveSettings(page);

    const after = await pollUntil(() => dqSettingsDoc(), d => !!d && d.texts?.title === newTitle, { label: 'EDQ-01 settings saved' });
    expect(tsMs(after!.updatedat), 'EDQ-01: updatedat is a fresh server time').toBeGreaterThan(before - 60_000);
    const { updatedat, ...rest } = after!;
    expect(rest, 'EDQ-01: exactly the changed paths were written').toEqual({
      ...seeded,
      enabled: true,                                                    // the other admin's value: NOT written back
      restore: { ...seeded.restore, permonth: 7 },                      // legacynote kept
      texts: { title: newTitle, widgetnone: newNone, retiredkey: seeded.texts.retiredkey },   // skip deleted, unknown key kept
      testrunid: RUN, _testdata: true,
    });

    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('edq-calendar')).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId('edq-show-switch'), 'EDQ-01: after a reload the live value shows').toHaveAttribute('aria-checked', 'true');
    await openSettings(page);
    await expect(wording(page).title).toHaveValue(newTitle);
    await expect(wording(page).skip, 'EDQ-01: the cleared key is back to the app default').toHaveValue('');
    await expect(wording(page).widgetnone).toHaveValue(newNone);
    await expect(page.getByTestId('edq-restore-month')).toHaveValue('7');
  });

  test('EDQ-02 First run: the app defaults, no error; Show in app, time zone and Restore each save exactly their path', async ({ page }) => {
    await seedWorld(false);
    await openDq(page);
    await expect(page.getByTestId('edq-load-error'), 'EDQ-02: a missing doc is the first run, not an error').toHaveCount(0);
    await expect(page.getByTestId('edq-show-switch')).toHaveAttribute('aria-checked', 'false');
    await openSettings(page);
    await expect(page.getByTestId('edq-timezone').locator('option:checked')).toHaveText('UTC+05:30 · India');
    await expect(page.getByTestId('edq-restore-switch')).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByTestId('edq-restore-max'), 'EDQ-02: Restore off → its numbers are disabled').toBeDisabled();
    await expect(page.getByTestId('edq-restore-max')).toHaveValue('2');
    await expect(page.getByTestId('edq-restore-month')).toBeDisabled();
    await expect(page.getByTestId('edq-restore-month')).toHaveValue('5');
    for (const [key, input] of Object.entries(wording(page))) await expect(input, `EDQ-02: ${key} empty (app default)`).toHaveValue('');
    expect(await dqSettingsDoc(), 'EDQ-02: opening the screen writes nothing').toBeNull();

    await page.getByTestId('edq-show-switch').click();
    await expect(page.getByTestId('edq-show-switch')).toHaveAttribute('aria-checked', 'true');
    await saveSettings(page);
    let doc = await pollUntil(() => dqSettingsDoc(), d => !!d, { label: 'EDQ-02 doc created' });
    expect(plain(doc), 'EDQ-02: the switch alone').toEqual({ enabled: true, updatedat: '<ts>' });

    await page.getByTestId('edq-timezone').selectOption({ label: 'UTC+05:00' });
    await saveSettings(page);
    doc = await pollUntil(() => dqSettingsDoc(), d => d?.utcoffsetminutes === 300, { label: 'EDQ-02 zone saved' });
    expect(plain(doc), 'EDQ-02: + the zone').toEqual({ enabled: true, utcoffsetminutes: 300, updatedat: '<ts>' });

    await page.getByTestId('edq-restore-switch').click();
    await expect(page.getByTestId('edq-restore-max'), 'EDQ-02: Restore on → its numbers can be edited').toBeEnabled();
    await saveSettings(page);
    doc = await pollUntil(() => dqSettingsDoc(), d => d?.restore?.enabled === true, { label: 'EDQ-02 restore saved' });
    expect(plain(doc), 'EDQ-02: + restore.enabled (the untouched numbers are not written)').toEqual({ enabled: true, utcoffsetminutes: 300, restore: { enabled: true }, updatedat: '<ts>' });

    await page.getByTestId('edq-show-switch').click();
    await expect(page.getByTestId('edq-show-switch')).toHaveAttribute('aria-checked', 'false');
    await saveSettings(page);
    doc = await pollUntil(() => dqSettingsDoc(), d => d?.enabled === false, { label: 'EDQ-02 switched off' });
    expect(plain(doc), 'EDQ-02: switched off again').toEqual({ enabled: false, utcoffsetminutes: 300, restore: { enabled: true }, updatedat: '<ts>' });
  });

  test('EDQ-03 Calendar: Monday first, today ringed, every question of a day listed, gaps, "+" after the last, past days plain; dateless and _streaks never listed', async ({ page }) => {
    await seedWorld(true);
    await openDq(page);
    const heads = page.getByTestId('edq-calendar').locator(':scope > *');
    for (const [i, w] of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].entries()) await expect(heads.nth(i), 'EDQ-03: Monday first').toHaveText(w);
    await shot(page, 'built-questions.png');

    const today = await dayCell(page, TODAY);
    await expect(today, 'EDQ-03: today is ringed').toHaveClass(/is-today/);
    // The pill itself (2026-12-10: toContainText('Today') passed on the wording "EDQ Answered Today …" alone).
    await expect(today.locator('.edq-day-top .edq-today'), 'EDQ-03: … with the Today pill').toHaveText('Today');
    await expect(today.getByTestId('edq-day-question')).toHaveText([new RegExp(wsDq.text.ANS)]);

    const both = await dayCell(page, day('ON'));
    const qs = both.getByTestId('edq-day-question');
    await expect(qs, 'EDQ-03: a date lists ALL its questions').toHaveCount(2);
    await expect(qs.nth(0), 'EDQ-03: the enabled one first').toContainText(wsDq.text.ON);
    await expect(qs.nth(0)).not.toHaveClass(/is-off/);
    await expect(qs.nth(0)).toContainText('Text');
    await expect(qs.nth(1), 'EDQ-03: the switched-off spare second').toContainText(wsDq.text.OFF);
    await expect(qs.nth(1), 'EDQ-03: … dimmed').toHaveClass(/is-off/);
    await expect(qs.nth(1), 'EDQ-03: … with its own Off tag').toContainText('Off');
    await expect(qs.nth(1)).toContainText('Multiple choice');
    await expect(both, 'EDQ-03: the day itself is not off (one is on)').not.toHaveClass(/is-off/);

    for (const k of ['GAP_A', 'GAP_ADD', 'GAP_STREAKS'] as const) {
      const gap = await dayCell(page, day(k));
      await expect(gap, `EDQ-03: ${k} is a gap`).toHaveClass(/is-gap/);
      await expect(gap).toHaveAttribute('data-testid', 'edq-day');
      await expect(gap).toContainText('No question');
      await expect(gap.getByTestId('edq-day-question')).toHaveCount(0);
    }
    await showMonth(page, TODAY);
    const gapsThisMonth = (['GAP_A', 'GAP_ADD', 'GAP_STREAKS'] as const).filter(k => day(k).slice(0, 7) === TODAY.slice(0, 7)).length;
    await expect(page.getByTestId('edq-day').filter({ hasText: 'No question' }), 'EDQ-03: exactly the seeded gap days of this month').toHaveCount(gapsThisMonth);
    // [NEGATIVE CONTROL] the reserved _streaks doc carries GAP_STREAKS's date and a question — never listed.
    await expect(page.getByText(wsDq.text.STREAKS), 'EDQ-03: ciquestions/_streaks is never listed').toHaveCount(0);

    const after = await dayCell(page, day('AFTER'));
    await expect(after, 'EDQ-03: after the last enabled day, a dashed "+"').toHaveClass(/is-empty/);
    await expect(after).toHaveAttribute('data-testid', 'edq-day');
    await expect(after).not.toContainText('No question');
    await expect(after.locator('svg'), 'EDQ-03: … the "+"').toHaveCount(1);

    const pastEmpty = await dayCell(page, day('PAST_EMPTY'));
    await expect(pastEmpty, 'EDQ-03: a past empty day is plain').toHaveClass(/is-past/);
    expect(await pastEmpty.getAttribute('data-testid'), 'EDQ-03: … not a day button').toBeNull();
    expect(await pastEmpty.evaluate(e => e.tagName), 'EDQ-03: … not clickable').toBe('DIV');
    await expect(pastEmpty.locator('svg'), 'EDQ-03: … no "+"').toHaveCount(0);
    await expect(pastEmpty).toHaveText(String(+day('PAST_EMPTY').slice(8, 10)));

    const past = await dayCell(page, day('PAST'));
    await expect(past.getByTestId('edq-day-question'), 'EDQ-03: a past question is still listed').toContainText(wsDq.text.PAST);
    await expect(past, 'EDQ-03: … all off → the day carries Off').toHaveClass(/is-off/);
    // The day-level tag itself (2026-12-10: toContainText('Off') passed on the wording "EDQ Past Off …" alone).
    await expect(past.locator('.edq-day-top .edq-tag--off'), 'EDQ-03: … and the day\'s own Off tag').toHaveText('Off');
    // [NEGATIVE CONTROL] a doc with no date is never listed (this month or the next).
    await expect(page.getByText(wsDq.text.NODATE)).toHaveCount(0);

    // Month navigation: next shows the next month; Today comes back.
    const back = monthTitleOf(TODAY);
    await showMonth(page, TODAY);
    await page.getByTestId('edq-month-next').click();
    await expect(monthHeading(page)).toHaveText(monthTitleOf(addDays(`${TODAY.slice(0, 8)}01`, 32)));
    await expect(page.getByTestId('edq-calendar')).toBeVisible();
    await expect(page.getByText(wsDq.text.NODATE)).toHaveCount(0);
    await page.getByTestId('edq-month-prev').click();
    await expect(monthHeading(page), 'EDQ-03: prev goes back a month').toHaveText(back);
    await expect(page.getByTestId('edq-calendar')).toBeVisible();
    await page.getByTestId('edq-month-next').click();
    await expect(monthHeading(page)).not.toHaveText(back);
    await page.getByTestId('edq-month-today').click();
    await expect(monthHeading(page), 'EDQ-03: Today brings today’s month back').toHaveText(back);
    await expect((await dayCell(page, TODAY))).toHaveClass(/is-today/);
  });

  test('EDQ-04 Add on a future gap day → the exact new doc', async ({ page }) => {
    await seedWorld(true);
    await openDq(page);
    const target = day('GAP_ADD');
    await (await dayCell(page, target)).click();
    await expect(page.getByRole('dialog', { name: 'New question' })).toBeVisible();
    await expect(page.getByTestId('edq-q-date'), 'EDQ-04: the clicked day').toHaveValue(target);
    await expect(page.getByTestId('edq-q-type-text')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('edq-q-required')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('edq-q-enabled')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('edq-q-delete'), 'EDQ-04: no Delete on a new question').toHaveCount(0);
    await expect(page.getByTestId('edq-q-save'), 'EDQ-04: no question yet').toBeDisabled();

    const text = `EDQ New Radio ${RUN}`;
    await page.getByTestId('edq-q-question').fill(`  ${text}  `);
    await page.getByTestId('edq-q-description').fill('  Pick one  ');
    await page.getByTestId('edq-q-type-radio').click();
    await expect(page.getByTestId('edq-q-type-radio')).toHaveAttribute('aria-checked', 'true');
    const opts = page.getByTestId('edq-q-option');
    await expect(opts, 'EDQ-04: a choice type starts with one option row').toHaveCount(1);
    await expect(page.getByTestId('edq-q-option-remove'), 'EDQ-04: the last row cannot be removed').toBeDisabled();
    await expect(page.getByTestId('edq-q-save'), 'EDQ-04: a choice type needs a non-empty option').toBeDisabled();
    await opts.nth(0).fill('Yes');
    await page.getByTestId('edq-q-option-add').click();
    await opts.nth(1).fill('Maybe');
    await page.getByTestId('edq-q-option-add').click();
    await opts.nth(2).fill('  No ');
    await page.getByTestId('edq-q-option-add').click();
    await expect(opts).toHaveCount(4);                                  // the 4th stays blank
    await page.getByTestId('edq-q-option-remove').nth(1).click();       // drop "Maybe"
    await expect(opts).toHaveCount(3);
    await expect(opts.nth(1)).toHaveValue('  No ');
    await page.getByTestId('edq-q-required').click();
    await expect(page.getByTestId('edq-q-required')).toHaveAttribute('aria-checked', 'false');
    const before = Date.now();
    await saveQuestion(page);

    const rows = await pollUntil(() => dqQuestionsByText(text), r => r.length > 0, { label: 'EDQ-04 created' });
    expect(rows, 'EDQ-04: exactly one doc').toHaveLength(1);
    expect(plain(rows[0].data), 'EDQ-04: exactly the managed fields').toEqual({
      date: target, question: text, type: 'radio', description: 'Pick one', enabled: true, required: false,
      options: ['Yes', 'No'], createdat: '<ts>', updatedat: '<ts>',
    });
    expect(tsMs(rows[0].data.createdat)).toBeGreaterThan(before - 60_000);
    expect(rows[0].id, 'EDQ-04: an auto id, never the reserved one').not.toBe('_streaks');
    const cell = await dayCell(page, target);
    await expect(cell.getByTestId('edq-day-question'), 'EDQ-04: the day now lists it').toContainText(text);
    await expect(cell).not.toHaveClass(/is-gap/);
  });

  test('EDQ-05 One switched-on question per date: fresh re-check before the write, the clash line, Open it, a switched-off duplicate saves', async ({ page }) => {
    await seedWorld(true);
    await openDq(page);
    const text = `EDQ Clash Try ${RUN}`;

    // 1) Another admin fills the date while this dialog is open: the re-check right before the write catches it.
    await page.getByTestId('edq-add-question').click();
    await expect(page.getByRole('dialog', { name: 'New question' })).toBeVisible();
    await expect(page.getByTestId('edq-q-date'), 'EDQ-05: Add question starts on the first free day').toHaveValue(day('GAP_A'));
    await page.getByTestId('edq-q-question').fill(text);
    await expect(page.getByTestId('edq-q-save')).toBeEnabled();
    await expect(page.getByTestId('edq-q-date-error')).toHaveCount(0);
    await dqWriteRaceQuestion(day('GAP_A'));
    await page.getByTestId('edq-q-save').click();
    await expect(page.getByTestId('edq-q-date-error'), 'EDQ-05: the fresh read found the clash').toContainText(`${shortDay(day('GAP_A'))} already has a question.`, { timeout: 30_000 });
    await expect(editor(page), 'EDQ-05: the dialog stays open').toBeVisible();
    await expect(page.getByTestId('edq-q-save')).toBeDisabled();
    expect(await dqQuestionsByText(text), 'EDQ-05: nothing was written').toHaveLength(0);
    await page.getByTestId('edq-q-open-existing').click();
    await expect(page.getByRole('dialog', { name: 'Edit question' }), 'EDQ-05: Open it opens the other question').toBeVisible();
    await expect(page.getByTestId('edq-q-question')).toHaveValue(wsDq.text.RACE);
    await page.getByTestId('edq-editor-close').click();
    await expect(editor(page)).toHaveCount(0);

    // 2) A date that already has an enabled question: blocked at once, with the clash line and Open it.
    await page.getByTestId('edq-add-question').click();
    await page.getByTestId('edq-q-date').fill(day('ON'));
    await page.getByTestId('edq-q-question').fill(text);
    await expect(page.getByTestId('edq-q-date-error')).toContainText(`${shortDay(day('ON'))} already has a question.`);
    await expect(page.getByTestId('edq-q-date')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByTestId('edq-q-save'), 'EDQ-05: Save question disabled on a clash').toBeDisabled();
    await page.getByTestId('edq-q-open-existing').click();
    await expect(page.getByRole('dialog', { name: 'Edit question' })).toBeVisible();
    await expect(page.getByTestId('edq-q-question'), 'EDQ-05: Open it → the enabled question of that date').toHaveValue(wsDq.text.ON);
    await expect(page.getByTestId('edq-q-date')).toHaveValue(day('ON'));
    await page.getByTestId('edq-q-cancel').click();
    await expect(editor(page)).toHaveCount(0);

    // 3) Switched off, a duplicate is allowed (how a spare is parked) — and it saves.
    await page.getByTestId('edq-add-question').click();
    await page.getByTestId('edq-q-date').fill(day('ON'));
    await page.getByTestId('edq-q-question').fill(text);
    await expect(page.getByTestId('edq-q-date-error')).toBeVisible();
    await page.getByTestId('edq-q-enabled').click();
    await expect(page.getByTestId('edq-q-enabled')).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByTestId('edq-q-date-error'), 'EDQ-05: switched off → no clash').toHaveCount(0);
    await page.getByTestId('edq-q-enabled').click();
    await expect(page.getByTestId('edq-q-date-error'), 'EDQ-05: on again → the clash is back').toBeVisible();
    await expect(page.getByTestId('edq-q-save')).toBeDisabled();
    await page.getByTestId('edq-q-enabled').click();
    await saveQuestion(page);
    const rows = await pollUntil(() => dqQuestionsByText(text), r => r.length > 0, { label: 'EDQ-05 parked duplicate' });
    expect(rows).toHaveLength(1);
    expect(plain(rows[0].data)).toEqual({ date: day('ON'), question: text, type: 'text', description: '', enabled: false, required: true, maxlength: 500, createdat: '<ts>', updatedat: '<ts>' });
    expect(await dqQuestion(wsDq.ids.ON), 'EDQ-05: the enabled question is untouched').toMatchObject({ enabled: true, question: wsDq.text.ON });
    const cell = await dayCell(page, day('ON'));
    await expect(cell.getByTestId('edq-day-question'), 'EDQ-05: three listed, the enabled one first').toHaveCount(3);
    await expect(cell.getByTestId('edq-day-question').nth(0)).toContainText(wsDq.text.ON);
  });

  test('EDQ-06 Edit: move the date, new text and max length, switch off → exactly those fields; the calendar follows', async ({ page }) => {
    await seedWorld(true);
    const seededFar = await dqQuestion(wsDq.ids.FAR);
    await openDq(page);
    await openListed(page, day('FAR'), wsDq.text.FAR);
    await expect(page.getByTestId('edq-q-type-text')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('edq-q-maxlength')).toHaveValue('300');
    await expect(page.getByTestId('edq-q-description')).toHaveValue('Seeded description');
    await expect(page.getByTestId('edq-q-delete')).toBeVisible();
    await shot(page, 'built-dialog.png');

    const text = `EDQ Far Edited ${RUN}`;
    await page.getByTestId('edq-q-question').fill(text);
    await page.getByTestId('edq-q-maxlength').fill('250');
    await page.getByTestId('edq-q-date').fill(day('AFTER'));
    await page.getByTestId('edq-q-enabled').click();
    await expect(page.getByTestId('edq-q-enabled')).toHaveAttribute('aria-checked', 'false');
    await saveQuestion(page);

    const doc = await pollUntil(() => dqQuestion(wsDq.ids.FAR), d => d?.question === text, { label: 'EDQ-06 edited' });
    expect(tsMs(doc!.updatedat), 'EDQ-06: updatedat is set').toBeGreaterThan(Date.now() - 120_000);
    expect(tsMs(doc!.createdat), 'EDQ-06: createdat untouched').toBe(tsMs(seededFar!.createdat));
    const { updatedat, ...rest } = doc!;
    expect(rest, 'EDQ-06: only the managed fields changed; the legacy field survives').toEqual({
      ...seededFar, date: day('AFTER'), question: text, maxlength: 250, enabled: false,
    });

    const old = await dayCell(page, day('FAR'));
    await expect(old, 'EDQ-06: the old day is now a gap (DEL is still enabled after it)').toHaveClass(/is-gap/);
    await expect(old).toContainText('No question');
    const moved = await dayCell(page, day('AFTER'));
    await expect(moved.getByTestId('edq-day-question')).toContainText(text);
    await expect(moved, 'EDQ-06: the new day shows it switched off').toHaveClass(/is-off/);
    await expect(moved).toContainText('Off');
  });

  test('EDQ-07 Delete fails closed: answered → blocked, date locked, Switch off instead; unanswered → native confirm', async ({ page }) => {
    await seedWorld(true);
    const seededAns = await dqQuestion(wsDq.ids.ANS);
    await openDq(page);

    await openListed(page, TODAY, wsDq.text.ANS, { answered: true });
    await expect(page.getByTestId('edq-q-type-radio')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('edq-q-option')).toHaveCount(2);
    await expect(page.getByTestId('edq-q-date'), 'EDQ-07: answered → the date is locked').toBeDisabled();
    await page.getByTestId('edq-q-delete').click();
    const blocked = page.getByTestId('edq-q-delete-blocked');
    await expect(blocked, 'EDQ-07: answered questions cannot be deleted').toContainText("Answered questions can't be deleted.", { timeout: 30_000 });
    await expect(page.getByTestId('edq-q-switch-off')).toHaveText('Switch off instead');
    await expect(page.getByTestId('edq-q-date'), 'EDQ-07: still locked once the count is known').toBeDisabled();
    expect(await dqQuestion(wsDq.ids.ANS), 'EDQ-07: the doc is still there').not.toBeNull();
    await page.getByTestId('edq-q-switch-off').click();
    await expect(editor(page)).toHaveCount(0, { timeout: 30_000 });
    const off = await pollUntil(() => dqQuestion(wsDq.ids.ANS), d => d?.enabled === false, { label: 'EDQ-07 switched off' });
    const { updatedat, ...rest } = off!;
    expect(rest, 'EDQ-07: switched off, nothing else changed').toEqual({ ...seededAns, enabled: false });
    expect(await dqResponseCount(wsDq.ids.ANS), 'EDQ-07: the answers are intact').toBe(2);
    await expect(await dayCell(page, TODAY), 'EDQ-07: today now shows Off').toHaveClass(/is-off/);

    await openListed(page, day('DEL'), wsDq.text.DEL);
    let message = '';
    page.once('dialog', d => { message = d.message(); void d.dismiss(); });
    await page.getByTestId('edq-q-delete').click();
    await expect.poll(() => message, { message: 'EDQ-07: the native confirm names the question' }).toBe(`Delete "${wsDq.text.DEL}"?`);
    await expect(editor(page), 'EDQ-07: dismissed → the dialog stays').toBeVisible();
    await expect(page.getByTestId('edq-q-delete')).toBeEnabled();
    expect(await dqQuestion(wsDq.ids.DEL), 'EDQ-07: dismissed → nothing deleted').not.toBeNull();
    page.once('dialog', d => { void d.accept(); });
    await page.getByTestId('edq-q-delete').click();
    await pollUntil(() => dqQuestion(wsDq.ids.DEL), d => d === null, { label: 'EDQ-07 deleted' });
    await expect(editor(page)).toHaveCount(0, { timeout: 30_000 });
    const gone = await dayCell(page, day('DEL'));
    await expect(gone.getByTestId('edq-day-question'), 'EDQ-07: the day no longer lists it').toHaveCount(0);
    await expect(gone, 'EDQ-07: … and is past the last enabled day now: "+"').toHaveClass(/is-empty/);
  });

  test('EDQ-08 The past is blocked (new, moved); a question whose day is over is view only; text max length 1..5000 as a number', async ({ page }) => {
    await seedWorld(true);
    // A past CHOICE question (the world's PAST is text, which renders no option rows). Two days back — a day the world
    // leaves empty and no step below types; own id, run-tagged and "EDQ … <run>" worded: the world's teardown removes it.
    const PC = { id: `${RUN}_edq_past_choice`, text: `EDQ Past Choice ${RUN}`, date: addDays(TODAY, -2) };
    await (db() as any).collection('ciquestions').doc(PC.id).set({
      date: PC.date, question: PC.text, type: 'checkbox', options: ['A', 'B'], description: '', required: true, enabled: true,
      testrunid: RUN, _testdata: true,
    });
    await openDq(page);
    const text = `EDQ Max Length ${RUN}`;

    await page.getByTestId('edq-add-question').click();
    await page.getByTestId('edq-q-question').fill(text);
    await page.getByTestId('edq-q-date').fill(day('PAST_EMPTY'));
    await expect(page.getByTestId('edq-q-save'), 'EDQ-08: a new question on a past day').toBeDisabled();
    await expect(page.getByTestId('edq-q-date')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByTestId('edq-q-date-error'), 'EDQ-08: no clash line for the past').toHaveCount(0);

    // The _streaks doc carries this date: it is no clash.
    await page.getByTestId('edq-q-date').fill(day('GAP_STREAKS'));
    await expect(page.getByTestId('edq-q-date')).toHaveAttribute('aria-invalid', 'false');
    await expect(page.getByTestId('edq-q-save')).toBeEnabled();
    await page.getByTestId('edq-q-type-checkbox').click();
    await page.getByTestId('edq-q-option').nth(0).fill('Never written');
    await page.getByTestId('edq-q-type-text').click();
    const max = page.getByTestId('edq-q-maxlength');
    await expect(max).toHaveAttribute('placeholder', '500');
    for (const bad of ['0', '5001', '2.5']) {
      await max.fill(bad);
      await expect(page.getByTestId('edq-q-save'), `EDQ-08: max length ${bad} is outside 1..5000`).toBeDisabled();
    }
    await max.fill('42');
    await saveQuestion(page);
    const rows = await pollUntil(() => dqQuestionsByText(text), r => r.length > 0, { label: 'EDQ-08 created' });
    expect(rows).toHaveLength(1);
    expect(plain(rows[0].data), 'EDQ-08: a number, and no options on a text question').toEqual({
      date: day('GAP_STREAKS'), question: text, type: 'text', description: '', enabled: true, required: true, maxlength: 42,
      createdat: '<ts>', updatedat: '<ts>',
    });

    // Moving a date into the past.
    await openListed(page, day('DEL'), wsDq.text.DEL);
    await page.getByTestId('edq-q-date').fill(day('PAST_EMPTY'));
    await expect(page.getByTestId('edq-q-save'), 'EDQ-08: moving a date into the past').toBeDisabled();
    await page.getByTestId('edq-q-cancel').click();
    await expect(editor(page)).toHaveCount(0);
    expect((await dqQuestion(wsDq.ids.DEL))?.date, 'EDQ-08: unchanged').toBe(day('DEL'));

    // A question whose day is over (2026-12-10: "when a day completed dont allow to Edit question / delete"): view only.
    const pastBefore = await dqQuestion(wsDq.ids.PAST);
    await openListed(page, day('PAST'), wsDq.text.PAST, { closed: true });
    await expectViewOnly(page, 'EDQ-08 a past question');
    await expect(page.getByTestId('edq-q-maxlength')).toHaveValue('500');
    await page.getByTestId('edq-q-cancel').click();
    await expect(editor(page)).toHaveCount(0);
    expect(await dqQuestion(wsDq.ids.PAST), 'EDQ-08: the past question is untouched').toEqual(pastBefore);

    // … and a past choice question: its option rows, Remove option (two rows, so only the closed day turns it off) and
    // Add option are view only too.
    const pcBefore = await dqQuestion(PC.id);
    await openListed(page, PC.date, PC.text, { closed: true });
    await expect(page.getByTestId('edq-q-type-checkbox'), 'EDQ-08: the past choice question is Multiple choice').toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('edq-q-option'), 'EDQ-08: its two option rows').toHaveCount(2);
    await expect(page.getByTestId('edq-q-option').nth(0)).toHaveValue('A');
    await expect(page.getByTestId('edq-q-option').nth(1)).toHaveValue('B');
    await expect(page.getByTestId('edq-q-option-remove'), 'EDQ-08: a Remove option on each row').toHaveCount(2);
    await expect(page.getByTestId('edq-q-maxlength'), 'EDQ-08: no Max length on a choice question').toHaveCount(0);
    await expectViewOnly(page, 'EDQ-08 a past choice question');
    await page.getByTestId('edq-q-cancel').click();
    await expect(editor(page)).toHaveCount(0);
    expect(await dqQuestion(PC.id), 'EDQ-08: the past choice question is untouched').toEqual(pcBefore);

    // Today's question is still open for edits (its day is not over).
    await openListed(page, TODAY, wsDq.text.ANS, { answered: true });
    await expect(page.getByTestId('edq-q-question'), 'EDQ-08: today stays editable').toBeEnabled();
    await expect(page.getByTestId('edq-q-delete'), 'EDQ-08: … with its Delete').toBeVisible();
    await page.getByTestId('edq-q-cancel').click();
    await expect(editor(page)).toHaveCount(0);
  });

  test('EDQ-09 Restore any day: chips are name · email (id only when unknown); search, add, remove, Save writes exactly the ids', async ({ page }) => {
    await seedWorld(true);
    const seeded = dqSeededSettings();
    const { A, B, GHOST } = wsDq.person;
    await openDq(page);
    await openSettings(page);
    const chips = page.getByTestId('edq-anyday-chip');
    await expect(chips).toHaveCount(2);
    await expect(chips.nth(0), 'EDQ-09: a known person is NAME · EMAIL').toHaveText(chipText(A.name, A.email), { timeout: 60_000 });
    await expect(chips.nth(1), 'EDQ-09: an unknown id stays an id').toHaveText(GHOST);
    await shot(page, 'built-settings.png');

    const search = page.getByTestId('edq-anyday-search');
    await search.fill('EDQ Person');
    const options = page.getByTestId('edq-anyday-option');
    await expect(options, 'EDQ-09: only people not already picked').toHaveCount(1);
    await expect(options.first()).toContainText(B.name);
    await expect(options.first()).toContainText(B.email);
    await options.first().click();
    await expect(search, 'EDQ-09: the search clears').toHaveValue('');
    await expect(chips).toHaveCount(3);
    await expect(chips.nth(2)).toHaveText(chipText(B.name, B.email));
    await chips.filter({ hasText: GHOST }).getByTestId('edq-anyday-remove').click();
    await expect(chips).toHaveCount(2);
    await saveSettings(page);

    const doc = await pollUntil(() => dqSettingsDoc(), d => (d?.restoreanydayusers || []).includes(B.id), { label: 'EDQ-09 saved' });
    const { updatedat, ...rest } = doc!;
    expect(rest, 'EDQ-09: exactly the ids; nothing else').toEqual({ ...seeded, restoreanydayusers: [A.id, B.id], testrunid: RUN, _testdata: true });
    await page.getByTestId('edq-tab-questions').click();
    await expect(page.getByTestId('edq-tab-questions'), 'EDQ-09: back to Questions').toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('edq-calendar')).toBeVisible();
  });

  test('EDQ-10 Load errors: settings → error + Try again, Save disabled; a month → its own error, Save still works', async ({ page }) => {
    expected = [/Daily question: could not load/, /client is offline/i, /Failed to get document/i];
    await seedWorld(true);
    await loginAsWshopAdmin(page);

    // The settings read is held (never reaches the emulator), then the network goes: the server-only read fails.
    const settingsHold = await holdListen(page, 'eiflixstreak');
    try {
      await page.goto('/eiflixdailyquestion', { waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('edq-loading'), 'EDQ-10: Loading… while the settings are read').toBeVisible({ timeout: 60_000 });
      await expect.poll(() => settingsHold.seen(), { message: 'EDQ-10: the settings read is held', timeout: 60_000 }).toBeGreaterThan(0);
      await page.context().setOffline(true);
      await expect(page.getByTestId('edq-load-error'), 'EDQ-10: the settings load failed').toContainText('Could not load the daily question', { timeout: 60_000 });
      await expect(page.getByTestId('edq-save'), 'EDQ-10: Save is disabled after a failed load').toBeDisabled();
      await expect(page.getByTestId('edq-show-switch')).toBeDisabled();
      await expect(page.getByTestId('edq-save-state')).toHaveCount(0);
    } finally {
      await page.context().setOffline(false);
      await settingsHold.dispose();
    }
    await page.getByTestId('edq-retry').click();
    await expect(page.getByTestId('edq-calendar'), 'EDQ-10: Try again loads').toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId('edq-save-state')).toHaveText('No changes');

    // The next month's read is held, then fails: the month says so; the header Save still works.
    const nextFirst = addDays(`${TODAY.slice(0, 8)}01`, 32).slice(0, 8) + '01';
    const monthHold = await holdListen(page, nextFirst);
    try {
      await page.getByTestId('edq-month-next').click();
      await expect(page.getByTestId('edq-month-loading'), 'EDQ-10: the month is loading').toBeVisible();
      await expect.poll(() => monthHold.seen(), { message: 'EDQ-10: the month read is held', timeout: 60_000 }).toBeGreaterThan(0);
      await page.context().setOffline(true);
      await expect(page.getByTestId('edq-month-load-error'), 'EDQ-10: the month load failed').toContainText('Could not load the daily question', { timeout: 60_000 });
    } finally {
      await page.context().setOffline(false);
      await monthHold.dispose();
    }
    await expect(page.getByTestId('edq-load-error'), 'EDQ-10: a month failure is not a settings failure').toHaveCount(0);
    await page.getByTestId('edq-show-switch').click();
    await saveSettings(page);
    await pollUntil(() => dqSettingsDoc(), d => d?.enabled === true, { label: 'EDQ-10 saved during a month error' });
    await page.getByTestId('edq-month-retry').click();
    await expect(page.getByTestId('edq-calendar'), 'EDQ-10: the month comes back').toBeVisible({ timeout: 60_000 });
    await expect(monthHeading(page)).toHaveText(monthTitleOf(nextFirst));
  });

  test('EDQ-11 Answers: counts in the calendar; the Responses tab — the month\'s list, stats, bars, rows (name, New, answer, time, Restored, From), search, 50 of N, long text', async ({ page }) => {
    await seedWorld(true);
    await seedDailyQuestionInsights(TODAY);
    const Q = wsDqIn.q, A = wsDqIn.ans, X = wsDqIn.text;
    const textDay = addDays(TODAY, Q.TEXT.day);
    await openDq(page);

    // The calendar: an answer count on every question dated today or before that has answers; none at 0 or later.
    const count = async (key: string, text: string) =>
      (await dayCell(page, key)).getByTestId('edq-day-question').filter({ hasText: text }).getByTestId('edq-day-count');
    await expect(await count(TODAY, wsDq.text.ANS), 'EDQ-11: today — 4 answers').toHaveText('4', { timeout: 30_000 });
    await expect(await count(TODAY, wsDq.text.ANS)).toHaveAttribute('aria-label', '4 answers');
    await expect(await count(textDay, Q.TEXT.text), 'EDQ-11: the past text question — 52').toHaveText('52', { timeout: 30_000 });
    await expect(await count(addDays(TODAY, Q.M5.day), Q.M5.text), 'EDQ-11: a past question nobody answered — no count').toHaveCount(0);
    await expect(await count(day('PAST'), wsDq.text.PAST), 'EDQ-11: … switched off, same').toHaveCount(0);
    await expect((await dayCell(page, day('DEL'))).getByTestId('edq-day-count'), 'EDQ-11: a later question has no count').toHaveCount(0);
    await expect((await dayCell(page, day('ON'))).getByTestId('edq-day-count')).toHaveCount(0);

    // The Responses tab: today's month first, no later month; this month's questions dated today or before, newest first
    // (the switched-off one too); later questions never listed.
    await page.getByTestId('edq-tab-responses').click();
    await expect(page.getByTestId('edq-tab-responses')).toHaveAttribute('aria-selected', 'true');
    await expect(respMonth(page), 'EDQ-11: today\'s month first').toHaveText(monthTitleOf(TODAY), { timeout: 30_000 });
    await expect(page.getByTestId('edq-resp-month-next'), 'EDQ-11: no later month').toBeDisabled();
    await expect(page.getByTestId('edq-resp-list-loading')).toHaveCount(0, { timeout: 30_000 });
    const mine = page.getByTestId('edq-resp-list').getByTestId('edq-resp-q').filter({ hasText: RUN });
    const listed: Array<[string, string]> = ([
      [TODAY, wsDq.text.ANS], [textDay, Q.TEXT.text], [day('PAST'), wsDq.text.PAST], [addDays(TODAY, Q.M5.day), Q.M5.text],
      [addDays(TODAY, Q.M6.day), Q.M6.text], [addDays(TODAY, Q.M7.day), Q.M7.text], [addDays(TODAY, Q.M8.day), Q.M8.text],
    ] as Array<[string, string]>).filter(([k]) => k.slice(0, 7) === TODAY.slice(0, 7));
    await expect(mine.getByTestId('edq-resp-q-text'), 'EDQ-11: newest first, Off listed, later days not')
      .toHaveText(listed.map(([, t]) => t), { timeout: 30_000 });
    await expect(mine.getByTestId('edq-resp-q-date'), 'EDQ-11: the day without the year').toHaveText(listed.map(([k]) => rowDay(k)));
    for (const t of [wsDq.text.ON, wsDq.text.OFF, wsDq.text.FAR, wsDq.text.DEL]) {
      await expect(page.getByTestId('edq-resp-q').filter({ hasText: t }), `EDQ-11: ${t} is later — not listed`).toHaveCount(0);
    }
    const ansRow = mine.filter({ hasText: wsDq.text.ANS });
    await expect(ansRow, 'EDQ-11: today\'s question is picked first').toHaveAttribute('aria-current', 'true');
    // The Today pill itself (2026-12-10: toContainText('Today') passed on the wording "EDQ Answered Today …" alone).
    await expect(ansRow.locator('.edq-today'), 'EDQ-11: today\'s question carries the Today pill').toHaveText('Today');
    await expect(ansRow.getByTestId('edq-resp-q-count'), 'EDQ-11: today — 4').toHaveText('4', { timeout: 30_000 });
    await expect(ansRow.getByTestId('edq-resp-q-count')).toHaveAttribute('aria-label', '4 answers');
    await expect(editor(page), 'EDQ-11: no dialog').toHaveCount(0);

    // Today's question's answers.
    await expect(page.getByTestId('edq-resp-date')).toHaveText(longDay(TODAY));
    await expect(page.getByTestId('edq-resp-question')).toHaveText(wsDq.text.ANS);
    await expect(page.getByTestId('edq-resp-total'), 'EDQ-11: Answers').toHaveText('4', { timeout: 30_000 });
    await expect(page.getByTestId('edq-resp-ontime'), 'EDQ-11: On time').toHaveText('3');
    await expect(page.getByTestId('edq-resp-restored'), 'EDQ-11: Restored = the answer\'s own flag').toHaveText('1');
    await expect(page.getByTestId('edq-resp-bar'), 'EDQ-11: the options in order, then the wording that is no longer an option')
      .toHaveText([bar('Calm', 2, 50), bar('Busy', 1, 25), bar('Gone option', 1, 25)]);

    const rows = page.getByTestId('edq-resp-row');
    await expect(rows.getByTestId('edq-resp-name'), 'EDQ-11: answer-time order, no time last; the id when in no directory')
      .toHaveText([A.R2.name, A.R0.name, A.R1.name, A.R3.id]);
    await expect(rows.nth(3).getByTestId('edq-resp-name')).toHaveClass(/is-id/);
    await expect(rows.nth(1), 'EDQ-11: the email under the name').toContainText(A.R0.email);
    await expect(page.getByTestId('edq-resp-new'), 'EDQ-11: New only for a new_user_data person not moved to existing').toHaveCount(1);
    await expect(rows.nth(2).getByTestId('edq-resp-new')).toHaveText('New');
    await expect(rows.getByTestId('edq-resp-answer')).toHaveText(['Gone option', 'Calm', 'Busy', 'Calm'].map(a => new RegExp(`^\\s*${a}\\s*$`)));
    await expect(rows.getByTestId('edq-resp-time'), 'EDQ-11: India time; — without one').toHaveText([
      answerTime(dqIstAt(TODAY, 0, 40), TODAY), answerTime(dqIstAt(TODAY, 6, 12), TODAY), answerTime(dqIstAt(TODAY, 8, 10), TODAY), '—',
    ]);
    await expect(page.getByTestId('edq-resp-restored-tag'), 'EDQ-11: the Restored tag on the restored answer only').toHaveCount(1);
    await expect(rows.nth(0).getByTestId('edq-resp-restored-tag')).toHaveText('Restored');
    await expect(rows.getByTestId('edq-resp-from'), 'EDQ-11: App / Web / Widget (answeredfrom) / —').toHaveText(['App', 'Web', 'Widget', '—']);
    await page.getByTestId('edq-resp-search').fill(A.R1.email);
    await expect(rows.getByTestId('edq-resp-name'), 'EDQ-11: search by email').toHaveText([A.R1.name]);
    await page.getByTestId('edq-resp-search').fill('');
    await expect(rows).toHaveCount(4);
    await expect(page.getByTestId('edq-resp-pager'), 'EDQ-11: no pager for 25 rows or fewer').toHaveCount(0);
    await shot(page, 'built-responses.png');

    // Sorting (2026-12-10, Option A of specs/journals/2026-12-10-eiflix-daily-question-tables/mockup.html): a head sorts,
    // again flips; the first click goes A→Z for words, latest first for Answered; a row with no value is last either way.
    const respHead = (sortButton: Locator) => page.locator('th', { has: sortButton });   // literal hook at each call
    const az = [A.R0.name, A.R1.name, A.R2.name].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
    await expect(respHead(page.getByTestId('edq-resp-sort-answered')), 'EDQ-11: opens sorted by Answered, earliest first').toHaveAttribute('aria-sort', 'ascending');
    await expect(respHead(page.getByTestId('edq-resp-sort-name'))).not.toHaveAttribute('aria-sort', /./);
    await page.getByTestId('edq-resp-sort-name').click();
    await expect(rows.getByTestId('edq-resp-name'), 'EDQ-11: Name A→Z, the id-only row last').toHaveText([...az, A.R3.id]);
    await expect(respHead(page.getByTestId('edq-resp-sort-name'))).toHaveAttribute('aria-sort', 'ascending');
    await expect(respHead(page.getByTestId('edq-resp-sort-answered'))).not.toHaveAttribute('aria-sort', /./);
    await page.getByTestId('edq-resp-sort-name').click();
    await expect(rows.getByTestId('edq-resp-name'), 'EDQ-11: again → Z→A, the id-only row still last').toHaveText([...[...az].reverse(), A.R3.id]);
    await expect(respHead(page.getByTestId('edq-resp-sort-name'))).toHaveAttribute('aria-sort', 'descending');
    await page.getByTestId('edq-resp-sort-answer').click();
    await expect(rows.getByTestId('edq-resp-answer'), 'EDQ-11: Answer A→Z').toHaveText(['Busy', 'Calm', 'Calm', 'Gone option'].map(a => new RegExp(`^\\s*${a}\\s*$`)));
    await page.getByTestId('edq-resp-sort-from').click();
    await expect(rows.getByTestId('edq-resp-from'), 'EDQ-11: From A→Z, — last').toHaveText(['App', 'Web', 'Widget', '—']);
    await page.getByTestId('edq-resp-sort-answered').click();
    await expect(rows.getByTestId('edq-resp-name'), 'EDQ-11: Answered from another column → latest first, no time still last')
      .toHaveText([A.R1.name, A.R0.name, A.R2.name, A.R3.id]);
    await expect(respHead(page.getByTestId('edq-resp-sort-answered'))).toHaveAttribute('aria-sort', 'descending');
    await page.getByTestId('edq-resp-sort-answered').click();
    await expect(rows.getByTestId('edq-resp-name'), 'EDQ-11: and back to earliest first').toHaveText([A.R2.name, A.R0.name, A.R1.name, A.R3.id]);
    // A phone: the rows stack and the heads go; the same sort is a Sort by menu + a direction button.
    const wide = page.viewportSize();
    await page.setViewportSize({ width: 600, height: 900 });
    await expect(page.getByTestId('edq-resp-sort-name'), 'EDQ-11: no heads on a phone').toBeHidden();
    await expect(page.getByTestId('edq-resp-sort-by')).toBeVisible();
    await expect(page.getByTestId('edq-resp-sort-by')).toHaveValue('answered');
    await expect(page.getByTestId('edq-resp-sort-dir')).toHaveAttribute('aria-label', 'Ascending');
    await page.getByTestId('edq-resp-sort-by').selectOption('name');
    await expect(rows.getByTestId('edq-resp-name'), 'EDQ-11: Sort by Name → A→Z').toHaveText([...az, A.R3.id]);
    await shotOf(page.getByTestId('edq-resp'), 'built-responses-phone-sort.png');
    await page.getByTestId('edq-resp-sort-dir').click();
    await expect(page.getByTestId('edq-resp-sort-dir')).toHaveAttribute('aria-label', 'Descending');
    await expect(rows.getByTestId('edq-resp-name'), 'EDQ-11: the direction button flips').toHaveText([...[...az].reverse(), A.R3.id]);
    await page.getByTestId('edq-resp-sort-by').selectOption('answered');
    await expect(page.getByTestId('edq-resp-sort-dir'), 'EDQ-11: Answered from the menu → latest first').toHaveAttribute('aria-label', 'Descending');
    await page.getByTestId('edq-resp-sort-dir').click();
    if (wide) await page.setViewportSize(wide);
    await expect(page.getByTestId('edq-resp-sort-by'), 'EDQ-11: no menu where the heads show').toBeHidden();
    await expect(respHead(page.getByTestId('edq-resp-sort-answered'))).toHaveAttribute('aria-sort', 'ascending');

    // The past text question: 52 answers (two pages of 50), a long one clamped.
    const textRow = await respRow(page, textDay, Q.TEXT.text);
    await expect(textRow.getByTestId('edq-resp-q-count'), 'EDQ-11: the past text question — 52').toHaveText('52', { timeout: 30_000 });
    await textRow.click();
    await expect(textRow).toHaveAttribute('aria-current', 'true');
    await expect(page.getByTestId('edq-resp-question')).toHaveText(Q.TEXT.text);
    await expect(page.getByTestId('edq-resp-date')).toHaveText(longDay(textDay));
    await expect(page.getByTestId('edq-resp-total')).toHaveText('52', { timeout: 30_000 });
    await expect(page.getByTestId('edq-resp-ontime')).toHaveText('51');
    await expect(page.getByTestId('edq-resp-restored')).toHaveText('1');
    await expect(page.getByTestId('edq-resp-bar'), 'EDQ-11: no bars on a text question').toHaveCount(0);
    await expect(rows, 'EDQ-11: 50 rows a page').toHaveCount(50);
    const pg = {
      range: page.getByTestId('edq-resp-range'), size: page.getByTestId('edq-resp-page-size'),
      first: page.getByTestId('edq-resp-page-first'), prev: page.getByTestId('edq-resp-page-prev'),
      next: page.getByTestId('edq-resp-page-next'), last: page.getByTestId('edq-resp-page-last'),
    };
    await expect(page.getByTestId('edq-resp-pager')).toBeVisible();
    await expect(pg.range, 'EDQ-11: the range in mat-paginator\'s words').toHaveText('1 – 50 of 52');
    await expect(pg.size.locator('option'), 'EDQ-11: Items per page').toHaveText(['25', '50', '100']);
    await expect(pg.first, 'EDQ-11: on the first page').toBeDisabled();
    await expect(pg.prev).toBeDisabled();
    await expect(pg.next).toBeEnabled();
    await expect(pg.last).toBeEnabled();
    const long = rows.nth(0);
    await expect(long.getByTestId('edq-resp-name')).toHaveText(X.LONG);
    await expect(long.getByTestId('edq-resp-time')).toHaveText(answerTime(dqIstAt(textDay, 7, 0), textDay));
    await expect(long.locator('.edq-atext'), 'EDQ-11: a long answer is clamped').toHaveClass(/is-clamped/);
    await long.getByTestId('edq-resp-text-more').click();
    await expect(long.getByTestId('edq-resp-text-more')).toHaveCount(0);
    await expect(long.locator('.edq-atext'), 'EDQ-11: Show more unfolds it').not.toHaveClass(/is-clamped/);
    await expect(long.locator('.edq-atext')).toHaveText(X.longText.trim());
    await expect(rows.filter({ hasText: X.LATE }), 'EDQ-11: the 52nd row is not on the first page').toHaveCount(0);
    await pg.next.click();
    await expect(rows, 'EDQ-11: page 2').toHaveCount(2);
    await expect(pg.range).toHaveText('51 – 52 of 52');
    await expect(pg.next, 'EDQ-11: on the last page').toBeDisabled();
    await expect(pg.last).toBeDisabled();
    await expect(pg.first).toBeEnabled();
    await expect(pg.prev).toBeEnabled();
    const late = rows.nth(1);
    await expect(late.getByTestId('edq-resp-name')).toHaveText(X.LATE);
    await expect(late.getByTestId('edq-resp-time'), 'EDQ-11: answered on another day → the day in front')
      .toHaveText(answerTime(dqIstAt(addDays(textDay, 1), 21, 5), textDay));
    await expect(late.getByTestId('edq-resp-restored-tag')).toHaveText('Restored');
    await expect(late.getByTestId('edq-resp-from')).toHaveText('Web');
    await page.getByTestId('edq-resp-sort-answered').click();
    await expect(pg.range, 'EDQ-11: a new sort goes back to page 1').toHaveText('1 – 50 of 52');
    await expect(rows.nth(0).getByTestId('edq-resp-name'), 'EDQ-11: latest first → the next-day answer on top').toHaveText(X.LATE);
    await page.getByTestId('edq-resp-sort-answered').click();
    await expect(rows.nth(0).getByTestId('edq-resp-name')).toHaveText(X.LONG);
    await pg.size.selectOption({ label: '100' });
    await expect(rows, 'EDQ-11: 100 a page → every row').toHaveCount(52);
    await expect(pg.range).toHaveText('1 – 52 of 52');
    await expect(pg.next).toBeDisabled();
    await pg.size.selectOption({ label: '25' });
    await expect(pg.range).toHaveText('1 – 25 of 52');
    await shotOf(page.getByTestId('edq-resp-pager'), 'built-responses-pager.png');
    await pg.last.click();
    await expect(pg.range).toHaveText('51 – 52 of 52');
    await pg.first.click();
    await expect(pg.range).toHaveText('1 – 25 of 52');
    await pg.next.click();
    await expect(pg.range).toHaveText('26 – 50 of 52');
    await pg.size.selectOption({ label: '50' });
    await expect(pg.range, 'EDQ-11: a new page size goes back to page 1').toHaveText('1 – 50 of 52');
    await pg.size.selectOption({ label: '25' });
    await pg.next.click();
    await expect(pg.range).toHaveText('26 – 50 of 52');
    await pg.prev.click();
    await expect(pg.range).toHaveText('1 – 25 of 52');
    await pg.next.click();
    await page.getByTestId('edq-resp-search').fill(X.LATE);
    await expect(rows, 'EDQ-11: a search finds it from any page').toHaveCount(1);
    await expect(page.getByTestId('edq-resp-pager')).toHaveCount(0);
    await page.getByTestId('edq-resp-search').fill('');
    await expect(pg.range, 'EDQ-11: … and the rows start again on page 1').toHaveText('1 – 25 of 52');
    await page.getByTestId('edq-resp-sort-name').click();
    await pg.next.click();
    await expect(pg.range).toHaveText('26 – 50 of 52');
    // (respRow: the text question's day may be in the month before today's)
    await (await respRow(page, TODAY, wsDq.text.ANS)).click();
    await expect(page.getByTestId('edq-resp-question')).toHaveText(wsDq.text.ANS);
    await expect(rows.getByTestId('edq-resp-name'), 'EDQ-11: another question keeps the sort (Name A→Z)')
      .toHaveText([...az, A.R3.id], { timeout: 30_000 });
    await expect(respHead(page.getByTestId('edq-resp-sort-name'))).toHaveAttribute('aria-sort', 'ascending');
    await (await respRow(page, textDay, Q.TEXT.text)).click();
    await expect(page.getByTestId('edq-resp-question')).toHaveText(Q.TEXT.text);
    await expect(pg.range, 'EDQ-11: … and the page size, on its page 1').toHaveText('1 – 25 of 52', { timeout: 30_000 });
    await expect(respHead(page.getByTestId('edq-resp-sort-name'))).toHaveAttribute('aria-sort', 'ascending');

    // A switched-off past question nobody answered: listed with Off and 0; "No answers yet".
    const pastRow = await respRow(page, day('PAST'), wsDq.text.PAST);
    // The tag itself (2026-12-10: toContainText('Off') passed on the wording "EDQ Past Off …" alone).
    await expect(pastRow.locator('.edq-tag--off'), 'EDQ-11: the Off tag on the switched-off row').toHaveText('Off');
    await expect(pastRow.getByTestId('edq-resp-q-count'), 'EDQ-11: 0 is shown in the list').toHaveText('0', { timeout: 30_000 });
    await pastRow.click();
    await expect(page.getByTestId('edq-resp-question')).toHaveText(wsDq.text.PAST);
    await expect(page.getByTestId('edq-resp').locator('.edq-rd-tags .edq-tag--off'), 'EDQ-11: the Off tag on the picked question').toHaveText('Off');
    await expect(page.getByTestId('edq-resp-empty'), 'EDQ-11: no answers').toHaveText('No answers yet', { timeout: 30_000 });

    // Leaving and coming back: the same question, read again. A month change picks the newest.
    await page.getByTestId('edq-tab-questions').click();
    await page.getByTestId('edq-tab-responses').click();
    await expect(page.getByTestId('edq-resp-question'), 'EDQ-11: back on the tab — the same question').toHaveText(wsDq.text.PAST);
    await expect(page.getByTestId('edq-resp-empty')).toHaveText('No answers yet', { timeout: 30_000 });
    // A month with no question (two months back): "No question", nothing picked.
    await showRespMonth(page, addDays(`${TODAY.slice(0, 8)}01`, -40));
    if (await page.getByTestId('edq-resp-list').getByTestId('edq-resp-q').count() === 0) {
      await expect(page.getByTestId('edq-resp-list-empty'), 'EDQ-11: an empty month').toHaveText('No question');
      await expect(page.getByTestId('edq-resp'), 'EDQ-11: nothing picked').toHaveCount(0);
    } else {
      test.info().annotations.push({ type: 'note', description: 'questions not from this run two months back: the empty month skipped' });
    }
    await showRespMonth(page, TODAY);
    await page.getByTestId('edq-resp-month-prev').click();
    await expect(respMonth(page)).toHaveText(monthTitleOf(addDays(`${TODAY.slice(0, 8)}01`, -1)));
    await expect(page.getByTestId('edq-resp-month-next'), 'EDQ-11: an earlier month has a later one').toBeEnabled();
    await page.getByTestId('edq-resp-month-next').click();
    await expect(respMonth(page)).toHaveText(monthTitleOf(TODAY));
    await expect(page.getByTestId('edq-resp-month-next')).toBeDisabled();
    await expect(mine.filter({ hasText: wsDq.text.ANS }), 'EDQ-11: after a month change the newest is picked').toHaveAttribute('aria-current', 'true', { timeout: 30_000 });
    await expect(page.getByTestId('edq-resp-question')).toHaveText(wsDq.text.ANS);

    // The question dialog is the question only.
    await page.getByTestId('edq-tab-questions').click();
    await openListed(page, textDay, Q.TEXT.text, { closed: true });
    await expectViewOnly(page, 'EDQ-11 the past text question');
    await expect(editor(page).getByRole('tab'), 'EDQ-11: no tabs in the dialog').toHaveCount(0);
    await page.getByTestId('edq-q-cancel').click();
    await expect(editor(page)).toHaveCount(0);
  });

  test('EDQ-12 Streaks: only streak records; status per the apps\' rule; cells; cards count + filter (New users); search; pages; sorting; never written', async ({ page }) => {
    await seedWorld(true);
    await seedDailyQuestionInsights(TODAY);
    const foreign = await dqForeignStreakCount();
    if (foreign) test.info().annotations.push({ type: 'note', description: `${foreign} streak record(s) not from this run: exact counts / order skipped` });
    const writesBefore = await dqStreakUpdateTimes();
    const S = wsDqIn.streak;
    await openDq(page);
    await page.getByTestId('edq-tab-streaks').click();
    await expect(page.getByTestId('edq-tab-streaks')).toHaveAttribute('aria-selected', 'true');
    const rows = page.getByTestId('edq-streak-row');
    await expect(rows.first(), 'EDQ-12: the list').toBeVisible({ timeout: 60_000 });
    await shot(page, 'built-streaks.png');

    // Each person, found by search: the status (the apps' planDailyQuestion with the SAVED settings: 3 days, 4 a month).
    type Want = { find: string; main: string; status: string; missed?: string; streak: string; best: string; last: number;
      answers: string; first: number; restores: string; full?: boolean; isNew?: boolean; isId?: boolean; lost?: boolean };
    const want: Want[] = [
      { find: S.DONE.name, main: S.DONE.name, status: 'Answered today', streak: '5', best: '9', last: 0, answers: '20', first: -40, restores: '0/4' },
      { find: S.TODO.name, main: S.TODO.name, status: 'Not answered yet', streak: '3', best: '3', last: -2, answers: '3', first: -4, restores: '0/4', isNew: true },
      { find: S.RESTORE.name, main: S.RESTORE.name, status: 'Can restore', missed: 'Missed 1 day', streak: '4', best: '6', last: -5, answers: '10', first: -30, restores: '1/4' },
      { find: S.LASTDAY.name, main: S.LASTDAY.name, status: 'Can restore', missed: 'Missed 3 days · last day', streak: '2', best: '8', last: -7, answers: '12', first: -20, restores: '0/4' },
      { find: S.LOST.name, main: S.LOST.name, status: 'Streak lost', streak: '0', best: '12', last: -9, answers: '30', first: -60, restores: '0/4', lost: true },
      // 4 question days missed by date, but the apps' read of 4 docs holds the switched-off PAST: 3 → still a restore.
      { find: S.OFFSLOT.name, main: S.OFFSLOT.name, status: 'Can restore', missed: 'Missed 3 days · last day', streak: '7', best: '7', last: -8, answers: '16', first: -45, restores: '0/4' },
      { find: S.FULL.name, main: S.FULL.name, status: 'Streak lost', streak: '0', best: '5', last: -5, answers: '9', first: -30, restores: '4/4', full: true, lost: true },
      { find: S.ANYDAY.name, main: S.ANYDAY.name, status: 'Can restore', missed: 'Missed 4 days', streak: '6', best: '6', last: -8, answers: '15', first: -50, restores: '0/4' },
      { find: S.NOBODY.id, main: S.NOBODY.id, status: 'Not answered yet', streak: '1', best: '1', last: -1, answers: '1', first: -1, restores: '0/4', isId: true },
    ];
    const search = page.getByTestId('edq-streak-search');
    for (const w of want) {
      await search.fill(w.find);
      await expect(rows, `EDQ-12: ${w.main} — one row`).toHaveCount(1);
      const r = rows.first();
      await expect(r.getByTestId('edq-streak-name')).toHaveText(w.main);
      if (w.isId) await expect(r.getByTestId('edq-streak-name'), 'EDQ-12: in no directory → the id, muted').toHaveClass(/is-id/);
      await expect(r.getByTestId('edq-streak-new'), `EDQ-12: ${w.main} New tag`).toHaveCount(w.isNew ? 1 : 0);
      await expect(r.getByTestId('edq-streak-status'), `EDQ-12: ${w.main} status`).toHaveText(w.status);
      if (w.missed) await expect(r.getByTestId('edq-streak-missed'), `EDQ-12: ${w.main} missed line`).toHaveText(w.missed);
      else await expect(r.getByTestId('edq-streak-missed')).toHaveCount(0);
      await expect(r.getByTestId('edq-streak-current'), `EDQ-12: ${w.main} streak (lost → 0)`).toHaveText(w.streak);
      await expect(r.getByTestId('edq-streak-best')).toHaveText(w.best);
      await expect(r.getByTestId('edq-streak-last')).toHaveText(dayLabel(addDays(TODAY, w.last)));
      await expect(r.getByTestId('edq-streak-answers')).toHaveText(w.answers);
      await expect(r.getByTestId('edq-streak-first')).toHaveText(dayLabel(addDays(TODAY, w.first)));
      await expect(r.getByTestId('edq-streak-restores'), `EDQ-12: ${w.main} restores used this month`).toHaveText(w.restores);
      if (w.full) await expect(r.getByTestId('edq-streak-restores'), 'EDQ-12: used up → marked').toHaveClass(/is-full/);
      if (w.lost) await expect(r).toHaveClass(/is-lost/);
    }
    await search.fill(S.BAD);
    await expect(rows, 'EDQ-12: a record without lastanswereddate is never listed').toHaveCount(0);
    await search.fill('');

    // The cards: counts, and each one filters.
    // Each card hook written out, so the readiness check sees every one.
    const cards: Record<string, Locator> = {
      all: page.getByTestId('edq-streak-card-all'), done: page.getByTestId('edq-streak-card-done'),
      todo: page.getByTestId('edq-streak-card-todo'), restore: page.getByTestId('edq-streak-card-restore'),
      lost: page.getByTestId('edq-streak-card-lost'), new: page.getByTestId('edq-streak-card-new'),
    };
    const card = (k: string) => cards[k];
    if (!foreign) {
      const counts: Record<string, string> = { all: '59', done: '51', todo: '2', restore: '4', lost: '2', new: '1' };
      for (const [k, n] of Object.entries(counts)) await expect(card(k).locator('b'), `EDQ-12: card ${k}`).toHaveText(n);
    }
    await expect(card('all')).toHaveAttribute('aria-pressed', 'true');
    const names = rows.getByTestId('edq-streak-name');
    await card('new').click();
    await expect(card('new')).toHaveAttribute('aria-pressed', 'true');
    await expect(card('all')).toHaveAttribute('aria-pressed', 'false');
    if (!foreign) await expect(names, 'EDQ-12: New users').toHaveText([S.TODO.name]);
    else await expect(rows.filter({ hasText: S.TODO.name })).toHaveCount(1);
    await card('restore').click();
    if (!foreign) await expect(names, 'EDQ-12: Can restore — biggest streak first').toHaveText([S.OFFSLOT.name, S.ANYDAY.name, S.RESTORE.name, S.LASTDAY.name]);
    await card('lost').click();
    if (!foreign) await expect(names, 'EDQ-12: Streak lost — best first').toHaveText([S.LOST.name, S.FULL.name]);
    await card('todo').click();
    if (!foreign) await expect(names).toHaveText([S.TODO.name, S.NOBODY.id]);
    // Pages (2026-12-10, Option A of specs/journals/2026-12-10-eiflix-daily-question-tables/mockup.html).
    const pg = {
      range: page.getByTestId('edq-streak-range'), size: page.getByTestId('edq-streak-page-size'),
      first: page.getByTestId('edq-streak-page-first'), prev: page.getByTestId('edq-streak-page-prev'),
      next: page.getByTestId('edq-streak-page-next'), last: page.getByTestId('edq-streak-page-last'),
    };
    await expect(page.getByTestId('edq-streak-pager'), 'EDQ-12: no pager for 25 rows or fewer').toHaveCount(0);
    await card('done').click();
    await expect(page.getByTestId('edq-streak-pager')).toBeVisible();
    if (!foreign) {
      await expect(rows, 'EDQ-12: 51 answered today → 50 a page').toHaveCount(50);
      await expect(pg.range).toHaveText('1 – 50 of 51');
      await expect(names.first()).toHaveText(S.DONE.name);
    }
    await card('all').click();
    if (!foreign) {
      await expect(rows).toHaveCount(50);
      await expect(pg.range).toHaveText('1 – 50 of 59');
      await expect(pg.size.locator('option'), 'EDQ-12: Items per page').toHaveText(['25', '50', '100']);
      await expect(pg.first, 'EDQ-12: on the first page').toBeDisabled();
      await expect(pg.prev).toBeDisabled();
      await expect(names.nth(0)).toHaveText(S.TODO.name);
      await expect(names.nth(1)).toHaveText(S.NOBODY.id);
      await expect(names.nth(2)).toHaveText(S.OFFSLOT.name);
      await expect(names.nth(6)).toHaveText(S.DONE.name);
      await expect(rows.filter({ hasText: S.LOST.name }), 'EDQ-12: the lost ones sort last — on the last page').toHaveCount(0);
      await pg.last.click();
      await expect(rows).toHaveCount(9);
      await expect(pg.range).toHaveText('51 – 59 of 59');
      await expect(pg.next, 'EDQ-12: on the last page').toBeDisabled();
      await expect(pg.last).toBeDisabled();
      await expect(names.nth(7)).toHaveText(S.LOST.name);
      await expect(names.nth(8)).toHaveText(S.FULL.name);
      await pg.prev.click();
      await expect(pg.range).toHaveText('1 – 50 of 59');
      await pg.size.selectOption({ label: '25' });
      await expect(rows).toHaveCount(25);
      await expect(pg.range).toHaveText('1 – 25 of 59');
      await pg.next.click();
      await expect(pg.range).toHaveText('26 – 50 of 59');
      await pg.size.selectOption({ label: '50' });
      await expect(pg.range, 'EDQ-12: a new page size goes back to page 1').toHaveText('1 – 50 of 59');
      await pg.size.selectOption({ label: '25' });
      await pg.next.click();
      await expect(pg.range).toHaveText('26 – 50 of 59');
      await pg.first.click();
      await expect(pg.range).toHaveText('1 – 25 of 59');
      await pg.next.click();
      await card('all').click();
      await expect(pg.range, 'EDQ-12: a card goes back to page 1').toHaveText('1 – 25 of 59');
      await pg.next.click();
      await search.fill(S.LOST.name);
      await expect(rows, 'EDQ-12: a search finds it from any page').toHaveCount(1);
      await expect(page.getByTestId('edq-streak-pager')).toHaveCount(0);
      await search.fill('');
      await expect(pg.range, 'EDQ-12: … and the rows start again on page 1').toHaveText('1 – 25 of 59');
      await pg.size.selectOption({ label: '100' });
      await expect(rows, 'EDQ-12: 100 a page → everyone').toHaveCount(59);
      await expect(pg.range).toHaveText('1 – 59 of 59');
      await pg.size.selectOption({ label: '50' });
      await expect(pg.range).toHaveText('1 – 50 of 59');
    }

    // Sorting: every head, on the four Can restore people (known numbers). The table needs room for its heads.
    const narrow = page.viewportSize();
    await page.setViewportSize({ width: 1600, height: 900 });
    // Each head hook written out, so the readiness check sees every one.
    const heads: Record<string, Locator> = {
      name: page.getByTestId('edq-streak-sort-name'), status: page.getByTestId('edq-streak-sort-status'),
      streak: page.getByTestId('edq-streak-sort-streak'), best: page.getByTestId('edq-streak-sort-best'),
      last: page.getByTestId('edq-streak-sort-last'), answers: page.getByTestId('edq-streak-sort-answers'),
      first: page.getByTestId('edq-streak-sort-first'), restores: page.getByTestId('edq-streak-sort-restores'),
    };
    const skHead = (k: string) => page.locator('th', { has: heads[k] });
    await expect(heads.status, 'EDQ-12: the heads show when the table has room').toBeVisible();
    await expect(page.getByTestId('edq-streak-sort-by'), 'EDQ-12: no Sort by menu then').toBeHidden();
    await expect(skHead('status'), 'EDQ-12: opens by Status').toHaveAttribute('aria-sort', 'ascending');
    await shotOf(page.locator('.edq-sk thead'), 'built-streaks-heads.png');
    await shotOf(page.getByTestId('edq-streak-pager'), 'built-streaks-pager.png');
    await card('restore').click();
    const [OS, AD, RS, LD] = [S.OFFSLOT.name, S.ANYDAY.name, S.RESTORE.name, S.LASTDAY.name];
    const byName = [OS, AD, RS, LD].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
    // [column, the order after the click, aria-sort]: another head starts its own way, the same head flips.
    const steps: [string, string[], string][] = [
      ['name', byName, 'ascending'],
      ['name', [...byName].reverse(), 'descending'],
      ['status', [OS, AD, RS, LD], 'ascending'],               // one status: the usual order
      ['streak', [OS, AD, RS, LD], 'descending'],              // 7, 6, 4, 2
      ['streak', [LD, RS, AD, OS], 'ascending'],
      ['best', [LD, OS, AD, RS], 'descending'],                // 8, 7, 6 = 6 (tie: streak 6 > 4)
      ['last', [RS, LD, OS, AD], 'descending'],                // −5, −7, −8 = −8 (tie: streak 7 > 6)
      ['answers', [OS, AD, LD, RS], 'descending'],             // 16, 15, 12, 10
      ['first', [LD, RS, OS, AD], 'descending'],               // −20, −30, −45, −50
      ['restores', [RS, OS, AD, LD], 'descending'],            // 1, then 0s in the usual order
      ['restores', [OS, AD, LD, RS], 'ascending'],
    ];
    for (const [k, order, aria] of steps) {
      await heads[k].click();
      await expect(skHead(k), `EDQ-12: ${k} → ${aria}`).toHaveAttribute('aria-sort', aria);
      if (!foreign) await expect(names, `EDQ-12: sorted by ${k}, ${aria}`).toHaveText(order);
    }
    await expect(skHead('name'), 'EDQ-12: only the sorted head carries aria-sort').not.toHaveAttribute('aria-sort', /./);
    // Narrower than 1060px the people stack: no heads, the same sort as a menu + a direction button.
    await page.setViewportSize({ width: 900, height: 900 });
    await expect(heads.name, 'EDQ-12: stacked — no heads').toBeHidden();
    await expect(page.getByTestId('edq-streak-sort-by')).toBeVisible();
    await expect(page.getByTestId('edq-streak-sort-by')).toHaveValue('restores');
    await expect(page.getByTestId('edq-streak-sort-dir')).toHaveAttribute('aria-label', 'Ascending');
    await page.getByTestId('edq-streak-sort-by').selectOption('answers');
    await expect(page.getByTestId('edq-streak-sort-dir'), 'EDQ-12: a number from the menu → largest first').toHaveAttribute('aria-label', 'Descending');
    if (!foreign) await expect(names).toHaveText([OS, AD, LD, RS]);
    await page.getByTestId('edq-streak-sort-dir').click();
    await expect(page.getByTestId('edq-streak-sort-dir')).toHaveAttribute('aria-label', 'Ascending');
    if (!foreign) await expect(names, 'EDQ-12: the direction button flips').toHaveText([RS, LD, AD, OS]);
    await shotOf(page.locator('.edq-sk-wrap'), 'built-streaks-sortbar.png');
    if (narrow) await page.setViewportSize(narrow);

    expect(await dqStreakUpdateTimes(), 'EDQ-12: the Streaks tab never writes a streak record').toEqual(writesBefore);
  });

  test('EDQ-13 The Streaks and Responses reads: Loading…, a failure says so with Try again (recovers); no records → "No streaks yet"', async ({ page }) => {
    expected = [/Daily question: could not load the (streaks|answers|questions)/, /client is offline/i, /Failed to get document/i];
    await seedWorld(true);
    const foreign = await dqForeignStreakCount();
    await openDq(page);

    const streakHold = await holdListen(page, '_streaks');
    try {
      await page.getByTestId('edq-tab-streaks').click();
      await expect(page.getByTestId('edq-streak-loading'), 'EDQ-13: Loading… while the streaks are read').toBeVisible();
      await expect.poll(() => streakHold.seen(), { message: 'EDQ-13: the streak read is held', timeout: 60_000 }).toBeGreaterThan(0);
      await page.context().setOffline(true);
      await expect(page.getByTestId('edq-streak-error'), 'EDQ-13: the streak read failed').toContainText('Could not load the daily question', { timeout: 60_000 });
    } finally {
      await page.context().setOffline(false);
      await streakHold.dispose();
    }
    await page.getByTestId('edq-streak-retry').click();
    if (!foreign) {
      await expect(page.getByTestId('edq-streak-empty'), 'EDQ-13: Try again loads; no streak records (the seeded one has no lastanswereddate)')
        .toHaveText('No streaks yet', { timeout: 60_000 });
    } else {
      test.info().annotations.push({ type: 'note', description: `${foreign} streak record(s) not from this run: "No streaks yet" skipped` });
      await expect(page.getByTestId('edq-streak-row').first(), 'EDQ-13: Try again loads').toBeVisible({ timeout: 60_000 });
    }

    // The Responses list: its month read held, then the network gone.
    await page.getByTestId('edq-tab-questions').click();
    const listHold = await holdListen(page, `${TODAY.slice(0, 8)}01`);
    try {
      await page.getByTestId('edq-tab-responses').click();
      await expect(page.getByTestId('edq-resp-list-loading'), 'EDQ-13: Loading… while the list is read').toBeVisible();
      await expect.poll(() => listHold.seen(), { message: 'EDQ-13: the list read is held', timeout: 60_000 }).toBeGreaterThan(0);
      await page.context().setOffline(true);
      await expect(page.getByTestId('edq-resp-list-error'), 'EDQ-13: the list read failed').toContainText('Could not load the daily question', { timeout: 60_000 });
      await expect(page.getByTestId('edq-resp'), 'EDQ-13: no answers without a list').toHaveCount(0);
    } finally {
      await page.context().setOffline(false);
      await listHold.dispose();
    }

    // Try again: the list loads and today's question is picked — its answers read held, then the network gone.
    const respHold = await holdListen(page, wsDq.ids.ANS);
    try {
      await page.getByTestId('edq-resp-list-retry').click();
      await expect(page.getByTestId('edq-resp-q').filter({ hasText: wsDq.text.ANS }), 'EDQ-13: Try again loads the list').toHaveAttribute('aria-current', 'true', { timeout: 60_000 });
      await expect(page.getByTestId('edq-resp-loading'), 'EDQ-13: Loading… while the answers are read').toBeVisible();
      await expect.poll(() => respHold.seen(), { message: 'EDQ-13: the answers read is held', timeout: 60_000 }).toBeGreaterThan(0);
      await page.context().setOffline(true);
      await expect(page.getByTestId('edq-resp-error'), 'EDQ-13: the answers read failed').toContainText('Could not load the daily question', { timeout: 60_000 });
    } finally {
      await page.context().setOffline(false);
      await respHold.dispose();
    }
    await page.getByTestId('edq-resp-retry').click();
    await expect(page.getByTestId('edq-resp-total'), 'EDQ-13: Try again loads the two seeded answers').toHaveText('2', { timeout: 60_000 });
  });

  test('EDQ-14 Streaks: a sort — a head, again on it, the Sort by menu, the direction button — goes back to page 1 and sorts every page, not only the one shown', async ({ page }) => {
    await seedWorld(true);
    await seedDailyQuestionInsights(TODAY);
    const foreign = await dqForeignStreakCount();
    if (foreign) test.info().annotations.push({ type: 'note', description: `${foreign} streak record(s) not from this run: the row order skipped` });
    const writesBefore = await dqStreakUpdateTimes();
    const S = wsDqIn.streak;
    const N = 59 + foreign;
    /** The bulk records (all alike: Answered today, 1 / 1) in their tie order — by id. */
    const bulk = (n: number) => Array.from({ length: n }, (_, i) => S.bulk(i));
    await openDq(page);
    const wide = page.viewportSize();
    await page.setViewportSize({ width: 1600, height: 900 });   // the table has room for its heads
    await page.getByTestId('edq-tab-streaks').click();
    const rows = page.getByTestId('edq-streak-row');
    const names = rows.getByTestId('edq-streak-name');
    await expect(rows.first(), 'EDQ-14: the list').toBeVisible({ timeout: 60_000 });
    const range = page.getByTestId('edq-streak-range');
    const next = page.getByTestId('edq-streak-page-next');
    const bestHead = page.locator('th', { has: page.getByTestId('edq-streak-sort-best') });
    await expect(page.locator('th', { has: page.getByTestId('edq-streak-sort-status') }), 'EDQ-14: opens by Status').toHaveAttribute('aria-sort', 'ascending');
    await page.getByTestId('edq-streak-page-size').selectOption({ label: '25' });
    await expect(range).toHaveText(`1 – 25 of ${N}`);
    if (!foreign) {
      // By Status (2 Not answered yet, 4 Can restore, 51 Answered today, 2 Streak lost) the best streak — Lost, 12 — is on
      // the LAST page.
      await page.getByTestId('edq-streak-page-last').click();
      await expect(range).toHaveText('51 – 59 of 59');
      await expect(rows.filter({ hasText: S.LOST.name }), 'EDQ-14: by Status, the best streak is on the last page').toHaveCount(1);
      await page.getByTestId('edq-streak-page-prev').click();
    } else {
      await next.click();
    }
    await expect(range).toHaveText(`26 – 50 of ${N}`);

    // A head, from page 2: page 1, sorted across all the rows.
    await page.getByTestId('edq-streak-sort-best').click();
    await expect(bestHead, 'EDQ-14: Best, largest first').toHaveAttribute('aria-sort', 'descending');
    await expect(range, 'EDQ-14: a head goes back to page 1').toHaveText(`1 – 25 of ${N}`);
    // 12, 9, 8, 7, 6 = 6 (tie: streak 6 > 4), 5, 3, then the 1s (tie: Not answered yet first, then by name / id).
    if (!foreign) {
      await expect(names, 'EDQ-14: … sorted across every page: the best streak, from the last page, on top').toHaveText([
        S.LOST.name, S.DONE.name, S.LASTDAY.name, S.OFFSLOT.name, S.ANYDAY.name, S.RESTORE.name, S.FULL.name, S.TODO.name, S.NOBODY.id, ...bulk(16),
      ]);
    }
    // The same head again, from page 2: flipped, and page 1.
    await next.click();
    await expect(range).toHaveText(`26 – 50 of ${N}`);
    await page.getByTestId('edq-streak-sort-best').click();
    await expect(bestHead, 'EDQ-14: again → smallest first').toHaveAttribute('aria-sort', 'ascending');
    await expect(range, 'EDQ-14: flipping goes back to page 1 too').toHaveText(`1 – 25 of ${N}`);
    if (!foreign) await expect(names, 'EDQ-14: best 1 first (tie: Not answered yet before Answered today)').toHaveText([S.NOBODY.id, ...bulk(24)]);

    // Where the table stacks: the Sort by menu and the direction button, each from page 2.
    await page.setViewportSize({ width: 900, height: 900 });
    const sortBy = page.getByTestId('edq-streak-sort-by');
    const dir = page.getByTestId('edq-streak-sort-dir');
    await expect(sortBy, 'EDQ-14: stacked — the Sort by menu').toBeVisible();
    await expect(sortBy).toHaveValue('best');
    await expect(dir).toHaveAttribute('aria-label', 'Ascending');
    await next.click();
    await expect(range).toHaveText(`26 – 50 of ${N}`);
    await sortBy.selectOption('streak');
    await expect(dir, 'EDQ-14: Streak from the menu → largest first').toHaveAttribute('aria-label', 'Descending');
    await expect(range, 'EDQ-14: the Sort by menu goes back to page 1').toHaveText(`1 – 25 of ${N}`);
    // 7, 6, 5, 4, 3, 2, then the 1s — Off Slot (7) was on the last page of Best ↑.
    if (!foreign) {
      await expect(names, 'EDQ-14: … sorted across every page').toHaveText([
        S.OFFSLOT.name, S.ANYDAY.name, S.DONE.name, S.RESTORE.name, S.TODO.name, S.LASTDAY.name, S.NOBODY.id, ...bulk(18),
      ]);
    }
    await next.click();
    await expect(range).toHaveText(`26 – 50 of ${N}`);
    await dir.click();
    await expect(dir).toHaveAttribute('aria-label', 'Ascending');
    await expect(range, 'EDQ-14: the direction button goes back to page 1').toHaveText(`1 – 25 of ${N}`);
    // The two lost (shown 0; tie: best 12 > 5) — from the last page of Streak ↓ — then the 1s.
    if (!foreign) await expect(names, 'EDQ-14: smallest first').toHaveText([S.LOST.name, S.FULL.name, S.NOBODY.id, ...bulk(22)]);
    if (wide) await page.setViewportSize(wide);

    expect(await dqStreakUpdateTimes(), 'EDQ-14: the Streaks tab never writes a streak record').toEqual(writesBefore);
  });

  test('EDQ-15 Streaks re-read on every open: the old list stays meanwhile (no Loading), new records arrive, page + search kept (clamped), a failed re-read keeps the list', async ({ page }) => {
    expected = [/Daily question: could not load the streaks/, /client is offline/i, /Failed to get document/i];
    test.setTimeout(test.info().timeout + 60_000);
    await seedWorld(true);
    await seedDailyQuestionInsights(TODAY);
    const foreign = await dqForeignStreakCount();
    const N = 59 + foreign;
    const S = wsDqIn.streak;
    const NEW = S.bulk(S.BULK);                 // a 51st "bulk" id: never seeded; the bulk search matches it
    const BULK = S.bulk(0).slice(0, -2);        // the bulk records' shared id prefix: exactly those 50 (any run's others differ)
    await openDq(page);
    await page.getByTestId('edq-tab-streaks').click();
    const rows = page.getByTestId('edq-streak-row');
    await expect(rows.first(), 'EDQ-15: the list').toBeVisible({ timeout: 60_000 });
    const people = page.getByTestId('edq-streak-card-all').locator('b');
    const search = page.getByTestId('edq-streak-search');
    const range = page.getByTestId('edq-streak-range');
    await expect(people).toHaveText(String(N));
    // A card other than the default All, so "the card is kept" can fail: Answered today. Every bulk record (and NEW
    // below) answered today, so the search keeps exactly the same rows as under All (50, then 51). The card goes first
    // — picking one goes back to page 1.
    const allCard = page.getByTestId('edq-streak-card-all');
    const doneCard = page.getByTestId('edq-streak-card-done');
    await doneCard.click();
    await expect(doneCard).toHaveAttribute('aria-pressed', 'true');
    await expect(allCard).toHaveAttribute('aria-pressed', 'false');
    await search.fill(BULK);
    await page.getByTestId('edq-streak-page-size').selectOption({ label: '25' });
    await expect(range).toHaveText('1 – 25 of 50');
    await page.getByTestId('edq-streak-page-next').click();
    await expect(range).toHaveText('26 – 50 of 50');

    // 1) A record written since; back on the tab the read is held: the old list stays, no Loading. Then it lands.
    await dqBehindPutStreak(TODAY, NEW, { first: 0, cur: 1, best: 1, last: 0, total: 1 });
    await page.getByTestId('edq-tab-questions').click();
    const slow = await pauseListen(page, '_streaks');
    try {
      await page.getByTestId('edq-tab-streaks').click();
      await expect.poll(() => slow.seen(), { message: 'EDQ-15: opening the tab reads the streaks again', timeout: 60_000 }).toBeGreaterThan(0);
      await expect(page.getByTestId('edq-streak-loading'), 'EDQ-15: no Loading over a list already shown').toHaveCount(0);
      await expect(people, 'EDQ-15: the old list stays until the new one').toHaveText(String(N));
      await expect(range).toHaveText('26 – 50 of 50');
      await expect(rows).toHaveCount(25);
      await expect(doneCard, 'EDQ-15: … under the card picked').toHaveAttribute('aria-pressed', 'true');
    } finally {
      await slow.dispose();
    }
    await expect(people, 'EDQ-15: the new read brings the record written since').toHaveText(String(N + 1), { timeout: 60_000 });
    await expect(doneCard, 'EDQ-15: the card is kept (Answered today)').toHaveAttribute('aria-pressed', 'true');
    await expect(allCard, 'EDQ-15: … not put back to All').toHaveAttribute('aria-pressed', 'false');
    await expect(search, 'EDQ-15: the search is kept').toHaveValue(BULK);
    await expect(range, 'EDQ-15: … and the page').toHaveText('26 – 50 of 51');
    await page.getByTestId('edq-streak-page-last').click();
    await expect(range).toHaveText('51 – 51 of 51');
    await expect(rows.getByTestId('edq-streak-name'), 'EDQ-15: the new record (in no directory: its id)').toHaveText([NEW]);

    // 2) Two records go while page 3 is shown: back on the tab, the last page there is (page 2).
    await dqBehindDropStreaks([NEW, S.bulk(S.BULK - 1)]);
    const writesBefore = await dqStreakUpdateTimes();
    await page.getByTestId('edq-tab-questions').click();
    await page.getByTestId('edq-tab-streaks').click();
    await expect(people, 'EDQ-15: the re-read landed').toHaveText(String(N - 1), { timeout: 60_000 });
    await expect(range, 'EDQ-15: the page is clamped to the last one there is').toHaveText('26 – 49 of 49');
    await expect(rows).toHaveCount(24);
    await expect(page.getByTestId('edq-streak-page-next')).toBeDisabled();
    await expect(search).toHaveValue(BULK);
    await expect(doneCard, 'EDQ-15: the card is kept through the clamp').toHaveAttribute('aria-pressed', 'true');

    // 3) A re-read that fails (held, then the network goes): the list stays, no error over it.
    await page.getByTestId('edq-tab-questions').click();
    const hold = await holdListen(page, '_streaks');
    try {
      await page.getByTestId('edq-tab-streaks').click();
      await expect.poll(() => hold.seen(), { message: 'EDQ-15: the re-read is held', timeout: 60_000 }).toBeGreaterThan(0);
      await page.context().setOffline(true);
      await expect.poll(() => guard.all.some(m => m.includes('Daily question: could not load the streaks')),
        { message: 'EDQ-15: the re-read failed', timeout: 60_000 }).toBe(true);
      await expect(page.getByTestId('edq-streak-error'), 'EDQ-15: a failed re-read keeps the list (no error)').toHaveCount(0);
      await expect(page.getByTestId('edq-streak-loading')).toHaveCount(0);
      await expect(people).toHaveText(String(N - 1));
      await expect(range).toHaveText('26 – 49 of 49');
      await expect(rows).toHaveCount(24);
    } finally {
      await page.context().setOffline(false);
      await hold.dispose();
    }
    expect(await dqStreakUpdateTimes(), 'EDQ-15: the Streaks tab never writes a streak record').toEqual(writesBefore);
  });

  test('EDQ-16 Responses: back on the tab the picked question\'s answers are read again — its page, search and sort kept (clamped)', async ({ page }) => {
    await seedWorld(true);
    await seedDailyQuestionInsights(TODAY);
    const Q = wsDqIn.q, X = wsDqIn.text, A = wsDqIn.ans;
    const textDay = addDays(TODAY, Q.TEXT.day);
    const TA = X.bulk(0).slice(0, -2);         // every answer id of the text question carries it (52), no other id does
    await openDq(page);
    await page.getByTestId('edq-tab-responses').click();
    await (await respRow(page, textDay, Q.TEXT.text)).click();
    await expect(page.getByTestId('edq-resp-question')).toHaveText(Q.TEXT.text);
    const total = page.getByTestId('edq-resp-total');
    await expect(total).toHaveText('52', { timeout: 30_000 });
    const rows = page.getByTestId('edq-resp-row');
    const range = page.getByTestId('edq-resp-range');
    const search = page.getByTestId('edq-resp-search');
    const nameHead = page.locator('th', { has: page.getByTestId('edq-resp-sort-name') });
    await page.getByTestId('edq-resp-sort-name').click();
    await expect(nameHead).toHaveAttribute('aria-sort', 'ascending');
    await search.fill(TA);
    await page.getByTestId('edq-resp-page-size').selectOption({ label: '25' });
    await expect(range).toHaveText('1 – 25 of 52');
    await page.getByTestId('edq-resp-page-next').click();
    await expect(range).toHaveText('26 – 50 of 52');

    // 1) Another answer since (R0's — outside the search): back on the tab it is read, the page and the search stay.
    await dqBehindPutTextAnswer(Q.TEXT.id, A.R0.id, textDay);
    await page.getByTestId('edq-tab-questions').click();
    await page.getByTestId('edq-tab-responses').click();
    await expect(total, 'EDQ-16: back on the tab, the answers are read again').toHaveText('53', { timeout: 30_000 });
    await expect(page.getByTestId('edq-resp-question'), 'EDQ-16: the same question').toHaveText(Q.TEXT.text);
    await expect(search, 'EDQ-16: the search is kept').toHaveValue(TA);
    await expect(range, 'EDQ-16: … and the page (the new answer is outside the search)').toHaveText('26 – 50 of 52');
    await expect(rows).toHaveCount(25);
    await expect(nameHead, 'EDQ-16: … and the sort').toHaveAttribute('aria-sort', 'ascending');

    // 2) Three answers go while page 3 is shown: back on the tab, the last page there is (page 2).
    await page.getByTestId('edq-resp-page-last').click();
    await expect(range).toHaveText('51 – 52 of 52');
    await dqBehindDropAnswers(Q.TEXT.id, [X.bulk(47), X.bulk(48), X.bulk(49)]);
    await page.getByTestId('edq-tab-questions').click();
    await page.getByTestId('edq-tab-responses').click();
    await expect(total, 'EDQ-16: the re-read landed').toHaveText('50', { timeout: 30_000 });
    await expect(range, 'EDQ-16: the page is clamped to the last one there is').toHaveText('26 – 49 of 49');
    await expect(rows).toHaveCount(24);
    await expect(page.getByTestId('edq-resp-page-next')).toBeDisabled();
    await expect(search).toHaveValue(TA);
  });

  test('EDQ-17 Streaks: the email under the name; statuses use the SAVED settings — an unsaved switch changes nothing, the header Save re-works the list in place', async ({ page }) => {
    await seedWorld(true);
    await seedDailyQuestionInsights(TODAY);
    const foreign = await dqForeignStreakCount();
    if (foreign) test.info().annotations.push({ type: 'note', description: `${foreign} streak record(s) not from this run: the card counts skipped` });
    const N = 59 + foreign;
    const S = wsDqIn.streak;
    await openDq(page);
    await page.getByTestId('edq-tab-streaks').click();
    const rows = page.getByTestId('edq-streak-row');
    await expect(rows.first(), 'EDQ-17: the list').toBeVisible({ timeout: 60_000 });
    const people = page.getByTestId('edq-streak-card-all').locator('b');
    await expect(people).toHaveText(String(N));
    const search = page.getByTestId('edq-streak-search');

    // The email under the name (profile_data / new_user_data / participant metadata); none for a name-only person or an
    // id. A search by email finds the person.
    const who: Array<{ find: string; main: string; email: string }> = [
      { find: S.DONE.email, main: S.DONE.name, email: S.DONE.email },
      { find: S.TODO.name, main: S.TODO.name, email: S.TODO.email },
      { find: S.ANYDAY.name, main: S.ANYDAY.name, email: wsDq.person.A.email },
      { find: S.RESTORE.name, main: S.RESTORE.name, email: '' },
      { find: S.NOBODY.id, main: S.NOBODY.id, email: '' },
    ];
    for (const w of who) {
      await search.fill(w.find);
      await expect(rows, `EDQ-17: ${w.find} — one row`).toHaveCount(1);
      await expect(rows.first().getByTestId('edq-streak-name')).toHaveText(w.main);
      const sub = rows.first().locator('td').first().locator('small');
      if (w.email) await expect(sub, `EDQ-17: ${w.main} — the email under the name`).toHaveText(w.email);
      else await expect(sub, `EDQ-17: ${w.main} — no email line`).toHaveCount(0);
    }

    // Restore switched off in Settings but NOT saved: the statuses stay the saved rule's (restore on, 3 days, 4 a month).
    const canRestore = [
      { p: S.RESTORE, missed: 'Missed 1 day', streak: '4' },
      { p: S.LASTDAY, missed: 'Missed 3 days · last day', streak: '2' },
      { p: S.OFFSLOT, missed: 'Missed 3 days · last day', streak: '7' },
      { p: S.ANYDAY, missed: 'Missed 4 days', streak: '6' },
    ];
    await openSettings(page);
    await page.getByTestId('edq-restore-switch').click();
    await expect(page.getByTestId('edq-restore-switch')).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByTestId('edq-save-state')).toHaveText('Unsaved changes');
    // A record written meanwhile (Answered today: no Can restore / Streak lost count moves) tells when the re-read landed.
    await dqBehindPutStreak(TODAY, S.bulk(S.BULK), { first: 0, cur: 1, best: 1, last: 0, total: 1 });
    const writesBefore = await dqStreakUpdateTimes();
    await page.getByTestId('edq-tab-streaks').click();
    await expect(people, 'EDQ-17: the re-read on open landed').toHaveText(String(N + 1), { timeout: 60_000 });
    for (const c of canRestore) {
      await search.fill(c.p.name);
      await expect(rows).toHaveCount(1);
      await expect(rows.first().getByTestId('edq-streak-status'), `EDQ-17: ${c.p.name} — an unsaved switch changes nothing`).toHaveText('Can restore');
      await expect(rows.first().getByTestId('edq-streak-missed')).toHaveText(c.missed);
      await expect(rows.first().getByTestId('edq-streak-current')).toHaveText(c.streak);
    }
    if (!foreign) {
      await expect(page.getByTestId('edq-streak-card-restore').locator('b')).toHaveText('4');
      await expect(page.getByTestId('edq-streak-card-lost').locator('b')).toHaveText('2');
    }

    // The header Save, on the Streaks tab: the list is worked out again in place. The Save's re-read is held — meanwhile
    // the old rows stay (no Loading, no error) — then goes through and the row turns. The tab and the search are kept.
    await search.fill(S.RESTORE.name);
    await expect(rows).toHaveCount(1);
    await expect(rows.first().getByTestId('edq-streak-status')).toHaveText('Can restore');
    const slow = await pauseListen(page, '_streaks');
    try {
      await saveSettings(page);
      await pollUntil(() => dqSettingsDoc(), d => d?.restore?.enabled === false, { label: 'EDQ-17 restore off saved' });
      await expect.poll(() => slow.seen(), { message: 'EDQ-17: the Save reads the streaks again', timeout: 60_000 }).toBeGreaterThan(0);
      await expect(page.getByTestId('edq-streak-loading'), 'EDQ-17: no Loading over the list while the Save\'s re-read runs').toHaveCount(0);
      await expect(page.getByTestId('edq-streak-error'), 'EDQ-17: … and no error').toHaveCount(0);
      await expect(rows, 'EDQ-17: the old list stays until the new one').toHaveCount(1);
      await expect(rows.first().getByTestId('edq-streak-status'), 'EDQ-17: … with its old status').toHaveText('Can restore');
      await expect(page.getByTestId('edq-tab-streaks'), 'EDQ-17: the Save keeps the Streaks tab').toHaveAttribute('aria-selected', 'true');
    } finally {
      await slow.dispose();
    }
    await expect(rows.first().getByTestId('edq-streak-status'), 'EDQ-17: the Save re-works the row on screen').toHaveText('Streak lost', { timeout: 60_000 });
    await expect(search, 'EDQ-17: the search is kept').toHaveValue(S.RESTORE.name);
    for (const c of canRestore) {
      await search.fill(c.p.name);
      await expect(rows).toHaveCount(1);
      const r = rows.first();
      await expect(r.getByTestId('edq-streak-status'), `EDQ-17: ${c.p.name} — restore off → Streak lost`).toHaveText('Streak lost');
      await expect(r.getByTestId('edq-streak-current'), `EDQ-17: ${c.p.name} — shown 0`).toHaveText('0');
      await expect(r.getByTestId('edq-streak-missed')).toHaveCount(0);
      await expect(r).toHaveClass(/is-lost/);
    }
    if (!foreign) {
      await expect(page.getByTestId('edq-streak-card-restore').locator('b'), 'EDQ-17: nobody can restore').toHaveText('0');
      await expect(page.getByTestId('edq-streak-card-lost').locator('b'), 'EDQ-17: the 2 lost + the 4').toHaveText('6');
    }
    // Not touched by the switch.
    await search.fill(S.DONE.name);
    await expect(rows.first().getByTestId('edq-streak-status')).toHaveText('Answered today');
    await search.fill(S.TODO.name);
    await expect(rows.first().getByTestId('edq-streak-status')).toHaveText('Not answered yet');
    expect(await dqStreakUpdateTimes(), 'EDQ-17: the Streaks tab never writes a streak record').toEqual(writesBefore);
  });

  test.describe('the browser on another calendar day than the saved zone', () => {
    // The zone is picked when the case starts (a fixture), so the browser's date is never India's during it.
    test.use({ timezoneId: async ({}, use, info) => { await use(await otherDayZone(info)); } });

    test('EDQ-18 Streaks: "today" for the statuses is the saved zone\'s day (India), not the browser\'s', async ({ page }) => {
      await seedWorld(true);
      await seedDailyQuestionInsights(TODAY);
      const foreign = await dqForeignStreakCount();
      if (foreign) test.info().annotations.push({ type: 'note', description: `${foreign} streak record(s) not from this run: the card counts skipped` });
      const S = wsDqIn.streak;
      await openDq(page);
      const browserDay = await page.evaluate(() => {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      });
      expect(browserDay, 'EDQ-18: precondition — the browser is on another calendar day than India').not.toBe(TODAY);
      await page.getByTestId('edq-tab-streaks').click();
      const rows = page.getByTestId('edq-streak-row');
      await expect(rows.first(), 'EDQ-18: the list').toBeVisible({ timeout: 60_000 });
      const search = page.getByTestId('edq-streak-search');
      // India's day: with the browser's day before, Done would be "Not answered yet" and Last Day lose its "last day"; with
      // its day after, Done and Todo would each miss a day.
      const want = [
        { p: S.DONE, status: 'Answered today', missed: '' },
        { p: S.TODO, status: 'Not answered yet', missed: '' },
        { p: S.LASTDAY, status: 'Can restore', missed: 'Missed 3 days · last day' },
        { p: S.RESTORE, status: 'Can restore', missed: 'Missed 1 day' },
      ];
      for (const w of want) {
        await search.fill(w.p.name);
        await expect(rows).toHaveCount(1);
        await expect(rows.first().getByTestId('edq-streak-status'), `EDQ-18: ${w.p.name} — by India's today`).toHaveText(w.status);
        if (w.missed) await expect(rows.first().getByTestId('edq-streak-missed')).toHaveText(w.missed);
        else await expect(rows.first().getByTestId('edq-streak-missed')).toHaveCount(0);
      }
      await search.fill('');
      if (!foreign) {
        await expect(page.getByTestId('edq-streak-card-done').locator('b'), 'EDQ-18: answered today (India)').toHaveText('51');
        await expect(page.getByTestId('edq-streak-card-todo').locator('b')).toHaveText('2');
        await expect(page.getByTestId('edq-streak-card-restore').locator('b')).toHaveText('4');
        await expect(page.getByTestId('edq-streak-card-lost').locator('b')).toHaveText('2');
      }
    });
  });

  // ─────────── 2026-12-10, the coverage gaps of the Responses tab ───────────

  test('EDQ-19 A failed answer count shows — (never 0, no aria-label) in the calendar and the Responses list; the picked question\'s answers read puts the real number back', async ({ page }) => {
    expected = [/Daily question: could not count the answers/];
    await seedWorld(true);
    await seedDailyQuestionInsights(TODAY);
    const Q = wsDqIn.q;
    const textDay = addDays(TODAY, Q.TEXT.day);
    // Every answer count of the past text question (52 answers) fails; every other count goes through.
    let failed = 0;
    const failTextCount = async (route: Route) => {
      const req = route.request();
      if (!`${safeDecode(req.url())} ${safeDecode(req.postData() || '')}`.includes(Q.TEXT.id)) return route.fallback();
      failed++;
      return route.abort('failed');
    };
    await page.route(COUNT_URL, failTextCount);
    // Counts not back yet (a list's counts land all together, after the slowest one).
    let countsOut = 0;
    page.on('request', r => { if (COUNT_URL.test(r.url())) countsOut++; });
    const countBack = (r: { url(): string }) => { if (COUNT_URL.test(r.url())) countsOut--; };
    page.on('requestfinished', countBack);
    page.on('requestfailed', countBack);
    try {
      await openDq(page);
      const chip = async (key: string, text: string) =>
        (await dayCell(page, key)).getByTestId('edq-day-question').filter({ hasText: text }).getByTestId('edq-day-count');
      // The calendar (today's month first, then the text question's): a count that works, and the failed one.
      await expect(await chip(TODAY, wsDq.text.ANS), 'EDQ-19: a count that works — 4').toHaveText('4', { timeout: 30_000 });
      await expect(await chip(TODAY, wsDq.text.ANS)).toHaveAttribute('aria-label', '4 answers');
      const textChip = await chip(textDay, Q.TEXT.text);
      await expect(textChip, 'EDQ-19: a failed count shows — in the calendar (not nothing as at 0, not 52)').toHaveText('—', { timeout: 30_000 });
      await expect(textChip, 'EDQ-19: … with no "N answers" label').not.toHaveAttribute('aria-label');
      await expect.poll(() => failed, { message: 'EDQ-19: the text question\'s count was failed' }).toBeGreaterThan(0);

      // The Responses list. The text question's answers read is held, so its "—" is seen even where it is picked at once
      // (the newest of the month before, when today is the 1st or the 2nd).
      const listed = page.getByTestId('edq-resp-list').getByTestId('edq-resp-q');
      const ansRow = listed.filter({ hasText: wsDq.text.ANS });
      const textRow = listed.filter({ hasText: Q.TEXT.text });
      const slow = await pauseListen(page, Q.TEXT.id);
      try {
        await page.getByTestId('edq-tab-responses').click();
        await expect(respMonth(page)).toHaveText(monthTitleOf(TODAY), { timeout: 30_000 });
        await expect(ansRow, 'EDQ-19: today\'s question is picked').toHaveAttribute('aria-current', 'true', { timeout: 30_000 });
        await expect(ansRow.getByTestId('edq-resp-q-count'), 'EDQ-19: a count that works — 4').toHaveText('4', { timeout: 30_000 });
        await expect(ansRow.getByTestId('edq-resp-q-count')).toHaveAttribute('aria-label', '4 answers');
        await respRow(page, textDay, Q.TEXT.text);
        await expect(textRow.getByTestId('edq-resp-q-count'), 'EDQ-19: a failed count shows — in the list (never 0)').toHaveText('—', { timeout: 30_000 });
        await expect(textRow.getByTestId('edq-resp-q-count'), 'EDQ-19: … with no "N answers" label').not.toHaveAttribute('aria-label');
        // The list counted it again (the calendar's failed count was the first) and every count is back, so none of the
        // list's counts lands after the answers read below.
        await expect.poll(() => failed >= 2 && countsOut === 0, { message: 'EDQ-19: the list\'s counts have all come back', timeout: 30_000 }).toBe(true);
        await expect(textRow.getByTestId('edq-resp-q-count'), 'EDQ-19: the list\'s own count failed too').toHaveText('—');
        await textRow.click();
        await expect(textRow, 'EDQ-19: the text question is picked').toHaveAttribute('aria-current', 'true');
        await expect(page.getByTestId('edq-resp-question')).toHaveText(Q.TEXT.text);
        await expect.poll(() => slow.seen(), { message: 'EDQ-19: its answers read is held', timeout: 60_000 }).toBeGreaterThan(0);
        await expect(page.getByTestId('edq-resp-loading'), 'EDQ-19: its answers are being read').toBeVisible();
        await expect(textRow.getByTestId('edq-resp-q-count'), 'EDQ-19: — until they arrive').toHaveText('—');
      } finally {
        await slow.dispose();
      }
      // Every count of it still fails: the 52 can only come from reading the picked question's answers.
      await expect(page.getByTestId('edq-resp-total'), 'EDQ-19: the answers read').toHaveText('52', { timeout: 30_000 });
      await expect(textRow.getByTestId('edq-resp-q-count'), 'EDQ-19: the answers read puts the real number in the list').toHaveText('52');
      await expect(textRow.getByTestId('edq-resp-q-count')).toHaveAttribute('aria-label', '52 answers');
      // … and in the calendar (the same counts; it still shows the text question's month, so nothing is counted again).
      await page.getByTestId('edq-tab-questions').click();
      await expect(await chip(textDay, Q.TEXT.text), 'EDQ-19: … and in the calendar').toHaveText('52');
      await expect(await chip(textDay, Q.TEXT.text)).toHaveAttribute('aria-label', '52 answers');
    } finally {
      await page.unroute(COUNT_URL, failTextCount);
    }
  });

  test('EDQ-20 Responses: an unsaved time zone changes no answer time; the header Save on the tab reads it again and the times follow the saved zone', async ({ page }) => {
    await seedWorld(true);
    await seedDailyQuestionInsights(TODAY);
    const A = wsDqIn.ans;
    const EXTRA = `${RUN}_edq_tz_extra`;   // one more answer, written meanwhile (in no directory: its id; never a roster id)
    // A zone on India's calendar day for the whole case: UTC+05:45 before India's noon (another day only from 23:45),
    // UTC+05:00 from then on (another day only until 00:30).
    const zone = (Date.now() + IST_MS) % DAY_MS < DAY_MS / 2 ? { label: 'UTC+05:45', offset: 345 } : { label: 'UTC+05:00', offset: 300 };
    /** Today's answers in answer-time order (no time last), each time in the zone given. */
    const at = (offset: number, extra: boolean) => [
      answerTimeIn(dqIstAt(TODAY, 0, 40), TODAY, offset), answerTimeIn(dqIstAt(TODAY, 6, 12), TODAY, offset),
      answerTimeIn(dqIstAt(TODAY, 8, 10), TODAY, offset), ...(extra ? [answerTimeIn(dqIstAt(TODAY, 11, 0), TODAY, offset)] : []), '—',
    ];
    const rows = page.getByTestId('edq-resp-row');
    const names = rows.getByTestId('edq-resp-name');
    const times = rows.getByTestId('edq-resp-time');
    await openDq(page);
    await page.getByTestId('edq-tab-responses').click();
    const ansRow = page.getByTestId('edq-resp-list').getByTestId('edq-resp-q').filter({ hasText: wsDq.text.ANS });
    await expect(ansRow, 'EDQ-20: today\'s question is picked').toHaveAttribute('aria-current', 'true', { timeout: 30_000 });
    await expect(page.getByTestId('edq-resp-total')).toHaveText('4', { timeout: 30_000 });
    await expect(names).toHaveText([A.R2.name, A.R0.name, A.R1.name, A.R3.id]);
    await expect(times, 'EDQ-20: the saved zone (India)').toHaveText(at(330, false));

    // 1) The zone changed in Settings but NOT saved. An answer written meanwhile tells when the re-read on open landed.
    await openSettings(page);
    await page.getByTestId('edq-timezone').selectOption({ label: zone.label });
    await expect(page.getByTestId('edq-save-state')).toHaveText('Unsaved changes');
    await dqBehindPutTextAnswer(wsDq.ids.ANS, EXTRA, TODAY);
    await page.getByTestId('edq-tab-responses').click();
    await expect(page.getByTestId('edq-resp-total'), 'EDQ-20: the re-read on open landed').toHaveText('5', { timeout: 30_000 });
    await expect(names).toHaveText([A.R2.name, A.R0.name, A.R1.name, EXTRA, A.R3.id]);
    await expect(times, 'EDQ-20: an unsaved zone changes no time (still India)').toHaveText(at(330, true));

    // 2) The header Save, on the Responses tab: the tab is read again, in the saved zone.
    await saveSettings(page);
    await pollUntil(() => dqSettingsDoc(), d => d?.utcoffsetminutes === zone.offset, { label: 'EDQ-20 zone saved' });
    await expect(page.getByTestId('edq-tab-responses'), 'EDQ-20: the Save keeps the Responses tab').toHaveAttribute('aria-selected', 'true');
    await expect(times, `EDQ-20: the times follow the saved zone (${zone.label}); — stays`).toHaveText(at(zone.offset, true), { timeout: 30_000 });
    await expect(names, 'EDQ-20: the same rows').toHaveText([A.R2.name, A.R0.name, A.R1.name, EXTRA, A.R3.id]);
    await expect(ansRow, 'EDQ-20: still picked').toHaveAttribute('aria-current', 'true');
    // (the Today pill itself: the question's wording carries "Today" too)
    await expect(ansRow.locator('.edq-today'), 'EDQ-20: still Today (the same day in the saved zone)').toHaveText('Today');
    await expect(page.getByTestId('edq-resp-question')).toHaveText(wsDq.text.ANS);
  });

  test('EDQ-21 Responses: back on the tab the list is read again — the old list stays meanwhile; a question written since is listed with its count, an unpicked question\'s count is fresh, the pick kept', async ({ page }) => {
    await seedWorld(true);
    await seedDailyQuestionInsights(TODAY);
    const EXTRA = `${RUN}_edq_relist`;   // the answers written since (in no directory; never a roster id)
    await openDq(page);
    await page.getByTestId('edq-tab-responses').click();
    await expect(respMonth(page)).toHaveText(monthTitleOf(TODAY), { timeout: 30_000 });
    const listed = page.getByTestId('edq-resp-list').getByTestId('edq-resp-q');
    const ansRow = listed.filter({ hasText: wsDq.text.ANS });
    const raceRow = listed.filter({ hasText: wsDq.text.RACE });
    const total = page.getByTestId('edq-resp-total');
    await expect(ansRow, 'EDQ-21: today\'s question is picked').toHaveAttribute('aria-current', 'true', { timeout: 30_000 });
    await expect(ansRow.getByTestId('edq-resp-q-count')).toHaveText('4', { timeout: 30_000 });
    await expect(total).toHaveText('4', { timeout: 30_000 });
    await expect(raceRow, 'EDQ-21: not written yet').toHaveCount(0);

    // 1) Another question dated today, with one answer, written while the Questions tab is shown. Back on the tab the
    //    list read is held first: the old list stays (no Loading); then the new one lands.
    await page.getByTestId('edq-tab-questions').click();
    await dqWriteRaceQuestion(TODAY);
    await dqBehindPutTextAnswer(wsDq.ids.RACE, EXTRA, TODAY);
    const slow = await pauseListen(page, `${TODAY.slice(0, 8)}01`);
    try {
      await page.getByTestId('edq-tab-responses').click();
      await expect.poll(() => slow.seen(), { message: 'EDQ-21: opening the tab reads the list again', timeout: 60_000 }).toBeGreaterThan(0);
      await expect(page.getByTestId('edq-resp-list-loading'), 'EDQ-21: no Loading over a list already shown').toHaveCount(0);
      await expect(ansRow, 'EDQ-21: the old list stays until the new one').toHaveAttribute('aria-current', 'true');
      await expect(raceRow).toHaveCount(0);
    } finally {
      await slow.dispose();
    }
    await expect(raceRow, 'EDQ-21: the question written since is listed').toHaveCount(1, { timeout: 30_000 });
    await expect(raceRow.locator('.edq-today'), 'EDQ-21: … dated today (the Today pill)').toHaveText('Today');
    await expect(raceRow.getByTestId('edq-resp-q-count'), 'EDQ-21: … with its count (unpicked: the list counts it)').toHaveText('1', { timeout: 30_000 });
    await expect(ansRow, 'EDQ-21: the pick is kept').toHaveAttribute('aria-current', 'true');
    await expect(raceRow).not.toHaveAttribute('aria-current');
    await expect(page.getByTestId('edq-resp-question')).toHaveText(wsDq.text.ANS);

    // 2) Pick the new one; then a fifth answer on today's (now unpicked) question: back on the tab its count is read again.
    await raceRow.click();
    await expect(raceRow).toHaveAttribute('aria-current', 'true');
    await expect(page.getByTestId('edq-resp-question')).toHaveText(wsDq.text.RACE);
    await expect(total).toHaveText('1', { timeout: 30_000 });
    await page.getByTestId('edq-tab-questions').click();
    await dqBehindPutTextAnswer(wsDq.ids.ANS, EXTRA, TODAY);
    await page.getByTestId('edq-tab-responses').click();
    await expect(ansRow.getByTestId('edq-resp-q-count'), 'EDQ-21: the unpicked question\'s count is read again').toHaveText('5', { timeout: 30_000 });
    await expect(ansRow.getByTestId('edq-resp-q-count')).toHaveAttribute('aria-label', '5 answers');
    await expect(raceRow, 'EDQ-21: the pick is kept').toHaveAttribute('aria-current', 'true');
    await expect(page.getByTestId('edq-resp-question')).toHaveText(wsDq.text.RACE);
    await expect(total).toHaveText('1');
  });

  test('EDQ-22 Responses: answers are read only for the picked question — the calendar and the list only count them; of 52 text answers only the long one folds', async ({ page }) => {
    await seedWorld(true);
    await seedDailyQuestionInsights(TODAY);
    const Q = wsDqIn.q, X = wsDqIn.text;
    const textDay = addDays(TODAY, Q.TEXT.day);
    // From the first load on: every server read (a Listen-channel POST; an answers read names ciquestions/<id> in its
    // body) and every count (a :runAggregationQuery POST naming ciquestions/<id> in its URL).
    const reads: string[] = [];
    const counts: string[] = [];
    page.on('request', req => {
      if (req.method() !== 'POST') return;
      const url = req.url();
      if (url.includes('/google.firestore.v1.Firestore/Listen/channel')) reads.push(safeDecode(req.postData() || ''));
      else if (COUNT_URL.test(url)) counts.push(`${safeDecode(url)} ${safeDecode(req.postData() || '')}`);
    });
    const answersRead = (id: string) => reads.some(b => b.includes(id));
    const counted = (id: string) => counts.some(u => u.includes(id));
    await openDq(page);

    // The calendar counts the text question (52) and M5 (0, no chip) — counted, not read.
    const textChip = (await dayCell(page, textDay)).getByTestId('edq-day-question').filter({ hasText: Q.TEXT.text }).getByTestId('edq-day-count');
    await expect(textChip, 'EDQ-22: the calendar counts the text question').toHaveText('52', { timeout: 30_000 });
    await dayCell(page, addDays(TODAY, Q.M5.day));
    await expect.poll(() => counted(Q.TEXT.id) && counted(Q.M5.id), { message: 'EDQ-22: both counted (one aggregation call each)', timeout: 30_000 }).toBe(true);

    // The Responses tab: today's question picked, its answers read; the others only counted.
    await page.getByTestId('edq-tab-responses').click();
    const ansRow = page.getByTestId('edq-resp-list').getByTestId('edq-resp-q').filter({ hasText: wsDq.text.ANS });
    await expect(ansRow, 'EDQ-22: today\'s question is picked').toHaveAttribute('aria-current', 'true', { timeout: 30_000 });
    await expect(page.getByTestId('edq-resp-total')).toHaveText('4', { timeout: 30_000 });
    await expect(ansRow.getByTestId('edq-resp-q-count')).toHaveText('4');
    await expect.poll(() => answersRead(wsDq.ids.ANS), { message: 'EDQ-22: the picked question\'s answers are read (Listen)' }).toBe(true);
    expect(answersRead(Q.TEXT.id), 'EDQ-22: the text question\'s 52 answers were counted, never read').toBe(false);
    expect(answersRead(Q.M5.id), 'EDQ-22: … nor M5\'s').toBe(false);

    // Picking the text question reads its answers — only then.
    const textRow = await respRow(page, textDay, Q.TEXT.text);
    await textRow.click();
    await expect(textRow).toHaveAttribute('aria-current', 'true');
    await expect(page.getByTestId('edq-resp-total')).toHaveText('52', { timeout: 30_000 });
    await expect.poll(() => answersRead(Q.TEXT.id), { message: 'EDQ-22: picked → its answers are read' }).toBe(true);
    expect(answersRead(Q.M5.id), 'EDQ-22: M5, never picked, never read').toBe(false);

    // Only a long text answer folds: every row on one page, one Show more and one folded answer among the 52.
    const rows = page.getByTestId('edq-resp-row');
    await page.getByTestId('edq-resp-page-size').selectOption({ label: '100' });
    await expect(rows).toHaveCount(52);
    await expect(page.getByTestId('edq-resp-text-more'), 'EDQ-22: one Show more among 52 text answers').toHaveCount(1);
    await expect(page.getByTestId('edq-resp').locator('.edq-atext.is-clamped'), 'EDQ-22: … and one folded answer').toHaveCount(1);
    const long = rows.filter({ has: page.getByTestId('edq-resp-text-more') });
    await expect(long.getByTestId('edq-resp-name'), 'EDQ-22: it is the long one').toHaveText(X.LONG);
    for (const id of [X.bulk(0), X.bulk(X.BULK - 1), X.LATE]) {
      const short = rows.filter({ hasText: id });
      await expect(short, `EDQ-22: ${id} — one row`).toHaveCount(1);
      await expect(short.getByTestId('edq-resp-text-more'), `EDQ-22: ${id} — a short answer has no Show more`).toHaveCount(0);
      await expect(short.locator('.edq-atext'), `EDQ-22: ${id} — shown in full`).not.toHaveClass(/is-clamped/);
    }
    await long.getByTestId('edq-resp-text-more').click();
    await expect(page.getByTestId('edq-resp-text-more'), 'EDQ-22: unfolded → no Show more left').toHaveCount(0);
    await expect(page.getByTestId('edq-resp').locator('.edq-atext.is-clamped')).toHaveCount(0);
  });

  test('EDQ-23 Responses: a multiple-choice answer shows every picked wording in one row; each bar\'s % is of all answers; the Answer sort uses every wording', async ({ page }) => {
    await seedWorld(true);
    await seedDailyQuestionInsights(TODAY);
    const Q = wsDqIn.q;
    const m5Day = addDays(TODAY, Q.M5.day);
    // Two answers on M5 (checkbox: A, B; nobody else answered it), stored as the apps store a multiple choice: `answers`.
    // Own ids (never a roster id), run-tagged; removed here (and with M5 by the world's teardown).
    const MC = { AB: `${RUN}_edq_mc_ab`, A: `${RUN}_edq_mc_a` };
    const answersOf = (db() as any).collection('ciquestions').doc(Q.M5.id).collection('responses');
    const tag = { testrunid: RUN, _testdata: true };
    await answersOf.doc(MC.AB).set({ answers: ['A', 'B'], type: 'checkbox', answeredon: m5Day, platform_name: 'eiflixapp', createdat: new Date(dqIstAt(m5Day, 9, 0)), ...tag });
    await answersOf.doc(MC.A).set({ answers: ['A'], type: 'checkbox', answeredon: m5Day, platform_name: 'eiflixweb', createdat: new Date(dqIstAt(m5Day, 9, 30)), ...tag });
    try {
      await openDq(page);
      await page.getByTestId('edq-tab-responses').click();
      const m5Row = await respRow(page, m5Day, Q.M5.text);
      await expect(m5Row.getByTestId('edq-resp-q-count'), 'EDQ-23: the list counts 2').toHaveText('2', { timeout: 30_000 });
      await m5Row.click();
      await expect(m5Row).toHaveAttribute('aria-current', 'true');
      await expect(page.getByTestId('edq-resp-question')).toHaveText(Q.M5.text);
      await expect(page.getByTestId('edq-resp-total'), 'EDQ-23: Answers').toHaveText('2', { timeout: 30_000 });
      await expect(page.getByTestId('edq-resp-ontime')).toHaveText('2');
      await expect(page.getByTestId('edq-resp-restored')).toHaveText('0');
      // A is in both answers, B in one: 2 of 2 = 100 %, 1 of 2 = 50 % (of the 3 picks it would be 67 % / 33 %).
      await expect(page.getByTestId('edq-resp-bar'), 'EDQ-23: each bar is of all answers').toHaveText([bar('A', 2, 100), bar('B', 1, 50)]);
      const rows = page.getByTestId('edq-resp-row');
      await expect(rows.getByTestId('edq-resp-name'), 'EDQ-23: answer-time order (in no directory: the ids)').toHaveText([MC.AB, MC.A]);
      await expect(rows.nth(0).getByTestId('edq-resp-answer').locator('.edq-achip'), 'EDQ-23: both picked wordings in one row').toHaveText(['A', 'B']);
      await expect(rows.nth(1).getByTestId('edq-resp-answer').locator('.edq-achip'), 'EDQ-23: one picked wording').toHaveText(['A']);
      await expect(rows.getByTestId('edq-resp-time')).toHaveText([answerTime(dqIstAt(m5Day, 9, 0), m5Day), answerTime(dqIstAt(m5Day, 9, 30), m5Day)]);
      await expect(rows.getByTestId('edq-resp-from')).toHaveText(['App', 'Web']);
      // Answer A→Z sorts on every wording: "A" before "A, B".
      await page.getByTestId('edq-resp-sort-answer').click();
      await expect(rows.getByTestId('edq-resp-name'), 'EDQ-23: Answer A→Z').toHaveText([MC.A, MC.AB]);
    } finally {
      await Promise.all([MC.AB, MC.A].map(id => answersOf.doc(id).delete().catch(() => undefined)));
    }
  });

  test('EDQ-24 Midnight while the answered question\'s dialog is open: Save and "Switch off instead" are refused — "Could not save the question.", back to the saved question, view only, nothing written', async ({ page }) => {
    await seedWorld(true);
    const ansBefore = await dqQuestion(wsDq.ids.ANS);
    const wrote = watchWrites(page);
    const snack = page.locator('mat-snack-bar-container').filter({ hasText: DAY_OVER });
    await page.clock.install();   // the real time, flowing (as WDG-09); the case moves the page a day ahead below
    await openDq(page);

    // 1) Save: an edit made on the question's day, saved after midnight.
    await openListed(page, TODAY, wsDq.text.ANS, { answered: true });
    await expect(page.getByTestId('edq-q-delete'), 'EDQ-24: today\'s question is open for edits').toBeVisible();
    const edited = `EDQ Midnight Edit ${RUN}`;
    await page.getByTestId('edq-q-question').fill(edited);
    await page.getByTestId('edq-q-required').click();
    await expect(page.getByTestId('edq-q-required')).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByTestId('edq-q-save')).toBeEnabled();
    await shiftPageClock(page, DAY_MS);
    // "today" is read again only on an action: until the click the dialog still looks editable.
    await expect(page.getByTestId('edq-q-save'), 'EDQ-24: after midnight Save still looks on until it is clicked').toBeEnabled();
    await expect(page.getByTestId('edq-q-question'), 'EDQ-24: … the wording still editable').toBeEnabled();
    await page.getByTestId('edq-q-save').click();
    await expect(snack, 'EDQ-24: the save is refused with "Could not save the question."').toBeVisible();
    await expect(editor(page), 'EDQ-24: the dialog stays open').toBeVisible();
    await expect(page.getByTestId('edq-q-question'), 'EDQ-24: back to the saved wording').toHaveValue(wsDq.text.ANS);
    await expect(page.getByTestId('edq-q-required'), 'EDQ-24: … and the saved Required').toHaveAttribute('aria-checked', 'true');
    await expectViewOnly(page, 'EDQ-24 after midnight (Save)');
    expect(await dqQuestion(wsDq.ids.ANS), 'EDQ-24: nothing written').toEqual(ansBefore);
    expect(await dqQuestionsByText(edited), 'EDQ-24: the edited wording is nowhere').toHaveLength(0);

    // 2) "Switch off instead": the Delete banner shown on the question's day, used after midnight.
    await shiftPageClock(page, -DAY_MS);
    await page.getByTestId('edq-q-cancel').click();
    await expect(editor(page)).toHaveCount(0);
    await expect(snack, 'EDQ-24: the first message has gone').toHaveCount(0, { timeout: 15_000 });
    await openListed(page, TODAY, wsDq.text.ANS, { answered: true });
    await page.getByTestId('edq-q-delete').click();
    await expect(page.getByTestId('edq-q-delete-blocked'), 'EDQ-24: answered → the banner').toContainText("Answered questions can't be deleted.", { timeout: 30_000 });
    await expect(page.getByTestId('edq-q-switch-off')).toBeEnabled();
    await shiftPageClock(page, DAY_MS);
    await expect(page.getByTestId('edq-q-switch-off'), 'EDQ-24: after midnight Switch off instead still looks on').toBeEnabled();
    await page.getByTestId('edq-q-switch-off').click();
    await expect(snack, 'EDQ-24: Switch off instead is refused too').toBeVisible();
    await expect(page.getByTestId('edq-q-delete-blocked'), 'EDQ-24: the banner is gone').toHaveCount(0);
    await expect(page.getByTestId('edq-q-enabled'), 'EDQ-24: still switched on (the saved value)').toHaveAttribute('aria-checked', 'true');
    await expectViewOnly(page, 'EDQ-24 after midnight (Switch off instead)');
    expect(await dqQuestion(wsDq.ids.ANS), 'EDQ-24: still nothing written').toEqual(ansBefore);
    expect(await dqResponseCount(wsDq.ids.ANS), 'EDQ-24: the answers are intact').toBe(2);
    expect(wrote(wsDq.ids.ANS), 'EDQ-24: no Firestore write named the question').toBe(false);
  });

  test('EDQ-25 Midnight while an unanswered question\'s dialog is open: Delete is refused before the answer count (no confirm) and after an accepted confirm (the re-count lands after midnight) — nothing deleted', async ({ page }) => {
    await seedWorld(true);
    // An unanswered question dated today, switched off (today's enabled ANS keeps the day; no clash). Own id, run-tagged
    // and "EDQ … <run>" worded: the world's teardown removes it.
    const U = { id: `${RUN}_edq_midnight`, text: `EDQ Midnight Delete ${RUN}` };
    await (db() as any).collection('ciquestions').doc(U.id).set({
      date: TODAY, question: U.text, type: 'text', description: '', maxlength: 500, required: true, enabled: false,
      testrunid: RUN, _testdata: true,
    });
    const uBefore = await dqQuestion(U.id);
    expect(uBefore, 'EDQ-25 precondition: seeded').not.toBeNull();
    const wrote = watchWrites(page);
    const snack = page.locator('mat-snack-bar-container').filter({ hasText: DAY_OVER });
    // Every native confirm is recorded; dismissed until the case accepts one.
    const confirms: string[] = [];
    let acceptConfirm = false;
    page.on('dialog', d => { confirms.push(d.message()); void (acceptConfirm ? d.accept() : d.dismiss()); });
    await page.clock.install();   // the real time, flowing (as WDG-09)
    await openDq(page);

    // 1) Delete clicked after midnight: refused at once — before the answer count, so no confirm.
    await openListed(page, TODAY, U.text);   // unanswered: the date unlocks once its count (0) landed
    await expect(page.getByTestId('edq-q-delete')).toBeVisible();
    await shiftPageClock(page, DAY_MS);
    await expect(page.getByTestId('edq-q-delete'), 'EDQ-25: after midnight Delete is still shown until it is clicked').toBeVisible();
    await page.getByTestId('edq-q-delete').click();
    await expect(snack, 'EDQ-25: Delete after midnight is refused with "Could not save the question."').toBeVisible();
    await expect(page.getByTestId('edq-q-delete'), 'EDQ-25: … Delete is gone').toHaveCount(0);
    // (No "banner absent" check here: U has no answers, so the banner can never show in this case — EDQ-24 owns that.)
    await expectViewOnly(page, 'EDQ-25 after midnight (Delete)');
    expect(await dqQuestion(U.id), 'EDQ-25: not deleted').toEqual(uBefore);
    expect(confirms, 'EDQ-25: the day check comes first — no native confirm').toEqual([]);

    // 2) Delete confirmed on the question's day; midnight passes while the re-count after the confirm is out.
    await shiftPageClock(page, -DAY_MS);
    await page.getByTestId('edq-q-cancel').click();
    await expect(editor(page)).toHaveCount(0);
    await expect(snack, 'EDQ-25: the first message has gone').toHaveCount(0, { timeout: 15_000 });
    await openListed(page, TODAY, U.text);
    await expect(page.getByTestId('edq-q-delete')).toBeVisible();
    // From here on U's answer counts: the 1st is the one before the confirm (let through), the 2nd the re-count after
    // it (held until the page is past midnight).
    let uCounts = 0;
    let release!: () => void;
    const gate = new Promise<void>(r => { release = r; });
    const holdRecount = async (route: Route) => {
      const req = route.request();
      if (req.method() !== 'POST' || !`${safeDecode(req.url())} ${safeDecode(req.postData() || '')}`.includes(U.id)) return route.fallback();
      if (++uCounts === 2) await gate;
      return route.fallback();
    };
    await page.route(COUNT_URL, holdRecount);
    try {
      acceptConfirm = true;
      await page.getByTestId('edq-q-delete').click();
      await expect.poll(() => confirms, { message: 'EDQ-25: unanswered → the native confirm names the question (accepted)', timeout: 30_000 })
        .toEqual([`Delete "${U.text}"?`]);
      await expect.poll(() => uCounts, { message: 'EDQ-25: the re-count after the confirm is out (held)', timeout: 30_000 }).toBe(2);
      await shiftPageClock(page, DAY_MS);
      release();
      await expect(snack, 'EDQ-25: the delete is refused after the confirm too').toBeVisible({ timeout: 30_000 });
    } finally {
      release();
      await page.unroute(COUNT_URL, holdRecount);
    }
    await expect(page.getByTestId('edq-q-delete'), 'EDQ-25: … Delete is gone').toHaveCount(0);
    await expectViewOnly(page, 'EDQ-25 after midnight (after the confirm)');
    expect(await dqQuestion(U.id), 'EDQ-25: still not deleted').toEqual(uBefore);
    expect(wrote(U.id), 'EDQ-25: no Firestore write named the question').toBe(false);
  });
});
