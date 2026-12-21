// communication-calendar.spec.ts — StarLabs "Communication Calendar" (/communicationcalendar, starlabs-angular 2026-12-21;
// plan specs/plans/2026-12-21-communication-calendar.md, approved mockup specs/journals/2026-12-21-communication-calendar/).
// A month calendar that STORES messages per day and category (nothing is sent): workshopcommunicationcalendar, one doc per
// block { date, category: <id>, time: 'HH:MM' | '', messages: [{ title, text }], notes, order }; a category may repeat in a day; the categories are classify/communicationcategories [{ id, name }].
//
//   CMC-01  The month: a day lists its categories in LIST order (not write order) with the first line of the first
//           message, a count when there is more than one, "+1 more" past three; a category that is gone reads "Removed
//           category". NEGATIVE CONTROLS: a doc with no messages leaves its day empty; another month's doc is not shown.
//   CMC-02  Add on an empty day: the dialog is 95% of the window; Save is off until something is written; two categories,
//           two messages, a blank box → exactly two docs (blank dropped, createdat + updatedat); the day shows them.
//   CMC-03  Edit: a changed message, one more, a category removed → only those docs change (an untouched one keeps its last
//           write, an unmanaged field survives). Cancel writes nothing; the X asks first when something was typed.
//   CMC-04  Another admin changes the day while it is open → "Not saved", their text stays, ours is still on screen; opened
//           again it shows theirs.
//   CMC-05  Categories: a rename keeps the id (the day docs are not touched, the calendar shows the new name), an added one
//           gets its own id, another admin's addition and an unknown field survive; the same name twice → Save off.
//   CMC-06  A category with messages can't be removed (it comes back, nothing written); an unused one can.
//   CMC-07  First run (no categories doc): Notification, Wati, Email; opening writes nothing, the first saved day stores the
//           list with its ids.
//   CMC-08  The month can't be read → "Could not load the calendar", days switched off; Try again recovers.
//   CMC-09  A message's name: "Message 1" is a field — click, type your own words, saved with the message (the text is not
//           touched) and there when the day is opened again. Left blank → "Message N" and no name stored; a name alone is
//           kept. NEGATIVE CONTROL: clicking into a name and leaving it is nothing to save.
//   CMC-10  The same category several times in a day, each with its own time: listed by time (none = last), one doc each; a
//           category stays on offer; another admin's block added meanwhile is kept; removing one removes only its doc.
//   CMC-11  Time and notes of a block: Notes is its last field; both are stored and there again; notes alone keep the block
//           (the month shows them); everything cleared removes its doc. A half-typed time stops the save.
//   CMC-12  A day with something in it opens on View (nothing to type in, no Save): by time, names as headings, line breaks
//           kept, notes beside. An empty day opens on Edit. Edit → View shows the unsaved text with Save on offer; a
//           half-typed time keeps the Edit tab.
//   CMC-13  The workshop of a block: chosen after Time by typing part of its title; its id is stored, the month and View show the
//           title. Escape in the list closes only the list. NEGATIVE CONTROLS: a workshop alone is nothing to save; one that
//           no longer exists reads "Removed workshop" and is not lost by editing something else.
//   CMC-14  The workshop filter: the month lists only that workshop's blocks ("No workshop": only those without one); View
//           starts with them and "Show N more" has the rest; Edit has the whole day; a new block starts with that workshop.
//   CMC-15  The workshops can't be read → the dropdown says so with Try again; days can still be written.
//   CMC-16  The database rules refuse a change (production, 2026-12-21: new blocks yes, changes no) → it says that, not "try
//           again"; nothing typed is lost and it saves once the rules allow it. The same for the categories.
//   CMC-17  Three workshops with one title: newest first, told apart by the start date; chosen with the keys; taken off
//           again. NEGATIVE CONTROL: the day's other blocks are not written.
//   CMC-18  On a phone: a dot per block, nothing wider than the screen, and a block can be written with its workshop.
//   CMC-19  Someone without access is told so and does not get the screen.
//   CMC-20  A category someone removed while the day is open: a new block of it is refused, not stored without a category.
//   CMC-21  Typing before the day's own read is back: the late answer does not replace what was typed.
//
// Hooks: `cpk` is the dropdown itself (communication-picker), found through the hook of the field it stands in.
// Hooks: prefix `cmc` (communication-calendar.component.html) — all new with this screen, so the hub-ahead guard
// (scripts/readiness/landed-specs.cjs) skips this file on app branches without it.
import { test, expect, Page, Locator, Route } from '@playwright/test';
import { installWshopStubs, loginAsWshopAdmin, loginAsWshopParticipant, wsIds } from './support/wshop';
import { withClientRule } from './support/firestore-rules';
import {
  cmcAddCategoryBehind, cmcBlockBehind, cmcBlocks, cmcCat, cmcCategories, cmcDay, cmcDayNo, cmcKey, cmcMsg, cmcRemoveCategoryBehind, cmcSetBehind, cmcSetWorkshop, cmcText, cmcTwin, cmcWs, clearCmc, clearCmcTwins, seedCmc, seedCmcTwins,
} from './support/communication-calendar';
import { attachConsoleGuard, assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';

const isTs = (v: any) => !!v && typeof v.toDate === 'function';
const cell = (page: Page, key: string): Locator => page.getByTestId('cmc-day').and(page.locator(`[data-day="${key}"]`));
const section = (page: Page, name: string): Locator => page.getByTestId('cmc-section').filter({ has: page.getByTestId('cmc-section-name').getByText(name, { exact: true }) });
const addButton = (page: Page, name: string): Locator => page.getByTestId('cmc-section-add').filter({ hasText: name });

/** Opens a day; the cases that write go on to its Edit tab (a day with something in it opens on View). */
async function openDay(page: Page, key: string, tab: 'edit' | 'asOpened' = 'edit'): Promise<void> {
  await cell(page, key).click();
  await expect(page.getByTestId('cmc-editor')).toBeVisible();
  await expect(page.getByTestId('cmc-editor-title')).toContainText(new RegExp(`, ${+key.slice(8)} \\w{3} ${key.slice(0, 4)}$`));
  if (tab === 'edit') {
    await page.getByTestId('cmc-tab-edit').click();
    await expect(page.getByTestId('cmc-tab-edit')).toHaveAttribute('aria-selected', 'true');
  }
}
/** Opens the dropdown in `field`, types, and picks the one row with that name. */
async function pick(page: Page, field: Locator, name: string, find = ''): Promise<void> {
  await field.getByTestId('cpk-open').click();
  if (find) await page.getByTestId('cpk-search').fill(find);
  await page.getByTestId('cpk-option').filter({ has: page.getByText(name, { exact: true }) }).click();   // exact: "Inactive …" contains "active …"
  await expect(page.getByTestId('cpk-panel')).toHaveCount(0);
  await expect(field.getByTestId('cpk-open')).toContainText(name);
}
async function save(page: Page): Promise<void> {
  await page.getByTestId('cmc-save').click();
  await expect(page.getByTestId('cmc-editor'), 'the dialog closes after the write').toHaveCount(0, { timeout: 30_000 });
}

test.describe('Communication Calendar (/communicationcalendar)', () => {
  let guard: ConsoleGuard;
  let expected: RegExp[] = [];
  let TODAY = '';
  const D = (k: keyof typeof cmcDayNo) => cmcKey(TODAY, cmcDayNo[k]);

  /** Seeds, opens the screen and steps to next month, where the world is. */
  async function open(page: Page, opts = { categories: true }): Promise<void> {
    TODAY = await page.evaluate(() => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10); });
    await seedCmc(TODAY, opts);
    await loginAsWshopAdmin(page);
    await page.goto('/communicationcalendar', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('cmc-page'), 'the screen opens for someone the route config allows').toBeVisible({ timeout: 60_000 });
    await ready(page);
    await nextMonth(page);
  }
  async function ready(page: Page): Promise<void> {
    await expect(page.getByTestId('cmc-loading')).toHaveCount(0, { timeout: 60_000 });
    await expect(page.getByTestId('cmc-load-error')).toHaveCount(0);
  }
  async function nextMonth(page: Page): Promise<void> {
    await page.getByTestId('cmc-month-next').click();
    await expect(cell(page, D('FULL')), 'next month is on screen').toBeEnabled({ timeout: 60_000 });
  }

  test.beforeEach(async ({ page }) => {
    guard = attachConsoleGuard(page);
    expected = [];
    await installWshopStubs(page);
  });
  test.afterEach(async ({ page }) => {
    await page.context().setOffline(false).catch(() => undefined);
    await clearCmc();
    assertNoFatal(guard, 'Communication Calendar: no fatal console errors / pageerrors', expected);
  });

  test('CMC-01 The month lists each day\'s categories in list order, with counts and "+N more"', async ({ page }) => {
    await open(page);
    const title = new Date(`${D('FULL')}T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    await expect(page.getByTestId('cmc-month')).toHaveText(title);
    const items = cell(page, D('FULL')).getByTestId('cmc-day-item');
    await expect(items, 'CMC-01: three of the four are listed').toHaveCount(3);
    await expect(items.nth(0)).toContainText(cmcCat.N.name);
    await expect(items.nth(0)).toContainText(cmcText.N1);
    await expect(items.nth(0).getByTestId('cmc-day-count'), 'CMC-01: two messages').toHaveText('2');
    await expect(items.nth(1)).toContainText(cmcCat.W.name);
    await expect(items.nth(1), 'CMC-01: only the first line').not.toContainText('Start here');
    await expect(items.nth(1).getByTestId('cmc-day-count'), 'CMC-01: no count for one message').toHaveCount(0);
    await expect(items.nth(2)).toContainText('Subject: Open now');
    await expect(cell(page, D('FULL')).getByTestId('cmc-day-more')).toHaveText('+1 more');

    await expect(cell(page, D('ONE')).getByTestId('cmc-day-item')).toHaveCount(1);
    await expect(cell(page, D('ONE')).getByTestId('cmc-day-more')).toHaveCount(0);
    await expect(cell(page, D('RETIRED')).getByTestId('cmc-day-item')).toContainText('Removed category');
    await expect(cell(page, D('BLANK')).getByTestId('cmc-day-item'), 'CMC-01: a doc with no messages is not a message').toHaveCount(0);
    await expect(page.getByTestId('cmc-calendar'), 'CMC-01: another month\'s message is not here').not.toContainText(cmcText.OTHER);

    await page.getByTestId('cmc-month-next').click();
    await expect(cell(page, cmcKey(TODAY, 5, 2)).getByTestId('cmc-day-item'), 'CMC-01: … it is in its own month').toContainText(cmcText.OTHER, { timeout: 60_000 });
    await page.getByTestId('cmc-today').click();
    await expect(cell(page, TODAY), 'CMC-01: Today goes back to this month').toContainText('Today');
  });

  test('CMC-02 Adds two categories to an empty day: exactly two docs, blank boxes dropped', async ({ page }) => {
    await open(page);
    const day = D('EMPTY');
    await openDay(page, day);
    const share = (await page.getByTestId('cmc-editor').boundingBox())!.width / (await page.evaluate(() => window.innerWidth));
    expect(share, 'CMC-02: the dialog is 95% of the window').toBeGreaterThan(0.94);
    expect(share).toBeLessThan(0.96);
    await expect(page.getByTestId('cmc-save'), 'CMC-02: nothing to save yet').toBeDisabled();

    await addButton(page, cmcCat.N.name).click();
    const n = section(page, cmcCat.N.name);
    await expect(n.getByTestId('cmc-message'), 'CMC-02: its first box is ready to type in').toBeFocused();
    await expect(page.getByTestId('cmc-save'), 'CMC-02: an empty box is nothing to save').toBeDisabled();
    await n.getByTestId('cmc-message').fill('  First one  ');
    await n.getByTestId('cmc-message-add').click();
    await n.getByTestId('cmc-message').nth(1).fill('Second\nwith two lines');
    await n.getByTestId('cmc-message-add').click();                                  // stays blank
    await addButton(page, cmcCat.E.name).click();
    await section(page, cmcCat.E.name).getByTestId('cmc-message').fill('Subject: hello');
    await save(page);

    const stored = await cmcDay(day);
    expect(Object.keys(stored).sort(), 'CMC-02: one doc per category').toEqual([cmcCat.E.id, cmcCat.N.id].sort());
    const { createdat, updatedat, ...doc } = stored[cmcCat.N.id].data;
    expect(doc).toEqual({
      id: expect.stringMatching(/^[A-Za-z0-9]{20}$/), date: day, category: cmcCat.N.id, order: 0, time: '', notes: '', workshopid: '',
      messages: [cmcMsg('First one'), cmcMsg('Second\nwith two lines')],
    });
    expect(isTs(createdat) && isTs(updatedat), 'CMC-02: both times are set').toBe(true);
    expect(stored[cmcCat.E.id].data.messages).toEqual([cmcMsg('Subject: hello')]);
    await expect(cell(page, day).getByTestId('cmc-day-item')).toHaveCount(2);
    await expect(cell(page, day).getByTestId('cmc-day-count')).toHaveText('2');
  });

  test('CMC-03 Edits a day: only the changed docs are written; Cancel and the X lose nothing by accident', async ({ page }) => {
    await open(page);
    const day = D('FULL');
    const was = await cmcDay(day);

    // Cancel: nothing written.
    await openDay(page, day);
    await section(page, cmcCat.W.name).getByTestId('cmc-message').fill('thrown away');
    // The X asks first; "no" keeps the dialog and the text.
    page.once('dialog', d => { expect(d.message()).toBe('Close without saving?'); void d.dismiss(); });
    await page.getByTestId('cmc-close').click();
    await expect(section(page, cmcCat.W.name).getByTestId('cmc-message')).toHaveValue('thrown away');
    await page.getByTestId('cmc-cancel').click();
    await expect(page.getByTestId('cmc-editor')).toHaveCount(0);
    expect(await cmcDay(day), 'CMC-03: Cancel wrote nothing').toEqual(was);

    await openDay(page, day);
    await expect(section(page, cmcCat.W.name).getByTestId('cmc-message'), 'CMC-03: the stored text is back').toHaveValue(cmcText.W);
    await section(page, cmcCat.N.name).getByTestId('cmc-message-remove').first().click();
    await section(page, cmcCat.W.name).getByTestId('cmc-message-add').click();
    await section(page, cmcCat.W.name).getByTestId('cmc-message').nth(1).fill('And one more');
    await section(page, cmcCat.C.name).getByTestId('cmc-section-remove').click();
    await save(page);

    const now = await cmcDay(day);
    expect(now[cmcCat.N.id].data.messages, 'CMC-03: the first message is gone, the second kept its name').toEqual([cmcMsg(cmcText.N2, cmcText.N2NAME)]);
    expect(now[cmcCat.W.id].data.messages).toEqual([cmcMsg(cmcText.W), cmcMsg('And one more')]);
    expect(now[cmcCat.C.id], 'CMC-03: the removed category\'s doc is gone').toBeUndefined();
    expect(now[cmcCat.E.id].at, 'CMC-03: the untouched category was not written').toBe(was[cmcCat.E.id].at);
    await expect(cell(page, day).getByTestId('cmc-day-more')).toHaveCount(0);

    await openDay(page, D('ONE'));
    await section(page, cmcCat.W.name).getByTestId('cmc-message').fill('Changed');
    await save(page);
    const one = (await cmcDay(D('ONE')))[cmcCat.W.id].data;
    expect([one.messages, one.legacyfield], 'CMC-03: a field this screen does not manage survives').toEqual([[cmcMsg('Changed')], 'keep']);
  });

  test('CMC-04 A day someone else changed meanwhile is not overwritten', async ({ page }) => {
    await open(page);
    const day = D('ONE');
    await openDay(page, day);
    const box = section(page, cmcCat.W.name).getByTestId('cmc-message');
    await box.fill('Mine');
    await cmcSetBehind(day, cmcCat.W.id, [cmcMsg('Theirs')]);
    await page.getByTestId('cmc-save').click();
    await expect(page.getByText('Not saved. Someone else changed this day.')).toBeVisible({ timeout: 30_000 });
    await expect(box, 'CMC-04: the typed text is still there to copy').toHaveValue('Mine');
    expect((await cmcDay(day))[cmcCat.W.id].data.messages, 'CMC-04: their text stays').toEqual([cmcMsg('Theirs')]);
    await page.getByTestId('cmc-cancel').click();
    await expect(cell(page, day)).toContainText('Theirs', { timeout: 30_000 });
    await openDay(page, day);
    await expect(box).toHaveValue('Theirs');
  });

  test('CMC-05 Categories: a rename keeps its id, an added one gets its own, nobody else\'s change is lost', async ({ page }) => {
    await open(page);
    const was = await cmcDay(D('FULL'));
    await page.getByTestId('cmc-categories').click();
    await expect(page.getByTestId('cmc-cats')).toBeVisible();
    const names = page.getByTestId('cmc-cat-name');
    await expect(names).toHaveCount(4);
    await expect(page.getByTestId('cmc-cats-save')).toBeDisabled();

    await names.nth(1).fill(cmcCat.N.name.toUpperCase());
    await expect(page.getByTestId('cmc-cats-error'), 'CMC-05: the same name twice').toHaveText('Two categories have the same name.');
    await expect(page.getByTestId('cmc-cats-save')).toBeDisabled();
    await names.nth(1).fill('CMC WhatsApp');
    await page.getByTestId('cmc-cat-add').click();
    await expect(page.getByTestId('cmc-cats-save'), 'CMC-05: a name is needed').toBeDisabled();
    await names.nth(4).fill('CMC Brand New');
    await cmcAddCategoryBehind({ id: 'cmc_theirs', name: 'CMC Theirs' });
    await page.getByTestId('cmc-cats-save').click();
    await expect(page.getByTestId('cmc-cats')).toHaveCount(0, { timeout: 30_000 });

    const doc = (await cmcCategories())!;
    expect(doc.categories.slice(0, 5), 'CMC-05: same ids and order, only the name changed; their row stayed')
      .toEqual([{ ...cmcCat.N, note: 'keep me' }, { id: cmcCat.W.id, name: 'CMC WhatsApp' }, cmcCat.E, cmcCat.C, { id: 'cmc_theirs', name: 'CMC Theirs' }]);
    expect(doc.categories).toHaveLength(6);
    expect(doc.categories[5].name).toBe('CMC Brand New');
    expect(doc.categories[5].id, 'CMC-05: an id of its own').toMatch(/^[A-Za-z0-9]{20}$/);
    expect(doc.legacyfield).toBe('keep');
    await expect(cell(page, D('FULL')), 'CMC-05: the calendar shows the new name').toContainText('CMC WhatsApp');
    expect(await cmcDay(D('FULL')), 'CMC-05: no day was rewritten').toEqual(was);
  });

  test('CMC-06 A category with messages can\'t be removed; an unused one can', async ({ page }) => {
    await open(page);
    await cmcAddCategoryBehind({ id: 'cmc_spare', name: 'CMC Spare' });
    await page.getByTestId('cmc-today').click();                                     // reads the list again
    await ready(page);
    const names = page.getByTestId('cmc-cat-name');
    await page.getByTestId('cmc-categories').click();
    await expect(names).toHaveCount(5);
    const before = await cmcCategories();
    await page.getByTestId('cmc-cat-row').nth(1).getByTestId('cmc-cat-remove').click();
    await expect(names).toHaveCount(4);
    await page.getByTestId('cmc-cats-save').click();
    await expect(page.getByTestId('cmc-cats-error')).toHaveText(`${cmcCat.W.name} still has messages on some days, so it can't be removed.`, { timeout: 30_000 });
    await expect(names.nth(1), 'CMC-06: it is back in its place').toHaveValue(cmcCat.W.name);
    expect(await cmcCategories(), 'CMC-06: nothing was written').toEqual(before);

    await page.getByTestId('cmc-cat-row').nth(4).getByTestId('cmc-cat-remove').click();
    await page.getByTestId('cmc-cats-save').click();
    await expect(page.getByTestId('cmc-cats')).toHaveCount(0, { timeout: 30_000 });
    expect((await cmcCategories())!.categories.map((c: any) => c.id)).toEqual([cmcCat.N.id, cmcCat.W.id, cmcCat.E.id, cmcCat.C.id]);

    // Cancel and the X leave the list as it is.
    await page.getByTestId('cmc-categories').click();
    await names.first().fill('never saved');
    await page.getByTestId('cmc-cats-cancel').click();
    await page.getByTestId('cmc-categories').click();
    await expect(names.first()).toHaveValue(cmcCat.N.name);
    await page.getByTestId('cmc-cats-close').click();
    await expect(page.getByTestId('cmc-cats')).toHaveCount(0);
  });

  test('CMC-07 First run: the three starters; only the first save stores the list', async ({ page }) => {
    await open(page, { categories: false });
    await openDay(page, D('EMPTY'));
    await expect(page.getByTestId('cmc-section-add')).toHaveText([/Notification/, /Wati/, /Email/]);
    expect(await cmcCategories(), 'CMC-07: opening the screen writes nothing').toBeNull();
    await addButton(page, 'Wati').click();
    await page.getByTestId('cmc-message').fill('The very first');
    await save(page);
    expect((await cmcCategories())!.categories)
      .toEqual([{ id: 'notification', name: 'Notification' }, { id: 'wati', name: 'Wati' }, { id: 'email', name: 'Email' }]);
    expect((await cmcDay(D('EMPTY')))['wati'].data.messages).toEqual([cmcMsg('The very first')]);
  });

  test('CMC-09 A message is renamed by clicking its name; left blank it is "Message N" again', async ({ page }) => {
    await open(page);
    const day = D('FULL');
    await openDay(page, day);
    const n = section(page, cmcCat.N.name);
    const names = n.getByTestId('cmc-message-name');
    await expect(names.nth(0), 'CMC-09: not named yet').toHaveValue('Message 1');
    await expect(names.nth(1), 'CMC-09: the stored name').toHaveValue(cmcText.N2NAME);
    await expect(section(page, cmcCat.W.name).getByTestId('cmc-message-name'), 'CMC-09: no number for a single one').toHaveValue('Message');

    await names.nth(0).click();
    await names.nth(1).click();
    await expect(page.getByTestId('cmc-save'), 'CMC-09: only looking is nothing to save').toBeDisabled();

    await names.nth(0).click();
    await page.keyboard.type('Morning push');                                        // replaces "Message 1" as a whole
    await expect(names.nth(0)).toHaveValue('Morning push');
    await page.keyboard.press('Enter');
    await expect(n.getByTestId('cmc-message').nth(0), 'CMC-09: Enter goes on to the text').toBeFocused();
    await expect(n.getByTestId('cmc-message').nth(0), 'CMC-09: … and adds no line to it').toHaveValue(cmcText.N1);
    await names.nth(1).fill('');
    await names.nth(1).blur();
    await expect(names.nth(1), 'CMC-09: left blank → the default is back').toHaveValue('Message 2');
    await n.getByTestId('cmc-message-add').click();
    await names.nth(2).fill('  To be written  ');                                    // a name, no text yet
    await save(page);

    expect((await cmcDay(day))[cmcCat.N.id].data.messages)
      .toEqual([cmcMsg(cmcText.N1, 'Morning push'), cmcMsg(cmcText.N2), cmcMsg('', 'To be written')]);
    await openDay(page, day);
    await expect(names.nth(0), 'CMC-09: the name is there again').toHaveValue('Morning push');
    await expect(names.nth(1)).toHaveValue('Message 2');
    await expect(names.nth(2)).toHaveValue('To be written');
    await expect(n.getByTestId('cmc-message').nth(0), 'CMC-09: the text was not touched').toHaveValue(cmcText.N1);
  });

  test('CMC-10 The same category several times in a day, each with its own time and doc', async ({ page }) => {
    await open(page);
    const day = D('REPEAT');
    const items = cell(page, day).getByTestId('cmc-day-item');
    await expect(items).toHaveCount(3);
    await expect(items.nth(0), 'CMC-10: by time, not as written').toContainText(cmcText.AM);
    await expect(items.nth(0).getByTestId('cmc-day-time')).toHaveText('9:30 AM');
    await expect(items.nth(1)).toContainText(cmcText.PM);
    await expect(items.nth(1).getByTestId('cmc-day-time')).toHaveText('6:05 PM');
    await expect(items.nth(2), 'CMC-10: without a time: last').toContainText(cmcText.NOTIME);
    await expect(items.nth(2).getByTestId('cmc-day-time')).toHaveCount(0);

    const was = await cmcBlocks(day);
    await openDay(page, day);
    const wati = section(page, cmcCat.W.name);
    await expect(wati).toHaveCount(2);
    await addButton(page, cmcCat.W.name).click();
    await expect(addButton(page, cmcCat.W.name), 'CMC-10: still on offer').toHaveCount(1);
    await expect(wati).toHaveCount(3);
    await wati.nth(2).getByTestId('cmc-message').fill('Noon one');
    await wati.nth(2).getByTestId('cmc-time').fill('12:00');
    await cmcBlockBehind(day, cmcCat.W.id, 'theirs', { time: '15:00', messages: [cmcMsg('Theirs')] });
    await save(page);

    let now = await cmcBlocks(day);
    expect(now.map(b => [b.data.time, b.data.messages[0].text]), 'CMC-10: one doc each, theirs is kept')
      .toEqual([['09:30', cmcText.AM], ['12:00', 'Noon one'], ['15:00', 'Theirs'], ['18:05', cmcText.PM], [undefined, cmcText.NOTIME]]);
    expect([now[1].data.category, now[1].data.order], 'CMC-10: after the two that were there').toEqual([cmcCat.W.id, 2]);
    expect(was.every(b => now.find(n => n.id === b.id)?.at === b.at), 'CMC-10: the others were not written').toBe(true);
    await expect(cell(page, day).getByTestId('cmc-day-more')).toHaveText('+2 more', { timeout: 30_000 });

    await openDay(page, day);
    await expect(wati).toHaveCount(4);
    await expect(wati.nth(1).getByTestId('cmc-time')).toHaveValue('12:00');
    await wati.nth(1).getByTestId('cmc-section-remove').click();
    await expect(wati).toHaveCount(3);
    await save(page);
    now = await cmcBlocks(day);
    expect(now.map(b => b.data.time), 'CMC-10: only that one is gone').toEqual(['09:30', '15:00', '18:05', undefined]);
  });

  test('CMC-11 Time and notes are stored with their block; notes alone keep it, nothing at all removes it', async ({ page }) => {
    await open(page);
    const day = D('ONE');
    const w = section(page, cmcCat.W.name);
    await openDay(page, day);
    await expect(w.locator('textarea').last(), 'CMC-11: Notes is the last field of the block').toHaveAttribute('data-testid', 'cmc-notes');
    await expect(w.getByTestId('cmc-time')).toHaveValue('');
    await expect(page.getByTestId('cmc-save')).toBeDisabled();
    await w.getByTestId('cmc-notes').fill('  Check the link\nbefore sending  ');
    await w.getByTestId('cmc-time').focus();
    await page.keyboard.press('7');                                                  // an hour, no minutes
    await page.getByTestId('cmc-save').click();
    await expect(page.getByText('Finish the time first'), 'CMC-11: a half-typed time is not lost silently').toBeVisible();
    await expect(w.getByTestId('cmc-time')).toBeFocused();
    expect((await cmcDay(day))[cmcCat.W.id].data.notes, 'CMC-11: nothing written yet').toBeUndefined();
    await w.getByTestId('cmc-time').fill('07:45');
    await save(page);
    const one = (await cmcDay(day))[cmcCat.W.id].data;
    expect([one.time, one.notes, one.messages, one.legacyfield]).toEqual(['07:45', 'Check the link\nbefore sending', [cmcMsg(cmcText.ONE)], 'keep']);
    await expect(cell(page, day).getByTestId('cmc-day-time')).toHaveText('7:45 AM');
    await expect(cell(page, day), 'CMC-11: the month shows the message, not the notes').not.toContainText('Check the link');

    await openDay(page, day);
    await expect(w.getByTestId('cmc-time')).toHaveValue('07:45');
    await expect(w.getByTestId('cmc-notes')).toHaveValue('Check the link\nbefore sending');
    await w.getByTestId('cmc-message').fill('');
    await w.getByTestId('cmc-time').fill('');
    await save(page);
    const left = (await cmcDay(day))[cmcCat.W.id].data;
    expect([left.time, left.notes, left.messages], 'CMC-11: the notes alone keep it').toEqual(['', 'Check the link\nbefore sending', []]);
    await expect(cell(page, day).getByTestId('cmc-day-item')).toContainText('Check the link');

    await openDay(page, day);
    await w.getByTestId('cmc-notes').fill('');
    await save(page);
    expect(await cmcDay(day), 'CMC-11: nothing written → no doc').toEqual({});
    await expect(cell(page, day).getByTestId('cmc-day-item')).toHaveCount(0);
  });

  test('CMC-12 A saved day opens on View, an empty one on Edit; View shows what is not saved yet too', async ({ page }) => {
    await open(page);
    const view = page.getByTestId('cmc-tab-view'), edit = page.getByTestId('cmc-tab-edit');
    const blocks = page.getByTestId('cmc-view-block');

    await openDay(page, D('EMPTY'), 'asOpened');
    await expect(edit, 'CMC-12: nothing to view → Edit').toHaveAttribute('aria-selected', 'true');
    await view.click();
    await expect(page.getByTestId('cmc-view-empty')).toHaveText('Nothing is written for this day yet.');
    await page.getByTestId('cmc-close').click();

    await openDay(page, D('REPEAT'), 'asOpened');
    await expect(view, 'CMC-12: something saved → View').toHaveAttribute('aria-selected', 'true');
    await expect(blocks.getByTestId('cmc-view-time'), 'CMC-12: by time, none last').toHaveText(['9:30 AM', '6:05 PM', 'No time']);
    await expect(page.getByTestId('cmc-editor').locator('textarea, input'), 'CMC-12: only to read').toHaveCount(0);
    await expect(page.getByTestId('cmc-save')).toHaveCount(0);
    await page.getByTestId('cmc-close').click();
    await expect(page.getByTestId('cmc-editor')).toHaveCount(0);

    await openDay(page, D('FULL'), 'asOpened');
    await expect(blocks).toHaveCount(4);
    const push = blocks.nth(0).getByTestId('cmc-view-message');
    await expect(push).toHaveCount(2);
    await expect(push.nth(0), 'CMC-12: not named → its number').toContainText('Message 1');
    await expect(push.nth(0)).toContainText(cmcText.N1);
    await expect(push.nth(1), 'CMC-12: the name is the heading').toContainText(cmcText.N2NAME);
    expect(await blocks.nth(1).getByTestId('cmc-view-message').innerText(), 'CMC-12: a lone message has no heading; lines stay lines').toBe(cmcText.W);
    await expect(blocks.nth(1).getByTestId('cmc-view-notes')).toHaveCount(0);

    await edit.click();
    const w = section(page, cmcCat.W.name);
    await w.getByTestId('cmc-notes').fill('Only for the team');
    await w.getByTestId('cmc-time').focus();
    await page.keyboard.press('8');
    await view.click();
    await expect(page.getByText('Finish the time first'), 'CMC-12: a half-typed time is not dropped by the tab').toBeVisible();
    await expect(edit).toHaveAttribute('aria-selected', 'true');
    await w.getByTestId('cmc-time').fill('08:20');
    await view.click();
    await expect(blocks.nth(0).getByTestId('cmc-view-time'), 'CMC-12: the unsaved time already counts').toHaveText('8:20 AM');
    await expect(blocks.nth(0).getByTestId('cmc-view-notes')).toContainText('Only for the team');
    expect((await cmcDay(D('FULL')))[cmcCat.W.id].data.notes, 'CMC-12: not written yet').toBeUndefined();
    await save(page);
    expect((await cmcDay(D('FULL')))[cmcCat.W.id].data).toMatchObject({ time: '08:20', notes: 'Only for the team', messages: [cmcMsg(cmcText.W)] });
    await openDay(page, D('FULL'), 'asOpened');
    await expect(view, 'CMC-12: opened again after the save → View').toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('cmc-view')).toContainText('Only for the team');
  });

  test('CMC-13 A block can belong to a workshop: its id is stored, its title shown', async ({ page }) => {
    await open(page);
    const day = D('ONE');
    await openDay(page, day);
    const w = section(page, cmcCat.W.name);
    const field = w.getByTestId('cmc-workshop');
    await expect(field.getByTestId('cpk-open')).toHaveText('No workshop');
    await field.getByTestId('cpk-open').click();
    await expect(page.getByTestId('cpk-loading')).toHaveCount(0, { timeout: 60_000 });
    await expect(page.getByTestId('cpk-search'), 'CMC-13: ready to type').toBeFocused();
    await page.getByTestId('cpk-search').fill('no such workshop at all');
    await expect(page.getByTestId('cpk-none')).toHaveText('No match.');
    await expect(page.getByTestId('cpk-option')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('cpk-panel')).toHaveCount(0);
    await expect(page.getByTestId('cmc-editor'), 'CMC-13: Escape closed the list, not the dialog').toBeVisible();
    await expect(page.getByTestId('cmc-save')).toBeDisabled();

    await pick(page, field, cmcWs.ACTIVE, cmcWs.ACTIVE.split(' ').reverse().join(' ').toLowerCase());
    await addButton(page, cmcCat.N.name).click();                                    // a workshop alone: not stored
    await pick(page, section(page, cmcCat.N.name).getByTestId('cmc-workshop'), cmcWs.DASH);
    await save(page);
    const stored = await cmcDay(day);
    expect(Object.keys(stored), 'CMC-13: no doc for the block without any text').toEqual([cmcCat.W.id]);
    expect(stored[cmcCat.W.id].data).toMatchObject({ workshopid: wsIds.W_ACTIVE, messages: [cmcMsg(cmcText.ONE)], legacyfield: 'keep' });
    await expect(cell(page, day).getByTestId('cmc-day-workshop')).toHaveText(cmcWs.ACTIVE);
    await openDay(page, day, 'asOpened');
    await expect(page.getByTestId('cmc-view-workshop')).toHaveText(cmcWs.ACTIVE);
    await page.getByTestId('cmc-close').click();

    // One that is gone: said, and kept when something else is changed.
    await cmcBlockBehind(D('RETIRED'), cmcCat.W.id, 'gone', { messages: [cmcMsg('Its workshop is gone')], workshopid: 'no_such_workshop' });
    await openDay(page, D('RETIRED'));
    await expect(w.getByTestId('cmc-workshop').getByTestId('cpk-open')).toHaveText('Removed workshop', { timeout: 30_000 });
    await w.getByTestId('cmc-notes').fill('Still here');
    await save(page);
    expect((await cmcDay(D('RETIRED')))[cmcCat.W.id].data).toMatchObject({ workshopid: 'no_such_workshop', notes: 'Still here' });
  });

  test('CMC-14 The workshop filter: the month, View, and the workshop of a new block', async ({ page }) => {
    await open(page);
    const day = D('REPEAT');
    await cmcSetWorkshop(day, cmcCat.W.id, 'am', wsIds.W_ACTIVE);
    await cmcSetWorkshop(day, cmcCat.W.id, 'pm', wsIds.W_DASH);
    await page.getByTestId('cmc-today').click();                                     // reads again
    await ready(page);
    await nextMonth(page);
    const items = cell(page, day).getByTestId('cmc-day-item');
    const filter = page.getByTestId('cmc-filter-workshop');
    await expect(items).toHaveCount(3);
    await expect(filter.getByTestId('cpk-open')).toHaveText('All workshops');

    await pick(page, filter, cmcWs.ACTIVE);
    await expect(items, 'CMC-14: only this workshop').toHaveCount(1);
    await expect(items).toContainText(cmcText.AM);
    await expect(cell(page, D('FULL')).getByTestId('cmc-day-item'), 'CMC-14: a day without it is empty').toHaveCount(0);

    await openDay(page, day, 'asOpened');
    const blocks = page.getByTestId('cmc-view-block');
    await expect(page.getByTestId('cmc-tab-view')).toHaveAttribute('aria-selected', 'true');
    await expect(blocks).toHaveCount(1);
    await expect(blocks).toContainText(cmcText.AM);
    await page.getByTestId('cmc-view-more').click();
    await expect(blocks, 'CMC-14: the rest of the day is one click away').toHaveCount(3);
    await expect(page.getByTestId('cmc-view-more')).toHaveCount(0);
    await page.getByTestId('cmc-tab-edit').click();
    await expect(page.getByTestId('cmc-section'), 'CMC-14: Edit always has the whole day').toHaveCount(3);
    await addButton(page, cmcCat.E.name).click();
    const added = section(page, cmcCat.E.name);
    await expect(added.getByTestId('cmc-workshop').getByTestId('cpk-open')).toContainText(cmcWs.ACTIVE);
    await added.getByTestId('cmc-message').fill('For this workshop');
    await save(page);
    expect((await cmcBlocks(day)).find(b => b.data.category === cmcCat.E.id)!.data.workshopid).toBe(wsIds.W_ACTIVE);
    await expect(items).toHaveCount(2);

    await openDay(page, D('FULL'), 'asOpened');
    await expect(page.getByTestId('cmc-tab-edit'), 'CMC-14: nothing for this workshop yet → Edit').toHaveAttribute('aria-selected', 'true');
    await page.getByTestId('cmc-tab-view').click();
    await expect(page.getByTestId('cmc-view-empty')).toHaveText('Nothing on this day matches the filter.');
    await page.getByTestId('cmc-close').click();

    await pick(page, filter, 'No workshop');
    await expect(items, 'CMC-14: only the one without a workshop').toHaveCount(1);
    await expect(items).toContainText(cmcText.NOTIME);
    await pick(page, filter, 'All workshops');
    await expect(cell(page, day).getByTestId('cmc-day-more'), 'CMC-14: all four again').toHaveText('+1 more');
  });

  test('CMC-15 The workshops can\'t be read: only the dropdown waits and says so; Try again', async ({ page }) => {
    expected = [/Failed to load resource/i, /client is offline/i];
    // The light query is held, then fails; the SDK read after it finds no network.
    let letGo!: () => void;
    const gate = new Promise<void>(r => { letGo = r; });
    const pattern = '**/documents:runQuery**';
    const hold = async (route: Route) => {
      if (!(route.request().postData() || '').includes('workshopconfiguration')) return route.fallback();
      await gate;
      return route.abort('failed').catch(() => undefined);
    };
    await page.route(pattern, hold);
    const open_ = page.getByTestId('cmc-filter-workshop').getByTestId('cpk-open');
    try {
      await open(page);
      await openDay(page, D('ONE'));
      await section(page, cmcCat.W.name).getByTestId('cmc-notes').fill('Saved without the list');
      await save(page);
      expect((await cmcDay(D('ONE')))[cmcCat.W.id].data.notes, 'CMC-15: the days do not wait for the list').toBe('Saved without the list');
      await open_.click();
      await expect(page.getByTestId('cpk-loading')).toBeVisible();
      await page.context().setOffline(true);
      letGo();
      await expect(page.getByTestId('cpk-failed')).toContainText('Could not load the list.', { timeout: 60_000 });
    } finally {
      letGo();
      await page.context().setOffline(false);
      await page.unroute(pattern, hold);
    }
    await page.getByTestId('cpk-retry').click();
    await expect(page.getByTestId('cpk-option').filter({ has: page.getByText(cmcWs.ACTIVE, { exact: true }) })).toHaveCount(1, { timeout: 60_000 });
  });

  test('CMC-16 The database rules refuse a change: it says so, nothing typed is lost', async ({ page }) => {
    const refused = page.getByText('Not saved. The database rules do not allow this change.');
    expected = [/could not save the (day|categories)/, /insufficient permissions/i];
    await open(page);
    const day = D('ONE');
    const box = section(page, cmcCat.W.name).getByTestId('cmc-message');
    const was = await cmcDay(day);
    await withClientRule('workshopcommunicationcalendar', 'read, create', async () => {
      await openDay(page, D('EMPTY'));
      await addButton(page, cmcCat.N.name).click();
      await section(page, cmcCat.N.name).getByTestId('cmc-message').fill('A new one');
      await save(page);                                                              // why nobody noticed at first: this works
      expect((await cmcDay(D('EMPTY')))[cmcCat.N.id].data.messages).toEqual([cmcMsg('A new one')]);

      await openDay(page, day);
      await box.fill('Changed');
      await page.getByTestId('cmc-save').click();
      await expect(refused).toBeVisible({ timeout: 30_000 });
      await expect(box, 'CMC-16: the typed text stays').toHaveValue('Changed');
      await expect(page.getByTestId('cmc-save'), 'CMC-16: it can be saved again').toBeEnabled();
      expect(await cmcDay(day), 'CMC-16: nothing was written').toEqual(was);
    });
    await save(page);
    expect((await cmcDay(day))[cmcCat.W.id].data.messages, 'CMC-16: allowed → the same dialog saves').toEqual([cmcMsg('Changed')]);
    await expect(refused, 'CMC-16: "Saved" took its place').toHaveCount(0);

    const list = await cmcCategories();
    await withClientRule('classify', 'read', async () => {
      await page.getByTestId('cmc-categories').click();
      await page.getByTestId('cmc-cat-name').first().fill('CMC Not Allowed');
      await page.getByTestId('cmc-cats-save').click();
      await expect(refused).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId('cmc-cat-name').first(), 'CMC-16: the typed name stays').toHaveValue('CMC Not Allowed');
    });
    expect(await cmcCategories(), 'CMC-16: the list is as it was').toEqual(list);
    await page.getByTestId('cmc-cats-cancel').click();
    await expect(cell(page, D('FULL')).getByTestId('cmc-day-item').first(), 'CMC-16: and so is the calendar').toContainText(cmcCat.N.name);
  });

  test('CMC-17 One title three times: told apart by the date, chosen with the keys, taken off again', async ({ page }) => {
    try {
      await seedCmcTwins();
      await open(page);
      const day = D('REPEAT');
      const was = await cmcBlocks(day);
      const field = section(page, cmcCat.W.name).nth(0).getByTestId('cmc-workshop');   // the morning one
      const rows = page.getByTestId('cpk-option');
      await openDay(page, day);
      await field.getByTestId('cpk-open').click();
      await page.getByTestId('cpk-search').fill('twin cmc');
      await expect(rows, 'CMC-17: newest first').toHaveText([/9 Mar/, /5 Jan/, /Evergreen/], { timeout: 60_000 });
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('cpk-panel')).toHaveCount(0);
      await expect(field.getByTestId('cpk-open'), 'CMC-17: back on the button').toBeFocused();
      await expect(field.getByTestId('cpk-open')).toHaveText(cmcTwin.title);
      await save(page);
      let now = await cmcBlocks(day);
      expect([now[0].data.time, now[0].data.workshopid], 'CMC-17: the second of the three').toEqual(['09:30', cmcTwin.OLD]);
      expect(now.slice(1).map(b => b.at), 'CMC-17: the other blocks were not written').toEqual(was.slice(1).map(b => b.at));

      await openDay(page, day);
      await field.getByTestId('cpk-open').click();
      await expect(rows.and(page.locator('[aria-selected="true"]')), 'CMC-17: it opens on the chosen one').toContainText('5 Jan');
      await rows.filter({ has: page.getByText('No workshop', { exact: true }) }).click();
      await save(page);
      now = await cmcBlocks(day);
      expect([now[0].data.workshopid, now[0].data.messages], 'CMC-17: only the workshop is gone').toEqual(['', [cmcMsg(cmcText.AM)]]);
      await expect(cell(page, day).getByTestId('cmc-day-workshop')).toHaveCount(0);
    } finally {
      await clearCmcTwins();
    }
  });

  test('CMC-18 On a phone: dots in the month, nothing wider than the screen, a block can be written', async ({ page }) => {
    await open(page);
    await page.setViewportSize({ width: 375, height: 760 });
    const tooWide = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    const inside = async (what: Locator) => { const b = (await what.boundingBox())!; return b.x >= 0 && b.x + b.width <= 375; };
    const full = cell(page, D('FULL'));
    await expect(full.locator('.cmc-dot').first()).toBeVisible();
    await expect(full.locator('.cmc-dot'), 'CMC-18: one dot per block').toHaveCount(4);
    await expect(full.getByTestId('cmc-day-item').first()).toBeHidden();
    await expect.poll(tooWide, { message: 'CMC-18: the month fits' }).toBeLessThanOrEqual(0);

    await openDay(page, D('ONE'));
    const w = section(page, cmcCat.W.name);
    const field = w.getByTestId('cmc-workshop');
    for (const part of [field, w.getByTestId('cmc-time'), w.getByTestId('cmc-message'), w.getByTestId('cmc-notes'), page.getByTestId('cmc-save')]) {
      await expect.poll(() => inside(part), { message: 'CMC-18: the whole field is on the screen' }).toBe(true);
    }
    await pick(page, field, cmcWs.ACTIVE);
    await w.getByTestId('cmc-message').fill('From the phone');
    await save(page);
    expect((await cmcDay(D('ONE')))[cmcCat.W.id].data).toMatchObject({ workshopid: wsIds.W_ACTIVE, messages: [cmcMsg('From the phone')] });
    await expect.poll(tooWide).toBeLessThanOrEqual(0);
  });

  test('CMC-19 Someone without access does not get the screen', async ({ page }) => {
    await loginAsWshopParticipant(page);
    await page.goto('/communicationcalendar', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText("You don't have permission to access: Communication Calendar")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId('cmc-page')).toHaveCount(0);
  });

  test('CMC-20 A category removed meanwhile: a new block of it is refused', async ({ page }) => {
    await open(page);
    const day = D('EMPTY');
    await openDay(page, day);
    await cmcRemoveCategoryBehind(cmcCat.C.id);
    await addButton(page, cmcCat.C.name).click();
    await page.getByTestId('cmc-message').fill('For the group');
    await page.getByTestId('cmc-save').click();
    await expect(page.getByText('Not saved. Someone else changed this day.')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('cmc-message'), 'CMC-20: the typed text stays').toHaveValue('For the group');
    expect(await cmcDay(day), 'CMC-20: nothing was written').toEqual({});
    await expect(addButton(page, cmcCat.C.name), 'CMC-20: it is no longer offered').toHaveCount(0, { timeout: 30_000 });
    await page.getByTestId('cmc-section-remove').click();
    await addButton(page, cmcCat.W.name).click();
    await page.getByTestId('cmc-message').fill('For Wati');
    await save(page);
    expect(Object.keys(await cmcDay(day)), 'CMC-20: another category saves').toEqual([cmcCat.W.id]);
  });

  test('CMC-21 Typing before the day is read again: the late answer does not replace it', async ({ page }) => {
    await open(page);
    const day = D('ONE');
    let held = 0;
    let letGo!: () => void;
    const gate = new Promise<void>(r => { letGo = r; });
    const pattern = '**/google.firestore.v1.Firestore/Listen/channel**';
    const hold = async (route: Route) => {                                            // the month's read names only its first and last day
      if (route.request().method() === 'POST' && (route.request().postData() || '').includes(day)) { held++; await gate; }
      return route.fallback().catch(() => undefined);
    };
    await page.route(pattern, hold);
    const box = section(page, cmcCat.W.name).getByTestId('cmc-message');
    try {
      await openDay(page, day);
      await expect.poll(() => held, { timeout: 30_000 }).toBeGreaterThan(0);
      await box.fill('Mine');
      await cmcSetBehind(day, cmcCat.W.id, [cmcMsg('Theirs')]);
    } finally {
      letGo();
    }
    await page.getByTestId('cmc-save').click();
    await expect(page.getByText('Not saved. Someone else changed this day.')).toBeVisible({ timeout: 30_000 });
    await expect(cell(page, day), 'the month was read after the held answer').toContainText('Theirs', { timeout: 60_000 });
    await expect(box, 'CMC-21: what was typed is still there').toHaveValue('Mine');
    expect((await cmcDay(day))[cmcCat.W.id].data.messages, 'CMC-21: and theirs is not overwritten').toEqual([cmcMsg('Theirs')]);
    await page.unroute(pattern, hold);
  });

  test('CMC-08 The month can\'t be read: it says so, the days are off, Try again recovers', async ({ page }) => {
    expected = [/Communication calendar: could not load/, /client is offline/i, /Failed to get document/i];
    await open(page);
    // The next month's read is held (never reaches the emulator), then the network goes: a server-only read fails.
    const first = cmcKey(TODAY, 1, 2);
    let held = 0;
    let letGo!: () => void;
    const gate = new Promise<void>(r => { letGo = r; });
    const pattern = '**/google.firestore.v1.Firestore/Listen/channel**';
    const hold = async (route: Route) => {
      if (route.request().method() !== 'POST' || !(route.request().postData() || '').includes(first)) return route.fallback();
      held++;
      await gate;
      return route.abort('failed').catch(() => undefined);
    };
    await page.route(pattern, hold);
    try {
      await page.getByTestId('cmc-month-next').click();
      await expect(page.getByTestId('cmc-loading')).toBeVisible();
      await expect.poll(() => held, { timeout: 60_000 }).toBeGreaterThan(0);
      await page.context().setOffline(true);
      await expect(page.getByTestId('cmc-load-error')).toContainText('Could not load the calendar.', { timeout: 60_000 });
      await expect(cell(page, cmcKey(TODAY, 5, 2)), 'CMC-08: no writing onto a month that was not read').toBeDisabled();
      await expect(page.getByTestId('cmc-categories')).toBeDisabled();
    } finally {
      await page.context().setOffline(false);
      letGo();
      await page.unroute(pattern, hold);
    }
    await page.getByTestId('cmc-retry').click();
    await expect(cell(page, cmcKey(TODAY, 5, 2)).getByTestId('cmc-day-item'), 'CMC-08: Try again loads').toContainText(cmcText.OTHER, { timeout: 60_000 });
    await page.getByTestId('cmc-month-prev').click();
    await expect(cell(page, D('FULL')).getByTestId('cmc-day-item')).toHaveCount(3, { timeout: 60_000 });
  });
});
