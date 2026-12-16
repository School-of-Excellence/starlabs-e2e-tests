// @ts-nocheck
/**
 * seed-profiles.js — stand up the Participant Profiles & Analytics world on the dedicated disposable
 * test project (slabs-queue-e2e-exdcz), reusing the proven queue/appointments seed primitives
 * (allowlist-guarded admin init, the staff auth chain, the dashboard route-grant doc shape).
 *
 * Recon: e2e/recon-allcomp/profiles-analytics.md. PRODUCTION-SAFE BY CONSTRUCTION: every write goes
 * through seed-test-project.initAdmin() (hard-aborts off the test project), every doc is tagged
 * {testrunid:'prof', _testdata:true}, and NO ATC collection is ever touched (products seeded with
 * atcmodel:null so the analytics/profile ATC branches stay dead; the participant-report ATC link is
 * never clicked, the AEL/evolution-summary routes are out of scope).
 *
 * Actors (custom roster — profiles need an `admin`/`ah` super-role that sees fullAccess + the
 * customer-status editor; the queue makeStaff admin only carries `admin`):
 *   admin+prof@example.com   roles {admin, ah, developer} — super-role: fullAccess, status editor
 *   p0..p3 + prof@example.com roles {participant}         — the seeded participant profiles
 *
 * The CF-driven cases (PA-CF-*) rely on the deployed Cloud Functions on the test project:
 *   profiledata_to_participantmetadata (profile_data write -> participant metadata sync)
 *   journey_to_pmd                     (participantjourneyproduct write -> customerstatus)
 *   productsdata_to_pmd                (participantsproduct write -> activeproduct[])
 *
 * Usage:  node e2e/profiles/seed-profiles.js --seed | --teardown
 */
'use strict';

// initAdminAuto is the SHARED emulator-aware admin init (lib/seed-common): emulator-pinned when
// FIRESTORE_EMULATOR_HOST is set, else the cloud allowlist-guarded seed.initAdmin(). One copy for all seeders.
const { seed, seedDashboardRoutes, TAG, initAdminAuto } = require('../lib/seed-common');
const { LIST_IDS, SEEDED_LISTS, seedListsSegmentsTags } = require('./seed-lists-segments-tags');
const { SB_IDS, SEEDED_SEGMENT_BOARD, seedSegmentBoard, cleanupSpecSegments } = require('./seed-segment-board');

const TESTRUNID = process.env.PROF_RUNID || 'prof';

// ---- deterministic doc ids (run-prefixed) -------------------------------------------------------
const ID = {
  J1: `${TESTRUNID}_J1`,             // journey reference doc (journeyref target)
  P1: `${TESTRUNID}_P1`,             // products reference doc (productref target, atcmodel:null)
  PKG1: `${TESTRUNID}_PKG1`,          // package reference doc
  PJP0: `${TESTRUNID}_PJP0`,          // participantjourneyproduct for p0 (ongoing -> customerstatus active)
  PP0: `${TESTRUNID}_PP0`,            // participantsproduct for p0 (ongoing -> activeproduct[])
  ASK0: `${TESTRUNID}_ASK0`,          // ask AH submission for p0 (form-tracker tab 0)
  ASK1: `${TESTRUNID}_ASK1`,          // ask AH submission for p1 (form-tracker participant-filter narrowing)
  LL0: `${TESTRUNID}_LL0`,            // love letter submission for p0 (form-tracker tab 1)
  FBC0: `${TESTRUNID}_FBC0`,          // formsByClient row (forms DB) for view-participants-form + tracker tab 2
  AFB0: `${TESTRUNID}_AFB0`,          // appflowbreaks row (app-flow-breaks viewer)
  AFB1: `${TESTRUNID}_AFB1`,          // a SECOND appflowbreaks row of a DIFFERENT type (chip-filter case)
  // CF-only product: a participantsproduct we drive through statuses to assert productsdata_to_pmd
  // projections (completed -> consumedproducts[], the productcount map) on a DEDICATED profile so the
  // p0 render cases keep their single ongoing product.
  PPCF: `${TESTRUNID}_PP_cf`,
  P2: `${TESTRUNID}_P2`,             // a SECOND products ref doc (productcount-map case needs 2 product ids)
  // CF-only profile: a profile_data whose name we MUTATE at test time to assert the metadata sync CF
  CFPF: `${TESTRUNID}_cfprofile`,
  // A dedicated profile for the productsdata_to_pmd projection cases (kept off p0/p1 so its
  // activeproduct/consumedproducts arrays are fully owned by these CF cases).
  PRODPF: `${TESTRUNID}_prodprofile`,
  // One CURRENT event so the AppEngagement A&H CRM screen (/ahcrm, app-participant-list) has a
  // non-empty upcoming-events set. Its loadEventParticipantReq() builds
  // `where('eventref','in', <event refs>)` from the events whose end_date >= now
  // (participant-list.component.ts:238/268); with zero such events the array is empty and Firestore
  // rejects the query ("A non-empty array is required for 'in' filters") — a REAL app fragility the
  // console guard deliberately catches. We do not touch app logic; we seed the realistic non-empty
  // state (production always has events) so the screen exercises its populated path.
  EVT0: `${TESTRUNID}_EVT0`,
  // PA-48..PA-50 participant-videoask productref world. P_VA's delivery sequence has an arenavideoask
  // step (offered in the Product filter); P_NOVA's only points at an appointmenttype (negative control);
  // PDS_EMPTY is a mapping saved with no deliverysequence (real shape — must not throw the walk).
  VA_TPL: `${TESTRUNID}_VA_TPL`,
  VA_TPL_QIMG: `${TESTRUNID}_VA_TPL_QIMG`,   // PA-54: template whose question is an image
  VA_TPL_QVID: `${TESTRUNID}_VA_TPL_QVID`,   // PA-54: template whose question is a video
  VA_WS: `${TESTRUNID}_VA_WS`,
  P_VA: `${TESTRUNID}_P_VA`,
  P_NOVA: `${TESTRUNID}_P_NOVA`,
  PDS_VA: `${TESTRUNID}_PDS_VA`,
  PDS_NOVA: `${TESTRUNID}_PDS_NOVA`,
  PDS_EMPTY: `${TESTRUNID}_PDS_EMPTY`,
  PVA_PROD: `${TESTRUNID}_PVA_PROD`,   // productref only
  PVA_BOTH: `${TESTRUNID}_PVA_BOTH`,   // workshopref + productref
  PVA_WS: `${TESTRUNID}_PVA_WS`,       // workshopref only
  PVA_NOVA: `${TESTRUNID}_PVA_NOVA`,   // productref -> the no-videoask product
  PVA_HLS: `${TESTRUNID}_PVA_HLS`,     // signed-url M-5: Storage path + converted (hls.id) -> plays the Publitio 480p file
  PVA_NOHLS: `${TESTRUNID}_PVA_NOHLS`, // signed-url M-5: no status, not converted -> "Not converted" + Retry
  PVA_FAILED: `${TESTRUNID}_PVA_FAILED`, // signed-url M-5: hlsstatus failed + hlserror -> "Conversion failed" + Retry (PA-53)
  // Bulk Add Products (bap-*) History-tab world. Two chunk docs sharing one batchId:
  //  - BPJ_DONE  : success only, failures:[]  -> "done"       (Retry button must NOT render)
  //  - BPJ_FAIL  : one failure with a reason  -> "attention"  (Retry button MUST render)
  // The pair is the inclusion/exclusion negative control for canRetry() (failures.length>0).
  BPJ_BATCH: `${TESTRUNID}_BPJ_B1`,
  BPJ_DONE: `${TESTRUNID}_BPJ_done`,
  BPJ_FAIL: `${TESTRUNID}_BPJ_fail`,
};

// The uP! Life Report formid the form-tracker tab-2 query filters by (participant-form-tracker.ts:144).
const UP_LIFE_REPORT_FORMID = 'QundpMXgXlXiCJYZ7WU4';

// ---- Participant Intelligence world (participant-intelligence.spec.ts, PI-*) ----------------------
// Journal: specs/journals/2026-10-14-participant-intelligence-v5.md. Six participants that exist ONLY
// as `participant metadata` (no Auth user, no profile_data — so no profile CF fires on them) plus the
// reference docs the screen's rail reads. Every name starts with PI_SEARCH, so typing it in the top
// search narrows the (shared-project) table to exactly this world.
//
//            customer      watson     onboarded  dob          productevent  consumed   unconsumed tags
//   Alpha    active        regular    (missing)  (missing)    shared OLD+LATE -        -          HELD  (last event = LATE)
//   Bravo    active        regular    false      30y          shared NEW    P1,P1      -          HELD
//   Charlie  non active    regular    (missing)  50y          solo          P1         -          KEEP
//   Delta    (missing)     regular    (missing)  (missing)    -             -          -          -     (approved request, shared OLD)
//   Echo     discontinued  (missing)  (missing)  (missing)    -             -          P1         -     (PENDING request, shared NEW)
//   Foxtrot  non active    (missing)  true       'not-a-date' -             -          -          -     (REQUESTED request, shared OLD)
//
// Each rule the spec asserts has a member of this table that it must drop (see the journal).
// NOT seeded on purpose: queue_token / queue generation (the queue suite's data; onQueueStageChange fires
// on ANY queue_token write and writes touchpoints + participant metadata), arena events (events suite),
// atccount (left null like every profiles doc, so no ATC branch lights up).
const PI_SEARCH = `PIV5-${TESTRUNID}-`;
const PI = {
  AL: `${TESTRUNID}_pi_alpha`, BR: `${TESTRUNID}_pi_bravo`, CH: `${TESTRUNID}_pi_charlie`,
  DE: `${TESTRUNID}_pi_delta`, EC: `${TESTRUNID}_pi_echo`, FX: `${TESTRUNID}_pi_foxtrot`,
  EV_OLD: `${TESTRUNID}_PI_EV_shared_old`,   // same NAME as EV_NEW → one merged rail option
  EV_NEW: `${TESTRUNID}_PI_EV_shared_new`,
  EV_SOLO: `${TESTRUNID}_PI_EV_solo`,        // a different name → its own option (the negative)
  EPR_OK: `${TESTRUNID}_PI_EPR_delta_ok`,     // approved → Delta counts as Confirmed
  EPR_PEND: `${TESTRUNID}_PI_EPR_echo_pend`,  // pending  → Echo must NOT count as Confirmed
  EPR_REQ: `${TESTRUNID}_PI_EPR_fox_req`,     // 'requested' → Foxtrot is the one Requested person (PI-23)
  EV_LATE: `${TESTRUNID}_PI_EV_late`,        // Alpha's LATER event, named outside PI_SEARCH (PI-24 last event)
  TAG_HELD: `${TESTRUNID}_PI_TAG_held`,       // on Alpha + Bravo — the remove-from-all → delete flow
  TAG_KEEP: `${TESTRUNID}_PI_TAG_keep`,       // on Charlie — must survive TAG_HELD's removal
  LIST: `${TESTRUNID}_PI_LIST`,               // [Alpha, Charlie]
  LIST2: `${TESTRUNID}_PI_LIST2`,             // [Echo]
  SEG: `${TESTRUNID}_PI_SEG`,                 // segment = LIST ∪ LIST2
  SQ: `${TESTRUNID}_PI_SQ`,                   // saved filter: customerstatus [non active]
  SQ2: `${TESTRUNID}_PI_SQ2`,                 // saved filter: financialstatus [regular] — the 2nd pipeline (PI-19)
  SQ_DEL: `${TESTRUNID}_PI_SQ_DEL`,           // throwaway saved filter the soft-delete case deletes (PI-22)
  SB_ON: `${TESTRUNID}_PI_SB_on`,             // live journey segment, saved list [Bravo, Delta]
  SB_OFF: `${TESTRUNID}_PI_SB_off`,           // INACTIVE segment, saved list [Alpha] — never an option
};
const PI_NAME = {
  AL: `${PI_SEARCH}Alpha`, BR: `${PI_SEARCH}Bravo`, CH: `${PI_SEARCH}Charlie`,
  DE: `${PI_SEARCH}Delta`, EC: `${PI_SEARCH}Echo`, FX: `${PI_SEARCH}Foxtrot`,
  EV_SHARED: `${PI_SEARCH}Shared Event`, EV_SOLO: `${PI_SEARCH}Solo Event`,
  TAG_HELD: `${PI_SEARCH}Held Tag`, TAG_KEEP: `${PI_SEARCH}Keep Tag`,
  LIST: `${PI_SEARCH}List`, LIST2: `${PI_SEARCH}List Two`, SEG: `${PI_SEARCH}Segment`,
  SQ: `${PI_SEARCH}Saved Non Active`,
  // SQ2 / SQ_DEL deliberately do NOT start with PI_SEARCH: PI-13 asserts the rail's saved-filter search
  // finds exactly one filter for it.
  SQ2: `PIPE-${TESTRUNID}-Regular`, SQ_DEL: `PIDEL-${TESTRUNID}-Throwaway`,
  SB_ON: `${PI_SEARCH}Board Segment`, SB_OFF: `${PI_SEARCH}Retired Segment`,
};

// ---- Product subscription world (PI-21) — its OWN four people, never the six above. ------------------
// Writing participantsproduct fires productsdata_to_pmd, which RECOMPUTES the holder's activeproduct /
// consumedproducts from their rows. That would overwrite Bravo's seeded consumedproducts [P1,P1] that PI-11
// and PI-18 count on, so these rows hang off people that exist only for this case. Product = ID.P1; dates
// are local whole days relative to today, the spec's range is [today-15, today-5], relation "Start between":
//   PS_A  one ongoing doc, starts today-10                  → IN
//   PS_B  starts today-10 but status 'Cancelled' (mixed case) → OUT (cancelled / shifted are ignored)
//   PS_C  starts today-40                                    → OUT (outside the range)
//   PS_D  TWO ongoing docs, start today-8 and today-12       → IN, one row (profile ids are deduplicated)
const PSUB_SEARCH = `PSUB-${TESTRUNID}-`;
const PSUB = { A: `${TESTRUNID}_psub_a`, B: `${TESTRUNID}_psub_b`, C: `${TESTRUNID}_psub_c`, D: `${TESTRUNID}_psub_d` };
const PSUB_NAME = { A: `${PSUB_SEARCH}Alpha`, B: `${PSUB_SEARCH}Bravo`, C: `${PSUB_SEARCH}Charlie`, D: `${PSUB_SEARCH}Delta` };

// ---- Extend subscription world (PI-25) — its OWN four people. ----------------------------------------
// Extend writes `participantjourneyproduct`, and journey_to_pmd rewrites the person's metadata from ALL their
// journey products on every such write — so each person has exactly one journeyref'd product, and the
// metadata below is what that function computes from it (the seed writes both; the function then writes the
// same values). The dialog reads the end date from metadata and the purchase id from purchaseref (active) or
// lastsubscribedpurchaseref (non active).
//            product (J1)                 → metadata           dialog
//   Alpha    ongoing, ends in 60 days     → active             row; end +60d (a fixed date before it is flagged)
//   Bravo    completed, ended 10 days ago → non active         row; end -10d
//   Charlie  completed, NO end date       → non active         row; no current end → always needs attention
//   Delta    cancelled                    → discontinued       left out ("no subscription to extend")
const PEXT_SEARCH = `PEXT-${TESTRUNID}-`;
const PEXT = { A: `${TESTRUNID}_pext_a`, B: `${TESTRUNID}_pext_b`, C: `${TESTRUNID}_pext_c`, D: `${TESTRUNID}_pext_d` };
const PEXT_NAME = { A: `${PEXT_SEARCH}Alpha`, B: `${PEXT_SEARCH}Bravo`, C: `${PEXT_SEARCH}Charlie`, D: `${PEXT_SEARCH}Delta` };
const PEXT_PJP = { A: `${TESTRUNID}_pext_pjp_a`, B: `${TESTRUNID}_pext_pjp_b`, C: `${TESTRUNID}_pext_pjp_c`, D: `${TESTRUNID}_pext_pjp_d` };
const PEXT_DAYS = { A: 60, B: -10 }; // subscriptionend, days from the seed run (noon local)

/** (Re)set the extend world — the case calls it first, since a successful extend moves Alpha / Bravo on. */
async function resetPextWorld(db) {
  const tag = TAG(TESTRUNID);
  const dayAt = (offset) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + offset); return d; };
  const j1 = db.collection('journey').doc(ID.J1);
  const pjpRef = (k) => db.collection('participantjourneyproduct').doc(PEXT_PJP[k]);
  const start = dayAt(-300);
  const end = { A: dayAt(PEXT_DAYS.A), B: dayAt(PEXT_DAYS.B), C: null, D: dayAt(-100) };
  const status = { A: 'ongoing', B: 'completed', C: 'completed', D: 'cancelled' };
  const meta = {
    A: { customerstatus: 'active', activejourney: ID.J1, purchasedate: start, subscriptionstart: start, subscriptionend: end.A, purchaseref: pjpRef('A') },
    B: { customerstatus: 'non active', participantmode: 'Exploration Mode', lastcompletedjourney: ID.J1, lastsubscriptionstart: start, lastsubscriptionend: end.B, lastsubscribedpurchaseref: pjpRef('B') },
    C: { customerstatus: 'non active', participantmode: 'Exploration Mode', lastcompletedjourney: ID.J1, lastsubscriptionstart: start, lastsubscriptionend: null, lastsubscribedpurchaseref: pjpRef('C') },
    D: { customerstatus: 'discontinued', participantmode: null, lastsubscribedjourney: ID.J1, lastsubscriptionstart: start, lastsubscriptionend: end.D },
  };
  const blank = {
    activejourney: null, subscriptionstart: null, subscriptionend: null, lastcompletedjourney: null, lastsubscribedjourney: null,
    lastsubscriptionstart: null, lastsubscriptionend: null, purchasedate: null, purchaseref: null, lastsubscribedpurchaseref: null,
  };
  for (const k of ['A', 'B', 'C', 'D']) {
    await db.collection('participant metadata').doc(PEXT[k]).set({
      docid: PEXT[k], profileid: PEXT[k], name: PEXT_NAME[k], email: `pext-${k.toLowerCase()}+${TESTRUNID}@example.com`,
      phonenumber: '9999000070', countrycode: '+91', participantmode: 'Discovery Mode',
      activeproduct: [], consumedproducts: [], unconsumedproducts: [], profiletags: [], remarks: [], productevent: {},
      atccount: null, atcmodel: null, ...blank, ...meta[k], ...tag,
    });
    await pjpRef(k).set({
      docid: PEXT_PJP[k], profileid: PEXT[k], journeyref: j1, journeystatus: status[k],
      purchasedate: start, subscriptionstart: start, subscriptionend: end[k], onboarded: true, ...tag,
    });
  }
}

/** A date of birth exactly `years` years and 10 days ago (clear of the birthday boundary). */
function piDob(years) {
  const d = new Date();
  d.setFullYear(d.getFullYear() - years);
  d.setDate(d.getDate() - 10);
  return d;
}

/**
 * The docs a PI case MUTATES (tags, profiletags, remarks, the saved filter). Re-set before each mutating
 * case — a precondition write only; the cases assert what the APP writes over it. Plain Dates (the admin
 * SDK stores them as Timestamps), so the spec can call this with the firestore-admin db() handle.
 */
async function resetPiMutables(db) {
  const tag = TAG(TESTRUNID);
  const tagDoc = (id, name, tagsfor) => db.collection('participant tags').doc(id).set({
    id, name, tagsfor, isActive: true, created: new Date(0), createdby: PF.admin, ...tag,
  });
  await tagDoc(PI.TAG_HELD, PI_NAME.TAG_HELD, ['live event']);
  await tagDoc(PI.TAG_KEEP, PI_NAME.TAG_KEEP, ['live event']);
  const md = db.collection('participant metadata');
  await md.doc(PI.AL).set({ profiletags: [PI.TAG_HELD], remarks: [] }, { merge: true });
  await md.doc(PI.BR).set({ profiletags: [PI.TAG_HELD] }, { merge: true });
  await md.doc(PI.CH).set({ profiletags: [PI.TAG_KEEP], remarks: [] }, { merge: true });
  // PI-22 soft-deletes this one; a full set() brings it back (drops isdeleted / deletedby / deleteddate).
  await db.collection('searchquery').doc(PI.SQ_DEL).set({
    docid: PI.SQ_DEL, label: PI_NAME.SQ_DEL, createdby: PF.admin,
    customerstatus: ['discontinued'], financialstatus: [], activejourney: [], lastcompletedjourney: [],
    activeproduct: [], profiletags: [], tier: [], registereduser: [], atccount: null,
    subscriptionstart: { start: null, end: null }, subscriptionend: { start: null, end: null },
    ...tag,
  });
  // the analytics-shaped saved filter (top-level keys, no pifilter) — what both screens read back
  await db.collection('searchquery').doc(PI.SQ).set({
    docid: PI.SQ, label: PI_NAME.SQ, createdby: PF.admin,
    customerstatus: ['non active'], financialstatus: [], activejourney: [], lastcompletedjourney: [],
    activeproduct: [], profiletags: [], tier: [], registereduser: [], atccount: null,
    subscriptionstart: { start: null, end: null }, subscriptionend: { start: null, end: null },
    ...tag,
  });
}

/** Stand up the PI world (idempotent: deterministic ids, full set()). */
async function seedPiWorld(db) {
  const tag = TAG(TESTRUNID);
  const DAY = 86400e3;
  const evRef = (id) => db.collection('event collection').doc(id);
  const person = (key, fields) => db.collection('participant metadata').doc(PI[key]).set({
    docid: PI[key], profileid: PI[key], name: PI_NAME[key],
    email: `pi-${key.toLowerCase()}+${TESTRUNID}@example.com`, phonenumber: '9999000050', countrycode: '+91',
    participantmode: 'Discovery Mode', activeproduct: [], consumedproducts: [], unconsumedproducts: [],
    profiletags: [], remarks: [], productevent: {}, atccount: null, atcmodel: null,
    ...fields, ...tag,
  });
  // customerstatus / financialstatus / currentjourneyonboarded / dateofbirth are OMITTED where the table
  // above says "(missing)" — the screen maps a missing field to 'none' / null, which is what the rules read.
  // Alpha also attended EV_LATE (2 days ago, after the shared event) — so her LAST event is not the shared one
  // (PI-24). EV_LATE's name is outside PI_SEARCH, so PI-08's event search never lists it.
  await person('AL', { customerstatus: 'active', financialstatus: 'regular', productevent: { [ID.P1]: [PI.EV_OLD, PI.EV_LATE] } });
  await person('BR', {
    customerstatus: 'active', financialstatus: 'regular', currentjourneyonboarded: false, dateofbirth: piDob(30),
    productevent: { [ID.P1]: [PI.EV_NEW] }, consumedproducts: [ID.P1, ID.P1],
  });
  await person('CH', {
    customerstatus: 'non active', financialstatus: 'regular', dateofbirth: piDob(50),
    productevent: { [ID.P1]: [PI.EV_SOLO] }, consumedproducts: [ID.P1],
  });
  await person('DE', { financialstatus: 'regular' });
  await person('EC', { customerstatus: 'discontinued', unconsumedproducts: [ID.P1] });
  await person('FX', { customerstatus: 'non active', currentjourneyonboarded: true, dateofbirth: 'not-a-date' });

  // Events: two share a name (merged into one option, canonical = the newest), one stands alone. No
  // end_date, so no "upcoming events" query (e.g. /ahcrm's end_date >= now) ever picks them up.
  await evRef(PI.EV_OLD).set({ docid: PI.EV_OLD, id: PI.EV_OLD, name: PI_NAME.EV_SHARED, start_date: new Date(Date.now() - 30 * DAY), ...tag });
  await evRef(PI.EV_NEW).set({ docid: PI.EV_NEW, id: PI.EV_NEW, name: PI_NAME.EV_SHARED, start_date: new Date(Date.now() - 5 * DAY), ...tag });
  await evRef(PI.EV_SOLO).set({ docid: PI.EV_SOLO, id: PI.EV_SOLO, name: PI_NAME.EV_SOLO, start_date: new Date(Date.now() - 10 * DAY), ...tag });
  await evRef(PI.EV_LATE).set({ docid: PI.EV_LATE, id: PI.EV_LATE, name: `PILATE-${TESTRUNID} Late Event`, start_date: new Date(Date.now() - 2 * DAY), ...tag });
  // Requests carry NO productref and never status 'attended', so eventparticipationdata_to_pmd has nothing
  // to project into productevent (and the modes suite's attended-count is untouched).
  const epr = db.collection('event participation request');
  await epr.doc(PI.EPR_OK).set({ docid: PI.EPR_OK, profileid: PI.DE, eventref: evRef(PI.EV_OLD), status: 'approved', ...tag });
  await epr.doc(PI.EPR_PEND).set({ docid: PI.EPR_PEND, profileid: PI.EC, eventref: evRef(PI.EV_NEW), status: 'pending', ...tag });
  // Requested = status 'requested' (PI-23): Foxtrot on the shared OLD id. Echo's 'pending' and Delta's 'approved'
  // are the two that must stay out.
  await epr.doc(PI.EPR_REQ).set({ docid: PI.EPR_REQ, profileid: PI.FX, eventref: evRef(PI.EV_OLD), status: 'requested', ...tag });

  // Lists + a segment (the audience switcher). Segment membership = union of its member lists.
  const now = new Date();
  await db.collection('participant list').doc(PI.LIST).set({
    docid: PI.LIST, listname: PI_NAME.LIST, profilelist: [PI.AL, PI.CH], live: false, segmentid: [], createddate: now, ...tag,
  });
  await db.collection('participant list').doc(PI.LIST2).set({
    docid: PI.LIST2, listname: PI_NAME.LIST2, profilelist: [PI.EC], live: false, segmentid: [], createddate: now, ...tag,
  });
  await db.collection('segments').doc(PI.SEG).set({
    docid: PI.SEG, segmentname: PI_NAME.SEG, participantlistid: [PI.LIST, PI.LIST2], createddate: now, ...tag,
  });

  // Segment board: one live segment and one inactive one (the board never places anyone in an inactive
  // segment, so its stale saved list must not become a filter option).
  await db.collection('segmentboardconfig').doc(PI.SB_ON).set({ docid: PI.SB_ON, name: PI_NAME.SB_ON, status: 'active', displayIndex: 9001, ...tag });
  await db.collection('segmentboardconfig').doc(PI.SB_OFF).set({ docid: PI.SB_OFF, name: PI_NAME.SB_OFF, status: 'inactive', displayIndex: 9002, ...tag });
  await db.collection('segmentboardlist').doc(PI.SB_ON).set({ segmentid: PI.SB_ON, profilelist: [PI.BR, PI.DE], lastupdated: now, ...tag });
  await db.collection('segmentboardlist').doc(PI.SB_OFF).set({ segmentid: PI.SB_OFF, profilelist: [PI.AL], lastupdated: now, ...tag });

  // The second pipeline (PI-19): Watson "regular" = Alpha, Bravo, Charlie, Delta. With SQ (non active =
  // Charlie, Foxtrot): in every pipeline = Charlie only; not in every = Alpha, Bravo, Delta, Foxtrot;
  // Echo is in neither and must never appear.
  await db.collection('searchquery').doc(PI.SQ2).set({
    docid: PI.SQ2, label: PI_NAME.SQ2, createdby: PF.admin,
    customerstatus: [], financialstatus: ['regular'], activejourney: [], lastcompletedjourney: [],
    activeproduct: [], profiletags: [], tier: [], registereduser: [], atccount: null,
    subscriptionstart: { start: null, end: null }, subscriptionend: { start: null, end: null },
    ...tag,
  });

  // Product subscription world (see PSUB above).
  const dayAt = (offset) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + offset); return d; };
  for (const k of ['A', 'B', 'C', 'D']) {
    await db.collection('participant metadata').doc(PSUB[k]).set({
      docid: PSUB[k], profileid: PSUB[k], name: PSUB_NAME[k], email: `psub-${k.toLowerCase()}+${TESTRUNID}@example.com`,
      phonenumber: '9999000060', countrycode: '+91', participantmode: 'Discovery Mode', customerstatus: 'active',
      activeproduct: [], consumedproducts: [], unconsumedproducts: [], profiletags: [], remarks: [], productevent: {},
      atccount: null, atcmodel: null, ...tag,
    });
  }
  const p1 = db.collection('products').doc(ID.P1);
  const psubDoc = (id, pid, start, end, status) => db.collection('participantsproduct').doc(id).set({
    docid: id, profileid: pid, productref: p1, status, mode: 'Priority Mode', sequenceorder: 1,
    subscriptionstart: dayAt(start), subscriptionend: dayAt(end), ...tag,
  });
  await psubDoc(`${TESTRUNID}_psub_pp_a`, PSUB.A, -10, 20, 'ongoing');
  await psubDoc(`${TESTRUNID}_psub_pp_b`, PSUB.B, -10, 20, 'Cancelled');
  await psubDoc(`${TESTRUNID}_psub_pp_c`, PSUB.C, -40, -20, 'ongoing');
  await psubDoc(`${TESTRUNID}_psub_pp_d1`, PSUB.D, -8, 22, 'ongoing');
  await psubDoc(`${TESTRUNID}_psub_pp_d2`, PSUB.D, -12, 18, 'ongoing');

  // Extend subscription world (see PEXT above).
  await resetPextWorld(db);

  await resetPiMutables(db);
}

// Actors. profileids are run-prefixed; emails follow the actors.ts convention `<role>+<run>@example.com`.
const PF = {
  admin: `${TESTRUNID}_pf_admin`,
  formsdenied: `${TESTRUNID}_pf_formsdenied`,   // VPF-F03 only: the emulator rules refuse this user's forms-db reads
  p0: `${TESTRUNID}_pf_p0`,
  p1: `${TESTRUNID}_pf_p1`,
  p2: `${TESTRUNID}_pf_p2`,
  p3: `${TESTRUNID}_pf_p3`,
};
const EMAIL = {
  admin: `admin+${TESTRUNID}@example.com`,
  formsdenied: `formsdenied+${TESTRUNID}@example.com`,
  p0: `participant0+${TESTRUNID}@example.com`,
  p1: `participant1+${TESTRUNID}@example.com`,
  p2: `participant2+${TESTRUNID}@example.com`,
  p3: `participant3+${TESTRUNID}@example.com`,
};

// Stable, recognisable display names (seeded UNIQUE text the specs filter table rows by).
const NAME = {
  p0: `Profile Test User Zero ${TESTRUNID}`,
  p1: `Profile Test User One ${TESTRUNID}`,
  p2: `Profile Test User Two ${TESTRUNID}`,
  p3: `Profile Test User Three ${TESTRUNID}`,
};

function roster() {
  const mk = (key, roles, role, name) => ({
    uid: `${TESTRUNID}_u_${key}`, profileid: PF[key], email: EMAIL[key], role: role || key, roles, name,
  });
  const staff = [
    mk('admin', ['admin', 'ah', 'developer'], 'admin', `Profiles Admin ${TESTRUNID}`),
    // Same roles as admin; its token carries e2eDenyForms (set below) so ci/overlay/firestore.rules refuses its
    // firestore-forms reads — a REAL server refusal for VPF-F03's "Could not fetch forms" path, emulator only.
    mk('formsdenied', ['admin', 'ah', 'developer'], 'admin', `Profiles Forms Denied ${TESTRUNID}`),
  ];
  const participants = [
    mk('p0', ['participant'], 'participant', NAME.p0),
    mk('p1', ['participant'], 'participant', NAME.p1),
    mk('p2', ['participant'], 'participant', NAME.p2),
    mk('p3', ['participant'], 'participant', NAME.p3),
  ];
  return { staff, participants };
}

// Routes the profiles specs navigate to (each needs a dashboard route-config grant so the data-driven
// authGuard admits the seeded staff). The authGuard matches by FIRST path segment only.
const ROUTES = [
  { route: '/userprofile', label: 'User Profile' },
  { route: '/profilesummary', label: 'Profile Summary' },
  { route: '/participants-analytics', label: 'Participants Analytics' },
  { route: '/participant-form-tracker', label: 'Participant Form Tracker' },
  { route: '/view-participants-form', label: 'View Participants Form' },
  // participant-intelligence.spec.ts (PI-*). Reads participant metadata + catalog collections only;
  // `atccount` is a numeric metadata field, no ATC collection is read.
  { route: '/participant-intelligence', label: 'Participant Intelligence' },
  { route: '/app-flow-breaks', label: 'App Flow Breaks' },
  { route: '/ProfileScreen', label: 'Profile Screen' },
  // deep cases reach the evolution-summary route directly (it is normally a menu-button navigation from
  // analytics). The data-driven authGuard needs a dashboard grant or it shows "Contact Admin" and bounces.
  { route: '/participant-evolution-summary', label: 'Participant Evolution Summary' },
  // profilelist: grants RENDER + the Update Role path (users_roles, default DB) only.
  // Its deleteProfile is NOT gate-testable and must not be driven: the pre-flight guard queries hit the
  // `firestore-atc` named DB (atc_alpha), which this project never touches, plus `firestore-forms`
  // (the same multi-db emulator limitation that skips PA-13/PA-14). See journal 2026-09-02 V-03.
  // 2026-09-08 coverage pass — AppEngagement screens (PA-44..PA-46). authGuard matches the FIRST
  // path segment, so each needs its own grant.
  { route: '/communitymanager', label: 'Community Manager' },
  { route: '/atctaxonomy', label: 'ATC Taxonomy (reference-only config)' },
  { route: '/ahcrm', label: 'A&H CRM' },
  { route: '/profilelist', label: 'Profile List' },
  { route: '/participantvideoask', label: 'Participant VideoAsk' },   // PA-47 (assigned 2026-09-08)
  // segment-board.spec.ts (SGB-*): reads participant metadata / journey / products / modes, writes
  // segmentboardconfig + segmentboardlist (run-named docs only; see seed-segment-board.js).
  { route: '/segmentboard', label: 'Segment Board' },
  // my-forms.spec.ts (MFS-*, MFC-*): the spec seeds its own data, see seed-my-forms.js.
  { route: '/my-forms', label: 'My Forms', participant: true },
  { route: '/my-forms-config', label: 'My Forms settings' },
];

async function seedProfiles() {
  const admin = initAdminAuto();
  const db = admin.firestore();
  const auth = admin.auth();
  const T = admin.firestore.Timestamp;
  const tag = TAG(TESTRUNID);

  // The firestore-forms named DB (formsByClient lives here for view-participants-form + the tracker
  // tab-2 detail). Reached via the modular getFirestore(app, databaseId) accessor.
  const { getFirestore } = require('firebase-admin/firestore');
  const formsDb = getFirestore(admin.app(), 'firestore-forms');

  const { staff, participants } = roster();

  // 1) Auth chain for the custom roster (Auth users + user_data + profile_data + users_roles).
  //    Reused verbatim from the queue/appointments seeders. NOTE: this writes profile_data for EVERY
  //    actor (name = the email) — we OVERWRITE the participants' profile_data below with our friendly
  //    NAME + the fields the profile screens read (number/participantmode/customerstatus).
  await seed.seedAuthChain(db, auth, TESTRUNID, { staff, operators: [], participants });
  // setCustomUserClaims REPLACES the claims, so keep the two seedAuthChain wrote.
  await auth.setCustomUserClaims(`${TESTRUNID}_u_formsdenied`, { testrunid: TESTRUNID, role: 'admin', e2eDenyForms: true });

  // 2) Dashboard grants for THIS group's routes.
  const staffProfileIds = staff.map((s) => s.profileid);
  const allRoles = [...new Set(staff.flatMap((s) => s.roles))];
  const participantProfileIds = participants.map((p) => p.profileid);
  await seedDashboardRoutes(db, TESTRUNID, ROUTES, { staffProfileIds, allRoles, participantProfileIds });

  // --- refs / helpers ---
  const profileRef = (pf) => db.collection('profile_data').doc(pf);
  const journeyRef = (id) => db.collection('journey').doc(id);
  const productRef = (id) => db.collection('products').doc(id);
  const packageRef = (id) => db.collection('package').doc(id);
  const future = T.fromMillis(Date.now() + 90 * 86400e3);   // subscription open
  const past = T.fromMillis(Date.now() - 7 * 86400e3);       // purchase already happened
  const nowTs = () => T.now();

  // 3) REFERENCE DATA (non-ATC). journey + product + package the profile/analytics screens deref.
  await journeyRef(ID.J1).set({ id: ID.J1, docid: ID.J1, journey: `TEST Journey ${TESTRUNID}`, sequence: 1, originalfee: 1000, ...tag });
  await productRef(ID.P1).set({ id: ID.P1, docid: ID.P1, product: `TEST Product ${TESTRUNID}`, mode: 'Priority Mode', atcmodel: null, ...tag });
  await productRef(ID.P2).set({ id: ID.P2, docid: ID.P2, product: `TEST Product Two ${TESTRUNID}`, mode: 'Priority Mode', atcmodel: null, ...tag });
  await packageRef(ID.PKG1).set({ docid: ID.PKG1, package: `TEST Package ${TESTRUNID}`, ...tag });

  // 3b) ONE current event (start in the past, end in the future) so /ahcrm's app-participant-list
  //     loadEvents() (end_date >= now) yields a non-empty upcoming set → its `where('eventref','in',…)`
  //     is valid. See ID.EVT0 note. Mount+heading is all engagement-screens.spec asserts; this only
  //     removes the empty-'in' the app throws on an events-less project.
  await db.collection('event collection').doc(ID.EVT0).set({
    docid: ID.EVT0, id: ID.EVT0, event_name: `TEST Event ${TESTRUNID}`, name: `TEST Event ${TESTRUNID}`,
    start_date: past, end_date: future, ...tag,
  });

  // 3c) PARTICIPANT-VIDEOASK productref world (PA-48..PA-50). Non-ATC: arenavideoask template, one
  //     workshop, two products, three productToDeliverySequence mappings, four participantvideoask rows.
  const vaTplRef = db.collection('arenavideoask').doc(ID.VA_TPL);
  const vaWsRef = db.collection('workshopconfiguration').doc(ID.VA_WS);
  await vaTplRef.set({ docid: ID.VA_TPL, title: `TEST VA Template ${TESTRUNID}`, ...tag });
  // PA-54 Video Ask Question column. VA_TPL has NO questionurl (rows on it must show "—", the negative control);
  // QIMG = image question (a data: PNG, so nothing leaves the lane), QVID = video question (Publitio URL, stubbed
  // by the case). Only PVA_NOVA and PVA_WS move onto them — no case reads a row's template, so no count shifts.
  await db.collection('arenavideoask').doc(ID.VA_TPL_QIMG).set({ docid: ID.VA_TPL_QIMG, title: `TEST VA Image Q ${TESTRUNID}`,
    questiontype: 'image', questionurl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', ...tag });
  await db.collection('arenavideoask').doc(ID.VA_TPL_QVID).set({ docid: ID.VA_TPL_QVID, title: `TEST VA Video Q ${TESTRUNID}`,
    questiontype: 'video', questionurl: `https://media.publit.io/file/VideoAsk/E2EQ${TESTRUNID}.mp4`, ...tag });
  await vaWsRef.set({ docid: ID.VA_WS, detailpage: { title: `TEST VA Workshop ${TESTRUNID}` }, ...tag });
  await productRef(ID.P_VA).set({ id: ID.P_VA, docid: ID.P_VA, product: `TEST VA Product ${TESTRUNID}`, mode: 'Priority Mode', atcmodel: null, ...tag });
  await productRef(ID.P_NOVA).set({ id: ID.P_NOVA, docid: ID.P_NOVA, product: `TEST NoVA Product ${TESTRUNID}`, mode: 'Priority Mode', atcmodel: null, ...tag });
  const pds = db.collection('productToDeliverySequence');
  await pds.doc(ID.PDS_VA).set({
    product: productRef(ID.P_VA),
    deliveryoptions: [{ deliverytype: 'Standard Delivery', deliverysequence: [
      { activity: db.collection('appointmenttype').doc(`${TESTRUNID}_APPT`), label: 'Appointment', description: null },
      { activity: vaTplRef, label: 'Video Ask', description: null },
    ] }],
    ...tag,
  });
  await pds.doc(ID.PDS_NOVA).set({
    product: productRef(ID.P_NOVA),
    deliveryoptions: [{ deliverytype: 'Standard Delivery', deliverysequence: [
      { activity: db.collection('appointmenttype').doc(`${TESTRUNID}_APPT`), label: 'Appointment', description: null },
    ] }],
    ...tag,
  });
  await pds.doc(ID.PDS_EMPTY).set({ product: productRef(ID.P1), deliveryoptions: [{ deliverytype: 'Standard Delivery' }], ...tag });
  const pva = (id, refs, minutesAgo) => db.collection('participantvideoask').doc(id).set({
    docid: id, profileid: PF.p0, videoaskid: ID.VA_TPL, fileurl: null, tags: [], addtohighlights: false,
    uploaded: T.fromMillis(Date.now() - minutesAgo * 60e3), ...refs, ...tag,
  });
  await pva(ID.PVA_PROD, { productref: productRef(ID.P_VA) }, 1);
  await pva(ID.PVA_BOTH, { workshopref: vaWsRef, productref: productRef(ID.P_VA) }, 2);
  await pva(ID.PVA_WS, { workshopref: vaWsRef, videoaskid: ID.VA_TPL_QVID }, 3);
  await pva(ID.PVA_NOVA, { productref: productRef(ID.P_NOVA), videoaskid: ID.VA_TPL_QIMG }, 4);
  // Signed-URL migration (M-5, PA-51): fileurl is now a Storage PATH and screens play only hls.id.
  // No product/workshop refs, so the PA-48..PA-50 filter counts are unchanged.
  await pva(ID.PVA_HLS, {
    fileurl: `videoask/videoask/e2e_${TESTRUNID}_hls.mp4`,
    hls: { id: `E2EHLS${TESTRUNID}`, url_stream: `https://media.publit.io/file/VideoAsk/E2EHLS${TESTRUNID}.mp4` },
    convertedtohls: true,
  }, 5);
  // No fileurl on purpose for the two rows below: the real videoAskHLS trigger runs in the emulator and
  // converts any row CREATED with a fileurl and no hls (it would flip them to inprogress/failed while the
  // spec looks). With fileurl null the trigger decides 'no-fileurl' and leaves the seeded status alone.
  // PVA_HLS above carries the Storage path, so PA-51 still proves a path is never a video source.
  await pva(ID.PVA_NOHLS, {}, 6);
  await pva(ID.PVA_FAILED, { hlsstatus: 'failed', hlserror: `E2E forced failure ${TESTRUNID}` }, 7);

  // 4) PARTICIPANT PROFILES — overwrite the auth-chain profile_data with the fields the screens read.
  //    profile_data drives the CF profiledata_to_participantmetadata; the screens render the resulting
  //    `participant metadata` (userprofile.userData / profile-summary / analytics row). We seed BOTH:
  //      • profile_data (CF source of truth + form-tracker name dropdown + app-flow-breaks join)
  //      • participant metadata (what userprofile/profile-summary/analytics actually RENDER) so the
  //        render-only specs do not race the CF. profileid is BOTH the doc id and the `profileid` field
  //        (recon risk #2 — userprofile updateCustomerStatus targets metadata.doc(userData['profileid'])).
  const seedProfile = async (key, opts = {}) => {
    const pf = PF[key];
    // profile_data: merge so the auth-chain role_ref/user_ref survive (login + getRoles need them).
    await profileRef(pf).set({
      docid: pf, profileid: pf, name: NAME[key], email: EMAIL[key].toLowerCase(),
      number: opts.number || '9999000001', countrycode: '+91',
      participantmode: opts.participantmode || 'Discovery Mode', address: 'Test Address', ...tag,
    }, { merge: true });
    // participant metadata: the denormalised doc the dashboards render (keyed by profileid).
    await db.collection('participant metadata').doc(pf).set({
      docid: pf, profileid: pf, name: NAME[key], email: EMAIL[key].toLowerCase(),
      phonenumber: opts.number || '9999000001', countrycode: '+91',
      participantmode: opts.participantmode || 'Discovery Mode',
      customerstatus: opts.customerstatus ?? 'active',
      financialstatus: opts.financialstatus ?? 'paid',
      activejourney: opts.activejourney ?? null,
      activeproduct: opts.activeproduct ?? [],
      consumedproducts: [], unconsumedproducts: [],
      atccount: null, atcmodel: null, // display-only columns — null so ATC branches stay dead
      ...tag,
    });
  };
  // p0 = active (the journey/customer-status workhorse); p1/p2 = active (analytics filter majority);
  // p3 = "non active" (so the customerstatus filter has a distinguishable minority).
  await seedProfile('p0', { customerstatus: 'active', activejourney: ID.J1, activeproduct: [ID.P1] });
  await seedProfile('p1', { customerstatus: 'active' });
  await seedProfile('p2', { customerstatus: 'active' });
  await seedProfile('p3', { customerstatus: 'non active', participantmode: 'Exploration Mode' });

  // 5) JOURNEY + PRODUCT for p0 — the CF inputs (journey_to_pmd / productsdata_to_pmd) AND the
  //    userprofile Journey-tab render. ONE journey doc only (the CF's "active" path requires exactly
  //    one ongoing journey, 0 cancelled, 0 completed — participantmetadata.js:348).
  await db.collection('participantjourneyproduct').doc(ID.PJP0).set({
    docid: ID.PJP0, profileid: PF.p0, journeyref: journeyRef(ID.J1), journeystatus: 'ongoing',
    purchasedate: past, subscriptionstart: past, subscriptionend: future, onboarded: false, ...tag,
  });
  await db.collection('participantsproduct').doc(ID.PP0).set({
    docid: ID.PP0, profileid: PF.p0, productref: productRef(ID.P1), packageref: packageRef(ID.PKG1),
    status: 'ongoing', mode: 'Priority Mode', sequenceorder: 1, ...tag,
  });

  // 6) ask AH submission (participant-form-tracker tab 0 — read from the DEFAULT db, orderBy created
  //    desc). name + askah render in the merged/individual overlay; the row's Name column joins
  //    profile_data by profileid.
  await db.collection('ask AH').doc(ID.ASK0).set({
    docid: ID.ASK0, profileid: PF.p0, name: NAME.p0, askah: `TEST ask question ${TESTRUNID}`,
    installationaskah: null, created: nowTs(), ...tag,
  });
  // A SECOND ask AH for p1 so the participant-select filter (where profileid==selected) has something to
  // narrow AWAY: filtering to p0 must show p0's row and HIDE p1's row (the app's where-clause at work).
  await db.collection('ask AH').doc(ID.ASK1).set({
    docid: ID.ASK1, profileid: PF.p1, name: NAME.p1, askah: `TEST ask question one ${TESTRUNID}`,
    installationaskah: null, created: nowTs(), ...tag,
  });

  // 6b) love letter submission (participant-form-tracker tab 1 — read from the DEFAULT db, orderBy
  //     created desc). The Name column joins profile_data by profileid; loveletter is the content field.
  await db.collection('love letter').doc(ID.LL0).set({
    docid: ID.LL0, profileid: PF.p0, name: NAME.p0, loveletter: `TEST love letter ${TESTRUNID}`,
    created: nowTs(), ...tag,
  });

  // 7) formsByClient (FORMS DB) — one uP! Life Report submission within the last-30d window
  //    (view-participants-form default range; date > now-30d). formid == the tab-2 filter id so the
  //    form-tracker tab 2 surfaces it too. queueref/workshopref null (no cross-DB deref).
  await formsDb.collection('formsByClient').doc(ID.FBC0).set({
    docid: ID.FBC0, profileid: PF.p0, formid: UP_LIFE_REPORT_FORMID,
    formname: `TEST Life Report ${TESTRUNID}`, date: nowTs(), created: nowTs(),
    queueref: null, workshopref: null, liked: false, flag: false, opportunity: false,
    formarray: [{ fieldname: 'Notes', type: 'text', value: 'seeded answer' }], ...tag,
  });

  // 8) appflowbreaks rows (app-flow-breaks viewer — orderBy date desc; type chips derived from the set).
  //    AFB0 = type 'navigation'; AFB1 = a DIFFERENT type ('playback') so the type-chip FILTER has two
  //    classes to switch between (clicking the 'playback' chip must hide the 'navigation'-only card).
  await db.collection('appflowbreaks').doc(ID.AFB0).set({
    docid: ID.AFB0, profileid: PF.p0, date: nowTs(), log: ['step1', 'step2'],
    note: `TEST flow break ${TESTRUNID}`, type: 'navigation', ...tag,
  });
  await db.collection('appflowbreaks').doc(ID.AFB1).set({
    docid: ID.AFB1, profileid: PF.p1, date: nowTs(), log: ['stepA'],
    note: `TEST playback break ${TESTRUNID}`, type: 'playback', ...tag,
  });

  // 9) CF-only profile for the metadata-sync assertion (PA-CF-01). profile_data with an ORIGINAL name;
  //    the spec mutates name -> a NEW value and asserts the CF wrote it through to participant metadata.
  //    No participant metadata seeded here (the CF creates/merges it). number present so the CF's change
  //    guard has prior values; name unique per run so the change actually fires (recon gotcha #8).
  await profileRef(ID.CFPF).set({
    docid: ID.CFPF, profileid: ID.CFPF, name: `CF Origin Name ${TESTRUNID}`,
    email: `cfprofile+${TESTRUNID}@example.com`, number: '9999000099', countrycode: '+91',
    participantmode: 'Discovery Mode', ...tag,
  });

  // 10) PRODUCT-CF profile (PA-CF-04/05): a dedicated profile whose participantsproduct we drive through
  //     statuses to assert productsdata_to_pmd projections — completed -> consumedproducts[], and the
  //     productcount map (one product seeded twice across two rows). participant metadata MUST exist for
  //     the CF (it aborts with "no profile exist" otherwise — participantmetadata.js:514). The product
  //     row (PPCF) starts ONGOING so the test's flip to 'completed' is a real status change the CF reacts
  //     to (participantmetadata.js:495). atccount/atcmodel null (ATC branches dead).
  await profileRef(ID.PRODPF).set({
    docid: ID.PRODPF, profileid: ID.PRODPF, name: `Product CF Profile ${TESTRUNID}`,
    email: `prodprofile+${TESTRUNID}@example.com`, number: '9999000077', countrycode: '+91',
    participantmode: 'Discovery Mode', ...tag,
  });
  await db.collection('participant metadata').doc(ID.PRODPF).set({
    docid: ID.PRODPF, profileid: ID.PRODPF, name: `Product CF Profile ${TESTRUNID}`,
    email: `prodprofile+${TESTRUNID}@example.com`, customerstatus: 'active',
    activeproduct: [], consumedproducts: [], unconsumedproducts: [], productcount: {},
    atccount: null, atcmodel: null, ...tag,
  });
  await db.collection('participantsproduct').doc(ID.PPCF).set({
    docid: ID.PPCF, profileid: ID.PRODPF, productref: productRef(ID.P1), packageref: packageRef(ID.PKG1),
    status: 'ongoing', mode: 'Priority Mode', sequenceorder: 1, ...tag,
  });

  // 10) LISTS / SEGMENTS / TAGS / interim-crossover for the dialog suites (PA-20..PA-43).
  //     queueChain defaults FALSE so this seeder writes NOTHING into the queue suite collections;
  //     LIST_B is made live via the list's own live:true flag instead (the second of the two
  //     independent live paths in getMergeConflicts). See seed-lists-segments-tags.js.
  //
  // THIS CALL USED TO SIT *AFTER* THE `return` BELOW — i.e. it was unreachable dead code, and the
  // collections it writes (`participant list`, `segments`, `participant tags`, …) were never created.
  // Every spec that depends on them failed: PA-33..PA-37 died in <1s in their beforeEach, where
  // resetLists() calls .update() on `participant list/<LIST_A>` and Firestore answers
  // "5 NOT_FOUND: no entity to update", and PA-39..PA-43 (tags) the same way. 13 failures, one
  // misplaced statement. The seeder's own WIRING notes (seed-lists-segments-tags.js:284-297) say this
  // goes "at the END of seedProfiles(), after step 9" — it does now, but BEFORE the return.
  await seedListsSegmentsTags(db, tag, PF);
  // 11) /segmentboard world (SGB-*): run-named participants with negative controls + a manual segment.
  await seedSegmentBoard(db, tag, ID.J1);

  // 10b) PARTICIPANT INTELLIGENCE world (participant-intelligence.spec.ts) — see the PI block at the top.
  await seedPiWorld(db);

  // 11) STARLABS ROLES — the role vocabulary /profilelist renders, and PA-20's precondition.
  //
  //     profilelist builds its role checkboxes from `roleList`, which it fills from the SINGLE fixed-id
  //     document `starlabs roles/roles`:
  //         getDoc(doc(firestoreDefault, 'starlabs roles', 'roles'))
  //           -> roleList = [...role.data()["name"], { productowner: atcmodelList }]   (component.ts:156-161)
  //     If that document does not exist, `role.exists()` is false, roleList stays [] and the expanded
  //     row renders ZERO checkboxes — verified in the live DOM, where .checkboxrow was present but its
  //     *ngFor showed `ng-reflect-ng-for-of: ""`. The "Update Role" button still renders (it sits outside
  //     that *ngIf), so the screen looks fine and simply cannot change a role. No other suite seeds this.
  //
  //     `rolemanager` and `developer` are filtered out of the list unless the viewer has developerAccess
  //     (component.ts:159), so plain roles are what a normal admin can actually tick.
  //
  //     ATC NOTE: the same code path reads the `atc model` collection for the productowner sub-list. That
  //     is reference-only config and explicitly allowed (CLAUDE.md); we do NOT seed or write it, and
  //     nothing here touches any atc_* data collection.
  await db.collection('starlabs roles').doc('roles').set({
    docid: 'roles',
    // `pltester` exists only for the /profilelist role filter (PL-RF-*): one holder (p2), so the filter's
    // result is run-owned and cannot be moved by other suites' admins/ahs.
    name: ['admin', 'ah', 'mentor', 'floor', 'eventcoordinator', 'pltester'],
    ...tag,
  });
  // p2 alone holds `pltester` (PL-RF-01: the filter keeps p2; p3, a plain participant, is the negative).
  // Written on the doc p2's role_ref points at: the shared auth chain gives every PARTICIPANT exactly
  // {participant:true} and ignores roster roles, so the flag cannot ride in through roster().
  const p2RoleRef = (await profileRef(PF.p2).get()).get('role_ref');
  if (!p2RoleRef) throw new Error('seed-profiles: profile_data/' + PF.p2 + ' has no role_ref — auth chain did not run');
  await p2RoleRef.update({ pltester: true });

  // Bulk Add Products History-tab world (bap-*). Result docs are written as the CF leaves
  // them (retry:false, processing:false) so the History tab renders finished jobs. The DONE
  // job has failures:[] (Retry hidden); the FAIL job has one failure (Retry shown).
  // Lean job docs: success holds profileids only, failures hold {profileid, reason}. The History UI
  // resolves participant + creator metadata at display time from `participant metadata`.
  const bpjBase = {
    batchId: ID.BPJ_BATCH,
    createdat: new Date(),
    createdby: PF.admin,
    productref: ID.P1,
    packageref: ID.PKG1,
    minimumpayment: 100,
    profiles: [],
    retry: false,
    processing: false,
    claimedAt: null,
    totalcount: 1,
  };
  await db.collection('bulkProductJobs').doc(ID.BPJ_DONE).set({
    ...bpjBase,
    docid: ID.BPJ_DONE,
    description: 'seeded done job for history tab',
    success: [PF.p0],
    failures: [],
    ...tag,
  });
  await db.collection('bulkProductJobs').doc(ID.BPJ_FAIL).set({
    ...bpjBase,
    docid: ID.BPJ_FAIL,
    description: 'seeded failing job for history tab',
    success: [],
    failures: [{ profileid: PF.p0, reason: 'no-journey' }],
    ...tag,
  });

  return {
    TESTRUNID, ID, PF, EMAIL, NAME, UP_LIFE_REPORT_FORMID,
    counts: {
      profiles: participants.length, journeys: 1, products: 2, askAH: 2, loveLetter: 1,
      formsByClient: 1, appflowbreaks: 2, productCfProducts: 1,
      listsSegmentsTags: SEEDED_LISTS.length, piParticipants: 6,
    },
  };
}

// Collections this seed writes (for teardown). formsByClient lives in the forms DB — swept separately.
const SEEDED = [
  'journey', 'products', 'package', 'event collection', 'bulkProductJobs',
  'profile_data', 'participant metadata', 'participantjourneyproduct', 'participantsproduct',
  'ask AH', 'love letter', 'appflowbreaks',
  // auth-chain + dashboard (shared shape; testrunid-scoped so other runs are untouched)
  'user_data', 'users_roles', 'dashboard',
  // PA-20 precondition: the role vocabulary /profilelist renders (fixed-id doc, run-tagged).
  'starlabs roles',
  // Third of the three WIRING edits in seed-lists-segments-tags.js:284-297, which had never been applied
  // (the seeder's own docs call for `const SEEDED = [ ...existing..., ...SEEDED_LISTS ]`). Without it the
  // lists/segments/tags docs are written but NEVER swept, so a re-run would inherit the previous run's
  // list membership — exactly the stale-precondition class that PA-33..PA-37 assert against.
  ...SEEDED_LISTS,
  // segment-board world (seeded docs carry testrunid; app-written segment docs are removed by name below)
  ...SEEDED_SEGMENT_BOARD,
  // participant-intelligence.spec.ts (PI world). 'event collection', 'participant metadata', 'participant
  // list', 'segments' and 'participant tags' are already listed above.
  'event participation request', 'searchquery', 'segmentboardconfig', 'segmentboardlist',
  // PI-25: the extend log copies the participantjourneyproduct doc it extends — testrunid included.
  'subscription extend log',
  // participant-videoask productref world (PA-48..PA-50). 'products' is already listed above.
  'arenavideoask', 'workshopconfiguration', 'productToDeliverySequence', 'participantvideoask',
];
const SEEDED_FORMS_DB = ['formsByClient'];

async function teardownProfiles() {
  const admin = initAdminAuto();
  const db = admin.firestore();
  await cleanupSpecSegments(db);   // the segments the SGB spec created through the app (no testrunid)
  let n = await seed.teardownCollections(db, SEEDED, TESTRUNID);
  n += await require('./seed-my-forms').removeMyForms();   // leftovers of an interrupted my-forms.spec.ts
  // Forms DB sweep (named-DB handle).
  const { getFirestore } = require('firebase-admin/firestore');
  const formsDb = getFirestore(admin.app(), 'firestore-forms');
  for (const col of SEEDED_FORMS_DB) {
    const snap = await formsDb.collection(col).where('testrunid', '==', TESTRUNID).get();
    const batch = formsDb.batch();
    snap.docs.forEach((d) => batch.delete(d.ref));
    if (snap.size) { await batch.commit(); n += snap.size; }
  }
  // Also delete the participant metadata the CF may have created for the CF-only profile.
  await db.collection('participant metadata').doc(ID.CFPF).delete().catch(() => {});
  // Delete the Auth users (emails carry the run id).
  const auth = admin.auth();
  for (const key of Object.keys(PF)) {
    await auth.deleteUser(`${TESTRUNID}_u_${key}`).catch(() => {});
  }
  return n;
}

module.exports = { TESTRUNID, ID, LIST_IDS, SB_IDS, PF, EMAIL, NAME, ROUTES, SEEDED, UP_LIFE_REPORT_FORMID, PI, PI_NAME, PI_SEARCH, PSUB, PSUB_NAME, PSUB_SEARCH, PEXT, PEXT_NAME, PEXT_SEARCH, PEXT_PJP, PEXT_DAYS, resetPiMutables, resetPextWorld, seedProfiles, teardownProfiles };

if (require.main === module) {
  const mode = process.argv[2];
  (async () => {
    if (mode === '--seed') { const r = await seedProfiles(); console.log('[seed-profiles] seeded', JSON.stringify(r.counts), 'run=', r.TESTRUNID); }
    else if (mode === '--teardown') { const n = await teardownProfiles(); console.log('[seed-profiles] torn down', n, 'docs for run', TESTRUNID); }
    else { console.log('usage: seed-profiles.js --seed | --teardown'); process.exit(1); }
    process.exit(0);
  })().catch((e) => { console.error('FAILED:', e.message || e); process.exit(1); });
}
