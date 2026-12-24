// opportunities-dashboard.spec.ts — /opportunities-dashboard (REAL UI, anti-circular).
//
// Hook prefix: opd — OpportunitiesDashboardComponent
//   (starlabs-angular src/app/Journey Onboarding/opportunities-dashboard/, journal 2026-12-19-opportunities-dashboard.md)
//
// WORLD: journey/seed-opportunities.js, seeded here and removed afterwards. Its header says who everybody is and why
// they must, or must not, be in each group. Only raw source docs are written; every group and number below is worked
// out by the app. Expected lists are typed by hand from the operator's rules, never copied from the app's code.
//
// ISOLATION: the screen reads everybody, so each case first picks the seeded coach. That leaves only this world.
//
// OPD-16 onwards use the second coach (60 people) for what needs many people or a rare record.
//
// Watson and the Sales CRM are not in the emulator build (the screen says so in its warning line, asserted in OPD-01).
// OPD-28 therefore hands the page two bulk payments the way the Watson read would, and checks everything after that.
// NOT COVERED: reading Watson itself, and Sales CRM income.
import { test, expect, Page, Locator } from '@playwright/test';
import { installJourneyStubs, attachJourneyGuard, loginAsJourneyAdmin, journeyActors, PASSWORD } from './support/journey';
import { loginAs } from '../queue/support/actors';
import { assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';
import { queryWhere, pollUntil } from '../queue/support/firestore-admin';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const W = require('./seed-opportunities');
const who = (...keys: string[]): string[] => keys.map((k) => W.nameOf(k)).sort();
const ACTIVE_CLEAR = ['UPA', 'UPB', 'UPC', 'PAT75', 'PAT50', 'ADD', 'UPR', 'BOTH', 'OWNER', 'OLDREQ', 'DWN', 'FINQ', 'TKT', 'REV',
  'QUIET', 'MISSED', 'PLAN', 'MONTH', 'DFU', 'INST'];
const DAY = 864e5;

let guard: ConsoleGuard;
/** Console errors a case causes on purpose (OPD-17, OPD-18). */
let expected: RegExp[] = [];
test.beforeAll(async () => { await W.seedOpportunities(); });
test.afterAll(async () => { await W.teardownOpportunities(); });
test.beforeEach(async ({ page }) => {
  guard = attachJourneyGuard(page);
  expected = [];
  await installJourneyStubs(page);
});
test.afterEach(() => assertNoFatal(guard, 'opportunities dashboard: no fatal console errors', expected));

/** Open the screen and wait for all of it: the participants, the activity, and the event requests that load last. */
async function open(page: Page, coach: string | null = W.COACH.id): Promise<void> {
  await loginAsJourneyAdmin(page);
  await page.goto('/opportunities-dashboard');
  await expect(page.getByTestId('opd-coach')).toBeEnabled({ timeout: 60_000 });
  await expect(page.getByTestId('opd-tile-calendar')).not.toContainText('…', { timeout: 60_000 });
  if (coach) await page.getByTestId('opd-coach').selectOption(coach);
}
/** The names in a list, sorted. */
async function names(list: Locator): Promise<string[]> {
  return (await list.locator('tbody tr td:nth-child(2) > b').allInnerTexts()).map((s) => s.trim()).sort();
}
const expectNames = (list: Locator, keys: string[]) => expect.poll(() => names(list)).toEqual(who(...keys));
/** The big number on a tile. */
const tile = (t: Locator) => t.locator('.num');
/** The button of a row of buttons whose text is exactly `label` then `count`. */
const withCount = (buttons: Locator, label: string, count: number) =>
  expect(buttons.filter({ hasText: new RegExp(`^\\s*${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*${count}\\s*$`) })).toHaveCount(1);
const day = (days: number) => { const d = new Date(Date.now() + days * DAY); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

test('OPD-01 opens on Active and Clear, with the list open and only real participants', async ({ page }) => {
  await open(page);
  await expect(page.getByTestId('opd-cust').and(page.locator('[aria-pressed=true]'))).toContainText('Active');
  await expect(page.getByTestId('opd-fin').and(page.locator('[aria-pressed=true]'))).toContainText('Clear');
  await expect(page.getByTestId('opd-shown')).toContainText(`${ACTIVE_CLEAR.length} of`);
  await expectNames(page.getByTestId('opd-all'), ACTIVE_CLEAR);         // no TESTU, LOCK, DEFA, NONACT, DISC, NOCO
  await expect(page.getByTestId('opd-row-sno').first()).toHaveText('1');
  // Watson and the Sales CRM are not in this build: the page must say so, and nothing else may have failed
  const warning = page.getByTestId('opd-warnings');
  await expect(warning).toContainText('Sales CRM income');
  await expect(warning).toContainText('Watson bulk payments');
  expect((await warning.innerText()).split(';')).toHaveLength(2);
});

test('OPD-02 status, finance and coach filters', async ({ page }) => {
  await open(page);
  const list = page.getByTestId('opd-all');
  const cust = page.getByTestId('opd-cust'), fin = page.getByTestId('opd-fin');
  await withCount(cust, 'Active', 20); await withCount(cust, 'Non-active', 1); await withCount(cust, 'Discontinued', 1); await withCount(cust, 'All', 22);
  await withCount(fin, 'All', 22); await withCount(fin, 'Clear', 20); await withCount(fin, 'Locked', 1); await withCount(fin, 'Defaulted', 1);

  await fin.filter({ hasText: 'Locked' }).click();
  await expectNames(list, ['LOCK']);
  await fin.filter({ hasText: 'Defaulted' }).click();
  await expectNames(list, ['DEFA']);
  await fin.filter({ hasText: 'Clear' }).click();
  await cust.filter({ hasText: 'Non-active' }).click();
  await expectNames(list, ['NONACT']);
  await cust.filter({ hasText: 'Discontinued' }).click();
  await expectNames(list, ['DISC']);

  await page.getByTestId('opd-coach').selectOption('none');              // No coach: base-wide, so only presence is exact
  await cust.filter({ hasText: /^\s*Active/ }).click();
  await expect(list).toContainText(W.nameOf('NOCO'));
  await expect(list).not.toContainText(W.nameOf('PAT75'));

  await page.getByTestId('opd-seg-clear').click();
  await expect(page.getByTestId('opd-coach')).toHaveValue('all');
  await expect(page.getByTestId('opd-seg-clear')).toBeDisabled();
});

test('OPD-03 Eco system, DFU and Installation Event', async ({ page }) => {
  await open(page);
  const list = page.getByTestId('opd-all'), line = page.getByTestId('opd-line');
  await expect(line).toHaveText(['All', 'Eco system', 'DFU', 'Installation Event']);
  await line.filter({ hasText: 'DFU' }).click();
  await expectNames(list, ['DFU']);                                       // DEEE is typed DFU but has its own group
  await line.filter({ hasText: 'Installation Event' }).click();
  await expectNames(list, ['INST']);
  await line.filter({ hasText: 'Eco system' }).click();
  await expectNames(list, ACTIVE_CLEAR.filter((k) => k !== 'DFU' && k !== 'INST'));
});

test('OPD-04 Expected upgrades: who is in, why, and the 70% rule', async ({ page }) => {
  await open(page);
  await expect(tile(page.getByTestId('opd-tile-up'))).toHaveText('4');
  await page.getByTestId('opd-tile-up').click();
  const panel = page.getByTestId('opd-box-panel'), rows = page.getByTestId('opd-not-contacted'), chips = page.getByTestId('opd-box-chip');
  await expect(page.getByTestId('opd-box-people')).toHaveText('4 people');
  // nobody was contacted, so this list is the whole group. PAT50 (50%), OWNER, OLDREQ and the upgraders stay out
  await expectNames(rows, ['PAT75', 'ADD', 'UPR', 'BOTH']);
  await withCount(chips, 'Everyone', 4); await withCount(chips, 'Add-on requests', 2); await withCount(chips, 'Upgrade requests', 2);

  await chips.filter({ hasText: 'Pattern match' }).click();
  await expectNames(rows, ['PAT75']);
  await expect(rows).toContainText('Matches 3 of 4 upgrade-pattern touchpoints (75%)');
  await chips.filter({ hasText: 'Add-on requests' }).click();
  await expectNames(rows, ['ADD', 'BOTH']);
  await chips.filter({ hasText: 'Upgrade requests' }).click();
  await expectNames(rows, ['UPR', 'BOTH']);
  await page.getByTestId('opd-box-close').click();
  await expect(panel).toBeHidden();
});

test('OPD-05 journey group and when their journey ends', async ({ page }) => {
  await open(page);
  await page.getByTestId('opd-tile-up').click();
  const group = page.getByTestId('opd-up-group'), ends = page.getByTestId('opd-up-end'), rows = page.getByTestId('opd-not-contacted');
  await withCount(group, 'All', 4); await withCount(group, 'uP!', 1); await withCount(group, 'CPM', 1);
  await withCount(group, 'FTM', 1); await withCount(group, 'B!G', 1); await withCount(group, 'Other', 0);
  await withCount(ends, 'Within 3 months', 1); await withCount(ends, '3–6 months', 1);
  await withCount(ends, '6–12 months', 1); await withCount(ends, '12+ months', 1);

  await ends.filter({ hasText: '12+ months' }).click();
  await expectNames(page.getByTestId('opd-panel-list'), ['BOTH']);
  await group.filter({ hasText: 'FTM' }).click();                         // Launch Your Legacy counts with FTM
  await expectNames(rows, ['BOTH']);
  await expect(page.getByTestId('opd-box-people')).toHaveText('1 people');
  await expect(tile(page.getByTestId('opd-tile-up'))).toHaveText('4');    // the tile keeps its total
  await withCount(ends, 'Within 3 months', 0);
});

test('OPD-06 journey ends between two dates', async ({ page }) => {
  await open(page);
  await page.getByTestId('opd-tile-up').click();
  await page.getByTestId('opd-up-range').click();
  const from = page.getByTestId('opd-up-range-from'), to = page.getByTestId('opd-up-range-to'), list = page.getByTestId('opd-panel-list');
  await from.fill(day(150));
  await expect(list).toBeHidden();                                        // one date is not a range yet
  await to.fill(day(150));
  await expectNames(list, ['ADD']);                                       // both days are included
  await to.fill(day(300));
  await expectNames(list, ['ADD', 'UPR']);
  await page.getByTestId('opd-up-group').filter({ hasText: 'B!G' }).click();
  await expectNames(list, ['UPR']);                                       // the range follows the journey group
  await to.fill(day(100));
  await expect(page.getByTestId('opd-up-range-wrong')).toBeVisible();
  await expect(list).toBeHidden();
  await page.getByTestId('opd-up-range-clear').click();
  await expect(page.getByTestId('opd-up-range')).toContainText('Start date – End date');
});

test('OPD-07 Calendar requests: one person with two requests counts once', async ({ page }) => {
  await open(page);
  await expect(tile(page.getByTestId('opd-tile-calendar'))).toHaveText('3');
  await page.getByTestId('opd-tile-calendar').click();
  const rows = page.getByTestId('opd-not-contacted'), asked = page.getByTestId('opd-up-asked-row'), list = page.getByTestId('opd-panel-list');
  await expectNames(rows, ['ADD', 'UPR', 'BOTH']);                        // not OWNER (has the product), not OLDREQ (long over)
  await expect(asked).toHaveCount(2);
  await asked.filter({ hasText: W.EVENTS.A }).click();
  await expectNames(list, ['ADD', 'BOTH']);
  await expect(list).toContainText(`${W.EVENTS.A} (needs an add-on)`);
  await asked.filter({ hasText: W.EVENTS.B }).click();
  await expectNames(list, ['UPR', 'BOTH']);
  await page.getByTestId('opd-up-asked-toggle').click();                  // folding it closes the list it opened
  await expect(list).toBeHidden();
});

test('OPD-08 Expected downgrades and revived', async ({ page }) => {
  await open(page);
  await expect(tile(page.getByTestId('opd-tile-down'))).toHaveText('3');
  await page.getByTestId('opd-tile-down').click();
  const rows = page.getByTestId('opd-not-contacted'), chips = page.getByTestId('opd-box-chip'), list = page.getByTestId('opd-panel-list');
  await expectNames(rows, ['DWN', 'FINQ', 'REV']);                        // not TKT: that ticket is not about money
  await expect(rows.locator('tr', { hasText: W.nameOf('DWN') })).toContainText('Strong');
  await expect(rows.locator('tr', { hasText: W.nameOf('FINQ') })).toContainText('Finance ticket only');
  await page.getByTestId('opd-down-theme').filter({ hasText: 'Cancel, exit or refund' }).click();
  await expectNames(list, ['DWN']);
  await expect(page.getByTestId('opd-row-ticket').first()).toContainText('Please refund my last payment');
  await page.getByTestId('opd-down-ageband').filter({ hasText: '31–60 days ago' }).click();
  await expectNames(list, ['FINQ']);
  await chips.filter({ hasText: 'evived' }).click();
  await expectNames(rows, ['REV']);
});

test('OPD-09 Going quiet: how long, and why', async ({ page }) => {
  await open(page);
  await expect(tile(page.getByTestId('opd-tile-quiet'))).toHaveText('2');
  await page.getByTestId('opd-tile-quiet').click();
  const list = page.getByTestId('opd-panel-list'), band = page.getByTestId('opd-quiet-band');
  await expectNames(page.getByTestId('opd-not-contacted'), ['QUIET', 'MISSED']);
  await band.filter({ hasText: '25–34 days' }).click();
  await expectNames(list, ['MISSED']);
  await band.filter({ hasText: '45–59 days' }).click();
  await expectNames(list, ['QUIET']);
  await page.getByTestId('opd-quiet-missed').click();
  await expectNames(list, ['MISSED']);
  await page.getByTestId('opd-quiet-noplan').click();
  await expectNames(list, ['QUIET']);
});

test('OPD-10 No engagement planned leaves out anyone with something coming up', async ({ page }) => {
  await open(page);
  // out: PLAN (call booked), MONTH (this month's plan), and the four with an event still to come
  const planned = ['PLAN', 'MONTH', 'ADD', 'UPR', 'BOTH', 'OWNER'];
  const noPlan = ACTIVE_CLEAR.filter((k) => !planned.includes(k));
  await expect(tile(page.getByTestId('opd-tile-noplan'))).toHaveText(String(noPlan.length));
  await page.getByTestId('opd-tile-noplan').click();
  await expectNames(page.getByTestId('opd-not-contacted'), noPlan);
  await page.getByTestId('opd-noplan-quiet').click();
  await expectNames(page.getByTestId('opd-panel-list'), ['QUIET', 'MISSED', 'UPA', 'UPB', 'UPC', 'REV']);
});

test('OPD-11 Live now follows play heartbeats and refreshes on request', async ({ page }) => {
  await W.playNow('PAT75', 'OPD film', 'eiflix', 60);                     // an hour ago: last 12 hours, not live
  await open(page);
  await expect(tile(page.getByTestId('opd-tile-live'))).toHaveText('0');
  await page.getByTestId('opd-tile-live').click();
  const panel = page.getByTestId('opd-live-panel');
  await expect(panel).toContainText('OPD film');
  await W.playNow('DWN', 'OPD song', 'solarvoice');
  await page.getByTestId('opd-live-refresh').click();
  const row = panel.locator('.live-row', { hasText: W.nameOf('DWN') });
  await expect(row).toContainText('Listening');
  await expect(row).toContainText('OPD song');
  await expect(tile(page.getByTestId('opd-tile-live'))).toHaveText('1');
});

test('OPD-12 a pattern row lists its people, and a person opens their journey', async ({ page }) => {
  await open(page);
  await page.getByTestId('opd-tile-up').click();
  await page.getByTestId('opd-box-chip').filter({ hasText: 'Pattern match' }).click();
  await expect(page.getByTestId('opd-path-row')).toHaveCount(1);          // one person, so one pattern (Everyone has two)
  await page.getByTestId('opd-path-row').click();
  const people = page.getByTestId('opd-path-people');
  await expectNames(people, ['PAT75']);
  await people.locator('tbody tr').click();
  const detail = page.getByTestId('opd-detail');
  await expect(detail).toContainText(W.nameOf('PAT75'));
  await expect(page.getByTestId('opd-journey-map')).toContainText(W.EVENTS.PAST);
});

test('OPD-13 a note saved from the dialog is stored and takes them off "not contacted"', async ({ page }) => {
  await W.clearLogs('DWN');
  await open(page);
  await page.getByTestId('opd-tile-down').click();
  const rows = page.getByTestId('opd-not-contacted');
  await rows.locator('tr', { hasText: W.nameOf('DWN') }).getByRole('button', { name: 'Action' }).click();
  const dialog = page.getByTestId('opd-dialog');
  await expect(dialog).toContainText(W.nameOf('DWN'));
  await dialog.getByRole('button', { name: 'Note' }).click();
  await dialog.getByRole('textbox', { name: 'Note' }).fill('OPD-13 spoke about the refund');
  await page.getByTestId('opd-dialog-save').click();
  await expect(dialog).toBeHidden();
  await expectNames(rows, ['FINQ', 'REV']);
  const saved = await pollUntil(() => queryWhere('healthtracker_activity', [['profileid', '==', W.pf('DWN')]]), (d) => d.length > 0);
  expect(saved).toHaveLength(1);
  expect(saved[0]).toMatchObject({ type: 'note', note: 'OPD-13 spoke about the refund', source: 'opportunities-dashboard' });
});

test('OPD-14 phone width in both themes: nothing sticks out sideways', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await page.getByTestId('opd-tile-up').click();
  await page.getByTestId('opd-up-range').click();
  const root = page.getByTestId('opd-root');
  const first = await root.getAttribute('data-theme');
  for (let i = 0; i < 2; i++) {
    expect(await root.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
    const close = (await page.getByTestId('opd-box-close').boundingBox())!;
    expect(close.x + close.width).toBeLessThanOrEqual(390);
    await page.getByTestId('opd-theme').click();
  }
  await expect(root).toHaveAttribute('data-theme', first!);               // two switches: back where it started
});

test('OPD-15 a participant without the screen in their roles cannot open it', async ({ page }) => {
  await loginAs(page, journeyActors.participant0, PASSWORD);
  await page.goto('/opportunities-dashboard');
  await page.waitForURL((u) => !u.pathname.includes('opportunities-dashboard'), { timeout: 30_000 });
  await expect(page.getByTestId('opd-root')).toHaveCount(0);
});

// ───────────────────────────── loading, saved copy and failures ─────────────────────────────

/** Holds the dashboard's read of `collection` until the returned function is called. */
async function hold(page: Page, collection: string): Promise<() => void> {
  let release!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  await page.route(/:runQuery/, async (route) => {
    if ((route.request().postData() ?? '').includes(`"collectionId":"${collection}"`)) await gate;
    await route.fallback();
  });
  return release;
}
/** The participants cannot be read: not the light way, and not through the SDK the page falls back to. */
async function denyParticipants(page: Page): Promise<void> {
  let denied = false;
  await page.route(/:runQuery/, async (route) => {
    if (!(route.request().postData() ?? '').includes('"collectionId":"participant metadata"')) return route.fallback();
    denied = true;
    await route.fulfill({ status: 403, body: '{}' });
  });
  await page.route(/Firestore\/Listen\//, (route) => denied ? route.fulfill({ status: 403, body: '' }) : route.fallback());
}

test('OPD-16 loading: participants first, then the counts; the next visit opens from the saved copy', async ({ page }) => {
  await loginAsJourneyAdmin(page);
  const people = await hold(page, 'participant metadata');
  const activity = await hold(page, 'salesleads');
  await page.goto('/opportunities-dashboard');
  await expect(page.getByTestId('opd-loading')).toBeVisible({ timeout: 60_000 });
  people();
  await expect(page.getByTestId('opd-loading-activity')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('opd-loading')).toHaveCount(0);
  await expect(page.getByTestId('opd-row').first()).toBeVisible();         // the list is already there…
  await expect(tile(page.getByTestId('opd-tile-down'))).toHaveText('…');   // …the counts are not
  await expect(page.getByTestId('opd-tile-down')).toBeDisabled();
  activity();
  await expect(page.getByTestId('opd-loading-activity')).toHaveCount(0, { timeout: 60_000 });
  await page.getByTestId('opd-coach').selectOption(W.COACH.id);
  await expect(tile(page.getByTestId('opd-tile-down'))).toHaveText('3');

  const again = await hold(page, 'salesleads');
  await page.reload();
  await expect(page.getByTestId('opd-refreshing')).toContainText('Updating now', { timeout: 60_000 });
  await page.getByTestId('opd-coach').selectOption(W.COACH.id);
  await expect(tile(page.getByTestId('opd-tile-down'))).toHaveText('3');   // counts from the saved copy
  await expect(tile(page.getByTestId('opd-tile-live'))).toHaveText('…');   // who is live is never kept
  again();
  await expect(page.getByTestId('opd-refreshing')).toHaveCount(0, { timeout: 60_000 });
});

test('OPD-17 participants cannot be read: a message, not an empty dashboard', async ({ page }) => {
  expected = [/\[opportunities\] load failed/, /permission|403/i];
  await loginAsJourneyAdmin(page);
  await denyParticipants(page);
  await page.goto('/opportunities-dashboard');
  await expect(page.getByTestId('opd-error')).toContainText('Could not load the dashboard', { timeout: 60_000 });
  await expect(page.getByTestId('opd-row')).toHaveCount(0);
});

test('OPD-18 the update fails: the saved copy stays, and the page says it is old', async ({ page }) => {
  expected = [/\[opportunities\] load failed/, /permission|403/i];
  await open(page);
  await denyParticipants(page);
  await page.reload();
  await expect(page.getByTestId('opd-refresh-failed')).toContainText('Could not update', { timeout: 60_000 });
  await page.getByTestId('opd-coach').selectOption(W.COACH.id);
  await expect(tile(page.getByTestId('opd-tile-down'))).toHaveText('3');
  await expect(page.getByTestId('opd-error')).toHaveCount(0);
});

// ───────────────────────────── the list ─────────────────────────────

test('OPD-19 the list: hide, show, close, show more, and how it is worked out', async ({ page }) => {
  await open(page, W.CROWD_COACH.id);
  const all = page.getByTestId('opd-all'), rows = all.getByTestId('opd-row');
  await expect(page.getByTestId('opd-status-strip').locator('button')).toHaveCount(4);
  await expect(page.getByTestId('opd-finance-strip').getByTestId('opd-fin')).toHaveCount(4);
  await expect(page.getByTestId('opd-shown')).toContainText('60 of');
  await expect(rows).toHaveCount(50);
  await expect(page.getByTestId('opd-more')).toContainText('10 left');
  await page.getByTestId('opd-more').click();
  await expect(rows).toHaveCount(60);
  await expect(page.getByTestId('opd-more')).toHaveCount(0);
  await expectNames(all, Object.keys(W.CROWD));

  await page.getByTestId('opd-all-close').click();
  await expect(all).toHaveCount(0);
  await expect(page.getByTestId('opd-seg-list')).toHaveText('Show list');
  await page.getByTestId('opd-seg-list').click();
  await expect(all).toBeVisible();
  await page.getByTestId('opd-seg-list').click();
  await expect(all).toHaveCount(0);

  const how = page.getByTestId('opd-how');
  await expect(how.getByText('Expected downgrades:')).toBeHidden();
  await how.getByText('How this is worked out').click();
  await expect(how.getByText('Expected downgrades:')).toBeVisible();
});

test('OPD-20 communication hold shows in the list, in live now and on their journey; income from a form', async ({ page }) => {
  await W.playNow('HELD', 'OPD held film', 'eiflix', -10);
  await open(page, W.CROWD_COACH.id);
  await page.getByTestId('opd-more').click();
  const all = page.getByTestId('opd-all');
  await expect(all.getByTestId('opd-hold-row')).toHaveCount(1);
  const held = all.getByTestId('opd-row').filter({ hasText: W.nameOf('HELD') });
  await expect(held.getByTestId('opd-hold-row')).toHaveText('Communication hold');
  await expect(held.getByTestId('opd-row-income')).toHaveText('—');
  await expect(all.getByTestId('opd-row').filter({ hasText: W.nameOf('DET') }).getByTestId('opd-row-income')).toHaveText('In a form');
  await page.getByTestId('opd-tile-live').click();
  const row = page.getByTestId('opd-live-row').filter({ hasText: W.nameOf('HELD') });
  await expect(row.getByTestId('opd-hold-live')).toBeVisible();
  await row.click();
  await expect(page.getByTestId('opd-detail')).toContainText(W.nameOf('HELD'));
  await expect(page.getByTestId('opd-hold-detail')).toBeVisible();
});

// ───────────────────────────── the panels ─────────────────────────────

test('OPD-21 Expected upgrades: patterns, no end date, event requests, and money paid', async ({ page }) => {
  await open(page, W.CROWD_COACH.id);
  await expect(tile(page.getByTestId('opd-tile-up'))).toHaveText('8');     // R1–R7 and ADDT
  await page.getByTestId('opd-tile-up').click();
  await expect(page.getByTestId('opd-box-income')).toContainText('₹8,000');  // 1,000 each
  await expect(page.getByTestId('opd-box-chips').getByTestId('opd-box-chip')).toHaveCount(5);
  await expect(page.getByTestId('opd-up-ends').getByTestId('opd-up-end')).toHaveCount(4);
  const list = page.getByTestId('opd-panel-list');
  await page.getByTestId('opd-up-noend').click();
  await expectNames(list, ['R7']);
  await page.getByTestId('opd-panel-list-close').click();
  await expect(list).toHaveCount(0);

  // nothing · Workshop · Video · Referral · Workshop then video · Video then workshop · Ticket
  await expect(page.getByTestId('opd-path-row')).toHaveCount(5);
  await expect(page.getByTestId('opd-paths-all')).toHaveText('Show all 7 patterns');
  await page.getByTestId('opd-paths-all').click();
  await expect(page.getByTestId('opd-path-row')).toHaveCount(7);
  await page.getByTestId('opd-path-row').filter({ hasText: /Workshop\s*›\s*Video submitted/ }).click();
  const people = page.getByTestId('opd-path-people');
  await expectNames(people, ['R5']);                                       // the order matters: not R6
  await expect(people.getByTestId('opd-path-names')).toHaveText([/Workshop:/, /Video submitted:/]);
  await page.getByTestId('opd-path-people-close').click();
  await expect(people).toHaveCount(0);

  await expect(page.getByTestId('opd-up-asked')).toHaveCount(0);           // folded until asked for
  await page.getByTestId('opd-up-asked-toggle').click();
  const asked = page.getByTestId('opd-up-asked').getByTestId('opd-up-asked-row');
  await expect(asked).toHaveCount(6);
  await page.getByTestId('opd-up-asked-all').click();
  await expect(asked).toHaveCount(7);
  await page.getByTestId('opd-up-notasked').click();
  await expectNames(list, ['ADDT']);
});

test('OPD-22 inside a panel: who is live now, and in the last 12 hours', async ({ page }) => {
  await W.playNow('D1', 'OPD film', 'eiflix', -10);
  await W.playNow('D2', 'OPD song', 'solarvoice', 90);
  await open(page, W.CROWD_COACH.id);
  await page.getByTestId('opd-tile-down').click();
  const list = page.getByTestId('opd-box-live-list');
  await expect(page.getByTestId('opd-box-live-now')).toContainText('1');
  await page.getByTestId('opd-box-live-now').click();
  await expectNames(list, ['D1']);
  await page.getByTestId('opd-box-live-12h').click();
  await expectNames(list, ['D1', 'D2']);
  await page.getByTestId('opd-box-live-12h').click();
  await expect(list).toHaveCount(0);
});

test('OPD-23 Live now: watching, listening, and the tags', async ({ page }) => {
  await W.playNow('HELD', 'OPD held film', 'eiflix', -10);
  await W.playNow('D1', 'OPD film', 'eiflix', -10);
  await W.playNow('D2', 'OPD song', 'solarvoice', 90);
  await open(page, W.CROWD_COACH.id);
  await page.getByTestId('opd-tile-live').click();
  const rows = page.getByTestId('opd-live-row'), tab = page.getByTestId('opd-live-tab'), tag = page.getByTestId('opd-live-tag');
  await expect(rows).toHaveCount(3);
  await withCount(tab, 'All', 2); await withCount(tab, 'Watching', 2); await withCount(tab, 'Listening', 0);
  await expect(tag).toHaveText([/Expected downgrade\s+1 \/ 2/, /Going quiet\s+1 \/ 1/]);
  await tag.filter({ hasText: 'Going quiet' }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText(W.nameOf('HELD'));
  await page.getByTestId('opd-live-everyone').click();
  await expect(rows).toHaveCount(3);
  await tab.filter({ hasText: 'Listening' }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText('OPD song');
  await page.getByTestId('opd-live-close').click();
  await expect(page.getByTestId('opd-live-panel')).toHaveCount(0);
});

test('OPD-24 Expected downgrades: what they ask for, reached or not, ticket category; and how others came back', async ({ page }) => {
  await open(page, W.CROWD_COACH.id);
  await page.getByTestId('opd-tile-down').click();
  const list = page.getByTestId('opd-panel-list');
  await expect(page.getByTestId('opd-down-themes').getByTestId('opd-down-theme')).toHaveText([/Cancel, exit or refund\s*1/, /Pause or stop EMI\s*1/]);
  await expect(page.getByTestId('opd-down-age').getByTestId('opd-down-ageband')).toHaveText([/Last 30 days\s*1/, /31–60 days ago\s*1/, /61–90 days ago\s*0/]);
  await expect(page.getByTestId('opd-down-contacted')).toContainText('2');
  await page.getByTestId('opd-down-reached').click();                      // the seeded call was 3 days ago
  await expectNames(list, ['D1']);
  await page.getByTestId('opd-down-notreached').click();
  await expectNames(list, ['D2']);
  await expect(page.getByTestId('opd-col-ticket')).toHaveText('Ticket');
  await expect(page.getByTestId('opd-row-ticket')).toContainText('I want to leave the programme');
  await expect(page.getByTestId('opd-down-cats').getByTestId('opd-down-cat')).toHaveCount(2);
  await page.getByTestId('opd-down-cat').filter({ hasText: 'Finance & Accounts' }).click();
  await expectNames(list, ['D1']);

  await page.getByTestId('opd-box-chip').filter({ hasText: 'evived' }).click();
  await expect(page.getByTestId('opd-rev-how').getByTestId('opd-rev-howrow')).toHaveCount(2);
  await page.getByTestId('opd-rev-howrow').filter({ hasText: 'Cancelled, then bought again' }).click();
  await expectNames(list, ['V2']);
  await page.getByTestId('opd-rev-howrow').filter({ hasText: 'Downgraded, then upgraded' }).click();
  await expectNames(list, ['V1']);
  await expect(page.getByTestId('opd-rev-gap').getByTestId('opd-rev-gapband')).toHaveText([/Within 30 days\s*1/, /31–90 days\s*1/, /90\+ days\s*0/]);
  await page.getByTestId('opd-rev-gapband').filter({ hasText: 'Within 30 days' }).click();
  await expectNames(list, ['V2']);                                         // away 20 days; V1 was away 40
});

test('OPD-25 Going quiet: the last thing they did', async ({ page }) => {
  await open(page);
  await page.getByTestId('opd-tile-quiet').click();
  await expect(page.getByTestId('opd-quiet-bands').getByTestId('opd-quiet-band')).toHaveText([/25–34 days\s*1/, /35–44 days\s*0/, /45–59 days\s*1/, /60\+ days\s*0/]);
  await expect(page.getByTestId('opd-quiet-why')).toContainText('50%');
  const last = page.getByTestId('opd-quiet-last').getByTestId('opd-quiet-last-row');
  await expect(last).toHaveText([/Workshop\s*2\s*· 40 days/]);             // 30 and 50 days: 40 on average
  await last.click();
  const list = page.getByTestId('opd-panel-list');
  await expectNames(list, ['QUIET', 'MISSED']);
  await expect(list.getByTestId('opd-col-lastdid')).toHaveText('What they did');
  await expect(list.getByTestId('opd-row').filter({ hasText: W.nameOf('QUIET') }).getByTestId('opd-row-lastdid')).toContainText('50 days ago');
});

test('OPD-26 No engagement planned: what was last set up, when, and whether they came', async ({ page }) => {
  await open(page);
  await page.getByTestId('opd-tile-noplan').click();
  const list = page.getByTestId('opd-panel-list');
  // events: UPA–C 38 d, REV 48 d, PAT75 7 d, MISSED 10 d ago; the other 8 have had nothing
  const band = page.getByTestId('opd-noplan-bands').getByTestId('opd-noplan-band');
  await expect(band).toHaveText([/Within 30 days\s*2/, /31–60 days\s*4/, /61–90 days\s*0/, /90\+ days\s*8/]);
  await band.filter({ hasText: 'Within 30 days' }).click();
  await expectNames(list, ['PAT75', 'MISSED']);
  await expect(list.getByTestId('opd-col-lastset')).toHaveText('Last set up for them');
  const cell = (k: string) => list.getByTestId('opd-row').filter({ hasText: W.nameOf(k) }).getByTestId('opd-row-lastset');
  await expect(cell('PAT75')).toContainText(W.EVENTS.PAST);
  await expect(cell('PAT75')).toContainText('Attended');
  await expect(cell('MISSED')).toContainText('Did not attend');
  await expect(page.getByTestId('opd-noplan-self')).toContainText('14');
  await page.getByTestId('opd-noplan-active').click();
  await expectNames(list, ['PAT75', 'PAT50', 'OLDREQ', 'DWN', 'FINQ', 'TKT', 'DFU', 'INST']);
  await page.getByTestId('opd-noplan-last').getByTestId('opd-noplan-last-row').filter({ hasText: 'Event attended' }).click();
  await expectNames(list, ['UPA', 'UPB', 'UPC', 'REV', 'PAT75', 'MISSED']);
});

// ───────────────────────────── one person ─────────────────────────────

test('OPD-27 a journey: map filters, dates, caller, products, income and referrals', async ({ page }) => {
  await open(page, W.CROWD_COACH.id);
  await page.getByTestId('opd-row').filter({ hasText: W.nameOf('DET') }).click();
  const map = page.getByTestId('opd-journey-map'), nodes = map.locator('.node');
  const all = page.getByTestId('opd-map-all');
  await expect(all).toHaveText(/Everything\s*15/);
  await expect(page.getByTestId('opd-map-planned')).toHaveText(/Planned\s*2/);
  await expect(page.getByTestId('opd-map-interest')).toHaveText(/Shown interest\s*10/);
  await expect(page.getByTestId('opd-map-events')).toHaveText(/Events\s*1/);
  await expect(nodes).toHaveCount(12);
  await page.getByTestId('opd-map-more').click();
  await expect(nodes).toHaveCount(16);                                     // the 15 and Today
  await expect(page.getByTestId('opd-call-by')).toHaveText(`Called by OPD Caller ${W.RUN} · OPD Team ${W.RUN}`);

  await page.getByTestId('opd-map-events').click();
  await expect(map).toContainText(W.EVENTS.PAST);
  await expect(nodes).toHaveCount(2);
  await page.getByTestId('opd-map-planned').click();
  await expect(nodes).toHaveCount(3);
  await page.getByTestId('opd-map-interest').click();
  await expect(nodes).toHaveCount(11);
  await page.getByTestId('opd-map-ticket').click();
  await expect(nodes).toHaveCount(2);
  await expect(map).toContainText('The app is slow');
  await page.getByTestId('opd-map-call').click();
  await expect(nodes).toHaveCount(2);
  await expect(map).toContainText('Phone call');
  await page.getByTestId('opd-map-plan').click();
  await expect(nodes).toHaveCount(2);
  await expect(map).toContainText('Upgraded');
  await all.click();

  await page.getByTestId('opd-month-pick').click();
  await page.getByTestId('opd-month-from').fill(day(-52));
  await page.getByTestId('opd-month-to').fill(day(-38));
  await expect(all).toHaveText(/Everything\s*10/);                         // only the ten workshops
  await page.getByTestId('opd-month-this').click();
  const d = W.DET_DAYS, now = new Date();
  const thisMonth = [d.call, d.booked, d.event, d.ticket, d.upgrade, ...d.workshops]
    .filter((n: number) => { const x = new Date(now.getTime() + n * DAY); return x.getMonth() === now.getMonth() && x.getFullYear() === now.getFullYear(); }).length;
  await expect(all).toHaveText(new RegExp(`Everything\\s*${thisMonth}$`));
  await page.getByTestId('opd-month-all').click();
  await expect(all).toHaveText(/Everything\s*15/);

  await expect(page.getByTestId('opd-income')).toContainText('OPD 12 lakh');
  await expect(page.getByTestId('opd-income')).not.toContainText('OPD City');  // only the income question
  const detail = page.getByTestId('opd-detail'), second = detail.getByText(`OPD Second Product ${W.RUN}`);
  await expect(page.getByTestId('opd-products-toggle')).toContainText('2 products');
  await expect(second).toHaveCount(0);
  await page.getByTestId('opd-products-toggle').click();
  await expect(second).toBeVisible();

  await page.getByTestId('opd-referred-person').click();
  await expect(detail.getByRole('heading', { name: W.nameOf('FRIEND') })).toBeVisible();
  await page.getByTestId('opd-referred-by').click();
  await expect(detail.getByRole('heading', { name: W.nameOf('DET') })).toBeVisible();
});

test('OPD-28 bulk payments: Pitch 2-year bonus, those ending sooner, and the amount on their journey', async ({ page }) => {
  await open(page, W.CROWD_COACH.id);
  // The Watson read is not possible in this build. Hand its result to the page; the groups are worked out by the app.
  await page.getByTestId('opd-root').evaluate((root, [a, b]) => {
    const ng = (window as any).ng, c = ng.getComponent(root.closest('app-opportunities-dashboard') ?? root.parentElement);
    const last = Date.now() - 100 * 864e5;
    c.extras.bulk.set(a, { last, total: 250000, count: 2 });
    c.extras.bulk.set(b, { last, total: 90000, count: 1 });
    c.computeExtras();
    ng.applyChanges(c);
  }, [W.pf('BULKA'), W.pf('BULKB')]);
  await expect(tile(page.getByTestId('opd-tile-up'))).toHaveText('9');
  await page.getByTestId('opd-tile-up').click();
  await page.getByTestId('opd-box-chip').filter({ hasText: 'Pitch 2-year bonus' }).click();
  await expectNames(page.getByTestId('opd-not-contacted'), ['BULKA']);     // ends in 2 to 12 months; BULKB ends in one
  await page.getByTestId('opd-ending-sooner').click();
  const people = page.getByTestId('opd-people-list');
  await expect(page.getByTestId('opd-people-name')).toHaveText([W.nameOf('BULKB')]);
  await page.getByTestId('opd-people-name').click();
  await expect(page.getByTestId('opd-bulk')).toContainText('₹90,000');
  await expect(page.getByTestId('opd-bulk')).toContainText('1 payment,');
  await page.getByTestId('opd-people-close').click();
  await expect(people).toHaveCount(0);
});

test('OPD-29 New log: every way to close it, and a scheduled call counts as a plan', async ({ page }) => {
  await W.clearLogs('F1');
  await open(page, W.CROWD_COACH.id);
  const dialog = page.getByTestId('opd-dialog');
  await page.getByTestId('opd-more').click();
  const row = page.getByTestId('opd-all').getByTestId('opd-row').filter({ hasText: W.nameOf('F1') });
  await row.getByTestId('opd-row-action').click();
  await expect(dialog).toContainText(W.nameOf('F1'));
  await expect(page.getByTestId('opd-detail')).not.toContainText(W.nameOf('F1'));   // Action does not also open the journey
  await page.getByTestId('opd-dialog-close').click();
  await expect(dialog).toHaveCount(0);
  await row.getByTestId('opd-row-action').click();
  await page.getByTestId('opd-dialog-cancel').click();
  await expect(dialog).toHaveCount(0);
  await row.getByTestId('opd-row-sno').click();                            // not the middle: that is the Action button
  await page.getByTestId('opd-detail-action').click();
  await dialog.click({ position: { x: 5, y: 5 } });                         // inside: stays open
  await expect(dialog).toBeVisible();
  const back = (await page.getByTestId('opd-dialog-overlay').boundingBox())!;
  await page.mouse.click(back.x + back.width - 20, back.y + back.height - 20);   // beside the dialog, clear of the app's top bar
  await expect(dialog).toHaveCount(0);

  await page.getByTestId('opd-detail-action').click();
  await page.getByTestId('opd-dialog-note').click();
  await page.getByTestId('opd-dialog-save').click();
  await expect(dialog).toContainText('Write the note first.');
  await page.getByTestId('opd-dialog-call').click();
  await expect(dialog.getByLabel('Outcome')).toBeVisible();
  await page.getByTestId('opd-dialog-schedule').click();
  await page.getByTestId('opd-dialog-save').click();
  await expect(dialog).toContainText('Pick a date and time for the call.');
  expect(await queryWhere('healthtracker_activity', [['profileid', '==', W.pf('F1')]])).toHaveLength(0);
  await dialog.getByLabel('Date & time').fill(`${day(4)}T10:30`);
  await page.getByTestId('opd-dialog-save').click();
  await expect(dialog).toHaveCount(0);
  await expect(row).toContainText('Call scheduled');
  const saved = await pollUntil(() => queryWhere('healthtracker_activity', [['profileid', '==', W.pf('F1')]]), (l) => l.length > 0);
  expect(saved).toHaveLength(1);
  expect(saved[0]).toMatchObject({ type: 'schedule', callFor: 'Upgrade conversation', source: 'opportunities-dashboard' });

  await page.reload();                                                      // with a call booked they do have a plan
  await expect(page.getByTestId('opd-tile-calendar')).not.toContainText('…', { timeout: 60_000 });
  await expect(page.getByTestId('opd-refreshing')).toHaveCount(0, { timeout: 60_000 });
  await page.getByTestId('opd-coach').selectOption(W.CROWD_COACH.id);
  await page.getByTestId('opd-tile-noplan').click();
  await expect(page.getByTestId('opd-not-contacted')).toContainText(W.nameOf('F2'));
  await expect(page.getByTestId('opd-not-contacted').getByText(W.nameOf('F1'), { exact: true })).toHaveCount(0);
});
