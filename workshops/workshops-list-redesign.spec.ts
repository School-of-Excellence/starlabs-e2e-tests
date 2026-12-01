// workshops-list-redesign.spec.ts — the /workshops redesign (2026-12-01): opens on Active, at-a-glance cards, Needs
// attention, Live now cards, Test mode, search, the ⋯ menu, the new header. All workshops is the previous table again
// (operator 2026-12-01: "like the table we had"), with search / status / type / sort above it.
// Mockup and why: starlabs-angular specs/journals/2026-12-01-workshops-redesign/ and 2026-12-01-workshops-redesign.md.
//
// THE RULES UNDER TEST (starlabs-angular src/app/New-Workshop/workshops/workshops.rules.ts):
//   live      not completed and on the app, web or EiFlix          (Active filter, Live now, the Active tag)
//   running   not completed, not evergreen, start ≤ now ≤ end       (an end saved with no time = the whole day)
//   soon      not completed, not evergreen, now < start ≤ now + 14 days
//   ended     not completed, not evergreen, end < now, NOT in test mode (Needs attention — test workshops left out)
//   Live now  every live workshop, the most recent start first (6 at most). No enrolment numbers: the screen reads no
//             `workshop participant enrolled` at all (operator 2026-12-01 — ~1,500 docs per workshop).
// The oracle below re-derives every number from Firestore with those rules — never from what the screen shows.
//
//   WLR-01  Opens on Active, as the table; All brings the rest back; the Active / Test mode tags
//   WLR-02  Test mode: exactly the workshops in test mode, tagged
//   WLR-03  At a glance: each number matches the oracle; Running today / Starting soon focus the table; Clear goes back
//   WLR-04  Needs attention: ended-not-completed (test workshops left out), a focus with its note under the title
//   WLR-05  Live now: order and progress line, no enrolment numbers; the card's buttons and ⋯ menu
//   WLR-06  Header (was WS-67): Create workshop on its own, More holds the other five actions
//   WLR-07  Live now ⋯ → Mark completed writes workshopcompleted + workshopcompletedat, after the confirm
//   WLR-08  Search narrows by title; nothing matching says so and "Clear and show all" resets
//
// Hooks — prefix `wor` (workshops.component.html). New with the redesign (all driven here): wor-glance-live,
// wor-glance-running, wor-glance-soon, wor-glance-testmode, wor-glance-completed, wor-attention, wor-attention-ended,
// wor-spot-all, wor-spot-card, wor-spot-title, wor-spot-progress, wor-spot-dashboard,
// wor-spot-live, wor-spot-edit, wor-spot-more, wor-result-count, wor-search, wor-focus, wor-focus-clear,
// wor-row-ended, wor-empty, wor-empty-show-all, wor-menu-dashboard, wor-menu-live, wor-menu-edit,
// wor-menu-duplicate, wor-menu-complete, wor-status-filter-testmode, wor-testmode-chip. Reused: wor-status-filter-7/8/10,
// wor-active-chip, wor-dashboard-navigation-17, wor-live, wor-route-18, wor-duplicate-workshop-19, wor-actions-menu,
// wor-route-6, wor-open-popup-banner-dialog-1, wor-open-new-users-tab-2, wor-open-refferalcode-dialog-3,
// wor-open-eiflix-banner-dialog-4, wor-route-to-products-5. The new hooks are newer than many app branches, so the
// hub-ahead guard skips this FILE there; the other list specs call showAllWorkshops (picks All), a no-op on branches
// that still open on All.
//
// THE WORLD (seedTestModeWorkshops in support/wshop.ts — its own workshops, dates relative to now; the base seed's
// workshops are counted by the oracle too). Removed in afterAll; WLR-07 restores PLAIN in its finally.
import { test, expect, Page, Locator } from '@playwright/test';
import {
  installWshopStubs, loginAsWshopAdmin, wsTestMode, seedTestModeWorkshops, clearTestModeWorkshops, resetWorkshopNotCompleted,
} from './support/wshop';
import { attachConsoleGuard, assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';
import { getDoc, queryWhere, pollUntil } from '../queue/support/firestore-admin';

const RUN = process.env.WSHOP_RUNID || 'wshop';
const M = wsTestMode;
const DAY = 24 * 60 * 60 * 1000;

// ─── oracle ──────────────────────────────────────────────────────────────────────────────────────────────────────
const toMs = (v: any): number | null => {
  if (!v) return null;
  if (typeof v.toDate === 'function') return v.toDate().getTime();
  if (typeof v._seconds === 'number') return v._seconds * 1000;
  if (typeof v.seconds === 'number') return v.seconds * 1000;
  const t = Date.parse(String(v));
  return isNaN(t) ? null : t;
};
const endMs = (w: any): number | null => {
  const e = toMs(w?.detailpage?.workshopEndDate);
  if (e === null) return null;
  const d = new Date(e);
  return d.getHours() || d.getMinutes() || d.getSeconds() || d.getMilliseconds()
    ? e : new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999).getTime();
};
const done = (w: any) => w?.workshopcompleted === true;
const live = (w: any) => !done(w) && (w?.active === true || w?.webactive === true || w?.eiflixmobileactive === true);
const ever = (w: any) => w?.workshoptype === 'evergreenworkshop' || (!w?.workshoptype && w?.evergreenWorkshop === true);
const dated = (w: any) => !done(w) && !ever(w);
const startOf = (w: any) => toMs(w?.detailpage?.workshopStartDate);
const RULE = {
  running: (w: any, now: number) => dated(w) && startOf(w) !== null && endMs(w) !== null && startOf(w)! <= now && now <= endMs(w)!,
  soon: (w: any, now: number) => dated(w) && startOf(w) !== null && startOf(w)! > now && startOf(w)! <= now + 14 * DAY,
  ended: (w: any, now: number) => dated(w) && endMs(w) !== null && endMs(w)! < now && w?.testmode !== true,
  testmode: (w: any) => w?.testmode === true,
  recent: (w: any, now: number) => done(w) && (toMs(w?.workshopcompletedat) ?? 0) >= now - 30 * DAY,
};
const titleOf = (w: any) => String(w?.detailpage?.title ?? '');

async function workshops(): Promise<any[]> {
  return (await queryWhere('workshopconfiguration')).filter((w: any) => titleOf(w));
}

// ─── page helpers ────────────────────────────────────────────────────────────────────────────────────────────────
async function openList(page: Page): Promise<void> {
  await page.goto('/workshops', { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('wor-glance-live'), 'the list has loaded').toBeVisible({ timeout: 45_000 });
}
const rows = (page: Page) => page.locator('table.workshops-table tr.mat-mdc-row, table.workshops-table tr[mat-row]');
const row = (page: Page, title: string) => rows(page).filter({ has: page.getByText(title, { exact: true }) });
const rowTitles = async (page: Page) =>
  (await page.locator('table.workshops-table .workshop-name').allTextContents()).map(t => t.trim());
const glanceN = (el: Locator) => el.locator('.wsx-kpi-n');
const sorted = (a: string[]) => [...a].sort();

test.describe('Workshops list — redesign', () => {
  let guard: ConsoleGuard;
  test.beforeAll(async () => { await seedTestModeWorkshops(); });
  test.afterAll(async () => { await clearTestModeWorkshops(); });
  test.beforeEach(async ({ page }) => {
    guard = attachConsoleGuard(page);
    await installWshopStubs(page);
  });
  test.afterEach(() => assertNoFatal(guard, 'workshops redesign: no fatal console errors / pageerrors'));

  test('WLR-01 opens on Active, as the table; All brings the rest back', async ({ page }) => {
    const all = await workshops();
    const liveTitles = all.filter(live).map(titleOf);
    expect(liveTitles, 'WLR-01 oracle: LIVE and PLAIN are live').toEqual(expect.arrayContaining([M.titles.LIVE, M.titles.PLAIN]));

    await loginAsWshopAdmin(page);
    await openList(page);
    await expect(page.getByTestId('wor-status-filter-8'), 'WLR-01: Active is selected on arrival').toHaveClass(/chip-active/);
    await expect(page.getByTestId('wor-status-filter-7'), 'WLR-01: All is not').not.toHaveClass(/chip-active/);
    await expect(page.locator('table.workshops-table'), 'WLR-01: All workshops is the table').toBeVisible();
    await expect.poll(() => rowTitles(page).then(sorted), { message: 'WLR-01: one row per live workshop', timeout: 30_000 })
      .toEqual(sorted(liveTitles));
    await expect(page.getByTestId('wor-result-count'), 'WLR-01: the count line').toHaveText(`${liveTitles.length} workshops`);
    for (const t of [M.titles.DRAFT, M.titles.DONE, M.titles.ENDED, `Inactive Workshop ${RUN}`]) {
      await expect(row(page, t), `WLR-01: ${t} is not live → not shown`).toHaveCount(0);
    }
    await expect(row(page, M.titles.LIVE).getByTestId('wor-active-chip'), 'WLR-01: the Active tag').toHaveCount(1);
    await expect(row(page, M.titles.LIVE).getByTestId('wor-testmode-chip'), 'WLR-01: the Test mode tag').toHaveText('Test mode');
    await expect(row(page, M.titles.PLAIN).getByTestId('wor-testmode-chip'), 'WLR-01: no tag off test mode').toHaveCount(0);

    await page.getByTestId('wor-status-filter-7').click();
    await expect(rows(page), 'WLR-01: All shows every workshop').toHaveCount(all.length, { timeout: 15_000 });
    await expect(row(page, M.titles.ENDED), 'WLR-01: ...the ended one included').toHaveCount(1);
  });

  test('WLR-02 Test mode shows exactly the workshops in test mode, tagged', async ({ page }) => {
    const all = await workshops();
    const inTest = all.filter(RULE.testmode).map(titleOf);
    expect(inTest, 'WLR-02 oracle: the seeded test-mode workshops').toEqual(expect.arrayContaining([M.titles.LIVE, M.titles.DRAFT, M.titles.DONE]));

    await loginAsWshopAdmin(page);
    await openList(page);
    await page.getByTestId('wor-status-filter-testmode').click();
    await expect(page.getByTestId('wor-status-filter-testmode'), 'WLR-02: Test mode is selected').toHaveClass(/chip-active/);
    await expect.poll(() => rowTitles(page).then(sorted), { message: 'WLR-02: exactly the test-mode workshops', timeout: 15_000 })
      .toEqual(sorted(inTest));
    await expect(rows(page).getByTestId('wor-testmode-chip'), 'WLR-02: every row is tagged').toHaveCount(inTest.length);
    await expect(row(page, M.titles.PLAIN), 'WLR-02: live but not in test mode → not listed').toHaveCount(0);
    await expect(row(page, M.titles.LIVE).getByTestId('wor-active-chip'), 'WLR-02: LIVE is also Active').toHaveCount(1);
    await expect(row(page, M.titles.DRAFT).getByTestId('wor-active-chip'), 'WLR-02: DRAFT is not').toHaveCount(0);
  });

  test('WLR-03 at a glance: numbers match the oracle; Running today and Starting soon focus the table', async ({ page }) => {
    const all = await workshops();
    const now = Date.now();
    const want = {
      live: all.filter(live).length,
      running: all.filter(w => RULE.running(w, now)),
      soon: all.filter(w => RULE.soon(w, now)),
      testmode: all.filter(RULE.testmode).length,
      completed: all.filter(done).length,
      recent: all.filter(w => RULE.recent(w, now)).length,
    };
    expect(want.running.map(titleOf), 'WLR-03 oracle: LIVE is running').toContain(M.titles.LIVE);
    expect(want.soon.map(titleOf), 'WLR-03 oracle: PLAIN and DRAFT start soon').toEqual(expect.arrayContaining([M.titles.PLAIN, M.titles.DRAFT]));

    await loginAsWshopAdmin(page);
    await openList(page);
    await expect(glanceN(page.getByTestId('wor-glance-live')), 'WLR-03: Live now').toHaveText(String(want.live));
    await expect(glanceN(page.getByTestId('wor-glance-running')), 'WLR-03: Running today').toHaveText(String(want.running.length));
    await expect(glanceN(page.getByTestId('wor-glance-soon')), 'WLR-03: Starting soon').toHaveText(String(want.soon.length));
    await expect(glanceN(page.getByTestId('wor-glance-testmode')), 'WLR-03: Test mode').toHaveText(String(want.testmode));
    await expect(glanceN(page.getByTestId('wor-glance-completed')), 'WLR-03: Completed').toHaveText(String(want.completed));
    await expect(page.getByTestId('wor-glance-completed'), 'WLR-03: completed in the last 30 days').toContainText(`${want.recent} in the last 30 days`);
    await expect(page.getByTestId('wor-glance-live'), 'WLR-03: Live now is the selected card on arrival').toHaveClass(/is-on/);

    await page.getByTestId('wor-glance-running').click();
    await expect(page.getByTestId('wor-focus'), 'WLR-03: the focus line').toContainText('Running today');
    await expect(page.locator('.wsx-seg .chip.chip-active[data-testid^="wor-status-filter"]'), 'WLR-03: no status selected under a focus').toHaveCount(0);
    await expect.poll(() => rowTitles(page).then(sorted), { message: 'WLR-03: exactly the running workshops', timeout: 15_000 })
      .toEqual(sorted(want.running.map(titleOf)));

    await page.getByTestId('wor-glance-soon').click();
    await expect(page.getByTestId('wor-focus'), 'WLR-03: Starting soon').toContainText('Starting in the next 14 days');
    await expect.poll(() => rowTitles(page).then(sorted), { message: 'WLR-03: exactly the ones starting soon', timeout: 15_000 })
      .toEqual(sorted(want.soon.map(titleOf)));

    await page.getByTestId('wor-focus-clear').click();
    await expect(page.getByTestId('wor-focus'), 'WLR-03: Clear removes the focus').toHaveCount(0);
    await expect(page.getByTestId('wor-status-filter-8'), 'WLR-03: ...and goes back to Active').toHaveClass(/chip-active/);

    await page.getByTestId('wor-glance-testmode').click();
    await expect(page.getByTestId('wor-status-filter-testmode'), 'WLR-03: the Test mode card picks the Test mode status').toHaveClass(/chip-active/);
    await page.getByTestId('wor-glance-completed').click();
    await expect(page.getByTestId('wor-status-filter-10'), 'WLR-03: the Completed card picks Completed').toHaveClass(/chip-active/);
    await expect(rows(page), 'WLR-03: one row per completed workshop').toHaveCount(want.completed);
  });

  test('WLR-04 Needs attention: ended-not-completed, test workshops left out, a focus with its note', async ({ page }) => {
    const all = await workshops();
    const now = Date.now();
    const ended = all.filter(w => RULE.ended(w, now)).map(titleOf);
    expect(ended, 'WLR-04 oracle: ENDED is ended and not completed').toContain(M.titles.ENDED);
    expect(ended, 'WLR-04 oracle: ENDTEST (ended, in test mode) is left out').not.toContain(M.titles.ENDTEST);
    const endtest: any = await getDoc('workshopconfiguration', M.ids.ENDTEST);
    expect(endtest?.testmode === true && (endMs(endtest) ?? Infinity) < now && !done(endtest),
      'WLR-04 precondition: ENDTEST really is ended, not completed and in test mode').toBe(true);

    await loginAsWshopAdmin(page);
    await openList(page);
    await expect(page.getByTestId('wor-attention'), 'WLR-04: the line shows').toBeVisible();
    await expect(page.getByTestId('wor-attention-ended'), 'WLR-04: the ended count, test workshops left out')
      .toContainText(`${ended.length}Ended, not marked completed`);
    await expect(page.getByTestId('wor-attention'), 'WLR-04: no "live but still in test mode" item')
      .not.toContainText('test mode');

    await page.getByTestId('wor-attention-ended').click();
    await expect(page.getByTestId('wor-focus')).toContainText('Ended, not marked completed');
    await expect.poll(() => rowTitles(page).then(sorted), { message: 'WLR-04: exactly the ended ones', timeout: 15_000 }).toEqual(sorted(ended));
    await expect(row(page, M.titles.ENDTEST), 'WLR-04: the test workshop is not listed').toHaveCount(0);
    await expect(row(page, M.titles.ENDED).getByTestId('wor-row-ended'), 'WLR-04: the note under the title')
      .toHaveText('Ended 2 days ago — not marked completed');

    // Under All, the test workshop has no "ended" note either.
    await page.getByTestId('wor-focus-clear').click();
    await page.getByTestId('wor-status-filter-7').click();
    await expect(row(page, M.titles.ENDTEST), 'WLR-04: listed under All').toHaveCount(1, { timeout: 15_000 });
    await expect(row(page, M.titles.ENDTEST).getByTestId('wor-row-ended'), 'WLR-04: ...without the ended note').toHaveCount(0);
  });

  test('WLR-05 Live now: order and progress, no enrolment numbers; the buttons and the ⋯ menu', async ({ page }) => {
    const all = await workshops();
    const order = all.filter(live)
      .sort((a, b) => (startOf(b) ?? toMs(b.created) ?? 0) - (startOf(a) ?? toMs(a.created) ?? 0))
      .slice(0, 6).map(titleOf);

    await loginAsWshopAdmin(page);
    await openList(page);
    const spot = page.getByTestId('wor-spot-card');
    await expect.poll(async () => (await page.getByTestId('wor-spot-title').allTextContents()).map(t => t.trim()),
      { message: 'WLR-05: live workshops, the most recent start first', timeout: 30_000 }).toEqual(order);
    const spotCard = (t: string) => spot.filter({ has: page.getByTestId('wor-spot-title').getByText(t, { exact: true }) });
    await expect(spotCard(M.titles.LIVE).getByTestId('wor-spot-progress'), 'WLR-05: LIVE is mid-run').toContainText('Day 3 of 8');
    await expect(spotCard(M.titles.LIVE).getByTestId('wor-spot-progress')).toContainText('Ends in 5 days');
    await expect(spotCard(M.titles.PLAIN).getByTestId('wor-spot-progress'), 'WLR-05: PLAIN has not started').toContainText('Starts in 5 days');
    // No enrolment numbers on the cards (the screen reads no enrolments at all).
    await expect(spotCard(M.titles.LIVE), 'WLR-05: no Enrolled number').not.toContainText('Enrolled');
    await expect(spotCard(M.titles.LIVE), 'WLR-05: no Joined this week').not.toContainText('Joined this week');

    const c = spotCard(M.titles.LIVE);
    await expect(c.getByTestId('wor-spot-dashboard'), 'WLR-05: Open dashboard').toBeVisible();
    await expect(c.getByTestId('wor-spot-live'), 'WLR-05: Live feed').toBeVisible();
    await expect(c.getByTestId('wor-spot-edit'), 'WLR-05: Edit (an editor)').toBeVisible();
    await c.getByTestId('wor-spot-more').click();
    await expect(page.getByTestId('wor-menu-dashboard'), 'WLR-05: ⋯ → Open dashboard').toBeVisible();
    await expect(page.getByTestId('wor-menu-live'), 'WLR-05: ⋯ → Live feed').toBeVisible();
    await expect(page.getByTestId('wor-menu-edit'), 'WLR-05: ⋯ → Edit workshop').toBeVisible();
    await expect(page.getByTestId('wor-menu-duplicate'), 'WLR-05: ⋯ → Duplicate').toBeVisible();
    await expect(page.getByTestId('wor-menu-complete'), 'WLR-05: ⋯ → Mark completed').toContainText('Mark completed…');
    await page.keyboard.press('Escape');

    // The table row keeps its own actions.
    const r = row(page, M.titles.LIVE);
    await expect(r.getByTestId('wor-dashboard-navigation-17'), 'WLR-05: table → Dashboard').toBeVisible();
    await expect(r.getByTestId('wor-live'), 'WLR-05: table → Live').toBeVisible();
    await expect(r.getByTestId('wor-route-18'), 'WLR-05: table → Edit').toBeVisible();
    await expect(r.getByTestId('wor-duplicate-workshop-19'), 'WLR-05: table → Duplicate').toBeVisible();

    // See all live → the table on Active.
    await page.getByTestId('wor-status-filter-7').click();
    await page.getByTestId('wor-spot-all').click();
    await expect(page.getByTestId('wor-status-filter-8'), 'WLR-05: See all live picks Active').toHaveClass(/chip-active/);
  });

  test('WLR-06 header: Create workshop on its own, More holds the other five actions', async ({ page }) => {
    await loginAsWshopAdmin(page);
    await openList(page);
    const create = page.getByTestId('wor-route-6');
    await expect(create, 'WLR-06: Create workshop is a header button').toBeVisible();
    await expect(create).toContainText('Create workshop');
    const more = page.getByTestId('wor-actions-menu');
    await expect(more, 'WLR-06: the More button').toContainText('More');
    await expect(page.getByTestId('wor-open-popup-banner-dialog-1'), 'WLR-06: actions hidden until opened').toHaveCount(0);

    await more.click();
    const items = page.locator('.mat-mdc-menu-panel .mat-mdc-menu-item');
    await expect(items, 'WLR-06: five actions, no Create in the menu').toHaveText(
      [/Popup Banner/, /New Users/, /Referral Code/, /EiFlix Banner/, /Products/], { timeout: 15_000 });
    await expect(page.getByTestId('wor-open-popup-banner-dialog-1'), 'WLR-06: Popup Banner').toBeVisible();
    await expect(page.getByTestId('wor-open-new-users-tab-2'), 'WLR-06: New Users').toBeVisible();
    await expect(page.getByTestId('wor-open-refferalcode-dialog-3'), 'WLR-06: Referral Code').toBeVisible();
    await expect(page.getByTestId('wor-open-eiflix-banner-dialog-4'), 'WLR-06: EiFlix Banner').toBeVisible();
    await expect(page.getByTestId('wor-route-to-products-5'), 'WLR-06: Products').toBeVisible();
    await page.keyboard.press('Escape');

    const [editor] = await Promise.all([page.context().waitForEvent('page'), create.click()]);
    await expect(editor, 'WLR-06: Create workshop opens the workshop editor').toHaveURL(/\/workshopconfig\/[^/]+$/, { timeout: 30_000 });
    await editor.close();
  });

  test('WLR-07 Live now ⋯ → Mark completed writes workshopcompleted and its date, after the confirm', async ({ page }) => {
    const before: any = await getDoc('workshopconfiguration', M.ids.PLAIN);
    expect(before?.workshopcompleted, 'WLR-07 precondition: PLAIN is not completed').toBe(false);
    const t0 = Date.now();
    try {
      await loginAsWshopAdmin(page);
      await openList(page);
      const c = page.getByTestId('wor-spot-card').filter({ has: page.getByTestId('wor-spot-title').getByText(M.titles.PLAIN, { exact: true }) });
      await expect(c, 'WLR-07: PLAIN is in Live now').toHaveCount(1, { timeout: 30_000 });
      await c.getByTestId('wor-spot-more').click();
      const complete = page.getByTestId('wor-menu-complete');
      await expect(complete).toContainText('Mark completed…');
      page.once('dialog', d => d.accept());
      await complete.click();
      const after: any = await pollUntil(() => getDoc('workshopconfiguration', M.ids.PLAIN), (d: any) => d?.workshopcompleted === true,
        { label: 'WLR-07: workshopcompleted → true', timeoutMs: 30_000 });
      const at = toMs(after.workshopcompletedat);
      expect(at, 'WLR-07: the completion date is stamped').not.toBeNull();
      expect(at!, 'WLR-07: ...by the server, now').toBeGreaterThanOrEqual(t0 - 60_000);
      await expect(c, 'WLR-07: completed → no longer in Live now').toHaveCount(0, { timeout: 15_000 });
      await page.getByTestId('wor-status-filter-10').click();
      await expect(row(page, M.titles.PLAIN), 'WLR-07: ...but listed under Completed').toHaveCount(1, { timeout: 15_000 });
    } finally {
      await resetWorkshopNotCompleted(M.ids.PLAIN);
    }
  });

  test('WLR-08 search narrows by title; nothing matching says so, and "Clear and show all" resets', async ({ page }) => {
    const total = (await workshops()).length;
    await loginAsWshopAdmin(page);
    await openList(page);
    await page.getByTestId('wor-status-filter-7').click();
    const search = page.getByTestId('wor-search');
    await search.fill(`closeout overdue ${RUN}`);
    await expect.poll(() => rowTitles(page), { message: 'WLR-08: every word, any order', timeout: 15_000 }).toEqual([M.titles.ENDED]);

    await search.fill('zzz-no-workshop-has-this');
    await expect(page.getByTestId('wor-empty'), 'WLR-08: nothing matches').toContainText('No workshops match “zzz-no-workshop-has-this”');
    await expect(rows(page)).toHaveCount(0);
    await page.getByTestId('wor-empty-show-all').click();
    await expect(search, 'WLR-08: the search is cleared').toHaveValue('');
    await expect(page.getByTestId('wor-status-filter-7'), 'WLR-08: ...on All').toHaveClass(/chip-active/);
    await expect(rows(page), 'WLR-08: ...every workshop back').toHaveCount(total);
  });
});
