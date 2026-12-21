// communication-widget.spec.ts — "Communication" in the app bar's gear menu (starlabs-angular 2026-12-21; approved mockup
// specs/journals/2026-12-21-communication-calendar/mockup-widget.html): a floating window with one day of the Communication
// Calendar, to copy from while a dialog such as Send a notification is open. Read only.
//
//   CMW-01  The menu item opens today: by time (none = last), names, line breaks, notes; a Copy button for a name only where
//           the admin gave one. Tomorrow's text is not there. NEGATIVE CONTROL: someone who can't open the Communication
//           Calendar does not get the menu item.
//   CMW-02  Over Send a notification: Copy a name → paste into Title, Copy a text → paste into Message (line breaks kept).
//           Escape in the widget makes it small and leaves the dialog open; it opens again from its small button. It stays
//           when the dialog closes and on another screen, and is gone after the X.
//   CMW-03  The date: day after, day before, typed, back to Today; a day without anything says so.
//   CMW-04  Another admin changes and adds a message while it is open → the widget shows it by itself. It writes nothing.
//   CMW-05  Offline it says the day could not be loaded, never that it is empty; back online it loads by itself.
//   CMW-06  It is moved by its title and can't be pulled out of the window.
//
// Hooks: `cmw` (communication-calendar/communication-widget), `app` (app.component.html: the gear and the menu item); `ahn`
// and `new` only to open the Send a notification dialog. A file of its own: the hub-ahead guard skips it on app branches
// without the widget.
import { test, expect, Page, Locator } from '@playwright/test';
import { installWshopStubs, loginAsWshopAdmin, loginAsWshopParticipant, wsAddNames } from './support/wshop';
import { clearCmc, cmcBlockBehind, cmcBlocks, cmcCat, cmcMsg, cmcNear, seedCmc } from './support/communication-calendar';
import { attachConsoleGuard, assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';

const T = { NAME: 'Evening reminder', NAMED: 'Ten minutes today', PLAIN: 'You are almost there\nOpen the app', LATE: 'See you tomorrow', NOTES: 'Ask the team first', TOMORROW: 'Doors are open' };
const item = (page: Page, category: string): Locator => page.getByTestId('cmw-item').filter({ hasText: category });

/** `Mon, 21 Dec 2026` */
function dayText(key: string): string {
  const d = new Date(`${key}T00:00:00Z`);
  const part = (o: Intl.DateTimeFormatOptions) => d.toLocaleDateString('en-US', { ...o, timeZone: 'UTC' });
  return `${part({ weekday: 'short' })}, ${d.getUTCDate()} ${part({ month: 'short' })} ${d.getUTCFullYear()}`;
}

test.describe('Communication widget (app bar)', () => {
  let guard: ConsoleGuard;
  let TODAY = '';

  async function seedToday(page: Page): Promise<void> {
    TODAY = await page.evaluate(() => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10); });
    await seedCmc(TODAY, { categories: true });
    await Promise.all([                                                                    // written out of order on purpose
      cmcBlockBehind(TODAY, cmcCat.E.id, 'none', { notes: T.NOTES, messages: [] }),
      cmcBlockBehind(TODAY, cmcCat.W.id, 'late', { time: '18:05', messages: [cmcMsg(T.LATE)] }),
      cmcBlockBehind(TODAY, cmcCat.N.id, 'early', { time: '09:30', messages: [cmcMsg(T.NAMED, T.NAME), cmcMsg(T.PLAIN)] }),
      cmcBlockBehind(cmcNear(TODAY, 1), cmcCat.C.id, 'next', { time: '10:00', messages: [cmcMsg(T.TOMORROW)] }),
    ]);
  }
  async function openWidget(page: Page): Promise<void> {
    await page.getByTestId('app-user-menu').click();
    await page.getByTestId('app-communication').click();
    await expect(page.getByTestId('cmw-panel')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('cmw-loading')).toHaveCount(0, { timeout: 60_000 });
    await expect(page.getByTestId('cmw-item')).toHaveCount(3);
  }

  test.beforeEach(async ({ page }) => {
    guard = attachConsoleGuard(page);
    await installWshopStubs(page);
  });
  test.afterEach(async ({ page }) => {
    await page.context().setOffline(false).catch(() => undefined);
    await clearCmc();
    assertNoFatal(guard, 'Communication widget: no fatal console errors / pageerrors');
  });

  test('CMW-01 The menu item opens today\'s communication; it is only there for who can open the calendar', async ({ page }) => {
    await seedToday(page);
    await loginAsWshopAdmin(page);
    await openWidget(page);
    await expect(page.getByTestId('cmw-day')).toHaveText(dayText(TODAY));
    await expect(page.getByTestId('cmw-today-tag')).toBeVisible();
    await expect(page.getByTestId('cmw-time'), 'CMW-01: by time, none last').toHaveText(['9:30 AM', '6:05 PM', 'No time']);
    await expect(page.getByTestId('cmw-list'), 'CMW-01: only this day').not.toContainText(T.TOMORROW);

    const early = item(page, cmcCat.N.name);
    await expect(early.getByTestId('cmw-message').nth(0)).toContainText(T.NAME);
    await expect(early.getByTestId('cmw-message').nth(1), 'CMW-01: nobody named it').toContainText('Message 2');
    await expect(early.getByTestId('cmw-copy-name'), 'CMW-01: only a given name can be copied').toHaveCount(1);
    await expect(early.getByTestId('cmw-copy-text')).toHaveCount(2);
    expect(await early.getByTestId('cmw-text').nth(1).innerText(), 'CMW-01: line breaks are shown').toBe(T.PLAIN);
    await expect(item(page, cmcCat.E.name).getByTestId('cmw-notes')).toContainText(T.NOTES);
    await expect(page.getByTestId('cmw-calendar'), 'CMW-01: a new tab, so an open dialog is not lost').toHaveAttribute('target', '_blank');
    await expect(page.getByTestId('cmw-calendar')).toHaveAttribute('href', '/communicationcalendar');
  });

  test('CMW-01b Someone who can\'t open the calendar does not get the menu item', async ({ page }) => {
    await loginAsWshopParticipant(page);
    await expect(page.locator('a.categorybox').filter({ hasText: /communication calendar/i }), 'the screens list is loaded').toHaveCount(1, { timeout: 60_000 });
    await page.getByTestId('app-user-menu').click();
    await expect(page.getByRole('menuitem', { name: 'Logout' })).toBeVisible();
    await expect(page.getByTestId('app-communication')).toHaveCount(0);
  });

  test('CMW-02 It stays on top of Send a notification: copy here, paste there', async ({ page }) => {
    await seedToday(page);
    await loginAsWshopAdmin(page);
    await page.goto('/newusersprofile', { waitUntil: 'domcontentloaded' });
    const row = page.locator('table.users-table tr.mat-mdc-row, table.users-table tr[mat-row]').filter({ hasText: wsAddNames.nuAlpha });
    await expect(row).toHaveCount(1, { timeout: 60_000 });
    await openWidget(page);
    await page.getByTestId('cmw-small').click();                                            // out of the way of the screen's buttons
    await expect(page.getByTestId('cmw-count')).toHaveText('3');
    await row.getByTestId('new-change-selection-24').locator('input').click();
    await page.getByTestId('new-toggle-comm-31').click();
    await page.getByTestId('new-send-notificationin-breakthrough-34').click();
    await expect(page.getByTestId('ahn-title'), 'the Notification dialog opens').toBeVisible({ timeout: 30_000 });

    await page.getByTestId('cmw-pill').click();
    const early = item(page, cmcCat.N.name);
    await early.getByTestId('cmw-copy-name').click();                                       // a real click: the widget is above the dialog
    await expect(early.getByTestId('cmw-copy-name')).toContainText('Copied');
    await page.getByTestId('ahn-title').click();
    await page.keyboard.press('ControlOrMeta+V');
    await expect(page.getByTestId('ahn-title')).toHaveValue(T.NAME);
    await early.getByTestId('cmw-copy-text').nth(1).click();
    await page.getByTestId('ahn-message').click();
    await page.keyboard.press('ControlOrMeta+V');
    await expect(page.getByTestId('ahn-message'), 'CMW-02: with its line break').toHaveValue(T.PLAIN);

    await page.getByTestId('cmw-next').focus();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('cmw-pill'), 'CMW-02: Escape makes the widget small').toBeVisible();
    await expect(page.getByTestId('ahn-title'), 'CMW-02: the dialog and what was typed stay').toHaveValue(T.NAME);
    await page.getByTestId('cmw-pill').click();
    await expect(page.getByTestId('cmw-item')).toHaveCount(3);

    await page.getByTestId('cmw-small').click();                                            // it covers the dialog's X here
    await page.getByTestId('ahn-close').click();
    await expect(page.getByTestId('ahn-title')).toHaveCount(0);
    await page.getByTestId('cmw-pill').click();
    await expect(page.getByTestId('cmw-panel')).toBeVisible();
    await page.getByRole('link', { name: 'STARLABS', exact: true }).click();
    await page.waitForURL('**/EISDashboard');
    await expect(page.getByTestId('cmw-item'), 'CMW-02: still there on another screen').toHaveCount(3);
    await page.getByTestId('cmw-close').click();
    await expect(page.getByTestId('cmw-panel')).toHaveCount(0);
  });

  test('CMW-03 The date can be changed', async ({ page }) => {
    await seedToday(page);
    await loginAsWshopAdmin(page);
    await openWidget(page);
    await expect(page.getByTestId('cmw-today'), 'CMW-03: already on today').toHaveCount(0);

    await page.getByTestId('cmw-next').click();
    await expect(page.getByTestId('cmw-day')).toHaveText(dayText(cmcNear(TODAY, 1)));
    await expect(page.getByTestId('cmw-text')).toHaveText([T.TOMORROW], { timeout: 30_000 });
    await expect(page.getByTestId('cmw-today-tag')).toHaveCount(0);

    await page.getByTestId('cmw-today').click();
    await expect(page.getByTestId('cmw-day')).toHaveText(dayText(TODAY));
    await page.getByTestId('cmw-prev').click();
    await expect(page.getByTestId('cmw-day')).toHaveText(dayText(cmcNear(TODAY, -1)));
    await expect(page.getByTestId('cmw-empty')).toHaveText('Nothing is saved for this day.', { timeout: 30_000 });

    await page.getByTestId('cmw-date').fill(cmcNear(TODAY, 1));
    await page.getByTestId('cmw-date').blur();
    await expect(page.getByTestId('cmw-text'), 'CMW-03: a typed date').toHaveText([T.TOMORROW], { timeout: 30_000 });
  });

  test('CMW-04 What another admin changes shows by itself; the widget writes nothing', async ({ page }) => {
    await seedToday(page);
    await loginAsWshopAdmin(page);
    const before = await cmcBlocks(TODAY);
    await openWidget(page);
    await item(page, cmcCat.W.name).getByTestId('cmw-copy-text').click();
    await page.getByTestId('cmw-small').click();
    await page.getByTestId('cmw-pill').click();
    expect(await cmcBlocks(TODAY), 'CMW-04: nothing was written').toEqual(before);

    await cmcBlockBehind(TODAY, cmcCat.W.id, 'late', { time: '18:05', messages: [cmcMsg('Changed meanwhile')] });
    await expect(item(page, cmcCat.W.name).getByTestId('cmw-text')).toHaveText('Changed meanwhile', { timeout: 30_000 });
    await expect(page.getByTestId('cmw-list')).not.toContainText(T.LATE);
    await cmcBlockBehind(TODAY, cmcCat.C.id, 'new', { time: '12:00', messages: [cmcMsg('Just added')] });
    await expect(page.getByTestId('cmw-time')).toHaveText(['9:30 AM', '12:00 PM', '6:05 PM', 'No time'], { timeout: 30_000 });
  });

  test('CMW-05 Offline: it says it could not load, and loads when the connection is back', async ({ page }) => {
    await seedToday(page);
    await loginAsWshopAdmin(page);
    await openWidget(page);
    await page.context().setOffline(true);
    await page.getByTestId('cmw-next').click();
    await expect(page.getByTestId('cmw-error'), 'CMW-05: not "Nothing is saved"').toContainText('Could not load this day.', { timeout: 60_000 });
    await expect(page.getByTestId('cmw-empty')).toHaveCount(0);
    await page.getByTestId('cmw-retry').click();
    await expect(page.getByTestId('cmw-error')).toBeVisible({ timeout: 60_000 });
    await page.context().setOffline(false);
    await expect(page.getByTestId('cmw-text')).toHaveText([T.TOMORROW], { timeout: 90_000 });
  });

  test('CMW-06 It can be moved, and not out of the window', async ({ page }) => {
    await seedToday(page);
    await loginAsWshopAdmin(page);
    await openWidget(page);
    const panel = page.getByTestId('cmw-panel');
    const drag = async (dx: number, dy: number) => {
      const h = (await page.getByTestId('cmw-handle').boundingBox())!;
      await page.mouse.move(h.x + 60, h.y + 20);
      await page.mouse.down();
      await page.mouse.move(h.x + 60 + dx / 2, h.y + 20 + dy / 2, { steps: 5 });
      await page.mouse.move(h.x + 60 + dx, h.y + 20 + dy, { steps: 5 });
      await page.mouse.up();
    };
    const start = (await panel.boundingBox())!;
    await drag(-300, 0);
    await expect.poll(async () => Math.round((await panel.boundingBox())!.x), { message: 'CMW-06: it follows the mouse' }).toBe(Math.round(start.x - 300));
    await drag(-5000, -5000);
    await expect.poll(async () => { const b = (await panel.boundingBox())!; return [Math.round(b.x) + 0, Math.round(b.y) + 0]; }, { message: 'CMW-06: it stops at the edge' }).toEqual([0, 0]);
    await expect(page.getByTestId('cmw-item')).toHaveCount(3);
  });
});
