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
// NOT COVERED: Pitch 2-year bonus and Sales CRM income. They come from Watson and the Sales CRM, which the emulator
// build does not have (the screen says so in its warning line, asserted in OPD-01).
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
test.beforeAll(async () => { await W.seedOpportunities(); });
test.afterAll(async () => { await W.teardownOpportunities(); });
test.beforeEach(async ({ page }) => {
  guard = attachJourneyGuard(page);
  await installJourneyStubs(page);
});
test.afterEach(() => assertNoFatal(guard, 'opportunities dashboard: no fatal console errors'));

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
