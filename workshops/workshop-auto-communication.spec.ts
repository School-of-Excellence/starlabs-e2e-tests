// workshop-auto-communication.spec.ts — /workshopconfig/:id → Settings → Communication → Auto communication:
// one switch, and per main challenge what goes to the people In progress / Not started in it.
//
// Recon: starlabs-angular specs/plans/2026-12-21-workshop-auto-communication.md (the operator's rules),
// src/app/New-Workshop/workshop-configurationv2/settings/auto-communication/.
//
// Hooks — one prefix per component:
//   `wac` = settings/auto-communication/auto-communication.component.html (under test)
//   `ws`  = settings/workshop-settingsv2.component.html (the section header around it)
//
// THE STORED SHAPE (workshopsettings/{workshop id}, setDoc + mergeFields ['workshopid','autocommunication']):
//   autocommunication: { enabled, challenges: { <challengeid>: { inprogress?: rule, notstarted?: rule } } }
//   rule = { hours, repeat: 'once'|'nightly', nights, watitemplate, watimessage, emailtemplate, emailmessage }
//
// Anti-circularity: writes are read back with the admin SDK and compared with what the test clicked; the read
// path (WAC-04) is checked against a SEEDED shape the UI never wrote. WATI is never reached: every
// live-mt-server.wati.io request is answered in the browser, with a fake key in classify/eventwati.
//
// WAC-08..12 (added 2026-12-21): templates or settings that can't be read or saved, Remove, Every night ↔ Once, email only,
// leaving, a workshop without main challenges, a challenge added meanwhile. WAC-13/14: Off can always be saved, also with a rule
// that is not filled in, and On looks at the templates again; a workshop that is not created yet. What the 9 PM function sends:
// workshop-auto-communication-send.spec.ts.
import { test, expect, Page, Locator, Route } from '@playwright/test';
import { installWshopStubs, loginAsWshopAdmin, workshopSettingsDoc, workshopConfigStamp } from './support/wshop';
import { withClientRule } from './support/firestore-rules';
import { attachConsoleGuard, assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';
import { db, pollUntil } from '../queue/support/firestore-admin';

const RUN = process.env.WSHOP_RUNID || 'wshop';
const W = `${RUN}_W_autocomm`;
const [C1, C2, C3] = ['one', 'two', 'three'].map((n) => `${RUN}_wac_${n}`);
const TAG = { testrunid: RUN, _testdata: true };
const MAIL = { id: `${RUN}_wac_mail`, name: `WAC Reminder ${RUN}` };
const MAIL_PENDING = { id: `${RUN}_wac_mail_pending`, name: `WAC Reminder Pending ${RUN}` };
const MAIL_BARE = { id: `${RUN}_wac_mail_bare`, name: `WAC Bare ${RUN}` };   // no variable list recorded
const WATI = 'workshop_reminder_3variable';
const WATI_TEMPLATES = [
  { id: '1', elementName: WATI, status: 'APPROVED', category: 'MARKETING', lastModified: '2026-12-21T06:00:00Z', bodyOriginal: 'Hi {{name}},\n{{message}}\n{{1}}\n{{link}}', customParams: [] },
  { id: '2', elementName: 'workshop_reminder_pending', status: 'PENDING', category: 'UTILITY', lastModified: '2026-12-21T06:00:00Z', bodyOriginal: 'Hi {{name}}' },
  { id: '3', elementName: 'workshop_plain', status: 'APPROVED', category: 'UTILITY', lastModified: '2026-12-20T06:00:00Z', bodyOriginal: 'Hello' },
];
const QNA = { title: 'Q&A', admintext: '', admin: [], enablesplit: false, enablevideotime: false, samequestion: false, allowlike: false };
const store = () => db() as any;

async function seedWorld(autocommunication?: any): Promise<void> {
  const act = (id: string) => ({ type: 'audio', challengeid: id, name: id, description: '' });
  await store().collection('workshopconfiguration').doc(W).set({
    docid: W, active: false, testmode: false, workshoptype: 'selfpaced', ...TAG,
    detailpage: { title: `Auto Communication Workshop ${RUN}`, description: 'x' },
    challenges: [
      { type: 'challenge', challengeid: C1, heading: 'Pre-Requisite', subheading: 'This is your first step!', challenges: [act('a1')] },
      { type: 'zoomcall', challengeid: `${RUN}_wac_zoom`, heading: 'Path definition Call', subheading: '', challenges: [] },
      { type: 'challenge', challengeid: C2, heading: 'Module 01', subheading: 'The Foundation of Legendary Leadership', challenges: [act('a2')] },
      { type: 'challenge', challengeid: C3, heading: 'Exclusive Offer', subheading: '', challenges: [act('a3')] },
    ],
  });
  await store().collection('workshopsettings').doc(W).set({ workshopid: W, 'q&a': QNA, ...TAG, ...(autocommunication ? { autocommunication } : {}) });
  const ok = { active: true, postmarkstatus: 'approved', templatevalidated: true, ...TAG };
  await store().collection('email templates').doc(MAIL.id).set({ templatename: MAIL.name, templatemodel: ['name', 'cta'], ...ok });
  await store().collection('email templates').doc(MAIL_PENDING.id).set({ templatename: MAIL_PENDING.name, templatemodel: ['name'], ...ok, postmarkstatus: 'pending' });
  await store().collection('email templates').doc(MAIL_BARE.id).set({ templatename: MAIL_BARE.name, ...ok });
}
let watiBefore: any = null;
const pageOf = (route: Route, all: any[]) => { const q = new URL(route.request().url()).searchParams; const size = Number(q.get('pageSize')); return all.slice((Number(q.get('pageNumber')) - 1) * size, Number(q.get('pageNumber')) * size); };
/** A real account's list is long: WAC-05 answers with this one instead. */
const LONG_LIST = [...WATI_TEMPLATES, ...Array.from({ length: 600 }, (_, i) => ({ id: `x${i}`, elementName: `campaign_template_${i}`, status: 'APPROVED', category: 'MARKETING', lastModified: '2026-12-01T06:00:00Z', bodyOriginal: 'Hi {{name}}, {{1}} {{2}} {{3}}' }))];
async function stubWati(page: Page, templates: any[] = WATI_TEMPLATES): Promise<void> {
  const headers = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET,OPTIONS', 'access-control-allow-headers': 'authorization, accept, content-type' };
  await page.route(/^https:\/\/live-mt-server\.wati\.io\//, (route: Route) => route.request().method() === 'OPTIONS'
    ? route.fulfill({ status: 204, headers, body: '' })
    : route.fulfill({ status: 200, headers, contentType: 'application/json', body: JSON.stringify({ messageTemplates: pageOf(route, templates), link: { total: templates.length } }) }));
}

async function openSection(page: Page): Promise<Locator> {
  await page.goto(`/workshopconfig/${W}`, { waitUntil: 'domcontentloaded' });
  const tab = page.locator('.tabs .tab', { hasText: 'Settings' });
  await expect(tab).toBeVisible({ timeout: 30_000 });
  await tab.click();
  const section = page.locator('#st-autocomm');
  await section.scrollIntoViewIfNeeded();
  await expect(page.getByTestId('wac-enabled')).toBeVisible({ timeout: 30_000 });
  return section;
}
const row = (page: Page, i: number) => page.getByTestId('wac-challenge').nth(i);
const rule = (page: Page, i: number, status: 'In progress' | 'Not started') => row(page, i).getByTestId('wac-rule').nth(status === 'In progress' ? 0 : 1);
const channel = (r: Locator, which: 'WhatsApp' | 'Email') => r.getByTestId('wac-channel').nth(which === 'WhatsApp' ? 0 : 1);
async function pickTemplate(ch: Locator, name: string): Promise<void> {
  await ch.getByTestId('wac-template-pick').click();
  await ch.getByTestId('wac-template-search').fill(name);
  await ch.getByTestId('wac-template-option').filter({ hasText: name }).first().click();
  await expect(ch.getByTestId('wac-template-search'), 'picking closes the list').toHaveCount(0);
}
async function fill(ch: Locator, v: string, source: string, text?: string): Promise<void> {
  const r = ch.getByTestId('wac-var-row').filter({ has: ch.page().locator(`[title="{{${v}}}"]`) });
  await r.getByTestId('wac-var-pick').click();
  await r.getByTestId('wac-var-option').filter({ hasText: new RegExp(`^\\s*${source}\\s*$`) }).click();
  if (text !== undefined) await r.getByTestId('wac-var-static').fill(text);
}
const saved = (ok: (a: any) => boolean) => pollUntil(async () => (await workshopSettingsDoc(W))?.autocommunication, (a: any) => ok(a), { timeoutMs: 20_000, label: 'saved auto communication' });

test.setTimeout(45_000);
test.describe('Workshop Settings — Auto communication (real UI, Firestore oracle)', () => {
  let guard: ConsoleGuard;
  let expected: RegExp[] = [];
  test.beforeAll(async () => {
    const ref = store().collection('classify').doc('eventwati');
    const snap = await ref.get();
    watiBefore = snap.exists && snap.data()._testdata !== true ? snap.data() : null;
    await ref.set({ apikey: `e2e-fake-${RUN}`, serverid: `e2e-fake-${RUN}`, ...TAG });
  });
  test.beforeEach(async ({ page }) => {
    await seedWorld();
    expected = [];
    guard = attachConsoleGuard(page);
    await installWshopStubs(page);
    await stubWati(page);
  });
  test.afterEach(() => assertNoFatal(guard, 'auto communication: no fatal console errors / pageerrors', expected));
  test.afterAll(async () => {
    const wati = store().collection('classify').doc('eventwati');
    if (watiBefore) await wati.set(watiBefore); else await wati.delete();
    for (const [c, id] of [['workshopconfiguration', W], ['workshopsettings', W], ['email templates', MAIL.id], ['email templates', MAIL_PENDING.id], ['email templates', MAIL_BARE.id]]) await store().collection(c).doc(id).delete();
  });

  test('WAC-01 lists the main challenges only, all Off, with the two rules written as hints', async ({ page }) => {
    await loginAsWshopAdmin(page);
    const section = await openSection(page);
    await expect(page.getByTestId('wac-enabled')).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByTestId('ws-toggle-section-autocomm')).toContainText('Off');
    await expect(page.getByTestId('wac-challenge'), 'the zoom call is not listed').toHaveCount(3);
    await expect(row(page, 0)).toContainText('Pre-Requisite: This is your first step!');
    await expect(row(page, 1)).toContainText('Module 01: The Foundation of Legendary Leadership');
    await expect(page.getByTestId('wac-summary')).toHaveText(Array(6).fill('Off'));
    await expect(page.getByTestId('wac-hint')).toContainText('everyone already past the hours gets the message');
    await row(page, 1).getByTestId('wac-challenge-toggle').click();
    await expect(page.getByTestId('wac-rule-hint').first()).toContainText('last completed activity');
    await expect(page.getByTestId('wac-save')).toBeDisabled();
    await expect(section.getByTestId('wac-dirty')).toHaveCount(0);
  });

  test('WAC-02 configure, save, and read back exactly what was chosen; the rest of both documents is untouched', async ({ page }) => {
    const before = await workshopConfigStamp(W);
    await loginAsWshopAdmin(page);
    await openSection(page);
    await page.getByTestId('wac-enabled').click();
    await row(page, 1).getByTestId('wac-challenge-toggle').click();

    const ip = rule(page, 1, 'In progress');
    const wa = channel(ip, 'WhatsApp');
    await wa.getByTestId('wac-template-pick').click();
    await expect(wa.getByTestId('wac-template-option'), 'only approved WATI templates').toHaveCount(2);
    await page.keyboard.press('Escape');
    await pickTemplate(wa, WATI);
    await expect(wa.getByTestId('wac-var-name')).toHaveText(['{{name}}', '{{message}}', '{{1}}', '{{link}}']);
    await expect(page.getByTestId('wac-blocker')).toContainText('2. In progress: enter the hours');
    await expect(page.getByTestId('wac-save')).toBeDisabled();
    await ip.getByTestId('wac-hours').fill('12');
    await expect(page.getByTestId('wac-blocker')).toContainText('choose a value for 4 WhatsApp variables');
    await fill(wa, 'name', 'Name');
    await fill(wa, 'message', 'Static value', 'You have started Module 01.');
    await fill(wa, '1', 'Static value', '');
    await fill(wa, 'link', 'Workshop URL');
    await expect(page.getByTestId('wac-blocker')).toContainText('type the text for 1 WhatsApp variable');
    await fill(wa, '1', 'Static value', 'Next: Role Mapping.');
    const em = channel(ip, 'Email');
    await em.getByTestId('wac-template-pick').click();
    await expect(em.getByTestId('wac-template-option').filter({ hasText: MAIL.name })).toHaveCount(1);
    await expect(em.getByTestId('wac-template-option').filter({ hasText: MAIL_PENDING.name }), 'a pending email template is not offered').toHaveCount(0);
    await page.keyboard.press('Escape');
    await pickTemplate(em, MAIL.name);
    await fill(em, 'name', 'Name');
    await fill(em, 'cta', 'Workshop name');

    const ns = rule(page, 1, 'Not started');
    await ns.getByTestId('wac-hours').fill('24');
    await ns.getByTestId('wac-nightly').click();
    await ns.getByTestId('wac-nights').fill('3');
    await pickTemplate(channel(ns, 'WhatsApp'), 'workshop_plain');
    await expect(row(page, 1).getByTestId('wac-summary')).toHaveText(['12 h · Once · WhatsApp, Email', '24 h · 3 nights · WhatsApp']);

    await page.getByTestId('wac-save').click();
    const a = await saved((x) => x?.enabled === true);
    expect(a).toEqual({ enabled: true, challenges: { [C2]: {
      inprogress: { hours: 12, repeat: 'once', nights: 5, watitemplate: WATI,
        watimessage: { name: { type: 'name' }, message: { type: 'static', value: 'You have started Module 01.' }, 1: { type: 'static', value: 'Next: Role Mapping.' }, link: { type: 'workshopurl' } },
        emailtemplate: MAIL.id, emailmessage: { name: { type: 'name' }, cta: { type: 'workshopname' } } },
      notstarted: { hours: 24, repeat: 'nightly', nights: 3, watitemplate: 'workshop_plain', watimessage: {}, emailtemplate: '', emailmessage: {} },
    } } });
    await expect(page.getByTestId('wac-dirty')).toHaveCount(0);
    await expect(page.getByTestId('ws-toggle-section-autocomm')).toContainText('On');
    const after = await workshopSettingsDoc(W);
    expect(after['q&a'], 'the other settings in the document stay').toEqual(QNA);
    expect((await workshopConfigStamp(W)).updated, 'the workshop itself is not written').toBe(before.updated);
  });

  test('WAC-03 leaving with unsaved changes asks first; closing the section keeps what was typed', async ({ page }) => {
    await loginAsWshopAdmin(page);
    await openSection(page);
    await page.getByTestId('wac-enabled').click();
    await expect(page.getByTestId('wac-dirty')).toBeVisible();
    await page.getByTestId('ws-toggle-section-autocomm').click();
    await expect(page.getByTestId('wac-enabled')).toBeHidden();
    await page.getByTestId('ws-toggle-section-autocomm').click();
    await expect(page.getByTestId('wac-enabled')).toHaveAttribute('aria-checked', 'true');
    await page.getByTestId('wc2-back-to-workshops-5').click();
    await expect(page.locator('body')).toContainText('Leave without saving');
    await expect(page.locator('body')).toContainText('Auto communication');
    expect((await workshopSettingsDoc(W)).autocommunication, 'nothing was written').toBeUndefined();
  });

  test('WAC-04 shows a saved setup it never wrote, and switching off keeps the setup', async ({ page }) => {
    const stored = { enabled: true, challenges: { [C1]: { notstarted: { hours: 48, repeat: 'nightly', nights: 2, watitemplate: 'gone_template', watimessage: { name: { type: 'name' } }, emailtemplate: '', emailmessage: {} } } } };
    await seedWorld(stored);
    await loginAsWshopAdmin(page);
    await openSection(page);
    await expect(page.getByTestId('ws-toggle-section-autocomm')).toContainText('On');
    await expect(row(page, 0).getByTestId('wac-summary')).toHaveText(['Off', '48 h · 2 nights · WhatsApp']);
    await expect(page.getByTestId('wac-dirty')).toHaveCount(0);
    await row(page, 0).getByTestId('wac-challenge-toggle').click();
    const ns = rule(page, 0, 'Not started');
    await expect(ns.getByTestId('wac-template-warn'), 'a template WATI no longer has').toBeVisible({ timeout: 20_000 });
    await expect(ns.getByTestId('wac-hours')).toHaveValue('48');
    await expect(page.getByTestId('wac-dirty'), 'looking changes nothing').toHaveCount(0);
    await page.getByTestId('wac-enabled').click();
    await page.getByTestId('wac-save').click();
    expect(await saved((x) => x?.enabled === false)).toEqual({ ...stored, enabled: false });
    await expect(page.getByTestId('ws-toggle-section-autocomm')).toContainText('Off');
    await page.getByTestId('wac-enabled').click();
    await expect(page.getByTestId('wac-blocker'), 'on again only with a template that can be sent').toHaveText('1. Not started: the WhatsApp template is no longer approved, choose another or remove it');
    await expect(page.getByTestId('wac-save')).toBeDisabled();
  });

  test('WAC-05 a long WATI list: a normal (not instant) mouse click picks the template, and the list keeps its rows', async ({ page }) => {
    await stubWati(page, LONG_LIST);
    await loginAsWshopAdmin(page);
    await openSection(page);
    await row(page, 0).getByTestId('wac-challenge-toggle').click();
    const wa = channel(rule(page, 0, 'In progress'), 'WhatsApp');
    await wa.getByTestId('wac-template-pick').click();
    await expect(wa.getByTestId('wac-template-option')).toHaveCount(602, { timeout: 20_000 });
    await wa.getByTestId('wac-template-search').click();
    const typed = Date.now();
    await wa.getByTestId('wac-template-search').pressSequentially('template_59');
    await expect(wa.getByTestId('wac-template-option')).toHaveCount(11);
    console.log('WAC-05 typing took', Date.now() - typed, 'ms');
    // A person holds the button ~100 ms, and pressing it takes the focus from the search box. The row under the
    // mouse must still be the same element when the button goes up, or the browser sends no click to it.
    const option = wa.getByTestId('wac-template-option').filter({ hasText: 'campaign_template_590' });
    await option.evaluate((e) => { (window as any).wacRow = e; });
    const box = (await option.boundingBox())!;
    await page.mouse.move(box.x + 40, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(120);
    expect(await page.evaluate(() => (window as any).wacRow.isConnected), 'the row is not rebuilt while it is pressed').toBe(true);
    await page.mouse.up();
    await expect(wa.getByTestId('wac-template-pick')).toContainText('campaign_template_590');
    await expect(wa.getByTestId('wac-var-name')).toHaveCount(4);
  });

  test('WAC-07 a list opened low on the page is scrolled into view: every row that shows can be clicked', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 640 });
    await stubWati(page, LONG_LIST);
    await loginAsWshopAdmin(page);
    await openSection(page);
    for (const i of [0, 2]) {
      await row(page, i).getByTestId('wac-challenge-toggle').click();
      for (const status of ['In progress', 'Not started'] as const) {
        const pick = channel(rule(page, i, status), 'WhatsApp').getByTestId('wac-template-pick');
        // Its button at the very bottom of the window: the worst place to open a list.
        await pick.evaluate((e) => e.scrollIntoView({ block: 'end' }));
        await pick.click();
        await expect(page.getByTestId('wac-template-option').first()).toBeAttached();
        await expect.poll(() => page.locator('.ac-pop').evaluate((pop) => {
          const list = pop.querySelector('.pop-list')!.getBoundingClientRect();
          const shown = [...pop.querySelectorAll('.pop-row')].map((e) => ({ e, b: e.getBoundingClientRect() })).filter(({ b }) => b.top >= list.top - 1 && b.bottom <= list.bottom + 1);
          return shown.length >= 6 && shown.every(({ e, b }) => { const at = document.elementFromPoint(b.left + 40, b.top + b.height / 2); return !!at && e.contains(at); });
        }), { message: `challenge ${i + 1}, ${status}`, timeout: 5_000 }).toBe(true);
        await page.keyboard.press('Escape');
      }
    }
  });

  test('WAC-06 five main challenges: one of them, Not started only, WhatsApp only, is enough to save', async ({ page }) => {
    const more = ['four', 'five'].map((n) => ({ type: 'challenge', challengeid: `${RUN}_wac_${n}`, heading: `Module ${n}`, subheading: '', challenges: [{ type: 'audio', challengeid: n, name: n, description: '' }] }));
    const ref = store().collection('workshopconfiguration').doc(W);
    await ref.update({ challenges: [...(await ref.get()).data().challenges, ...more] });
    await stubWati(page, LONG_LIST);
    await loginAsWshopAdmin(page);
    await openSection(page);
    await expect(page.getByTestId('wac-challenge')).toHaveCount(5);
    await row(page, 1).getByTestId('wac-challenge-toggle').click();
    const r = rule(page, 1, 'Not started');
    await r.getByTestId('wac-hours').fill('24');
    const wa = channel(r, 'WhatsApp');
    await pickTemplate(wa, 'workshop_plain');
    await page.getByTestId('wac-enabled').click();
    await expect(page.getByTestId('wac-blocker'), 'nothing else is asked for').toHaveCount(0);
    await page.getByTestId('wac-save').click();
    const a = await saved((v) => v?.enabled === true);
    expect(a, 'only that one rule is stored').toEqual({ enabled: true, challenges: { [C2]: { notstarted: { hours: 24, repeat: 'once', nights: 5, watitemplate: 'workshop_plain', watimessage: {}, emailtemplate: '', emailmessage: {} } } } });
    await expect(page.getByTestId('wac-summary')).toHaveText(['Off', 'Off', 'Off', '24 h · Once · WhatsApp', ...Array(6).fill('Off')]);
  });

  test('WAC-08 the WhatsApp templates cannot be loaded: it says so and tries again; Remove keeps what was chosen for a variable', async ({ page }) => {
    test.setTimeout(90_000);
    expected = [/WATI templates could not be loaded/];
    let down = true;
    await page.route(/^https:\/\/live-mt-server\.wati\.io\//, (route: Route) => down && route.request().method() !== 'OPTIONS'
      ? route.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' }, body: '' })
      : route.fallback());
    await loginAsWshopAdmin(page);
    await openSection(page);
    await row(page, 0).getByTestId('wac-challenge-toggle').click();
    const wa = channel(rule(page, 0, 'In progress'), 'WhatsApp');
    await wa.getByTestId('wac-template-pick').click();
    await expect(wa).toContainText('Could not load the templates.', { timeout: 30_000 });
    await expect(wa.getByTestId('wac-template-option')).toHaveCount(0);
    down = false;
    await wa.getByTestId('wac-templates-retry').click();
    await expect(wa.getByTestId('wac-template-option'), 'the open list fills by itself').toHaveCount(2, { timeout: 30_000 });
    await page.keyboard.press('Escape');

    await pickTemplate(wa, WATI);
    await fill(wa, 'name', 'Name');
    await expect(page.getByTestId('wac-dirty')).toBeVisible();
    await wa.getByTestId('wac-template-remove').click();
    await expect(wa.getByTestId('wac-var-row')).toHaveCount(0);
    await expect(wa.getByTestId('wac-template-pick')).toHaveText(/Choose a template/);
    await expect(row(page, 0).getByTestId('wac-summary')).toHaveText(['Off', 'Off']);
    await expect(page.getByTestId('wac-dirty'), 'chosen and removed again is no change').toHaveCount(0);
    await pickTemplate(wa, WATI);
    const pick = (v: string) => wa.getByTestId('wac-var-row').filter({ has: page.locator(`[title="{{${v}}}"]`) }).getByTestId('wac-var-pick');
    await expect(pick('name'), 'a variable keeps its value').toHaveText(/^\s*Name\s*$/);
    await expect(pick('message')).toHaveText(/Choose/);
  });

  test('WAC-09 email only; Every night needs its number, Once does not; a template without recorded variables is said', async ({ page }) => {
    await loginAsWshopAdmin(page);
    await openSection(page);
    await row(page, 2).getByTestId('wac-challenge-toggle').click();
    const r = rule(page, 2, 'Not started'), em = channel(r, 'Email');
    await r.getByTestId('wac-hours').fill('6');
    await pickTemplate(em, MAIL_BARE.name);
    await expect(em.getByTestId('wac-vars-unknown')).toContainText('variables were not recorded');
    await expect(em.getByTestId('wac-var-row')).toHaveCount(0);
    await expect(page.getByTestId('wac-blocker'), 'it would go out with blanks').toContainText("3. Not started: the email template's variables were not recorded");
    await expect(page.getByTestId('wac-save')).toBeDisabled();
    await em.getByTestId('wac-vars-check').click();
    await expect(em.getByTestId('wac-vars-check'), 'read again').toBeEnabled();
    await expect(em.getByTestId('wac-vars-unknown'), 'nothing was changed there').toBeVisible();
    await store().collection('email templates').doc(MAIL_BARE.id).update({ templatemodel: ['name'] });
    await em.getByTestId('wac-vars-check').click();
    await expect(em.getByTestId('wac-vars-unknown'), 'saved in the template editor meanwhile').toHaveCount(0);
    await expect(em.getByTestId('wac-var-name')).toHaveText(['{{name}}']);
    await expect(page.getByTestId('wac-blocker')).toHaveText('3. Not started: choose a value for 1 email variable');
    await pickTemplate(em, MAIL.name);
    await expect(em.getByTestId('wac-vars-unknown')).toHaveCount(0);
    await fill(em, 'name', 'Name');
    await fill(em, 'cta', 'Workshop URL');

    await r.getByTestId('wac-nightly').click();
    await r.getByTestId('wac-nights').fill('');
    await expect(page.getByTestId('wac-blocker')).toHaveText('3. Not started: enter the number of nights');
    await expect(page.getByTestId('wac-save')).toBeDisabled();
    await r.getByTestId('wac-once').click();
    await expect(r.getByTestId('wac-nights'), 'no number to fill in for Once').toHaveCount(0);
    await expect(page.getByTestId('wac-blocker')).toHaveCount(0);
    await expect(row(page, 2).getByTestId('wac-summary')).toHaveText(['Off', '6 h · Once · Email']);
    await page.getByTestId('wac-save').click();
    await expect(page.getByTestId('wac-saved')).toHaveText('Saved');
    const a = await saved((x) => !!x);
    expect(a.enabled, 'saving does not switch it on').toBe(false);
    expect(Object.keys(a.challenges)).toEqual([C3]);
    expect(a.challenges[C3].notstarted).toMatchObject({ hours: 6, repeat: 'once', watitemplate: '', watimessage: {}, emailtemplate: MAIL.id, emailmessage: { name: { type: 'name' }, cta: { type: 'workshopurl' } } });
    await expect(page.getByTestId('ws-toggle-section-autocomm')).toContainText('Off');
  });

  test('WAC-10 the settings cannot be read, then not saved: it says so, nothing can be overwritten or lost, trying again works', async ({ page }) => {
    test.setTimeout(90_000);
    // The whole document is refused, so the Mail template section reports it too. By the app's own words: the emulator
    // answers "false for 'get' @ L5", never "insufficient permissions".
    expected = [/Could not read the (auto communication|email template) settings/, /Error saving auto communication/];
    await loginAsWshopAdmin(page);
    await withClientRule('workshopsettings', 'write', async () => {
      await page.goto(`/workshopconfig/${W}`, { waitUntil: 'domcontentloaded' });
      const tab = page.locator('.tabs .tab', { hasText: 'Settings' });
      await expect(tab).toBeVisible({ timeout: 30_000 });
      await tab.click();
      await expect(page.getByTestId('wac-load-error')).toContainText('Could not read the saved auto communication.', { timeout: 30_000 });
      await expect(page.getByTestId('wac-loading')).toHaveCount(0);
      await expect(page.getByTestId('wac-enabled'), 'no empty form that a save would write over the real one').toHaveCount(0);
      await expect(page.getByTestId('wac-save')).toHaveCount(0);
    });
    await page.getByTestId('wac-load-retry').click();
    await expect(page.getByTestId('wac-enabled')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('wac-load-error')).toHaveCount(0);

    await page.getByTestId('wac-enabled').click();
    await withClientRule('workshopsettings', 'read', async () => {
      await page.getByTestId('wac-save').click();
      await expect(page.getByTestId('wac-save-error')).toHaveText('Could not save. Please try again.', { timeout: 30_000 });
      await expect(page.getByTestId('wac-dirty')).toBeVisible();
      await expect(page.getByTestId('wac-enabled'), 'what was changed stays').toHaveAttribute('aria-checked', 'true');
      await expect(page.getByTestId('ws-toggle-section-autocomm'), 'the header shows what is saved').toContainText('Off');
      expect((await workshopSettingsDoc(W)).autocommunication).toBeUndefined();
    });
    await page.getByTestId('wac-save').click();
    expect(await saved((x) => !!x)).toEqual({ enabled: true, challenges: {} });
    await expect(page.getByTestId('wac-save-error')).toHaveCount(0);
    await expect(page.getByTestId('ws-toggle-section-autocomm')).toContainText('On');
  });

  test('WAC-11 no main challenges: it says so; Stay keeps the change, Leave without saving drops it', async ({ page }) => {
    const ref = store().collection('workshopconfiguration').doc(W);
    await ref.update({ challenges: (await ref.get()).data().challenges.filter((c: any) => c.type === 'zoomcall') });
    await loginAsWshopAdmin(page);
    await openSection(page);
    await expect(page.getByTestId('wac-empty')).toHaveText('This workshop has no challenges yet.');
    await expect(page.getByTestId('wac-challenge')).toHaveCount(0);
    await page.getByTestId('wac-enabled').click();
    await page.getByTestId('wc2-back-to-workshops-5').click();
    await page.getByTestId('wc2-answer-leave-65').click();
    await expect(page.getByTestId('wc2-answer-leave-65')).toHaveCount(0);
    expect(new URL(page.url()).pathname, 'Stay').toBe(`/workshopconfig/${W}`);
    await expect(page.getByTestId('wac-enabled')).toHaveAttribute('aria-checked', 'true');
    await page.getByTestId('wc2-back-to-workshops-5').click();
    await page.getByTestId('wc2-answer-leave-66').click();
    await page.waitForURL('**/workshops', { timeout: 30_000 });
    expect((await workshopSettingsDoc(W)).autocommunication, 'nothing was written').toBeUndefined();
  });

  test('WAC-12 a challenge added while the section is open appears, and what is being typed stays', async ({ page }) => {
    await loginAsWshopAdmin(page);
    await openSection(page);
    await row(page, 0).getByTestId('wac-challenge-toggle').click();
    const hours = rule(page, 0, 'In progress').getByTestId('wac-hours');
    await hours.fill('9');
    const ref = store().collection('workshopconfiguration').doc(W);
    const now = (await ref.get()).data().challenges;
    await ref.update({ challenges: [...now, { type: 'challenge', challengeid: `${RUN}_wac_late`, heading: 'Added Later', subheading: '', challenges: [] }] });
    await expect(page.getByTestId('wac-challenge')).toHaveCount(4, { timeout: 30_000 });
    await expect(row(page, 3)).toContainText('Added Later');
    await expect(row(page, 3).getByTestId('wac-summary')).toHaveText(['Off', 'Off']);
    await expect(hours).toHaveValue('9');
    await row(page, 3).getByTestId('wac-challenge-toggle').click();
    await expect(rule(page, 3, 'Not started').getByTestId('wac-hours'), 'it can be filled in at once').toHaveValue('');
  });

  test('WAC-13 Off is saved whatever is missing, and keeps the saved rules; On looks at the templates again first', async ({ page }) => {
    test.setTimeout(90_000);
    expected = [/WATI templates could not be loaded/];
    // Saved when the template had one variable; it has four now.
    const stored = { enabled: true, challenges: { [C1]: { notstarted: { hours: 24, repeat: 'once', nights: 5, watitemplate: WATI, watimessage: { name: { type: 'name' } }, emailtemplate: '', emailmessage: {} } } } };
    const missing = '1. Not started: choose a value for 3 WhatsApp variables';
    await seedWorld(stored);
    let down = false;
    await page.route(/^https:\/\/live-mt-server\.wati\.io\//, (route: Route) => down && route.request().method() !== 'OPTIONS'
      ? route.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' }, body: '' })
      : route.fallback());
    await loginAsWshopAdmin(page);
    await openSection(page);
    await row(page, 0).getByTestId('wac-challenge-toggle').click();
    const hours = rule(page, 0, 'Not started').getByTestId('wac-hours');
    await hours.fill('30');
    await expect(page.getByTestId('wac-blocker')).toHaveText(missing, { timeout: 20_000 });
    await expect(page.getByTestId('wac-save'), 'a change while it is on still waits').toBeDisabled();
    await page.getByTestId('wac-enabled').click();
    await expect(page.getByTestId('wac-blocker')).toHaveText(`Save switches it off now. Still to fill in: ${missing}`);
    await page.getByTestId('wac-save').click();
    expect(await saved((x) => x?.enabled === false), 'only the switch: no 30 hours').toEqual({ ...stored, enabled: false });
    expect((await workshopSettingsDoc(W))['q&a'], 'the other settings stay').toEqual(QNA);
    await expect(page.getByTestId('ws-toggle-section-autocomm')).toContainText('Off');
    await expect(hours).toHaveValue('30');
    await expect(page.getByTestId('wac-dirty'), 'the 30 hours are not saved').toBeVisible();
    await expect(page.getByTestId('wac-save')).toBeDisabled();

    // The list is already here from the open challenge: it is still read again.
    down = true;
    await page.getByTestId('wac-enabled').click();
    await expect(page.getByTestId('wac-blocker'), 'not checked against the old list').toHaveText('Could not load the templates to check them.', { timeout: 30_000 });
    await page.getByTestId('wac-enabled').click();
    await expect(page.getByTestId('wac-blocker')).toHaveCount(0);

    // Another day: nobody opens the challenge.
    await openSection(page);
    await page.getByTestId('wac-enabled').click();
    await expect(page.getByTestId('wac-blocker')).toHaveText('Could not load the templates to check them.', { timeout: 30_000 });
    await expect(page.getByTestId('wac-save')).toBeDisabled();
    down = false;
    await page.getByTestId('wac-check-retry').click();
    await expect(page.getByTestId('wac-blocker'), 'found without opening it').toHaveText(missing, { timeout: 30_000 });
    await expect(page.getByTestId('wac-check-retry')).toHaveCount(0);
    await expect(page.getByTestId('wac-save')).toBeDisabled();
    await row(page, 0).getByTestId('wac-challenge-toggle').click();
    await pickTemplate(channel(rule(page, 0, 'Not started'), 'WhatsApp'), 'workshop_plain');
    await page.getByTestId('wac-save').click();
    expect((await saved((x) => x?.enabled === true)).challenges[C1].notstarted, 'filled in → on').toMatchObject({ hours: 24, watitemplate: 'workshop_plain', watimessage: {} });
  });

  test('WAC-14 a workshop that is not created yet: it says what to do first; once created, the section is there', async ({ page }) => {
    await store().collection('workshopconfiguration').doc(W).delete();
    await store().collection('workshopsettings').doc(W).delete();
    await loginAsWshopAdmin(page);
    await page.goto(`/workshopconfig/${W}`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByText('New workshop · not saved yet')).toBeVisible({ timeout: 30_000 });
    await page.locator('.tabs .tab', { hasText: 'Settings' }).click();
    await expect(page.getByTestId('wac-not-created')).toHaveText('Save the Enrollment page first — it creates the workshop.', { timeout: 30_000 });
    await expect(page.getByTestId('wac-loading')).toHaveCount(0);
    await expect(page.getByTestId('wac-enabled')).toHaveCount(0);
    await seedWorld();
    await expect(page.getByTestId('wac-enabled')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('wac-not-created')).toHaveCount(0);
    await expect(page.getByTestId('wac-challenge')).toHaveCount(3);
  });
});
