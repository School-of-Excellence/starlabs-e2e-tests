// @ts-nocheck
/**
 * seed-opportunities.js — the world for /opportunities-dashboard (journey/opportunities-dashboard.spec.ts, OPD-*).
 *
 * Written by the spec's beforeAll and removed by its afterAll, NOT by seedJourney(): the dashboard's sources
 * (participant metadata, salesleads, appointments, users_roles…) are shared with other journey specs, and this keeps
 * their counts untouched. Own run tag `<run>_opd`. Everyone here has the same coach, so picking that coach on the
 * screen leaves exactly these people whatever else the emulator holds.
 *
 * Only RAW source docs are written. Every group, count and band on the screen is worked out by the app.
 *
 * WHO IS WHO (days ago unless "+"; active, clear and Eco system unless said):
 *   UPA UPB UPC  upgraded 10 d ago; workshop + video + event + referral before it → they ARE the pattern (4 types)
 *   PAT75        3 of the 4 types (75%) → expected upgrade          PAT50  2 of 4 (50%) → must stay out (rule is 70%)
 *   ADD          asked for event A: journey included, product not owned → add-on
 *   UPR          asked for event B: journey not included → upgrade
 *   BOTH         asked for A (add-on) and B (upgrade): counted once everywhere
 *   OWNER        asked for A and owns its product → no request       OLDREQ asked for an event held 60 d ago → no request
 *   DWN          finance ticket asking for a refund → Strong         FINQ   plain finance question, 40 d → weak
 *   TKT          a ticket that is not about money → no downgrade     REV    downgraded 60 d, upgraded 20 d → revived
 *   QUIET        last did something 50 d ago, nothing booked since   MISSED last 30 d ago, missed an event 10 d ago
 *   PLAN         JC call booked for +3 d → has a plan                MONTH  has this month's plan → has a plan
 *   DFU / INST   on a DFU journey / on DEEE (DFU type, but its own group)
 *   LOCK DEFA NONACT DISC   the other statuses                       NOCO   no coach
 *   TESTU        testuser:true, same coach → must never be counted
 */
'use strict';

const { TAG, initAdminAuto, seed } = require('../lib/seed-common');

const RUN = `${process.env.JNY_RUNID || 'jny'}_opd`;
const DAY = 864e5;
const pf = (k) => `${RUN}_pf_${k.toLowerCase()}`;
const nameOf = (k) => `OPD ${k} ${RUN}`;
const COACH = { id: `${RUN}_pf_coach`, name: `OPD Coach ${RUN}` };
const EVENTS = { A: `OPD Addon Event ${RUN}`, B: `OPD Upgrade Event ${RUN}`, OLD: `OPD Old Event ${RUN}`, PAST: `OPD Past Event ${RUN}` };
const JOURNEYS = {
  UP: ['uP! OPD', 'Eco system'], CPM: ['CPM OPD', 'Eco system'], BIG: ['B!G OPD', 'Eco system'],
  LYL: ['Launch Your Legacy OPD', 'Eco system'], DFU: ['OPD Session', 'DFU'], INST: ['DEEE', 'DFU'],
};

/** key → [journey, ends in days, metadata overrides] */
const PEOPLE = {
  UPA: ['UP', 200], UPB: ['UP', 200], UPC: ['UP', 200], PAT75: ['UP', 40], PAT50: ['UP', 40],
  ADD: ['CPM', 150], UPR: ['BIG', 300], BOTH: ['LYL', 500], OWNER: ['CPM', 150], OLDREQ: ['BIG', 150],
  DWN: ['CPM', 200], FINQ: ['CPM', 200], TKT: ['CPM', 200], REV: ['CPM', 200], QUIET: ['UP', 200], MISSED: ['UP', 200],
  PLAN: ['UP', 200], MONTH: ['UP', 200], DFU: ['DFU', 200], INST: ['INST', 200],
  LOCK: ['UP', 200, { financialstatus: 'locked' }], DEFA: ['UP', 200, { financialstatus: 'defaulted' }],
  NONACT: ['UP', 200, { customerstatus: 'non active' }], DISC: ['UP', 200, { customerstatus: 'discontinued' }],
  NOCO: ['UP', 200, { coachedby: [] }], TESTU: ['UP', 200, { testuser: true }],
};

const SEEDED = ['participant metadata', 'journey', 'users_roles', 'salesleads', 'clientissue', 'appointments', 'products', 'participantsproduct',
  'event collection', 'arena events', 'event participation request', 'workshop participant enrolled', 'participantvideoask', 'new_user_data',
  'participantplanning', 'content analytics'];

async function seedOpportunities() {
  await teardownOpportunities();
  const admin = initAdminAuto();
  const db = admin.firestore();
  const T = admin.firestore.Timestamp;
  const tag = TAG(RUN);
  const now = Date.now();
  const at = (days) => T.fromMillis(now + days * DAY);
  const ref = (col, id) => db.collection(col).doc(id);
  const w = db.batch();
  let n = 0;
  const put = (col, data, id = `${RUN}_${++n}`) => w.set(ref(col, id), { docid: id, ...data, ...tag });
  const J = (k) => ref('journey', `${RUN}_J_${k}`);

  for (const [k, [journey, type]] of Object.entries(JOURNEYS)) put('journey', { id: J(k).id, journey, type, sequence: 995, atcmodel: null }, J(k).id);
  put('users_roles', { name: COACH.name, journeycoach: true, profile_ref: ref('profile_data', COACH.id) }, `${RUN}_u_coach`);
  for (const [k, [j, ends, over]] of Object.entries(PEOPLE)) {
    put('participant metadata', {
      profileid: pf(k), name: nameOf(k), email: `${pf(k)}@example.com`, customerstatus: 'active', financialstatus: 'regular',
      activejourney: J(j), activejourneyname: JOURNEYS[j][0], coachedby: [ref('profile_data', COACH.id)],
      purchasedate: at(-300), subscriptionend: at(ends), pp_totalpaid: 1000, ...over,
    }, pf(k));
  }

  const workshop = (k, d) => put('workshop participant enrolled', { profileid: pf(k), enrollmentdate: at(-d) });
  const video = (k, d) => put('participantvideoask', { profileid: pf(k), uploaded: at(-d), created: at(-d) });
  const referral = (k, d) => put('new_user_data', { refferedprofile: ref('profile_data', pf(k)), name: 'OPD friend', created: at(-d) });
  const pastEvent = (k, d, status = 'attended') => put('event participation request',
    { profileid: pf(k), status, eventref: ref('event collection', `${RUN}_E_PAST`), eventdate: at(-d), doccreateddate: at(-d - 2) });
  const sale = (k, journeytype, d) => put('salesleads', { profileid: pf(k), journeytype, status: 'approved', purchasedate: at(-d), date: at(-d), salespersonname: 'OPD Sales', purchaselabel: 'OPD plan' });
  const ticket = (k, category, issue, d) => put('clientissue', { clientid: pf(k), issueno: 9000 + ++n, category, issue, reporteddate: at(-d) });

  // the pattern: four types, all before the upgrade
  for (const [k, upgraded] of [['UPA', 10], ['UPB', 10], ['UPC', 10], ['REV', 20]]) {
    workshop(k, upgraded + 20); video(k, upgraded + 24); pastEvent(k, upgraded + 28); referral(k, upgraded + 32);
    sale(k, 'upgrade', upgraded);
  }
  sale('REV', 'downgrade', 60);
  workshop('PAT75', 5); video('PAT75', 6); pastEvent('PAT75', 7);
  workshop('PAT50', 5); video('PAT50', 6);

  // event requests. A includes CPM and LYL journeys and sells product P; B and OLD include only the DFU journey
  const P = ref('products', `${RUN}_P`);
  put('products', { product: `OPD Product ${RUN}`, atcmodel: null, type: 'NDFU' }, P.id);
  const event = (k, startdays, journeys) => {
    put('event collection', { name: EVENTS[k], ...(startdays == null ? {} : { start_date: at(startdays) }) }, `${RUN}_E_${k}`);
    if (journeys) put('arena events', { productref: P, eventref: ref('event collection', `${RUN}_E_${k}`), eligibility: { journeyid: journeys.map((j) => J(j).id), customerstatus: ['active'] } }, `${RUN}_AE_${k}`);
  };
  event('A', 30, ['CPM', 'LYL']); event('B', 40, ['DFU']); event('OLD', -60, ['DFU']); event('PAST', null);
  const ask = (k, e) => put('event participation request', { profileid: pf(k), status: 'requested', initiatedfrom: 'app', arenaeventid: `${RUN}_AE_${e}`, eventref: ref('event collection', `${RUN}_E_${e}`), doccreateddate: at(-5) });
  ask('ADD', 'A'); ask('UPR', 'B'); ask('BOTH', 'A'); ask('BOTH', 'B'); ask('OWNER', 'A'); ask('OLDREQ', 'OLD');
  put('participantsproduct', { profileid: pf('OWNER'), productref: P, status: null, sequenceorder: 0 });

  ticket('DWN', 'Finance & Accounts', 'Please refund my last payment, I want to cancel', 10);
  ticket('FINQ', 'Finance & Accounts', 'Where can I find my invoice?', 40); workshop('FINQ', 5);
  ticket('TKT', 'App issue', 'The app does not open', 5);
  workshop('QUIET', 50);
  workshop('MISSED', 30); pastEvent('MISSED', 10, 'unattended');
  workshop('PLAN', 5);
  put('appointments', { bookedby: ref('profile_data', pf('PLAN')), profileid: pf('PLAN'), journeycoach: true, attended: false, cancelled: false, starttime: at(3), endtime: at(3.02) });
  workshop('MONTH', 5);
  const m = new Date(now);
  put('participantplanning', { profileid: pf('MONTH'), monthstartdate: T.fromDate(new Date(m.getFullYear(), m.getMonth(), 1, 12)), workshop: ['OPD workshop'] });
  for (const k of ['DFU', 'INST', 'LOCK', 'DEFA', 'NONACT', 'DISC', 'NOCO', 'TESTU']) workshop(k, 5);
  await w.commit();
}

/** A play heartbeat `minutesAgo` ago (0 = playing now). `from` says which app: EiFlix or Solar Voice. */
async function playNow(k, title, from, minutesAgo = 0) {
  const admin = initAdminAuto();
  const id = `${RUN}_play_${k}`;
  await admin.firestore().collection('content analytics').doc(id).set({
    docid: id, profileid: pf(k), videoname: title, from, platform_name: 'ios',
    logdate: admin.firestore.Timestamp.fromMillis(Date.now() - minutesAgo * 60e3), ...TAG(RUN),
  });
}

async function teardownOpportunities() {
  const db = initAdminAuto().firestore();
  await seed.teardownCollections(db, SEEDED, RUN);
  // logs the app itself wrote (New log dialog): no testrunid, so by person
  for (const k of Object.keys(PEOPLE)) {
    const snap = await db.collection('healthtracker_activity').where('profileid', '==', pf(k)).get();
    for (const d of snap.docs) await d.ref.delete();
  }
}

module.exports = { RUN, PEOPLE, COACH, EVENTS, pf, nameOf, seedOpportunities, teardownOpportunities, playNow };
