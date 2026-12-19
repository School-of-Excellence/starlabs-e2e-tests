// workshop-enrol-email.spec.ts — the enrolment email is the template chosen in Settings → Mail template
// (starlabs-angular plan specs/plans/2026-12-10-enrolment-email-from-chosen-template.md; operator 2026-12-10:
// "send mail by this Email template not static"; no template chosen → "Send no email").
//
// THE CHAIN, end to end:
//   1. an admin chooses the template and what fills each variable (/workshopconfig/:id → Settings → Mail template);
//   2. an admin enrols a person (/workshop_dashboard/:id → Enroll), which writes `workshop participant enrolled`;
//   3. the cloud function workshopenrolledwatti runs on THAT document and writes one `email archive` row
//      (type 'workshopenrolled', status 'send') — the row communication.sendBatchEmailTest sends through Postmark.
//
// HOW STEP 3 RUNS (read before changing): the trigger is NOT exported from the emulator's functions entry, on purpose.
//   · every other workshops spec that creates an 'enrolled' document would fire it, and its last step posts to
//     WATI's LIVE host (https://live-mt-server.wati.io/...) — never allowed from tests;
//   · the hub has recorded that the functions emulator does not deliver onDocumentCreated for collections whose
//     names contain spaces (queue/cf-sideeffects.spec.ts, queue/operator.spec.ts) — this collection has them.
//   So this file loads the REAL trigger from the cloud-function checkout into the test process and calls it with the
//   REAL snapshot the app wrote (`.run({ data: snapshot })`), against the emulator. Two locks keep WATI unreachable:
//   the person is on delivery hold (the trigger returns before the WhatsApp post — the email is queued before
//   that), and the checkout's own axios.post is replaced by a recorder before the module loads. Both are asserted.
//   Nothing sends the archive row: the emulator entry has no `email archive` trigger.
//
// CF-AHEAD GUARD: the cases need the cloud-function change (components/workshop.js exports queueEnrolmentEmail).
// When the checkout at $CF_PATH (default: the hub's `starlabs-cloud-function` link — what CI clones) predates it,
// the whole file is skipped with that reason. Local runs against the change: CF_PATH=../cloud-function.
// Emulator only: skipped unless FIRESTORE_EMULATOR_HOST is set (the trigger's admin SDK must never reach a project).
//
//   WEE-01  the whole chain: template + variables chosen in the UI, the person enrolled in the UI → exactly one row:
//           the chosen template (subject, body, Postmark ids), sent to the person's email, every variable filled
//           as chosen (name, workshop name, the workshop's link, the static text). No WhatsApp post (held).
//   WEE-02  [NEGATIVE] no template chosen, the OLD subject/description/live-call text still stored on the workshop →
//           no row; the trigger says why ("no email template chosen").
//   WEE-03  [NEGATIVE] the chosen template was edited and not validated again → no row; the trigger says why.
//   WEE-04  the sender follows the template's Postmark server (operator 2026-12-19): a template on the EiFlix
//           Workshop server (POSTMARK_STARLABS_V6) → the row's From is eiflix@antanoharini.com. WEE-01 is the
//           negative control (template on another server → starlabs@excellenceinstallation.com). Skipped on its own
//           when the CF checkout predates the change (no WORKSHOP_EMAIL_FROM_BY_SERVER in workshop.js).
//
// Hooks — prefixes: `ws` (workshop-settingsv2: ws-mail-*), `wd` (workshop-dashboard: wd-manualenroll-5),
// `enr` (enroll dialog: enr-*). All long-landed; no new app hook.
//
// THE SEEDED WORLD (this file's own ids; nothing shared is changed except p2's delivery hold, restored after):
//   workshopconfiguration/{W_ENROL_MAIL}  copy of W_INACTIVE + W_DASH's challenges (the dashboard needs them), own
//                                         title, no Slack channel, the old mailTemplate texts
//   email templates/{WEE_READY}           active, approved, validated — {{name}} {{workshop}} {{workshop_link}} {{signoff}}
//   email templates/{WEE_EDITED}          the same, but templatevalidated false (edited after approval)
//   email templates/{WEE_EIFLIX}          the same as READY, but on the EiFlix Workshop server (POSTMARK_STARLABS_V6)
//   profile_data/{p2}.deliveryonhold      true for this file (the value before is put back)
import { test, expect, Page, Locator } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import { createRequire } from 'module';
import { wsIds, wsProfileIds, wsMetaNames, installWshopStubs, loginAsWshopAdmin, alignWorkshopMetadataNames } from './support/wshop';
import { attachConsoleGuard, assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';
import { db, pollUntil } from '../queue/support/firestore-admin';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { TEST_PROJECT_ID, assertWritable } = require('../lib/test-project');

const RUN = process.env.WSHOP_RUNID || 'wshop';
const W = `${RUN}_W_enrolmail`;
const TITLE = `Enrol Email Workshop ${RUN}`;
const P2 = wsProfileIds.p2;
const OLD_MAIL = { subject: 'Old enrolment subject', description: 'Old enrolment description', liveCallText: 'Old live call text' };
const SIGNOFF = 'Team WEE';
const TPL = { ready: `${RUN}_wee_ready`, edited: `${RUN}_wee_edited`, eiflix: `${RUN}_wee_eiflix` };
const TPL_NAME = { ready: `WEE Ready Welcome ${RUN}`, edited: `WEE Edited Welcome ${RUN}`, eiflix: `WEE EiFlix Welcome ${RUN}` };
const FROM = { starlabs: 'starlabs@excellenceinstallation.com', eiflix: 'eiflix@antanoharini.com' };
const TEMPLATE_BASE = {
  templatemodel: ['name', 'workshop', 'workshop_link', 'signoff'],
  subject: 'Welcome to {{workshop}}',
  htmlbody: '<p>Hi {{name}}, welcome to {{workshop}}: {{workshop_link}}. {{signoff}}</p>',
  templatealias: 'wee-welcome', templateid: 'wee-welcome', postmarktemplateid: 4242, servername: 'starlabs',
  active: true, postmarkstatus: 'approved', templatevalidated: true, templatestatus: 'created',
  testrunid: RUN, _testdata: true,
};
const MAPPING = {
  name: { type: 'name' }, workshop: { type: 'workshopname' }, workshop_link: { type: 'workshopurl' },
  signoff: { type: 'static', value: SIGNOFF },
};

// ── the cloud-function checkout ─────────────────────────────────────────────────────────────────────────────────
const CF_ROOT = process.env.CF_PATH ? path.resolve(process.env.CF_PATH) : path.resolve(__dirname, '..', 'starlabs-cloud-function');
const WORKSHOP_JS = path.join(CF_ROOT, 'functions', 'components', 'workshop.js');
const CF_HAS_CHANGE = (() => {
  try { return /exports\.queueEnrolmentEmail\s*=/.test(fs.readFileSync(WORKSHOP_JS, 'utf8')); } catch { return false; }
})();

/** WEE-04 needs the sender-by-server change (2026-12-19) in the checkout. */
const CF_PICKS_SENDER = (() => {
  try { return /WORKSHOP_EMAIL_FROM_BY_SERVER/.test(fs.readFileSync(WORKSHOP_JS, 'utf8')); } catch { return false; }
})();

type Cf = { workshop: any; adminDb: any; posts: { url: string; body: any }[] };
let cf: Cf | null = null;

/**
 * Load the real trigger into this process, pointed at the emulator. axios.post is replaced BEFORE workshop.js is
 * required; the module cache gives workshop.js that same axios object, so no request can leave the process.
 */
function loadCf(): Cf {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('emulator only: FIRESTORE_EMULATOR_HOST is not set');
  const project = process.env.TEST_PROJECT || TEST_PROJECT_ID;
  assertWritable(project);
  process.env.GCLOUD_PROJECT = project;   // service.js: production === false for any non-production id
  const req = createRequire(WORKSHOP_JS);
  const axios = req('axios');
  const posts: { url: string; body: any }[] = [];
  axios.post = async (url: string, body: any) => { posts.push({ url: String(url), body }); return { data: { stubbed: true } }; };
  const workshop = req('./workshop.js');
  if (req('axios').post !== axios.post) throw new Error('the axios recorder is not the instance workshop.js uses');
  return { workshop, adminDb: req('firebase-admin').firestore(), posts };
}

/** Run workshopenrolledwatti on the document the app wrote, capturing what it logs. */
async function runTrigger(enrolledId: string): Promise<string[]> {
  const snap = await cf!.adminDb.collection('workshop participant enrolled').doc(enrolledId).get();
  expect(snap.exists, 'the enrolment the app wrote is readable by the trigger').toBe(true);
  const lines: string[] = [];
  const keep = { log: console.log, warn: console.warn, error: console.error };
  const grab = (...a: any[]) => { lines.push(a.map(x => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ')); };
  console.log = grab; console.warn = grab; console.error = grab;
  try {
    await cf!.workshop.workshopenrolledwatti.run({ data: snap, params: { docid: enrolledId } });
  } finally {
    Object.assign(console, keep);
  }
  return lines;
}

// ── the world ───────────────────────────────────────────────────────────────────────────────────────────────────
const fsdb = () => db() as any;
let p2HoldBefore: unknown = undefined;

async function seedWorld(): Promise<void> {
  const base: any = (await fsdb().collection('workshopconfiguration').doc(wsIds.W_INACTIVE).get()).data() || {};
  delete base.active;
  // W_INACTIVE has NO challenges. The workshop dashboard assumes every workshop has them: with none, enrolling
  // someone makes it throw "Cannot read properties of undefined (reading '0')" (workshop-dashboard.component.ts
  // `this.workshopData?.challenges[...]`, engine `participant.challenges[...]`) — CI 2026-12-10, WEE-01/02. Real
  // workshops carry challenges, so this one takes W_DASH's (the shape the dashboard specs run on).
  const dash: any = (await fsdb().collection('workshopconfiguration').doc(wsIds.W_DASH).get()).data() || {};
  if (!Array.isArray(dash.challenges) || !dash.challenges.length) {
    throw new Error('WEE precondition: W_DASH must carry challenges (seed-workshops.js workshopChallenges)');
  }
  await fsdb().collection('workshopconfiguration').doc(W).set({
    ...base, docid: W, detailpage: { ...(base.detailpage || {}), title: TITLE }, challenges: dash.challenges,
    workshopactivitychannel: null, enrollwattimessage: 'WEE welcome', mailTemplate: OLD_MAIL,
    testrunid: RUN, _testdata: true,
  });
  await fsdb().collection('email templates').doc(TPL.ready).set({ ...TEMPLATE_BASE, templatename: TPL_NAME.ready, docid: TPL.ready });
  await fsdb().collection('email templates').doc(TPL.edited).set({ ...TEMPLATE_BASE, templatename: TPL_NAME.edited, docid: TPL.edited, templatevalidated: false });
  await fsdb().collection('email templates').doc(TPL.eiflix).set({ ...TEMPLATE_BASE, templatename: TPL_NAME.eiflix, docid: TPL.eiflix, servername: 'POSTMARK_STARLABS_V6' });
  const p2 = (await fsdb().collection('profile_data').doc(P2).get()).data() || {};
  p2HoldBefore = p2.deliveryonhold;
  await fsdb().collection('profile_data').doc(P2).set({ deliveryonhold: true }, { merge: true });
}

/** PRECONDITION: the settings doc holds exactly `mail` (or no mail at all). */
async function setMail(mail?: any): Promise<void> {
  await fsdb().collection('workshopsettings').doc(W).set({ workshopid: W, ...(mail ? { mail } : {}), testrunid: RUN, _testdata: true });
}

/** PRECONDITION reset: p2 not enrolled on W; no archive rows for W. App-written docs carry no testrunid. */
async function clearEnrolment(): Promise<void> {
  const ref = fsdb().collection('workshopconfiguration').doc(W);
  for (const col of ['workshop participant enrolled', 'participant workshop']) {
    const snap = await fsdb().collection(col).where('workshopref', '==', ref).where('profileid', '==', P2).get();
    for (const d of snap.docs) await d.ref.delete();
  }
  const rows = await fsdb().collection('email archive').where('metadata.workshopid', '==', W).get();
  for (const d of rows.docs) await d.ref.delete();
}

async function cleanWorld(): Promise<void> {
  await clearEnrolment();
  await fsdb().collection('workshopsettings').doc(W).delete().catch(() => { });
  await fsdb().collection('workshopconfiguration').doc(W).delete().catch(() => { });
  for (const id of Object.values(TPL)) await fsdb().collection('email templates').doc(id).delete().catch(() => { });
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const FV = require('firebase-admin').firestore.FieldValue;   // the hub's copy — the same one db() uses
  await fsdb().collection('profile_data').doc(P2).set({ deliveryonhold: p2HoldBefore === undefined ? FV.delete() : p2HoldBefore }, { merge: true });
}

/** ORACLE: the archive rows the trigger wrote for one enrolment. */
async function archiveRows(enrolledId: string): Promise<any[]> {
  const snap = await fsdb().collection('email archive').where('metadata.enrolledid', '==', enrolledId).get();
  return snap.docs.map((d: any) => ({ id: d.id, ...d.data() }));
}

// ── the UI steps ────────────────────────────────────────────────────────────────────────────────────────────────
const exact = (s: string) => new RegExp(`^\\s*${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
const varRow = (page: Page, v: string): Locator => page.getByTestId('ws-mail-var-row')
  .filter({ has: page.getByTestId('ws-mail-var-name').filter({ hasText: exact(`{{${v}}}`) }) });

async function chooseSource(page: Page, v: string, label: string): Promise<void> {
  const row = varRow(page, v);
  await row.getByTestId('ws-mail-var-pick').click();
  await row.getByTestId('ws-mail-var-option').filter({ hasText: exact(label) }).click();
  await expect(row.getByTestId('ws-mail-var-pick'), `{{${v}}} shows "${label}"`).toHaveText(exact(label));
}

/** Settings → Mail template: choose the ready template, fill its four variables, Save. */
async function chooseTemplateInUi(page: Page): Promise<void> {
  await page.goto(`/workshopconfig/${W}`, { waitUntil: 'domcontentloaded' });
  const settingsTab = page.locator('.tabs .tab', { hasText: 'Settings' });
  await expect(settingsTab, 'the Settings tab renders').toBeVisible({ timeout: 30_000 });
  await settingsTab.click();
  await page.getByTestId('ws-mail-map').scrollIntoViewIfNeeded();
  await expect(page.getByTestId('ws-mail-template-pick'), 'the saved choice has loaded').toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('ws-mail-loading')).toHaveCount(0);

  await page.getByTestId('ws-mail-template-pick').click();
  await expect(page.getByTestId('ws-mail-template-option').first(), 'the picker lists templates').toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('ws-mail-templates-loading')).toHaveCount(0);
  await page.getByTestId('ws-mail-template-search').fill(TPL_NAME.ready);
  const opt = page.getByTestId('ws-mail-template-option').filter({ hasText: TPL_NAME.ready });
  await expect(opt, 'the ready template is offered').toHaveCount(1);
  await opt.click();
  await expect(page.getByTestId('ws-mail-template-pick')).toContainText(TPL_NAME.ready);

  await chooseSource(page, 'name', 'Name');
  await chooseSource(page, 'workshop', 'Workshop name');
  await chooseSource(page, 'workshop_link', 'Workshop URL');
  await chooseSource(page, 'signoff', 'Static value');
  await varRow(page, 'signoff').getByTestId('ws-mail-var-static').fill(SIGNOFF);
  await page.getByTestId('ws-mail-save').click();
  await expect(page.getByTestId('ws-mail-saved'), 'the block says it saved').toBeVisible({ timeout: 30_000 });
}

/** Dashboard → Enroll: enrol p2; return the id of the document the app wrote. */
async function enrolP2InUi(page: Page): Promise<string> {
  await page.goto(`/workshop_dashboard/${W}`, { waitUntil: 'domcontentloaded' });
  const enrol = page.getByTestId('wd-manualenroll-5');
  await expect(enrol, 'Enroll is offered to the admin').toBeVisible({ timeout: 90_000 });
  await enrol.click();
  await expect(page.getByTestId('enr-dialog'), 'the Enroll dialog opens').toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('enr-loading'), 'the list has loaded').toHaveCount(0, { timeout: 30_000 });
  await page.getByTestId('enr-search').fill(wsMetaNames.p2.toLowerCase());
  await expect(page.getByTestId('enr-option'), 'exactly one person matches').toHaveCount(1, { timeout: 30_000 });
  await page.getByTestId('enr-option-check').check();
  await page.getByTestId('enr-enroll-1').click();
  await expect(page.getByTestId('enr-dialog'), 'the dialog closes after enrolling').toHaveCount(0, { timeout: 30_000 });

  const ref = fsdb().collection('workshopconfiguration').doc(W);
  const docs = await pollUntil(
    async () => (await fsdb().collection('workshop participant enrolled').where('workshopref', '==', ref).where('profileid', '==', P2).get()).docs,
    (d: any[]) => d.length > 0, { timeoutMs: 30_000, label: 'the app wrote the enrolment' });
  expect(docs, 'one enrolment for p2 on this workshop').toHaveLength(1);
  expect(docs[0].data().status, 'the app enrols with status enrolled').toBe('enrolled');
  return docs[0].id;
}

// ── the cases ───────────────────────────────────────────────────────────────────────────────────────────────────
test.describe('Enrolment email = the template chosen in Settings (UI → trigger → email archive)', () => {
  test.skip(!process.env.FIRESTORE_EMULATOR_HOST, 'emulator only: the trigger runs in-process against the emulator');
  test.skip(!CF_HAS_CHANGE, `the cloud-function checkout (${CF_ROOT}) predates the chosen-template enrolment email`);

  let guard: ConsoleGuard;
  test.beforeAll(async () => {
    cf = loadCf();
    await cleanWorld().catch(() => { });
    await seedWorld();
    await alignWorkshopMetadataNames();
  });
  test.beforeEach(async ({ page }) => {
    await clearEnrolment();
    await setMail();
    cf!.posts.length = 0;
    guard = attachConsoleGuard(page);
    await installWshopStubs(page);
    await loginAsWshopAdmin(page);
  });
  test.afterEach(() => assertNoFatal(guard, 'enrolment email: no fatal console errors / pageerrors'));
  test.afterAll(async () => { await cleanWorld(); });

  test('WEE-01 template and variables chosen in the UI, person enrolled in the UI → one email row filled as chosen', async ({ page }) => {
    await chooseTemplateInUi(page);
    const stored = await pollUntil(async () => (await fsdb().collection('workshopsettings').doc(W).get()).data()?.mail,
      (m: any) => m?.templateid === TPL.ready, { timeoutMs: 30_000, label: 'WEE-01: the choice is stored' });
    expect(stored, 'WEE-01 precondition: exactly the choices are stored').toEqual({ templateid: TPL.ready, emailData: MAPPING });

    const enrolledId = await enrolP2InUi(page);
    const lines = await runTrigger(enrolledId);

    const profile = (await fsdb().collection('profile_data').doc(P2).get()).data() || {};
    expect(profile.deliveryonhold, 'WEE-01 precondition: p2 is held').toBe(true);
    const rows = await archiveRows(enrolledId);
    expect(rows, 'WEE-01: exactly one email row for this enrolment').toHaveLength(1);
    const row = rows[0];
    expect(row, 'WEE-01: the chosen template, to the person, queued for the sender').toMatchObject({
      docid: row.id, type: 'workshopenrolled', status: 'send', broadcastname: 'Workshop Enrolled', createdby: 'automated',
      variableoption: 'automated', templatedocid: TPL.ready, templateid: 'wee-welcome', postmarktemplateid: 4242,
      servername: 'starlabs', from: FROM.starlabs, subject: TEMPLATE_BASE.subject, body: TEMPLATE_BASE.htmlbody,
      emailid: [profile.email], emailmap: [{ [profile.email]: P2 }], profileid: [P2], sent: [],
      metadata: { workshopid: W, enrolledid: enrolledId },
    });
    expect(row.datamodel, 'WEE-01: every variable filled as chosen').toEqual({
      name: String(profile.name), workshop: TITLE, workshop_link: `https://eiflix-workshop.web.app/workshop/${W}`, signoff: SIGNOFF,
    });
    expect(lines.join('\n'), 'WEE-01: the trigger reports the queued email').toContain('enrolment email queued');
    expect(lines.join('\n'), 'WEE-01: held → the WhatsApp step stops').toContain('delivery on hold');
    expect(cf!.posts, 'WEE-01: nothing was posted anywhere (no WhatsApp, no Customer.io)').toEqual([]);
  });

  test('WEE-02 [negative] no template chosen, old subject/description still stored → no email row', async ({ page }) => {
    expect((await fsdb().collection('workshopconfiguration').doc(W).get()).data()?.mailTemplate, 'WEE-02 precondition: the old texts are stored')
      .toEqual(OLD_MAIL);
    expect((await fsdb().collection('workshopsettings').doc(W).get()).data()?.mail, 'WEE-02 precondition: no template chosen').toBeUndefined();

    const enrolledId = await enrolP2InUi(page);
    const lines = await runTrigger(enrolledId);

    expect(await archiveRows(enrolledId), 'WEE-02: no email row').toHaveLength(0);
    expect(lines.join('\n'), 'WEE-02: the trigger says why').toContain('no email template chosen');
    expect(lines.join('\n'), 'WEE-02: and still reached the WhatsApp step (held)').toContain('delivery on hold');
    expect(cf!.posts).toEqual([]);
  });

  test('WEE-03 [negative] the chosen template was edited and not validated again → no email row', async ({ page }) => {
    await setMail({ templateid: TPL.edited, emailData: MAPPING });
    const enrolledId = await enrolP2InUi(page);
    const lines = await runTrigger(enrolledId);

    expect(await archiveRows(enrolledId), 'WEE-03: no email row').toHaveLength(0);
    expect(lines.join('\n'), 'WEE-03: the trigger says why').toContain('Email template is not active, approved and validated.');
    expect(cf!.posts).toEqual([]);
  });

  test('WEE-04 a template on the EiFlix Workshop server is sent from eiflix@antanoharini.com', async ({ page }) => {
    test.skip(!CF_PICKS_SENDER, `the cloud-function checkout (${CF_ROOT}) predates the sender-by-server change`);
    await setMail({ templateid: TPL.eiflix, emailData: MAPPING });
    const enrolledId = await enrolP2InUi(page);
    await runTrigger(enrolledId);

    const rows = await archiveRows(enrolledId);
    expect(rows, 'WEE-04: exactly one email row').toHaveLength(1);
    expect(rows[0], 'WEE-04: the EiFlix template, from the EiFlix sender').toMatchObject({
      templatedocid: TPL.eiflix, servername: 'POSTMARK_STARLABS_V6', from: FROM.eiflix, type: 'workshopenrolled',
    });
    expect(cf!.posts).toEqual([]);
  });
});
