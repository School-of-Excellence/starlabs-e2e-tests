// whatsapp-schedule.spec.ts — WhatsApp messages that go out later: "Schedule" in the Send WhatsApp dialog and the list behind
// "Scheduled" (starlabs-angular specs/plans/2026-12-22-schedule-whatsapp.md; operator 2026-12-22: WATI keeps the schedule, nothing
// is stored on our side; scheduling goes through the send function, the list is read straight from WATI).
//
// Hooks: `sen-when-*` (the strip in New-Workshop/workshop-dashboard/sendmessages) and `wsc-*` (New-Workshop/whatsapp-scheduled,
// the button and the list; it also sits in the workshop dashboard's Communication dialog and in the header of /workshops).
// Its own file: the hub-ahead guard (scripts/readiness/landed-specs.cjs) skips it on app branches without the feature.
//
// NOTHING LEAVES THE BROWSER: the request to the function is caught by its body, never by its URL, and answered here. WATI is an
// address that exists only here (seedWatiConfig): its templates and its list of broadcasts are made up below (`wati`).
//
//   WSS-01  The strip: tomorrow at 10, the quick times, a name that follows the time until someone types their own.
//           [NEGATIVE CONTROL] no time, a past time, one past 30 days, no name: nothing is asked. Go back.
//   WSS-02  Schedule it: one request, with exactly the template, the values, the chosen moment, the own broadcast name and the two
//           people who can get it. Nothing is sent now, the dialog stays open and empty, and the message is in the list at once,
//           also while WATI does not list it yet.
//   WSS-03  The list: soonest first, with how many people. [NEGATIVE CONTROLS] cancelled, sent and unscheduled ones are not in it.
//           A message leaves by itself at its time. Reading it asks WATI and never the function.
//   WSS-04  The same name for the same time is not scheduled twice. No answer, but WATI has it: scheduled. No answer and WATI does
//           not have it: it says so, and nothing is left that one press could send again.
//   WSS-05  Cancel asks first. WATI says no: the message is still there, and says so. Then yes: gone, also while WATI still lists it.
//   WSS-06  Refused: the reason, and nothing lost. The function of before the feature. WATI's list can't be read: nothing is asked.
//   WSS-07  The same list on the workshop dashboard's Communication dialog, above its table.
//   WSS-10  The same button and list on /workshops, before More and Create workshop, for people on one of the access lists.
//           [NEGATIVE CONTROL] someone who opens the screen but is on none of them has no button.
//   WSS-09  Closed while it is on its way and opened again: the same message is not handed over a second time.
//   WSS-08  The function's REAL code, WATI recorded: schedule and cancel, each from the screen.
//           Skipped while the cloud function checkout has no components/whatsapp-schedule.js.
import * as fs from 'fs';
import * as path from 'path';
import { createRequire } from 'module';
import { test, expect, Page, Locator } from '@playwright/test';
import {
  installWshopStubs, loginAsWshopAdmin, loginAsWshopLimited, seedWatiConfig, clearWatiConfig, wsIds, wsWatiEndpoint,
  wsWhatsappPeople, seedWhatsappPeople, clearWhatsappPeople,
} from './support/wshop';
import { CF_ROOT } from './support/cf-workshop';
import { attachConsoleGuard, assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';

const { ASHA, BALA, HELD, NO_PHONE } = wsWhatsappPeople;   // HELD is on delivery hold; NO_PHONE has no number
const ROW = 'table.users-table tr.mat-mdc-row, table.users-table tr[mat-row]';
const TEMPLATE = {
  elementName: 'wss_workshop_reminder', status: 'APPROVED', type: 'template', category: 'UTILITY',
  bodyOriginal: 'Hi {{name}}, *{{workshop}}* starts soon.', customParams: [{ paramName: 'name' }, { paramName: 'workshop' }],
};
const MINUTE = 60_000;
const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,DELETE,OPTIONS' };

// The browser and this process share the machine's time zone, so a moment is built the same way on both sides.
const tomorrow = (hour: number, minute = 0) => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, hour, minute); };
const pad = (n: number) => String(n).padStart(2, '0');
const dayBox = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const inName = (d: Date) => `${d.getDate()} ${d.toLocaleDateString('en-US', { month: 'short' })}, ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;

interface Broadcast { id: string; name: string; status: string; scheduled_at: string | null; people: number }
let made = 0;
/** One broadcast as WATI lists it. */
const broadcast = (name: string, at: Date | null, more: Partial<Broadcast> = {}): Broadcast =>
  ({ id: `watilist${++made}`, name, status: 'Scheduled', scheduled_at: at && at.toISOString(), people: 2, ...more });

interface Asked { type: string; action: string; [key: string]: any }
interface World {
  /** WATI: what it lists, null: it refuses to say. `reads`: how often the list was asked for. */
  wati: { list: Broadcast[] | null; reads: number };
  /** The function: every request to it, and what it answers. */
  fn: { asked: Asked[]; auth: string[]; sentNow: string[]; answer: (body: Asked) => Promise<{ status?: number; body: any }> };
}

/** WATI and the function, both answered here. */
async function standIns(page: Page): Promise<World> {
  const w: World = {
    wati: { list: [], reads: 0 },
    fn: { asked: [], auth: [], sentNow: [], answer: async () => ({ body: { ok: false, state: 'out', reason: 'not expected in this case' } }) },
  };
  const json = (body: unknown, status = 200) => ({ status, headers, contentType: 'application/json', body: typeof body === 'string' ? body : JSON.stringify(body) });
  await page.route(`${wsWatiEndpoint}/**`, route => {
    const { pathname, searchParams } = new URL(route.request().url());
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (!pathname.startsWith('/api/ext/v3/broadcasts')) return route.fulfill(json({ messageTemplates: [TEMPLATE] }));
    if (!w.wati.list) return route.fulfill(json({}, 403));
    const id = pathname.split('/')[5];
    if (id) {
      const one = w.wati.list.find(b => b.id === id);
      return route.fulfill(one ? json({ ...one, statistics: { total_recipients: one.people } }) : json({}, 404));
    }
    w.wati.reads++;
    // As WATI: all of these are required, and the list itself does not say how many people.
    if (!['date_from', 'date_to', 'page_number', 'page_size'].every(p => searchParams.get(p))) return route.fulfill(json({}, 400));
    return route.fulfill(json({ broadcasts: w.wati.list.map(({ people, ...b }) => b), page_number: 1, page_size: 100, total: w.wati.list.length }));
  });
  await page.route('**/*', async route => {
    const request = route.request(), text = request.method() === 'POST' ? request.postData() ?? '' : '';
    if (/"type"\s*:\s*"whatsapp"/.test(text)) {   // "Send now": no case here may cause it
      w.fn.sentNow.push(text);
      return route.fulfill(json({}));
    }
    if (request.method() === 'OPTIONS' && /workshopprogressmessage/.test(request.url())) return route.fulfill({ status: 204, headers });
    if (!/"type"\s*:\s*"whatsapp-schedule"/.test(text)) return route.fallback();
    const body = JSON.parse(text);
    w.fn.asked.push(body);
    w.fn.auth.push(request.headers()['authorization'] ?? '');
    const answer = await w.fn.answer(body);
    return route.fulfill(json(answer.body, answer.status));
  });
  return w;
}

/** The function's answer when everything is in WATI. */
const done = (body: Asked, id = 'watimade1') => ({ body: { ok: true, state: 'in', reason: '', people: 2, leftoutcount: 0, made: [{ id, name: body.broadcastName, people: 2 }] } });

/** New Users, the four people ticked, the dialog open. */
async function openDialog(page: Page): Promise<Locator> {
  await page.goto('/newusersprofile', { waitUntil: 'domcontentloaded' });
  for (const p of [ASHA, BALA, HELD, NO_PHONE]) {
    const row = page.locator(ROW).filter({ hasText: p.name });
    await expect(row, `the row of ${p.name} renders`).toHaveCount(1, { timeout: 30_000 });
    await row.locator('mat-checkbox input[type="checkbox"], mat-checkbox').first().click();
  }
  await page.getByTestId('new-toggle-comm-31').click();
  return openForTicked(page);
}

/** The dialog for the people who are ticked. "Send communication" is open already and stays open behind the dialog: a second press would close it. */
async function openForTicked(page: Page): Promise<Locator> {
  await page.getByTestId('new-send-watti-33').click();
  const dialog = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: 'Send WhatsApp', exact: true }) });
  await expect(dialog).toBeVisible({ timeout: 20_000 });
  await expect(dialog.getByTestId('sen-skipped-open'), 'the hold list is read').toHaveText('2 will be skipped', { timeout: 20_000 });
  return dialog;
}

/** The template chosen and filled in, the strip open. */
async function openStrip(dialog: Locator): Promise<void> {
  await dialog.getByTestId('sen-template-pick').filter({ hasText: TEMPLATE.elementName }).click();
  await expect(dialog.getByTestId('sen-when-open'), 'nothing to schedule before the boxes are filled').toBeDisabled();
  await dialog.getByTestId('sen-field').first().fill('Breathe');
  await dialog.getByTestId('sen-when-open').click();
  await expect(dialog.getByTestId('sen-when-ok')).toBeVisible();
}

const message = (list: Locator, name: string) => list.getByTestId('wsc-row').filter({ hasText: name });

test.beforeAll(async () => { await seedWatiConfig(); await seedWhatsappPeople(); });
test.afterAll(async () => { await clearWhatsappPeople(); await clearWatiConfig(); });

test.describe('Workshops — a WhatsApp message that goes out later', () => {
  let guard: ConsoleGuard;
  let w: World;
  test.beforeEach(async ({ page }) => {
    test.setTimeout(120_000);
    guard = attachConsoleGuard(page);
    await installWshopStubs(page);
    w = await standIns(page);   // after the stubs, so these routes win
    await loginAsWshopAdmin(page);
  });
  test.afterEach(() => {
    expect(w.fn.sentNow, 'nothing here may send at once').toHaveLength(0);
    assertNoFatal(guard, 'Schedule WhatsApp: no fatal console errors / pageerrors');
  });

  test('WSS-01 the time and the broadcast name; a time that cannot be is refused before anything is asked', async ({ page }) => {
    const dialog = await openDialog(page);
    await expect(dialog.getByTestId('wsc-open')).toBeVisible();
    await expect(dialog.getByTestId('wsc-count'), 'WSS-01: nothing scheduled, so no number').toHaveCount(0);
    await openStrip(dialog);
    const date = dialog.getByTestId('sen-when-date'), time = dialog.getByTestId('sen-when-time'), name = dialog.getByTestId('sen-when-name'), note = dialog.getByTestId('sen-when-note');
    await expect(date).toHaveValue(dayBox(tomorrow(10)));
    await expect(time).toHaveValue('10:00');
    await expect(name).toHaveValue(`${TEMPLATE.elementName} – ${inName(tomorrow(10))}`);
    await expect(note).toContainText('Goes to 2 people: Tomorrow, 10:00 AM');

    await time.fill('18:30');
    await expect(name, 'WSS-01: the name follows the time').toHaveValue(`${TEMPLATE.elementName} – ${inName(tomorrow(18, 30))}`);
    await dialog.getByTestId('sen-when-quick').filter({ hasText: 'Tomorrow, 10:00 AM' }).click();
    await expect(time, 'WSS-01: a quick time fills the boxes, also after typing in them').toHaveValue('10:00');
    await name.fill('My own name');
    await time.fill('19:00');
    await expect(name, 'WSS-01: an own name stays').toHaveValue('My own name');

    // [NEGATIVE CONTROL]
    await date.fill(dayBox(new Date(Date.now() - 24 * 60 * MINUTE)));
    await expect(note).toHaveText(/Choose a time at least 5 minutes from now\./);
    await dialog.getByTestId('sen-when-ok').click();
    await date.fill(dayBox(new Date(Date.now() + 40 * 24 * 60 * MINUTE)));
    await expect(note).toHaveText(/Choose a time within 30 days\./);
    await dialog.getByTestId('sen-when-ok').click();
    await time.fill('');
    await dialog.getByTestId('sen-when-ok').click();
    await expect(note).toHaveText(/Choose a date and a time\./);
    await date.fill(dayBox(tomorrow(10)));
    await time.fill('10:00');
    await name.fill('  ');
    await dialog.getByTestId('sen-when-ok').click();
    await expect(note).toHaveText(/Give the broadcast a name\./);
    expect(w.fn.asked, 'WSS-01: the function was never asked').toHaveLength(0);

    await dialog.getByTestId('sen-when-back').click();
    await expect(dialog.getByTestId('sen-when-ok')).toHaveCount(0);
    await expect(dialog.getByTestId('sen-field').first(), 'WSS-01: what was typed is still there').toHaveValue('Breathe');
  });

  test('WSS-02 Schedule it hands over exactly what was chosen, once, and the dialog stays open for the next one', async ({ page }) => {
    const dialog = await openDialog(page);
    await openStrip(dialog);
    await dialog.getByTestId('sen-when-time').fill('18:30');
    await dialog.getByTestId('sen-when-name').fill('Evening reminder');
    w.fn.answer = async body => done(body);   // WATI's list does not have it yet
    await dialog.getByTestId('sen-when-ok').click();
    await expect(dialog.getByTestId('sen-note')).toHaveText(/Scheduled: Tomorrow, 6:30 PM, 2 people\./, { timeout: 20_000 });

    expect(w.fn.asked, 'WSS-02: one message, one request').toHaveLength(1);
    const [body] = w.fn.asked;
    expect(body).toMatchObject({ type: 'whatsapp-schedule', action: 'create', templateName: TEMPLATE.elementName, broadcastName: 'Evening reminder', scheduledAt: tomorrow(18, 30).toISOString() });
    expect(body.customParams).toEqual([{ name: 'name', value: '{{name}}' }, { name: 'workshop', value: 'Breathe' }]);
    expect(body.participants.map((p: any) => [p.profileid, p.name, p.phonenumber]).sort(), 'WSS-02: not the one on hold, not the one without a number')
      .toEqual([ASHA, BALA].map(p => [p.id, p.name, `+91${p.phone}`]).sort());
    expect(w.fn.auth[0], 'WSS-02: signed in').toMatch(/^Bearer .{20,}/);

    await expect(dialog.getByTestId('sen-field'), 'WSS-02: nothing left that could be sent a second time').toHaveCount(0);
    await expect(dialog.getByTestId('sen-send-whats-app-14')).toBeDisabled();
    const list = dialog.getByTestId('wsc-panel');
    await expect(message(list, 'Evening reminder')).toContainText('Tomorrow, 6:30 PM');
    await expect(message(list, 'Evening reminder')).toContainText('2 people');
    // WATI has caught up, under an id of its own: still one row
    w.wati.list = [broadcast('Evening reminder', tomorrow(18, 30))];
    const reads = w.wati.reads;
    await list.getByTestId('wsc-again').click();
    await expect.poll(() => w.wati.reads).toBeGreaterThan(reads);
    await expect(list.getByTestId('wsc-again')).toHaveText('Refresh');
    await expect(list.getByTestId('wsc-row')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(list, 'WSS-02: Escape closes the list, not the dialog').toHaveCount(0);
    await expect(dialog).toBeVisible();
  });

  test("WSS-03 the list is WATI's: what is still to come, and a message leaves it at its time", async ({ page }) => {
    test.setTimeout(240_000);
    w.wati.list = [
      broadcast('wss later', tomorrow(20), { people: 1 }),
      broadcast('wss sooner', tomorrow(9), { people: 41, status: 'whatever WATI calls it' }),
      broadcast('wss leaving', new Date(Date.now() + 90_000)),
      broadcast('wss sent', new Date(Date.now() - 10 * MINUTE), { status: 'Completed' }),   // [NEGATIVE CONTROL]
      broadcast('wss cancelled', tomorrow(9), { status: 'Cancelled' }),                     // [NEGATIVE CONTROL]
      broadcast('wss at once', null, { status: 'Completed' }),                              // [NEGATIVE CONTROL]
    ];
    const dialog = await openDialog(page);
    await dialog.getByTestId('wsc-open').click();
    const list = dialog.getByTestId('wsc-panel'), rows = list.getByTestId('wsc-row');
    await expect(message(list, 'wss leaving')).toHaveCount(1);
    await expect(message(list, 'wss leaving'), 'WSS-03: gone at its time, without a reload').toHaveCount(0, { timeout: 120_000 });
    await expect(dialog.getByTestId('wsc-count')).toHaveText('2');
    await expect(rows).toHaveText([/wss sooner/, /wss later/]);
    await expect(message(list, 'wss sooner').getByTestId('wsc-time')).toHaveText('Tomorrow, 9:00 AM');
    await expect(message(list, 'wss sooner')).toContainText('41 people');
    await expect(message(list, 'wss later')).toContainText('1 person');
    await expect(list.getByTestId('wsc-note')).toHaveCount(0);
    expect(w.fn.asked, 'WSS-03: the function is not asked for the list').toHaveLength(0);
  });

  test('WSS-04 never twice: the same message is refused, and a lost answer is looked up in WATI', async ({ page }) => {
    test.setTimeout(180_000);   // a lost answer is looked for three times, half a minute in all
    w.wati.list = [broadcast('Morning call', tomorrow(10))];
    const dialog = await openDialog(page);
    await openStrip(dialog);
    const name = dialog.getByTestId('sen-when-name'), ok = dialog.getByTestId('sen-when-ok');
    await name.fill('Morning call');
    await ok.click();
    await expect(dialog.getByTestId('sen-when-note')).toHaveText(/already scheduled for this time/);
    expect(w.fn.asked, 'WSS-04: nothing is asked for a message that is there').toHaveLength(0);

    // No answer, but WATI has it.
    w.fn.answer = async body => { w.wati.list!.push(broadcast(body.broadcastName, new Date(body.scheduledAt))); return { body: { ok: false, state: 'unsure', reason: '' } }; };
    await name.fill('Second call');
    await ok.click();
    await expect(dialog.getByTestId('sen-note')).toHaveText(/Scheduled: Tomorrow, 10:00 AM, 2 people\./, { timeout: 30_000 });
    await expect(message(dialog.getByTestId('wsc-panel'), 'Second call')).toHaveCount(1);
    await page.keyboard.press('Escape');

    // No answer, and WATI does not have it (yet).
    w.fn.answer = async () => ({ body: { ok: false, state: 'unsure', reason: '' } });
    await openStrip(dialog);
    await name.fill('Third call');
    await ok.click();
    await expect(dialog.getByTestId('sen-note')).toHaveText(/may still go out\. Look under Scheduled/, { timeout: 60_000 });
    await expect(dialog.getByTestId('sen-field'), 'WSS-04: nothing left that one press could send again').toHaveCount(0);
    expect(w.fn.asked.map(b => b.broadcastName), 'WSS-04: each asked once, never tried again by itself').toEqual(['Second call', 'Third call']);
  });

  test('WSS-05 Cancel asks first; when WATI does not cancel, the message is still there and says so', async ({ page }) => {
    const stop = broadcast('wss stop', tomorrow(9));
    w.wati.list = [stop];
    const dialog = await openDialog(page);
    await dialog.getByTestId('wsc-open').click();
    const list = dialog.getByTestId('wsc-panel'), row = message(list, 'wss stop');
    await row.getByTestId('wsc-cancel').click();
    await expect(row).toContainText('Cancel this message? Nobody will get it.');
    await row.getByTestId('wsc-keep').click();
    await expect(row.getByTestId('wsc-cancel-yes')).toHaveCount(0);
    expect(w.fn.asked, 'WSS-05: Keep it asks nothing').toHaveLength(0);

    w.fn.answer = async () => ({ body: { ok: false, state: 'in', reason: 'Broadcast not found.' } });
    await row.getByTestId('wsc-cancel').click();
    await row.getByTestId('wsc-cancel-yes').click();
    await expect(row.getByTestId('wsc-problem')).toHaveText('Not cancelled, so it still goes out. Broadcast not found.');
    await expect(row.getByTestId('wsc-time')).toHaveText('Tomorrow, 9:00 AM');

    w.fn.answer = async () => ({ body: { ok: true, state: 'out', reason: '' } });   // WATI's list still has it
    await row.getByTestId('wsc-cancel').click();
    await row.getByTestId('wsc-cancel-yes').click();
    await expect(row).toHaveCount(0);
    await expect(list.getByTestId('wsc-note')).toHaveText('Nothing is waiting to go out.');
    await expect(dialog.getByTestId('wsc-count')).toHaveCount(0);
    expect(w.fn.asked.map(b => [b.type, b.action, b.id])).toEqual([['whatsapp-schedule', 'cancel', stop.id], ['whatsapp-schedule', 'cancel', stop.id]]);
  });

  test('WSS-06 refused: the reason is shown and nothing typed is lost', async ({ page }) => {
    const dialog = await openDialog(page);
    await openStrip(dialog);
    const note = dialog.getByTestId('sen-when-note'), ok = dialog.getByTestId('sen-when-ok');

    let release = () => {};
    const wait = new Promise<void>(go => { release = go; });
    w.fn.answer = async () => { await wait; return { body: { ok: false, state: 'out', reason: 'Insufficient credits. Please recharge.' } }; };
    await ok.click();
    await expect(ok).toHaveText('Scheduling…');
    await expect(ok).toBeDisabled();
    await expect(dialog.locator('.wm-main'), 'WSS-06: nothing else can be changed or sent meanwhile').toHaveAttribute('inert', '');
    release();
    await expect(note).toHaveText(/Insufficient credits\. Please recharge\./);

    w.fn.answer = async () => ({ status: 400, body: 'Invalid type' });
    await ok.click();
    await expect(note, 'WSS-06: the function of before this feature').toHaveText(/Scheduling is not switched on yet\./);
    expect(w.fn.asked).toHaveLength(2);

    w.wati.list = null;
    await ok.click();
    await expect(note).toHaveText(/WATI's list could not be read, so nothing was scheduled\./);
    expect(w.fn.asked, 'WSS-06: without the list nobody can tell whether it is in already').toHaveLength(2);
    await expect(dialog.getByTestId('sen-field').first()).toHaveValue('Breathe');
    await dialog.getByTestId('wsc-open').click();
    await expect(dialog.getByTestId('wsc-note')).toHaveText(/WATI's list could not be read\./);
  });

  test('WSS-09 closed while it is on its way: the same message is not handed over a second time', async ({ page }) => {
    let dialog = await openDialog(page);
    await openStrip(dialog);
    let release = () => {};
    const wait = new Promise<void>(go => { release = go; });
    w.fn.answer = async body => { await wait; return done(body); };
    await dialog.getByTestId('sen-when-name').fill('On its way');
    await dialog.getByTestId('sen-when-ok').click();
    await expect(dialog.getByTestId('sen-when-ok')).toHaveText('Scheduling…');
    await expect.poll(() => w.fn.asked.length).toBe(1);
    await dialog.getByTestId('sen-close-1').click();
    await expect(dialog).toHaveCount(0);

    dialog = await openForTicked(page);
    await openStrip(dialog);
    const note = dialog.getByTestId('sen-when-note');
    await dialog.getByTestId('sen-when-name').fill('On its way');
    await dialog.getByTestId('sen-when-ok').click();
    await expect(note).toHaveText(/handed over a moment ago and is not confirmed yet/);
    release();
    await expect(dialog.getByTestId('wsc-count'), 'WSS-09: the first one went through although its dialog was closed').toHaveText('1');
    await dialog.getByTestId('sen-when-ok').click();
    await expect(note).toHaveText(/already scheduled for this time/);
    expect(w.fn.asked, 'WSS-09: handed over once').toHaveLength(1);
  });

  test('WSS-07 the same list on the workshop dashboard, above the table of its Communication dialog', async ({ page }) => {
    w.wati.list = [broadcast('wss dash', tomorrow(9))];
    await page.goto(`/workshop_dashboard/${wsIds.W_DASH}`, { waitUntil: 'domcontentloaded' });
    await page.getByTestId('wdash-comm-open-btn').click({ timeout: 30_000 });
    const dialog = page.getByRole('dialog').filter({ has: page.getByTestId('wdash-comm-shown-count') });
    await expect(dialog.getByTestId('wdash-comm-shown-count')).toBeVisible({ timeout: 60_000 });
    await dialog.getByTestId('wsc-open').click();
    const list = dialog.getByTestId('wsc-panel');
    await expect(message(list, 'wss dash').getByTestId('wsc-time')).toHaveText('Tomorrow, 9:00 AM');
    // A click on the row's button lands on it, not on the table's sticky header.
    await message(list, 'wss dash').getByTestId('wsc-cancel').click();
    await message(list, 'wss dash').getByTestId('wsc-keep').click();
    await page.keyboard.press('Escape');
    await expect(list, 'WSS-07: Escape closes the list first').toHaveCount(0);
    await expect(dialog).toBeVisible();
  });

  test('WSS-10 the same button and list in the header of /workshops', async ({ page }) => {
    const stop = broadcast('wss from workshops', tomorrow(9), { people: 41 });
    w.wati.list = [stop, broadcast('wss evening', tomorrow(18))];
    await page.goto('/workshops', { waitUntil: 'domcontentloaded' });
    const open = page.getByTestId('wsc-open'), list = page.getByTestId('wsc-panel');
    await expect(page.getByTestId('wsc-count')).toHaveText('2', { timeout: 45_000 });
    const [scheduled, more, create] = await Promise.all([open, page.getByTestId('wor-actions-menu'), page.getByTestId('wor-route-6')].map(b => b.boundingBox()));
    expect(scheduled!.x, 'WSS-10: before More').toBeLessThan(more!.x);
    expect(more!.x, 'WSS-10: and before Create workshop').toBeLessThan(create!.x);
    expect(w.fn.asked, 'WSS-10: showing the number asks the function nothing').toHaveLength(0);

    await open.click();
    await expect(message(list, 'wss from workshops')).toContainText('41 people');
    w.fn.answer = async () => { w.wati.list = w.wati.list!.filter(b => b !== stop); return { body: { ok: true, state: 'out', reason: '' } }; };
    await message(list, 'wss from workshops').getByTestId('wsc-cancel').click();
    await message(list, 'wss from workshops').getByTestId('wsc-cancel-yes').click();
    await expect(message(list, 'wss from workshops')).toHaveCount(0);
    await expect(page.getByTestId('wsc-count')).toHaveText('1');
    expect(w.fn.asked.map(b => [b.action, b.id])).toEqual([['cancel', stop.id]]);
    await page.getByRole('heading', { name: 'Workshops', exact: true }).click();
    await expect(list, 'WSS-10: a click beside it closes the list').toHaveCount(0);
  });
});

test('WSS-10 [NEGATIVE CONTROL] on none of the access lists: /workshops opens without the button', async ({ page }) => {
  await installWshopStubs(page);
  const w = await standIns(page);
  w.wati.list = [broadcast('wss not for you', tomorrow(9))];
  await loginAsWshopLimited(page);
  await page.goto('/workshops', { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('wor-actions-menu')).toBeVisible({ timeout: 45_000 });
  await expect(page.getByTestId('wor-glance-live'), 'the list has loaded').toBeVisible({ timeout: 45_000 });
  await expect(page.getByTestId('wsc-open')).toHaveCount(0);
  expect(w.wati.reads, 'WSS-10: and WATI is not asked').toBe(0);
});

const CODE = path.join(CF_ROOT, 'functions', 'components', 'whatsapp-schedule.js');
test.describe('Workshops — scheduling, with the function\'s real code', () => {
  test.skip(!fs.existsSync(CODE), 'the cloud function checkout has no components/whatsapp-schedule.js yet');

  test('WSS-08 schedule and cancel: what WATI is asked, and what the list says', async ({ page }) => {
    test.setTimeout(150_000);
    await installWshopStubs(page);
    const w = await standIns(page);
    const { handleSchedule } = createRequire(CODE)(CODE);
    const wati: any[] = [];
    w.fn.answer = async body => ({ body: await handleSchedule(body, {
      now: () => Date.now(),
      heldIds: async () => new Set([BALA.id]),   // put on hold after the dialog was opened
      schedule: async (b: any) => {
        wati.push(['schedule', b]);
        w.wati.list!.push(broadcast(b.broadcastName, new Date(b.scheduledAt), { id: 'watireal1', people: b.receivers.length }));
        return { status: 200, body: { ok: true, result: { id: 'watireal1' }, invalidContacts: [] } };
      },
      cancel: async (id: string) => { wati.push(['cancel', id]); w.wati.list = w.wati.list!.filter(b => b.id !== id); return { status: 200, body: '' }; },
    }) });
    await loginAsWshopAdmin(page);
    const dialog = await openDialog(page);
    await openStrip(dialog);
    await dialog.getByTestId('sen-when-ok').click();
    await expect(dialog.getByTestId('sen-note')).toHaveText(/Scheduled: Tomorrow, 10:00 AM, 1 person\. 1 left out/, { timeout: 20_000 });
    expect(wati).toEqual([['schedule', {
      broadcastName: `${TEMPLATE.elementName} – ${inName(tomorrow(10))}`, templateName: TEMPLATE.elementName, scheduledAt: tomorrow(10).toISOString(),
      receivers: [{ whatsappNumber: `91${ASHA.phone}`, customParams: [{ name: 'name', value: ASHA.name }, { name: 'workshop', value: 'Breathe' }] }],
    }]]);

    const row = dialog.getByTestId('wsc-panel').getByTestId('wsc-row');
    await expect(row).toContainText('1 person');
    await row.getByTestId('wsc-cancel').click();
    await row.getByTestId('wsc-cancel-yes').click();
    await expect(row).toHaveCount(0, { timeout: 20_000 });
    expect(wati.slice(1)).toEqual([['cancel', 'watireal1']]);
  });
});
