// workshop-config-call-popup.spec.ts — the workshop editor's Zoom call popup (WhatsApp / email) and the offer
// activity's "Enable send message" (starlabs-angular, Challenges tab, uncommitted on nanda-development 2026-12-08).
//
//   WCP-01  Zoom call popup, end to end. Show popup OFF shows no popup fields; ON with no "Popup at" second blocks the
//           save and says why; the second shows as the recording's clock (95 → 1:35). The WATI picker lists only the
//           APPROVED templates, one per name (the newest), with their category; picking one makes exactly its
//           variables the rows (not the older duplicate's), each blank one blocks the save by name; Clear and a re-pick
//           bring back the values already typed. The email picker lists the active, Postmark-approved, unedited
//           templates (NEGATIVE CONTROLS: edited since approval, rejected, Postmark pending — none offered), shows the
//           variable count, and picking one makes its variables the rows. Save writes EXACTLY
//           showpopup: true, showpopupat: 95, popup { title, description, buttonname, link (trimmed), watitemplate,
//           watimessage{slot→value}, emailtemplate (the `email templates` doc id), emailmessage{var→value} }.
//           NEGATIVE CONTROL: the other Zoom call, whose Show popup was switched on and off again, saves none of the
//           three keys, and no activity gains sendmessage / offermessage. The WATI list was read once, from the
//           account in classify/eventwati (the request carried its server id and key). Reload → every value comes back.
//   WCP-02  Offer "Enable send message", end to end. NEGATIVE CONTROL: a video activity has no such toggle. Turning it
//           on with no template blocks the save ("No WATI or email template chosen") and flags both pickers and the
//           activity; picking a WATI and an email template and filling their variables makes it saveable. Save writes
//           sendmessage: true + offermessage { watitemplate, watimessage, emailtemplate, emailmessage } on that offer
//           only (NEGATIVE CONTROLS: the video and the other, never-enabled offer gain neither key; no set gains a
//           popup). Reload → the toggle, both templates and every value come back.
//   WCP-03  A stored variable the chosen template no longer has (popup and offer, WATI and email) is shown after the
//           template's own variables, read-only and marked "Not in template", with a Remove button that only it has;
//           opening the editor lines the rows up without marking anything edited. Removing them and saving drops
//           exactly those keys; every other stored value survives.
//   WCP-04  Clear: clearing the popup's WATI and email templates saves them empty (texts and second survive);
//           clearing an offer's WATI template while its email stays saves the WATI side empty. Clearing the offer's
//           email too blocks the save (no template on either channel) until Enable send message is switched off — and
//           an offer switched off with nothing chosen saves neither key.
//   WCP-05  Changing an offer's type empties its message. "Keep" in the confirm leaves it untouched; "Change type" to
//           Note removes the send-message section; back to Offer, the toggle is off, nothing is chosen and the values
//           are forgotten (a re-picked template's rows are blank, not the stored values). Saved: the activity has no
//           sendmessage / offermessage. NEGATIVE CONTROL: the other offer (switched off, message kept) survives as stored.
//   WCP-06  A failed WATI load: the picker says so and offers Retry (popup and offer); Retry asks WATI again (still
//           failing → still Retry); once WATI answers, Retry lists the templates and a pick works; the popup's picker
//           then lists them too, with no Retry.
//
// Recon (starlabs-angular, working tree): src/app/New-Workshop/workshop-configurationv2/challenges/
//   workshop-challengesv2.component.ts — channelTestIds :130 (the picker hooks, whole literals); togglePopup :669 /
//   toggleSendMessage :674 (turning on loads both lists); clearOfferMessage :679 (type change empties offermessage and
//   forgets its remembered values, called from onTypeChange :473); ensureWatiTemplates :695 → fetchWatiTemplates :710
//   (getDoc classify/eventwati {apikey, serverid} → GET https://live-mt-server.wati.io/<serverid>/api/v1/
//   getMessageTemplates?pageSize=200&pageNumber=N with Authorization: Bearer <apikey>, watiTemplatePages :721);
//   approvedWatiTemplates :741 (status approved, newest per elementName); watiTemplateParams :759 ({{x}} in header,
//   body, buttons + customParams); popupProblem :791 / channelProblem :803 / offerMessageProblem :825 /
//   popupBlockedReason :854 (save bar reasons); pickWatiTemplate :885 + syncVarRows :910 (rows = template vars, others
//   kept after them on load, values remembered per owner); ensureEmailTemplates :941 + approvedEmailTemplates :966
//   (`email templates` where active == true, then templatevalidated === true, templatestatus !== 'rejected',
//   postmarkstatus === 'approved' via settings/mail-template-map.ts templateFromDoc :70); popupClock :1035;
//   popupForSave :1047 / varMap :1072 / offerMessageForSave :1087 / challengesForSave :1101 (the stored shapes);
//   changeActivityType :1287 (confirm when type data exists).
//   workshop-challengesv2.component.html — #msgChannels :85 (shared WhatsApp/email blocks), offer toggle :626 + blocks
//   :628, popup :748-783 (wc1-popup-show :752, wc1-popup-at :757, blocks :781); save bar :801-846; confirm :851-859.
//
// THE WORLD (seeded per test, removed after; emulator only — the test skips anywhere else):
//   workshopconfiguration/<run>_W_wcp (inactive, triggerFunction false): set 1 Zoom call Z0, set 2 Zoom call Z1 (never
//   used as a popup), set 3 Activity set C0 with [offer A, video, offer B]. 'fresh' has no popup / message anywhere;
//   'stored' gives Z0 a popup (on, 3690 s, both channels, plus one variable each the templates lack), offer A
//   sendmessage true + a message (plus one stale variable per channel), offer B sendmessage false + a message.
//   `email templates`: two usable docs (popup, offer) and three NEGATIVES (edited since approval, rejected, Postmark
//   pending). classify/eventwati: a FAKE {apikey, serverid} (whatever the emulator held before is put back after;
//   never logged). WATI itself is never reached: page.route answers live-mt-server.wati.io with a fake template list
//   (approved popup + offer templates, an older duplicate of the popup one, a PENDING one) or, for WCP-06, a 503.
//
// Hooks — prefix wc1 (workshop-challengesv2.component.html), one component. New with this change, so the hub-ahead
// guard (scripts/readiness/landed-specs.cjs) skips this file on app branches without them:
//   wc1-popup-show, wc1-popup-at, wc1-popup-title, wc1-popup-description, wc1-popup-button, wc1-popup-link,
//   wc1-popup-watitemplate, wc1-popup-wati-pick, wc1-popup-wati-retry, wc1-popup-wati-clear, wc1-popup-wati-value,
//   wc1-popup-wati-remove, wc1-popup-emailtemplate, wc1-popup-email-pick, wc1-popup-email-retry, wc1-popup-email-clear,
//   wc1-popup-email-value, wc1-popup-email-remove, wc1-offer-sendmessage, wc1-offer-watitemplate, wc1-offer-wati-pick,
//   wc1-offer-wati-retry, wc1-offer-wati-clear, wc1-offer-wati-value, wc1-offer-wati-remove, wc1-offer-emailtemplate,
//   wc1-offer-email-pick, wc1-offer-email-retry, wc1-offer-email-clear, wc1-offer-email-value, wc1-offer-email-remove.
//   (The email list is a Firestore read the emulator cannot be made to fail, so the two email Retry hooks are asserted
//   ABSENT after a successful load.)
// Reused: wc1-toggle-set-10, wc1-toggle-act-25, wc1-toggle-popover-28, wc1-change-activity-type-29,
//   wc1-save-challenges-page-61, wc1-button-59, wc1-button-64, wc1-button-65, wc1-answer-confirm-67, wc1-answer-confirm-68.
import { test, expect, Page, Locator, Route } from '@playwright/test';
import { installWshopStubs, loginAsWshopAdmin } from './support/wshop';
import { attachConsoleGuard, assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';
import { db, getDoc } from '../queue/support/firestore-admin';

const RUN = process.env.WSHOP_RUNID || 'wshop';
const W = `${RUN}_W_wcp`;
const Z0 = `${RUN}_wcp_z0`;
const Z1 = `${RUN}_wcp_z1`;
const C0 = `${RUN}_wcp_c0`;
const OFFER_A = `${RUN}_wcp_c0_offera`;
const VIDEO = `${RUN}_wcp_c0_video`;
const OFFER_B = `${RUN}_wcp_c0_offerb`;
const HEAD = { z0: `WCP Call ${RUN}`, z1: `WCP Quiet Call ${RUN}`, c0: `WCP Day ${RUN}` };
const NAMES = { offerA: `WCP Offer A ${RUN}`, video: `WCP Video ${RUN}`, offerB: `WCP Offer B ${RUN}` };

// ── WATI: a fake account in classify/eventwati, and the fake template list the route answers with ──
const FAKE_WATI = { apikey: `e2e-fake-wati-key-${RUN}-not-real`, serverid: `e2e-fake-server-${RUN}` };
const WATI_HOST = /^https:\/\/live-mt-server\.wati\.io\//;
const WATI_URL = `https://live-mt-server.wati.io/${encodeURIComponent(FAKE_WATI.serverid)}/api/v1/getMessageTemplates?pageSize=200&pageNumber=1`;
const TPL = { popup: 'e2e_wcp_popup_tpl', offer: 'e2e_wcp_offer_tpl', pending: 'e2e_wcp_pending_tpl' };
const WATI_TEMPLATES = [
  { id: 'wcp-t1', elementName: TPL.popup, status: 'APPROVED', category: 'MARKETING', lastModified: '2026-11-20T10:00:00Z',
    header: { headerOriginal: 'Hello {{name}}' }, bodyOriginal: 'Hi {{name}}, your recording continues here: {{link}}',
    customParams: [{ paramName: 'name' }, { paramName: 'link' }] },
  // the SAME name, older and with another variable: must collapse into the newer one
  { id: 'wcp-t0', elementName: TPL.popup, status: 'APPROVED', category: 'MARKETING', lastModified: '2026-01-05T10:00:00Z',
    bodyOriginal: 'Old copy {{stale_param}}', customParams: [{ paramName: 'stale_param' }] },
  { id: 'wcp-t2', elementName: TPL.offer, status: 'APPROVED', category: 'UTILITY', lastModified: '2026-11-10T10:00:00Z',
    bodyOriginal: 'Your code {{offer_code}} is ready, {{name}}', customParams: [{ paramName: 'offer_code' }, { paramName: 'name' }] },
  // NEGATIVE: not approved yet
  { id: 'wcp-t3', elementName: TPL.pending, status: 'PENDING', category: 'MARKETING', lastModified: '2026-11-25T10:00:00Z',
    bodyOriginal: 'Not yet {{name}}' },
];
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,OPTIONS',
  'access-control-allow-headers': 'authorization, accept, content-type',
};

// ── `email templates` ──
const MAIL = {
  popup: { id: `${RUN}_wcp_mail_popup`, name: `WCP Popup Mail ${RUN}` },
  offer: { id: `${RUN}_wcp_mail_offer`, name: `WCP Offer Mail ${RUN}` },
  edited: { id: `${RUN}_wcp_mail_edited`, name: `WCP Mail Edited ${RUN}` },        // NEGATIVE: edited since approval
  rejected: { id: `${RUN}_wcp_mail_rejected`, name: `WCP Mail Rejected ${RUN}` },  // NEGATIVE: templatestatus rejected
  pending: { id: `${RUN}_wcp_mail_pending`, name: `WCP Mail Pending ${RUN}` },     // NEGATIVE: Postmark has not approved
};

function mailDocs(): Record<string, any> {
  const tag = { testrunid: RUN, _testdata: true };
  const ok = { active: true, postmarkstatus: 'approved', templatevalidated: true, templatestatus: 'approved' };
  return {
    // 'name' twice and a section open/close: the rows must be name, cta_link
    [MAIL.popup.id]: { templatename: MAIL.popup.name, templatemodel: ['name', 'cta_link', 'name', '#each items', '/each'], ...ok, ...tag },
    [MAIL.offer.id]: { templatename: MAIL.offer.name, templatemodel: ['name', 'offer_code'], ...ok, ...tag },
    [MAIL.edited.id]: { templatename: MAIL.edited.name, templatemodel: ['name'], ...ok, templatevalidated: false, ...tag },
    [MAIL.rejected.id]: { templatename: MAIL.rejected.name, templatemodel: ['name'], ...ok, templatestatus: 'rejected', ...tag },
    [MAIL.pending.id]: { templatename: MAIL.pending.name, templatemodel: ['name'], ...ok, postmarkstatus: 'pending', ...tag },
  };
}

// ── what the 'stored' world holds ──
const STORED = {
  showpopupat: 3690,
  popup: {
    title: `WCP Stored Title ${RUN}`, description: 'Stored popup description', buttonname: 'Watch now',
    link: 'https://example.com/wcp-stored',
    watitemplate: TPL.popup, watimessage: { name: 'Asha', link: 'https://example.com/wcp-join', old_slot: 'legacy slot' },
    emailtemplate: MAIL.popup.id, emailmessage: { name: '{{name}}', cta_link: 'https://example.com/wcp-mail', old_var: 'legacy var' },
  },
  offerA: {
    watitemplate: TPL.offer, watimessage: { offer_code: 'SAVE10', name: 'Friend', gone_slot: 'legacy' },
    emailtemplate: MAIL.offer.id, emailmessage: { name: '{{name}}', offer_code: 'SAVE10', gone_var: 'legacy' },
  },
  offerB: {
    watitemplate: TPL.offer, watimessage: { offer_code: 'B20', name: 'Pal' },
    emailtemplate: MAIL.offer.id, emailmessage: { name: 'Pal', offer_code: 'B20' },
  },
};

type World = 'fresh' | 'stored';

function col(name: string): any { return (db() as any).collection(name); }

async function seedWorld(world: World): Promise<void> {
  const now = new Date();
  const stored = world === 'stored';
  const offer = (id: string, name: string, message?: { on: boolean; m: any }) => ({
    type: 'offer', challengeid: id, name, description: '',
    rewardhead: `Reward ${name}`, rewarddescription: 'Seeded reward', rewardlink: 'https://example.com/wcp-reward',
    ...(message ? { sendmessage: message.on, offermessage: message.m } : {}),
  });
  await col('workshopconfiguration').doc(W).set({
    docid: W, active: false, webactive: false, workshoptype: 'liveworkshop', workshopcompleted: false,
    triggerFunction: false, created: now, testrunid: RUN, _testdata: true,
    detailpage: { type: 'workshop', title: `WCP Workshop ${RUN}`, description: '<p>Seeded for WCP.</p>',
      registrationStartDate: now, registrationEndDate: now, workshopStartDate: now, workshopEndDate: now },
    challenges: [
      { type: 'zoomcall', challengeid: Z0, heading: HEAD.z0, subheading: 'Call', zoomlink: 'https://example.com/wcp-zoom', challenges: [],
        ...(stored ? { showpopup: true, showpopupat: STORED.showpopupat, popup: STORED.popup } : {}) },
      { type: 'zoomcall', challengeid: Z1, heading: HEAD.z1, subheading: 'Call', zoomlink: 'https://example.com/wcp-zoom-quiet', challenges: [] },
      { type: 'challenge', challengeid: C0, heading: HEAD.c0, subheading: 'Day', challenges: [
        offer(OFFER_A, NAMES.offerA, stored ? { on: true, m: STORED.offerA } : undefined),
        { type: 'video', challengeid: VIDEO, name: NAMES.video, description: '' },
        offer(OFFER_B, NAMES.offerB, stored ? { on: false, m: STORED.offerB } : undefined),
      ] },
    ],
  });
  const docs = mailDocs();
  for (const id of Object.keys(docs)) await col('email templates').doc(id).set(docs[id]);
}

/** What classify/eventwati held before the test (emulator data; kept in memory only, never logged). */
let eventWatiBefore: { exists: boolean; data: any } | null = null;

async function seedFakeEventWati(): Promise<void> {
  const ref = col('classify').doc('eventwati');
  const snap = await ref.get();
  const mine = snap.exists && (snap.data() || {}).testrunid === RUN && (snap.data() || {})._testdata === true;
  eventWatiBefore = { exists: snap.exists && !mine, data: snap.exists && !mine ? snap.data() : null };
  await ref.set({ apikey: FAKE_WATI.apikey, serverid: FAKE_WATI.serverid, testrunid: RUN, _testdata: true });
}

async function restoreEventWati(): Promise<void> {
  if (!eventWatiBefore) return;
  const ref = col('classify').doc('eventwati');
  if (eventWatiBefore.exists) await ref.set(eventWatiBefore.data);
  else await ref.delete();
  eventWatiBefore = null;
}

async function cleanWorld(): Promise<void> {
  await col('workshopconfiguration').doc(W).delete().catch(() => undefined);
  for (const m of Object.values(MAIL)) await col('email templates').doc(m.id).delete().catch(() => undefined);
  await restoreEventWati();
}

interface WatiStub { mode: 'ok' | 'fail'; calls: { url: string; auth: string }[] }

/** Answers every live-mt-server.wati.io request in the browser — nothing reaches WATI. */
async function stubWati(page: Page): Promise<WatiStub> {
  const stub: WatiStub = { mode: 'ok', calls: [] };
  await page.route(WATI_HOST, async (route: Route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS, body: '' });
    const headers = await req.allHeaders();
    stub.calls.push({ url: req.url(), auth: headers['authorization'] || '' });
    if (!req.url().includes('/api/v1/getMessageTemplates')) {
      return route.fulfill({ status: 404, headers: CORS, contentType: 'application/json', body: '{"error":"not stubbed"}' });
    }
    if (stub.mode === 'fail') {
      return route.fulfill({ status: 503, headers: CORS, contentType: 'application/json', body: '{"error":"stubbed outage"}' });
    }
    return route.fulfill({
      status: 200, headers: CORS, contentType: 'application/json',
      body: JSON.stringify({ result: 'success', messageTemplates: WATI_TEMPLATES, link: { total: WATI_TEMPLATES.length } }),
    });
  });
  return stub;
}

// ── page helpers (set / activity ids only — every test id stays literal at its call site) ──
const isOn = /(^|\s)on(\s|$)/;
const isError = /(^|\s)error(\s|$)/;

function setBox(page: Page, id: string): Locator { return page.locator(`section[id="set-${id}"]`); }
function actBox(set: Locator, id: string): Locator { return set.locator(`[data-activity-id="${id}"]`); }
/** The variable row(s) whose name is [key] — WATI and email rows are told apart by the hook asked for inside. */
function varRow(box: Locator, key: string): Locator {
  return box.locator('.list-row').filter({ has: box.page().locator(`[title="${key}"]`) });
}
/** The variable names a block shows, in order ('WATI message' or 'Email message'). */
async function keysOf(box: Locator, label: 'WATI message' | 'Email message'): Promise<string[]> {
  const field = box.locator('.field').filter({ has: box.page().locator('.label', { hasText: label }) });
  return field.locator('.list-row .w110').evaluateAll((els) => els.map((e) => e.getAttribute('title') || ''));
}

async function openEditor(page: Page): Promise<void> {
  await page.goto(`/workshopconfig/${W}`, { waitUntil: 'domcontentloaded' });
  const tab = page.locator('.tabs .tab', { hasText: 'Challenges' });
  await expect(tab, 'the Challenges tab renders for someone who can edit').toBeVisible({ timeout: 60_000 });
  await tab.click();
  await expect(setBox(page, Z0).getByTestId('wc1-toggle-set-10'), 'the seeded curriculum loaded')
    .toContainText(HEAD.z0, { timeout: 30_000 });
}

async function openSet(page: Page, id: string): Promise<Locator> {
  const box = setBox(page, id);
  await box.getByTestId('wc1-toggle-set-10').click();
  await expect(box.locator('.sec-body'), `set ${id} opens`).toBeVisible();
  return box;
}

async function openAct(set: Locator, id: string): Promise<Locator> {
  const box = actBox(set, id);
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

async function storedDoc(): Promise<any> { return (await getDoc('workshopconfiguration', W)) as any; }
function setOf(d: any, id: string): any { return (d?.challenges || []).find((s: any) => s.challengeid === id); }
function actOf(d: any, setId: string, actId: string): any { return (setOf(d, setId)?.challenges || []).find((a: any) => a.challengeid === actId); }
function expectNoKeys(obj: any, keys: string[], label: string): void {
  expect(obj, `${label}: present in the saved curriculum`).toBeTruthy();
  for (const k of keys) expect(Object.prototype.hasOwnProperty.call(obj, k), `${label}: no "${k}"`).toBe(false);
}

test.describe('Workshop editor — Zoom call popup + offer "Enable send message" (WhatsApp / email)', () => {
  let guard: ConsoleGuard | null = null;
  let stub: WatiStub;
  let seeded = false;
  let extraIgnorable: RegExp[] = [];

  test.beforeEach(async ({ page }) => {
    test.skip(!process.env.FIRESTORE_EMULATOR_HOST, 'emulator only: seeds a fake classify/eventwati');
    extraIgnorable = [];
    guard = attachConsoleGuard(page);
    // The round trips reload only after a confirmed save (nothing unsaved), so a beforeunload prompt can only be
    // noise; any other dialog is still dismissed as Playwright would by default.
    page.on('dialog', (d) => { void (d.type() === 'beforeunload' ? d.accept() : d.dismiss()); });
    await installWshopStubs(page);
    stub = await stubWati(page);   // registered last, so it answers WATI before the shared empty-list stub
    seeded = true;
    await seedFakeEventWati();
  });

  test.afterEach(async () => {
    if (seeded) await cleanWorld();
    seeded = false;
    if (guard) assertNoFatal(guard, 'workshop editor call popup: no fatal console errors / pageerrors', extraIgnorable);
    guard = null;
  });

  test('WCP-01 Zoom call popup: Show popup, texts, a WATI and an email template with their values — saved exactly, back after reload', async ({ page }) => {
    test.setTimeout(240_000);
    await seedWorld('fresh');
    const P = {
      title: `Keep going ${RUN}`, description: 'You are halfway through the call.\nBook your next session.',
      button: 'Book now', link: 'https://example.com/wcp-book',
      wati: { name: 'Asha', link: 'https://example.com/wcp-join' },
      mail: { name: '{{name}}', cta: 'https://example.com/wcp-mail-cta' },
    };

    await loginAsWshopAdmin(page);
    await openEditor(page);

    // [NEGATIVE CONTROL first] Z1: off shows no fields; on without a second blocks; off again hides them.
    const z1 = await openSet(page, Z1);
    await expect(z1.getByTestId('wc1-popup-show'), 'WCP-01: Show popup starts off').not.toHaveClass(isOn);
    await expect(z1.getByTestId('wc1-popup-title'), 'WCP-01: no popup fields while off').toHaveCount(0);
    await z1.getByTestId('wc1-popup-show').click();
    await expect(z1.getByTestId('wc1-popup-show')).toHaveClass(isOn);
    await expect(z1.getByTestId('wc1-popup-title'), 'WCP-01: on shows the popup fields').toBeVisible();
    await expectBlocked(page, 'Set 2 popup: "Popup at" is empty', 'WCP-01 (on, no second)');
    await z1.getByTestId('wc1-popup-show').click();
    await expect(z1.getByTestId('wc1-popup-show')).not.toHaveClass(isOn);
    await expect(z1.getByTestId('wc1-popup-title'), 'WCP-01: off again hides them').toHaveCount(0);

    // Z0: the popup itself.
    const z0 = await openSet(page, Z0);
    await expect(z0.getByTestId('wc1-popup-at'), 'WCP-01: no "Popup at" while off').toHaveCount(0);
    await z0.getByTestId('wc1-popup-show').click();
    await expect(z0.getByTestId('wc1-popup-show')).toHaveClass(isOn);
    await expectBlocked(page, 'Set 1 popup: "Popup at" is empty', 'WCP-01 (Z0 on, no second)');
    await expect(z0.getByTestId('wc1-popup-at').locator('..'), 'WCP-01: the empty second is flagged').toHaveClass(isError);
    await z0.getByTestId('wc1-popup-at').fill('95');
    await expect(z0.locator('.clock'), 'WCP-01: the second as the recording clock').toHaveText('1:35');
    await expect(page.getByTestId('wc1-save-challenges-page-61'), 'WCP-01: with a second the popup is saveable').toBeVisible();
    await z0.getByTestId('wc1-popup-title').fill(P.title);
    await z0.getByTestId('wc1-popup-description').fill(P.description);
    await z0.getByTestId('wc1-popup-button').fill(P.button);
    await z0.getByTestId('wc1-popup-link').fill(`  ${P.link}  `);

    // WATI: approved only, one per name, newest wins.
    await expect(z0.getByTestId('wc1-popup-watitemplate')).toContainText('Select a template');
    await z0.getByTestId('wc1-popup-watitemplate').click();
    await expect(z0.getByTestId('wc1-popup-wati-pick'), 'WCP-01: two approved names (pending left out, duplicate merged)').toHaveCount(2);
    await expect(z0.getByTestId('wc1-popup-wati-retry'), 'WCP-01: the list loaded — no Retry').toHaveCount(0);
    await expect(z0.getByTestId('wc1-popup-wati-pick').filter({ hasText: TPL.pending }), 'WCP-01: NEGATIVE — a pending template').toHaveCount(0);
    await expect(z0.getByTestId('wc1-popup-wati-pick').filter({ hasText: TPL.offer })).toContainText('Utility');
    const popupTpl = z0.getByTestId('wc1-popup-wati-pick').filter({ hasText: TPL.popup });
    await expect(popupTpl, 'WCP-01: one row for the twice-listed name').toHaveCount(1);
    await expect(popupTpl, 'WCP-01: its category, as words').toContainText('Marketing');
    await popupTpl.click();
    await expect(z0.getByTestId('wc1-popup-wati-pick'), 'WCP-01: picking closes the list').toHaveCount(0);
    await expect(z0.getByTestId('wc1-popup-watitemplate')).toContainText(TPL.popup);
    await expect.poll(() => keysOf(z0, 'WATI message'), 'WCP-01: rows = the newest version\'s variables, in order').toEqual(['name', 'link']);
    await expect(z0.getByTestId('wc1-popup-wati-value')).toHaveCount(2);
    await expect(z0.getByTestId('wc1-popup-wati-remove'), 'WCP-01: nothing to remove on a fresh pick').toHaveCount(0);
    await expectBlocked(page, 'Set 1 popup: WATI variable "name" has no value', 'WCP-01 (blank WATI name)');
    await varRow(z0, 'name').getByTestId('wc1-popup-wati-value').fill(P.wati.name);
    await expectBlocked(page, 'Set 1 popup: WATI variable "link" has no value', 'WCP-01 (blank WATI link)');
    await varRow(z0, 'link').getByTestId('wc1-popup-wati-value').fill(P.wati.link);
    await expect(page.getByTestId('wc1-save-challenges-page-61'), 'WCP-01: every WATI variable filled').toBeVisible();

    // Clear, then the same template again: the typed values come back.
    await z0.getByTestId('wc1-popup-watitemplate').click();
    await z0.getByTestId('wc1-popup-wati-clear').click();
    await expect(z0.getByTestId('wc1-popup-wati-value'), 'WCP-01: Clear drops the rows').toHaveCount(0);
    await expect(z0.getByTestId('wc1-popup-watitemplate')).toContainText('Select a template');
    await z0.getByTestId('wc1-popup-watitemplate').click();
    await z0.getByTestId('wc1-popup-wati-pick').filter({ hasText: TPL.popup }).click();
    await expect(varRow(z0, 'name').getByTestId('wc1-popup-wati-value'), 'WCP-01: re-pick remembers name').toHaveValue(P.wati.name);
    await expect(varRow(z0, 'link').getByTestId('wc1-popup-wati-value'), 'WCP-01: re-pick remembers link').toHaveValue(P.wati.link);

    // Email: active + Postmark-approved + unedited only.
    await expect(z0.getByTestId('wc1-popup-emailtemplate')).toContainText('Select a template');
    await z0.getByTestId('wc1-popup-emailtemplate').click();
    const popupMail = z0.getByTestId('wc1-popup-email-pick').filter({ hasText: MAIL.popup.name });
    await expect(popupMail, 'WCP-01: the usable email template is offered').toBeVisible();
    await expect(popupMail, 'WCP-01: with its distinct variable count').toContainText('2 variables');
    await expect(z0.getByTestId('wc1-popup-email-retry'), 'WCP-01: the email list loaded — no Retry').toHaveCount(0);
    for (const negative of [MAIL.edited.name, MAIL.rejected.name, MAIL.pending.name]) {
      await expect(z0.getByTestId('wc1-popup-email-pick').filter({ hasText: negative }), `WCP-01: NEGATIVE — ${negative} not offered`).toHaveCount(0);
    }
    await popupMail.click();
    await expect(z0.getByTestId('wc1-popup-emailtemplate'), 'WCP-01: the picker shows the template name').toContainText(MAIL.popup.name);
    await expect.poll(() => keysOf(z0, 'Email message'), 'WCP-01: email rows = its variables, once each').toEqual(['name', 'cta_link']);
    await expect(z0.getByTestId('wc1-popup-email-remove')).toHaveCount(0);
    await expectBlocked(page, 'Set 1 popup: Email variable "name" has no value', 'WCP-01 (blank email name)');
    await varRow(z0, 'name').getByTestId('wc1-popup-email-value').fill(P.mail.name);
    await varRow(z0, 'cta_link').getByTestId('wc1-popup-email-value').fill(P.mail.cta);
    await saveCurriculum(page, 'WCP-01');

    const after = await storedDoc();
    const z0doc = setOf(after, Z0);
    expect(z0doc?.showpopup, 'WCP-01: showpopup').toBe(true);
    expect(z0doc?.showpopupat, 'WCP-01: showpopupat, a number of seconds').toBe(95);
    expect(z0doc?.popup, 'WCP-01: the popup map, exactly').toEqual({
      title: P.title, description: P.description, buttonname: P.button, link: P.link,
      watitemplate: TPL.popup, watimessage: { name: P.wati.name, link: P.wati.link },
      emailtemplate: MAIL.popup.id, emailmessage: { name: P.mail.name, cta_link: P.mail.cta },
    });
    expectNoKeys(setOf(after, Z1), ['showpopup', 'showpopupat', 'popup'], 'WCP-01 NEGATIVE (Z1 switched on and off)');
    for (const id of [OFFER_A, VIDEO, OFFER_B]) expectNoKeys(actOf(after, C0, id), ['sendmessage', 'offermessage'], `WCP-01 NEGATIVE (${id})`);
    expect(stub.calls, 'WCP-01: the template list was read once, from the classify/eventwati account')
      .toEqual([{ url: WATI_URL, auth: `Bearer ${FAKE_WATI.apikey}` }]);

    // [ROUND TRIP] reload: what was saved comes back.
    await openEditor(page);
    const z0b = await openSet(page, Z0);
    await expect(z0b.getByTestId('wc1-popup-show'), 'WCP-01 reload: on').toHaveClass(isOn);
    await expect(z0b.getByTestId('wc1-popup-at')).toHaveValue('95');
    await expect(z0b.locator('.clock')).toHaveText('1:35');
    await expect(z0b.getByTestId('wc1-popup-title')).toHaveValue(P.title);
    await expect(z0b.getByTestId('wc1-popup-description')).toHaveValue(P.description);
    await expect(z0b.getByTestId('wc1-popup-button')).toHaveValue(P.button);
    await expect(z0b.getByTestId('wc1-popup-link'), 'WCP-01 reload: the trimmed link').toHaveValue(P.link);
    await expect(z0b.getByTestId('wc1-popup-watitemplate')).toContainText(TPL.popup);
    await expect(varRow(z0b, 'name').getByTestId('wc1-popup-wati-value')).toHaveValue(P.wati.name);
    await expect(varRow(z0b, 'link').getByTestId('wc1-popup-wati-value')).toHaveValue(P.wati.link);
    await expect(z0b.getByTestId('wc1-popup-emailtemplate'), 'WCP-01 reload: the email template by name').toContainText(MAIL.popup.name);
    await expect(varRow(z0b, 'name').getByTestId('wc1-popup-email-value')).toHaveValue(P.mail.name);
    await expect(varRow(z0b, 'cta_link').getByTestId('wc1-popup-email-value')).toHaveValue(P.mail.cta);
    const z1b = await openSet(page, Z1);
    await expect(z1b.getByTestId('wc1-popup-show'), 'WCP-01 reload: NEGATIVE — Z1 still off').not.toHaveClass(isOn);
  });

  test('WCP-02 offer Enable send message: WATI + email message saved on that offer only, back after reload', async ({ page }) => {
    test.setTimeout(240_000);
    await seedWorld('fresh');
    const V = { code: 'WELCOME15', name: 'Friend', mailName: '{{name}}', mailCode: 'WELCOME15-MAIL' };

    await loginAsWshopAdmin(page);
    await openEditor(page);
    const c0 = await openSet(page, C0);

    const video = await openAct(c0, VIDEO);
    await expect(video.getByTestId('wc1-offer-sendmessage'), 'WCP-02: NEGATIVE — a video activity has no send-message toggle').toHaveCount(0);
    const offer = await openAct(c0, OFFER_A);
    await expect(offer.getByTestId('wc1-offer-sendmessage'), 'WCP-02: an offer has it').toBeVisible();
    await expect(offer.getByTestId('wc1-offer-sendmessage'), 'WCP-02: off by default').not.toHaveClass(isOn);
    await expect(offer.getByTestId('wc1-offer-watitemplate'), 'WCP-02: no pickers while off').toHaveCount(0);

    await offer.getByTestId('wc1-offer-sendmessage').click();
    await expect(offer.getByTestId('wc1-offer-sendmessage')).toHaveClass(isOn);
    await expectBlocked(page, 'Set 3 activity 1 message: No WATI or email template chosen', 'WCP-02 (on, nothing chosen)');
    await expect(offer.getByTestId('wc1-offer-watitemplate'), 'WCP-02: the WATI picker is flagged').toHaveClass(isError);
    await expect(offer.getByTestId('wc1-offer-emailtemplate'), 'WCP-02: the email picker is flagged').toHaveClass(isError);
    await expect(offer.locator('.act-head .dot-err'), 'WCP-02: the activity says why').toHaveAttribute('title', 'No WATI or email template chosen');

    await offer.getByTestId('wc1-offer-watitemplate').click();
    await expect(offer.getByTestId('wc1-offer-wati-pick'), 'WCP-02: the same approved list').toHaveCount(2);
    await expect(offer.getByTestId('wc1-offer-wati-retry'), 'WCP-02: loaded — no Retry').toHaveCount(0);
    await offer.getByTestId('wc1-offer-wati-pick').filter({ hasText: TPL.offer }).click();
    await expect(offer.getByTestId('wc1-offer-watitemplate')).toContainText(TPL.offer);
    await expect(offer.getByTestId('wc1-offer-watitemplate'), 'WCP-02: no longer flagged').not.toHaveClass(isError);
    await expect.poll(() => keysOf(offer, 'WATI message'), 'WCP-02: WATI rows').toEqual(['offer_code', 'name']);
    await expect(offer.getByTestId('wc1-offer-wati-remove')).toHaveCount(0);
    await expectBlocked(page, 'Set 3 activity 1 message: WATI variable "offer_code" has no value', 'WCP-02 (blank WATI var)');
    await varRow(offer, 'offer_code').getByTestId('wc1-offer-wati-value').fill(V.code);
    await varRow(offer, 'name').getByTestId('wc1-offer-wati-value').fill(V.name);

    await offer.getByTestId('wc1-offer-emailtemplate').click();
    const offerMail = offer.getByTestId('wc1-offer-email-pick').filter({ hasText: MAIL.offer.name });
    await expect(offerMail).toBeVisible();
    await expect(offer.getByTestId('wc1-offer-email-retry'), 'WCP-02: the email list loaded — no Retry').toHaveCount(0);
    await expect(offer.getByTestId('wc1-offer-email-pick').filter({ hasText: MAIL.edited.name }), 'WCP-02: NEGATIVE — an edited template').toHaveCount(0);
    await offerMail.click();
    await expect(offer.getByTestId('wc1-offer-emailtemplate')).toContainText(MAIL.offer.name);
    await expect.poll(() => keysOf(offer, 'Email message'), 'WCP-02: email rows').toEqual(['name', 'offer_code']);
    await expect(offer.getByTestId('wc1-offer-email-remove')).toHaveCount(0);
    await varRow(offer, 'name').getByTestId('wc1-offer-email-value').fill(V.mailName);
    await varRow(offer, 'offer_code').getByTestId('wc1-offer-email-value').fill(V.mailCode);
    await expect(offer.locator('.act-head .dot-err'), 'WCP-02: nothing left to flag').toHaveCount(0);
    await saveCurriculum(page, 'WCP-02');

    const after = await storedDoc();
    const a = actOf(after, C0, OFFER_A);
    expect(a?.sendmessage, 'WCP-02: sendmessage').toBe(true);
    expect(a?.offermessage, 'WCP-02: the offer message, exactly').toEqual({
      watitemplate: TPL.offer, watimessage: { offer_code: V.code, name: V.name },
      emailtemplate: MAIL.offer.id, emailmessage: { name: V.mailName, offer_code: V.mailCode },
    });
    expectNoKeys(actOf(after, C0, VIDEO), ['sendmessage', 'offermessage'], 'WCP-02 NEGATIVE (video)');
    expectNoKeys(actOf(after, C0, OFFER_B), ['sendmessage', 'offermessage'], 'WCP-02 NEGATIVE (offer never enabled)');
    for (const id of [Z0, Z1]) expectNoKeys(setOf(after, id), ['showpopup', 'showpopupat', 'popup'], `WCP-02 NEGATIVE (${id})`);

    // [ROUND TRIP]
    await openEditor(page);
    const c0b = await openSet(page, C0);
    const offerR = await openAct(c0b, OFFER_A);
    await expect(offerR.getByTestId('wc1-offer-sendmessage'), 'WCP-02 reload: on').toHaveClass(isOn);
    await expect(offerR.getByTestId('wc1-offer-watitemplate')).toContainText(TPL.offer);
    await expect(varRow(offerR, 'offer_code').getByTestId('wc1-offer-wati-value')).toHaveValue(V.code);
    await expect(varRow(offerR, 'name').getByTestId('wc1-offer-wati-value')).toHaveValue(V.name);
    await expect(offerR.getByTestId('wc1-offer-emailtemplate'), 'WCP-02 reload: by name').toContainText(MAIL.offer.name);
    await expect(varRow(offerR, 'name').getByTestId('wc1-offer-email-value')).toHaveValue(V.mailName);
    await expect(varRow(offerR, 'offer_code').getByTestId('wc1-offer-email-value')).toHaveValue(V.mailCode);
  });

  test('WCP-03 a stored variable the template lacks is marked and removable; removing it saves exactly the rest', async ({ page }) => {
    test.setTimeout(180_000);
    await seedWorld('stored');

    await loginAsWshopAdmin(page);
    await openEditor(page);
    const z0 = await openSet(page, Z0);
    await expect(z0.getByTestId('wc1-popup-show'), 'WCP-03: the stored popup opens on').toHaveClass(isOn);
    await expect(z0.getByTestId('wc1-popup-at')).toHaveValue(String(STORED.showpopupat));
    await expect(z0.locator('.clock'), 'WCP-03: 3690 s as the recording clock').toHaveText('1:01:30');
    await expect.poll(() => keysOf(z0, 'WATI message'), 'WCP-03: template variables first, then the stored extra')
      .toEqual(['name', 'link', 'old_slot']);
    await expect(z0.getByTestId('wc1-popup-wati-value'), 'WCP-03: the template\'s variables stay editable').toHaveCount(2);
    await expect(z0.getByTestId('wc1-popup-wati-remove'), 'WCP-03: only the extra can be removed').toHaveCount(1);
    await expect(varRow(z0, 'old_slot'), 'WCP-03: marked').toContainText('Not in template');
    await expect.poll(() => keysOf(z0, 'Email message')).toEqual(['name', 'cta_link', 'old_var']);
    await expect(z0.getByTestId('wc1-popup-email-value')).toHaveCount(2);
    await expect(z0.getByTestId('wc1-popup-email-remove')).toHaveCount(1);
    await expect(varRow(z0, 'old_var')).toContainText('Not in template');
    await expect(page.getByTestId('wc1-button-59'), 'WCP-03: lining the rows up does not mark the curriculum edited').toBeVisible();

    await varRow(z0, 'old_slot').getByTestId('wc1-popup-wati-remove').click();
    await expect.poll(() => keysOf(z0, 'WATI message')).toEqual(['name', 'link']);
    await expect(z0.getByTestId('wc1-popup-wati-remove')).toHaveCount(0);
    await varRow(z0, 'old_var').getByTestId('wc1-popup-email-remove').click();
    await expect.poll(() => keysOf(z0, 'Email message')).toEqual(['name', 'cta_link']);
    await expect(z0.getByTestId('wc1-popup-email-remove')).toHaveCount(0);

    const c0 = await openSet(page, C0);
    const offer = await openAct(c0, OFFER_A);
    await expect(offer.getByTestId('wc1-offer-sendmessage')).toHaveClass(isOn);
    await expect.poll(() => keysOf(offer, 'WATI message')).toEqual(['offer_code', 'name', 'gone_slot']);
    await expect(offer.getByTestId('wc1-offer-wati-value')).toHaveCount(2);
    await expect(offer.getByTestId('wc1-offer-wati-remove')).toHaveCount(1);
    await varRow(offer, 'gone_slot').getByTestId('wc1-offer-wati-remove').click();
    await expect.poll(() => keysOf(offer, 'WATI message')).toEqual(['offer_code', 'name']);
    await expect.poll(() => keysOf(offer, 'Email message')).toEqual(['name', 'offer_code', 'gone_var']);
    await expect(offer.getByTestId('wc1-offer-email-value')).toHaveCount(2);
    await expect(offer.getByTestId('wc1-offer-email-remove')).toHaveCount(1);
    await varRow(offer, 'gone_var').getByTestId('wc1-offer-email-remove').click();
    await expect.poll(() => keysOf(offer, 'Email message')).toEqual(['name', 'offer_code']);
    await saveCurriculum(page, 'WCP-03');

    const after = await storedDoc();
    const z0doc = setOf(after, Z0);
    expect(z0doc?.showpopup).toBe(true);
    expect(z0doc?.showpopupat, 'WCP-03: the second survives').toBe(STORED.showpopupat);
    expect(z0doc?.popup, 'WCP-03: exactly the extras dropped').toEqual({
      ...STORED.popup,
      watimessage: { name: STORED.popup.watimessage.name, link: STORED.popup.watimessage.link },
      emailmessage: { name: STORED.popup.emailmessage.name, cta_link: STORED.popup.emailmessage.cta_link },
    });
    const a = actOf(after, C0, OFFER_A);
    expect(a?.sendmessage).toBe(true);
    expect(a?.offermessage, 'WCP-03: the offer\'s extras dropped').toEqual({
      watitemplate: TPL.offer, watimessage: { offer_code: 'SAVE10', name: 'Friend' },
      emailtemplate: MAIL.offer.id, emailmessage: { name: '{{name}}', offer_code: 'SAVE10' },
    });
    const b = actOf(after, C0, OFFER_B);
    expect(b?.sendmessage, 'WCP-03: the untouched offer stays off').toBe(false);
    expect(b?.offermessage, 'WCP-03: and keeps its message').toEqual(STORED.offerB);
  });

  test('WCP-04 Clear empties a channel; an offer left with no template blocks until Enable send message is off', async ({ page }) => {
    test.setTimeout(180_000);
    await seedWorld('stored');

    await loginAsWshopAdmin(page);
    await openEditor(page);
    const z0 = await openSet(page, Z0);
    await expect(z0.getByTestId('wc1-popup-watitemplate')).toContainText(TPL.popup);
    await z0.getByTestId('wc1-popup-watitemplate').click();
    await expect(z0.locator('.pop'), 'WCP-04: the picker names the chosen template').toContainText(`Selected: ${TPL.popup}`);
    await z0.getByTestId('wc1-popup-wati-clear').click();
    await expect(z0.getByTestId('wc1-popup-wati-value'), 'WCP-04: popup WATI rows gone').toHaveCount(0);
    await expect(z0.getByTestId('wc1-popup-wati-remove'), 'WCP-04: the stored extra goes too').toHaveCount(0);
    await expect(z0.getByTestId('wc1-popup-watitemplate')).toContainText('Select a template');
    await expect(z0.getByTestId('wc1-popup-emailtemplate')).toContainText(MAIL.popup.name);
    await z0.getByTestId('wc1-popup-emailtemplate').click();
    await z0.getByTestId('wc1-popup-email-clear').click();
    await expect(z0.getByTestId('wc1-popup-email-value'), 'WCP-04: popup email rows gone').toHaveCount(0);
    await expect(z0.getByTestId('wc1-popup-email-remove')).toHaveCount(0);
    await expect(z0.getByTestId('wc1-popup-emailtemplate')).toContainText('Select a template');

    const c0 = await openSet(page, C0);
    const offer = await openAct(c0, OFFER_A);
    await offer.getByTestId('wc1-offer-watitemplate').click();
    await offer.getByTestId('wc1-offer-wati-clear').click();
    await expect(offer.getByTestId('wc1-offer-wati-value'), 'WCP-04: offer WATI rows gone').toHaveCount(0);
    await expect(offer.getByTestId('wc1-offer-watitemplate')).toContainText('Select a template');
    // the email channel still sends, so this is saveable
    await saveCurriculum(page, 'WCP-04 (clears)');

    let after = await storedDoc();
    let z0doc = setOf(after, Z0);
    expect(z0doc?.showpopup).toBe(true);
    expect(z0doc?.showpopupat).toBe(STORED.showpopupat);
    expect(z0doc?.popup, 'WCP-04: both popup channels saved empty, the texts kept').toEqual({
      ...STORED.popup, watitemplate: '', watimessage: {}, emailtemplate: '', emailmessage: {},
    });
    let a = actOf(after, C0, OFFER_A);
    expect(a?.sendmessage).toBe(true);
    expect(a?.offermessage, 'WCP-04: the offer\'s WATI side empty, its email kept').toEqual({
      watitemplate: '', watimessage: {}, emailtemplate: MAIL.offer.id, emailmessage: STORED.offerA.emailmessage,
    });

    // [NEGATIVE] nothing on either channel while on → blocked
    await offer.getByTestId('wc1-offer-emailtemplate').click();
    await offer.getByTestId('wc1-offer-email-clear').click();
    await expect(offer.getByTestId('wc1-offer-email-value')).toHaveCount(0);
    await expectBlocked(page, 'Set 3 activity 1 message: No WATI or email template chosen', 'WCP-04 (both cleared)');
    await offer.getByTestId('wc1-offer-sendmessage').click();
    await expect(offer.getByTestId('wc1-offer-sendmessage')).not.toHaveClass(isOn);
    await expect(offer.getByTestId('wc1-offer-watitemplate'), 'WCP-04: off hides the pickers').toHaveCount(0);
    await saveCurriculum(page, 'WCP-04 (off)');

    await expect.poll(async () => {
      const d = await storedDoc();
      const x = actOf(d, C0, OFFER_A) || {};
      return ['sendmessage', 'offermessage'].filter((k) => Object.prototype.hasOwnProperty.call(x, k));
    }, 'WCP-04: an offer switched off with nothing chosen saves neither key').toEqual([]);
    after = await storedDoc();
    a = actOf(after, C0, OFFER_A);
    expect(a?.type).toBe('offer');
    const b = actOf(after, C0, OFFER_B);
    expect(b?.sendmessage, 'WCP-04: the other offer untouched').toBe(false);
    expect(b?.offermessage).toEqual(STORED.offerB);
    z0doc = setOf(after, Z0);
    expect(z0doc?.popup?.title, 'WCP-04: the popup texts survive the second save').toBe(STORED.popup.title);
  });

  test('WCP-05 changing an offer\'s type empties its message (Keep leaves it); the other offer survives', async ({ page }) => {
    test.setTimeout(180_000);
    await seedWorld('stored');

    await loginAsWshopAdmin(page);
    await openEditor(page);
    const c0 = await openSet(page, C0);
    const offer = await openAct(c0, OFFER_A);
    await expect(offer.getByTestId('wc1-offer-sendmessage')).toHaveClass(isOn);
    await expect(offer.getByTestId('wc1-offer-watitemplate')).toContainText(TPL.offer);
    await expect(varRow(offer, 'offer_code').getByTestId('wc1-offer-wati-value'), 'WCP-05: stored value shown').toHaveValue('SAVE10');

    const dialogTitle = page.locator('.overlay .dlg-title');
    // Keep → nothing changes
    await offer.getByTestId('wc1-toggle-popover-28').click();
    await offer.getByTestId('wc1-change-activity-type-29').filter({ hasText: /^\s*Note\s*$/ }).click();
    await expect(dialogTitle, 'WCP-05: a type change with a message asks first').toHaveText('Change type to Note?');
    await page.getByTestId('wc1-answer-confirm-67').click();
    await expect(dialogTitle).toHaveCount(0);
    await expect(offer.locator('.act-head .badge').first(), 'WCP-05: Keep leaves it an offer').toHaveText('Offer');
    await expect(offer.getByTestId('wc1-offer-sendmessage'), 'WCP-05: Keep leaves the toggle on').toHaveClass(isOn);
    await expect(offer.getByTestId('wc1-offer-watitemplate')).toContainText(TPL.offer);

    // Change type → Note: the send-message section goes
    await offer.getByTestId('wc1-toggle-popover-28').click();
    await offer.getByTestId('wc1-change-activity-type-29').filter({ hasText: /^\s*Note\s*$/ }).click();
    await expect(dialogTitle).toHaveText('Change type to Note?');
    await page.getByTestId('wc1-answer-confirm-68').click();
    await expect(dialogTitle).toHaveCount(0);
    await expect(offer.locator('.act-head .badge').first()).toHaveText('Note');
    await expect(offer.getByTestId('wc1-offer-sendmessage'), 'WCP-05: a note has no send message').toHaveCount(0);

    // …and back to Offer: emptied and forgotten
    await offer.getByTestId('wc1-toggle-popover-28').click();
    await offer.getByTestId('wc1-change-activity-type-29').filter({ hasText: /^\s*Offer\s*$/ }).click();
    await expect(dialogTitle, 'WCP-05: nothing left to clear, so no question').toHaveCount(0);
    await expect(offer.locator('.act-head .badge').first()).toHaveText('Offer');
    await expect(offer.getByTestId('wc1-offer-sendmessage'), 'WCP-05: the toggle came back off').not.toHaveClass(isOn);
    await offer.getByTestId('wc1-offer-sendmessage').click();
    await expect(offer.getByTestId('wc1-offer-watitemplate'), 'WCP-05: no WATI template').toContainText('Select a template');
    await expect(offer.getByTestId('wc1-offer-emailtemplate'), 'WCP-05: no email template').toContainText('Select a template');
    await expect(offer.getByTestId('wc1-offer-wati-value')).toHaveCount(0);
    await expect(offer.getByTestId('wc1-offer-email-value')).toHaveCount(0);
    await offer.getByTestId('wc1-offer-watitemplate').click();
    await offer.getByTestId('wc1-offer-wati-pick').filter({ hasText: TPL.offer }).click();
    await expect(varRow(offer, 'offer_code').getByTestId('wc1-offer-wati-value'), 'WCP-05: the old value is forgotten').toHaveValue('');
    await expect(varRow(offer, 'name').getByTestId('wc1-offer-wati-value')).toHaveValue('');
    await offer.getByTestId('wc1-offer-watitemplate').click();
    await offer.getByTestId('wc1-offer-wati-clear').click();
    await offer.getByTestId('wc1-offer-sendmessage').click();
    await expect(offer.getByTestId('wc1-offer-sendmessage')).not.toHaveClass(isOn);
    await saveCurriculum(page, 'WCP-05');

    const after = await storedDoc();
    const a = actOf(after, C0, OFFER_A);
    expect(a?.type, 'WCP-05: still an offer').toBe('offer');
    expect(a?.rewardhead ?? null, 'WCP-05: the type change cleared the type fields').toBeNull();
    expectNoKeys(a, ['sendmessage', 'offermessage'], 'WCP-05 (offer whose type changed)');
    const b = actOf(after, C0, OFFER_B);
    expect(b?.sendmessage, 'WCP-05: NEGATIVE CONTROL — the other offer stays off').toBe(false);
    expect(b?.offermessage, 'WCP-05: NEGATIVE CONTROL — and keeps its message').toEqual(STORED.offerB);
  });

  test('WCP-06 a failed WATI load shows Retry (popup and offer); Retry asks again and, once WATI answers, lists the templates', async ({ page }) => {
    test.setTimeout(180_000);
    await seedWorld('fresh');
    stub.mode = 'fail';
    // the app reports the failed load on purpose (ensureWatiTemplates' catch); nothing else is excused
    extraIgnorable = [/WATI templates could not be loaded: WATI getMessageTemplates answered 503/];

    await loginAsWshopAdmin(page);
    await openEditor(page);
    const z0 = await openSet(page, Z0);
    await z0.getByTestId('wc1-popup-show').click();
    await z0.getByTestId('wc1-popup-watitemplate').click();
    const popupRetry = z0.getByTestId('wc1-popup-wati-retry');
    await expect(popupRetry, 'WCP-06: the popup picker offers Retry').toBeVisible();
    await expect(z0.locator('.pop'), 'WCP-06: and says what failed').toContainText("Couldn't load the WATI templates.");
    await expect(z0.getByTestId('wc1-popup-wati-pick'), 'WCP-06: no templates to pick').toHaveCount(0);

    const n = stub.calls.length;
    await popupRetry.click();
    await expect.poll(() => stub.calls.length, 'WCP-06: Retry asks WATI again').toBe(n + 1);
    await expect(popupRetry, 'WCP-06: still failing → still Retry').toBeVisible();
    await page.keyboard.press('Escape');
    await expect(popupRetry).toHaveCount(0);

    const c0 = await openSet(page, C0);
    const offer = await openAct(c0, OFFER_A);
    await offer.getByTestId('wc1-offer-sendmessage').click();
    await offer.getByTestId('wc1-offer-watitemplate').click();
    const offerRetry = offer.getByTestId('wc1-offer-wati-retry');
    await expect(offerRetry, 'WCP-06: the offer picker offers Retry too').toBeVisible();
    await expect(offer.getByTestId('wc1-offer-wati-pick')).toHaveCount(0);

    stub.mode = 'ok';
    const m = stub.calls.length;
    await offerRetry.click();
    await expect.poll(() => stub.calls.length, 'WCP-06: Retry asks again').toBe(m + 1);
    await expect(offer.getByTestId('wc1-offer-wati-pick'), 'WCP-06: once WATI answers, the templates are listed').toHaveCount(2);
    await expect(offerRetry).toHaveCount(0);
    await offer.getByTestId('wc1-offer-wati-pick').filter({ hasText: TPL.offer }).click();
    await expect(offer.getByTestId('wc1-offer-watitemplate')).toContainText(TPL.offer);
    await expect.poll(() => keysOf(offer, 'WATI message'), 'WCP-06: and a pick works').toEqual(['offer_code', 'name']);

    await z0.getByTestId('wc1-popup-watitemplate').click();
    await expect(z0.getByTestId('wc1-popup-wati-pick'), 'WCP-06: the popup picker lists them now').toHaveCount(2);
    await expect(z0.getByTestId('wc1-popup-wati-retry'), 'WCP-06: with no Retry').toHaveCount(0);
    expect(stub.calls.every((c) => c.url === WATI_URL && c.auth === `Bearer ${FAKE_WATI.apikey}`),
      'WCP-06: every attempt went to the classify/eventwati account').toBe(true);
  });
});
