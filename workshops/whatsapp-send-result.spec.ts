// whatsapp-send-result.spec.ts — the Send WhatsApp dialog, which also sends and says what came of it
// (starlabs-angular specs/plans/2026-12-22-whatsapp-send-result.md; operator 2026-12-22).
//
// Hooks: `sen-*` (New-Workshop/workshop-dashboard/sendmessages); `sen-run*` is the send itself: the bar, the numbers, who did not
// get it. Until 2026-12-22 that was a second window with hooks of its own.
// Its own file: the hub-ahead guard (scripts/readiness/landed-specs.cjs) skips it on app branches without the redesign,
// while WDC-07/14, WS-63 and ED2-11/12 keep running there on the old dialog.
// Driven from /newusersprofile; every other screen opens the same dialog through SendmessagesComponent.open.
//
// NOTHING LEAVES THE BROWSER: classify/wati points at an address that exists only here (seedWatiConfig), and the send is
// caught by its body, never by its URL, and answered by the test. Never press "Yes, send now" without stubWhatsapp().
//
// THE RULES UNDER TEST
//   · Only approved Utility and Marketing templates are offered, each labelled.
//   · People without a phone number and people on delivery hold are named as skipped, and the count says who gets it.
//   · Send asks once more; nothing goes out before "Yes, send now".
//   · Everyone gets their own name. The numbers at the end are the function's, never "everyone was sent".
//   · The dialog can't be closed while it sends. No answer is not a failure: they may have it, so it says "not confirmed".
//   · 200 people per request. Stop holds back the requests that have not left; what left is still counted.
//   · A template that is no longer approved can't be sent; when WATI does not answer, the last list stays.
import { test, expect, Page, Locator } from '@playwright/test';
import {
  installWshopStubs, loginAsWshopAdmin, seedWatiConfig, clearWatiConfig, wsWatiEndpoint,
  wsWhatsappPeople, seedWhatsappPeople, clearWhatsappPeople, wsWhatsappCrowd, seedWhatsappCrowd, clearWhatsappCrowd, holdWhatsappPerson,
} from './support/wshop';
import { attachConsoleGuard, assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';

const ROW = 'table.users-table tr.mat-mdc-row, table.users-table tr[mat-row]';
const { ASHA, BALA, HELD, NO_PHONE } = wsWhatsappPeople;   // HELD is on delivery hold; NO_PHONE is the [NEGATIVE CONTROL]
const PEOPLE = [ASHA, BALA, HELD, NO_PHONE];

const template = (elementName: string, bodyOriginal: string, more: object = {}) =>
  ({ elementName, status: 'APPROVED', type: 'template', category: 'UTILITY', bodyOriginal, customParams: [], ...more });
const REMINDER = template('wsr_workshop_reminder', 'Hi {{name}}, *{{workshop}}* starts on {{day}}.\nPlease join early.', { footer: 'Team A&H' });
const OFFER = template('wsr_early_bird', 'Hi {{name}}, early seats close tonight.', { category: 'MARKETING' });
const CLOSED = template('wsr_support_closed', 'Support is closed today.');
const HIDDEN = [
  template('wsr_login_code', 'Your code is {{code}}', { category: 'AUTHENTICATION' }),
  template('wsr_waiting', 'Hi {{name}}', { status: 'PENDING' }),
];

interface Wati {
  templates: any[];
  /** WATI does not answer the template request. */
  down: boolean;
  /** What the function answers; `wait` holds the answer back, `lost` means it never comes. */
  answer: { status: number; body: any; wait?: Promise<void>; lost?: boolean };
  sends: any[];
}

/** WATI's template list and the send function, both answered here. */
async function stubWhatsapp(page: Page): Promise<Wati> {
  const wati: Wati = { templates: [REMINDER, OFFER, CLOSED, ...HIDDEN], down: false, answer: { status: 200, body: { successCount: 2, failureCount: 0, heldCount: 0 } }, sends: [] };
  const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
  await page.route(`${wsWatiEndpoint}/**`, route => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (wati.down) return route.fulfill({ status: 503, headers, contentType: 'application/json', body: '{}' });
    return route.fulfill({ status: 200, headers, contentType: 'application/json', body: JSON.stringify({ messageTemplates: wati.templates }) });
  });
  await page.route('**/*', async route => {
    const request = route.request();
    const body = request.method() === 'POST' ? request.postData() : null;
    if (!body || !/"type"\s*:\s*"whatsapp"/.test(body) || !/"participants"/.test(body)) return route.fallback();
    wati.sends.push(JSON.parse(body));
    const { status, body: answer, wait, lost } = wati.answer;
    await wait;
    if (lost) return route.abort('connectionreset');
    return route.fulfill({ status, headers, contentType: 'application/json', body: JSON.stringify(answer) });
  });
  return wati;
}

/** New Users, the four people ticked, the dialog open. */
async function openDialog(page: Page, skipped = 2): Promise<Locator> {
  await page.goto('/newusersprofile', { waitUntil: 'domcontentloaded' });
  for (const p of PEOPLE) {
    const row = page.locator(ROW).filter({ hasText: p.name });
    await expect(row, `the row of ${p.name} renders`).toHaveCount(1, { timeout: 30_000 });
    await row.locator('mat-checkbox input[type="checkbox"], mat-checkbox').first().click();
  }
  await page.getByTestId('new-toggle-comm-31').click();
  await page.getByTestId('new-send-watti-33').click();
  const dialog = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: 'Send WhatsApp', exact: true }) });
  await expect(dialog).toBeVisible({ timeout: 20_000 });
  await expect(dialog.getByTestId('sen-skipped-open'), 'the hold list is read').toHaveText(`${skipped} will be skipped`, { timeout: 20_000 });
  return dialog;
}

const pick = (dialog: Locator, t: { elementName: string }) => dialog.getByTestId('sen-template-pick').filter({ hasText: t.elementName }).click();

/** The reminder with both boxes filled: ready to send. */
async function writeReminder(dialog: Locator): Promise<void> {
  await pick(dialog, REMINDER);
  await dialog.getByTestId('sen-field').nth(0).fill('Breathe');
  await dialog.getByTestId('sen-field').nth(1).fill('Friday');
  await expect(dialog.getByTestId('sen-note')).toContainText('Ready to send.');
}

async function send(dialog: Locator): Promise<void> {
  await dialog.getByTestId('sen-send-whats-app-14').click();
  await dialog.getByTestId('sen-confirm-send').click();
}

test.beforeAll(async () => { await seedWatiConfig(); await seedWhatsappPeople(); });
test.afterAll(async () => { await clearWhatsappPeople(); await clearWatiConfig(); });

test.describe('Workshops — Send WhatsApp dialog and result', () => {
  let guard: ConsoleGuard;
  let wati: Wati;
  test.beforeEach(async ({ page }) => {
    guard = attachConsoleGuard(page);
    await installWshopStubs(page);
    wati = await stubWhatsapp(page);   // after the stubs, so these routes win
    await loginAsWshopAdmin(page);
  });
  test.afterEach(() => assertNoFatal(guard, 'Send WhatsApp: no fatal console errors / pageerrors'));

  test('WSR-01 the dialog is 90% by 80% and offers only approved Utility and Marketing templates, labelled', async ({ page }) => {
    const dialog = await openDialog(page);
    const box = (await page.locator('.sen-dialog').boundingBox())!;
    const view = page.viewportSize()!;
    expect(Math.abs(box.width - view.width * 0.9), 'WSR-01: 90% wide').toBeLessThanOrEqual(1);
    expect(Math.abs(box.height - view.height * 0.8), 'WSR-01: 80% high').toBeLessThanOrEqual(1);

    const rows = dialog.getByTestId('sen-template-pick');
    await expect(rows, 'WSR-01: the login code and the one still waiting for approval are not offered').toHaveCount(3);
    await expect(dialog.getByTestId('sen-template-category')).toHaveText(['Utility', 'Marketing', 'Utility']);
    await expect(dialog.getByTestId('sen-kind-all')).toHaveText('All 3');
    await expect(dialog.getByTestId('sen-kind-utility')).toHaveText('Utility 2');

    await dialog.getByTestId('sen-kind-marketing').click();
    await expect(rows).toHaveCount(1);
    await expect(rows).toContainText(OFFER.elementName);
    await dialog.getByTestId('sen-kind-utility').click();
    await expect(rows).toHaveCount(2);
    await dialog.getByTestId('sen-kind-all').click();

    // A name is found by its words too, and a template by its text.
    await dialog.getByTestId('sen-search').fill('early bird');
    await expect(rows).toHaveCount(1);
    await dialog.getByTestId('sen-search').fill('closed today');
    await expect(rows).toContainText([CLOSED.elementName]);
    await dialog.getByTestId('sen-search').fill('zz-nothing');
    await expect(rows).toHaveCount(0);
    await expect(dialog).toContainText('No template matches “zz-nothing”');
  });

  test('WSR-02 it says who gets it and who is skipped, and why', async ({ page }) => {
    const dialog = await openDialog(page);
    await expect(dialog.getByTestId('sen-profiles-expanded-2')).toContainText('2 people will get this');
    await dialog.getByTestId('sen-skipped-open').click();
    const panel = dialog.getByTestId('sen-people');
    const skipped = panel.getByTestId('sen-skipped-person');
    await expect(skipped).toHaveCount(2);
    await expect(skipped.filter({ hasText: HELD.name })).toContainText('On hold');
    await expect(skipped.filter({ hasText: NO_PHONE.name })).toContainText('No phone number');
    const receivers = panel.getByTestId('sen-receiver');
    await expect(receivers).toHaveCount(2);
    await expect(receivers.filter({ hasText: ASHA.name })).toContainText(`+91${ASHA.phone}`);

    await panel.getByTestId('sen-people-search').fill('wsr bala');
    await expect(receivers).toHaveCount(1);
    await expect(skipped).toHaveCount(0);
    await panel.getByTestId('sen-people-search').fill('');

    // Escape closes the panel first, not the dialog.
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    await expect(dialog).toBeVisible();
  });

  test('WSR-12 a new user put on hold in their own details is skipped too', async ({ page }) => {
    await holdWhatsappPerson(BALA.id, true);
    try {
      const dialog = await openDialog(page, 3);
      await expect(dialog.getByTestId('sen-profiles-expanded-2')).toContainText('1 person will get this');
      await dialog.getByTestId('sen-skipped-open').click();
      await expect(dialog.getByTestId('sen-skipped-person').filter({ hasText: BALA.name })).toContainText('On hold');
    } finally {
      await holdWhatsappPerson(BALA.id, false);
    }
  });

  test('WSR-03 writing: the boxes, the tools, the preview per person', async ({ page }) => {
    const dialog = await openDialog(page);
    await expect(dialog.getByTestId('sen-note')).toContainText('Choose a template to begin.');
    await pick(dialog, REMINDER);
    const boxes = dialog.getByTestId('sen-field');
    await expect(boxes, 'WSR-03: the name fills itself in, so two boxes').toHaveCount(2);
    await expect(dialog.getByTestId('sen-note')).toContainText('Still to fill in: Workshop, Day');
    await expect(dialog.getByTestId('sen-send-whats-app-14')).toBeDisabled();

    await boxes.nth(0).fill('Breathe');
    const day = boxes.nth(1);
    for (const [hook, result] of [['bold', '*Friday*'], ['italic', '_Friday_'], ['strike', '~Friday~']] as const) {
      await day.fill('Friday');
      await day.selectText();
      const tool = { bold: dialog.getByTestId('sen-bold'), italic: dialog.getByTestId('sen-italic'), strike: dialog.getByTestId('sen-strike') }[hook];
      await tool.nth(1).click();
      await expect(day).toHaveValue(result);
    }
    await day.fill('');
    await dialog.getByTestId('sen-emoji-open').nth(1).click();
    await dialog.getByTestId('sen-emoji').getByTestId('sen-emoji-pick').first().click();
    await expect(day).toHaveValue('😀');
    await page.keyboard.press('Escape');
    await expect(dialog.getByTestId('sen-emoji')).toHaveCount(0);

    // WhatsApp refuses a new line inside a variable.
    await day.fill('Friday');
    await day.press('Enter');
    await expect(dialog.getByTestId('sen-newline-tip')).toBeVisible();
    await expect(day).toHaveValue('Friday');

    await expect(dialog.getByTestId('sen-length')).toHaveText(/^Length \d+ of 950$/);
    await day.fill('x'.repeat(960));
    await expect(dialog.getByTestId('sen-length')).toContainText('too long');
    await day.fill('Friday');

    // The preview is one person's phone: the next person's shows their own name.
    const preview = dialog.getByTestId('sen-preview');
    await expect(preview).toContainText(/Hi WSR (Asha|Bala) .*, Breathe starts on Friday\./);
    const first = (await preview.textContent())!.includes(ASHA.name) ? ASHA : BALA;
    const second = first === ASHA ? BALA : ASHA;
    await dialog.getByTestId('sen-person-next').click();
    await expect(preview).toContainText(`Hi ${second.name}`);
    await dialog.getByTestId('sen-person-before').click();
    await expect(preview).toContainText(`Hi ${first.name}`);

    // Own words around the name.
    await dialog.getByTestId('sen-own-words').click();
    await expect(boxes).toHaveCount(3);
    await dialog.getByTestId('sen-insert-name').first().click();
    await expect(boxes.first()).toHaveValue('{{name}}');
    await boxes.first().fill('dear {{name}}');
    await expect(preview).toContainText(`Hi dear ${first.name}`);
  });

  test('WSR-04 Send asks first; then everyone gets their own name, and the same dialog shows the true numbers', async ({ page }) => {
    const dialog = await openDialog(page);
    await writeReminder(dialog);
    await dialog.getByTestId('sen-send-whats-app-14').click();
    await expect(dialog.getByTestId('sen-confirm')).toContainText(`Send “${REMINDER.elementName}” to 2 people?`);
    await dialog.getByTestId('sen-confirm-back').click();
    await expect(dialog.getByTestId('sen-confirm')).toHaveCount(0);
    expect(wati.sends, 'WSR-04: nothing went out yet').toHaveLength(0);

    // One refused by WATI, one put on hold after the dialog was opened.
    wati.answer.body = {
      successCount: 0, failureCount: 1, heldCount: 1, heldProfileIds: [ASHA.id],
      watiErrors: [{ phone: `+91${BALA.phone}`, name: BALA.name, reason: 'Number not on WhatsApp' }],
    };
    await send(dialog);
    await expect(dialog.getByTestId('sen-run-title')).toHaveText('Nobody got this message', { timeout: 20_000 });
    await expect(dialog.getByTestId('sen-run-line')).toContainText('1 person is on hold');
    await expect(dialog.getByTestId('sen-run-sent')).toHaveText('0');
    await expect(dialog.getByTestId('sen-run-failed')).toHaveText('1');
    await expect(dialog.getByTestId('sen-run-held')).toHaveText('1');
    const people = dialog.getByTestId('sen-run-person');
    await expect(people, 'WSR-04: who did not get it, and why').toHaveCount(2);
    await expect(people.filter({ hasText: BALA.name })).toContainText('Number not on WhatsApp');
    await expect(people.filter({ hasText: ASHA.name })).toContainText('On hold');

    expect(wati.sends, 'WSR-04: one request').toHaveLength(1);
    const [body] = wati.sends;
    expect(body.type).toBe('whatsapp');
    expect(body.templateName).toBe(REMINDER.elementName);
    // [NEGATIVE CONTROLS] the one known to be on hold and the one without a number are not even asked for.
    expect(body.participants.map((p: any) => p.profileid).sort()).toEqual([ASHA.id, BALA.id].sort());
    for (const p of [ASHA, BALA]) {
      const sent = body.participants.find((x: any) => x.profileid === p.id);
      expect(sent.phonenumber).toBe(`+91${p.phone}`);
      expect(sent.customParams, `WSR-04: ${p.name} gets their own name`).toEqual([
        { name: 'name', value: p.name }, { name: 'workshop', value: 'Breathe' }, { name: 'day', value: 'Friday' }]);
    }
    await expect(page.getByRole('dialog'), 'WSR-04: no second window').toHaveCount(1);
    await dialog.getByTestId('sen-run-close').click();
    await expect(dialog).toHaveCount(0);
  });

  test('WSR-05 while it sends the dialog stays; at the end another message to the same people', async ({ page }) => {
    let release = () => {};
    wati.answer = { status: 200, body: { successCount: 2, failureCount: 0, heldCount: 0 }, wait: new Promise<void>(done => { release = done; }) };
    const dialog = await openDialog(page);
    await writeReminder(dialog);
    await send(dialog);
    await expect(dialog.getByTestId('sen-run')).toBeVisible();
    await expect(dialog.getByTestId('sen-run-title')).toHaveText('Sending to 2 people');
    await expect(dialog.getByTestId('sen-run-note')).toContainText('Sending 1 to 2 of 2');
    await expect(dialog.getByTestId('sen-run-left')).toHaveText('2');
    await expect(dialog.getByTestId('sen-run-stop'), 'WSR-05: one request: nothing that Stop could hold back').toHaveCount(0);
    await expect(dialog.getByTestId('sen-close-1')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.mouse.click(3, 3);   // beside the dialog
    await expect(dialog, 'WSR-05: it can not be closed while it sends').toBeVisible();
    release();
    await expect(dialog.getByTestId('sen-run-title')).toHaveText('All 2 messages sent', { timeout: 20_000 });
    await expect(dialog.getByTestId('sen-run-sent')).toHaveText('2');
    await expect(dialog.getByTestId('sen-run-person')).toHaveCount(0);

    await dialog.getByTestId('sen-run-again').click();
    await expect(dialog.getByTestId('sen-run')).toHaveCount(0);
    await expect(dialog.getByTestId('sen-profiles-expanded-2')).toContainText('2 people will get this');
    await expect(dialog.getByTestId('sen-send-whats-app-14'), 'WSR-05: nothing left that one press could send again').toBeDisabled();
    wati.answer = { status: 200, body: { successCount: 1, failureCount: 1, heldCount: 0, watiErrors: [] } };
    await pick(dialog, CLOSED);
    await send(dialog);
    await expect(dialog.getByTestId('sen-run-title')).toHaveText('1 sent, 1 not sent', { timeout: 20_000 });
    expect(wati.sends.map(b => b.templateName), 'WSR-05: each message once').toEqual([REMINDER.elementName, CLOSED.elementName]);
    await page.keyboard.press('Escape');
    await expect(dialog, 'WSR-05: at the end Escape closes it').toHaveCount(0);
  });

  test('WSR-06 pins and recent messages stay in this browser; Escape never throws away what was typed', async ({ page }) => {
    const dialog = await openDialog(page);
    await dialog.locator('.wm-t').filter({ hasText: OFFER.elementName }).getByTestId('sen-toggle-pin-3').click();
    const pinned = dialog.getByTestId('sen-select-pinned-template-5');
    await expect(pinned).toHaveCount(1);
    await expect(pinned).toContainText(OFFER.elementName);
    await pinned.click();
    await expect(dialog.getByTestId('sen-note')).toContainText('Ready to send.');
    await dialog.getByTestId('sen-remove-pinned-template-6').click();
    await expect(pinned).toHaveCount(0);

    await writeReminder(dialog);
    await page.keyboard.press('Escape');
    await expect(dialog, 'WSR-06: typed and not saved, so it stays open').toBeVisible();

    const recents = dialog.getByTestId('sen-event-7');
    await dialog.getByTestId('sen-save-to-cache-13').click();
    await expect(dialog.getByTestId('sen-note')).toContainText('Saved.');
    await expect(recents).toHaveText('Recent messages (1)');
    await dialog.getByTestId('sen-field').nth(1).fill('Monday');
    await recents.click();
    await dialog.getByTestId('sen-event-8').getByTestId('sen-load-cached-message-9').click();
    await expect(dialog.getByTestId('sen-field').nth(1), 'WSR-06: the recent message is back in the boxes').toHaveValue('Friday');

    await recents.click();
    await dialog.getByTestId('sen-delete-cached-message-10').click();
    await expect(recents).toHaveCount(0);
    await dialog.getByTestId('sen-save-to-cache-13').click();
    await recents.click();
    await dialog.getByTestId('sen-clear-all-cache-for-template-11').click();
    await expect(recents).toHaveCount(0);

    await dialog.getByTestId('sen-close-12').click();
    await expect(dialog).toHaveCount(0);
    expect(wati.sends, 'WSR-06: nothing was sent').toHaveLength(0);
  });

  test('WSR-07 on a narrow window it is one part at a time', async ({ page }) => {
    const dialog = await openDialog(page);
    await page.setViewportSize({ width: 820, height: 900 });
    await dialog.getByTestId('sen-step-pick').click();
    await expect(dialog.getByTestId('sen-search')).toBeVisible();
    await expect(dialog.getByTestId('sen-preview')).toBeHidden();
    await pick(dialog, REMINDER);
    await expect(dialog.getByTestId('sen-step-write'), 'WSR-07: choosing goes on to the message').toHaveAttribute('aria-pressed', 'true');
    await expect(dialog.getByTestId('sen-field').first()).toBeVisible();
    await dialog.getByTestId('sen-step-look').click();
    await expect(dialog.getByTestId('sen-preview')).toBeVisible();
    await expect(dialog.getByTestId('sen-search')).toBeHidden();
    await dialog.getByTestId('sen-close-1').click();
    await expect(dialog).toHaveCount(0);
  });
});

// No console guard: the app logs an error for each of these failures, which is right.
test.describe('Workshops — Send WhatsApp when something fails', () => {
  let wati: Wati;
  test.beforeEach(async ({ page }) => {
    await installWshopStubs(page);
    wati = await stubWhatsapp(page);
    await loginAsWshopAdmin(page);
  });

  test('WSR-08 the send fails: nobody counts as sent, and the reason is shown', async ({ page }) => {
    wati.answer = { status: 500, body: { message: 'Failed to send broadcast', reason: 'The template name is wrong', successCount: 0, failureCount: 2, errorStatus: 400 } };
    const dialog = await openDialog(page);
    await writeReminder(dialog);
    await send(dialog);
    await expect(dialog.getByTestId('sen-run-title')).toHaveText('Nobody got this message', { timeout: 20_000 });
    await expect(dialog.getByTestId('sen-run-sent')).toHaveText('0');
    await expect(dialog.getByTestId('sen-run-failed')).toHaveText('2');
    await expect(dialog.getByTestId('sen-run-person')).toHaveCount(2);
    await expect(dialog.getByTestId('sen-run-person').first()).toContainText('The template name is wrong');
  });

  test('WSR-10 no answer comes back: they may have it, so it is not called failed', async ({ page }) => {
    wati.answer = { status: 0, body: null, lost: true };
    const dialog = await openDialog(page);
    await writeReminder(dialog);
    await send(dialog);
    await expect(dialog.getByTestId('sen-run-title')).toHaveText('0 sent, 2 not confirmed', { timeout: 20_000 });
    await expect(dialog.getByTestId('sen-run-line')).toContainText('Look in WATI before you send it again.');
    await expect(dialog.getByTestId('sen-run-unsure')).toHaveText('2');
    await expect(dialog.getByTestId('sen-run-failed')).toHaveText('0');
    await expect(dialog.getByTestId('sen-run-person').first()).toContainText('No answer came back');
    expect(wati.sends, 'WSR-10: never tried again by itself').toHaveLength(1);

    // The function did answer, but WATI did not answer the function: nobody knows either.
    wati.answer = { status: 500, body: { reason: 'socket hang up', successCount: 0, failureCount: 2, heldCount: 0 } };
    await dialog.getByTestId('sen-run-again').click();
    await pick(dialog, CLOSED);
    await send(dialog);
    await expect(dialog.getByTestId('sen-run-title')).toHaveText('0 sent, 2 not confirmed', { timeout: 20_000 });
  });

  test('WSR-09 a template that lost its approval is dropped; when WATI does not answer the last list stays', async ({ page }) => {
    const dialog = await openDialog(page);
    const rows = dialog.getByTestId('sen-template-pick');
    await writeReminder(dialog);
    wati.templates = [OFFER, CLOSED, { ...REMINDER, status: 'REJECTED' }];
    await dialog.getByTestId('sen-refresh-templates-4').click();
    await expect(dialog.getByTestId('sen-template-gone')).toBeVisible();
    await expect(dialog.getByTestId('sen-send-whats-app-14')).toBeDisabled();
    await expect(rows).toHaveCount(2);

    wati.down = true;
    await dialog.getByTestId('sen-refresh-templates-4').click();
    await expect(dialog).toContainText('This list may be old');
    await expect(rows, 'WSR-09: the last list is still there').toHaveCount(2);
    wati.down = false;
    wati.templates = [REMINDER, OFFER, CLOSED];
    await dialog.getByTestId('sen-try-again').click();
    await expect(rows).toHaveCount(3);
    await expect(dialog.getByTestId('sen-try-again')).toHaveCount(0);
  });
});

test.describe('Workshops — Send WhatsApp to more people than fit in one request', () => {
  test.beforeAll(async () => { await seedWhatsappCrowd(); });
  test.afterAll(async () => { await clearWhatsappCrowd(); });

  test('WSR-11 Stop holds back the second request; without it everyone is asked for exactly once', async ({ page }) => {
    test.setTimeout(120_000);
    await installWshopStubs(page);
    const wati = await stubWhatsapp(page);
    await loginAsWshopAdmin(page);
    await page.goto('/newusersprofile', { waitUntil: 'domcontentloaded' });
    await expect(page.locator(ROW).first()).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('new-search-input').fill(wsWhatsappCrowd.name);
    await expect(page.getByTestId('new-result-count'), 'the search has narrowed the list').toHaveText(new RegExp(`^\\s*${wsWhatsappCrowd.size} of `), { timeout: 15_000 });
    await page.getByTestId('new-change-master-toggle-23').locator('input').click();
    await page.getByTestId('new-toggle-comm-31').click();
    await page.getByTestId('new-send-watti-33').click();
    const size = wsWhatsappCrowd.size;
    const dialog = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: 'Send WhatsApp', exact: true }) });
    await expect(dialog.getByTestId('sen-profiles-expanded-2')).toContainText(`${size} people will get this`, { timeout: 30_000 });

    let release = () => {};
    wati.answer = { status: 200, body: { successCount: 200, failureCount: 0, heldCount: 0 }, wait: new Promise<void>(done => { release = done; }) };
    await pick(dialog, CLOSED);
    await send(dialog);
    await expect(dialog.getByTestId('sen-run-note')).toContainText(`Sending 1 to 200 of ${size}`);
    await dialog.getByTestId('sen-run-stop').click();
    await expect(dialog.getByTestId('sen-run-stopping')).toBeDisabled();
    release();
    await expect(dialog.getByTestId('sen-run-title')).toHaveText(`Stopped: 200 sent, ${size - 200} not sent`, { timeout: 20_000 });
    await expect(dialog.getByTestId('sen-run-left')).toHaveText(String(size - 200));
    expect(wati.sends, 'WSR-11: the second request never left').toHaveLength(1);

    await dialog.getByTestId('sen-run-again').click();
    wati.sends.length = 0;
    wati.answer = { status: 200, body: { failureCount: 0, heldCount: 0 } };   // no count of its own: everyone in the request
    await pick(dialog, CLOSED);
    await send(dialog);
    await expect(dialog.getByTestId('sen-run-title')).toHaveText(`All ${size} messages sent`, { timeout: 30_000 });
    expect(wati.sends.map(b => b.participants.length)).toEqual([200, size - 200]);
    expect(new Set(wati.sends.flatMap(b => b.participants.map((p: any) => p.profileid))).size, 'WSR-11: nobody twice, nobody left out').toBe(size);
  });
});
