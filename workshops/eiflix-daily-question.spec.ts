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
//   EDQ-08  The past: a new question on a past day, moving a date into the past and switching a past question ON are
//           all blocked; a wording edit on a past question saves. Text max length must be 1..5000 and is written as a
//           number with no options. The reserved _streaks doc on that date is no clash.
//   EDQ-09  Restore any day: chips show NAME · EMAIL (an id only when the person is in no directory); search offers
//           only people not already picked; add + remove + Save writes exactly the ids.
//   EDQ-10  Load errors: the settings read failing → "Could not load the daily question" + Try again, Save disabled;
//           a month read failing → its own error while Save still works; Try again recovers both.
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
import { test, expect, Page, Locator } from '@playwright/test';
import * as path from 'path';
import {
  installWshopStubs, loginAsWshopAdmin, wsDq, seedDailyQuestionWorld, clearDailyQuestionWorld, dqSeededSettings,
  dqSettingsDoc, dqSettingsSetBehindTheScreen, dqQuestion, dqQuestionsByText, dqResponseCount, dqWriteRaceQuestion,
  dqStreaksState,
} from './support/wshop';
import { attachConsoleGuard, assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';
import { pollUntil } from '../queue/support/firestore-admin';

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

/** Open a listed question from its day; for an unanswered one, wait until the answer count landed (date unlocked). */
async function openListed(page: Page, key: string, text: string, opts: { answered?: boolean } = {}): Promise<void> {
  const cell = await dayCell(page, key);
  await cell.getByTestId('edq-day-question').filter({ hasText: text }).click();
  await expect(page.getByRole('dialog', { name: 'Edit question' })).toBeVisible();
  await expect(page.getByTestId('edq-q-question')).toHaveValue(text);
  await expect(page.getByTestId('edq-q-date')).toHaveValue(key);
  if (!opts.answered) await expect(page.getByTestId('edq-q-date'), 'unanswered: the date unlocks once the count is 0').toBeEnabled({ timeout: 30_000 });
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
    await expect(today).toContainText('Today');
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
    await expect(past).toContainText('Off');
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

  test('EDQ-08 The past is blocked (new, moved, switched on); a past wording edit saves; text max length 1..5000 as a number', async ({ page }) => {
    await seedWorld(true);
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

    // A past question: switching it on is blocked; a wording edit saves.
    await openListed(page, day('PAST'), wsDq.text.PAST);
    await page.getByTestId('edq-q-enabled').click();
    await expect(page.getByTestId('edq-q-save'), 'EDQ-08: switching ON a past question').toBeDisabled();
    await expect(page.getByTestId('edq-q-date')).toHaveAttribute('aria-invalid', 'true');
    await page.getByTestId('edq-q-enabled').click();
    await page.getByTestId('edq-q-description').fill(`EDQ fixed wording ${RUN}`);
    await saveQuestion(page);
    const past = await pollUntil(() => dqQuestion(wsDq.ids.PAST), d => d?.description === `EDQ fixed wording ${RUN}`, { label: 'EDQ-08 past wording' });
    expect(past, 'EDQ-08: still off, same date').toMatchObject({ enabled: false, date: day('PAST'), question: wsDq.text.PAST });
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
});
