// whatsapp-schedule.spec.ts — WhatsApp messages that go out later: "Schedule" in the Send WhatsApp dialog and the list behind
// "Scheduled" (starlabs-angular specs/plans/2026-12-22-schedule-whatsapp.md; operator 2026-12-22: WATI keeps the schedule).
//
// Hooks: `sen-when-*` (the strip in New-Workshop/workshop-dashboard/sendmessages) and `wsc-*` (New-Workshop/whatsapp-scheduled,
// the button and the list; it also sits in the workshop dashboard's Communication dialog).
// Its own file: the hub-ahead guard (scripts/readiness/landed-specs.cjs) skips it on app branches without the feature.
//
// NOTHING LEAVES THE BROWSER: the request to the function is caught by its body, never by its URL, and answered here. WATI's
// template list comes from an address that exists only here (seedWatiConfig). The list itself is read from the emulator.
//
//   WSS-01  The strip: tomorrow at 10, the quick times, a name that follows the time until someone types their own.
//           [NEGATIVE CONTROL] no time, a past time, no name: nothing is asked. Go back.
//   WSS-02  Schedule it: exactly the template, the values, the chosen moment, the own broadcast name and the two people who can get
//           it. Nothing is sent now, the dialog stays open and empty, and the message is in the list.
//   WSS-03  The list: soonest first, who made it. [NEGATIVE CONTROLS] cancelled, removed and past ones are not in it. A message
//           leaves by itself at its time. What went wrong stays, with the reason.
//   WSS-04  Change time: the new moment is asked for, a name with the time in it follows, an own name stays.
//   WSS-05  Cancel asks first. WATI says no: the message is still there, and says so.
//   WSS-06  Refused: the reason, nothing lost, and a second try is the same message (same id). The function of before the feature.
//   WSS-07  The same list on the workshop dashboard's Communication dialog, above its table.
//   WSS-08  The function's REAL code against the emulator, WATI recorded: schedule, change time, cancel, each from the screen.
//           Skipped while the cloud function checkout has no components/whatsapp-schedule.js.
//
// Not driven: `wsc-failed` (the list could not be read) needs a refused read, which the emulator's rules never give.
import * as fs from 'fs';
import * as path from 'path';
import { createRequire } from 'module';
import { test, expect, Page, Locator } from '@playwright/test';
import {
  installWshopStubs, loginAsWshopAdmin, seedWatiConfig, clearWatiConfig, wsIds, wsWatiEndpoint,
  wsWhatsappPeople, seedWhatsappPeople, clearWhatsappPeople,
} from './support/wshop';
import { CF_ROOT } from './support/cf-workshop';
import { attachConsoleGuard, assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';
import { db } from '../queue/support/firestore-admin';

const RUN = process.env.WSHOP_RUNID || 'wshop';
const TAG = { testrunid: RUN, _testdata: true };
const COLLECTION = 'workshopscheduledwhatsapp';
const { ASHA, BALA, HELD, NO_PHONE } = wsWhatsappPeople;   // HELD is on delivery hold; NO_PHONE has no number
const ROW = 'table.users-table tr.mat-mdc-row, table.users-table tr[mat-row]';
const TEMPLATE = {
  elementName: 'wss_workshop_reminder', status: 'APPROVED', type: 'template', category: 'UTILITY',
  bodyOriginal: 'Hi {{name}}, *{{workshop}}* starts soon.', customParams: [{ paramName: 'name' }, { paramName: 'workshop' }],
};
const MINUTE = 60_000;
const store = () => db() as any;
const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS' };

// The browser and this process share the machine's time zone, so a moment is built the same way on both sides.
const tomorrow = (hour: number, minute = 0) => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, hour, minute); };
const pad = (n: number) => String(n).padStart(2, '0');
const dayBox = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const inName = (d: Date) => `${d.getDate()} ${d.toLocaleDateString('en-US', { month: 'short' })}, ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;

/** One message in the list, as the function writes it. */
const seedMessage = (key: string, at: Date, more: object = {}) => store().collection(COLLECTION).doc(`${RUN}_wss_${key}`).set({
  docid: `${RUN}_wss_${key}`, templatename: TEMPLATE.elementName, customparams: [], broadcastname: `${key} ${RUN}`, scheduledat: at, status: 'scheduled', reason: '',
  asked: 2, people: 2, leftoutcount: 0, parts: [{ state: 'live', id: 'wati-1', people: 2 }], createdby: 'someone-else', createdbyname: 'WSS Priya', created: new Date(), updated: new Date(), busyuntil: 0,
  ...TAG, ...more,
});
/** Only this run's: messages made through the screen carry no tag, so they are found by their template. */
async function clearMessages(): Promise<void> {
  const all = (await store().collection(COLLECTION).where('templatename', '==', TEMPLATE.elementName).get()).docs;
  await Promise.all(all.map((d: any) => store().recursiveDelete(d.ref)));
}

interface Fn { asked: any[]; auth: string[]; sentNow: any[]; answer: (body: any) => Promise<{ status: number; body: any }> }

/** WATI's templates and the function, both answered here. */
async function stubFunction(page: Page): Promise<Fn> {
  const fn: Fn = { asked: [], auth: [], sentNow: [], answer: async () => ({ status: 200, body: { ok: true, reason: '', state: 'scheduled', people: 2, leftoutcount: 0 } }) };
  await page.route(`${wsWatiEndpoint}/**`, route => route.request().method() === 'OPTIONS'
    ? route.fulfill({ status: 204, headers })
    : route.fulfill({ status: 200, headers, contentType: 'application/json', body: JSON.stringify({ messageTemplates: [TEMPLATE] }) }));
  await page.route('**/*', async route => {
    const request = route.request(), text = request.method() === 'POST' ? request.postData() ?? '' : '';
    if (/"type"\s*:\s*"whatsapp"/.test(text)) {   // "Send now": no case here may cause it
      fn.sentNow.push(text);
      return route.fulfill({ status: 200, headers, contentType: 'application/json', body: '{}' });
    }
    if (request.method() === 'OPTIONS' && /workshopprogressmessage/.test(request.url())) return route.fulfill({ status: 204, headers });
    if (!/"type"\s*:\s*"whatsapp-schedule"/.test(text)) return route.fallback();
    const body = JSON.parse(text);
    fn.asked.push(body);
    fn.auth.push(request.headers()['authorization'] ?? '');
    const answer = await fn.answer(body);
    return route.fulfill({ status: answer.status, headers, contentType: 'application/json', body: typeof answer.body === 'string' ? answer.body : JSON.stringify(answer.body) });
  });
  return fn;
}

/** New Users, the four people ticked, the dialog open. */
async function openDialog(page: Page): Promise<Locator> {
  await page.goto('/newusersprofile', { waitUntil: 'domcontentloaded' });
  for (const p of [ASHA, BALA, HELD, NO_PHONE]) {
    const row = page.locator(ROW).filter({ hasText: p.name });
    await expect(row, `the row of ${p.name} renders`).toHaveCount(1, { timeout: 30_000 });
    await row.locator('mat-checkbox input[type="checkbox"], mat-checkbox').first().click();
  }
  await page.getByTestId('new-toggle-comm-31').click();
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

const message = (list: Locator, key: string) => list.getByTestId('wsc-row').filter({ hasText: `${key} ${RUN}` });

test.beforeAll(async () => { await seedWatiConfig(); await seedWhatsappPeople(); });
test.afterAll(async () => { await clearMessages(); await clearWhatsappPeople(); await clearWatiConfig(); });

test.describe('Workshops — a WhatsApp message that goes out later', () => {
  let guard: ConsoleGuard;
  let fn: Fn;
  test.beforeEach(async ({ page }) => {
    test.setTimeout(120_000);
    await clearMessages();
    guard = attachConsoleGuard(page);
    await installWshopStubs(page);
    fn = await stubFunction(page);   // after the stubs, so these routes win
    await loginAsWshopAdmin(page);
  });
  test.afterEach(() => {
    expect(fn.sentNow, 'nothing here may send at once').toHaveLength(0);
    assertNoFatal(guard, 'Schedule WhatsApp: no fatal console errors / pageerrors');
  });

  test('WSS-01 the time and the broadcast name; a time that cannot be is refused before anything is asked', async ({ page }) => {
    const dialog = await openDialog(page);
    await expect(dialog.getByTestId('wsc-open'), 'WSS-01: nothing scheduled, so no button').toHaveCount(0);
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
    await time.fill('');
    await dialog.getByTestId('sen-when-ok').click();
    await expect(note).toHaveText(/Choose a date and a time\./);
    await date.fill(dayBox(tomorrow(10)));
    await time.fill('10:00');
    await name.fill('  ');
    await dialog.getByTestId('sen-when-ok').click();
    await expect(note).toHaveText(/Give the broadcast a name\./);
    expect(fn.asked, 'WSS-01: the function was never asked').toHaveLength(0);

    await dialog.getByTestId('sen-when-back').click();
    await expect(dialog.getByTestId('sen-when-ok')).toHaveCount(0);
    await expect(dialog.getByTestId('sen-field').first(), 'WSS-01: what was typed is still there').toHaveValue('Breathe');
  });

  test('WSS-02 Schedule it hands over exactly what was chosen, and the dialog stays open for the next one', async ({ page }) => {
    const dialog = await openDialog(page);
    await openStrip(dialog);
    await dialog.getByTestId('sen-when-time').fill('18:30');
    await dialog.getByTestId('sen-when-name').fill('Evening reminder');
    fn.answer = async body => {
      await seedMessage('made', new Date(body.scheduledAt), { docid: body.id, broadcastname: `made ${RUN}` });
      return { status: 200, body: { ok: true, reason: '', state: 'scheduled', people: 2, leftoutcount: 0 } };
    };
    await dialog.getByTestId('sen-when-ok').click();
    await expect(dialog.getByTestId('sen-note')).toHaveText(/Scheduled: Tomorrow, 6:30 PM, 2 people\./, { timeout: 20_000 });

    expect(fn.asked).toHaveLength(1);
    const [body] = fn.asked;
    expect(body).toMatchObject({ type: 'whatsapp-schedule', action: 'create', templateName: TEMPLATE.elementName, broadcastName: 'Evening reminder', scheduledAt: tomorrow(18, 30).toISOString() });
    expect(body.id, 'WSS-02: the message has its id before it is asked for').toMatch(/^[A-Za-z0-9]{20}$/);
    expect(body.customParams).toEqual([{ name: 'name', value: '{{name}}' }, { name: 'workshop', value: 'Breathe' }]);
    expect(body.participants.map((p: any) => [p.profileid, p.name, p.phonenumber]).sort(), 'WSS-02: not the one on hold, not the one without a number')
      .toEqual([ASHA, BALA].map(p => [p.id, p.name, `+91${p.phone}`]).sort());
    expect(fn.auth[0], 'WSS-02: signed in').toMatch(/^Bearer .{20,}/);

    await expect(dialog.getByTestId('sen-field'), 'WSS-02: nothing left that could be sent a second time').toHaveCount(0);
    await expect(dialog.getByTestId('sen-send-whats-app-14')).toBeDisabled();
    await expect(message(dialog.getByTestId('wsc-panel'), 'made')).toContainText('Tomorrow, 6:30 PM');
    await page.keyboard.press('Escape');
    await expect(dialog.getByTestId('wsc-panel'), 'WSS-02: Escape closes the list, not the dialog').toHaveCount(0);
    await expect(dialog).toBeVisible();
  });

  test('WSS-03 the list shows what is still to come and what went wrong, and a message leaves it at its time', async ({ page }) => {
    test.setTimeout(240_000);
    const soon = new Date(Date.now() + 90_000);
    await Promise.all([
      seedMessage('later', tomorrow(20), { people: 1 }),
      seedMessage('sooner', tomorrow(9), { leftoutcount: 1 }),
      seedMessage('leaving', soon),
      seedMessage('past', new Date(Date.now() - 10 * MINUTE)),                                 // [NEGATIVE CONTROL]
      seedMessage('cancelled', tomorrow(9), { status: 'cancelled', parts: [] }),               // [NEGATIVE CONTROL]
      seedMessage('removed', tomorrow(9), { status: 'removed', parts: [] }),                   // [NEGATIVE CONTROL]
      seedMessage('failed', new Date(Date.now() - 24 * 60 * MINUTE), { status: 'failed', reason: 'Insufficient credits.', parts: [{ state: 'off', id: '', people: 2 }] }),
      seedMessage('unsure', tomorrow(12), { status: 'unsure', reason: 'WATI did not answer', parts: [{ state: 'unsure', id: '', people: 2 }] }),
    ]);
    const dialog = await openDialog(page);
    await dialog.getByTestId('wsc-open').click();
    const list = dialog.getByTestId('wsc-panel'), rows = list.getByTestId('wsc-row');
    await expect(message(list, 'leaving')).toHaveCount(1);
    await expect(message(list, 'leaving'), 'WSS-03: gone at its time, without a reload').toHaveCount(0, { timeout: 120_000 });
    await expect(dialog.getByTestId('wsc-count')).toHaveText('4');
    await expect(rows).toHaveText([/failed/, /sooner/, /unsure/, /later/]);

    await expect(message(list, 'sooner').getByTestId('wsc-time')).toHaveText('Tomorrow, 9:00 AM');
    await expect(message(list, 'sooner')).toContainText('2 people');
    await expect(message(list, 'sooner')).toContainText('by WSS Priya');
    await expect(message(list, 'sooner').getByTestId('wsc-reason')).toContainText('1 left out');
    await expect(message(list, 'later')).toContainText('1 person');
    await expect(message(list, 'failed').getByTestId('wsc-time')).toHaveText('Will not go out');
    await expect(message(list, 'failed').getByTestId('wsc-reason')).toContainText('Insufficient credits.');
    const unsure = message(list, 'unsure');
    await expect(unsure.getByTestId('wsc-time')).toHaveText('Not sure it goes out');
    await expect(unsure.getByTestId('wsc-move'), 'WSS-03: it could go out twice').toHaveCount(0);

    fn.answer = async body => {
      await store().collection(COLLECTION).doc(body.id).update({ status: 'removed' });
      return { status: 200, body: { ok: true, reason: '', state: 'removed' } };
    };
    await unsure.getByTestId('wsc-remove').click();
    await expect(unsure).toHaveCount(0);
    expect(fn.asked.map(b => [b.action, b.id])).toEqual([['remove', `${RUN}_wss_unsure`]]);
    await expect(dialog.getByTestId('wsc-failed')).toHaveCount(0);
  });

  test('WSS-04 Change time asks for the new moment; the name follows only when nobody chose it', async ({ page }) => {
    await seedMessage('own', tomorrow(9));
    await seedMessage('auto', tomorrow(12), { broadcastname: `${TEMPLATE.elementName} – ${inName(tomorrow(12))}` });
    const dialog = await openDialog(page);
    await dialog.getByTestId('wsc-open').click();
    const list = dialog.getByTestId('wsc-panel');

    const own = message(list, 'own');
    await own.getByTestId('wsc-move').click();
    await expect(own.getByTestId('wsc-date')).toHaveValue(dayBox(tomorrow(9)));
    await expect(own.getByTestId('wsc-clock')).toHaveValue('09:00');
    await own.getByTestId('wsc-date').fill(dayBox(new Date(Date.now() - 24 * 60 * MINUTE)));   // [NEGATIVE CONTROL]
    await own.getByTestId('wsc-move-save').click();
    await expect(own.getByTestId('wsc-problem')).toHaveText('Choose a time at least 5 minutes from now.');
    await own.getByTestId('wsc-move-back').click();
    await expect(own.getByTestId('wsc-move-save')).toHaveCount(0);
    expect(fn.asked).toHaveLength(0);

    fn.answer = async body => {
      await store().collection(COLLECTION).doc(body.id).update({ scheduledat: new Date(body.scheduledAt), ...(body.broadcastName ? { broadcastname: body.broadcastName } : {}) });
      return { status: 200, body: { ok: true, reason: '', state: 'scheduled', people: 2 } };
    };
    await own.getByTestId('wsc-move').click();
    await own.getByTestId('wsc-clock').fill('21:15');
    await own.getByTestId('wsc-move-save').click();
    await expect(own.getByTestId('wsc-time')).toHaveText('Tomorrow, 9:15 PM');
    expect(fn.asked[0]).toEqual({ type: 'whatsapp-schedule', action: 'move', id: `${RUN}_wss_own`, scheduledAt: tomorrow(21, 15).toISOString() });

    const auto = list.getByTestId('wsc-row').filter({ hasNotText: `own ${RUN}` });
    await auto.getByTestId('wsc-move').click();
    await auto.getByTestId('wsc-clock').fill('13:00');
    await auto.getByTestId('wsc-move-save').click();
    await expect(auto).toContainText(`Broadcast name: ${TEMPLATE.elementName} – ${inName(tomorrow(13))}`);
    expect(fn.asked[1].broadcastName).toBe(`${TEMPLATE.elementName} – ${inName(tomorrow(13))}`);
  });

  test('WSS-05 Cancel asks first; when WATI does not cancel, the message is still there and says so', async ({ page }) => {
    await seedMessage('stop', tomorrow(9));
    const dialog = await openDialog(page);
    await dialog.getByTestId('wsc-open').click();
    const stop = message(dialog.getByTestId('wsc-panel'), 'stop');
    await stop.getByTestId('wsc-cancel').click();
    await expect(stop).toContainText('Cancel this message? Nobody will get it.');
    await stop.getByTestId('wsc-keep').click();
    await expect(stop.getByTestId('wsc-cancel-yes')).toHaveCount(0);
    expect(fn.asked, 'WSS-05: Keep it asks nothing').toHaveLength(0);

    const no = 'WATI did not cancel it, so it still goes out. Broadcast not found';
    fn.answer = async () => ({ status: 200, body: { ok: false, state: 'scheduled', reason: no } });
    await stop.getByTestId('wsc-cancel').click();
    await stop.getByTestId('wsc-cancel-yes').click();
    await expect(stop.getByTestId('wsc-problem')).toHaveText(no);
    await expect(stop.getByTestId('wsc-time')).toHaveText('Tomorrow, 9:00 AM');

    fn.answer = async body => {
      await store().collection(COLLECTION).doc(body.id).update({ status: 'cancelled' });
      return { status: 200, body: { ok: true, reason: '', state: 'cancelled' } };
    };
    await stop.getByTestId('wsc-cancel').click();
    await stop.getByTestId('wsc-cancel-yes').click();
    await expect(dialog.getByTestId('wsc-open'), 'WSS-05: nothing left, so no button').toHaveCount(0);
    expect(fn.asked.map(b => [b.action, b.id])).toEqual([['cancel', `${RUN}_wss_stop`], ['cancel', `${RUN}_wss_stop`]]);
  });

  test('WSS-07 the same list on the workshop dashboard, above the table of its Communication dialog', async ({ page }) => {
    await seedMessage('dash', tomorrow(9));
    await page.goto(`/workshop_dashboard/${wsIds.W_DASH}`, { waitUntil: 'domcontentloaded' });
    await page.getByTestId('wdash-comm-open-btn').click({ timeout: 30_000 });
    const dialog = page.getByRole('dialog').filter({ has: page.getByTestId('wdash-comm-shown-count') });
    await expect(dialog.getByTestId('wdash-comm-shown-count')).toBeVisible({ timeout: 60_000 });
    await dialog.getByTestId('wsc-open').click();
    const list = dialog.getByTestId('wsc-panel');
    await expect(message(list, 'dash').getByTestId('wsc-time')).toHaveText('Tomorrow, 9:00 AM');
    // A click on the row's button lands on it, not on the table's sticky header.
    await message(list, 'dash').getByTestId('wsc-move').click();
    await message(list, 'dash').getByTestId('wsc-move-back').click();
    await page.keyboard.press('Escape');
    await expect(list, 'WSS-07: Escape closes the list first').toHaveCount(0);
    await expect(dialog).toBeVisible();
  });
});

// No console guard: the app logs an error for a refused request, which is right.
test.describe('Workshops — scheduling a WhatsApp message fails', () => {
  test('WSS-06 the reason is shown, nothing typed is lost, and a second try is the same message', async ({ page }) => {
    test.setTimeout(120_000);
    await clearMessages();
    await installWshopStubs(page);
    const fn = await stubFunction(page);
    await loginAsWshopAdmin(page);
    const dialog = await openDialog(page);
    await openStrip(dialog);
    const note = dialog.getByTestId('sen-when-note'), ok = dialog.getByTestId('sen-when-ok');

    let release = () => {};
    const wait = new Promise<void>(done => { release = done; });
    fn.answer = async () => { await wait; return { status: 200, body: { ok: false, reason: 'Insufficient credits. Please recharge.' } }; };
    await ok.click();
    await expect(ok).toHaveText('Scheduling…');
    await expect(ok).toBeDisabled();
    await expect(dialog.locator('.wm-main'), 'WSS-06: nothing else can be changed or sent meanwhile').toHaveAttribute('inert', '');
    release();
    await expect(note).toHaveText(/Insufficient credits\. Please recharge\./);

    fn.answer = async () => ({ status: 400, body: 'Invalid type' });
    await ok.click();
    await expect(note, 'WSS-06: the function of before this feature').toHaveText(/Scheduling is not switched on yet\./);
    await expect(dialog.getByTestId('sen-field').first()).toHaveValue('Breathe');
    expect(new Set(fn.asked.map(b => b.id)).size, 'WSS-06: one id, so the function can tell a second try').toBe(1);
    expect(fn.asked).toHaveLength(2);
    await expect(dialog.getByTestId('wsc-open')).toHaveCount(0);
  });
});

const CODE = path.join(CF_ROOT, 'functions', 'components', 'whatsapp-schedule.js');
test.describe('Workshops — scheduling, with the function\'s real code', () => {
  test.skip(!process.env.FIRESTORE_EMULATOR_HOST, 'emulator only: the code writes to the database it is given');
  test.skip(!fs.existsSync(CODE), 'the cloud function checkout has no components/whatsapp-schedule.js yet');

  test('WSS-08 schedule, change the time, cancel: what WATI is asked, and what the list says', async ({ page }) => {
    test.setTimeout(150_000);
    await clearMessages();
    await installWshopStubs(page);
    const fn = await stubFunction(page);
    const { handleSchedule } = createRequire(CODE)(CODE);
    const wati: any[] = [];
    fn.answer = body => handleSchedule(body, {
      db: store(), uid: 'wss-user', now: () => Date.now(), toTime: (ms: number) => new Date(ms),
      heldIds: async () => new Set([BALA.id]),   // put on hold after the dialog was opened
      whoIs: async () => 'WSS Real',
      schedule: async (b: any) => { wati.push(['schedule', b]); return { status: 200, body: { ok: true, result: { id: `wati-${wati.length}` }, invalidContacts: [] } }; },
      cancel: async (id: string) => { wati.push(['cancel', id]); return { status: 200, body: '' }; },
    });
    await loginAsWshopAdmin(page);
    const dialog = await openDialog(page);
    await openStrip(dialog);
    await dialog.getByTestId('sen-when-ok').click();
    await expect(dialog.getByTestId('sen-note')).toHaveText(/Scheduled: Tomorrow, 10:00 AM, 1 person\./, { timeout: 20_000 });
    expect(wati).toEqual([['schedule', {
      broadcastName: `${TEMPLATE.elementName} – ${inName(tomorrow(10))}`, templateName: TEMPLATE.elementName, scheduledAt: tomorrow(10).toISOString(),
      receivers: [{ whatsappNumber: `91${ASHA.phone}`, customParams: [{ name: 'name', value: ASHA.name }, { name: 'workshop', value: 'Breathe' }] }],
    }]]);

    const row = dialog.getByTestId('wsc-panel').getByTestId('wsc-row');
    await expect(row).toContainText('by WSS Real');
    await expect(row.getByTestId('wsc-reason')).toContainText('1 left out');
    await row.getByTestId('wsc-move').click();
    await row.getByTestId('wsc-clock').fill('16:00');
    await row.getByTestId('wsc-move-save').click();
    await expect(row.getByTestId('wsc-time')).toHaveText('Tomorrow, 4:00 PM', { timeout: 20_000 });
    expect(wati.slice(1).map(([what, b]) => [what, b.scheduledAt ?? b]), 'WSS-08: out of WATI first, then in again').toEqual([['cancel', 'wati-1'], ['schedule', tomorrow(16).toISOString()]]);

    await row.getByTestId('wsc-cancel').click();
    await row.getByTestId('wsc-cancel-yes').click();
    await expect(dialog.getByTestId('wsc-open')).toHaveCount(0, { timeout: 20_000 });
    expect(wati[3]).toEqual(['cancel', 'wati-3']);
    const saved = (await store().collection(COLLECTION).where('templatename', '==', TEMPLATE.elementName).get()).docs;
    expect(saved.map((d: any) => d.data().status)).toEqual(['cancelled']);
    expect((await saved[0].ref.collection('people').get()).size, 'WSS-08: names and numbers are not kept').toBe(0);
  });
});
