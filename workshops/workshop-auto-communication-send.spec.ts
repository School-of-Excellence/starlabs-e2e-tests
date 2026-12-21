// workshop-auto-communication-send.spec.ts — what the 9 PM function sends for Settings → Auto communication, and to whom
// (starlabs-angular plan specs/plans/2026-12-21-workshop-auto-communication.md). The screen itself is
// workshop-auto-communication.spec.ts (WAC-*); this file starts where that one stops: at the saved rule.
//
// The REAL function code runs in this process against the emulator (support/cf-workshop.ts); WATI is a recorder, so nothing
// can be sent. An email is one `email archive` row, and the emulator has no trigger on it.
//
//   WAS-01  A rule made and saved on the screen → that night only the person who is due gets it, by WhatsApp and by email, with
//           the values chosen. NEGATIVE CONTROLS: not long enough ago, on hold, queued for the workshop, already working on
//           the challenge, already on the next one, account deleted. The same night again: nothing.
//   WAS-02  Every night: one a night, it stops after the number of nights, and follows the person to the next challenge.
//   WAS-03  Not started: the hours count from the enrolment, from finishing the challenge before, or from the start date.
//   WAS-04  Not live, completed or switched off → nothing; then the same person gets it (the zeros were real).
//   WAS-05  WATI says no → tried again the next night. No answer at all → never again: it may have gone. The email goes anyway.
//   WAS-06  The whole 9 PM run: the evergreen workshop's message of the day (typed on several lines, sent on one), live on the
//           web only, then the reminder. One failed person stops nobody.
//
// CF-AHEAD GUARD: skipped while the cloud function checkout has no sendChallengeAutoCommunication (CF_PATH=../cloud-function
// for a local run against the change). Emulator only.
//
// Hooks — prefix `wac` (auto-communication), all driven by WAC-*; `ws-toggle-section-autocomm` is not needed here.
import { test, expect, Page, Route } from '@playwright/test';
import { installWshopStubs, loginAsWshopAdmin, workshopSettingsDoc } from './support/wshop';
import { cfHas, CfWorkshop, loadCfWorkshop, watiSent } from './support/cf-workshop';
import { attachConsoleGuard, assertNoFatal } from '../queue/support/console-guard';
import { db, pollUntil } from '../queue/support/firestore-admin';

const RUN = process.env.WSHOP_RUNID || 'wshop';
const TAG = { testrunid: RUN, _testdata: true };
const W = `${RUN}_W_autosend`, W_OFF = `${RUN}_W_autosend_off`;
const TITLE = `Auto Send Workshop ${RUN}`;
const LINK = `https://eiflix-workshop.web.app/workshop/${W}`;
const [C1, C2] = ['one', 'two'].map(n => `${RUN}_was_${n}`);
const MAIL = { id: `${RUN}_was_mail`, name: `WAS Reminder ${RUN}` };
const WATI = 'workshop_reminder_3variable';
const HOUR = 3_600_000, DAY = 24 * HOUR;
/** 9 PM in India. */
const NIGHT = new Date('2026-12-21T15:30:00Z').getTime();
const store = () => db() as any;

// ── the people: each with an own phone number, so a post says whose it is ──────────────────────────────────────
const KEYS = ['due', 'early', 'held', 'queued', 'working', 'next', 'deleted', 'refused', 'silent'] as const;
type Key = typeof KEYS[number];
const phone = (k: Key) => `90000001${10 + KEYS.indexOf(k)}`;
const pid = (k: Key) => `${RUN}_was_${k}`;
const pw = (k: Key) => `${RUN}_was_pw_${k}`;
const mailOf = (k: Key) => `was-${k}+${RUN}@example.com`;

const act = (id: string, doneAt?: number) => ({ type: 'audio', challengeid: id, name: id, status: doneAt ? 'completed' : 'notstarted', ...(doneAt ? { completed: new Date(doneAt) } : {}) });
/** The person's copy of the two challenges, two activities each; `one` / `two`: when each activity was done. */
const sets = (one: number[] = [], two: number[] = []) => [[C1, one], [C2, two]].map(([challengeid, done]: any) => ({
  type: 'challenge', challengeid, status: done.length === 2 ? 'completed' : done.length ? 'inprogress' : 'notstarted',
  ...(done.length === 2 ? { completed: new Date(done[1]) } : {}),
  challenges: [act('a', done[0]), act('b', done[1])],
}));
async function person(k: Key, enrolledAt: number, challenges = sets(), profile: Record<string, any> = {}): Promise<void> {
  await store().collection('new_user_data').doc(pid(k)).set({ name: `Was ${k}`, email: mailOf(k), phonenumber: phone(k), countryCode: '+91', ...TAG, ...profile });
  await store().collection('participant workshop').doc(pw(k)).set({
    profileid: pid(k), workshopref: store().collection('workshopconfiguration').doc(W), created: new Date(enrolledAt), challenges, ...TAG,
  });
}

// ── the workshop and its rules ──────────────────────────────────────────────────────────────────────────────────
const ruleOf = (more: Record<string, any> = {}) => ({
  hours: 24, repeat: 'once', nights: 5, watitemplate: WATI, watimessage: { name: { type: 'name' }, link: { type: 'workshopurl' } }, emailtemplate: '', emailmessage: {}, ...more,
});
async function workshop(id: string, more: Record<string, any> = {}): Promise<void> {
  const set = (challengeid: string, heading: string) => ({ type: 'challenge', challengeid, heading, subheading: '', challenges: [act('a'), act('b')] });
  await store().collection('workshopconfiguration').doc(id).set({
    docid: id, active: true, webactive: false, eiflixmobileactive: false, testmode: false, workshoptype: 'selfpaced',
    detailpage: { title: TITLE, description: 'x' }, challenges: [set(C1, 'First'), set(C2, 'Second')], ...TAG, ...more,
  });
}
const rules = (challenges?: Record<string, any>, enabled = true): Promise<void> =>
  store().collection('workshopsettings').doc(W).set({ workshopid: W, ...TAG, ...(challenges ? { autocommunication: { enabled, challenges } } : {}) });

// ── what was sent ───────────────────────────────────────────────────────────────────────────────────────────────
const logOf = async (k: Key, challengeid: string, status: 'notstarted' | 'inprogress') =>
  (await store().collection('workshopautocommunicationlogs').doc(`${pw(k)}_${challengeid}_${status}`).get()).data();
const emails = async (): Promise<any[]> => (await store().collection('email archive').where('metadata.workshopid', '==', W).get()).docs.map((d: any) => d.data());

test.describe('Auto communication — what the 9 PM run sends (the real function, WATI recorded)', () => {
  test.skip(!process.env.FIRESTORE_EMULATOR_HOST, 'emulator only: the function\'s own database access must never reach a real project');
  test.skip(!cfHas(/exports\.sendChallengeAutoCommunication\s*=/), 'the cloud function checkout does not have Auto communication yet (components/workshop.js)');

  let cf: CfWorkshop;
  let watiBefore: any = null;

  /** Whose number each post went to, in the order of KEYS (five people are sent to at once). Other tests' people are left out. */
  const sentTo = (broadcast = 'Workshop Auto Communication'): Key[] => KEYS.flatMap(k =>
    cf.posts.filter(p => p.body.broadcast_name === broadcast && p.url.endsWith(phone(k))).map(() => k));
  const run = (at: number) => cf.quiet(() => cf.workshop.sendChallengeAutoCommunication({ now: new Date(at) }));

  async function clean(): Promise<void> {
    const gone = [
      ...KEYS.flatMap(k => [store().collection('new_user_data').doc(pid(k)), store().collection('participant workshop').doc(pw(k))]),
      ...[W, W_OFF].flatMap(id => [store().collection('workshopconfiguration').doc(id), store().collection('workshopsettings').doc(id)]),
      store().collection('workshop participant enrolled').doc(pw('queued')), store().collection('email templates').doc(MAIL.id),
      ...(await store().collection('workshopautocommunicationlogs').where('workshopid', '==', W).get()).docs.map((d: any) => d.ref),
      ...(await store().collection('email archive').where('metadata.workshopid', '==', W).get()).docs.map((d: any) => d.ref),
    ];
    await Promise.all(gone.map(ref => ref.delete()));
  }

  test.beforeAll(async () => {
    const ref = store().collection('classify').doc('eventwati');
    const snap = await ref.get();
    watiBefore = snap.exists && snap.data()._testdata !== true ? snap.data() : null;
    await ref.set({ apikey: `e2e-fake-${RUN}`, serverid: `e2e-fake-${RUN}`, ...TAG });
    cf = loadCfWorkshop();
  });
  test.beforeEach(async () => {
    await clean();
    cf.posts.length = 0;
    cf.answer = watiSent;
    await workshop(W);
    await store().collection('email templates').doc(MAIL.id).set({
      docid: MAIL.id, templatename: MAIL.name, templatemodel: ['name', 'cta'], subject: 'Your next step', htmlbody: '<p>Hi {{name}} {{cta}}</p>', templatealias: 'was-reminder',
      postmarktemplateid: 4343, servername: 'starlabs', active: true, postmarkstatus: 'approved', templatevalidated: true, templatestatus: 'created', ...TAG,
    });
  });
  test.afterAll(async () => {
    await clean();
    const wati = store().collection('classify').doc('eventwati');
    if (watiBefore) await wati.set(watiBefore); else await wati.delete();
  });

  test('WAS-01 a rule saved on the screen reaches exactly the person who is due, by WhatsApp and email', async ({ page }) => {
    const guard = attachConsoleGuard(page);
    await rules();
    await installWshopStubs(page);
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET,OPTIONS', 'access-control-allow-headers': 'authorization, accept, content-type' };
    const template = { id: '1', elementName: WATI, status: 'APPROVED', category: 'MARKETING', lastModified: '2026-12-21T06:00:00Z', bodyOriginal: 'Hi {{name}}, {{message}} {{link}}', customParams: [] };
    await page.route(/^https:\/\/live-mt-server\.wati\.io\//, (route: Route) => {
      const first = new URL(route.request().url()).searchParams.get('pageNumber') === '1';
      return route.request().method() === 'OPTIONS' ? route.fulfill({ status: 204, headers, body: '' })
        : route.fulfill({ status: 200, headers, contentType: 'application/json', body: JSON.stringify({ messageTemplates: first ? [template] : [], link: { total: 1 } }) });
    });
    await loginAsWshopAdmin(page);
    await setUpRule(page);
    assertNoFatal(guard, 'WAS-01: no fatal console errors / pageerrors');

    const long = NIGHT - 30 * HOUR;
    await person('due', long);
    await person('early', NIGHT - 23 * HOUR);
    await person('held', long, sets(), { deliveryonhold: true });
    await person('queued', long);
    await store().collection('workshop participant enrolled').doc(pw('queued')).set({
      status: 'enrollednotstarted', profileid: pid('queued'), workshopref: store().collection('workshopconfiguration').doc(W), participantworkshopref: store().collection('participant workshop').doc(pw('queued')), ...TAG,
    });
    await person('working', long, sets([long]));
    await person('next', long, sets([long, long]));
    await person('deleted', long, sets(), { accountdeleted: true });

    await run(NIGHT);
    expect(sentTo(), 'WAS-01: one person, once').toEqual(['due']);
    const post = cf.posts.find(p => p.url.endsWith(phone('due')))!;
    expect(post.url).toBe(`https://live-mt-server.wati.io/e2e-fake-${RUN}/api/v1/sendTemplateMessage?whatsappNumber=91${phone('due')}`);
    expect(post.body.template_name).toBe(WATI);
    expect(Object.fromEntries(post.body.parameters.map((p: any) => [p.name, p.value])), 'WAS-01: the values chosen on the screen')
      .toEqual({ name: 'Was due', message: 'Your first step is waiting.', link: LINK });
    const rows = await emails();
    expect(rows.map(r => r.emailid), 'WAS-01: one email, to the same person').toEqual([[mailOf('due')]]);
    expect(rows[0]).toMatchObject({
      type: 'workshopautocommunication', status: 'send', subject: 'Your next step', templatedocid: MAIL.id, postmarktemplateid: 4343, servername: 'starlabs', profileid: [pid('due')],
      from: 'starlabs@excellenceinstallation.com', datamodel: { name: 'Was due', cta: LINK },
      metadata: { workshopid: W, participantworkshopid: pw('due'), challengeid: C1, challengestatus: 'notstarted' },
    });

    await run(NIGHT + 10 * 60_000);
    await run(NIGHT + DAY);
    expect(sentTo().filter(k => k === 'due'), 'WAS-01: Once is once').toEqual(['due']);
    expect(sentTo(), 'WAS-01: the next night it is the other one\'s turn').toEqual(['due', 'early']);
  });

  /** On the screen: on; challenge 1, Not started, 24 h, once, by WhatsApp and email. */
  async function setUpRule(page: Page): Promise<void> {
    await page.goto(`/workshopconfig/${W}`, { waitUntil: 'domcontentloaded' });
    await page.locator('.tabs .tab', { hasText: 'Settings' }).click({ timeout: 30_000 });
    await page.locator('#st-autocomm').scrollIntoViewIfNeeded();
    await page.getByTestId('wac-enabled').click({ timeout: 30_000 });
    const first = page.getByTestId('wac-challenge').nth(0);
    await first.getByTestId('wac-challenge-toggle').click();
    const rule = first.getByTestId('wac-rule').nth(1);
    await rule.getByTestId('wac-hours').fill('24');
    for (const [i, name, values] of [
      [0, WATI, { name: 'Name', message: 'Static value', link: 'Workshop URL' }],
      [1, MAIL.name, { name: 'Name', cta: 'Workshop URL' }],
    ] as const) {
      const channel = rule.getByTestId('wac-channel').nth(i);
      await channel.getByTestId('wac-template-pick').click();
      await channel.getByTestId('wac-template-search').fill(name);
      await channel.getByTestId('wac-template-option').filter({ hasText: name }).first().click();
      for (const [variable, source] of Object.entries(values)) {
        const row = channel.getByTestId('wac-var-row').filter({ has: page.locator(`[title="{{${variable}}}"]`) });
        await row.getByTestId('wac-var-pick').click();
        await row.getByTestId('wac-var-option').filter({ hasText: new RegExp(`^\\s*${source}\\s*$`) }).click();
        if (source === 'Static value') await row.getByTestId('wac-var-static').fill('Your first step is waiting.');
      }
    }
    await page.getByTestId('wac-save').click();
    await pollUntil(async () => (await workshopSettingsDoc(W))?.autocommunication, (a: any) => a?.enabled === true, { timeoutMs: 20_000, label: 'the saved rule' });
  }

  test('WAS-02 every night: one a night, it stops after the number of nights, then follows the person to the next challenge', async () => {
    await rules({
      [C1]: { inprogress: ruleOf({ hours: 12, repeat: 'nightly', nights: 2 }) },
      [C2]: { notstarted: ruleOf({ watitemplate: 'second_template' }) },
    });
    await person('due', NIGHT - 200 * HOUR, sets([NIGHT - 13 * HOUR]));
    const counts: number[] = [];
    for (const at of [NIGHT, NIGHT + 10 * 60_000, NIGHT + DAY, NIGHT + 2 * DAY, NIGHT + 3 * DAY]) {
      await run(at);
      counts.push(sentTo().length);
    }
    expect(counts, 'WAS-02: two nights, never twice in one').toEqual([1, 1, 2, 2, 2]);
    expect((await logOf('due', C1, 'inprogress')).whatsapp).toMatchObject({ count: 2, lastday: '2026-12-22', status: 'sent' });

    const finished = NIGHT + 3 * DAY + HOUR;
    await person('due', NIGHT - 200 * HOUR, sets([NIGHT - 13 * HOUR, finished]));
    await run(NIGHT + 4 * DAY);
    expect(sentTo().length, 'WAS-02: 23 hours after finishing').toBe(2);
    await run(NIGHT + 5 * DAY);
    expect(cf.posts.filter(p => p.url.endsWith(phone('due'))).map(p => p.body.template_name)).toEqual([WATI, WATI, 'second_template']);
    expect((await logOf('due', C2, 'notstarted')).whatsapp.count).toBe(1);
  });

  test('WAS-03 not started: from the enrolment, from finishing the challenge before, or from the start date', async () => {
    const challenge = { notstarted: ruleOf() };
    await rules({ [C1]: challenge, [C2]: challenge });
    const old = NIGHT - 300 * HOUR;
    await person('due', NIGHT - 25 * HOUR);
    await person('early', NIGHT - 23 * HOUR);
    await person('next', old, sets([old, NIGHT - 25 * HOUR]));
    await person('working', old, sets([old, NIGHT - 23 * HOUR]));
    await run(NIGHT);
    expect(sentTo(), 'WAS-03: 25 hours yes, 23 hours no, for both').toEqual(['due', 'next']);

    // Challenge 2 opens at 10:00 in India on the day of NIGHT + 1.
    const live = store().collection('workshopconfiguration').doc(W);
    const [one, two] = (await live.get()).data().challenges;
    await live.update({ challenges: [one, { ...two, startdate: new Date('2026-12-21T18:30:00Z'), starttime: new Date('2026-12-21T04:30:00Z') }] });
    for (const d of (await store().collection('workshopautocommunicationlogs').where('workshopid', '==', W).get()).docs) await d.ref.delete();
    cf.posts.length = 0;
    await run(NIGHT);
    expect(sentTo(), 'WAS-03: nobody is reminded of a challenge that is not open').toEqual(['due']);
    await run(NIGHT + DAY);
    expect(sentTo(), 'WAS-03: open for 11 hours').toEqual(['due', 'early']);
    await run(NIGHT + 2 * DAY);
    expect(sentTo(), 'WAS-03: open for 35 hours').toEqual(['due', 'early', 'working', 'next']);
  });

  test('WAS-04 a workshop that is not live, completed, or switched off sends nothing', async () => {
    const challenge = { [C1]: { notstarted: ruleOf({ emailtemplate: MAIL.id, emailmessage: { name: { type: 'name' } } }) } };
    const live = store().collection('workshopconfiguration').doc(W);
    await person('due', NIGHT - 30 * HOUR);
    await rules(challenge);
    await live.update({ active: false });
    expect((await run(NIGHT)).join('\n'), 'WAS-04: it was looked at').toContain('not live or completed');
    await live.update({ active: true, workshopcompleted: true });
    await run(NIGHT);
    await live.update({ workshopcompleted: false });
    await rules(challenge, false);
    await run(NIGHT);
    expect([sentTo(), await emails(), await logOf('due', C1, 'notstarted')], 'WAS-04: three times nothing').toEqual([[], [], undefined]);

    await live.update({ active: false, eiflixmobileactive: true });                           // one of the three is enough
    await rules(challenge);
    await run(NIGHT);
    expect(sentTo(), 'WAS-04: live and on → the same person gets it').toEqual(['due']);
    expect((await emails()).length).toBe(1);
  });

  test('WAS-05 WATI refuses → the next night again; no answer → never again; the email goes either way', async () => {
    await rules({ [C1]: { notstarted: ruleOf({ emailtemplate: MAIL.id, emailmessage: { name: { type: 'name' }, cta: { type: 'workshopname' } } }) } });
    for (const k of ['due', 'refused', 'silent'] as const) await person(k, NIGHT - 30 * HOUR);
    cf.answer = url => {
      if (url.endsWith(phone('refused'))) return { result: false, info: 'Template is not approved' };
      if (url.endsWith(phone('silent'))) throw Object.assign(new Error('timeout'), { code: 'ECONNABORTED' });
      return watiSent();
    };
    const lines = await run(NIGHT);
    expect(sentTo()).toEqual(['due', 'refused', 'silent']);
    expect((await logOf('refused', C1, 'notstarted')).whatsapp).toMatchObject({ status: 'failed', error: 'Template is not approved', count: 0 });
    expect((await logOf('silent', C1, 'notstarted')).whatsapp).toMatchObject({ status: 'failed', count: 1 });
    expect((await emails()).map(r => r.emailid[0]).sort(), 'WAS-05: everyone has the email').toEqual((['due', 'refused', 'silent'] as const).map(mailOf).sort());
    expect(lines.join('\n'), 'WAS-05: the WATI key is never logged').not.toContain('Bearer');

    cf.answer = watiSent;
    cf.posts.length = 0;
    await run(NIGHT + DAY);
    expect(sentTo(), 'WAS-05: only the refused one').toEqual(['refused']);
    expect((await logOf('refused', C1, 'notstarted')).whatsapp).toMatchObject({ status: 'sent', count: 1 });
    expect((await emails()).length, 'WAS-05: no second email').toBe(3);
  });

  test('WAS-06 the 9 PM run: the message of the day, then the reminder; one failed person stops nobody', async () => {
    const daily = {
      evergreenWorkshop: true, active: false,
      evergreenWorkshopMeta: { workshopDays: 3, dailyCommunication: { 0: 'Day 0', 1: 'Day 1\n\nOpen the app ', 2: 'Day 2' }, dailyCommunication2: { 0: 'More 0', 1: 'More 1', 2: 'More 2' } },
    };
    await workshop(W, { ...daily, webactive: true });
    await workshop(W_OFF, daily);
    await rules({ [C1]: { notstarted: ruleOf() } });
    const now = Date.now();                                                                   // the daily message goes by the real time
    await person('refused', now - HOUR);
    await person('due', now - 25 * HOUR);
    await person('held', now - 25 * HOUR, sets(), { deliveryonhold: true });
    await person('early', now - 73 * HOUR);                                                   // its three days are over
    await person('next', now - 25 * HOUR, sets([now - 2 * HOUR, now - HOUR], [now - HOUR, now - HOUR]));   // finished
    await person('queued', now - 25 * HOUR);
    await store().collection('participant workshop').doc(pw('queued')).update({ workshopref: store().collection('workshopconfiguration').doc(W_OFF) });
    cf.answer = url => {
      if (url.endsWith(phone('refused'))) throw Object.assign(new Error('refused'), { response: { status: 500, data: 'no' } });
      return watiSent();
    };
    await cf.quiet(() => cf.workshop.workshopautocommunicationschedule.run({}));

    expect(sentTo('WorkshopEvergreenEiflix'), 'WAS-06: the message of the day').toEqual(['due', 'refused']);
    const post = cf.posts.find(p => p.body.broadcast_name === 'WorkshopEvergreenEiflix' && p.url.endsWith(phone('due')))!;
    expect(post.body.template_name).toBe('workshop_evergreen_auto_3variable_reminder');
    expect(post.body.parameters, 'WAS-06: both texts of day 1, on one line (WhatsApp refuses a line break)').toEqual([
      { name: 'name', value: 'Was due' }, { name: 'message', value: 'Day 1 Open the app' }, { name: '1', value: 'More 1' }, { name: 'link', value: LINK },
    ]);
    expect(sentTo(), 'WAS-06: and the reminder, only for the one who is due').toEqual(['due']);
  });
});
