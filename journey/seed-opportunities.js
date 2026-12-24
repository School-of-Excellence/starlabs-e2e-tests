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
 *
 * SECOND COACH ("crowd", 60 people, OPD-16 onwards) — for what needs many people or a rare record, so the exact
 * numbers above never move:
 *   R1..R7       each asked for their own upgrade event (7 events; the list shows 6); six different patterns between
 *                them; R7 has no end date                           ADDT   a ticket about an add-on, no event request
 *   D1           finance ticket, called 3 d ago → reached           D2     cancellation ticket → not reached
 *   V1           downgraded 150 d, upgraded 110 d                   V2     cancelled 40 d, bought again 20 d
 *   HELD         communication hold                                 BULKA/BULKB  end in +200 / +30 d (bulk payments)
 *   DET          the full journey: 15 records, see DET_DAYS         FRIEND referred by DET
 *   F1..F43      nothing at all
 */
'use strict';

const { TAG, initAdminAuto, seed } = require('../lib/seed-common');

const RUN = `${process.env.JNY_RUNID || 'jny'}_opd`;
const DAY = 864e5;
const pf = (k) => `${RUN}_pf_${k.toLowerCase()}`;
const nameOf = (k) => `OPD ${k} ${RUN}`;
const COACH = { id: `${RUN}_pf_coach`, name: `OPD Coach ${RUN}` };
const EVENTS = { A: `OPD Addon Event ${RUN}`, B: `OPD Upgrade Event ${RUN}`, OLD: `OPD Old Event ${RUN}`, PAST: `OPD Past Event ${RUN}` };
const CROWD_COACH = { id: `${RUN}_pf_coach2`, name: `OPD Crowd Coach ${RUN}` };
/** DET's journey map, in days from now: one call, one booked call, one event, one ticket, one upgrade, ten workshops. */
const DET_DAYS = { call: -3, booked: 3, event: -20, ticket: -5, upgrade: -120, workshops: [-40, -41, -42, -43, -44, -45, -46, -47, -48, -49] };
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

const crowd = { coachedby: null };         // null = the crowd coach
const CROWD = {
  R1: ['UP', 200], R2: ['UP', 200], R3: ['UP', 200], R4: ['UP', 200], R5: ['UP', 200], R6: ['UP', 200], R7: ['UP', null],
  ADDT: ['UP', 200], D1: ['UP', 200], D2: ['UP', 200], V1: ['UP', 200], V2: ['UP', 200], HELD: ['UP', 200],
  BULKA: ['UP', 200], BULKB: ['UP', 30], DET: ['UP', 200, { phonenumber: '+919990001234' }], FRIEND: ['CPM', 200],
};
for (let i = 1; i <= 43; i++) CROWD[`F${i}`] = ['UP', 200];
for (const k of Object.keys(CROWD)) PEOPLE[k] = [CROWD[k][0], CROWD[k][1], { ...crowd, ...(CROWD[k][2] || {}) }];

const SEEDED = ['participant metadata', 'journey', 'users_roles', 'salesleads', 'clientissue', 'appointments', 'products', 'participantsproduct',
  'event collection', 'arena events', 'event participation request', 'workshop participant enrolled', 'participantvideoask', 'new_user_data',
  'participantplanning', 'content analytics', 'healthtracker_activity', 'profile_data', 'sales_teams', 'myoperator calls'];
/** StarLabs forms live in their own database. */
const formsDb = () => { initAdminAuto(); return require('firebase-admin/firestore').getFirestore(require('firebase-admin').app(), 'firestore-forms'); };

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
  put('users_roles', { name: CROWD_COACH.name, journeycoach: true, profile_ref: ref('profile_data', CROWD_COACH.id) }, `${RUN}_u_coach2`);
  for (const [k, [j, ends, over = {}]] of Object.entries(PEOPLE)) {
    const coachedby = over.coachedby === null ? [ref('profile_data', CROWD_COACH.id)] : over.coachedby || [ref('profile_data', COACH.id)];
    put('participant metadata', {
      profileid: pf(k), name: nameOf(k), email: `${pf(k)}@example.com`, customerstatus: 'active', financialstatus: 'regular',
      activejourney: J(j), activejourneyname: JOURNEYS[j][0], purchasedate: at(-300), subscriptionend: ends == null ? null : at(ends), pp_totalpaid: 1000, ...over, coachedby,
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

  // ---- the crowd ----
  for (let i = 1; i <= 7; i++) {
    EVENTS[`R${i}`] = `OPD Event ${i} ${RUN}`;
    event(`R${i}`, 30 + i, ['DFU']); ask(`R${i}`, `R${i}`);
  }
  workshop('R2', 10); video('R3', 10); referral('R4', 10); workshop('R5', 12); video('R5', 10); video('R6', 12); workshop('R6', 10);
  ticket('ADDT', 'App issue', 'I would like to buy an add-on', 5);
  ticket('D1', 'Finance & Accounts', 'Please pause my EMI', 5);
  ticket('D2', 'Cancellation - before Consumption', 'I want to leave the programme', 40);
  put('healthtracker_activity', { profileid: pf('D1'), type: 'call', outcome: 'reached', note: 'seeded call', timestamp: at(-3), actorName: 'OPD Seed' });
  sale('V1', 'downgrade', 150); sale('V1', 'upgrade', 110); sale('V2', 'cancelled', 40); sale('V2', 'new', 20);
  put('profile_data', { name: nameOf('HELD'), deliveryonhold: true }, pf('HELD'));

  put('profile_data', { name: `OPD Caller ${RUN}`, myoperatorid: `${RUN}_op` }, `${RUN}_pf_caller`);
  put('sales_teams', { team: `OPD Team ${RUN}`, members: [`${RUN}_pf_caller`] });
  put('myoperator calls', { calledto: '9990001234', calledby: `${RUN}_op`, callstatus: 'received', time: at(DET_DAYS.call), duration: '00:05:00' });
  put('appointments', { bookedby: ref('profile_data', pf('DET')), profileid: pf('DET'), journeycoach: true, attended: false, cancelled: false, starttime: at(DET_DAYS.booked) });
  pastEvent('DET', -DET_DAYS.event);
  ticket('DET', 'App issue', 'The app is slow', -DET_DAYS.ticket);
  sale('DET', 'upgrade', -DET_DAYS.upgrade);
  for (const d of DET_DAYS.workshops) workshop('DET', -d);
  put('products', { product: `OPD Second Product ${RUN}`, type: 'NDFU' }, `${RUN}_P2`);
  put('participantsproduct', { profileid: pf('DET'), productref: P, status: null, sequenceorder: 0, subscriptionstart: at(-100) });
  put('participantsproduct', { profileid: pf('DET'), productref: ref('products', `${RUN}_P2`), status: 'completed', sequenceorder: 1, subscriptionstart: at(-200) });
  put('new_user_data', { refferedprofile: ref('profile_data', pf('DET')), name: nameOf('FRIEND') }, pf('FRIEND'));   // no date: not a touchpoint
  await w.commit();
  await formsDb().collection('formsByClient').doc(`${RUN}_form`).set({
    formid: 'PXG71F09gzNoDCraQFBG', profileid: pf('DET'), date: at(-9), ...tag,    // uP! Life Aspiration Report
    formarray: [{ fieldname: '1. What is your annual income?', value: 'OPD 12 lakh' }, { fieldname: 'Your city', value: 'OPD City' }],
  });
}

/** Removes what the New log dialog saved for these people, so a retried test starts clean. */
async function clearLogs(...keys) {
  const db = initAdminAuto().firestore();
  for (const k of keys) {
    const snap = await db.collection('healthtracker_activity').where('profileid', '==', pf(k)).get();
    for (const d of snap.docs) if (!d.data().testrunid) await d.ref.delete();
  }
}

/** A play heartbeat `minutesAgo` ago (0 = playing now; below 0 stays live for that long, so a slow test cannot miss it). `from` says which app: EiFlix or Solar Voice. */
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
  await clearLogs(...Object.keys(PEOPLE).filter((k) => !/^F\d+$/.test(k) || k === 'F1'));    // F2..F43 are never logged
  await formsDb().collection('formsByClient').doc(`${RUN}_form`).delete();
}

module.exports = { RUN, PEOPLE, CROWD, COACH, CROWD_COACH, DET_DAYS, EVENTS, clearLogs, pf, nameOf, seedOpportunities, teardownOpportunities, playNow };
