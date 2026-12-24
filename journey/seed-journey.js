// @ts-nocheck
/**
 * seed-journey.js — stand up the Journey & Products world on the dedicated disposable test project
 * (slabs-queue-e2e-exdcz), reusing the proven queue-suite primitives (allowlist-guarded admin init,
 * the staff auth chain, the dashboard route-grant doc shape) via lib/seed-common.
 *
 * Covers the test-project-only Journey & Products screens (recon: e2e/recon-allcomp/journey-products.md):
 *   Product Designer catalog : /addjourney /addproduct /journeyproductmap /addpackage /deliverysequence
 *   Participant management    : /participantpurchase/:pid  /journeysupport/:pid  /participantproduct
 *                               /participantdeliverysequence/:pid
 *   Dashboards (render only)  : /productinitiated-dashboard
 *
 * WATSON / SALESCRM (GROUP NOTES): journey-product-purchase + journeyplan lazily init a SEPARATE
 * Firebase app via getApp("watson"); saleslead/onboarding-pipeline use getApp("salescrm"). In the test
 * build environment.ts carries NO `watson`/`salescrm` keys, so AuthguardService.initializeWatson()
 * SKIPS initializeApp and getApp("watson") THROWS. We NEVER drive a Watson/SalesCRM action; the silent
 * init failure is tolerated by the journey suite's console guard (see support/journey.ts JOURNEY_IGNORABLE).
 * NO Watson/SalesCRM doc is ever seeded. See README/blockers.
 *
 * PRODUCTION-SAFE BY CONSTRUCTION: every write goes through seed.initAdmin() (hard-aborts off the test
 * project), every doc is tagged {testrunid:'jny', _testdata:true}, and NO ATC collection is ever touched
 * (journeys + products are seeded with atcmodel:null so every ATC branch stays dead).
 *
 * Actors (custom roster — Journey & Products needs an admin super-role + a journeycoach + integrator;
 * the queue makeStaff roster only carries admin/mentor/specialist/big, so we define our own here):
 *   admin+jny@example.com         roles {admin, ah}      — super-role: sees every catalog/participant screen
 *   journeycoach+jny@example.com  roles {journeycoach}    — /opportunities scope (render only)
 *   integrator+jny@example.com    roles {integrator}      — Product Designer catalog (gates commented out)
 *   participant0+jny@example.com  roles {participant}     — the :pid for purchase / support / delivery
 *
 * Usage:  node e2e/journey/seed-journey.js --seed | --teardown   (run from the e2e/ dir)
 */
'use strict';

const { seed, seedDashboardRoutes, TAG } = require('../lib/seed-common');

const TESTRUNID = process.env.JNY_RUNID || 'jny';

// EMULATOR support: when FIRESTORE_EMULATOR_HOST is set, init an emulator-pinned admin (projectId from
// FIREBASE_PROJECT, default starlabs-cicd) instead of the cloud-allowlisted seed.initAdmin(). firebase-admin
// then routes Firestore/Auth to the local emulator automatically. Mirrors fixtures/seed-emulator.js's
// initEmulatorAdmin(); the cloud path (no emulator host set) is unchanged.
function initAdminAuto() {
  if (process.env.FIRESTORE_EMULATOR_HOST) {
    const a = require('firebase-admin');
    const PROJECT = process.env.FIREBASE_PROJECT || 'starlabs-cicd';
    if (!a.apps.length) a.initializeApp({ projectId: PROJECT, storageBucket: `${PROJECT}.appspot.com` });
    return a;
  }
  return seed.initAdmin();
}

// ---- deterministic doc ids (run-prefixed; idempotent re-seed) ----------------------------------
const ID = {
  // catalog
  J1: `${TESTRUNID}_J1`,        // journey "Test Journey <run>" (mapped to product, used as purchase journeyref)
  J2: `${TESTRUNID}_J2`,        // journey "Test Journey Two <run>" (UNMAPPED — JP-04 maps it fresh)
  P1: `${TESTRUNID}_P1`,        // products "Test Product <run>" (atcmodel:null)
  P2: `${TESTRUNID}_P2`,        // products "Test Product Two <run>"
  PKG1: `${TESTRUNID}_PKG1`,    // package "Test Package <run>"
  J2P1: `${TESTRUNID}_J2P1`,    // journey-to-product mapping (J1 -> [P1]) — seeded baseline (JP-17 render)
  PDS1: `${TESTRUNID}_PDS1`,    // productToDeliverySequence (P1)
  P3: `${TESTRUNID}_P3`,        // products "Test Product Three <run>" — owns PDS2 (JP-PD activity names)
  PDS2: `${TESTRUNID}_PDS2`,    // productToDeliverySequence (P3) -> DF1 form + APT1 appointment + VA1 VideoAsk
  VA1: `${TESTRUNID}_VA1`,      // arenavideoask "Test VideoAsk <run>" — MAPPED in PDS2
  VA2: `${TESTRUNID}_VA2`,      // arenavideoask "Unmapped VideoAsk <run>" — negative control, mapped nowhere
  // journeyonboardingdetail rows (JP-18 ref-resolution / JP-19 app fallbacks).
  //   JOD1 carries ONLY a journeyref -> journey/J1, so the rendered title can only come from the app
  //        dereferencing it (the title string is not on this doc at all).
  //   JOD2 is deliberately BARE — no journeyref, no lastUpdated/updatedBy — so every value on its row is a
  //        default the COMPONENT chose (docid as title; '—' for the audit fields).
  JOD1: `${TESTRUNID}_JOD1`,
  JOD2: `${TESTRUNID}_JOD2`,
  // sales_teams rows (JP-23 roster render / JP-24 by-team grouping). The ONLY collection the five
  // 2026-09-08 journey screens need that this seed did not already write — everything else they read
  // (journey / salesleads / users_roles / participantjourneyproduct / appointmenttype) is above.
  ST1: `${TESTRUNID}_ST1`,
  ST2: `${TESTRUNID}_ST2`,
  // participant runtime (the :pid participant's purchase/support/delivery preconditions)
  PJP1: `${TESTRUNID}_PJP1`,    // participantjourneyproduct (journeyref J1, initiated, NOT onboarded)
  PJP2: `${TESTRUNID}_PJP2`,    // participantjourneyproduct (journeyref J1, initiated) — 2nd row for count
  PP1: `${TESTRUNID}_PP1`,      // participantsproduct (P1, Priority Mode)
  PP2: `${TESTRUNID}_PP2`,      // participantsproduct (P2)
  // --- DEEP additions ----------------------------------------------------------------------------
  // p1 = a SECOND participant kept OFF p0 so the onboard/email-archive WRITE cases (JP-08/JP-09)
  // can't perturb the p0 render cases (JP-05/JP-07). Its single PJP carries paymentplan != null so
  // journeysupport renders the "Mark as Onboarded" button (gated off for p0 by paymentplan:null).
  PJP_ONB: `${TESTRUNID}_PJP_ONB`,  // participantjourneyproduct (journeyref J1, initiated, paymentplan set, NOT onboarded) — JP-08 + JP-09 (the single deterministic onboard target for p1)
  SL1: `${TESTRUNID}_SL1`,          // salesleads doc (status null) — JP-10 reject (test-project-only, no Watson)
  SL2: `${TESTRUNID}_SL2`,          // salesleads doc (pending, initial payment APPROVED) — JP-27..32 approve
  SLP: `${TESTRUNID}_SLP`,          // salesleads doc — ASSURED, product-only (journey '') — JCD-04
  SLJ: `${TESTRUNID}_SLJ`,          // salesleads doc — ASSURED, journey + product (negative control) — JCD-04
  SLQ: `${TESTRUNID}_SLQ`,          // salesleads doc — ASSURED, no journey AND no productref — JCD-06 (PJP fallback)
  PJP_SLQ: `${TESTRUNID}_PJP_SLQ`,  // participantjourneyproduct for SLQ (salesleadsref → SLQ, productref → P2) — JCD-06
  DF1: `${TESTRUNID}_DF1`,          // delivery forms doc with a formarray — formtemplate render (JP-16) + a deliverysequence-authoring activity option (JP-AUTH)
  DFM: `${TESTRUNID}_DFM`,          // delivery forms doc with video/audio media fields — /deliveryactivities edit dialog copy/play (UDM-*)
  APT1: `${TESTRUNID}_APT1`,        // appointmenttype doc — a second deliverysequence-authoring activity option
  EMT1: `${TESTRUNID}_EMT1`,        // email templates doc (active:true) — JP-09 onboarding email template
};

// Actors. profileids are run-prefixed; emails follow the actors.ts convention `<role>+<run>@example.com`.
const PF = {
  admin: `${TESTRUNID}_pf_admin`,
  journeycoach: `${TESTRUNID}_pf_journeycoach`,
  integrator: `${TESTRUNID}_pf_integrator`,
  p0: `${TESTRUNID}_pf_p0`,
  p1: `${TESTRUNID}_pf_p1`,   // DEEP: the onboard/email-archive participant (paymentplan set on its PJP)
  p2: `${TESTRUNID}_pf_p2`,   // DEEP: a CLEAN-slate participant (0 purchases) for the JP-06 purchase-save case
};
const EMAIL = {
  admin: `admin+${TESTRUNID}@example.com`,
  journeycoach: `journeycoach+${TESTRUNID}@example.com`,
  integrator: `integrator+${TESTRUNID}@example.com`,
  p0: `participant0+${TESTRUNID}@example.com`,
  p1: `participant1+${TESTRUNID}@example.com`,
  p2: `participant2+${TESTRUNID}@example.com`,
};

// The :pid the purchase / journeysupport / delivery routes navigate to (the seeded participant's profileid).
const PID = PF.p0;

function roster() {
  const mk = (key, roles, role) => ({ uid: `${TESTRUNID}_u_${key}`, profileid: PF[key], email: EMAIL[key], role: role || key, roles });
  const staff = [
    mk('admin', ['admin', 'ah'], 'admin'),
    mk('journeycoach', ['journeycoach', 'ahmember'], 'journeycoach'),
    mk('integrator', ['integrator'], 'integrator'),
  ];
  const participants = [
    mk('p0', ['participant'], 'participant'),
    mk('p1', ['participant'], 'participant'),
    mk('p2', ['participant'], 'participant'),
  ];
  return { staff, operators: [], participants };
}

// Routes the journey specs navigate to (each needs a dashboard route-config grant so the data-driven
// authGuard admits the seeded staff; participant landing not needed — all screens are STAFF screens).
const ROUTES = [
  { route: '/addjourney', label: 'Add Journey' },
  { route: '/addproduct', label: 'Add Product' },
  { route: '/addpackage', label: 'Add Package' },
  { route: '/journeyproductmap', label: 'Journey Product Map' },
  { route: '/deliverysequence', label: 'Delivery Sequence' },
  { route: '/participantproduct', label: 'Participant Product' },
  { route: '/participantpurchase', label: 'Participant Purchase' },
  { route: '/journeysupport', label: 'Journey Support' },
  { route: '/participantdeliverysequence', label: 'Participant Delivery Sequence' },
  { route: '/productinitiated-dashboard', label: 'Product Initiation Dashboard' },
  { route: '/formtemplate', label: 'Form Template' },
  { route: '/deliveryactivities', label: 'Delivery Activities' },  // UDM-* (update-delivery media copy/play)
  // 2026-10-29: ATC model table + Create/Edit dialog (atcmodel-forms.spec.ts — forms config)
  { route: '/atcmodel', label: 'ATC Model' },
  // 2026-10-29: delivery forms list + dialog (delivery-form-delete.spec.ts — delete default, Restore)
  { route: '/deliveryactivities', label: 'Delivery Activities' },
  // DEEP routes
  { route: '/salesleads', label: 'Sales Leads' },             // JP-10 reject
  { route: '/productdelivery', label: 'Product Delivery' },   // product-delivery render + entry to deliverysequence authoring
  { route: '/journeyonboardingdetail', label: 'Journey Onboarding Detail' },  // JP-18 / JP-19
  // 2026-09-08 coverage pass. Both read only collections this seed already writes
  // (participantjourneyproduct / users_roles for opportunities; journey / salesleads for sales-report),
  // so they need a grant and no new fixture data.
  { route: '/opportunities', label: 'Opportunities Dashboard' },              // JP-20
  { route: '/sales-report', label: 'Sales Report' },                          // JP-21
  { route: '/onboardingremarks', label: 'Onboarding Remarks' },               // JP-22 (routed dialog — cannot load)
  { route: '/sales-teams', label: 'Sales Teams' },                            // JP-23
  { route: '/sales-numbers', label: 'Sales Numbers' },                        // JP-24
  { route: '/delivery-dashboard', label: 'Delivery Dashboard' },              // JP-25
  { route: '/journey-coach-health', label: 'Journey Coach Health' },          // JP-26
  // 2026-09-14 interactive-control-coverage pass (onboarding-controls/dashboards.spec.ts): three
  // routable Journey Onboarding dashboards whose specs navigate directly. They were added to the spec
  // but NOT here, so routeConfig() returned empty roles+profiles and the data-driven authGuard bounced
  // the seeded admin with "No roles or profiles configured for screen: X" — the routed component never
  // mounted (jcd/esn/jted toBeAttached failures). Each is a flat single-segment STAFF route, granted
  // like the rest. (Confirmed via a [DIAG mount] probe: url fell back to '/', hostCount 0.)
  // 2026-12-24: grant only; its people come from journey/seed-opportunities.js (the spec seeds and removes them)
  { route: '/opportunities-dashboard', label: 'Opportunities Dashboard (new)' },  // OPD-*
  { route: '/JourneycoachDashboard-new', label: 'Journey Coach Dashboard' },  // jcd
  { route: '/ecosystem', label: 'Eco System' },                               // esn
  { route: '/team-evolution-dashboard', label: 'Team Evolution Dashboard' },  // jted
];

async function seedJourney() {
  const admin = initAdminAuto();
  const db = admin.firestore();
  const auth = admin.auth();
  const T = admin.firestore.Timestamp;
  const tag = TAG(TESTRUNID);

  const { staff, operators, participants } = roster();

  // 1) Auth chain for the custom roster (Auth users + user_data + profile_data + users_roles + the
  //    queue DRIVEN_ROUTES grants). Reused verbatim from the queue/appointments seeder.
  await seed.seedAuthChain(db, auth, TESTRUNID, { staff, operators, participants });

  // 2) Dashboard grants for THIS group's routes.
  const staffProfileIds = staff.map((s) => s.profileid);
  const allRoles = [...new Set(staff.flatMap((s) => s.roles))];
  const participantProfileIds = participants.map((p) => p.profileid);
  await seedDashboardRoutes(db, TESTRUNID, ROUTES, { staffProfileIds, allRoles, participantProfileIds });

  // --- refs ---
  const journeyRef = (id) => db.collection('journey').doc(id);
  const productRef = (id) => db.collection('products').doc(id);

  // 3) CATALOG (journey / products / package) — all atcmodel:null so ATC branches stay dead.
  //    journey: addjourney renders row.journey, orders by `sequence`; JourneyEntry writes `id`.
  await journeyRef(ID.J1).set({ id: ID.J1, journey: `Test Journey ${TESTRUNID}`, sequence: 990, originalfee: 1000, atcmodel: null, type: 'DFU', ...tag });
  await journeyRef(ID.J2).set({ id: ID.J2, journey: `Test Journey Two ${TESTRUNID}`, sequence: 991, originalfee: 2000, atcmodel: null, type: 'NDFU', ...tag });

  //    products: add-product reads with {idField:'id'} (so the DOC id is the id); renders row.product.
  await productRef(ID.P1).set({
    product: `Test Product ${TESTRUNID}`, minimumrequiredamount: 100, mode: 'online',
    atcmodel: null, deliveryplanning: 'Standard', unlimited: false, originalfee: 100, ...tag,
  });
  await productRef(ID.P2).set({
    product: `Test Product Two ${TESTRUNID}`, minimumrequiredamount: 200, mode: 'online',
    atcmodel: null, deliveryplanning: 'Standard', unlimited: false, originalfee: 200, ...tag,
  });

  //    package: purchase form maps by `docid` -> `package` name.
  await db.collection('package').doc(ID.PKG1).set({ docid: ID.PKG1, package: `Test Package ${TESTRUNID}`, nonjourney: false, ...tag });

  //    journey-to-product baseline mapping (J1 -> [P1]) — journeyproductmap renders mapJourney[journey.path]
  //    (JP-17 render). J2 is intentionally LEFT UNMAPPED so JP-04 can map it fresh and assert the new doc.
  await db.collection('journey-to-product').doc(ID.J2P1).set({
    journey: journeyRef(ID.J1), product: [productRef(ID.P1)], journeyrequiredjourneycoach: false, ...tag,
  });

  //    productToDeliverySequence (P1) — purchase form reads mapProductDeliveryType[product.id].
  await db.collection('productToDeliverySequence').doc(ID.PDS1).set({
    docid: ID.PDS1, product: productRef(ID.P1),
    deliveryoptions: [{ deliverytype: 'Standard Delivery' }], ...tag,
  });

  //    P3 + PDS2 (JP-PD): a mapping WITH a deliverysequence spanning three activity collections, so the
  //    /productdelivery list must resolve each activity ref -> name + type label (Form / Appointment /
  //    VideoAsk). Own product + mapping: PDS1 must keep NO deliverysequence (JP-EDIT's null-guard shape) and
  //    P2 must stay UNMAPPED (JP-AUTH). VA2 is mapped nowhere — the list must never show it.
  await productRef(ID.P3).set({
    product: `Test Product Three ${TESTRUNID}`, minimumrequiredamount: 300, mode: 'online',
    atcmodel: null, deliveryplanning: 'Standard', unlimited: false, originalfee: 300, ...tag,
  });
  await db.collection('arenavideoask').doc(ID.VA1).set({ docid: ID.VA1, title: `Test VideoAsk ${TESTRUNID}`, ...tag });
  await db.collection('arenavideoask').doc(ID.VA2).set({ docid: ID.VA2, title: `Unmapped VideoAsk ${TESTRUNID}`, ...tag });
  await db.collection('productToDeliverySequence').doc(ID.PDS2).set({
    docid: ID.PDS2, product: productRef(ID.P3),
    deliveryoptions: [{
      deliverytype: 'Online',
      deliverysequence: [
        { activity: db.collection('delivery forms').doc(ID.DF1), label: 'Intake form', description: 'Fill the intake form' },
        { activity: db.collection('appointmenttype').doc(ID.APT1), label: 'First session', description: 'Book the first session' },
        { activity: db.collection('arenavideoask').doc(ID.VA1), label: 'Intro video', description: 'Record the intro video' },
      ],
    }], ...tag,
  });

  //    journeyonboardingdetail (JP-18 / JP-19) — the /journeyonboardingdetail table is driven by an
  //    UNFILTERED collectionData stream (component ts:1218), so assertions scope to these docids, never to
  //    a row count.
  //
  //    JOD1: journeyref is a REAL DocumentReference (not a path string) — the component branches on
  //    `rawRef?.path` FIRST (ts:1232) and only falls back to string handling, so the ref object exercises
  //    the primary path. Nothing on this doc carries the journey's title: the app can only render
  //    "Test Journey <run>" by following the ref into journey/J1 and reading `journey` off it.
  await db.collection('journeyonboardingdetail').doc(ID.JOD1).set({
    docid: ID.JOD1, journeyref: journeyRef(ID.J1),
    lastUpdated: '2026-09-04', updatedBy: `seed+${TESTRUNID}@example.com`, ...tag,
  });
  //    JOD2: deliberately BARE — no journeyref, no lastUpdated, no updatedBy. Every value the row renders
  //    is then a fallback the COMPONENT chose (docid as the title, '—' for the audit cells).
  await db.collection('journeyonboardingdetail').doc(ID.JOD2).set({ docid: ID.JOD2, ...tag });

  //    sales_teams (JP-23 / JP-24) — SalesNumbersService.loadTeams() maps each doc to
  //    { id, team: v.team ?? d.id, members: Array.isArray(v.members) ? v.members : [] }
  //    (sales-numbers.service.ts:54-60). ST2 deliberately omits `members` so the service's own
  //    Array.isArray fallback to [] is exercised rather than assumed.
  await db.collection('sales_teams').doc(ID.ST1).set({
    docid: ID.ST1, team: `TEST Team Alpha ${TESTRUNID}`, members: [PID], ...tag,
  });
  await db.collection('sales_teams').doc(ID.ST2).set({
    docid: ID.ST2, team: `TEST Team Beta ${TESTRUNID}`, ...tag,
  });

  // 4) PARTICIPANT runtime preconditions for the :pid participant ----------------------------------
  //    participant metadata/{pid} — REQUIRED by journeyplan (journeyplan.ts:97-101 reads this doc and
  //    does parseInt(clientdata['pp_totalpaid']) UNGUARDED; a missing doc strands the screen).
  await db.collection('participant metadata').doc(PID).set({
    docid: PID, profileid: PID, name: `Journey Test User ${TESTRUNID}`, email: EMAIL.p0,
    pp_totalpaid: '0', pp_totalpurchasevalue: '0', customerstatus: 'active', financestatus: 'regular',
    activeproduct: [], consumedproducts: [], participantmode: null, ...tag,
  });

  //    participantjourneyproduct x2 — purchase form (JP-05) builds a row per PJP; journeysupport (JP-07)
  //    shows the first initiated journeyref. participantproducts:[] is REQUIRED (journey-product-purchase
  //    .ts:342 reads .length UNGUARDED). paymentplan:null + onboarded:false → journeysupport renders the
  //    "Payment plan not updated — cannot onboard yet" state (NO mark dialog → no Watson-coupled write).
  const mkPjp = (id) => ({
    docid: id, profileid: PID, journeyref: journeyRef(ID.J1), journeystatus: 'initiated',
    onboarded: false, paymentplan: null, purchaseref: null, participantproducts: [],
    purchasedate: T.fromMillis(Date.now() - 3 * 86400e3), ...tag,
  });
  await db.collection('participantjourneyproduct').doc(ID.PJP1).set(mkPjp(ID.PJP1));
  await db.collection('participantjourneyproduct').doc(ID.PJP2).set(mkPjp(ID.PJP2));

  //    participantsproduct x2 — participantproduct view + delivery-sequence baseline.
  await db.collection('participantsproduct').doc(ID.PP1).set({
    docid: ID.PP1, profileid: PID, productref: productRef(ID.P1), packageref: db.collection('package').doc(ID.PKG1),
    status: 'initiated', deliverymode: 'Priority Mode', minimumpayment: 100, sequenceorder: 0, ...tag,
  });
  await db.collection('participantsproduct').doc(ID.PP2).set({
    docid: ID.PP2, profileid: PID, productref: productRef(ID.P2), packageref: db.collection('package').doc(ID.PKG1),
    status: null, deliverymode: 'Priority Mode', minimumpayment: 200, sequenceorder: 1, ...tag,
  });

  //    participantdeliverysequence/{pid} — baseline for the delivery-sequence render.
  await db.collection('participantdeliverysequence').doc(PID).set({
    docid: PID, profileid: PID,
    products: [{ participantproductid: ID.PP1, productref: productRef(ID.P1), delivery: [] }], ...tag,
  });

  // 5) DEEP preconditions ===========================================================================

  //    p1 participant metadata — the onboard/email-archive participant. journeyplan reads this doc
  //    (parseInt pp_totalpaid UNGUARDED) so it must exist, same shape as p0's.
  await db.collection('participant metadata').doc(PF.p1).set({
    docid: PF.p1, profileid: PF.p1, name: `Journey Onboard User ${TESTRUNID}`, email: EMAIL.p1,
    pp_totalpaid: '0', pp_totalpurchasevalue: '0', customerstatus: 'active', financestatus: 'regular',
    activeproduct: [], consumedproducts: [], participantmode: null, ...tag,
  });

  //    p2 participant metadata — the CLEAN-slate purchase participant (JP-06). NO purchases seeded:
  //    the purchase form for p2 starts empty, so the save creates the FIRST PJP/JPP/PSP (0 -> 1 the
  //    anti-circular oracle). journey-product-purchase reads profile_data.name for the title.
  await db.collection('participant metadata').doc(PF.p2).set({
    docid: PF.p2, profileid: PF.p2, name: `Journey Purchase User ${TESTRUNID}`, email: EMAIL.p2,
    pp_totalpaid: '0', pp_totalpurchasevalue: '0', customerstatus: 'active', financestatus: 'regular',
    activeproduct: [], consumedproducts: [], participantmode: null, ...tag,
  });

  //    JP-08 / JP-09 onboard PJP (for p1). EXACTLY ONE initiated PJP for p1 so journeyplan's
  //    participantJourneyData (the first initiated journeyref PJP) is DETERMINISTIC — both the onboard
  //    flip (JP-08) and the email-archive submit (JP-09) act on THIS doc. paymentplan TRUTHY → the
  //    "Mark as Onboarded" button renders (journeyplan.html:521); onboarded:false is the PRECONDITION the
  //    app's updateDoc flips to true. participantproducts:[] (read .length UNGUARDED). NO salesleadsref
  //    (so the OnboardingRemark dialog skips the Watson/salesleads join entirely).
  await db.collection('participantjourneyproduct').doc(ID.PJP_ONB).set({
    docid: ID.PJP_ONB, profileid: PF.p1, journeyref: journeyRef(ID.J1), journeystatus: 'initiated',
    onboarded: false, paymentplan: 'EMI 3', purchaseref: null, participantproducts: [],
    opportunities: [], referral: null, appointmentid: null, onboardingscheduled: null,
    purchasedate: T.fromMillis(Date.now() - 2 * 86400e3), ...tag,
  });

  //    JP-10 salesleads doc (status NULL → the Reject button renders; saleslead.html:302). Reject is a
  //    test-project-only write (updateDoc status:'Rejected') — NO Watson, NO salescrm; the
  //    breakthroughapprovedleads HTTP CF it then calls is short-circuited by the prod firewall.
  await db.collection('salesleads').doc(ID.SL1).set({
    docid: ID.SL1, profileid: PF.p0, name: `Lead Reject Test ${TESTRUNID}`, email: EMAIL.p0,
    journey: ID.J1, journeytype: 'new', status: null, salespersonname: 'E2E Seeder',
    date: T.fromMillis(Date.now()), purchasedate: T.fromMillis(Date.now()),
    totalpurchasevalue: 1000, initialpayment: 100, installmentamount: 300, ...tag,
  });

  //    JP-27..32 salesleads doc for the APPROVAL path. Same pending shape as SL1, plus
  //    initialpaymentapproved:true — a deliberate operator decision (option A, 2026-09-10). Why it is
  //    seeded rather than driven through the UI:
  //
  //      saleslead.component.ts initialPayment() gates that flag on a HARDCODED UID ALLOWLIST keyed by
  //      Firebase project — six literal uids for fir-sample-aae4a, two for starlabs-test. The emulator
  //      project (starlabs-cicd) matches NEITHER branch, so `users` stays empty, every test actor fails
  //      `users.includes(guard.uid)` and gets alert("Your Roll is not eligible..."). Without the flag the
  //      approval path is simply unreachable in the gate: submitValidation() keeps Submit disabled.
  //
  //    ANTI-CIRCULARITY: this is a PRECONDITION, never an assertion. The approval cases assert what the
  //    APP writes on submit (status 'Approved', statusupdateddate, the balance fields) — not this flag.
  //    What they consciously do NOT cover is the payment-approval gate itself; covering that needs the
  //    allowlist moved into roles data, which is an app change and a separate decision.
  //
  //    SL1 is deliberately left untouched: JP-10 depends on it staying pending and unapproved.
  //
  //    All four fields validateApprove() requires are present, so the Review button renders ENABLED
  //    (saleslead.component.ts:1838 — purchasedate, totalpurchasevalue, initialpayment, installmentamount).
  await db.collection('salesleads').doc(ID.SL2).set({
    docid: ID.SL2, profileid: PF.p0, name: `Lead Approve Test ${TESTRUNID}`, email: EMAIL.p0,
    journey: ID.J1, journeytype: 'new', status: null, salespersonname: 'E2E Seeder',
    date: T.fromMillis(Date.now()), purchasedate: T.fromMillis(Date.now()),
    totalpurchasevalue: 1000, initialpayment: 100, installmentamount: 300,
    initialpaymentapproved: true,
    ...tag,
  });

  //    JCD-04 (app d86af3ea, sashong 2026-09-29): two ASSURED sales leads (paymentplan set, purchased in the
  //    current month) for the JE dashboard's Assured Sales table. SLP is a product-only sale — `journey` is
  //    empty, `productref` → P1 — so the Journey cell must fall back to the product's name. SLJ is the
  //    negative control: it carries BOTH a journey and a productref, and must show the journey, not the
  //    product. status 'approved' keeps both out of the /salesleads pending queue JP-10/27..32 drive.
  for (const [id, journey, label] of [[ID.SLP, '', 'Product Only'], [ID.SLJ, ID.J1, 'With Journey']]) {
    await db.collection('salesleads').doc(id).set({
      docid: id, profileid: `${TESTRUNID}_pf_${id.slice(-3).toLowerCase()}`, name: `JCD Assured ${label} ${TESTRUNID}`,
      email: `${id.toLowerCase()}@example.com`, journey, productref: productRef(ID.P1), journeytype: 'new',
      status: 'approved', paymentplan: 'monthly', paymentplanassureddate: T.fromMillis(Date.now() - 60e3),
      date: T.fromMillis(Date.now() - 60e3), purchasedate: T.fromMillis(Date.now() - 60e3),
      totalpurchasevalue: 1000, initialpayment: 100, installmentamount: 300, salespersonname: 'E2E Seeder',
      // JCD-05: a Sales Notes value renders the notes cell whose click opens the OnboardingRemark dialog.
      ...(id === ID.SLP ? { notes: `JCD sale note ${TESTRUNID}` } : {}), ...tag,
    });
  }
  //    JCD-06 (sashong 176ce857): SLQ is product-only with NO productref of its own — the Journey cell must fall
  //    back to the productref of the participantjourneyproduct whose salesleadsref points at it (P2 → "Test
  //    Product Two"). SLP (own productref → P1) stays the control that the sale's own product still wins.
  await db.collection('salesleads').doc(ID.SLQ).set({
    docid: ID.SLQ, profileid: `${TESTRUNID}_pf_slq`, name: `JCD Assured PJP Product ${TESTRUNID}`,
    email: `${ID.SLQ.toLowerCase()}@example.com`, journey: '', journeytype: 'new',
    status: 'approved', paymentplan: 'monthly', paymentplanassureddate: T.fromMillis(Date.now() - 60e3),
    date: T.fromMillis(Date.now() - 60e3), purchasedate: T.fromMillis(Date.now() - 60e3),
    totalpurchasevalue: 1000, initialpayment: 100, installmentamount: 300, salespersonname: 'E2E Seeder', ...tag,
  });
  //    PJP_SLQ is also the JCD-05 entry point: paymentplan set + not onboarded + purchased this year → a row in the JE
  //    dashboard's "To onboard" table, whose "Mark Onboarded" opens OnboardingRemark in its email-composer mode.
  await db.collection('participantjourneyproduct').doc(ID.PJP_SLQ).set({
    docid: ID.PJP_SLQ, profileid: `${TESTRUNID}_pf_slq`, salesleadsref: db.collection('salesleads').doc(ID.SLQ),
    productref: productRef(ID.P2), paymentplan: 'monthly', journeystatus: 'initiated', onboarded: false,
    purchasedate: T.fromMillis(Date.now() - 60e3), paymentplanassureddate: T.fromMillis(Date.now() - 60e3), ...tag,
  });
  //    …named, so the To-onboard table's name search can find it.
  await db.collection('participant metadata').doc(`${TESTRUNID}_pf_slq`).set({
    docid: `${TESTRUNID}_pf_slq`, profileid: `${TESTRUNID}_pf_slq`, name: `JCD Onboard Remark ${TESTRUNID}`,
    email: `${TESTRUNID}_pf_slq@example.com`, customerstatus: 'active', ...tag,
  });
  //    JCD-08 "Onboarded this month" (starlabs-angular 2026-12-10 jc-dashboard-onboarded-this-month): every product
  //    with onboarded == true and onboardedtime in the month counts, whatever its journeystatus now.
  //      UP    onboarded a minute ago, later 'upgraded'   → MUST count (it was dropped before the fix)
  //      LAST  onboarded 45 days ago                → never this month (negative control)
  //      NOTON 'upgraded' but never onboarded       → never counts (negative control)
  //    No productref, so no onboarding-by-product row moves (JCD-07). Each has its own named metadata so the
  //    list can be searched; journey_to_pmd rewrites only these three people's status fields.
  {
    const ago = (ms) => T.fromMillis(Date.now() - ms);
    const mon = (k, name, extra) => Promise.all([
      db.collection('participantjourneyproduct').doc(`${TESTRUNID}_PJP_MON_${k}`).set({
        docid: `${TESTRUNID}_PJP_MON_${k}`, profileid: `${TESTRUNID}_pf_mon_${k.toLowerCase()}`,
        journeyref: journeyRef(ID.J1), paymentplan: 'full', purchasedate: ago(5 * 86400e3), ...extra, ...tag,
      }),
      db.collection('participant metadata').doc(`${TESTRUNID}_pf_mon_${k.toLowerCase()}`).set({
        docid: `${TESTRUNID}_pf_mon_${k.toLowerCase()}`, profileid: `${TESTRUNID}_pf_mon_${k.toLowerCase()}`,
        name, email: `${TESTRUNID}_pf_mon_${k.toLowerCase()}@example.com`, ...tag,
      }, { merge: true }),
    ]);
    await mon('UP', `JCD Month Upgraded ${TESTRUNID}`, { journeystatus: 'upgraded', onboarded: true, onboardedtime: ago(60e3) });
    await mon('LAST', `JCD Month Last ${TESTRUNID}`, { journeystatus: 'initiated', onboarded: true, onboardedtime: ago(45 * 86400e3), purchasedate: ago(60 * 86400e3) });
    await mon('NOTON', `JCD Month NotOnboarded ${TESTRUNID}`, { journeystatus: 'upgraded', onboarded: false });
  }

  //    The OnboardingRemark dialog reads classify/postmarkserver on open and indexes it (senders['senderemails']),
  //    so a missing doc throws. Merge, untagged — the same shape comms/seed-comms.js writes.
  await db.collection('classify').doc('postmarkserver').set({ servername: ['POSTMARK_STARLABS_TEST'] }, { merge: true });

  //    delivery forms doc with a formarray — formtemplate route (?id=DF1) builds the form from this
  //    (JP-16 render), and it is also a "Form" delivery activity option in the deliverysequence
  //    authoring screen (JP-AUTH). The formarray carries one short-text field whose label the
  //    formtemplate render asserts (app-computed from this doc).
  //    formarray uses the REAL formtemplate schema (formtemplate.html): a 'label' section field renders
  //    {{fieldname}}/{{fielddescription}}; a 'Text' field renders {{fieldname}} + a text input (and the
  //    component adds a FormControl for it). JP-16 asserts the Text field's fieldname renders.
  await db.collection('delivery forms').doc(ID.DF1).set({
    docid: ID.DF1, formname: `Test Delivery Form ${TESTRUNID}`,
    // JP-33: a TWO-LINE description — the formtemplate must keep the line break (white-space: pre-line,
    // mahalakshmi 6399b868); with normal white-space the browser collapses it into one line.
    formdescription: `Description line one ${TESTRUNID}\nDescription line two ${TESTRUNID}`,
    formarray: [
      { type: 'label', fieldname: `Onboarding Questionnaire ${TESTRUNID}`, fielddescription: 'Seeded section.' },
      { type: 'Text', fieldname: `Participant Goal ${TESTRUNID}`, required: false },
    ], ...tag,
  });

  //    delivery forms doc whose fields carry media URLs — the /deliveryactivities edit dialog
  //    (update-delivery) shows Copy link / Play only for a video|audio field that HAS a URL, and turns a
  //    YouTube watch link into an embed URL itself. The spec finds each card by its field name:
  //      0 video  · YouTube WATCH link            → Copy + Play → iframe; the app derives /embed/<id>
  //      1 video  · long direct mp4 URL           → Play → <video>; the chip must ellipsize, not overflow
  //      2 video  · NO URL                         → negative control: no Copy / Play at all
  //      3 radio  · two options                    → negative control: chips render, still no Copy / Play
  //      4 array  · sub-field audio with a URL     → the sub-field path: Play → <audio>
  //    Own doc, NOT DF1: JP-16/JP-33 assert DF1's formtemplate render and must not see extra fields.
  //    The media hosts are fake (media.example.test); the spec fulfils them, so nothing leaves the run.
  await db.collection('delivery forms').doc(ID.DFM).set({
    docid: ID.DFM, formname: `Media Copy Play Form ${TESTRUNID}`, formtype: null, formfor: null,
    formdescription: `Media URL tools ${TESTRUNID}`,
    formarray: [
      { type: 'video', fieldname: `Watch Video ${TESTRUNID}`, options: ['https://www.youtube.com/watch?v=udmVid01xyz&t=7'], required: false },
      { type: 'video', fieldname: `Direct Video ${TESTRUNID}`, options: [`https://media.example.test/${TESTRUNID}/` + 'very-long-folder-name/'.repeat(8) + 'clip.mp4?alt=media&token=0123456789abcdef0123456789abcdef'], required: false },
      { type: 'video', fieldname: `Empty Video ${TESTRUNID}`, options: [], required: false },
      { type: 'radio', fieldname: `Pick One ${TESTRUNID}`, options: ['Yes', 'No'], required: false },
      { type: 'array', fieldname: `Audio List ${TESTRUNID}`, array: [
        { type: 'audio', fieldname: `Sub Audio ${TESTRUNID}`, options: [`https://media.example.test/${TESTRUNID}/track.mp3`], required: false },
      ] },
    ], ...tag,
  });

  //    appointmenttype doc — a second delivery activity option for the deliverysequence authoring.
  await db.collection('appointmenttype').doc(ID.APT1).set({
    docid: ID.APT1, appointmenttype: `Test Appt Type ${TESTRUNID}`, ...tag,
  });

  //    email templates doc (active:true) — the OnboardingRemark dialog loads active templates
  //    (onboarding-remark.ts:296 where active==true) and createEmailArchive writes one `email archive`
  //    doc from the selected template (JP-09). htmlbody carries {{name}} so the preview builds.
  await db.collection('email templates').doc(ID.EMT1).set({
    docid: ID.EMT1, templatename: `Test Onboarding Template ${TESTRUNID}`,
    templatealias: `test_onboarding_${TESTRUNID}`, active: true, postmarkstatus: 'approved',
    subject: `Welcome ${TESTRUNID}`, htmlbody: '<p>Hello {{name}}, welcome to {{journey}}.</p>',
    attachments: [], servername: null, postmarktemplateid: null, templateid: `test_onboarding_${TESTRUNID}`, ...tag,
  });

  // 6) JC HEALTH world (journey/coach-health.spec.ts, JCH-*) =====================================
  //    Six participants on the seeded journeycoach's base + one off-base control. The journeycoach logs in,
  //    so the dashboard opens scoped to THIS coach (full mode, never the shared All view) and every number
  //    it shows comes from these docs alone. Each rule gets something it must EXCLUDE:
  //      A active  · 'Defaulted' (capital D — the finance filter must ignore case) · unresolved critical LL
  //      B active  · 'late' (Missed)            · unresolved tagged Ask A&H  → Needs attention via A&H ONLY
  //      C active  · 'locked'                   · critical LL but RESOLVED   → no A&H chip; NA via locked
  //      D DISCONTINUED · 'defaulted'           → excluded from the Defaulted tile by the Active lifecycle default
  //      E active  · regular · critical LL 200 days old (outside 180d) + a 'liked' LL → no chip, not NA
  //      F active  · 'late', nothing else       → Missed, but late alone is NOT needs-attention
  //      X OFF-BASE (coached by admin) · 'defaulted' + critical LL → must never reach this coach's numbers
  //    Subscriptions end +200d: not lapsed, not in the 90-day renewal window, so neither drives any count.
  const coachRef = (pf) => db.collection('profile_data').doc(pf);
  const days = (n) => T.fromMillis(Date.now() + n * 86400e3);
  const HC = {
    A: { pf: `${TESTRUNID}_pf_hc_a`, name: `JCH Alpha ${TESTRUNID}`, status: 'active', fin: 'Defaulted', coach: PF.journeycoach },
    B: { pf: `${TESTRUNID}_pf_hc_b`, name: `JCH Bravo ${TESTRUNID}`, status: 'active', fin: 'late', coach: PF.journeycoach },
    C: { pf: `${TESTRUNID}_pf_hc_c`, name: `JCH Charlie ${TESTRUNID}`, status: 'active', fin: 'locked', coach: PF.journeycoach },
    D: { pf: `${TESTRUNID}_pf_hc_d`, name: `JCH Delta ${TESTRUNID}`, status: 'discontinued', fin: 'defaulted', coach: PF.journeycoach },
    E: { pf: `${TESTRUNID}_pf_hc_e`, name: `JCH Echo ${TESTRUNID}`, status: 'active', fin: 'regular', coach: PF.journeycoach },
    F: { pf: `${TESTRUNID}_pf_hc_f`, name: `JCH Foxtrot ${TESTRUNID}`, status: 'active', fin: 'late', coach: PF.journeycoach },
    X: { pf: `${TESTRUNID}_pf_hc_x`, name: `JCH Xray ${TESTRUNID}`, status: 'active', fin: 'defaulted', coach: PF.admin },
    // G: the slide-over Products timeline (JCH-21). Clean like E on every other rule (regular, no A&H, no
    // tickets, no appointments), so it moves no JCH figure. Its purchases are seeded below.
    G: { pf: `${TESTRUNID}_pf_hc_g`, name: `JCH Golf ${TESTRUNID}`, status: 'active', fin: 'regular', coach: PF.journeycoach },
  };
  for (const p of Object.values(HC)) {
    await db.collection('participant metadata').doc(p.pf).set({
      docid: p.pf, profileid: p.pf, name: p.name, email: `${p.pf}@example.com`,
      coachedby: [coachRef(p.coach)], customerstatus: p.status, financialstatus: p.fin,
      subscriptionend: days(200),
      // X is the ONLY participant with open tickets (JCD-01, the journeycoach-dashboard health board);
      // everyone else sits at 0 so a green tickets tile cannot come from "nobody has tickets". X is on
      // the ADMIN's base, so this cannot move any coach-scoped JC-Health number (JCH-01..12).
      customersupporttickets: p.pf === `${TESTRUNID}_pf_hc_x` ? 2 : 0,
      activejourney: ID.J1,
      // JCH-20 uP! count: B has consumed two of the app's UP_LIVE_PRODUCT_IDS plus one other product (the
      // negative control the count must skip); everyone else has consumed nothing. Product ids only — none
      // matches the /continuity|referral/ opportunity rules, so no other JCH figure moves.
      consumedproducts: p.pf === `${TESTRUNID}_pf_hc_b` ? ['0ayiNALL1HDVvCXDHcZ4', 'Rq9cu2Z3FSuILXdwYtca', `${TESTRUNID}_prod_not_up`] : [],
      pp_totalpaid: '0', pp_totalpurchasevalue: '0', ...tag,
    });
  }

  //    A&H feedback. `loveletter` is the text field Dynamic Studio renders; `created` is a Timestamp.
  const ll = (id, pf, extra) => db.collection('love letter').doc(`${TESTRUNID}_${id}`).set({
    docid: `${TESTRUNID}_${id}`, profileid: pf, created: days(-10), resolved: false, ...extra, ...tag,
  });
  await ll('LL_A', HC.A.pf, { critical: true, loveletter: `JCH critical letter ${TESTRUNID}` });
  await ll('LL_C', HC.C.pf, { critical: true, resolved: true, loveletter: `JCH resolved letter ${TESTRUNID}` });
  await ll('LL_E_OLD', HC.E.pf, { critical: true, created: days(-200), loveletter: `JCH stale letter ${TESTRUNID}` });
  await ll('LL_E_HAPPY', HC.E.pf, { liked: true, created: days(-5), loveletter: `JCH happy letter ${TESTRUNID}` });
  await ll('LL_X', HC.X.pf, { critical: true, loveletter: `JCH offbase letter ${TESTRUNID}` });
  //    No flags at all — the Unflagged tile on the A&H analytics card would otherwise read 0 whether or
  //    not the app's `!liked && !tagged && !opportunity && !critical` rule ran.
  await ll('LL_F_PLAIN', HC.F.pf, { loveletter: `JCH plain letter ${TESTRUNID}` });
  await db.collection('ask AH').doc(`${TESTRUNID}_AH_B`).set({
    docid: `${TESTRUNID}_AH_B`, profileid: HC.B.pf, source: 'ask AH', tagged: true, resolved: false,
    created: days(-3), message: `JCH ask question ${TESTRUNID}`, ...tag,
  });

  //    JCH-21 slide-over Products timeline for G (participant-slideover loadProducts, Sashong 158ae620).
  //    CF-CONSISTENT: journey_to_pmd rebuilds customerstatus / subscription dates from G's
  //    participantjourneyproduct rows that HAVE a journeyref; any second journey (completed or cancelled)
  //    would turn G to 'none'. So only LIVE carries a journeyref (ongoing, ends +200d = the metadata above,
  //    so the CF derives exactly 'active'); OLD (completed) and CXL (cancelled) have none, which the CF skips
  //    and the slide-over still reads. productsdata_to_pmd rebuilds only G's active/consumed/unconsumed
  //    lists, which no JCH case reads for G. Every PP carries sequenceorder (the CF query orders on it).
  //      LIVE  J1 · ongoing · PP_G1 + PP_G2 completed (same product → one row ×2), PP_G3 no status with the
  //            'Bonus' package (unconsumed, tagged), PP_G4 CANCELLED (must not show)
  //      OLD   no journey · completed · PP_G5 completed · named from its purchase's watsonpurchaselabel
  //      CXL   no journey · CANCELLED (must not show)
  //    PKG1 ('Test Package …') is the negative control for the tag: only bonus / addons / gift names show.
  {
    const G = HC.G.pf;
    const pkgBonus = db.collection('package').doc(`${TESTRUNID}_PKG_BONUS`);
    await pkgBonus.set({ docid: pkgBonus.id, package: 'Bonus', nonjourney: true, ...tag });
    const pkg1 = db.collection('package').doc(ID.PKG1);
    const pp = (k, prod, seq, extra) => db.collection('participantsproduct').doc(`${TESTRUNID}_PP_${k}`).set({
      docid: `${TESTRUNID}_PP_${k}`, profileid: G, productref: productRef(prod), packageref: pkg1,
      sequenceorder: seq, deliverymode: 'Priority Mode', ...extra, ...tag,
    });
    await pp('G1', ID.P1, 0, { status: 'completed', statusdate: { completed: days(-20) } });
    await pp('G2', ID.P1, 1, { status: 'completed', statusdate: { completed: days(-10) } });
    await pp('G3', ID.P2, 2, { status: null, subscriptionend: days(100), packageref: pkgBonus });
    await pp('G4', ID.P2, 3, { status: 'cancelled' });
    await pp('G5', ID.P1, 4, { status: 'completed', statusdate: { completed: days(-300) } });
    const item = (k, prod) => ({ participantproductid: `${TESTRUNID}_PP_${k}`, productref: productRef(prod) });
    const purOld = db.collection('journeyproductpurchase').doc(`${TESTRUNID}_PUR_G_OLD`);
    await purOld.set({ docid: purOld.id, profileid: G, watsonpurchaselabel: `JCH Golf Legacy Plan ${TESTRUNID}`, ...tag });
    const pjp = (k, extra) => db.collection('participantjourneyproduct').doc(`${TESTRUNID}_PJP_G_${k}`).set({
      docid: `${TESTRUNID}_PJP_G_${k}`, profileid: G, onboarded: true, paymentplan: 'full', ...extra, ...tag,
    });
    await pjp('LIVE', { journeyref: journeyRef(ID.J1), journeystatus: 'ongoing', purchasedate: days(-30),
      subscriptionstart: days(-30), subscriptionend: days(200),
      participantproducts: [item('G1', ID.P1), item('G2', ID.P1), item('G3', ID.P2), item('G4', ID.P2)] });
    await pjp('OLD', { journeyref: null, journeystatus: 'completed', purchaseref: purOld, purchasedate: days(-400),
      subscriptionstart: days(-400), subscriptionend: days(-35), participantproducts: [item('G5', ID.P1)] });
    await pjp('CXL', { journeyref: null, journeystatus: 'cancelled', purchasedate: days(-500),
      subscriptionstart: days(-500), subscriptionend: days(-450), participantproducts: [] });
  }

  //    Journey-coach appointments for the Schedule split (JCH-07). Tomorrow noon lands in "Next 7 days",
  //    yesterday noon in "Overdue". The cancelled one and the attended one must NOT reach the schedule.
  const noon = (dayOffset) => { const d = new Date(); d.setDate(d.getDate() + dayOffset); d.setHours(12, 0, 0, 0); return T.fromDate(d); };
  //    `endtime` is REQUIRED, not decoration: /JourneycoachDashboard-new streams EVERY journeycoach
  //    appointment and sorts on b.endtime.toDate() unguarded (journeycoach-dashboard.component.ts:688) —
  //    without it that screen throws "reading 'toDate'" and fails onboarding-controls/dashboards.spec.ts jcd.
  //    Real appointments always carry it; one hour after starttime.
  const appt = (id, pf, extra) => db.collection('appointments').doc(`${TESTRUNID}_${id}`).set({
    docid: `${TESTRUNID}_${id}`, journeycoach: true, profileid: pf, bookedby: coachRef(pf),
    hosts: [coachRef(PF.journeycoach)], attended: false, cancelled: false, onboarding: false, ...extra,
    endtime: T.fromMillis(extra.starttime.toMillis() + 3600e3), ...tag,
  });
  await appt('APT_JC_TMR', HC.A.pf, { starttime: noon(1) });
  await appt('APT_OB_TMR', HC.B.pf, { starttime: noon(1), onboarding: true });
  await appt('APT_JC_OVD', HC.C.pf, { starttime: noon(-1) });
  await appt('APT_CANC', HC.A.pf, { starttime: noon(1), cancelled: true });
  await appt('APT_DONE', HC.B.pf, { starttime: noon(-1), attended: true });
  //    Support tickets for the JE dashboard's Participant Health board (JCD-01). Since sashong's 10-21 fix
  //    the tile counts PEOPLE with at least one open ticket (not tickets). X gets TWO OPEN tickets and ONE
  //    CLOSED: the closed doc is the negative control for "open only"; the second open doc is the one that
  //    tells "people" (1) from "tickets" (2). Both of the app's read paths (open-only query, or the whole
  //    roster's tickets when the composite index is missing) give 1.
  const issue = (id, pf, status) => db.collection('clientissue').doc(`${TESTRUNID}_${id}`).set({
    docid: `${TESTRUNID}_${id}`, clientid: pf, status: { status }, title: `JCH ${status} ticket ${TESTRUNID}`,
    created: T.fromMillis(Date.now() - 2 * 86400e3), ...tag,
  });
  await issue('CI_OPEN_X', HC.X.pf, 'open');
  await issue('CI_OPEN_X2', HC.X.pf, 'open');
  await issue('CI_CLOSED_X', HC.X.pf, 'closed');

  //    An ATTENDED ONBOARDING call. Without it "JC done" reads the same whether or not the pipeline
  //    excludes onboarding (fix 2026-09-23) — this is the doc that must be left OUT of the count.
  await appt('APT_OB_DONE', HC.A.pf, { starttime: noon(-1), attended: true, onboarding: true });

  //    FOLLOW-UPS (JCH-15/16, Joshua's item 5 — 2026-11-18 pull). The slide-over's "New log > Schedule" writes
  //    healthtracker_activity {type:'schedule', dueDate}; a {type:'schedule_done', scheduleId} closes it. The
  //    dashboard buckets OPEN, DATED follow-ups of the viewed roster: overdue (< today) / today / next 7 days.
  //    Each bucket gets one, and every rule gets something it must drop:
  //      A due 2 days ago → Overdue · B due today → Today · C due in 3 days → Next 7 days
  //      E due in 20 days → beyond the 7-day horizon: no tile, no card row (the slide-over still lists it)
  //      F due tomorrow but CLOSED by a schedule_done → nowhere
  //      X due today but OFF-BASE → never in this coach's numbers
  //    Doc id = scheduleId (the app keys open follow-ups by the event's doc id).
  const fu = (id, pf, dayOffset, extra = {}) => db.collection('healthtracker_activity').doc(`${TESTRUNID}_${id}`).set({
    docid: `${TESTRUNID}_${id}`, type: 'schedule', profileid: pf, dueDate: noon(dayOffset),
    note: `JCH follow-up ${id} ${TESTRUNID}`, actorName: 'JCH Seed Coach', createdAt: days(-1), ...extra, ...tag,
  });
  await fu('FU_A', HC.A.pf, -2);
  await fu('FU_B', HC.B.pf, 0);
  await fu('FU_C', HC.C.pf, 3);
  await fu('FU_E', HC.E.pf, 20);
  await fu('FU_F', HC.F.pf, 1);
  await fu('FU_X', HC.X.pf, 0);
  await db.collection('healthtracker_activity').doc(`${TESTRUNID}_FU_F_DONE`).set({
    docid: `${TESTRUNID}_FU_F_DONE`, type: 'schedule_done', profileid: HC.F.pf, scheduleId: `${TESTRUNID}_FU_F`,
    createdAt: days(-1), ...tag,
  });

  //    HAPPINESS QUOTIENT (JCH-19, 2026-11-20). The HQ card reads healthtracker_activity by `timestamp` (the field
  //    the app's logActivity stamps; the follow-ups above use createdAt and stay invisible to it) and scopes to the
  //    summary filter (coach base, Active). This week: A HAPPY, C HAPPY, B UNHAPPY → 2/3. Each rule has a doc it must drop:
  //      X HAPPY now but OFF-BASE · D HAPPY now but DISCONTINUED (Active lifecycle) · F NEUTRAL last week (range)
  //    Last week therefore shows F alone (0/1).
  const wk = (offsetWeeks, dayInWeek) => { const n = new Date(); const dow = (n.getDay() + 6) % 7;
    const d = new Date(n.getFullYear(), n.getMonth(), n.getDate() - dow + offsetWeeks * 7 + dayInWeek, 0, 5, 0, 0); return T.fromDate(d); };
  const hqLog = (id, pf, state, ts) => db.collection('healthtracker_activity').doc(`${TESTRUNID}_${id}`).set({
    docid: `${TESTRUNID}_${id}`, type: 'health', profileid: pf, state, note: `JCH HQ ${id} ${TESTRUNID}`,
    actorName: 'JCH Seed Coach', timestamp: ts, ...tag,
  });
  await hqLog('HQ_A', HC.A.pf, 'HAPPY', wk(0, 0));
  await hqLog('HQ_C', HC.C.pf, 'HAPPY', wk(0, 0));
  await hqLog('HQ_B', HC.B.pf, 'UNHAPPY', wk(0, 0));
  await hqLog('HQ_X', HC.X.pf, 'HAPPY', wk(0, 0));
  await hqLog('HQ_D', HC.D.pf, 'HAPPY', wk(0, 0));
  await hqLog('HQ_F_LASTWEEK', HC.F.pf, 'NEUTRAL', wk(-1, 3));

  // 7) FTO / TEAM EVOLUTION world (journey/team-evolution.spec.ts, JTED-*) ==========================
  await seedFto(db, T);

  // 8) DELIVERY DASHBOARD STUCK CASES world (journey/delivery-dashboard-stuck.spec.ts, DDC-STK-*) ======
  await seedDdcStuck(db, T);

  // 9) EV. PREP BOARD world (journey/jc-evprep-board.spec.ts, EVP-*) — own run tag, see seedEvprep() ===
  await seedEvprep(db, T);

  // 9b) OVERALL PARTICIPANTS coaching Live pill + ⋯ View details (coach-dashboards JCD-09) — own run tag ====
  await seedCoachLive(db, T);

  // 10) A NAMELESS journey doc (JP-02b, 2026-11-19): legacy / partial data with no `journey` field. Every journey
  //     screen in this suite now renders with one present — the Add-journey duplicate check and the sales-dashboard
  //     journey names threw on it. OWN tag (`<run>_jnl`) so JP-01's seeded-journey count is untouched.
  await db.collection('journey').doc(`${JNL_RUN}_nameless`).set({
    docid: `${JNL_RUN}_nameless`, sequence: 999, ...TAG(JNL_RUN),
  });

  return {
    TESTRUNID, ID, PF, EMAIL, PID, PID_ONB: PF.p1,
    names: {
      journey1: `Test Journey ${TESTRUNID}`, journey2: `Test Journey Two ${TESTRUNID}`,
      product1: `Test Product ${TESTRUNID}`, product2: `Test Product Two ${TESTRUNID}`,
      package1: `Test Package ${TESTRUNID}`, salesLead: `Lead Reject Test ${TESTRUNID}`,
      deliveryForm: `Test Delivery Form ${TESTRUNID}`, apptType: `Test Appt Type ${TESTRUNID}`,
      emailTemplate: `Test Onboarding Template ${TESTRUNID}`, formField: `Participant Goal ${TESTRUNID}`,
    },
    counts: { journey: 2, products: 2, journeyToProduct: 1, participantjourneyproduct: 3 },
  };
}

// ---- FTO / Team Evolution world ------------------------------------------------------------------
// /team-evolution-dashboard reads: users_roles(ahmember==true).profile_ref → 'participant metadata'
// (profileid in …) → per chosen DFU product: participantsproduct (status ongoing|initiated) +
// participantdeliverysequence → deliverables.deliveryref → appointmenttype / delivery forms.
//
// OWN RUN TAG (`<run>_fto`), not the suite's: catalog.spec JP-03 asserts EXACTLY 2 `products` for the
// suite tag, and coach-health counts `participant metadata` by it. A separate tag keeps both untouched
// and gets its own teardown pass below.
//
// Every rule has something it must EXCLUDE:
//   ONG      AH · active on FTO · PP ongoing · 3 steps
//   NS       AH · active on FTO · diagnostics step READY → Not started
//   DIAGDONE AH · active on FTO · diagnostics step COMPLETED, next step ready → NOT Not started
//   DONE     AH · PP ongoing + a COMPLETED PP → active + CONSUMED → Completed; the completed PP must
//            not render as a product row (query keeps ongoing|initiated)
//   NOSTEPS  AH · active on FTO · PP ongoing, no delivery-sequence doc → "No delivery steps yet."
//   OTHER    AH · active on a NON-DFU product only → not in the FTO list; still an A&H card
//   NOTAH    NOT an AH member (no users_roles) · active on FTO → must never render
//   ROLEOFF  users_roles with ahmember:FALSE · active on FTO → must never render (flag, not doc, decides)
//   P_NDFU   products type 'NDFU' → must never reach the DFU picker
//
// CF-CONSISTENT (2026-09-25): in CI the functions emulator runs productsdata_to_pmd on every
// participantsproduct write and REBUILDS activeproduct / consumedproducts from the rows, via a query with
// orderBy('sequenceorder') — rows without `sequenceorder` are dropped, which emptied everyone's
// activeproduct in the first CI run. So every PP carries `sequenceorder` (real rows always do), and the
// metadata below is exactly what the CF would derive from those rows: the world is the same whether or not
// Functions run. Products carry an `id` field like the real create dialog writes — delivery-dashboard-clone
// calls doc('products', data.id) on every DFU product and threw on an id-less one.
const FTO_RUN = `${TESTRUNID}_fto`;
const FTO = {
  P_DFU: `${FTO_RUN}_P_DFU`, P_NDFU: `${FTO_RUN}_P_NDFU`,
  AT_DIAG: `${FTO_RUN}_AT_DIAG`, AT_SESSION: `${FTO_RUN}_AT_SESSION`, DF: `${FTO_RUN}_DF`,
  names: {
    product: `FTO Product ${TESTRUNID}`, nonDfu: `FTO Non-DFU ${TESTRUNID}`,
    session: `FTO Session ${TESTRUNID}`, form: `FTO Intake ${TESTRUNID}`,
  },
  people: ['ONG', 'NS', 'DIAGDONE', 'DONE', 'NOSTEPS', 'OTHER', 'NOTAH', 'ROLEOFF'],
};
const ftoPf = (k) => `${FTO_RUN}_pf_${k.toLowerCase()}`;
const ftoName = (k) => `FTO ${k[0]}${k.slice(1).toLowerCase()} ${TESTRUNID}`;

async function seedFto(db, T) {
  const tag = TAG(FTO_RUN);
  const product = (id) => db.collection('products').doc(id);
  const set = (coll, id, data) => db.collection(coll).doc(id).set({ docid: id, ...data, ...tag });

  await set('products', FTO.P_DFU, { id: FTO.P_DFU, product: FTO.names.product, type: 'DFU', atcmodel: null, mode: 'online' });
  await set('products', FTO.P_NDFU, { id: FTO.P_NDFU, product: FTO.names.nonDfu, type: 'NDFU', atcmodel: null, mode: 'online' });
  // 'EI Diagnostics' is one of the component's literal diagnosticsArray names — the Not-started rule keys on it.
  await set('appointmenttype', FTO.AT_DIAG, { appointmenttype: 'EI Diagnostics' });
  await set('appointmenttype', FTO.AT_SESSION, { appointmenttype: FTO.names.session });
  await set('delivery forms', FTO.DF, { formname: FTO.names.form, formarray: [] });

  // A&H membership. ROLEOFF has the doc with the flag FALSE; NOTAH has none at all.
  for (const k of ['ONG', 'NS', 'DIAGDONE', 'DONE', 'NOSTEPS', 'OTHER', 'ROLEOFF']) {
    await set('users_roles', `${FTO_RUN}_role_${k.toLowerCase()}`, {
      id: `${FTO_RUN}_role_${k.toLowerCase()}`, name: ftoName(k), participant: false,
      ahmember: k !== 'ROLEOFF', profile_ref: db.collection('profile_data').doc(ftoPf(k)),
    });
  }

  const meta = (k, activeproduct, consumedproducts = []) => set('participant metadata', ftoPf(k), {
    profileid: ftoPf(k), name: ftoName(k), email: `${ftoPf(k)}@example.com`,
    activeproduct, consumedproducts, customerstatus: 'active',
  });
  await meta('ONG', [FTO.P_DFU]);
  await meta('NS', [FTO.P_DFU]);
  await meta('DIAGDONE', [FTO.P_DFU]);
  await meta('DONE', [FTO.P_DFU], [FTO.P_DFU]);
  await meta('NOSTEPS', [FTO.P_DFU]);
  await meta('OTHER', [FTO.P_NDFU]);
  await meta('NOTAH', [FTO.P_DFU]);
  await meta('ROLEOFF', [FTO.P_DFU]);

  // Metadata above == what productsdata_to_pmd derives from these rows (see CF-CONSISTENT note).
  // JTED-09 (app dfdb6b57): the Overview list is ordered by each member's earliest `statusdate.initiated`,
  // oldest first; a member with no initiated date goes last. Distinct ages per member make the order provable:
  // ONG 40d → DIAGDONE 30d → NOSTEPS 25d → NS 20d → DONE (no initiated date).
  const INITIATED_DAYS = { ONG: 40, DIAGDONE: 30, NOSTEPS: 25, NS: 20 };
  const pp = (id, k, status, seq = 0, prod = FTO.P_DFU) => set('participantsproduct', id, {
    profileid: ftoPf(k), productref: product(prod), status, sequenceorder: seq,
    statusdate: {
      [status]: T.fromMillis(Date.now() - 20 * 86400e3),
      ...(INITIATED_DAYS[k] && prod === FTO.P_DFU && status !== 'completed' ? { initiated: T.fromMillis(Date.now() - INITIATED_DAYS[k] * 86400e3) } : {}),
    },
  });
  await pp(`${FTO_RUN}_PP_ONG`, 'ONG', 'ongoing');
  await pp(`${FTO_RUN}_PP_NS`, 'NS', 'initiated');
  await pp(`${FTO_RUN}_PP_DIAGDONE`, 'DIAGDONE', 'ongoing');
  await pp(`${FTO_RUN}_PP_DONE`, 'DONE', 'ongoing');
  await pp(`${FTO_RUN}_PP_DONE_OLD`, 'DONE', 'completed', 1);   // → consumed; status filter must drop the row
  await pp(`${FTO_RUN}_PP_NOSTEPS`, 'NOSTEPS', 'ongoing');
  await pp(`${FTO_RUN}_PP_OTHER`, 'OTHER', 'ongoing', 0, FTO.P_NDFU);
  await pp(`${FTO_RUN}_PP_NOTAH`, 'NOTAH', 'ongoing');
  await pp(`${FTO_RUN}_PP_ROLEOFF`, 'ROLEOFF', 'ongoing');

  // deliverables — the real shape participant-delivery-sequence writes: {type, deliveryref → activity doc}.
  const deliverable = async (id, type, activity) => {
    const target = type === 'form' ? db.collection('delivery forms').doc(activity) : db.collection('appointmenttype').doc(activity);
    await set('deliverables', id, { type, deliveryref: target });
    return db.collection('deliverables').doc(id);
  };
  const seq = (k, ppId, delivery) => set('participantdeliverysequence', ftoPf(k), {
    profileid: ftoPf(k), products: [{ participantproductid: ppId, productref: product(FTO.P_DFU), delivery }],
  });
  await seq('ONG', `${FTO_RUN}_PP_ONG`, [
    { sequenceref: await deliverable(`${FTO_RUN}_DV_ONG_1`, 'appointment', FTO.AT_SESSION), status: 'completed' },
    { sequenceref: await deliverable(`${FTO_RUN}_DV_ONG_2`, 'form', FTO.DF), status: 'ready' },
    { sequenceref: await deliverable(`${FTO_RUN}_DV_ONG_3`, 'appointment', FTO.AT_SESSION), status: null },
  ]);
  await seq('NS', `${FTO_RUN}_PP_NS`, [
    { sequenceref: await deliverable(`${FTO_RUN}_DV_NS_1`, 'appointment', FTO.AT_DIAG), status: 'ready' },
  ]);
  await seq('DIAGDONE', `${FTO_RUN}_PP_DIAGDONE`, [
    { sequenceref: await deliverable(`${FTO_RUN}_DV_DD_1`, 'appointment', FTO.AT_DIAG), status: 'completed' },
    { sequenceref: await deliverable(`${FTO_RUN}_DV_DD_2`, 'appointment', FTO.AT_SESSION), status: 'ready' },
  ]);
  // NOTAH gets a Not-started-shaped sequence too, so leaking it would move the Not-started tile.
  await seq('NOTAH', `${FTO_RUN}_PP_NOTAH`, [
    { sequenceref: await deliverable(`${FTO_RUN}_DV_NOTAH_1`, 'appointment', FTO.AT_DIAG), status: 'ready' },
  ]);
}

const FTO_SEEDED = [
  'products', 'appointmenttype', 'delivery forms', 'deliverables', 'users_roles',
  'participant metadata', 'participantsproduct', 'participantdeliverysequence',
];

// ── DELIVERY DASHBOARD — STUCK CASES (DDC-STK-*) ─────────────────────────────────────────────────────
// Rule under test (starlabs-angular charan-release 2026-11-19, operator): a participantsproduct is a Stuck Case
// when it is IN DELIVERY (status 'ongoing' AND its own `mode` is 'priority mode'), more than 7 days have passed
// since its last BOOKED appointment — the latest non-cancelled one that has started, attended or not
// (appointments.participantproductid == the PP's docid; none → since statusdate.ongoing) — AND nothing is
// booked ahead (start > now). Was: > 15 days since the last ATTENDED appointment. Every PP has a 20-day-old statusdate.
//   UNATT   ongoing · priority · only an UNattended appt 30d → STUCK 30 (appointment basis, "Not attended")
//   NOAPPT  ongoing · priority · no appointment at all       → STUCK 20 (status basis, '*')
//   MID     ongoing · priority · attended 10d ago            → STUCK 10 — only under > 7 (the threshold control);
//                     carries subscriptionstart/end, 'regular' and the parallel product for the All-tab filters
//   STALE   ongoing · priority · attended 18d + an UNattended booking 2d ago → NOT stuck (the newer booking resets it)
//   RECENT  initiated · priority · attended 3d ago           → not stuck (status — it is the Not-Consuming row)
//   DONE    completed · priority · attended 40d ago          → not stuck (status)
//   FUTURE  ongoing · priority · attended 25d ago + an appt booked 3d AHEAD → not stuck (future booking)
//   NONPRIO ongoing · Journey Mode · attended 18d ago        → not stuck (not priority mode)
// Own run tag + own product, so the FTO world's JTED counts are untouched. CF-consistent like seedFto:
// every PP has sequenceorder + statusdate; metadata.activeproduct is what productsdata_to_pmd derives.
const DDC_RUN = `${TESTRUNID}_ddc`;
const DDC = {
  P: `${DDC_RUN}_P_DFU`,
  P2: `${DDC_RUN}_P_PARALLEL`,
  names: { product: `DDC Stuck Product ${TESTRUNID}`, parallel: `DDC Parallel Product ${TESTRUNID}`, tag: `DDCSTK-${TESTRUNID}` },
  people: ['STALE', 'RECENT', 'NOAPPT', 'UNATT', 'DONE', 'FUTURE', 'NONPRIO', 'MID'],
  subStart: Date.UTC(2026, 0, 15, 12), subEnd: Date.UTC(2027, 0, 14, 12),
};
const ddcPf = (k) => `${DDC_RUN}_pf_${k.toLowerCase()}`;
const ddcPp = (k) => `${DDC_RUN}_PP_${k}`;
const ddcName = (k) => `${DDC.names.tag} ${k[0]}${k.slice(1).toLowerCase()}`;

async function seedDdcStuck(db, T) {
  const tag = TAG(DDC_RUN);
  const set = (coll, id, data) => db.collection(coll).doc(id).set({ docid: id, ...data, ...tag });
  const ago = (d) => T.fromMillis(Date.now() - d * 86400e3 - 2 * 3600e3);   // +2h: clear of the floor() edge

  await set('products', DDC.P, { id: DDC.P, product: DDC.names.product, type: 'DFU', atcmodel: null, mode: 'online' });
  // DDC-FLT (app dfdb6b57): a NON-DFU second product STALE also holds → the dashboard shows it as STALE's
  // "parallel product" (activeproduct minus the row's product). NDFU so it never becomes a dashboard row itself.
  await set('products', DDC.P2, { id: DDC.P2, product: DDC.names.parallel, type: 'NDFU', atcmodel: null, mode: 'online' });

  const status = { STALE: 'ongoing', RECENT: 'initiated', NOAPPT: 'ongoing', UNATT: 'ongoing', DONE: 'completed', FUTURE: 'ongoing', NONPRIO: 'ongoing', MID: 'ongoing' };
  // DDC-FLT filter axes: MID = active · regular · has a parallel product; RECENT = non active · defaulted · none.
  // (RECENT is the "Initiated – Not Consuming" row, MID a "Stuck" row. Moved from STALE 2026-11-19: under the
  // last-BOOKED rule STALE's newer unattended booking makes it not stuck, so it left the All tab.)
  const custStatus = { RECENT: 'non active' };
  const finStatus = { MID: 'regular', RECENT: 'defaulted' };
  for (const k of DDC.people) {
    await set('participant metadata', ddcPf(k), {
      profileid: ddcPf(k), name: ddcName(k), email: `${ddcPf(k)}@example.com`, customerstatus: custStatus[k] || 'active',
      ...(finStatus[k] ? { financialstatus: finStatus[k] } : {}),
      activeproduct: k === 'DONE' ? [] : (k === 'MID' ? [DDC.P, DDC.P2] : [DDC.P]), consumedproducts: k === 'DONE' ? [DDC.P] : [],
    });
    await set('participantsproduct', ddcPp(k), {
      profileid: ddcPf(k), productref: db.collection('products').doc(DDC.P), status: status[k], sequenceorder: 0,
      statusdate: { [status[k]]: ago(20) },
      // the PRODUCT's mode decides "in delivery" for the Stuck rule; NONPRIO is the mode negative control
      mode: k === 'NONPRIO' ? 'Journey Mode' : 'Priority Mode',
      ...(k === 'MID' ? { subscriptionstart: T.fromMillis(DDC.subStart), subscriptionend: T.fromMillis(DDC.subEnd) } : {}),
    });
  }

  // MID's parallel-product row (CF-consistent: productsdata_to_pmd derives activeproduct [P, P2] from it)
  await set('participantsproduct', `${DDC_RUN}_PP_MID_P2`, {
    profileid: ddcPf('MID'), productref: db.collection('products').doc(DDC.P2), status: 'ongoing', sequenceorder: 1,
    statusdate: { ongoing: ago(20) },
  });

  const appt = (id, k, endDaysAgo, attended) => set('appointments', `${DDC_RUN}_${id}`, {
    participantproductid: ddcPp(k), profileid: ddcPf(k), attended, cancelled: false,
    starttime: ago(endDaysAgo), endtime: ago(endDaysAgo),
  });
  // Stuck rule since 2026-11-19 (app): > 7 days since the last BOOKED, started, non-cancelled appointment —
  // attended or not — else since statusdate.ongoing; nothing booked ahead.
  await appt('APT_STALE_DONE', 'STALE', 18, true);
  await appt('APT_STALE_NOSHOW', 'STALE', 2, false);   // newer booking, unattended — it RESETS the clock → STALE not stuck
  await appt('APT_MID_DONE', 'MID', 10, true);         // 10 days: stuck at > 7, would NOT be at the old > 15
  await appt('APT_RECENT', 'RECENT', 3, true);
  await appt('APT_UNATT', 'UNATT', 30, false);
  await appt('APT_DONE', 'DONE', 40, true);
  await appt('APT_FUTURE_DONE', 'FUTURE', 25, true);    // stale by days alone …
  await appt('APT_FUTURE_NEXT', 'FUTURE', -3, false);   // … but a call is booked 3 days ahead → not stuck
  await appt('APT_NONPRIO', 'NONPRIO', 18, true);       // same shape as STALE, wrong mode → not stuck
}

const DDC_SEEDED = ['products', 'participant metadata', 'participantsproduct', 'appointments'];

// ---- Ev. Prep board world (JC Health → Ev. Prep tab, app jc-evprep-board, Joshua 2026-11) ----------------
// The live "New Participants" board reads: `evolution prep variation` (its stage columns), `journey` (names),
// participantjourneyproduct with onboardedtime >= EVPREP_LIVE_FROM (2026-10-01 IST; onboarded + journeytype
// 'new' filtered client-side), the salesleads behind them (exclusion rule), and a LIVE `evolution prep`
// stream (status initiated|ongoing|completed). Columns: Onboarded (yet to start) | each variation stage | Ready for SE.
//
// OWN RUN TAG (`<run>_evp`): coach-health counts `participant metadata` by the suite tag, and catalog / JE specs
// count PJPs by it — a separate tag keeps all of them untouched, with its own teardown pass.
//
//   YET  onboarded · new · 5 days ago                         → Onboarded column (the card EVP-02 starts)
//   CAN  onboarded · new · 10 days ago + a CANCELLED prep      → Onboarded column (cancelling returns a card)
//   ACT  prep ongoing at stage Two, in stage 4 days            → Stage Two column, "In stage 4d", its variation chip
//   DONE prep completed, created 3 days ago                    → Ready for SE
//   OLD  onboarded · new · 2026-09-15 (before the live date)   → nowhere
//   RET  onboarded · journeytype 'returning'                   → nowhere
//   REJ  onboarded · new · its sale is REJECTED                → nowhere (isRemovedSale)
//   NOB  journeytype new but onboarded:false                   → nowhere
const EVP_RUN = `${TESTRUNID}_evp`;
const EVP = {
  VAR: `${EVP_RUN}_VAR`,
  names: { variation: `EVP Variation ${TESTRUNID}`, one: `EVP Stage One ${TESTRUNID}`, two: `EVP Stage Two ${TESTRUNID}` },
  people: ['YET', 'CAN', 'ACT', 'DONE', 'OLD', 'RET', 'REJ', 'NOB'],
};
const evpPf = (k) => `${EVP_RUN}_pf_${k.toLowerCase()}`;
const evpName = (k) => `EVP ${k[0]}${k.slice(1).toLowerCase()} ${TESTRUNID}`;

async function seedEvprep(db, T) {
  const tag = TAG(EVP_RUN);
  const set = (coll, id, data) => db.collection(coll).doc(id).set({ docid: id, ...data, ...tag });
  const ago = (d) => T.fromMillis(Date.now() - d * 86400e3 - 2 * 3600e3);

  await set('evolution prep variation', EVP.VAR, {
    variationid: EVP.VAR, variationname: EVP.names.variation,
    stages: [{ stagename: EVP.names.one }, { stagename: EVP.names.two }],
  });
  for (const k of EVP.people) {
    await set('participant metadata', evpPf(k), { profileid: evpPf(k), name: evpName(k), email: `${evpPf(k)}@example.com`, customerstatus: 'active' });
  }
  await set('salesleads', `${EVP_RUN}_SL_REJ`, { status: 'rejected', profileid: evpPf('REJ'), email: `${evpPf('REJ')}@example.com` });
  const pjp = (k, extra) => set('participantjourneyproduct', `${EVP_RUN}_PJP_${k}`, {
    profileid: evpPf(k), onboarded: true, journeytype: 'new', onboardedtime: ago(5), journeystatus: 'ongoing',
    journeyref: db.collection('journey').doc(ID.J1), paymentplan: 'full', ...extra,
  });
  await pjp('YET', {});
  await pjp('CAN', { onboardedtime: ago(10) });
  await pjp('OLD', { onboardedtime: T.fromDate(new Date('2026-09-15T12:00:00+05:30')) });
  await pjp('RET', { journeytype: 'returning' });
  await pjp('REJ', { salesleadsref: db.collection('salesleads').doc(`${EVP_RUN}_SL_REJ`) });
  await pjp('NOB', { onboarded: false });

  const prep = (k, extra) => set('evolution prep', `${EVP_RUN}_PREP_${k}`, {
    profileid: evpPf(k), variationid: EVP.VAR, completedstages: [], createdby: 'seed', notes: [], ...extra,
  });
  await prep('CAN', { status: 'cancelled', currentstage: EVP.names.one, createdon: ago(5), stagesince: ago(5) });
  await prep('ACT', { status: 'ongoing', currentstage: EVP.names.two, completedstages: [EVP.names.one], createdon: ago(6), stagesince: ago(4) });
  await prep('DONE', { status: 'completed', currentstage: EVP.names.two, completedstages: [EVP.names.one, EVP.names.two], createdon: ago(3), stagesince: ago(1) });
}

const JNL_RUN = `${TESTRUNID}_jnl`;
const EVP_SEEDED = ['evolution prep variation', 'evolution prep', 'participant metadata', 'participantjourneyproduct', 'salesleads'];

// Collections this seed writes (for teardown). All testrunid-scoped so other runs are untouched.
const SEEDED = [
  'journey', 'products', 'package', 'journey-to-product', 'productToDeliverySequence',
  // journeyonboardingdetail (JP-18/19). MUST be here: the component's stream is UNFILTERED, so any doc
  // left behind by an earlier run still renders and pollutes later assertions. Omitting a new collection
  // from this list is what made comms CN-18 fail on its second consecutive run.
  'journeyonboardingdetail',
  // sales_teams (JP-23/24) — MUST be here or the seeded teams survive between runs and the roster
  // assertions drift as rows accumulate.
  'sales_teams',
  'participant metadata', 'participantjourneyproduct', 'participantsproduct', 'participantdeliverysequence',
  // DEEP collections
  'salesleads', 'delivery forms', 'appointmenttype', 'email templates',
  // arenavideoask (JP-PD VA1/VA2): the VideoAsk delivery activities PDS2 maps
  'arenavideoask',
  // JC Health world (JCH-*): A&H feedback + journey-coach appointments
  // clientissue: the JE dashboard's Participant Health tickets tile (JCD-01)
  'love letter', 'ask AH', 'appointments', 'clientissue',
  // JCH-21 G's purchase (the slide-over names a journey-less purchase from it)
  'journeyproductpurchase',
  // follow-ups (JCH-15/16): seeded schedule / schedule_done events
  'healthtracker_activity',
  // auth-chain + dashboard (shared shape; testrunid-scoped so queue 'run1' is untouched)
  'user_data', 'profile_data', 'users_roles', 'dashboard',
];

// Profileids whose APP-WRITTEN docs (no testrunid tag) we must clean by natural key. The deep WRITE
// cases (JP-06 purchase save, JP-09 email-archive) write docs through the real product code, which
// does NOT stamp testrunid — so the testrunid teardown would miss them. We sweep these by profileid.
const APP_WRITE_PROFILEIDS = [PF.p0, PF.p1];

// OVERALL PARTICIPANTS coaching call "Live" world (JCD-09; starlabs-angular 2026-12-10 specialist-onboarding-mark journal,
// "Overall Participants: Live pill + ⋯ → View details"). Rule under test (isCoachLive): the participant's latest
// coaching appointment (journeycoach true, no onboarding field, not cancelled) has started, has not ended, and is not
// attended. OWN TAG (`<run>_live`): JCH-12's oracle counts every attended appointment tagged with the journey run, and
// the ATTENDED control below must not move it. Hosts = the admin, so no JC Health coach-scoped figure moves either.
//   NOW   started 5 min ago, ends in 25 min, unmarked   → Live; View details offers Update Status, no Cancel
//   NEXT  tomorrow                                     → not Live (negative control); View details: no Update Status
//   DONE  started 5 min ago, ends in 25 min, ATTENDED  → not Live (negative control)
const LIVE_RUN = `${TESTRUNID}_live`;
const LIVE_PEOPLE = ['NOW', 'NEXT', 'DONE'];
const livePf = (k) => `${LIVE_RUN}_pf_${k.toLowerCase()}`;
const liveName = (k) => `JCD Coach ${k[0]}${k.slice(1).toLowerCase()} ${TESTRUNID}`;
const LIVE_SEEDED = ['participant metadata', 'appointments'];

async function seedCoachLive(db, T) {
  const tag = TAG(LIVE_RUN);
  const at = (minFromNow) => T.fromMillis(Date.now() + minFromNow * 60e3);
  const appt = { NOW: [-5, 25, false], NEXT: [24 * 60, 24 * 60 + 30, false], DONE: [-5, 25, true] };
  for (const k of LIVE_PEOPLE) {
    await db.collection('participant metadata').doc(livePf(k)).set({
      docid: livePf(k), profileid: livePf(k), name: liveName(k), email: `${livePf(k)}@example.com`, customerstatus: 'active', ...tag,
    }, { merge: true });
    const [s, e, attended] = appt[k];
    await db.collection('appointments').doc(`${LIVE_RUN}_APT_${k}`).set({
      docid: `${LIVE_RUN}_APT_${k}`, journeycoach: true, profileid: livePf(k),
      bookedby: db.collection('profile_data').doc(livePf(k)), hosts: [db.collection('profile_data').doc(PF.admin)],
      starttime: at(s), endtime: at(e), attended, cancelled: false, created: at(-60), ...tag,
    });
  }
}

// ── DELIVERY PLAN SAVE (DPS-01, journey/delivery-plan-save.spec.ts) ──────────────────────────────────
// /participantdeliverysequence/:pid for a participant whose stored list names DELETED deliverables — production
// 2026-12-16, "Cannot set properties of undefined (setting 'status')": the save threw on them, after its deletes had
// already gone out. Own run tag (`<run>_dpl`), no Auth user: only the :pid is needed. Reset by the spec, not seedJourney.
//   ACTIVE    ongoing    DONE completed · NEXT null (the save must make it ready) · REMOVE null (deleted on screen)
//   CANCELLED cancelled  GONE1 · KEPT · GONE2 — GONE* have NO deliverables doc; KEPT is the control that must stay
const DPL_RUN = `${TESTRUNID}_dpl`;
const DPL = {
  RUN: DPL_RUN, PF: `${DPL_RUN}_pf`, ACTIVE: `${DPL_RUN}_ACTIVE`, CANCELLED: `${DPL_RUN}_CANCELLED`,
  D: Object.fromEntries(['DONE', 'NEXT', 'REMOVE', 'KEPT', 'GONE1', 'GONE2'].map((k) => [k, `${DPL_RUN}_D_${k}`])),
};
const DPL_SEEDED = ['participantsproduct', 'participantdeliverysequence', 'deliverables'];

async function resetDeliveryPlan() {
  const db = initAdminAuto().firestore();
  const tag = TAG(DPL_RUN);
  const del = (k) => db.collection('deliverables').doc(DPL.D[k]);
  const product = (id) => db.collection('products').doc(id);
  const pp = (docid, productref, status, sequenceorder) => db.collection('participantsproduct').doc(docid)
    .set({ docid, profileid: DPL.PF, productref, status, statusdate: {}, sequenceorder, ...tag });
  await pp(DPL.ACTIVE, product(ID.P1), 'ongoing', 0);
  await pp(DPL.CANCELLED, product(ID.P2), 'cancelled', 1);
  const deliverable = (k, participantproductid, status) => del(k).set({ docid: DPL.D[k], profileid: DPL.PF, participantproductid,
    type: 'form', status, deliveryref: db.collection('delivery forms').doc(ID.DF1), fileref: [], ...tag });
  await deliverable('DONE', DPL.ACTIVE, 'completed');
  await deliverable('NEXT', DPL.ACTIVE, null);
  await deliverable('REMOVE', DPL.ACTIVE, null);
  await deliverable('KEPT', DPL.CANCELLED, null);
  await Promise.all([del('GONE1').delete(), del('GONE2').delete()]);
  const entry = (k, status) => ({ type: 'form', status, sequenceref: del(k), label: k, description: null });
  await db.collection('participantdeliverysequence').doc(DPL.PF).set({ docid: DPL.PF, profileid: DPL.PF, products: [
    { participantproductid: DPL.ACTIVE, productref: product(ID.P1), delivery: [entry('DONE', 'completed'), entry('NEXT', null), entry('REMOVE', null)] },
    { participantproductid: DPL.CANCELLED, productref: product(ID.P2), delivery: [entry('GONE1', 'ready'), entry('KEPT', null), entry('GONE2', null)] },
  ], ...tag });
}

async function teardownJourney() {
  const admin = initAdminAuto();
  const db = admin.firestore();
  const n = await seed.teardownCollections(db, SEEDED, TESTRUNID)
    + await seed.teardownCollections(db, FTO_SEEDED, FTO_RUN)
    + await seed.teardownCollections(db, DDC_SEEDED, DDC_RUN)
    + await seed.teardownCollections(db, EVP_SEEDED, EVP_RUN)
    + await seed.teardownCollections(db, LIVE_SEEDED, LIVE_RUN)
    + await seed.teardownCollections(db, DPL_SEEDED, DPL_RUN)
    + await seed.teardownCollections(db, ['journey'], JNL_RUN);

  // APP-written docs (no testrunid) — delete by their natural key (profileid). Covers JP-06's new
  // journeyproductpurchase / participant purchase logs and JP-09's email archive doc.
  let appDeleted = 0;
  for (const col of ['journeyproductpurchase', 'participant purchase logs', 'email archive']) {
    for (const pid of APP_WRITE_PROFILEIDS) {
      // email archive stores profileid as an ARRAY → array-contains; the others store a scalar string.
      const op = col === 'email archive' ? 'array-contains' : '==';
      const snap = await db.collection(col).where('profileid', op, pid).get().catch(() => ({ docs: [] }));
      for (const d of snap.docs) { await d.ref.delete().catch(() => {}); appDeleted++; }
    }
  }

  // App-written follow-up closes (JCH-16 "Mark done" → schedule_done, no testrunid) and the prep EVP-02 starts.
  for (const pf of ['a', 'b', 'c', 'd', 'e', 'f', 'x'].map((k) => `${TESTRUNID}_pf_hc_${k}`)) {
    const snap = await db.collection('healthtracker_activity').where('profileid', '==', pf).get().catch(() => ({ docs: [] }));
    for (const d of snap.docs) { await d.ref.delete().catch(() => {}); appDeleted++; }
  }
  for (const k of EVP.people) {
    const snap = await db.collection('evolution prep').where('profileid', '==', evpPf(k)).get().catch(() => ({ docs: [] }));
    for (const d of snap.docs) { await d.ref.delete().catch(() => {}); appDeleted++; }
  }

  // Also delete the Auth users (emails carry the run id).
  const auth = admin.auth();
  for (const key of Object.keys(PF)) {
    await auth.deleteUser(`${TESTRUNID}_u_${key}`).catch(() => {});
  }
  return n + appDeleted;
}

module.exports = { TESTRUNID, ID, PF, EMAIL, PID, PID_ONB: PF.p1, ROUTES, SEEDED, FTO_RUN, FTO, DDC_RUN, DDC, EVP_RUN, EVP, LIVE_RUN, DPL, resetDeliveryPlan, seedJourney, teardownJourney };

if (require.main === module) {
  const mode = process.argv[2];
  (async () => {
    if (mode === '--seed') { const r = await seedJourney(); console.log('[seed-journey] seeded', JSON.stringify(r.counts), 'run=', r.TESTRUNID); }
    else if (mode === '--teardown') { const n = await teardownJourney(); console.log('[seed-journey] torn down', n, 'docs for run', TESTRUNID); }
    else { console.log('usage: seed-journey.js --seed | --teardown'); process.exit(1); }
    process.exit(0);
  })().catch((e) => { console.error('FAILED:', e.message || e); process.exit(1); });
}
