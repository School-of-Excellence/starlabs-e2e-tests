// workshop-config-video-popup.spec.ts — the popup of a VIDEO activity in the workshop editor (starlabs-angular,
// Challenges tab, operator ask 2026-12-16: "the same for the video type", then "WATI template … Email message … exact
// same like in the zoomcall"). Same fields, WhatsApp / email blocks and stored keys as the Zoom call popup
// (workshop-config-call-popup.spec.ts).
//
//   WVP-01  End to end. Show popup starts OFF with no popup fields, and only a video has it (NEGATIVE CONTROLS: an audio
//           and an offer activity). ON with no "Popup at" second blocks the save, names the set and the activity, and
//           flags the field and the activity; the second shows as a clock (95 → 1:35). The WATI picker lists the approved
//           templates only and the email picker the usable ones only; picking one makes its variables the rows, and each
//           blank one blocks the save by name. Save writes EXACTLY showpopup: true, showpopupat: 95, popup { title,
//           description, buttonname, link (trimmed), watitemplate, watimessage, emailtemplate, emailmessage } on that video.
//           NEGATIVE CONTROLS: the other video, switched on and off again, and every other activity and set save none of
//           the three keys; no activity gains an offer message. Reload → every value comes back.
//   WVP-02  A stored popup opens as stored without marking the page edited; a stored variable its template no longer has is
//           read-only, marked "Not in template", and removable. Clear empties the WATI side only, and picking the template
//           again brings the typed value back. Switched off, the fields go and the save keeps the data with
//           showpopup: false; the second video's own popup is untouched.
//   WVP-03  Changing the video's type asks first ("Keep" leaves the popup alone); "Change type" to Audio and back to Video
//           gives an empty, switched-off popup with no template and none of the typed values, and the save has none of the
//           three keys. The offer next to it keeps its own message and never shares the video's. A video with a blocking
//           popup inside a set that is then made a Zoom call no longer blocks (its activities are hidden there).
//           A negative "Popup at" blocks by name while the popup is on and never after it is switched off.
//   WVP-04  A failed WATI load: the video's picker says so and offers Retry; once WATI answers, Retry lists the templates.
//
//   WVP-05  The offer activity's Button name (operator ask, same day): saved as a string on that offer, '' when blank, back
//           after reload; a type change empties it. NEGATIVE CONTROLS: no other activity type gets the key, and the offer's
//           other fields and message stay as they were.
//   WVP-06  Both templates are optional (operator, 2026-12-16: "some has only wati some has only email and some has both and
//           some dont have anything"). A Zoom call popup, a video popup and an offer message, each stored in all four mixes:
//           nothing is flagged, the curriculum saves, and every one is saved exactly as stored. An offer switched on with
//           nothing chosen is not flagged and saves too. NEGATIVE CONTROL: a chosen template with a blank variable still
//           blocks the save.
//
// Recon (starlabs-angular, working tree): src/app/New-Workshop/workshop-configurationv2/challenges/
//   workshop-challengesv2.component.ts — channel (the activity's type decides popup / offermessage) / popupProblem /
//   activityProblemIn / clearMessages / videoPopupForSave; .html — the Popup block inside *ngSwitchCase="'video'" + #msgChannels.
//
// THE WORLD (seeded per test, removed after; emulator only): workshopconfiguration/<run>_W_wvp (inactive,
//   triggerFunction false): set 1 Activity set C0 with [audio, video A, video B, offer]. 'stored' gives both videos a popup
//   (A with one stale variable per channel) and the offer a message. `email templates`: one usable doc and one edited
//   since approval (NEGATIVE). classify/eventwati: a FAKE account, what was there is put back after. WATI is never
//   reached: page.route answers it with two approved templates and a PENDING one, or a 503 (WVP-04).
//
// Hooks — prefix wc1 (workshop-challengesv2.component.html), one component. New with this change, so the hub-ahead guard
// skips this file on app branches without them: wc1-video-popup-show, wc1-video-popup-at, wc1-video-popup-button,
//   wc1-video-popup-title, wc1-video-popup-link, wc1-video-popup-description, wc1-video-popup-watitemplate,
//   wc1-video-popup-wati-pick, wc1-video-popup-wati-retry, wc1-video-popup-wati-clear, wc1-video-popup-wati-value,
//   wc1-video-popup-wati-remove, wc1-video-popup-emailtemplate, wc1-video-popup-email-pick, wc1-video-popup-email-retry
//   (asserted ABSENT: the emulator read cannot be made to fail), wc1-video-popup-email-clear, wc1-video-popup-email-value,
//   wc1-video-popup-email-remove, wc1-offer-button.
// Reused: wc1-set-set-type-13, wc1-set-set-type-14, wc1-toggle-set-10, wc1-toggle-act-25, wc1-toggle-popover-28,
//   wc1-change-activity-type-29, wc1-offer-sendmessage, wc1-offer-watitemplate, wc1-offer-wati-pick, wc1-offer-wati-clear,
//   wc1-offer-emailtemplate, wc1-offer-wati-value, wc1-save-challenges-page-61, wc1-button-64,
//   wc1-button-65, wc1-answer-confirm-67, wc1-answer-confirm-68.
import { test, expect, Page, Locator, Route } from '@playwright/test';
import { installWshopStubs, loginAsWshopAdmin } from './support/wshop';
import { attachConsoleGuard, assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';
import { db, getDoc } from '../queue/support/firestore-admin';

const RUN = process.env.WSHOP_RUNID || 'wshop';
const W = `${RUN}_W_wvp`;
const C0 = `${RUN}_wvp_c0`;
const AUDIO = `${RUN}_wvp_audio`;
const VIDEO_A = `${RUN}_wvp_video_a`;
const VIDEO_B = `${RUN}_wvp_video_b`;
const OFFER = `${RUN}_wvp_offer`;
const HEAD = `WVP Day ${RUN}`;
const KEYS = ['showpopup', 'showpopupat', 'popup'];

const TPL = { video: 'e2e_wvp_video_tpl', other: 'e2e_wvp_other_tpl', pending: 'e2e_wvp_pending_tpl' };
const WATI_TEMPLATES = [
  { id: 'wvp-t1', elementName: TPL.video, status: 'APPROVED', category: 'MARKETING', lastModified: '2026-12-10T10:00:00Z',
    bodyOriginal: 'Hi {{name}}, continue here: {{link}}', customParams: [{ paramName: 'name' }, { paramName: 'link' }] },
  { id: 'wvp-t2', elementName: TPL.other, status: 'APPROVED', category: 'UTILITY', lastModified: '2026-12-01T10:00:00Z',
    bodyOriginal: 'Your code is {{offer_code}}', customParams: [{ paramName: 'offer_code' }] },
  // NEGATIVE: not approved yet
  { id: 'wvp-t3', elementName: TPL.pending, status: 'PENDING', category: 'MARKETING', lastModified: '2026-12-11T10:00:00Z', bodyOriginal: 'Not yet' },
];
const MAIL = { ok: { id: `${RUN}_wvp_mail_ok`, name: `WVP Mail ${RUN}` }, edited: { id: `${RUN}_wvp_mail_edited`, name: `WVP Mail Edited ${RUN}` } };

const STORED_A = { showpopup: true, showpopupat: 3690, popup: {
  title: `WVP Stored ${RUN}`, description: 'Stored description', buttonname: 'Watch now', link: 'https://example.com/wvp-stored',
  watitemplate: TPL.video, watimessage: { name: 'Asha', link: 'https://example.com/wvp-join', old_slot: 'legacy slot' },
  emailtemplate: MAIL.ok.id, emailmessage: { name: '{{name}}', cta_link: 'https://example.com/wvp-mail', old_var: 'legacy var' } } };
const STORED_B = { showpopup: true, showpopupat: 0, popup: {
  title: `WVP Other ${RUN}`, description: '', buttonname: 'Open', link: 'https://example.com/wvp-other',
  watitemplate: TPL.other, watimessage: { offer_code: 'B20' }, emailtemplate: '', emailmessage: {} } };
const STORED_OFFER = { sendmessage: true, offermessage: {
  watitemplate: TPL.other, watimessage: { offer_code: 'SAVE10' }, emailtemplate: '', emailmessage: {} } };

const isOn = /(^|\s)on(\s|$)/;
const isError = /(^|\s)error(\s|$)/;

async function seedWorld(stored: boolean): Promise<void> {
  const now = new Date();
  await (db() as any).collection('workshopconfiguration').doc(W).set({
    docid: W, active: false, webactive: false, workshoptype: 'liveworkshop', workshopcompleted: false,
    triggerFunction: false, created: now, testrunid: RUN, _testdata: true,
    detailpage: { type: 'workshop', title: `WVP Workshop ${RUN}`, description: '<p>Seeded for WVP.</p>',
      registrationStartDate: now, registrationEndDate: now, workshopStartDate: now, workshopEndDate: now },
    challenges: [
      { type: 'challenge', challengeid: C0, heading: HEAD, subheading: 'Day', challenges: [
        { type: 'audio', challengeid: AUDIO, name: `WVP Audio ${RUN}`, description: '' },
        { type: 'video', challengeid: VIDEO_A, name: `WVP Video A ${RUN}`, description: '', ...(stored ? STORED_A : {}) },
        { type: 'video', challengeid: VIDEO_B, name: `WVP Video B ${RUN}`, description: '', ...(stored ? STORED_B : {}) },
        { type: 'offer', challengeid: OFFER, name: `WVP Offer ${RUN}`, description: '', rewardhead: 'Reward',
          rewarddescription: 'Seeded reward', rewardlink: 'https://example.com/wvp-reward', ...(stored ? STORED_OFFER : {}) },
      ] },
    ],
  });
  const ok = { active: true, postmarkstatus: 'approved', templatevalidated: true, templatestatus: 'approved', testrunid: RUN, _testdata: true };
  const mails = (db() as any).collection('email templates');
  await mails.doc(MAIL.ok.id).set({ templatename: MAIL.ok.name, templatemodel: ['name', 'cta_link'], ...ok });
  await mails.doc(MAIL.edited.id).set({ templatename: MAIL.edited.name, templatemodel: ['name'], ...ok, templatevalidated: false });
}

/** What classify/eventwati held before the test (emulator data; kept in memory only, never logged). */
let eventWatiBefore: { exists: boolean; data: any } | null = null;
async function seedFakeEventWati(): Promise<void> {
  const ref = (db() as any).collection('classify').doc('eventwati');
  const snap = await ref.get();
  const mine = snap.exists && (snap.data() || {}).testrunid === RUN && (snap.data() || {})._testdata === true;
  eventWatiBefore = { exists: snap.exists && !mine, data: snap.exists && !mine ? snap.data() : null };
  await ref.set({ apikey: `e2e-fake-wati-key-${RUN}-not-real`, serverid: `e2e-fake-server-${RUN}`, testrunid: RUN, _testdata: true });
}
async function cleanWorld(): Promise<void> {
  const d = db() as any;
  await d.collection('workshopconfiguration').doc(W).delete().catch(() => undefined);
  for (const m of Object.values(MAIL)) await d.collection('email templates').doc(m.id).delete().catch(() => undefined);
  if (!eventWatiBefore) return;
  const ref = d.collection('classify').doc('eventwati');
  if (eventWatiBefore.exists) await ref.set(eventWatiBefore.data); else await ref.delete();
  eventWatiBefore = null;
}

interface WatiStub { mode: 'ok' | 'fail'; calls: number }
/** Answers every live-mt-server.wati.io request in the browser — nothing reaches WATI. */
async function stubWati(page: Page): Promise<WatiStub> {
  const stub: WatiStub = { mode: 'ok', calls: 0 };
  const headers = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET,OPTIONS', 'access-control-allow-headers': 'authorization, accept, content-type' };
  await page.route(/^https:\/\/live-mt-server\.wati\.io\//, async (route: Route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers, body: '' });
    stub.calls++;
    if (stub.mode === 'fail') return route.fulfill({ status: 503, headers, contentType: 'application/json', body: '{"error":"stubbed outage"}' });
    return route.fulfill({ status: 200, headers, contentType: 'application/json',
      body: JSON.stringify({ result: 'success', messageTemplates: WATI_TEMPLATES, link: { total: WATI_TEMPLATES.length } }) });
  });
  return stub;
}

/** The variable row(s) whose name is [key] — WATI and email rows are told apart by the hook asked for inside. */
function varRow(box: Locator, key: string): Locator {
  return box.locator('.list-row').filter({ has: box.page().locator(`[title="${key}"]`) });
}
/** The variable names a block shows, in order. */
async function keysOf(box: Locator, label: 'WATI message' | 'Email message'): Promise<string[]> {
  return box.locator('.field').filter({ has: box.page().locator('.label', { hasText: label }) })
    .locator('.list-row .w110').evaluateAll((els) => els.map((e) => e.getAttribute('title') || ''));
}

async function openEditor(page: Page): Promise<Locator> {
  await page.goto(`/workshopconfig/${W}`, { waitUntil: 'domcontentloaded' });
  const tab = page.locator('.tabs .tab', { hasText: 'Challenges' });
  await expect(tab, 'the Challenges tab renders for someone who can edit').toBeVisible({ timeout: 60_000 });
  await tab.click();
  const set = page.locator(`section[id="set-${C0}"]`);
  await expect(set.getByTestId('wc1-toggle-set-10'), 'the seeded curriculum loaded').toContainText(HEAD, { timeout: 30_000 });
  await set.getByTestId('wc1-toggle-set-10').click();
  await expect(set.locator('.sec-body'), 'the set opens').toBeVisible();
  return set;
}

async function openAct(set: Locator, id: string): Promise<Locator> {
  const box = set.locator(`[data-activity-id="${id}"]`);
  await box.getByTestId('wc1-toggle-act-25').click();
  await expect(box.locator('.act-body'), `activity ${id} opens`).toBeVisible();
  return box;
}

async function saveCurriculum(page: Page, label: string): Promise<void> {
  const save = page.getByTestId('wc1-save-challenges-page-61');
  await expect(save, `${label}: the curriculum is saveable`).toBeVisible({ timeout: 15_000 });
  await save.click();
  await expect(page.getByTestId('wc1-button-65'), `${label}: saved`).toBeVisible({ timeout: 30_000 });
}

async function expectBlocked(page: Page, reason: string, label: string): Promise<void> {
  await expect(page.locator('.savebar .pill-err', { hasText: reason }), `${label}: the save bar says why`).toBeVisible();
  await expect(page.getByTestId('wc1-button-64'), `${label}: Save is disabled`).toBeDisabled();
}

async function savedSet(): Promise<any> {
  const d = (await getDoc('workshopconfiguration', W)) as any;
  return (d?.challenges || []).find((s: any) => s.challengeid === C0);
}
function actOf(set: any, id: string): any { return (set?.challenges || []).find((a: any) => a.challengeid === id); }
function popupOf(act: any): any { return { showpopup: act?.showpopup, showpopupat: act?.showpopupat, popup: act?.popup }; }
function expectNoPopup(obj: any, label: string): void {
  expect(obj, `${label}: present in the saved curriculum`).toBeTruthy();
  for (const k of KEYS) expect(Object.prototype.hasOwnProperty.call(obj, k), `${label}: no "${k}"`).toBe(false);
}

async function pickType(act: Locator, name: string): Promise<void> {
  await act.getByTestId('wc1-toggle-popover-28').click();
  await act.getByTestId('wc1-change-activity-type-29').filter({ hasText: new RegExp(`^\\s*${name}\\s*$`) }).click();
}

test.describe('Workshop editor — video activity popup', () => {
  let guard: ConsoleGuard | null = null;
  let stub: WatiStub;
  let extraIgnorable: RegExp[] = [];

  test.beforeEach(async ({ page }) => {
    test.skip(!process.env.FIRESTORE_EMULATOR_HOST, 'emulator only: seeds a fake classify/eventwati');
    extraIgnorable = [];
    guard = attachConsoleGuard(page);
    page.on('dialog', (d) => { void (d.type() === 'beforeunload' ? d.accept() : d.dismiss()); });
    await installWshopStubs(page);
    stub = await stubWati(page);   // registered last, so it answers WATI before the shared empty-list stub
    await seedFakeEventWati();
  });

  test.afterEach(async () => {
    if (!guard) return;
    await cleanWorld();
    assertNoFatal(guard, 'workshop editor video popup: no fatal console errors / pageerrors', extraIgnorable);
    guard = null;
  });

  test('WVP-01 a video popup: needs a second, saves exactly its fields on that video only, back after reload', async ({ page }) => {
    test.setTimeout(240_000);
    await seedWorld(false);
    const P = { title: `Keep going ${RUN}`, description: 'You are halfway through.\nBook your next session.', button: 'Book now', link: 'https://example.com/wvp-book',
      wati: { name: 'Asha', link: 'https://example.com/wvp-join' }, mail: { name: '{{name}}', cta: 'https://example.com/wvp-mail-cta' } };

    await loginAsWshopAdmin(page);
    const set = await openEditor(page);

    for (const id of [AUDIO, OFFER]) {
      const other = await openAct(set, id);
      await expect(other.getByTestId('wc1-video-popup-show'), `WVP-01: NEGATIVE — no popup on ${id}`).toHaveCount(0);
    }

    // video B: on and off again
    const b = await openAct(set, VIDEO_B);
    await b.getByTestId('wc1-video-popup-show').click();
    await expectBlocked(page, 'Set 1 activity 3 popup: "Popup at" is empty', 'WVP-01 (B on, no second)');
    await b.getByTestId('wc1-video-popup-show').click();
    await expect(b.getByTestId('wc1-video-popup-show')).not.toHaveClass(isOn);
    await expect(b.getByTestId('wc1-video-popup-title'), 'WVP-01: off again hides the fields').toHaveCount(0);

    // video A: the popup itself
    const a = await openAct(set, VIDEO_A);
    await expect(a.getByTestId('wc1-video-popup-show'), 'WVP-01: starts off').not.toHaveClass(isOn);
    await expect(a.getByTestId('wc1-video-popup-at'), 'WVP-01: no fields while off').toHaveCount(0);
    await a.getByTestId('wc1-video-popup-show').click();
    await expect(a.getByTestId('wc1-video-popup-show')).toHaveClass(isOn);
    await expectBlocked(page, 'Set 1 activity 2 popup: "Popup at" is empty', 'WVP-01 (A on, no second)');
    await expect(a.getByTestId('wc1-video-popup-at').locator('..'), 'WVP-01: the empty second is flagged').toHaveClass(isError);
    await expect(a.locator('.act-head .dot-err'), 'WVP-01: so is the activity').toHaveAttribute('title', '"Popup at" is empty');
    await a.getByTestId('wc1-video-popup-at').fill('95');
    await expect(a.locator('.clock'), 'WVP-01: the second as a clock').toHaveText('1:35');
    await expect(a.locator('.act-head .dot-err'), 'WVP-01: no longer flagged').toHaveCount(0);
    await a.getByTestId('wc1-video-popup-button').fill(P.button);
    await a.getByTestId('wc1-video-popup-title').fill(P.title);
    await a.getByTestId('wc1-video-popup-link').fill(`  ${P.link}  `);
    await a.getByTestId('wc1-video-popup-description').fill(P.description);

    // WATI: the approved ones only; the picked one's variables are the rows, none may stay blank
    await expect(a.getByTestId('wc1-video-popup-watitemplate')).toContainText('Select a template');
    await a.getByTestId('wc1-video-popup-watitemplate').click();
    await expect(a.getByTestId('wc1-video-popup-wati-pick'), 'WVP-01: the two approved names').toHaveCount(2);
    await expect(a.getByTestId('wc1-video-popup-wati-pick').filter({ hasText: TPL.pending }), 'WVP-01: NEGATIVE — a pending template').toHaveCount(0);
    await expect(a.getByTestId('wc1-video-popup-wati-retry')).toHaveCount(0);
    await a.getByTestId('wc1-video-popup-wati-pick').filter({ hasText: TPL.video }).click();
    await expect(a.getByTestId('wc1-video-popup-watitemplate')).toContainText(TPL.video);
    await expect.poll(() => keysOf(a, 'WATI message'), 'WVP-01: WATI rows').toEqual(['name', 'link']);
    await expectBlocked(page, 'Set 1 activity 2 popup: WATI variable "name" has no value', 'WVP-01 (blank WATI name)');
    await varRow(a, 'name').getByTestId('wc1-video-popup-wati-value').fill(P.wati.name);
    await varRow(a, 'link').getByTestId('wc1-video-popup-wati-value').fill(P.wati.link);

    // Email: the usable ones only
    await a.getByTestId('wc1-video-popup-emailtemplate').click();
    await expect(a.getByTestId('wc1-video-popup-email-pick').filter({ hasText: MAIL.ok.name }), 'WVP-01: the usable email template').toBeVisible();
    await expect(a.getByTestId('wc1-video-popup-email-pick').filter({ hasText: MAIL.edited.name }), 'WVP-01: NEGATIVE — edited since approval').toHaveCount(0);
    await expect(a.getByTestId('wc1-video-popup-email-retry')).toHaveCount(0);
    await a.getByTestId('wc1-video-popup-email-pick').filter({ hasText: MAIL.ok.name }).click();
    await expect(a.getByTestId('wc1-video-popup-emailtemplate')).toContainText(MAIL.ok.name);
    await expect.poll(() => keysOf(a, 'Email message'), 'WVP-01: email rows').toEqual(['name', 'cta_link']);
    await expectBlocked(page, 'Set 1 activity 2 popup: Email variable "name" has no value', 'WVP-01 (blank email name)');
    await varRow(a, 'name').getByTestId('wc1-video-popup-email-value').fill(P.mail.name);
    await varRow(a, 'cta_link').getByTestId('wc1-video-popup-email-value').fill(P.mail.cta);
    if (process.env.EKD_SHOTS_DIR) {
      await page.addStyleTag({ content: '.savebar, app-header, header, mat-toolbar { visibility: hidden !important; }' });
      await a.locator('.type-box').screenshot({ path: `${process.env.EKD_SHOTS_DIR}/wvp-video-popup.png` });
      await page.addStyleTag({ content: '.savebar { visibility: visible !important; }' });
    }
    await saveCurriculum(page, 'WVP-01');

    const saved = await savedSet();
    expect(popupOf(actOf(saved, VIDEO_A)), 'WVP-01: the three keys, exactly').toEqual({
      showpopup: true, showpopupat: 95, popup: { title: P.title, description: P.description, buttonname: P.button, link: P.link,
        watitemplate: TPL.video, watimessage: { name: P.wati.name, link: P.wati.link },
        emailtemplate: MAIL.ok.id, emailmessage: { name: P.mail.name, cta_link: P.mail.cta } },
    });
    for (const id of [AUDIO, VIDEO_B, OFFER]) expectNoPopup(actOf(saved, id), `WVP-01 NEGATIVE (${id})`);
    for (const id of [AUDIO, VIDEO_A, VIDEO_B, OFFER]) {
      expect('sendmessage' in actOf(saved, id) || 'offermessage' in actOf(saved, id), `WVP-01: NEGATIVE — no offer message on ${id}`).toBe(false);
    }
    expectNoPopup(saved, 'WVP-01 NEGATIVE (the set)');

    const again = await openEditor(page);
    const a2 = await openAct(again, VIDEO_A);
    await expect(a2.getByTestId('wc1-video-popup-show'), 'WVP-01 reload: on').toHaveClass(isOn);
    await expect(a2.getByTestId('wc1-video-popup-at')).toHaveValue('95');
    await expect(a2.getByTestId('wc1-video-popup-button')).toHaveValue(P.button);
    await expect(a2.getByTestId('wc1-video-popup-title')).toHaveValue(P.title);
    await expect(a2.getByTestId('wc1-video-popup-link'), 'WVP-01 reload: the trimmed link').toHaveValue(P.link);
    await expect(a2.getByTestId('wc1-video-popup-description')).toHaveValue(P.description);
    await expect(a2.getByTestId('wc1-video-popup-watitemplate')).toContainText(TPL.video);
    await expect(varRow(a2, 'name').getByTestId('wc1-video-popup-wati-value')).toHaveValue(P.wati.name);
    await expect(varRow(a2, 'link').getByTestId('wc1-video-popup-wati-value')).toHaveValue(P.wati.link);
    await expect(a2.getByTestId('wc1-video-popup-emailtemplate'), 'WVP-01 reload: the email template by name').toContainText(MAIL.ok.name);
    await expect(varRow(a2, 'name').getByTestId('wc1-video-popup-email-value')).toHaveValue(P.mail.name);
    await expect(varRow(a2, 'cta_link').getByTestId('wc1-video-popup-email-value')).toHaveValue(P.mail.cta);
  });

  test('WVP-02 a stored video popup opens untouched; switched off it keeps its data', async ({ page }) => {
    test.setTimeout(180_000);
    await seedWorld(true);
    await loginAsWshopAdmin(page);
    const set = await openEditor(page);
    const a = await openAct(set, VIDEO_A);
    await expect(a.getByTestId('wc1-video-popup-at')).toHaveValue('3690');
    await expect(a.locator('.clock')).toHaveText('1:01:30');
    await expect(a.getByTestId('wc1-video-popup-title')).toHaveValue(STORED_A.popup.title);
    // the template's own variables first, then the stale one: read-only, marked, removable
    await expect.poll(() => keysOf(a, 'WATI message'), 'WVP-02: WATI rows').toEqual(['name', 'link', 'old_slot']);
    await expect.poll(() => keysOf(a, 'Email message'), 'WVP-02: email rows').toEqual(['name', 'cta_link', 'old_var']);
    await expect(varRow(a, 'old_slot'), 'WVP-02: marked').toContainText('Not in template');
    await expect(a.getByTestId('wc1-video-popup-wati-remove'), 'WVP-02: only the stale one can go').toHaveCount(1);
    await expect(a.getByTestId('wc1-video-popup-email-remove')).toHaveCount(1);
    await expect(page.getByTestId('wc1-save-challenges-page-61'), 'WVP-02: opening edits nothing').toHaveCount(0);
    await a.getByTestId('wc1-video-popup-wati-remove').click();
    await a.getByTestId('wc1-video-popup-email-remove').click();

    // Clear and pick again: the typed values come back; email cleared for good
    await a.getByTestId('wc1-video-popup-watitemplate').click();
    await a.getByTestId('wc1-video-popup-wati-clear').click();
    await expect(a.getByTestId('wc1-video-popup-wati-value'), 'WVP-02: Clear drops the WATI rows').toHaveCount(0);
    await expect(a.getByTestId('wc1-video-popup-email-value'), 'WVP-02: and only those').toHaveCount(2);
    await a.getByTestId('wc1-video-popup-watitemplate').click();
    await a.getByTestId('wc1-video-popup-wati-pick').filter({ hasText: TPL.video }).click();
    await expect(varRow(a, 'name').getByTestId('wc1-video-popup-wati-value'), 'WVP-02: a re-pick remembers').toHaveValue('Asha');
    await a.getByTestId('wc1-video-popup-emailtemplate').click();
    await a.getByTestId('wc1-video-popup-email-clear').click();
    await expect(a.getByTestId('wc1-video-popup-email-value')).toHaveCount(0);

    await a.getByTestId('wc1-video-popup-show').click();
    await expect(a.getByTestId('wc1-video-popup-title'), 'WVP-02: off hides the fields').toHaveCount(0);
    await saveCurriculum(page, 'WVP-02');
    const saved = await savedSet();
    expect(popupOf(actOf(saved, VIDEO_A)), 'WVP-02: off keeps the data').toEqual({ ...STORED_A, showpopup: false,
      popup: { ...STORED_A.popup, watimessage: { name: 'Asha', link: 'https://example.com/wvp-join' }, emailtemplate: '', emailmessage: {} } });
    expect(popupOf(actOf(saved, VIDEO_B)), 'WVP-02: NEGATIVE — the other video, second 0 included').toEqual(STORED_B);
  });

  test('WVP-03 a type change empties the video popup, after asking; a hidden one never blocks', async ({ page }) => {
    test.setTimeout(180_000);
    await seedWorld(true);
    await loginAsWshopAdmin(page);
    const set = await openEditor(page);
    const a = await openAct(set, VIDEO_A);

    await pickType(a, 'Audio');
    await page.getByTestId('wc1-answer-confirm-67').click();
    await expect(a.getByTestId('wc1-video-popup-title'), 'WVP-03: Keep leaves the popup alone').toHaveValue(STORED_A.popup.title);

    await pickType(a, 'Audio');
    await page.getByTestId('wc1-answer-confirm-68').click();
    await expect(a.getByTestId('wc1-video-popup-show'), 'WVP-03: an audio has no popup').toHaveCount(0);
    await pickType(a, 'Video');
    await expect(a.getByTestId('wc1-video-popup-show'), 'WVP-03: back to Video, off').not.toHaveClass(isOn);
    await a.getByTestId('wc1-video-popup-show').click();
    for (const field of [a.getByTestId('wc1-video-popup-at'), a.getByTestId('wc1-video-popup-title'), a.getByTestId('wc1-video-popup-button'),
      a.getByTestId('wc1-video-popup-link'), a.getByTestId('wc1-video-popup-description')]) {
      await expect(field, 'WVP-03: and empty').toHaveValue('');
    }
    await expect(a.getByTestId('wc1-video-popup-watitemplate'), 'WVP-03: no WATI template').toContainText('Select a template');
    await expect(a.getByTestId('wc1-video-popup-emailtemplate'), 'WVP-03: no email template').toContainText('Select a template');
    await a.getByTestId('wc1-video-popup-watitemplate').click();
    await a.getByTestId('wc1-video-popup-wati-pick').filter({ hasText: TPL.video }).click();
    await expect(varRow(a, 'name').getByTestId('wc1-video-popup-wati-value'), 'WVP-03: the old values are forgotten').toHaveValue('');
    await a.getByTestId('wc1-video-popup-watitemplate').click();
    await a.getByTestId('wc1-video-popup-wati-clear').click();

    await a.getByTestId('wc1-video-popup-emailtemplate').click();
    await a.getByTestId('wc1-video-popup-email-pick').filter({ hasText: MAIL.ok.name }).click();
    await expect(varRow(a, 'cta_link').getByTestId('wc1-video-popup-email-value'), 'WVP-03: the email ones too').toHaveValue('');
    await a.getByTestId('wc1-video-popup-emailtemplate').click();
    await a.getByTestId('wc1-video-popup-email-clear').click();

    // the offer beside it reads its own message, not a popup
    const offer = await openAct(set, OFFER);
    await expect(offer.getByTestId('wc1-offer-watitemplate')).toContainText(TPL.other);
    await expect(offer.getByTestId('wc1-offer-wati-value')).toHaveValue('SAVE10');

    // on with no second blocks here, but not while the set is a Zoom call
    await expectBlocked(page, 'Set 1 activity 2 popup: "Popup at" is empty', 'WVP-03 (on, no second)');
    await set.getByTestId('wc1-set-set-type-14').click();
    await expect(page.getByTestId('wc1-save-challenges-page-61'), 'WVP-03: hidden activities do not block').toBeVisible();
    await set.getByTestId('wc1-set-set-type-13').click();
    await expectBlocked(page, 'Set 1 activity 2 popup: "Popup at" is empty', 'WVP-03 (Activity set again)');

    // a negative second: named while on, harmless once off
    await a.getByTestId('wc1-video-popup-at').fill('-5');
    await expectBlocked(page, 'Set 1 activity 2 popup: "Popup at" is empty', 'WVP-03 (a negative second)');
    await a.getByTestId('wc1-video-popup-show').click();
    await saveCurriculum(page, 'WVP-03');
    const saved = await savedSet();
    expect(actOf(saved, VIDEO_A)?.type).toBe('video');
    expectNoPopup(actOf(saved, VIDEO_A), 'WVP-03 (emptied)');
    expect(popupOf(actOf(saved, VIDEO_B)), 'WVP-03: NEGATIVE — the other video keeps its popup').toEqual(STORED_B);
    expectNoPopup(actOf(saved, OFFER), 'WVP-03 NEGATIVE (the offer)');
    expect({ sendmessage: actOf(saved, OFFER).sendmessage, offermessage: actOf(saved, OFFER).offermessage }, 'WVP-03: the offer keeps its message').toEqual(STORED_OFFER);
  });

  test('WVP-04 a failed WATI load offers Retry on the video popup, and Retry recovers', async ({ page }) => {
    test.setTimeout(180_000);
    extraIgnorable = [/WATI templates could not be loaded/, /status of 503/];
    await seedWorld(false);
    stub.mode = 'fail';
    await loginAsWshopAdmin(page);
    const set = await openEditor(page);
    const a = await openAct(set, VIDEO_A);
    await a.getByTestId('wc1-video-popup-show').click();
    await expect.poll(() => stub.calls, 'WVP-04: switching the popup on asks WATI').toBeGreaterThan(0);
    await a.getByTestId('wc1-video-popup-watitemplate').click();
    await expect(a.getByTestId('wc1-video-popup-wati-retry'), 'WVP-04: the picker offers Retry').toBeVisible();
    await expect(a.getByTestId('wc1-video-popup-wati-pick')).toHaveCount(0);
    stub.mode = 'ok';
    await a.getByTestId('wc1-video-popup-wati-retry').click();
    await expect(a.getByTestId('wc1-video-popup-wati-pick'), 'WVP-04: Retry lists them').toHaveCount(2);
    await expect(a.getByTestId('wc1-video-popup-wati-retry')).toHaveCount(0);
  });

  test("WVP-05 an offer's Button name: a string on that offer only, emptied by a type change", async ({ page }) => {
    test.setTimeout(180_000);
    await seedWorld(true);
    const NAME = `Get my gift ${RUN}`;
    await loginAsWshopAdmin(page);
    const set = await openEditor(page);
    for (const id of [AUDIO, VIDEO_A]) {
      await expect((await openAct(set, id)).getByTestId('wc1-offer-button'), `WVP-05: NEGATIVE — not on ${id}`).toHaveCount(0);
    }
    const offer = await openAct(set, OFFER);
    await expect(offer.getByTestId('wc1-offer-button'), 'WVP-05: an older offer has none').toHaveValue('');
    await offer.getByTestId('wc1-offer-button').fill(NAME);
    if (process.env.EKD_SHOTS_DIR) await offer.locator('.type-box').screenshot({ path: `${process.env.EKD_SHOTS_DIR}/wvp-offer.png` });
    await saveCurriculum(page, 'WVP-05');
    let saved = await savedSet();
    const { challengeid, name, ...kept } = actOf(saved, OFFER);
    expect(kept, 'WVP-05: the button name beside the offer\'s own fields').toMatchObject({ type: 'offer', buttonname: NAME, rewardhead: 'Reward',
      rewarddescription: 'Seeded reward', rewardlink: 'https://example.com/wvp-reward', ...STORED_OFFER });
    for (const id of [AUDIO, VIDEO_A, VIDEO_B]) expect('buttonname' in actOf(saved, id), `WVP-05: NEGATIVE — no key on ${id}`).toBe(false);

    const again = await openEditor(page);
    const offer2 = await openAct(again, OFFER);
    await expect(offer2.getByTestId('wc1-offer-button'), 'WVP-05 reload: it comes back').toHaveValue(NAME);
    await pickType(offer2, 'Note');
    await page.getByTestId('wc1-answer-confirm-68').click();
    await pickType(offer2, 'Offer');
    await expect(offer2.getByTestId('wc1-offer-button'), 'WVP-05: a type change empties it').toHaveValue('');
    await saveCurriculum(page, 'WVP-05 (blank)');
    saved = await savedSet();
    expect(actOf(saved, OFFER).buttonname, 'WVP-05: blank is an empty string').toBe('');
  });

  test('WVP-06 WATI only, email only, both or none: Zoom call popup, video popup and offer all save as they are', async ({ page }) => {
    test.setTimeout(180_000);
    await seedWorld(false);
    const wati = { watitemplate: TPL.other, watimessage: { offer_code: 'MIX10' } };
    const mail = { emailtemplate: MAIL.ok.id, emailmessage: { name: '{{name}}', cta_link: 'https://example.com/wvp-mix' } };
    const noWati = { watitemplate: '', watimessage: {} };
    const noMail = { emailtemplate: '', emailmessage: {} };
    const MIXES: Record<string, any> = { wati: { ...wati, ...noMail }, email: { ...noWati, ...mail }, both: { ...wati, ...mail }, none: { ...noWati, ...noMail } };
    const popupWith = (mix: any) => ({ showpopup: true, showpopupat: 5, popup: { title: 'Mix', description: '', buttonname: 'Open', link: '', ...mix } });
    const offerWith = (mix: any) => ({ sendmessage: true, offermessage: mix });
    const id = (kind: string, mix: string) => `${RUN}_wvp_mix_${kind}_${mix}`;
    const PLAIN = `${RUN}_wvp_mix_offer_plain`;
    const names = Object.keys(MIXES);
    await (db() as any).collection('workshopconfiguration').doc(W).update({ challenges: [
      { type: 'challenge', challengeid: C0, heading: HEAD, subheading: 'Day', challenges: [
        ...names.map((m) => ({ type: 'video', challengeid: id('video', m), name: `Video ${m}`, description: '', ...popupWith(MIXES[m]) })),
        ...names.map((m) => ({ type: 'offer', challengeid: id('offer', m), name: `Offer ${m}`, description: '', ...offerWith(MIXES[m]) })),
        { type: 'offer', challengeid: PLAIN, name: 'Offer plain', description: '' },
      ] },
      ...names.map((m) => ({ type: 'zoomcall', challengeid: id('call', m), heading: `Call ${m}`, subheading: '', challenges: [], ...popupWith(MIXES[m]) })),
    ] });

    await loginAsWshopAdmin(page);
    const set = await openEditor(page);
    const offer = await openAct(set, PLAIN);
    await offer.getByTestId('wc1-offer-sendmessage').click();
    await expect(offer.getByTestId('wc1-offer-sendmessage'), 'WVP-06: switched on').toHaveClass(isOn);

    // NEGATIVE: the lists are loaded and the variable check still works…
    await offer.getByTestId('wc1-offer-watitemplate').click();
    await offer.getByTestId('wc1-offer-wati-pick').filter({ hasText: TPL.other }).click();
    await expectBlocked(page, 'Set 1 activity 9 message: WATI variable "offer_code" has no value', 'WVP-06 (a chosen template, blank variable)');
    // …and with nothing chosen again, nothing is flagged anywhere
    await offer.getByTestId('wc1-offer-watitemplate').click();
    await offer.getByTestId('wc1-offer-wati-clear').click();
    await expect(offer.getByTestId('wc1-offer-watitemplate'), 'WVP-06: the empty WATI picker is not flagged').not.toHaveClass(isError);
    await expect(offer.getByTestId('wc1-offer-emailtemplate'), 'WVP-06: nor the email one').not.toHaveClass(isError);
    await expect(page.locator('.dot-err'), 'WVP-06: no set or activity is flagged').toHaveCount(0);
    await saveCurriculum(page, 'WVP-06');

    const saved = ((await getDoc('workshopconfiguration', W)) as any).challenges as any[];
    const c0 = saved.find((x) => x.challengeid === C0);
    for (const m of names) {
      expect(popupOf(actOf(c0, id('video', m))), `WVP-06: video, ${m}`).toEqual(popupWith(MIXES[m]));
      const o = actOf(c0, id('offer', m));
      expect({ sendmessage: o.sendmessage, offermessage: o.offermessage }, `WVP-06: offer, ${m}`).toEqual(offerWith(MIXES[m]));
      expect(popupOf(saved.find((x) => x.challengeid === id('call', m))), `WVP-06: Zoom call, ${m}`).toEqual(popupWith(MIXES[m]));
    }
    const plain = actOf(c0, PLAIN);
    expect({ sendmessage: plain.sendmessage, offermessage: plain.offermessage }, 'WVP-06: on with nothing chosen').toEqual(offerWith(MIXES.none));
  });
});
