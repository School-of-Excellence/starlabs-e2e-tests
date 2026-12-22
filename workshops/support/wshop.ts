// wshop.ts — actors, login, and the per-test external/prod stub installer for the Workshops suite.
//
// Reuses the queue suite's real-login form helper (actors.ts loginAs), external stubs (Zoom/FCM/
// Wati/email/OpenVidu), and the prod-endpoint firewall (e2e/_shared/prod-firewall) so no workshop
// screen can hit a real production Cloud Function (workshopprogressmessage / sendBatchEmail prod URLs)
// or open a real Zoom window. NOTE: on the test project getCloudFunctionUrl() returns '' for
// workshopprogressmessage (the project isn't in its URL map, workshop-dashboard.component.ts:481), so
// the comms HTTP path is inert here regardless — the firewall is belt-and-suspenders.
import { Page, Locator } from '@playwright/test';
import { loginAs } from '../../queue/support/actors';
import { installAllExternalStubs } from '../../queue/stubs';
import { installProdFirewall } from '../../_shared/prod-firewall';

const RUN = process.env.WSHOP_RUNID || 'wshop';
export const PASSWORD = 'Test!1234';

/** Seeded product-page products (seed-workshops.js Product Page doc). The product-page screen renders
 *  one row per entry — the deep case asserts the app drew exactly these names from the doc it read. */
export const wsProductNames = [
  `WS Product Alpha ${RUN}`,
  `WS Product Bravo ${RUN}`,
];

/** Seeded workshop actors (seed-workshops.js roster). */
export const wsActors = {
  admin: `admin+${RUN}@example.com`,        // roles {admin, ah} — super-role (list/config/dashboard)
  mover: `mover+${RUN}@example.com`,        // profileid is the hardcoded move-next id (WS-12)
  limited: `limited+${RUN}@example.com`,    // same roles/routes as admin — only Dashboard Access differs
  participant0: `participant0+${RUN}@example.com`,
  participant1: `participant1+${RUN}@example.com`,
  participant2: `participant2+${RUN}@example.com`,
};

/**
 * `participant metadata`.name / .email are NOT ours to choose — they are CF-OWNED. The deployed trigger
 * profiledata_to_participantmetadata (starlabs-cloud-function/functions/components/participantmetadata.js)
 * fires on every profile_data write and merge-sets {name, email, countrycode, phonenumber} :=
 * profile_data.{name, email, countrycode, number}, and seedAuthChain sets profile_data.name = the actor's
 * EMAIL. That CF write is async and lands seconds AFTER seed-workshops.js (which wrote "WS Alpha <run>" until
 * 2026-12-17; it now writes these same names, so the late CF write changes nothing a test can see). Before that the
 * dashboard and the Communication dialog render the EMAIL as the name (observed in CI 2026-09-15: the card
 * read "participant0+wshop@example.com"). These are the names a spec can rely on; call
 * alignWorkshopMetadataNames() first so the precondition holds in BOTH orders (same approach as evomap's
 * evoMetaNames — see evomap/support/evomap.ts). Phone (9999900000) and country code (+91) are identical on
 * both sides, and new_user_data people have no profile_data, so their seeded names ("NU Alpha <run>") stand.
 */
export const wsMetaNames = {
  p0: wsActors.participant0,
  p1: wsActors.participant1,
  p2: wsActors.participant2,
  // The staff actors have profile_data too, so the same CF rewrites THEIR metadata name to their email.
  // The Dashboard Access pickers list people from `participant metadata`, so these are the labels those
  // pickers actually render.
  admin: wsActors.admin,
  mover: wsActors.mover,
  limited: wsActors.limited,
};

/**
 * PRECONDITION write only: put the CF's terminal name/email onto p0/p1/p2's `participant metadata` so a
 * spec sees the same values whether the CF landed before or after the seed. {merge:true} keeps the seeded
 * customerstatus / activejourney / phone fields the specs also assert on.
 */
export async function alignWorkshopMetadataNames(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const pairs: [string, string][] = [
    [wsProfileIds.p0, wsMetaNames.p0], [wsProfileIds.p1, wsMetaNames.p1], [wsProfileIds.p2, wsMetaNames.p2],
    [wsProfileIds.admin, wsMetaNames.admin], [wsProfileIds.mover, wsMetaNames.mover],
    [wsProfileIds.limited, wsMetaNames.limited],
  ];
  for (const [pf, email] of pairs) {
    await db.collection('participant metadata').doc(pf).set({ name: email, email: email.toLowerCase() }, { merge: true });
  }
}

/**
 * Waits until the name CF (see wsMetaNames) has handled every profile_data write made so far. The emulator runs the
 * functions one at a time and in order, so the copy of a throwaway profile arrives after all the earlier ones.
 */
export async function nameFunctionCaughtUp(ms = 60_000): Promise<void> {
  const db = seed.initAdmin().firestore();
  const id = `${RUN}_caughtup_${Date.now()}`;
  const profile = db.collection('profile_data').doc(id);
  const copy = db.collection('participant metadata').doc(id);
  await profile.set({ profileid: id, name: id, email: `${id}@example.com`, number: '9999900000', countrycode: '+91', testrunid: RUN });
  for (const end = Date.now() + ms; !(await copy.get()).exists;) {
    if (Date.now() > end) { console.warn(`Error: the profile_data → participant metadata function did not answer within ${ms / 1000}s`); break; }
    await new Promise(r => setTimeout(r, 200));
  }
  await Promise.all([profile.delete(), copy.delete()]);
}

/** Seeded profileids (for asserting app-written refs / progress rows). */
export const wsProfileIds = {
  admin: `${RUN}_pf_admin`,
  mover: '3LVxKXuyxldYoRDEpx5s', // == seed-workshops MOVER_PID (a plain opaque id since 2026-09-23)
  limited: `${RUN}_pf_limited`,
  p0: `${RUN}_pf_p0`,
  p1: `${RUN}_pf_p1`,
  p2: `${RUN}_pf_p2`,
};

/** Seeded doc ids the specs assert against (mirror seed-workshops.js ID). */
export const wsIds = {
  W_INACTIVE: `${RUN}_W_inactive`,
  W_ACTIVE: `${RUN}_W_active`,
  W_DASH: `${RUN}_W_dash`,
  ENR_A: `${RUN}_enr_a`,
  ENR_B: `${RUN}_enr_b`,
  PW_A: `${RUN}_pw_a`,
  PW_B: `${RUN}_pw_b`,
};

// =================================================================================================
// 2026-09-04 addendum — the nine previously-uncovered routes (WS-16..WS-33).
// Recon: e2e/recon-allcomp/workshops.md "Addendum — 2026-09-04".
// Ids and display names MIRROR seed-workshops.js; specs import from here so no spec ever hardcodes a
// seeded string (one place to change when the seed changes).
// =================================================================================================

/** Seeded doc ids for the addendum routes (mirror seed-workshops.js ID). */
export const wsAddIds = {
  EW_KEEP: `${RUN}_ew_keep`,
  EW_DEL: `${RUN}_ew_del`,
  HW_CS1: `${RUN}_hw_cs1`,
  HW_CS2: `${RUN}_hw_cs2`,
  HW_CS_NOORDER: `${RUN}_hw_cs3`,
  HW_ADS: `${RUN}_hw_ads`,
  HS_A: `${RUN}_hs_a`,
  EP_HS: `${RUN}_ep_hs`,
  JRN_AUD: `${RUN}_jrn_aud`,
  TIER_AUD: `${RUN}_tier_aud`,
  NUT_SEGMENT: `${RUN}_nut_seg`,
  NUT_CAL_A: `${RUN}_nut_cal_a`,
  NUT_CAL_B: `${RUN}_nut_cal_b`,
  NUT_LOC: `${RUN}_nut_loc`,
  NU_A: `${RUN}_nu_a`,
  NU_B: `${RUN}_nu_b`,
  NU_C: `${RUN}_nu_c`,
  CLASSIFY_DOC: 'eiflixdiscoverpage',
  EVT_BIG: `${RUN}_evt_big`,
  EVT_NONBIG: `${RUN}_evt_nonbig`,
  JRN_BIG: `${RUN}_jrn_big`,
  BEM: `${RUN}_evt_big`,   // == EVT_BIG — the bigeventmentor doc is keyed BY THE EVENT ID (ts:201,289)
  DF_A: `${RUN}_df_a`,
  CAMP_LIVE: `${RUN}_camp_live`,
  CAMP_SCHED: `${RUN}_camp_sched`,
  CAMP_ENDED: `${RUN}_camp_ended`,
  CAL_SINGLE: `${RUN}_cal_single`,
  CAL_SPAN: `${RUN}_cal_span`,
  CAL_DELETED: `${RUN}_cal_deleted`,
};

/** The five stacked calendar-event ids (one day, > MAX_CHIPS) — WS-33. */
export const wsCalStackIds = [1, 2, 3, 4, 5].map((n) => `${RUN}_cal_stack${n}`);

/** Seeded display strings the specs locate by. Kept next to the ids so both move together. */
export const wsAddNames = {
  ewKeep: `Legacy Keep ${RUN}`,
  ewDel: `Legacy Delete ${RUN}`,
  hwFirst: `HC First ${RUN}`,
  hwSecond: `HC Second ${RUN}`,
  hwUnordered: `HC Unordered ${RUN}`,
  hwAds: `HC AdOnly ${RUN}`,          // widgettype:'ads' — NEGATIVE CONTROL, must NOT show in tab 1
  hsSeries: `HC Series ${RUN}`,
  segment: `WS Segment ${RUN}`,
  calTypeA: `WS CalType A ${RUN}`,
  calTypeB: `WS CalType B ${RUN}`,
  venue: `WS Venue ${RUN}`,
  nuAlpha: `NU Alpha ${RUN}`,         // created -1d → newest
  nuBravo: `NU Bravo ${RUN}`,         // created -2d
  nuCharlie: `NU Charlie ${RUN}`,     // created -3d, UNTAGGED — NEGATIVE CONTROL for the tag filter
  classifySentinel: `SENTINEL ${RUN}`,   // NOT an allFields key → never in the save payload (WS-25)
  classifyText: `WS Orientation ${RUN}`,  // the `orientationbuttonname` text field (WS-24 read / WS-25 overwrite)
  evtBig: `BIG Event ${RUN}`,
  evtNonBig: `NonBIG Event ${RUN}`,   // NEGATIVE CONTROL — must NOT be offered by the B!G-only picker
  deliveryForm: `WS Form ${RUN}`,
  campLive: `Camp Live ${RUN}`,
  campSched: `Camp Sched ${RUN}`,
  campEnded: `Camp Ended ${RUN}`,
  calSingle: `Cal Single ${RUN}`,
  calSpan: `Cal Span ${RUN}`,
  calDeleted: `Cal Deleted ${RUN}`,   // deleted:true — NEGATIVE CONTROL, must never render
  /** The 5 stacked one-day events. All share a start date, so the app's (startdate, title) chip sort
   *  (wccalendar.component.ts:322-325) makes #1 reliably one of the 3 VISIBLE chips — a stable anchor
   *  for locating the overflow day cell in WS-33. */
  calStack: (n: number) => `Cal Stack ${n} ${RUN}`,
};

/** Day offsets the calendar seed used (specs need them to find the right day cell). */
export const wsCalOffsets = { single: 3, spanStart: 5, spanEnd: 7, stack: 10 };

/**
 * Re-create the WS-17 hard-delete target (`eiflix workshop/EW_DEL`) so the delete case is re-runnable.
 * PRECONDITION write only — WS-17 asserts the doc is GONE after the app's deleteDoc, never that this
 * write landed. All three Timestamps are mandatory: view-workshop.component.html:22/27/32 calls
 * .toDate() with no null guard, so a partial doc throws on render.
 */
export async function resetEiflixWorkshopDeleteTarget(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const T = admin.firestore.Timestamp;
  const at = (d: number) => { const x = new Date(); x.setDate(x.getDate() + d); x.setHours(9, 0, 0, 0); return T.fromDate(x); };
  await db.collection('eiflix workshop').doc(wsAddIds.EW_DEL).set({
    docid: wsAddIds.EW_DEL, title: wsAddNames.ewDel, description: `seeded legacy eiflix workshop ${wsAddNames.ewDel}`,
    startdate: at(3), enddate: at(10), lastregistrationdate: at(1), testrunid: RUN, _testdata: true,
  });
}

/**
 * Re-create the WS-20 delete target (`eiflixhomewidgets/HW_ADS`). This doc is ALSO the WS-18 negative
 * control, so the read case must run against a present doc — call this before WS-18 as well if the
 * suite order ever changes. PRECONDITION write only.
 */
export async function resetHomeWidgetAds(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  await db.collection('eiflixhomewidgets').doc(wsAddIds.HW_ADS).set({
    docid: wsAddIds.HW_ADS, widgettype: 'ads', order: 1, head: 'AD', headright: 'NEW',
    title: wsAddNames.hwAds, subtitle: 'seeded ad', description: 'ads-tab only',
    footer: 'footer', buttonname: 'Go', navigationlink: 'https://example.com/ad', show: true,
    testrunid: RUN, _testdata: true,
  });
}

/**
 * Clear NU_C's tags so WS-23 starts from the KNOWN "untagged" precondition and the assertion is on the
 * tag array the APP wrote. PRECONDITION write only.
 */
export async function resetNewUserTags(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  await db.collection('new_user_data').doc(wsAddIds.NU_C).set({ tags: [] }, { merge: true });
}

/**
 * Restore the classify sentinel + clear the field WS-25 types into, so the merge-safety assertion is
 * re-runnable. The SENTINEL is the whole point: WS-25 proves the app's setDoc(merge:true) (ts:1196) did
 * not clobber a field the UI never touched. PRECONDITION write only.
 */
export async function resetClassifySentinel(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  await db.collection('classify').doc(wsAddIds.CLASSIFY_DOC).set({
    docid: wsAddIds.CLASSIFY_DOC,
    wsSentinel: wsAddNames.classifySentinel,
    orientationbuttonname: wsAddNames.classifyText,
    testrunid: RUN, _testdata: true,
  }, { merge: true });
}

/**
 * Reset the bigeventmentor buckets: p0 in `registered`, `reached` empty. WS-29 drives the real move and
 * asserts the app wrote BOTH sides (p0 added to reached AND removed from registered).
 * PRECONDITION write only.
 */
export async function resetBigEventMentorBuckets(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  await db.collection('bigeventmentor').doc(wsAddIds.BEM).set({
    reached: [], registered: [wsProfileIds.p0], notregistered: [], noteligible: [],
  }, { merge: true });
}

/** Install the prod firewall + all external stubs. Call in beforeEach BEFORE navigating. */
export async function installWshopStubs(page: Page): Promise<void> {
  await installProdFirewall(page);
  installAllExternalStubs(page);
}

/**
 * Like installWshopStubs, but returns the live array of PRODUCTION endpoint URLs the firewall blocked.
 * Used by the comms-safety case (WS-09/WS-14): after driving the workshop comms path, the array must
 * stay empty for any *production* CF host (no real Wati/Postmark/sendBatchEmail escaped). The array is
 * mutated in place as requests are intercepted, so read it AFTER the action.
 */
export async function installWshopStubsCapturingProdBlocks(page: Page): Promise<string[]> {
  const blocked = await installProdFirewall(page);
  installAllExternalStubs(page);
  return blocked;
}

/** Log in via the real Angular login form as the seeded super-role admin. */
export async function loginAsWshopAdmin(page: Page): Promise<void> {
  await loginAs(page, wsActors.admin, PASSWORD);
}

/** Log in as the seeded "mover" admin (profileid in the hardcoded move-next allow-list). */
export async function loginAsWshopMover(page: Page): Promise<void> {
  await loginAs(page, wsActors.mover, PASSWORD);
}

/**
 * Log in as the seeded LIMITED admin — identical roles and route grants to `admin`, but named in no
 * global access list and granted exactly two dashboard actions on W_DASH. Anything this actor cannot
 * reach is the Dashboard Access gate, never the route guard.
 */
export async function loginAsWshopLimited(page: Page): Promise<void> {
  await loginAs(page, wsActors.limited, PASSWORD);
}

/**
 * Log in as a seeded PARTICIPANT — roles ['participant'], and deliberately NOT granted any workshop
 * route (none of the ROUTES entries in seed-workshops.js set `participant: true`, so the participant
 * appears in neither the route's roles[] nor its profileid[]). This is the actor the route-guard cases
 * use: an authenticated user who must not reach an operator screen.
 */
export async function loginAsWshopParticipant(page: Page): Promise<void> {
  await loginAs(page, wsActors.participant0, PASSWORD);
}

// CommonJS — reuse the allowlist-guarded admin init (only ever the test project).
// eslint-disable-next-line @typescript-eslint/no-var-requires
const seed = require('../../fixtures/seed-test-project');

/**
 * Reset the W_INACTIVE workshop back to the INACTIVE precondition (so the activate-toggle test WS-04 is
 * order- and re-run-independent). PRECONDITION write only — the test asserts the value the APP writes on
 * the real toggle, never this reset value (anti-circularity).
 */
export async function resetWorkshopInactive(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  await db.collection('workshopconfiguration').doc(wsIds.W_INACTIVE).set({ active: false }, { merge: true });
}

/**
 * Reset p0's participant-workshop challenges back to the 1-of-2-complete precondition (so the manual
 * move-next test WS-12 is re-run-stable). PRECONDITION write only.
 */
export async function resetParticipantWorkshopP0(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  await db.collection('participant workshop').doc(wsIds.PW_A).set({
    challenges: [
      {
        type: 'challenge', challengeid: `${RUN}_ch0`, heading: 'Module One',
        challenges: [
          { type: 'video', challengeid: `${RUN}_ch0_s0`, heading: 'Intro Video', status: 'completed' },
          { type: 'video', challengeid: `${RUN}_ch0_s1`, heading: 'Deep Dive', status: '' },
        ],
      },
    ],
  }, { merge: true });
}

/**
 * The instant WDC-10 stamps on p0's completed step, in the machine's local zone (seed-time Node and the
 * test browser share it). The dashboard renders it with formatDateTime → "15 Sept 2026, 8:05 pm".
 */
export const wsP0CompletedAt = new Date(2026, 8, 15, 20, 5, 0, 0);

/**
 * Same 1-of-2 precondition as resetParticipantWorkshopP0, plus a KNOWN `completed` timestamp and a
 * `platform_name` on the completed step, so the card's date/time and platform pill assert against known
 * inputs. PRECONDITION write only — the spec asserts the FORMAT and LABEL the app derived.
 */
export async function stampParticipantWorkshopP0Completed(platformName = 'eiflixapp'): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const T = admin.firestore.Timestamp;
  await db.collection('participant workshop').doc(wsIds.PW_A).set({
    challenges: [
      {
        type: 'challenge', challengeid: `${RUN}_ch0`, heading: 'Module One',
        challenges: [
          { type: 'video', challengeid: `${RUN}_ch0_s0`, heading: 'Intro Video', status: 'completed',
            completed: T.fromDate(wsP0CompletedAt), platform_name: platformName },
          { type: 'video', challengeid: `${RUN}_ch0_s1`, heading: 'Deep Dive', status: '' },
        ],
      },
    ],
  }, { merge: true });
}

/** Seeded Firebase Auth uids (seed-workshops.js roster: `${RUN}_u_${key}`). */
export const wsUids = { p0: `${RUN}_u_p0`, p1: `${RUN}_u_p1`, p2: `${RUN}_u_p2` };

/** The support-chat group WDC-11 attaches to W_DASH (created by the precondition, deleted afterwards). */
export const wsChatGroupId = `${RUN}_chat`;

/**
 * PRECONDITION for the "Users Not in Chat Group" card: point W_DASH at a fresh, EMPTY `supportchat`
 * group, give p0 the `firebaseuserref` (→ user_data/{uid}) the dashboard resolves an existing user's uid
 * from, and make sure p1 has none — so p0 is addable and p1 shows as "no login yet". The spec asserts what
 * the APP writes into members[]; nothing here pre-empts that.
 */
export async function setupChatGroupPrecondition(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const FV = admin.firestore.FieldValue;
  await db.collection('supportchat').doc(wsChatGroupId).set({ docid: wsChatGroupId, members: [], testrunid: RUN, _testdata: true });
  await db.collection('workshopconfiguration').doc(wsIds.W_DASH).set({ selectedgroup: wsChatGroupId }, { merge: true });
  await db.collection('participant metadata').doc(wsProfileIds.p0).set({ firebaseuserref: db.doc(`user_data/${wsUids.p0}`) }, { merge: true });
  await db.collection('participant metadata').doc(wsProfileIds.p1).set({ firebaseuserref: FV.delete() }, { merge: true });
}

/** Give p1 a login reference too (WDC-11b needs both enrollees addable). PRECONDITION write only. */
export async function giveP1LoginRef(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  await db.collection('participant metadata').doc(wsProfileIds.p1).set({ firebaseuserref: db.doc(`user_data/${wsUids.p1}`) }, { merge: true });
}

/** Undo setupChatGroupPrecondition (and giveP1LoginRef) so the rest of the suite sees the plain seed. */
export async function teardownChatGroupPrecondition(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const FV = admin.firestore.FieldValue;
  await db.collection('workshopconfiguration').doc(wsIds.W_DASH).set({ selectedgroup: FV.delete() }, { merge: true });
  await db.collection('participant metadata').doc(wsProfileIds.p0).set({ firebaseuserref: FV.delete() }, { merge: true });
  await db.collection('participant metadata').doc(wsProfileIds.p1).set({ firebaseuserref: FV.delete() }, { merge: true });
  await db.collection('supportchat').doc(wsChatGroupId).delete().catch(() => undefined);
}

/** The group's current members[] — the value the APP wrote. */
export async function chatGroupMembers(): Promise<string[]> {
  const admin = seed.initAdmin();
  const snap = await admin.firestore().collection('supportchat').doc(wsChatGroupId).get();
  const m = snap.exists ? (snap.data() || {})['members'] : [];
  return Array.isArray(m) ? m.map(String) : [];
}

/**
 * Two people who sign up and enrol on W_DASH WHILE THE DASHBOARD IS OPEN (WDC-LATE-01/02, 2026-11-19).
 * Each is a still-new user — a `new_user_data` doc (doc id = profileid) carrying the login uid, and no
 * `participant metadata` — plus a `workshop participant enrolled` doc on W_DASH (the ENR_B shape: a fresh
 * enrolment that has not started). No Auth user: the dashboard only reads the uid string. Run-tagged, so
 * the seed's teardown sweep is the backstop for a run that dies before clearLateEnrollees().
 */
export const wsLateIds = {
  ONE: `${RUN}_pf_late1`,
  TWO: `${RUN}_pf_late2`,
  ENR_ONE: `${RUN}_enr_late1`,
  ENR_TWO: `${RUN}_enr_late2`,
};
export const wsLatePeople = {
  one: { name: `Late Joiner One ${RUN}`, email: `late.one.${RUN}@example.com`, uid: `${RUN}_u_late1` },
  two: { name: `Late Joiner Two ${RUN}`, email: `late.two.${RUN}@example.com`, uid: `${RUN}_u_late2` },
};

/**
 * The late sign-up + enrolment, in the order the apps write it: the two `new_user_data` docs first (sign-up),
 * then both enrolments in ONE batch, so the dashboard's enrolled listener sees them in a single snapshot, then —
 * when `oneJoinsGroup` — person ONE's uid into the W_DASH chat group AFTER the enrolment has committed, as the
 * EiFlix app does (enrolment, then _dropIfDuplicate, then _autoAddGroup; workshop_service.dart). So the group
 * update reaches the dashboard while it is still identifying ONE (2026-11-19 review). Person TWO's uid is never
 * put in the group. PRECONDITION writes only: the specs assert what the APP renders from them.
 */
export async function enrollLateNewUsers(opts: { oneJoinsGroup: boolean }): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const FV = admin.firestore.FieldValue;
  const now = admin.firestore.Timestamp.now();
  const tag = { testrunid: RUN, _testdata: true };
  const people: [string, { name: string; email: string; uid: string }][] = [
    [wsLateIds.ONE, wsLatePeople.one], [wsLateIds.TWO, wsLatePeople.two],
  ];
  await Promise.all(people.map(([pid, p]) => db.collection('new_user_data').doc(pid).set({
    docid: pid, name: p.name, email: p.email, uid: p.uid, created: now, enable: true, status: 'active', tags: [], ...tag,
  })));
  const dashRef = db.collection('workshopconfiguration').doc(wsIds.W_DASH);
  const batch = db.batch();
  const enrolments: [string, string][] = [[wsLateIds.ENR_ONE, wsLateIds.ONE], [wsLateIds.ENR_TWO, wsLateIds.TWO]];
  for (const [enr, pid] of enrolments) {
    batch.set(db.collection('workshop participant enrolled').doc(enr), {
      docid: enr, profileid: pid, status: 'enrollednotstarted', workshopref: dashRef, enrollmentdate: now, ...tag,
    });
  }
  await batch.commit();
  if (opts.oneJoinsGroup) {
    // update(), not set(): the group must already exist (setupChatGroupPrecondition) — a missing one is a broken precondition.
    await db.collection('supportchat').doc(wsChatGroupId).update({ members: FV.arrayUnion(wsLatePeople.one.uid) });
  }
}

/** Undo enrollLateNewUsers (and any add the app made for them): the four docs, and both uids out of the group. Idempotent. */
export async function clearLateEnrollees(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const FV = admin.firestore.FieldValue;
  await Promise.all([
    db.collection('workshop participant enrolled').doc(wsLateIds.ENR_ONE).delete(),
    db.collection('workshop participant enrolled').doc(wsLateIds.ENR_TWO).delete(),
    db.collection('new_user_data').doc(wsLateIds.ONE).delete(),
    db.collection('new_user_data').doc(wsLateIds.TWO).delete(),
  ]);
  const group = db.collection('supportchat').doc(wsChatGroupId);
  if ((await group.get()).exists) {
    await group.update({ members: FV.arrayRemove(wsLatePeople.one.uid, wsLatePeople.two.uid) });
  }
}

/** The typed answer WDC-12 puts on p0's assignment — long enough to be clamped at three lines. */
export const wsP0AssignmentAnswer =
  `Answer line one for ${RUN}. ` + 'This sentence is repeated to push the answer well past the three-line clamp. '.repeat(6) + 'END-OF-ANSWER';

/**
 * PRECONDITION for All Assignments: give p0 a COMPLETED question/text assignment as a second
 * sub-challenge of Module One (the seed's two videos stay), so the dashboard's All Assignments section
 * lists one assignment with one text submission. The spec asserts the APP's expand/collapse; restored
 * by resetParticipantWorkshopP0 afterwards.
 */
export async function stampParticipantWorkshopP0TextAssignment(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const T = admin.firestore.Timestamp;
  await db.collection('participant workshop').doc(wsIds.PW_A).set({
    challenges: [
      {
        type: 'challenge', challengeid: `${RUN}_ch0`, heading: 'Module One', subheading: 'Foundations',
        challenges: [
          { type: 'video', challengeid: `${RUN}_ch0_s0`, heading: 'Intro Video', status: 'completed' },
          { type: 'video', challengeid: `${RUN}_ch0_s1`, heading: 'Deep Dive', status: '' },
          { type: 'assignment', assignmenttype: 'question', submissionformat: 'text',
            challengeid: `${RUN}_ch0_s2`, name: `Reflection ${RUN}`, heading: `Reflection ${RUN}`,
            status: 'completed', completed: T.fromDate(wsP0CompletedAt), result: wsP0AssignmentAnswer },
        ],
      },
    ],
  }, { merge: true });
}

/**
 * PRECONDITION for the Challenge Progress Overview rules (WDC-13): W_DASH gets THREE challenges —
 * Module One, Module Two, and a zoom call — and the two enrollees get matching progress rows:
 *   p0: Module One COMPLETED, Module Two untouched → on Module Two p0 is "Ready to Start"
 *   p1: Module One UNTOUCHED, Module Two untouched → on Module One p1 is simply "Not Started" (the old
 *       rule also showed them as "Ready to Start"); on Module Two p1 is "Not Started" (blocked)
 * so the expected chips are: row 1 → 1 Completed · 0 In Progress · 1 Not Started (no Ready chip);
 * row 2 → 1 Ready to Start · 1 Not Started (not 2); row 3 (zoom) → no chips, no action button.
 * The spec asserts what the APP counted; this only sets the inputs. Undone by teardownOverviewShape().
 */
export async function setupOverviewShape(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const one = (statuses: string[], status?: string) => ({
    type: 'challenge', challengeid: `${RUN}_ch0`, heading: 'Module One', subheading: 'Foundations', ...(status ? { status } : {}),
    challenges: [
      { type: 'video', challengeid: `${RUN}_ch0_s0`, heading: 'Intro Video', status: statuses[0] },
      { type: 'video', challengeid: `${RUN}_ch0_s1`, heading: 'Deep Dive', status: statuses[1] },
    ],
  });
  const two = () => ({
    type: 'challenge', challengeid: `${RUN}_ch1`, heading: 'Module Two', subheading: 'Momentum',
    challenges: [{ type: 'video', challengeid: `${RUN}_ch1_s0`, heading: 'Next Video', status: '' }],
  });
  const zoom = () => ({ type: 'zoomcall', challengeid: `${RUN}_zoom`, heading: 'Live Call', subheading: 'with EIS', status: 'pending' });
  await db.collection('workshopconfiguration').doc(wsIds.W_DASH).set({ challenges: [one(['', '']), two(), zoom()] }, { merge: true });
  await db.collection('participant workshop').doc(wsIds.PW_A).set({ challenges: [one(['completed', 'completed'], 'completed'), two(), zoom()] }, { merge: true });
  await db.collection('participant workshop').doc(wsIds.PW_B).set({ challenges: [one(['', '']), two(), zoom()] }, { merge: true });
  // The overview counts only enrollees whose enrolment status is 'enrolled' (rebuildProgressFromMap);
  // the seed leaves p1 as 'enrollednotstarted' (a Total Enrolled-only case for WS-07). Promote p1 for
  // this shape so both people are in the statistics — restored by teardownOverviewShape().
  await db.collection('workshop participant enrolled').doc(wsIds.ENR_B).set({ status: 'enrolled' }, { merge: true });
}

/**
 * PRECONDITION for WDC-14 (on top of setupOverviewShape): the zoom call gets a recording (`zoomvideoref`, any
 * episodes ref — the dashboard only checks it is set), and
 *   p0's OWN zoom set (same challengeid) says zoomvideowatch 'completed'   → counted;
 *   p1's set at the SAME POSITION is another call (challengeid `${RUN}_zoom_old`) marked 'completed'
 *       → NOT counted (negative control: the set is found by challengeid, as the EiFlix app writes it).
 * The spec asserts what the APP counted and listed; this only sets the inputs. Undone by teardownOverviewShape().
 */
export async function setupZoomRecordingWatch(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const T = admin.firestore.Timestamp;
  const read = async (col: string, id: string) => ((await db.collection(col).doc(id).get()).data()?.['challenges'] || []) as any[];
  const ws = await read('workshopconfiguration', wsIds.W_DASH);
  ws[2] = { ...ws[2], zoomvideoref: db.doc(`episodes/${RUN}_zoomrec`) };
  await db.collection('workshopconfiguration').doc(wsIds.W_DASH).set({ challenges: ws }, { merge: true });
  const a = await read('participant workshop', wsIds.PW_A);
  a[2] = { ...a[2], zoomvideowatch: 'completed', zoomvideowatchedat: T.now() };
  await db.collection('participant workshop').doc(wsIds.PW_A).set({ challenges: a }, { merge: true });
  const b = await read('participant workshop', wsIds.PW_B);
  b[2] = { ...b[2], challengeid: `${RUN}_zoom_old`, zoomvideowatch: 'completed', zoomvideowatchedat: T.now() };
  await db.collection('participant workshop').doc(wsIds.PW_B).set({ challenges: b }, { merge: true });
}

/** Back to the seed: one challenge on W_DASH, p0 1-of-2 complete, p1 untouched. */
export async function teardownOverviewShape(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const base = () => ({
    type: 'challenge', challengeid: `${RUN}_ch0`, heading: 'Module One', subheading: 'Foundations',
    challenges: [
      { type: 'video', challengeid: `${RUN}_ch0_s0`, heading: 'Intro Video', status: '' },
      { type: 'video', challengeid: `${RUN}_ch0_s1`, heading: 'Deep Dive', status: '' },
    ],
  });
  await db.collection('workshopconfiguration').doc(wsIds.W_DASH).set({ challenges: [base()] }, { merge: true });
  await db.collection('participant workshop').doc(wsIds.PW_B).set({ challenges: [base()] }, { merge: true });
  await db.collection('workshop participant enrolled').doc(wsIds.ENR_B).set({ status: 'enrollednotstarted' }, { merge: true });
  await resetParticipantWorkshopP0();
}

/** The `loginlog` rows WS-31 seeds (ids run-scoped; removed by clearLoginLogs()). */
export const wsLoginLogIds = {
  todayP0: `${RUN}_ll_today_p0`, todayP1: `${RUN}_ll_today_p1`, weekP0: `${RUN}_ll_week_p0`,
  monthP2: `${RUN}_ll_month_p2`, oldP0: `${RUN}_ll_old_p0`, otherApp: `${RUN}_ll_other`,
};

/**
 * PRECONDITION for the EiFlix Mobile App Logs table: six `loginlog` documents —
 *   today  : p0 (android 2.3.1), p1 (ios 2.3.0), and one for a DIFFERENT app (negative control)
 *   3 days : p0 (android 2.2.9)           → in 7D and 30D, not Today
 *   20 days: p2 (ios 2.3.1)               → in 30D only
 *   40 days: p0 (android 2.0.0)           → never (outside 30D)
 * `date` is a Timestamp — the field the dashboard's range query bounds. The spec asserts the APP's
 * range/app filtering, name mapping, sorting and paging over these known inputs.
 */
export async function seedLoginLogs(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const T = admin.firestore.Timestamp;
  const ago = (days: number, h = 10) => { const d = new Date(); d.setDate(d.getDate() - days); if (days) d.setHours(h, 0, 0, 0); return T.fromDate(d); };
  const put = (id: string, data: any) => db.collection('loginlog').doc(id).set({ docid: id, ...data, testrunid: RUN, _testdata: true });
  await Promise.all([
    put(wsLoginLogIds.todayP0, { app: 'EiFlix', profileid: wsProfileIds.p0, date: ago(0), device_os: 'android', current_version: '2.3.1' }),
    put(wsLoginLogIds.todayP1, { app: 'EiFlix', profileid: wsProfileIds.p1, date: ago(0), device_os: 'ios', current_version: '2.3.0' }),
    put(wsLoginLogIds.otherApp, { app: 'SolarVoice', profileid: wsProfileIds.p0, date: ago(0), device_os: 'android', current_version: '9.9.9' }),
    put(wsLoginLogIds.weekP0, { app: 'EiFlix', profileid: wsProfileIds.p0, date: ago(3), device_os: 'android', current_version: '2.2.9' }),
    put(wsLoginLogIds.monthP2, { app: 'EiFlix', profileid: wsProfileIds.p2, date: ago(20), device_os: 'ios', current_version: '2.3.1' }),
    put(wsLoginLogIds.oldP0, { app: 'EiFlix', profileid: wsProfileIds.p0, date: ago(40), device_os: 'android', current_version: '2.0.0' }),
  ]);
}

export async function clearLoginLogs(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  await Promise.all(Object.values(wsLoginLogIds).map(id => db.collection('loginlog').doc(id).delete().catch(() => undefined)));
}

/**
 * Reset the INACTIVE workshop's challenges to a KNOWN single-curriculum array (WS-06 asserts the app
 * grew the array by exactly 1 after adding a curriculum in the UI). Also clears triggerFunction so the
 * settings-toggle test WS-10 starts from false. PRECONDITION write only.
 */
export async function resetWorkshopConfigBaseline(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  await db.collection('workshopconfiguration').doc(wsIds.W_INACTIVE).set({
    triggerFunction: false,
    challenges: [
      {
        type: 'challenge', challengeid: `${RUN}_cfg_ch0`, heading: 'Config Module One', subheading: 'Baseline',
        challenges: [{ type: 'video', challengeid: `${RUN}_cfg_ch0_s0`, heading: 'Baseline Video', status: '' }],
      },
    ],
  }, { merge: true });
}

// =================================================================================================
// 2026-11-05 — "Allow edit" on a Question assignment (workshopconfig v2 → Challenges).
// =================================================================================================

/** A dedicated workshop (copy of W_INACTIVE) so WS-76 never races WS-06/WS-10 on the same doc. */
export const wsAllowEdit = {
  id: `${RUN}_W_allowedit`,
  set: `Allow Edit Set ${RUN}`,
  question: `AE Question ${RUN}`,
  form: `AE Form ${RUN}`,
};

/**
 * Seed one set with two assignment activities: a Question one written BEFORE the switch existed
 * (no `allowedit` key at all) and a Form one (the negative control — it must never show the switch).
 * PRECONDITION write only.
 */
export async function seedAllowEditConfig(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const base: any = (await db.collection('workshopconfiguration').doc(wsIds.W_INACTIVE).get()).data() || {};
  // No `active` key (WS-13 counts active==false docs) and its own title (list specs find rows by the
  // W_INACTIVE title), so this copy is invisible to every other case that may run beside it.
  delete base.active;
  await db.collection('workshopconfiguration').doc(wsAllowEdit.id).set({
    ...base,
    docid: wsAllowEdit.id,
    detailpage: { ...(base.detailpage || {}), title: `Allow Edit Workshop ${RUN}` },
    challenges: [{
      type: 'challenge', challengeid: `${RUN}_ae_set`, heading: wsAllowEdit.set, subheading: '',
      challenges: [
        { type: 'assignment', challengeid: `${RUN}_ae_q`, name: wsAllowEdit.question, assignmenttype: 'question',
          submissionformat: 'text', status: '' },
        { type: 'assignment', challengeid: `${RUN}_ae_f`, name: wsAllowEdit.form, assignmenttype: 'form', status: '' },
      ],
    }],
    testrunid: RUN, _testdata: true,
  });
}

export async function cleanAllowEditConfig(): Promise<void> {
  const admin = seed.initAdmin();
  await admin.firestore().collection('workshopconfiguration').doc(wsAllowEdit.id).delete().catch(() => { });
}

/**
 * Delete any enrollment docs the WS-08 enroll flow created for p2 on the dashboard workshop, so the test
 * is re-runnable (it asserts a +1 delta). App-written docs carry NO testrunid — we key them by their
 * natural key (workshopref==W_DASH AND profileid==p2). PRECONDITION reset only.
 */
export async function cleanEnrollmentForP2(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const dashRef = db.collection('workshopconfiguration').doc(wsIds.W_DASH);
  for (const col of ['workshop participant enrolled', 'participant workshop']) {
    const snap = await db.collection(col).where('workshopref', '==', dashRef).where('profileid', '==', wsProfileIds.p2).get();
    for (const d of snap.docs) await d.ref.delete();
  }
}

/**
 * Delete any duplicate workshopconfiguration docs the WS-13 duplicate flow created (a copy of the ACTIVE
 * workshop with active:false and the SAME title). App-written → NO testrunid; key by the duplicated
 * title + active:false. PRECONDITION reset only (the assertion reads the post-state count, not this).
 */
export async function cleanDuplicateWorkshops(title: string): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  // The duplicate copies detailpage wholesale, so detailpage.title === the source title. We can't query
  // a nested field cheaply without an index, so scan the small active:false set and match in memory.
  //
  // IDENTIFYING THE COPY: duplicateWorkshop() copies the SOURCE DOC WHOLESALE, which means the duplicate
  // inherits our seed's `testrunid` too. The old `data.testrunid !== RUN` test therefore excluded the very
  // doc it was meant to find — the copy was never deleted (verified: a stale duplicate survived a run) and
  // WS-13's matching assertion saw 0. What actually separates the copy from our seeded docs is its ID:
  // the app generates a fresh one, so anything that is not a seeded id is app-written.
  const seededIds = new Set<string>(Object.values(wsIds));
  const snap = await db.collection('workshopconfiguration').where('active', '==', false).get();
  for (const d of snap.docs) {
    const data = d.data() || {};
    const isDup = !!data.detailpage && data.detailpage.title === title && !seededIds.has(d.id);
    if (isDup) await d.ref.delete();
  }
}

// =================================================================================================
// 2026-09-23 — Dashboard Access. The workshop screens deny by default: a profileid can do nothing
// unless "static meta data"/"Workshop Admin" or workshopsettings/{workshop id} names it. Helpers
// below read those two documents with the admin SDK, so a spec can assert what the APP wrote rather
// than what the test set up, and restore the seeded shape afterwards.
// =================================================================================================

/**
 * What the seed grants `limited` on W_DASH — and nothing else, anywhere. Since 2026-12-02 'export' is open to
 * everyone and no longer a tick: the app ignores it, and an editor save drops it (WDA-11, WCA-06).
 */
export const wsLimitedGrants = ['qanda', 'export'];

/** The three shared lists, as the app stores them. */
export async function workshopAdminLists(): Promise<{ dashboardAdmins: string[]; editAccess: string[]; newUsersAccess: string[]; clearWorkshop: string[] }> {
  const admin = seed.initAdmin();
  const snap = await admin.firestore().collection('static meta data').doc('Workshop Admin').get();
  const d: any = snap.exists ? (snap.data() || {}) : {};
  const list = (v: any) => (Array.isArray(v) ? v.map(String) : []);
  return {
    dashboardAdmins: list(d.workshopdashboardadmin),
    editAccess: list(d.workshopeditaccess),
    newUsersAccess: list(d.workshopnewusersaccess),
    clearWorkshop: list(d.clearworkshop),
  };
}

/** One workshop's grants: profileid -> the actions ticked for them. */
export async function workshopDashboardAccess(workshopId: string): Promise<Record<string, string[]>> {
  const admin = seed.initAdmin();
  const snap = await admin.firestore().collection('workshopsettings').doc(workshopId).get();
  const raw: any = snap.exists ? (snap.data() || {})['dashboardaccess'] : null;
  const out: Record<string, string[]> = {};
  if (raw && typeof raw === 'object') {
    for (const k of Object.keys(raw)) out[k] = Array.isArray(raw[k]) ? raw[k].map(String) : [];
  }
  return out;
}

/**
 * Put W_DASH's grants back to the seeded shape. The access spec SAVES through the app (that write is
 * the oracle), so without this a second run would start from the first run's leftovers. PRECONDITION
 * write only — no assertion ever reads this value back.
 */
export async function resetDashboardAccess(): Promise<void> {
  const admin = seed.initAdmin();
  await admin.firestore().collection('workshopsettings').doc(wsIds.W_DASH).set({
    workshopid: wsIds.W_DASH,
    dashboardaccess: { [wsProfileIds.limited]: [...wsLimitedGrants] },
    testrunid: RUN,
    _testdata: true,
  });
}

/** The stored `q&a` map of workshopsettings/{workshopId}, or null when the field is absent (WSQ). */
export async function workshopQna(workshopId: string): Promise<any | null> {
  const admin = seed.initAdmin();
  const snap = await admin.firestore().collection('workshopsettings').doc(workshopId).get();
  if (!snap.exists) return null;
  const data: any = snap.data() || {};
  return Object.prototype.hasOwnProperty.call(data, 'q&a') ? data['q&a'] : null;
}

/**
 * PRECONDITION write only (WSQ-02): give W_DASH a stored `q&a` map on top of the seeded grants, so the
 * editor has something to render and replace. resetDashboardAccess() removes it again (whole-doc set).
 */
export async function seedWorkshopQna(workshopId: string, qna: Record<string, unknown>): Promise<void> {
  const admin = seed.initAdmin();
  await admin.firestore().collection('workshopsettings').doc(workshopId).set({ 'q&a': qna }, { merge: true });
}

/** Put the three shared lists back to the seeded shape (same reason as resetDashboardAccess). */
export async function resetWorkshopAdminLists(): Promise<void> {
  const admin = seed.initAdmin();
  await admin.firestore().collection('static meta data').doc('Workshop Admin').set({
    docid: 'Workshop Admin',
    workshopdashboardadmin: [wsProfileIds.admin, wsProfileIds.mover],
    workshopeditaccess: [wsProfileIds.admin, wsProfileIds.mover],
    workshopnewusersaccess: [wsProfileIds.admin, wsProfileIds.mover],
    clearworkshop: [wsProfileIds.mover],
    workshopcommunication: [wsProfileIds.admin],
    testrunid: RUN,
    _testdata: true,
  });
}

/** PRECONDITION write: replace only the shared Clear list (reset with resetWorkshopAdminLists). */
export async function setWorkshopClearList(ids: string[]): Promise<void> {
  const admin = seed.initAdmin();
  await admin.firestore().collection('static meta data').doc('Workshop Admin').set({ clearworkshop: ids }, { merge: true });
}

/** PRECONDITION write: who has "Communication" in the app bar's gear menu (reset with resetWorkshopAdminLists). */
export async function setWorkshopCommunicationList(ids: string[]): Promise<void> {
  const admin = seed.initAdmin();
  await admin.firestore().collection('static meta data').doc('Workshop Admin').set({ workshopcommunication: ids }, { merge: true });
}

/** PRECONDITION write: replace W_DASH's whole grants map, profileid -> actions (reset with resetDashboardAccess). */
export async function setDashboardGrants(grants: Record<string, string[]>): Promise<void> {
  const admin = seed.initAdmin();
  await admin.firestore().collection('workshopsettings').doc(wsIds.W_DASH).set({
    workshopid: wsIds.W_DASH,
    dashboardaccess: grants,
    testrunid: RUN,
    _testdata: true,
  });
}

// =================================================================================================
// 2026-09-24 — Cost is optional on an upcoming workshop (eiflixhomeconfig).
// =================================================================================================

/** The title WS-34 types, so the doc the APP creates can be found and cleaned up by it. */
export const wsUpcomingCostTitle = `WS Cost Unset ${RUN}`;

/**
 * Delete any `eiflixhomewidgets` doc carrying WS-34's title. The app generates the id and writes no
 * testrunid, so the run-scoped sweep cannot see it — the title is the only handle. PRECONDITION and
 * teardown only; the case never asserts on this.
 */
export async function cleanUpcomingCostWidget(): Promise<void> {
  const admin = seed.initAdmin();
  const snap = await admin.firestore().collection('eiflixhomewidgets')
    .where('title', '==', wsUpcomingCostTitle).get().catch(() => ({ docs: [] as any[] }));
  for (const d of snap.docs) await d.ref.delete().catch(() => { });
}

// =================================================================================================
// 2026-09-29 — series-level fields on the Add Home Series dialog (eiflixhomeconfig, Home Series tab).
// =================================================================================================

/** The episode WS-39 picks — the dialog refuses to save with none selected. */
export const wsHomeSeriesEpisodeTitle = `WS HS Episode ${RUN}`;

/** The series title WS-39 types, and the handle its cleanup uses. */
export const wsHomeSeriesTitle = `WS HS Fields ${RUN}`;

/** Exactly what WS-39 types and toggles, so the spec asserts app output against known input. */
export const wsHomeSeriesFields = {
  pickoftheweek: true,
  heading: `HS Heading ${RUN}`,
  headleft: `HS Left ${RUN}`,
  headright: `HS Right ${RUN}`,
  subtitle: `HS Subtitle ${RUN}`,
  buttontext: `HS Button ${RUN}`,
};

/**
 * Delete any `eiflixhomeseries` doc carrying WS-39's title. The app generates the id and writes no
 * testrunid, so the run-scoped sweep cannot see it — the title is the only handle. PRECONDITION and
 * teardown only; the case never asserts on this.
 */
export async function cleanHomeSeriesFieldsDoc(): Promise<void> {
  const admin = seed.initAdmin();
  const snap = await admin.firestore().collection('eiflixhomeseries')
    .where('title', '==', wsHomeSeriesTitle).get().catch(() => ({ docs: [] as any[] }));
  for (const d of snap.docs) await d.ref.delete().catch(() => { });
}

// =================================================================================================
// 2026-11-04 — per-episode "Copy link" on the Edit Home Series dialog.
// =================================================================================================

/** A SAVED series (so it has an id) with one real episode and one row that points at none. */
export const wsHomeSeriesLink = {
  id: `${RUN}_hs_link`,
  title: `WS HS Link ${RUN}`,
};

/**
 * Seed the WS-74 series: row 1 references the seeded episode, row 2 has no episode at all (the
 * negative control — it must get no link). PRECONDITION write only.
 */
export async function seedHomeSeriesLinkDoc(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  await db.collection('eiflixhomeseries').doc(wsHomeSeriesLink.id).set({
    docid: wsHomeSeriesLink.id, title: wsHomeSeriesLink.title, created: admin.firestore.Timestamp.now(),
    homeseries: [
      { title: 'Linked', footer: '', headtag: '', subtitle: '', episoderef: db.doc(`episodes/${wsAddIds.EP_HS}`) },
      { title: 'No episode', footer: '', headtag: '', subtitle: '' },
    ],
    testrunid: RUN, _testdata: true,
  });
}

export async function cleanHomeSeriesLinkDoc(): Promise<void> {
  const admin = seed.initAdmin();
  await admin.firestore().collection('eiflixhomeseries').doc(wsHomeSeriesLink.id).delete().catch(() => { });
}

// =================================================================================================
// 2026-09-29 — audience (Journey OR Tier) on a Create / Assign EiFlix Home row.
// =================================================================================================

/** The names the audience dropdowns render; the DOCUMENT IDS are what get stored. */
export const wsAudienceNames = {
  journey: `WS Audience Journey ${RUN}`,
  tier: `WS Audience Tier ${RUN}`,
};

/** The one home-config document the EiFlix Home tab reads and writes. */
export async function eiflixHomeConfig(): Promise<any[]> {
  const admin = seed.initAdmin();
  const snap = await admin.firestore().collection('classify').doc('eiflixwebapp').get();
  const v = snap.exists ? (snap.data() || {})['homeconfig'] : null;
  return Array.isArray(v) ? v : [];
}

/**
 * Clear the home-config array. `classify/eiflixwebapp` is a fixed-id document shared with the live
 * EiFlix home surface, so this NEVER deletes it — it empties only the one field the tab owns, and
 * only on the disposable test project (initAdmin hard-aborts anywhere else). PRECONDITION and
 * teardown only; no assertion reads this back.
 */
export async function resetEiflixHomeConfig(): Promise<void> {
  const admin = seed.initAdmin();
  await admin.firestore().collection('classify').doc('eiflixwebapp')
    .set({ homeconfig: [], testrunid: RUN, _testdata: true }, { merge: true });
}

// =================================================================================================
// 2026-10-01 — Participant Progress Details: Email column, email in search, text "New" tag.
// =================================================================================================

/**
 * p0's stored email, read straight from Firestore — the INDEPENDENT oracle for the Email column.
 *
 * Never hard-code the expected address: `participant metadata`.email is CF-OWNED (see wsMetaNames
 * above), so whichever of the seed or the trigger wrote last is the value the dashboard renders.
 * Reading it back makes the assertion correct in both orders without the test choosing the value.
 */
export async function p0MetadataEmail(): Promise<string> {
  const admin = seed.initAdmin();
  const snap = await admin.firestore().collection('participant metadata').doc(wsProfileIds.p0).get();
  return String((snap.data() || {})['email'] || '');
}

/**
 * PRECONDITION: give p0 a display name that shares NO substring with their email, so a search for the
 * email can only match through the email. Without this the two are identical (the CF sets
 * metadata.name := profile_data.name, which seedAuthChain sets to the actor's EMAIL), and a passing
 * search would prove nothing — the name path would satisfy it.
 *
 * The name CF must be done with the seed first, or it puts the email back over this name a few seconds later (ZAT-01).
 * Restore with alignWorkshopMetadataNames(), which puts the CF's terminal name back.
 */
export const wsP0SearchName = `ZZ Searchable ${RUN}`;
export async function stampP0DistinctName(): Promise<void> {
  await nameFunctionCaughtUp();
  const admin = seed.initAdmin();
  await admin.firestore().collection('participant metadata').doc(wsProfileIds.p0)
    .set({ name: wsP0SearchName }, { merge: true });
}

/**
 * PRECONDITION: flip p0's `workshoponly` flag — the condition the dashboard renders the "New" tag on.
 * Not a CF-owned field (the trigger merges only name/email/countrycode/phonenumber), so this write
 * stands. Pass false to remove it again; the suite runs with workers:1, so the stamp is not racing
 * another case.
 */
export async function stampP0Workshoponly(on: boolean): Promise<void> {
  const admin = seed.initAdmin();
  const FV = admin.firestore.FieldValue;
  await admin.firestore().collection('participant metadata').doc(wsProfileIds.p0)
    .set({ workshoponly: on ? true : FV.delete() }, { merge: true });
}

// =================================================================================================
// 2026-10-02 — New users / Existing users filter on the EiFlix Mobile App Logs.
// =================================================================================================

/**
 * Extra `loginlog` rows for the user-type filter, kept SEPARATE from seedLoginLogs() on purpose.
 *
 * WS-31 asserts exact tallies off that seed ("2 of 2 unique people", four rows in 30D, three name
 * options). Adding people to it would have rewritten every one of those numbers. These rows exist
 * only for the duration of the user-type case's own describe.
 */
export const wsLogUserTypeIds = {
  newUserRow: `${RUN}_ll_today_nu_new`,
  paidUserRow: `${RUN}_ll_today_nu_paid`,
};

/**
 * PRECONDITION for the user-type filter: two more EiFlix logins today, one from each side of the
 * rule the dashboard's own cards use.
 *
 *   NU_A — a `new_user_data` record with no `movedtoexist`  → still a NEW user
 *   NU_C — the same, flipped to `movedtoexist: true`        → counts as EXISTING
 *
 * NU_C is the doc this suite already treats as mutable (resetNewUserTags), and flipping a field
 * changes no document COUNT, so WS-30's floor over `new_user_data` is untouched. Restored by
 * clearUserTypeLoginLogs().
 *
 * Neither NU person has a `participant metadata` row, so the table shows their new_user_data name
 * ("NU Alpha <run>" / "NU Charlie <run>") — the CF that rewrites metadata names never touches them.
 */
export async function seedUserTypeLoginLogs(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const T = admin.firestore.Timestamp;
  const today = T.fromDate(new Date());
  await db.collection('new_user_data').doc(wsAddIds.NU_C).set({ movedtoexist: true }, { merge: true });
  await Promise.all([
    db.collection('loginlog').doc(wsLogUserTypeIds.newUserRow).set({
      docid: wsLogUserTypeIds.newUserRow, app: 'EiFlix', profileid: wsAddIds.NU_A,
      date: today, device_os: 'android', current_version: '3.0.0', testrunid: RUN, _testdata: true,
    }),
    db.collection('loginlog').doc(wsLogUserTypeIds.paidUserRow).set({
      docid: wsLogUserTypeIds.paidUserRow, app: 'EiFlix', profileid: wsAddIds.NU_C,
      date: today, device_os: 'ios', current_version: '3.0.1', testrunid: RUN, _testdata: true,
    }),
  ]);
}

/** Undo seedUserTypeLoginLogs: drop the two rows and put NU_C back to "not moved". */
export async function clearUserTypeLoginLogs(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const FV = admin.firestore.FieldValue;
  await db.collection('new_user_data').doc(wsAddIds.NU_C).set({ movedtoexist: FV.delete() }, { merge: true });
  await Promise.all(Object.values(wsLogUserTypeIds).map(id =>
    db.collection('loginlog').doc(id).delete().catch(() => undefined)));
}

// =================================================================================================
// 2026-10-06 — popup banner: `classify/eiflixpopupbanner` moves to a `popupbanner` array of maps.
// =================================================================================================

/** The fixed-id document the Popup banner dialog on /workshops owns. */
export const wsPopupBannerDoc = { col: 'classify', id: 'eiflixpopupbanner' };

/** The legacy flat banner the seed plants — the shape live in production before the array. */
export const wsPopupBannerLegacy = {
  title: `<p>WS Legacy Banner ${RUN}</p>`,
  header: `<p>WS Legacy Eyebrow ${RUN}</p>`,
  button1link: `https://example.com/${RUN}`,
};

/**
 * PRECONDITION: put the document back to the PRE-ARRAY shape — flat fields, no `popupbanner`.
 *
 * This is the state the migration has to cope with, and the one that matters: the banner already
 * live is held in those flat fields, so an editor that read only the new array would show nothing
 * and its first save would replace a live banner with an empty list.
 *
 * `classify` is a shared collection this suite does not own outright (same as eiflixdiscoverpage),
 * so the write is run-tagged and the teardown only removes what still carries our tag.
 */
export async function seedLegacyPopupBanner(): Promise<void> {
  const admin = seed.initAdmin();
  const FV = admin.firestore.FieldValue;
  await admin.firestore().collection(wsPopupBannerDoc.col).doc(wsPopupBannerDoc.id).set({
    docid: wsPopupBannerDoc.id,
    ...wsPopupBannerLegacy,
    description: '', button1text: '', button2text: '', footer: '',
    desktop: '', tablet: '', mobile: '', enable: true,
    popupbanner: FV.delete(),
    testrunid: RUN, _testdata: true,
  }, { merge: true });
}

/** The `popupbanner` array as the APP wrote it, or null when the field is absent. */
export async function popupBannerArray(): Promise<any[] | null> {
  const admin = seed.initAdmin();
  const snap = await admin.firestore().collection(wsPopupBannerDoc.col).doc(wsPopupBannerDoc.id).get();
  const v = snap.exists ? (snap.data() || {})['popupbanner'] : undefined;
  return Array.isArray(v) ? v : null;
}

/** The whole document, for asserting the legacy flat fields survived the save. */
export async function popupBannerDoc(): Promise<any> {
  const admin = seed.initAdmin();
  const snap = await admin.firestore().collection(wsPopupBannerDoc.col).doc(wsPopupBannerDoc.id).get();
  return snap.exists ? (snap.data() || {}) : {};
}

/** Drop the run-tagged popup banner document (teardown only). */
export async function clearPopupBanner(): Promise<void> {
  const admin = seed.initAdmin();
  const ref = admin.firestore().collection(wsPopupBannerDoc.col).doc(wsPopupBannerDoc.id);
  const snap = await ref.get().catch(() => ({ exists: false, data: () => ({}) } as any));
  if (snap.exists && (snap.data() || {})['testrunid'] === RUN) await ref.delete().catch(() => undefined);
}

// =================================================================================================
// 2026-10-08 — evergreen "days remaining" in the Extended Participants dialog.
// =================================================================================================

/** The evergreen world CN/WS-49 needs. Nothing else in the suite seeds an evergreen workshop. */
export const wsEvergreenIds = {
  WORKSHOP: `${RUN}_W_evergreen`,
  ENR_ACTIVE: `${RUN}_ev_enr_active`,
  ENR_LAPSED: `${RUN}_ev_enr_lapsed`,
  ENR_LASTDAY: `${RUN}_ev_enr_lastday`,
  PW_ACTIVE: `${RUN}_ev_pw_active`,
  PW_LAPSED: `${RUN}_ev_pw_lapsed`,
  PW_LASTDAY: `${RUN}_ev_pw_lastday`,
};

/** Days out the seeded extension runs — the number the app must render as "N days left". */
export const WS_EVERGREEN_DAYS_LEFT = 12;

/**
 * PRECONDITION for the Extended Participants dialog: an evergreen workshop with two extended
 * participants — one whose extension is still running, one whose has lapsed.
 *
 * `extenduntill` is stored the way the app writes it: 23:59 on the chosen day. The ACTIVE one is set
 * exactly WS_EVERGREEN_DAYS_LEFT calendar days out, so the rendered "N days left" is the app's own
 * arithmetic over a known input — the test supplies the date and never the answer.
 *
 * The dialog's trigger only renders when `evergreenWorkshop === true` AND
 * `evergreenWorkshopMeta.workshopDays > 0` (computeEvergreenDayDistribution), so both are set.
 *
 * ORDERING CONSTRAINT — read this before moving the case that calls it. These three run-tagged
 * `workshop participant enrolled` docs are counted by WS-07's precondition, which asserts the run
 * has EXACTLY 2 of them. That holds only because the evergreen describe is declared last in
 * workshop-dashboard.spec.ts and the suite runs serially (workers:1, fullyParallel:false), so WS-07
 * has already run by the time these exist, and clearEvergreenExtended() removes them afterwards.
 * Moving the describe above WS-07 would break it with a confusing "expected 2, got 5".
 */
export async function seedEvergreenExtended(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const T = admin.firestore.Timestamp;
  const tag = { testrunid: RUN, _testdata: true };

  // 23:59 local on a day N ahead (negative = in the past), matching confirmExtend().
  const endOfDay = (daysFromToday: number) => {
    const d = new Date();
    d.setDate(d.getDate() + daysFromToday);
    return T.fromDate(new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 0, 0));
  };
  const ago = (days: number) => { const d = new Date(); d.setDate(d.getDate() - days); return T.fromDate(d); };

  const wsRef = db.collection('workshopconfiguration').doc(wsEvergreenIds.WORKSHOP);
  await wsRef.set({
    docid: wsEvergreenIds.WORKSHOP, active: true, workshopcompleted: false, categorybased: false,
    atcmodel: null, created: ago(30),
    evergreenWorkshop: true,
    evergreenWorkshopMeta: { workshopDays: 7 },
    detailpage: {
      type: 'workshop', title: `Evergreen Workshop ${RUN}`, shortdescription: 'seeded evergreen',
      workshopStartDate: ago(30), workshopEndDate: ago(1),
      registrationStartDate: ago(40), registrationEndDate: ago(31),
    },
    challenges: [{
      type: 'challenge', challengeid: `${RUN}_ev_ch0`, heading: 'Evergreen Module', subheading: 'One',
      challenges: [{ type: 'video', challengeid: `${RUN}_ev_ch0_s0`, heading: 'Evergreen Video', status: '' }],
    }],
    ...tag,
  });

  const pwActive = db.collection('participant workshop').doc(wsEvergreenIds.PW_ACTIVE);
  const pwLapsed = db.collection('participant workshop').doc(wsEvergreenIds.PW_LAPSED);
  const pwLastDay = db.collection('participant workshop').doc(wsEvergreenIds.PW_LASTDAY);

  // Both enrolled long enough ago to sit past workshopDays, which is what puts them in the
  // Completed/Extended reckoning rather than a day bucket.
  await db.collection('workshop participant enrolled').doc(wsEvergreenIds.ENR_ACTIVE).set({
    docid: wsEvergreenIds.ENR_ACTIVE, profileid: wsProfileIds.p0, status: 'enrolled',
    workshopref: wsRef, participantworkshopref: pwActive, enrollmentdate: ago(20), ...tag,
  });
  await db.collection('workshop participant enrolled').doc(wsEvergreenIds.ENR_LAPSED).set({
    docid: wsEvergreenIds.ENR_LAPSED, profileid: wsProfileIds.p1, status: 'enrolled',
    workshopref: wsRef, participantworkshopref: pwLapsed, enrollmentdate: ago(20), ...tag,
  });
  await db.collection('workshop participant enrolled').doc(wsEvergreenIds.ENR_LASTDAY).set({
    docid: wsEvergreenIds.ENR_LASTDAY, profileid: wsProfileIds.p2, status: 'enrolled',
    workshopref: wsRef, participantworkshopref: pwLastDay, enrollmentdate: ago(20), ...tag,
  });

  const pwBase = {
    workshopref: wsRef, challenges: [], ...tag,
  };
  await pwActive.set({
    docid: wsEvergreenIds.PW_ACTIVE, profileid: wsProfileIds.p0, ...pwBase,
    evergreenaccessto: {
      extendworkshop: [{ extenduntill: endOfDay(WS_EVERGREEN_DAYS_LEFT), created: ago(2) }],
    },
  });
  await pwLapsed.set({
    docid: wsEvergreenIds.PW_LAPSED, profileid: wsProfileIds.p1, ...pwBase,
    evergreenaccessto: {
      extendworkshop: [{ extenduntill: endOfDay(-3), created: ago(10) }],
    },
  });
  // Ends TODAY at 23:59 — the boundary the day count is most likely to get wrong, and the reason
  // the rule counts calendar days rather than elapsed hours. Must read "Last day", never "0 days".
  await pwLastDay.set({
    docid: wsEvergreenIds.PW_LASTDAY, profileid: wsProfileIds.p2, ...pwBase,
    evergreenaccessto: {
      extendworkshop: [{ extenduntill: endOfDay(0), created: ago(1) }],
    },
  });
}

/** Remove the evergreen world (teardown only). */
export async function clearEvergreenExtended(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const drop = (col: string, id: string) => db.collection(col).doc(id).delete().catch(() => undefined);
  await Promise.all([
    drop('workshopconfiguration', wsEvergreenIds.WORKSHOP),
    drop('workshop participant enrolled', wsEvergreenIds.ENR_ACTIVE),
    drop('workshop participant enrolled', wsEvergreenIds.ENR_LAPSED),
    drop('workshop participant enrolled', wsEvergreenIds.ENR_LASTDAY),
    drop('participant workshop', wsEvergreenIds.PW_ACTIVE),
    drop('participant workshop', wsEvergreenIds.PW_LAPSED),
    drop('participant workshop', wsEvergreenIds.PW_LASTDAY),
  ]);
}

// =================================================================================================
// 2026-10-09 — EiFlix App Logs: web sign-ins (`eiflixweb: true`) join the app sign-ins.
// =================================================================================================

export const wsWebLoginIds = {
  webToday: `${RUN}_ll_today_web`,
  webFlagFalse: `${RUN}_ll_today_webfalse`,
};

/** The version strings WS-51 identifies its rows by — unique, so no other seed row collides. */
export const wsWebLoginVersions = { web: '4.0.0', notWeb: '8.8.8' };

/**
 * PRECONDITION for the web-login rows, kept SEPARATE from seedLoginLogs() because WS-31 asserts
 * exact tallies off that seed ("2 of 2 unique people", four rows in 30D, "1–4 of 4").
 *
 *   webToday     — `eiflixweb: true`, NO `app` field at all (how the web client really writes it),
 *                  and a `device_os` of 'android' on purpose: the table must still read 'web',
 *                  because the flag says where the session happened and the other field is stale.
 *   webFlagFalse — another product WITH `eiflixweb: false`. The sharp negative control for this
 *                  change: a present-but-false flag must not let a non-EiFlix row onto the table.
 */
export async function seedWebLoginLogs(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const T = admin.firestore.Timestamp;
  const now = T.fromDate(new Date());
  const put = (id: string, data: any) =>
    db.collection('loginlog').doc(id).set({ docid: id, ...data, testrunid: RUN, _testdata: true });
  await Promise.all([
    put(wsWebLoginIds.webToday, {
      eiflixweb: true, profileid: wsProfileIds.p0, date: now,
      device_os: 'android', current_version: wsWebLoginVersions.web,
    }),
    put(wsWebLoginIds.webFlagFalse, {
      app: 'SolarVoice', eiflixweb: false, profileid: wsProfileIds.p1, date: now,
      device_os: 'ios', current_version: wsWebLoginVersions.notWeb,
    }),
  ]);
}

/** Undo seedWebLoginLogs. */
export async function clearWebLoginLogs(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  await Promise.all(Object.values(wsWebLoginIds).map(id =>
    db.collection('loginlog').doc(id).delete().catch(() => undefined)));
}

// =================================================================================================
// 2026-10-09 — EiFlix Report: unique users per surface.
// =================================================================================================

export const wsReportLoginIds = { p1Android: `${RUN}_ll_today_p1_android` };

/**
 * PRECONDITION for the report's MOBILE TOTAL. The other seeders give each person one surface, so
 * the union and the sum happen to agree and a broken dedup would pass. This puts p1 — who already
 * has an iOS sign-in today — on Android as well, so Android + iOS is 5 while the true unique total
 * is 4. Only correct deduplication produces 4.
 *
 * Run alongside seedLoginLogs() + seedWebLoginLogs() + seedUserTypeLoginLogs(); today then holds:
 *   android      p0, p1, NU_A              → 3  (NU_A is the one NEW user)
 *   ios          p1, NU_C                  → 2  (NU_C has movedtoexist:true, so it is EXISTING)
 *   mobile total p0, p1, NU_A, NU_C        → 4  (NOT 5)
 *   web          p0                        → 1  (p0 is on Android AND web — counted in both)
 */
export async function seedReportLoginLogs(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const T = admin.firestore.Timestamp;
  await db.collection('loginlog').doc(wsReportLoginIds.p1Android).set({
    docid: wsReportLoginIds.p1Android, app: 'EiFlix', profileid: wsProfileIds.p1,
    date: T.fromDate(new Date()), device_os: 'android', current_version: '5.0.0',
    testrunid: RUN, _testdata: true,
  });
}

/** Undo seedReportLoginLogs. */
export async function clearReportLoginLogs(): Promise<void> {
  const admin = seed.initAdmin();
  await admin.firestore().collection('loginlog').doc(wsReportLoginIds.p1Android)
    .delete().catch(() => undefined);
}

// =================================================================================================
// 2026-10-09 — EiFlix Report: Total Content Consumption.
// =================================================================================================

export const wsConsumptionIds = {
  appExisting: `${RUN}_ca_cons_app_existing`,
  appNew: `${RUN}_ca_cons_app_new`,
  webExisting: `${RUN}_ca_cons_web_existing`,
  otherPlatform: `${RUN}_ca_cons_other`,
};

/**
 * Seconds chosen so the rendered durations are unmistakable and cannot collide with any other
 * number on the dashboard:
 *   app existing  3661s  =  1 hours 01 minutes 01 seconds
 *   app new       7322s  =  2 hours 02 minutes 02 seconds
 *   app TOTAL    10983s  =  3 hours 03 minutes 03 seconds   (the sum, which the app must compute)
 *   web existing  3723s  =  1 hours 02 minutes 03 seconds
 */
export const wsConsumptionSeconds = { appExisting: 3661, appNew: 7322, webExisting: 3723 };
export const wsConsumptionText = {
  appExisting: '1 hours 01 minutes 01 seconds',
  appNew: '2 hours 02 minutes 02 seconds',
  appTotal: '3 hours 03 minutes 03 seconds',
  webExisting: '1 hours 02 minutes 03 seconds',
  webNew: '0 hours 00 minutes 00 seconds',
  // `from` split. The app's two rows are eiflixworkshop (3661s) and eiflixcontent (7322s); the
  // web's single row is eiflixworkshop, so web library must stay at zero.
  appWorkshop: '1 hours 01 minutes 01 seconds',
  appLibrary: '2 hours 02 minutes 02 seconds',
  webWorkshop: '1 hours 02 minutes 03 seconds',
  webLibrary: '0 hours 00 minutes 00 seconds',
};

/**
 * PRECONDITION for Total Content Consumption: `content analytics` rows dated TODAY, one per case.
 *
 *   appExisting   platform_name 'eiflixapp',  p0 (participant metadata → existing)
 *   appNew        platform_name 'EiflixApp',  NU_A (new_user_data, not moved → NEW) — and the MIXED
 *                 CASE is deliberate: platform matching must be case-insensitive, so this row has
 *                 to land in the same bucket as the lowercase one.
 *   webExisting   platform_name 'Eiflixweb',  p0
 *   otherPlatform platform_name 'SolarVoice', a big number that must NOT appear anywhere.
 *
 * Run alongside the base content seed. These ids are run-scoped and swept by the same teardown.
 */
export async function seedConsumption(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const T = admin.firestore.Timestamp;
  const today = T.fromDate(new Date());
  const tag = { testrunid: RUN, _testdata: true };
  const put = (id: string, platform_name: string, totaltimespend: number, profileid: string, from?: string) =>
    db.collection('content analytics').doc(id).set({
      docid: id, platform_name, totaltimespend, profileid, type: 'eiflixcontent',
      ...(from ? { from } : {}),
      videoid: `${RUN}_vid_cons`, videoname: `TEST_VID_CONS_${RUN}`, logdate: today, ...tag,
    });
  await Promise.all([
    // `from` is set so the workshop/library split has distinct, non-equal figures to prove, and
    // EiflixWorkshop is mixed-case for the same reason EiflixApp is.
    put(wsConsumptionIds.appExisting, 'eiflixapp', wsConsumptionSeconds.appExisting, wsProfileIds.p0, 'EiflixWorkshop'),
    put(wsConsumptionIds.appNew, 'EiflixApp', wsConsumptionSeconds.appNew, wsAddIds.NU_A, 'eiflixcontent'),
    put(wsConsumptionIds.webExisting, 'Eiflixweb', wsConsumptionSeconds.webExisting, wsProfileIds.p0, 'eiflixworkshop'),
    put(wsConsumptionIds.otherPlatform, 'SolarVoice', 99999, wsProfileIds.p1, 'eiflixworkshop'),
  ]);
}

/** Undo seedConsumption. */
export async function clearConsumption(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  await Promise.all(Object.values(wsConsumptionIds).map(id =>
    db.collection('content analytics').doc(id).delete().catch(() => undefined)));
}

// =================================================================================================
// 2026-10-09 — EiFlix Report: Purchases & Signups.
// =================================================================================================

export const wsPurchaseIds = {
  nuJourneyToday: `${RUN}_nu_pur_journey`,
  nuJoinedToday: `${RUN}_nu_pur_joined`,
  payCaptured: `${RUN}_wpl_captured`,
  payCapturedTwo: `${RUN}_wpl_captured2`,
  payFailed: `${RUN}_wpl_failed`,
  payOld: `${RUN}_wpl_old`,
};

/**
 * PRECONDITION for Journey Purchased / New Users Joined / Masterclass Purchase.
 *
 * The two new_user_data rows are deliberately NOT symmetric — each carries the counted field in
 * the window and the OTHER field far outside it. movedon and created live on the same documents,
 * so a count that read the wrong field would otherwise still return a plausible number:
 *
 *   nuJourneyToday  movedon = today, created = 300 days ago  → Journey Purchased only
 *   nuJoinedToday   created = today, movedon = 300 days ago  → New Users Joined only
 *
 * The payment log has three captured-status cases and two that must not count:
 *   payCaptured / payCapturedTwo  datetime today, status 'captured'  → both count
 *   payFailed                     datetime today, status 'failed'    → excluded by the IF
 *   payOld                        datetime 200 days ago, 'captured'  → excluded by the WHERE
 */
export async function seedPurchases(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const T = admin.firestore.Timestamp;
  const tag = { testrunid: RUN, _testdata: true };
  const now = T.fromDate(new Date());
  const longAgo = (days: number) => {
    const d = new Date(); d.setDate(d.getDate() - days); return T.fromDate(d);
  };

  await db.collection('new_user_data').doc(wsPurchaseIds.nuJourneyToday).set({
    docid: wsPurchaseIds.nuJourneyToday, name: `WS Journey Buyer ${RUN}`,
    email: `journey.${RUN}@example.com`, movedon: now, created: longAgo(300), ...tag,
  });
  await db.collection('new_user_data').doc(wsPurchaseIds.nuJoinedToday).set({
    docid: wsPurchaseIds.nuJoinedToday, name: `WS Fresh Joiner ${RUN}`,
    email: `joined.${RUN}@example.com`, created: now, movedon: longAgo(300), ...tag,
  });

  const pay = (id: string, datetime: any, status: string) =>
    db.collection('workshoppaymentlog').doc(id).set({
      docid: id, datetime, status, profileid: wsProfileIds.p0, ...tag,
    });
  await Promise.all([
    pay(wsPurchaseIds.payCaptured, now, 'captured'),
    pay(wsPurchaseIds.payCapturedTwo, now, 'captured'),
    pay(wsPurchaseIds.payFailed, now, 'failed'),
    pay(wsPurchaseIds.payOld, longAgo(200), 'captured'),
  ]);
}

/** Undo seedPurchases. */
export async function clearPurchases(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const drop = (col: string, id: string) => db.collection(col).doc(id).delete().catch(() => undefined);
  await Promise.all([
    drop('new_user_data', wsPurchaseIds.nuJourneyToday),
    drop('new_user_data', wsPurchaseIds.nuJoinedToday),
    drop('workshoppaymentlog', wsPurchaseIds.payCaptured),
    drop('workshoppaymentlog', wsPurchaseIds.payCapturedTwo),
    drop('workshoppaymentlog', wsPurchaseIds.payFailed),
    drop('workshoppaymentlog', wsPurchaseIds.payOld),
  ]);
}

/**
 * Independent oracles for the Purchases & Signups counts.
 *
 * The report's numbers are over WHOLE collections, and the shared emulator holds other runs'
 * `new_user_data` and `workshoppaymentlog` rows (the same reason WS-30 uses a floor rather than an
 * equality). Asserting a literal count would pass or fail on whatever else happens to be seeded.
 *
 * So the test computes the same population itself, with the Admin SDK, and requires the app to
 * agree. Two separate computations over one population — the test never reads the app's own number
 * back into its expectation.
 *
 * The window mirrors the component's: local midnight `days - 1` days back, through end of today.
 */
function reportWindow(days: number): { start: Date; end: Date } {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (days - 1));
  const end = new Date();
  end.setHours(23, 59, 59, 999);
  return { start, end };
}

const asDate = (v: any): Date | null => {
  if (!v) return null;
  if (typeof v.toDate === 'function') return v.toDate();
  if (typeof v._seconds === 'number') return new Date(v._seconds * 1000);
  if (typeof v.seconds === 'number') return new Date(v.seconds * 1000);
  return null;
};

/** How many `new_user_data` docs carry `field` inside the window — counted by the TEST. */
export async function countNewUserDataInWindow(field: 'movedon' | 'created', days: number): Promise<number> {
  const admin = seed.initAdmin();
  const { start, end } = reportWindow(days);
  const snap = await admin.firestore().collection('new_user_data').get();
  let n = 0;
  snap.forEach((d: any) => {
    const at = asDate((d.data() || {})[field]);
    if (at && at >= start && at <= end) n++;
  });
  return n;
}

/** How many `workshoppaymentlog` docs are captured inside the window — counted by the TEST. */
export async function countCapturedPayments(days: number): Promise<number> {
  const admin = seed.initAdmin();
  const { start, end } = reportWindow(days);
  const snap = await admin.firestore().collection('workshoppaymentlog').get();
  let n = 0;
  snap.forEach((d: any) => {
    const data = d.data() || {};
    if (String(data['status'] ?? '').trim().toLowerCase() !== 'captured') return;
    const at = asDate(data['datetime']);
    if (at && at >= start && at <= end) n++;
  });
  return n;
}

/**
 * Independent oracle for Web App Users, which moved from `loginlog` to `content analytics`
 * (platform_name 'Eiflixweb') on 2026-10-09.
 *
 * Counted by the TEST over the whole collection, because the shared emulator also holds other
 * runs' analytics rows — the same reason WS-54 stopped asserting literal counts.
 */
export async function countWebUsersFromAnalytics(days: number): Promise<number> {
  const admin = seed.initAdmin();
  const { start, end } = reportWindow(days);
  const snap = await admin.firestore().collection('content analytics').get();
  const ids = new Set<string>();
  snap.forEach((d: any) => {
    const data = d.data() || {};
    if (String(data['platform_name'] ?? '').trim().toLowerCase() !== 'eiflixweb') return;
    if (!(Number(data['totaltimespend']) > 0)) return;
    const pid = String(data['profileid'] ?? '').trim();
    if (!pid) return;
    const at = asDate(data['logdate']);
    if (at && at >= start && at <= end) ids.add(pid);
  });
  return ids.size;
}

// =================================================================================================
// 2026-10-12 — /newusersprofile: the created-date range + the two-option conversion filter.
// =================================================================================================

/**
 * PRECONDITION for the conversion filter (WS-57): one of the three seeded new users is flipped to
 * "moved over to existing users", the other is deliberately left alone.
 *
 *   NU_C — `movedtoexist: true`  → the Converted side
 *   NU_A — no `movedtoexist`     → the Not-converted side
 *
 * Two docs on opposite sides is what makes the case two-sided: the SAME pair has to swap visibility
 * when the option flips, so neither option can pass by accident on a table that filtered nothing.
 *
 * NU_C is the doc this suite already treats as mutable (resetNewUserTags / seedUserTypeLoginLogs).
 * Only `movedtoexist` is touched — `movedon` is left alone on purpose, so the purchases oracles in
 * the ops-dashboard suite (WS-54) see no change. Restored by clearConvertedNewUser().
 */
export async function seedConvertedNewUser(): Promise<void> {
  const admin = seed.initAdmin();
  await admin.firestore().collection('new_user_data').doc(wsAddIds.NU_C)
    .set({ movedtoexist: true }, { merge: true });
}

/** Undo seedConvertedNewUser: put NU_C back to "not moved". */
export async function clearConvertedNewUser(): Promise<void> {
  const admin = seed.initAdmin();
  const FV = admin.firestore.FieldValue;
  await admin.firestore().collection('new_user_data').doc(wsAddIds.NU_C)
    .set({ movedtoexist: FV.delete() }, { merge: true });
}

/**
 * The local calendar day `seed-workshops.js at(offset)` used, formatted the way the app's date inputs
 * parse it (NativeDateAdapter → Date.parse, so M/D/YYYY is read as LOCAL midnight; an ISO yyyy-mm-dd
 * would be read as UTC and could land on the previous day).
 *
 * Built with the same setDate() arithmetic as the seed, so the test and the seed cannot disagree
 * about which day a row belongs to.
 */
export function wsSeedDayMDY(dayOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  d.setHours(9, 0, 0, 0);
  return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`;
}

// =================================================================================================
// 2026-10-12 — Users section date range on /eiflixoperationsdashboard (WS-58).
// =================================================================================================

/**
 * The window the Users section builds: `days` back from today at local midnight, through the end of
 * today. 0 = Today. Written out rather than reusing reportWindow() on purpose — the EiFlix Report's
 * 7D starts at today-6, the Users range (like Engagement) starts at today-7, and silently borrowing
 * the wrong one would make this oracle agree with a bug.
 */
function usersRangeBounds(days: number): { start: Date; end: Date } {
  const start = new Date();
  const end = new Date();
  start.setDate(start.getDate() - days);
  start.setHours(0, 0, 0, 0);
  end.setHours(23, 59, 59, 999);
  return { start, end };
}

/**
 * Independent oracle for the Total New Users card: `new_user_data` rows that never moved across,
 * optionally narrowed to a signup window. `days === null` means no date filter (the All state).
 *
 * Counted by the TEST over the WHOLE collection, because that is the population the card counts —
 * the shared emulator holds other runs' rows and a run-scoped count would not match (WS-54).
 */
export async function countNewUsersCard(days: number | null): Promise<number> {
  const admin = seed.initAdmin();
  const snap = await admin.firestore().collection('new_user_data').get();
  const win = days === null ? null : usersRangeBounds(days);
  let n = 0;
  snap.forEach((d: any) => {
    const data = d.data() || {};
    if (data['movedtoexist'] === true) return;
    if (!win) { n++; return; }
    const at = asDate(data['created']);
    if (at && at >= win.start && at <= win.end) n++;
  });
  return n;
}

/**
 * Independent oracle for the New Users to Paid card: rows that DID move across, optionally narrowed
 * by the MOVE date (never the signup date — that distinction is the point of WS-58).
 */
export async function countPaidCard(days: number | null): Promise<number> {
  const admin = seed.initAdmin();
  const snap = await admin.firestore().collection('new_user_data').get();
  const win = days === null ? null : usersRangeBounds(days);
  let n = 0;
  snap.forEach((d: any) => {
    const data = d.data() || {};
    if (data['movedtoexist'] !== true) return;
    if (!win) { n++; return; }
    const at = asDate(data['movedon']);
    if (at && at >= win.start && at <= win.end) n++;
  });
  return n;
}

/** 'yyyy-MM-dd' for a day offset — the value an <input type="date"> holds. */
export function wsDateInputValue(dayOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * PRECONDITION for WS-58's paid side: NU_C moved across TODAY while its signup stays 3 days old.
 * The asymmetry is deliberate — a card that filtered on the signup date instead of the move date
 * would drop this row from Today, so the case can tell the two fields apart.
 *
 * Restored by clearUsersRangePaid(). `movedon` is a field WS-54's oracles read, which is safe here
 * because the suite runs serially (workers: 1) and those oracles recompute from Firestore.
 */
export async function seedUsersRangePaid(): Promise<void> {
  const admin = seed.initAdmin();
  const T = admin.firestore.Timestamp;
  await admin.firestore().collection('new_user_data').doc(wsAddIds.NU_C)
    .set({ movedtoexist: true, movedon: T.fromDate(new Date()) }, { merge: true });
}

/** Undo seedUsersRangePaid: NU_C back to "never moved", with no move date. */
export async function clearUsersRangePaid(): Promise<void> {
  const admin = seed.initAdmin();
  const FV = admin.firestore.FieldValue;
  await admin.firestore().collection('new_user_data').doc(wsAddIds.NU_C)
    .set({ movedtoexist: FV.delete(), movedon: FV.delete() }, { merge: true });
}

// =================================================================================================
// 2026-10-13 — Master Class Purchase card in the Users section (WS-60).
// =================================================================================================

export const wsMasterclassIds = {
  capNew: `${RUN}_mc_cap_new`,     // captured, today, NU_A (a new user)  → tagged New User
  capPm: `${RUN}_mc_cap_pm`,       // captured, today, p0 (a participant) → NOT tagged
  capOld: `${RUN}_mc_cap_old`,     // captured, 40 days ago               → in All, outside 30D
  failed: `${RUN}_mc_failed`,      // status 'failed', NU_C, today        → NEGATIVE CONTROL: never shown
};
export const wsMasterclassAmounts = { capNew: 499, capPm: 1500, capOld: 2999, failed: 777 };
export const wsMasterclassJourney = `BIG Journey ${RUN}`;

/**
 * Four payments against the seeded W_DASH workshop (an existing doc, read-only elsewhere, so no other
 * suite's workshop counts move). The failed row's payer (NU_C) appears in NO captured row, so if the
 * card ever shows NU_C it can only be because the status filter let a non-captured payment through.
 */
export async function seedMasterclassPayments(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const T = admin.firestore.Timestamp;
  const tag = { testrunid: RUN, _testdata: true };
  const ref = db.collection('workshopconfiguration').doc(wsIds.W_DASH);
  const daysAgo = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return T.fromDate(d); };
  const put = (id: string, status: string, profileid: string, amountRupees: number, datetime: any) =>
    db.collection('workshoppaymentlog').doc(id).set({ docid: id, status, profileid, amountRupees, datetime, workshopref: ref, ...tag });
  await Promise.all([
    put(wsMasterclassIds.capNew, 'captured', wsAddIds.NU_A, wsMasterclassAmounts.capNew, daysAgo(0)),
    put(wsMasterclassIds.capPm, 'captured', wsProfileIds.p0, wsMasterclassAmounts.capPm, daysAgo(0)),
    put(wsMasterclassIds.capOld, 'captured', wsAddIds.NU_B, wsMasterclassAmounts.capOld, daysAgo(40)),
    put(wsMasterclassIds.failed, 'failed', wsAddIds.NU_C, wsMasterclassAmounts.failed, daysAgo(0)),
    // p0's journey doc names itself in `journeyname`; the dashboard reads `journey`. Give it one for
    // this case so the participant row has a journey to show. Removed by clearMasterclassPayments().
    db.collection('journey').doc(wsAddIds.JRN_BIG).set({ journey: wsMasterclassJourney }, { merge: true }),
  ]);
}

export async function clearMasterclassPayments(): Promise<void> {
  const admin = seed.initAdmin();
  await admin.firestore().collection('journey').doc(wsAddIds.JRN_BIG)
    .set({ journey: admin.firestore.FieldValue.delete() }, { merge: true });
  await Promise.all(Object.values(wsMasterclassIds).map(id =>
    admin.firestore().collection('workshoppaymentlog').doc(id).delete().catch(() => undefined)));
}

/** Captured payments in the Users-range window (null = All), counted by the TEST over the whole collection. */
export async function countCapturedForUsersRange(days: number | null): Promise<number> {
  const admin = seed.initAdmin();
  const snap = await admin.firestore().collection('workshoppaymentlog').where('status', '==', 'captured').get();
  const win = days === null ? null : usersRangeBounds(days);
  let n = 0;
  snap.forEach((d: any) => {
    if (!win) { n++; return; }
    const at = asDate((d.data() || {})['datetime']);
    if (at && at >= win.start && at <= win.end) n++;
  });
  return n;
}

/** Sum of amountRupees over captured payments in the Users-range window (non-numeric counts as 0, as the card does). */
export async function sumCapturedForUsersRange(days: number | null): Promise<number> {
  const admin = seed.initAdmin();
  const snap = await admin.firestore().collection('workshoppaymentlog').where('status', '==', 'captured').get();
  const win = days === null ? null : usersRangeBounds(days);
  let sum = 0;
  snap.forEach((d: any) => {
    const data = d.data() || {};
    if (win) {
      const at = asDate(data['datetime']);
      if (!(at && at >= win.start && at <= win.end)) return;
    }
    const n = Number(data['amountRupees']);
    sum += Number.isFinite(n) ? n : 0;
  });
  return sum;
}

// =================================================================================================
// 2026-10-13 — Device Breakdown From–To (WS-61).
// =================================================================================================

/** 'yyyy-MM-dd' for a day offset — the register's doc-id format, and an <input type=date> value. */
export function wsDbDayKey(dayOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Two platform names no real device writes, so no other page in the emulator can contribute to them. */
export const wsDbPlatforms = { recent: 'WS61Recent', older: 'WS61Older' };

/**
 * Register pages 20 and 50 days back — outside the 7-day window the dashboard heals (and rewrites) on
 * load, inside the 90 days it reads. Written with merge and only under `platforms.<our name>`, so an
 * existing page for those days keeps everything else, and `profileids` is never touched (Non-Active
 * reads that, and must not see these seconds).
 *   -20d  WS61Recent  2h   → inside 1M
 *   -50d  WS61Older   1h   → outside 1M, inside 2M
 */
export async function seedDeviceBreakdownPages(): Promise<void> {
  const admin = seed.initAdmin();
  const col = admin.firestore().collection('eiflixdailywatchers');
  await Promise.all([
    col.doc(wsDbDayKey(-20)).set({ platforms: { [wsDbPlatforms.recent]: { [wsProfileIds.p0]: 7200 } } }, { merge: true }),
    col.doc(wsDbDayKey(-50)).set({ platforms: { [wsDbPlatforms.older]: { [wsProfileIds.p1]: 3600 } } }, { merge: true }),
  ]);
}

export async function clearDeviceBreakdownPages(): Promise<void> {
  const admin = seed.initAdmin();
  const FV = admin.firestore.FieldValue;
  const col = admin.firestore().collection('eiflixdailywatchers');
  await Promise.all([
    col.doc(wsDbDayKey(-20)).set({ platforms: { [wsDbPlatforms.recent]: FV.delete() } }, { merge: true }).catch(() => undefined),
    col.doc(wsDbDayKey(-50)).set({ platforms: { [wsDbPlatforms.older]: FV.delete() } }, { merge: true }).catch(() => undefined),
  ]);
}

// =================================================================================================
// 2026-10-13 — profileid in the SendmessagesComponent WhatsApp payload (WDC-14 / WS-63), and a
// dependency-free .xlsx reader for the panel-export checks (WS-60 / WS-62).
// =================================================================================================

/** A WATI endpoint that exists only inside the test browser — every request to it is answered by a route. */
export const wsWatiEndpoint = 'https://wati.e2e.test';
/** The one template the stubbed WATI offers. No custom params, so the form is valid once it is picked. */
export const wsWatiTemplate = 'e2e_progress_tpl';

/**
 * SendmessagesComponent reads `classify/wati` in TWO shapes before it will list templates:
 * initWatiConfig() reads `wati[0]` and gives up if it is missing; loadTemplates() reads `['101723']`.
 * Both point at the in-browser endpoint above, so no request can reach the real WATI. Merged and
 * removed field-by-field, so an existing document keeps anything else it holds.
 */
export async function seedWatiConfig(): Promise<void> {
  const admin = seed.initAdmin();
  const cfg = { watitoken: 'e2e-token', endpoint: wsWatiEndpoint };
  await admin.firestore().collection('classify').doc('wati').set({ wati: [cfg], '101723': cfg }, { merge: true });
}

export async function clearWatiConfig(): Promise<void> {
  const admin = seed.initAdmin();
  const FV = admin.firestore.FieldValue;
  await admin.firestore().collection('classify').doc('wati')
    .set({ wati: FV.delete(), '101723': FV.delete() }, { merge: true }).catch(() => undefined);
}

/**
 * Answer the dialog's template request with one UTILITY template, and capture the bulk-send POST the
 * screen makes to `workshopprogressmessage`. Where that POST goes depends on the machine and the branch: older senders read
 * environment.development, which is the emulator's copy in CI but may be a REAL project on a developer's Mac. So it is
 * matched by its body, never by URL, and answered here: never press Send in a test without this.
 */
export async function captureWorkshopProgressSend(page: Page): Promise<() => any | null> {
  let captured: any = null;
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
  await page.route(`${wsWatiEndpoint}/**`, async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    return route.fulfill({
      status: 200, headers: cors, contentType: 'application/json',
      body: JSON.stringify({ messageTemplates: [
        { elementName: wsWatiTemplate, status: 'APPROVED', type: 'template', category: 'UTILITY', customParams: [] },
      ] }),
    });
  });
  await page.route('**/*', async (route) => {
    const req = route.request();
    const body = req.method() === 'POST' ? req.postData() : null;
    if (body && /"type"\s*:\s*"(whatsapp|mail)"/.test(body) && /"(participants|recipients)"/.test(body)) {
      captured = JSON.parse(body);
      return route.fulfill({ status: 200, contentType: 'application/json',
        body: JSON.stringify({ successCount: 1, failureCount: 0, broadcastName: 'e2e' }) });
    }
    return route.fallback();
  });
  return () => captured;
}

/**
 * Read the first sheet of an .xlsx into rows of cell values — no dependency, just the zip container
 * and the sheet XML. Handles stored and deflated entries, and shared / inline / str / numeric cells,
 * which covers what SheetJS writes. The hub has no SheetJS, which is why WS-55 could only check size.
 */
export function readXlsxRows(file: string): (string | number)[][] {
  const zlib = require('zlib');
  const buf: Buffer = require('fs').readFileSync(file);
  let eocd = buf.length - 22;
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error('readXlsxRows: not a zip file');
  const entries = new Map<string, Buffer>();
  let p = buf.readUInt32LE(eocd + 16);
  for (let i = 0, n = buf.readUInt16LE(eocd + 10); i < n; i++) {
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28), extraLen = buf.readUInt16LE(p + 30), commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(start, start + size);
    entries.set(name, method === 8 ? zlib.inflateRawSync(raw) : raw);
    p += 46 + nameLen + extraLen + commentLen;
  }
  const xml = (n: string) => entries.get(n)?.toString('utf8') ?? '';
  const unesc = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  const shared = [...xml('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)]
    .map((m) => unesc([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join('')));
  const sheetName = [...entries.keys()].find((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k)) || 'xl/worksheets/sheet1.xml';
  const colIndex = (ref: string) => ref.replace(/\d+/g, '').split('').reduce((a, c) => a * 26 + c.charCodeAt(0) - 64, 0) - 1;
  const rows: (string | number)[][] = [];
  for (const r of xml(sheetName).matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const line: (string | number)[] = [];
    for (const c of r[1].matchAll(/<c r="([A-Z]+\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const t = (/t="([^"]+)"/.exec(c[2]) || [])[1];
      const inner = c[3] || '';
      const v = (/<v>([\s\S]*?)<\/v>/.exec(inner) || [])[1];
      let value: string | number = '';
      if (t === 's') value = shared[Number(v)] ?? '';
      else if (t === 'inlineStr') value = unesc([...inner.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join(''));
      else if (t === 'str' || t === 'b' || t === 'e') value = unesc(v ?? '');
      else if (v !== undefined) value = Number(v);
      line[colIndex(c[1])] = value;
    }
    rows.push(Array.from(line, (x) => (x === undefined ? '' : x)));
  }
  return rows;
}

// Four new users for the Send WhatsApp dialog (2026-12-22; whatsapp-send-result.spec.ts, WSR-*). Own docs, so no other case's
// people change: two who get the message, one on delivery hold, one without a phone number.
const whatsappPerson = (key: string, name: string, phone: string) => ({ id: `${RUN}_wsr_${key}`, name: `${name} ${RUN}`, phone });
export const wsWhatsappPeople = {
  ASHA: whatsappPerson('asha', 'WSR Asha', '9999900021'),
  BALA: whatsappPerson('bala', 'WSR Bala', '9999900022'),
  HELD: whatsappPerson('held', 'WSR Chitra', '9999900023'),
  NO_PHONE: whatsappPerson('nophone', 'WSR Dev', ''),
};

export async function seedWhatsappPeople(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const tag = { testrunid: RUN, _testdata: true };
  const { HELD } = wsWhatsappPeople;
  await Promise.all([
    ...Object.values(wsWhatsappPeople).map(p => db.collection('new_user_data').doc(p.id).set({
      docid: p.id, name: p.name, email: `${p.id}@example.com`, phonenumber: p.phone, countryCode: '+91',
      enable: true, created: admin.firestore.Timestamp.now(), tags: [], ...tag })),
    db.collection('profile_data').doc(HELD.id).set({ profileid: HELD.id, deliveryonhold: true, ...tag }),
  ]);
}

export async function clearWhatsappPeople(): Promise<void> {
  const db = seed.initAdmin().firestore();
  await Promise.all([
    ...Object.values(wsWhatsappPeople).map(p => db.collection('new_user_data').doc(p.id).delete().catch(() => undefined)),
    db.collection('profile_data').doc(wsWhatsappPeople.HELD.id).delete().catch(() => undefined),
  ]);
}

/** Delivery hold as a new user's details dialog saves it: on the new user, not on a profile. */
export async function holdWhatsappPerson(id: string, onHold: boolean): Promise<void> {
  await seed.initAdmin().firestore().collection('new_user_data').doc(id).set({ deliveryonhold: onHold }, { merge: true });
}

/** More people than fit in one request to the send function (200). All of them carry the same words in their name. */
export const wsWhatsappCrowd = { name: 'WSR Crowd', size: 203 };
const crowdIds = Array.from({ length: wsWhatsappCrowd.size }, (_, i) => `${RUN}_wsr_crowd_${i}`);

export async function seedWhatsappCrowd(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore(), batch = db.batch();
  crowdIds.forEach((id, i) => batch.set(db.collection('new_user_data').doc(id), {
    docid: id, name: `${wsWhatsappCrowd.name} ${String(i + 1).padStart(3, '0')}`, email: `${id}@example.com`, phonenumber: String(9999800000 + i),
    countryCode: '+91', enable: true, created: admin.firestore.Timestamp.now(), tags: [], testrunid: RUN, _testdata: true }));
  await batch.commit();
}

export async function clearWhatsappCrowd(): Promise<void> {
  const db = seed.initAdmin().firestore(), batch = db.batch();
  crowdIds.forEach(id => batch.delete(db.collection('new_user_data').doc(id)));
  await batch.commit();
}

/** The WhatsApp dialog's title: "Send WhatsApp" since the redesign of 2026-12-22, "Send Message" on branches without it. */
export const WATI_DIALOG_TITLE = /^\s*Send (WhatsApp|Message)\s*$/;

const isNewWatiDialog = async (composer: Locator) => (await composer.getByRole('heading', { name: 'Send WhatsApp', exact: true }).count()) > 0;

/** Pick the stubbed template in SendmessagesComponent (the list arrives after the in-browser WATI answers). */
export async function pickWatiTemplate(page: Page, composer: Locator): Promise<void> {
  if (await isNewWatiDialog(composer)) {
    await composer.locator('button.wm-t-pick').filter({ hasText: wsWatiTemplate }).click();
    return;
  }
  await composer.locator('mat-select[formcontrolname="templateName"]').click();
  await page.locator('mat-option').filter({ hasText: wsWatiTemplate }).click();
}

/** Press Send. The redesigned dialog asks once more before anything goes out; the old one sends at once. */
export async function sendWatiMessage(composer: Locator): Promise<void> {
  const asks = await isNewWatiDialog(composer);
  await composer.locator('[data-testid="sen-send-whats-app-14"]').click();
  if (asks) await composer.locator('[data-testid="sen-confirm-send"]').click();
}

// =================================================================================================
// 2026-10-14 — Sale Achieved card (live workshops only) on the workshop dashboard (was WDC-15; since 2026-11-23 the
// WSD cases in workshop-dashboard-sale-dialog.spec.ts).
// =================================================================================================

/** Make W_DASH a live workshop for one case (`workshoptype` is the root creation field). */
export async function setDashWorkshopType(value: string): Promise<void> {
  const admin = seed.initAdmin();
  await admin.firestore().collection('workshopconfiguration').doc(wsIds.W_DASH).set({ workshoptype: value }, { merge: true });
}

/** Put W_DASH back as seeded — no `workshoptype` at all. */
export async function clearDashWorkshopType(): Promise<void> {
  const admin = seed.initAdmin();
  await admin.firestore().collection('workshopconfiguration').doc(wsIds.W_DASH)
    .set({ workshoptype: admin.firestore.FieldValue.delete() }, { merge: true });
}

/**
 * Three extra workshops for the /workshops Status and Type filters (WS-64): live on the web only,
 * live on EiFlix mobile only, and completed with every switch off. No `testrunid`, so WS-01's count of
 * the three base seeds is untouched; removed by clearListFilterWorkshops. PRECONDITION writes only.
 */
export const wsListFilterIds = {
  WEB: `${RUN}_W_list_web`,
  MOBILE: `${RUN}_W_list_mobile`,
  DONE: `${RUN}_W_list_done`,
};
export const wsListFilterTitles = {
  WEB: `Web Only Workshop ${RUN}`,
  MOBILE: `Mobile Only Workshop ${RUN}`,
  DONE: `Completed Workshop ${RUN}`,
};

export async function seedListFilterWorkshops(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const T = admin.firestore.Timestamp;
  const day = (n: number) => T.fromMillis(Date.now() + n * 86_400_000);
  const base = (id: string, title: string) => ({
    docid: id, atcmodel: null, categorybased: false, created: day(-3),
    detailpage: { type: 'workshop', title, shortdescription: 'seeded list filter',
      workshopStartDate: day(1), workshopEndDate: day(8), registrationStartDate: day(-4), registrationEndDate: day(0) },
  });
  await Promise.all([
    db.collection('workshopconfiguration').doc(wsListFilterIds.WEB).set({
      ...base(wsListFilterIds.WEB, wsListFilterTitles.WEB),
      active: false, webactive: true, eiflixmobileactive: false, workshopcompleted: false, workshoptype: 'cpworkshop' }),
    db.collection('workshopconfiguration').doc(wsListFilterIds.MOBILE).set({
      ...base(wsListFilterIds.MOBILE, wsListFilterTitles.MOBILE),
      active: false, webactive: false, eiflixmobileactive: true, workshopcompleted: false, workshoptype: 'evergreenworkshop' }),
    db.collection('workshopconfiguration').doc(wsListFilterIds.DONE).set({
      ...base(wsListFilterIds.DONE, wsListFilterTitles.DONE),
      active: false, webactive: false, eiflixmobileactive: false, workshopcompleted: true, workshoptype: 'liveworkshop' }),
  ]);
}

export async function clearListFilterWorkshops(): Promise<void> {
  const db = seed.initAdmin().firestore();
  await Promise.all(Object.values(wsListFilterIds).map(id => db.collection('workshopconfiguration').doc(id).delete()));
}

/**
 * Independent count for WS-03's upper bound: not-completed workshops with ANY of the three live
 * switches on, read straight from Firestore.
 */
export async function countLiveNotCompletedWorkshops(): Promise<number> {
  const snap = await seed.initAdmin().firestore().collection('workshopconfiguration').get();
  return snap.docs.filter(d => {
    const x = d.data();
    return x.workshopcompleted !== true && (x.active === true || x.webactive === true || x.eiflixmobileactive === true);
  }).length;
}

/** temporary_forms drafts the app autosaved for a delivery form, read from the firestore-forms EMULATOR db (WS-27). */
export async function formDraftsFor(formid: string): Promise<any[]> {
  const forms = seed.getFormsDb(seed.initAdmin());
  return (await forms.collection('temporary_forms').where('formid', '==', formid).get()).docs.map((d: any) => d.data());
}

/** Remove those drafts (the app writes them untagged, so the run-tag teardown cannot catch them). */
export async function deleteFormDraftsFor(formid: string): Promise<void> {
  const forms = seed.getFormsDb(seed.initAdmin());
  const snap = await forms.collection('temporary_forms').where('formid', '==', formid).get();
  await Promise.all(snap.docs.map((d: any) => d.ref.delete()));
}

/**
 * Total Enrolled export (WS-69, 2026-10-21). Two extra enrollments on W_DASH:
 *   ENR_NU    — NU_A, a genuine new user (new_user_data, no movedtoexist).
 *   ENR_MOVED — a person moved to existing (movedtoexist: true) with NO participant metadata doc
 *               yet. That shape had no `metadata` on its panel row and crashed the export
 *               ("reading 'email'") in production.
 * Removed by id in clearEnrolledExportCase. PRECONDITION writes only.
 */
export const wsExportIds = {
  MOVED: `${RUN}_pf_moved_nometa`,
  ENR_MOVED: `${RUN}_enr_moved_nometa`,
  ENR_NU: `${RUN}_enr_nu_a`,
};
export const wsExportPeople = {
  moved: { name: `Moved NoMeta ${RUN}`, email: `moved.nometa.${RUN}@example.com`, phone: '9888800001' },
  nu: { name: `NU Alpha ${RUN}`, email: `${wsAddIds.NU_A}@example.com`, phone: '9999900001' },
};

export async function seedEnrolledExportCase(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const now = admin.firestore.Timestamp.now();
  const dashRef = db.collection('workshopconfiguration').doc(wsIds.W_DASH);
  const p = wsExportPeople.moved;
  await Promise.all([
    db.collection('new_user_data').doc(wsExportIds.MOVED).set({
      docid: wsExportIds.MOVED, name: p.name, email: p.email, phonenumber: p.phone,
      movedtoexist: true, movedon: now, created: now,
    }),
    db.collection('workshop participant enrolled').doc(wsExportIds.ENR_MOVED).set({
      docid: wsExportIds.ENR_MOVED, profileid: wsExportIds.MOVED, status: 'enrolled', workshopref: dashRef, enrollmentdate: now,
    }),
    db.collection('workshop participant enrolled').doc(wsExportIds.ENR_NU).set({
      docid: wsExportIds.ENR_NU, profileid: wsAddIds.NU_A, status: 'enrolled', workshopref: dashRef, enrollmentdate: now,
    }),
  ]);
}

/** Two of the seeded newusertags docs (seed-workshops.js §tagDoc), by id and the name the app exports. */
export const wsExportTags = {
  segment: { id: `${RUN}_nut_seg`, name: `WS Segment ${RUN}` },
  venue: { id: `${RUN}_nut_loc`, name: `WS Venue ${RUN}` },
  ghost: `${RUN}_nut_deleted`,   // an id with no newusertags doc — must export as nothing
};

/**
 * PRECONDITION (on top of seedEnrolledExportCase): tag the enrolled docs. NU gets both real tags; the
 * moved person gets only an id whose tag doc does not exist. Removed with the docs by clearEnrolledExportCase.
 */
export async function tagEnrolledExportCase(movedTags: string[] = [wsExportTags.ghost]): Promise<void> {
  const db = seed.initAdmin().firestore();
  await Promise.all([
    db.collection('workshop participant enrolled').doc(wsExportIds.ENR_NU)
      .set({ tags: [wsExportTags.segment.id, wsExportTags.venue.id] }, { merge: true }),
    db.collection('workshop participant enrolled').doc(wsExportIds.ENR_MOVED)
      .set({ tags: movedTags }, { merge: true }),
  ]);
}

export async function clearEnrolledExportCase(): Promise<void> {
  const db = seed.initAdmin().firestore();
  await Promise.all([
    db.collection('new_user_data').doc(wsExportIds.MOVED).delete(),
    db.collection('workshop participant enrolled').doc(wsExportIds.ENR_MOVED).delete(),
    db.collection('workshop participant enrolled').doc(wsExportIds.ENR_NU).delete(),
  ]);
}

/** Minimal CSV reader for the dashboard exports (quoted fields, doubled quotes, CRLF). */
export function readCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(c => c !== ''));
}

/**
 * Hot Leads Today (WS-71, 2026-10-21): today's EiFlix viewing for three people. Hot means more than
 * 3h in total (the dashboard default):
 *   p0   4h   (participant metadata, journey JRN_BIG)  -> hot
 *   NU_A 3.5h (new user)                               -> hot
 *   p1   1h                                            -> NOT hot (negative control)
 * Removed by id in clearHotLeads. PRECONDITION writes only.
 */
export const wsHotLeadLogIds = [1, 2, 3].map(n => `${RUN}_hl_log${n}`);

export async function seedHotLeads(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const at = admin.firestore.Timestamp.fromDate(new Date(Date.now() - 60_000));   // today
  const log = (id: string, profileid: string, type: string, seconds: number) =>
    db.collection('content analytics').doc(id).set({
      profileid, videoid: `${RUN}_hl_video`, type, logdate: at, totaltimespend: seconds, totalruntime: 18000,
    });
  await Promise.all([
    log(wsHotLeadLogIds[0], wsProfileIds.p0, 'eiflix', 4 * 3600),
    log(wsHotLeadLogIds[1], wsAddIds.NU_A, 'eiflixcontent', 3.5 * 3600),
    log(wsHotLeadLogIds[2], wsProfileIds.p1, 'eiflix', 3600),
  ]);
}

export async function clearHotLeads(): Promise<void> {
  const db = seed.initAdmin().firestore();
  await Promise.all(wsHotLeadLogIds.map(id => db.collection('content analytics').doc(id).delete()));
}

// =================================================================================================
// 2026-11-02 — Engagement dashboard v2 (/engagementdashboardv2): content engagement, month by month.
// =================================================================================================

/**
 * A small world under two run-scoped journeys, so every journey row the spec asserts is its own:
 *   activeEngaged    active,     activejourney ALPHA,                             viewed THIS month from
 *                    'EiflixWorkshop' (5400 s) AND 'eiflixcontent' (1800 s) — 2h over two sources
 *   nonActiveLast    non active, no activejourney, lastcompletedjourney ALPHA,     viewed THIS month from
 *                    'eiflixworkshop' (600 s) — the same source as Asha's, spelt in lower case
 *   activeLastMonth  active,     activejourney ALPHA,                             viewed LAST month only
 *   expired          'expired',  activejourney ALPHA,                             viewed THIS month — NOT in the dashboard
 *   activeBeta       active,     activejourney BETA,                              never viewed
 *   farahFlip        non active, lastcompletedjourney GAMMA, completed journey ran 9 months ago .. the 15th of
 *                    LAST month -> Non active now, but ACTIVE last month (past months use the dates)
 *   gitaUndated      active,     activejourney GAMMA, no subscription dates -> counted now, left out of
 *                    last month
 * plus a view THIS month by a profile with no metadata at all (must be ignored).
 * FREE USERS (`new_user_data`, doc id = profileid, 2026-11-03):
 *   hari   signed up 2 months ago, viewed THIS month (900 s, eiflixcontent on eiflixapp) -> engaged free user
 *   ivy    signed up on the 1st of THIS month, never viewed -> free now, not yet a user last month
 *   jai    movedtoexist: true, viewed THIS month -> never a free user (negative control)
 *   Asha   ALSO has a new_user_data doc (not moved) -> still counted once, as paid (negative control)
 * Subscription dates (2026-11-03): Asha 2 months ago .. +10 months; Bala's completed journey ended on the 10th
 * two months ago (Non active last month); Chitra 3 months ago .. +9; Esha started on the 1st of THIS month
 * (not a customer last month -> BETA has no row last month).
 * Expected ALPHA this month: 3 people, 2 engaged, 1 not engaged, 67%. Last month: 1 engaged (Chitra).
 * From = eiflixcontent only: ALPHA 3 / 1 engaged (Asha) / 2 not engaged / 33%.
 * Platforms: Asha's workshop view is on 'EiflixApp', her content view on 'eiflixweb'; everyone else is on
 * 'eiflixapp'. Platform = eiflixweb only: ALPHA 3 / 1 (Asha) / 2 / 33%. From eiflixworkshop AND platform
 * eiflixweb: no single view matches both -> ALPHA 3 / 0 / 3 / 0%.
 */
export const wsEd2 = {
  JOURNEY_ALPHA: `${RUN}_J_ed2_alpha`,
  JOURNEY_BETA: `${RUN}_J_ed2_beta`,
  JOURNEY_GAMMA: `${RUN}_J_ed2_gamma`,
  ALPHA_NAME: `ED2 Alpha ${RUN}`,
  BETA_NAME: `ED2 Beta ${RUN}`,
  GAMMA_NAME: `ED2 Gamma ${RUN}`,
  people: {
    activeEngaged: { id: `${RUN}_ed2_asha`, name: `ED2 Asha ${RUN}`, email: `ed2.asha.${RUN}@example.test` },
    nonActiveLast: { id: `${RUN}_ed2_bala`, name: `ED2 Bala ${RUN}`, email: `ed2.bala.${RUN}@example.test` },
    activeLastMonth: { id: `${RUN}_ed2_chitra`, name: `ED2 Chitra ${RUN}`, email: `ed2.chitra.${RUN}@example.test` },
    expired: { id: `${RUN}_ed2_dev`, name: `ED2 Dev ${RUN}`, email: `ed2.dev.${RUN}@example.test` },
    activeBeta: { id: `${RUN}_ed2_esha`, name: `ED2 Esha ${RUN}`, email: `ed2.esha.${RUN}@example.test` },
    farahFlip: { id: `${RUN}_ed2_farah`, name: `ED2 Farah ${RUN}`, email: `ed2.farah.${RUN}@example.test` },
    gitaUndated: { id: `${RUN}_ed2_gita`, name: `ED2 Gita ${RUN}`, email: `ed2.gita.${RUN}@example.test` },
  },
  STRAY: `${RUN}_ed2_stray`,
  free: {
    hari: { id: `${RUN}_ed2_hari`, name: `ED2 Hari ${RUN}`, email: `ed2.hari.${RUN}@example.test` },
    ivy: { id: `${RUN}_ed2_ivy`, name: `ED2 Ivy ${RUN}`, email: `ed2.ivy.${RUN}@example.test` },
    jai: { id: `${RUN}_ed2_jai`, name: `ED2 Jai ${RUN}`, email: `ed2.jai.${RUN}@example.test` },
  },
  LOGS: [`${RUN}_ed2_log_asha`, `${RUN}_ed2_log_bala`, `${RUN}_ed2_log_chitra`, `${RUN}_ed2_log_dev`, `${RUN}_ed2_log_stray`, `${RUN}_ed2_log_asha2`,
    `${RUN}_ed2_log_hari`, `${RUN}_ed2_log_jai`],
  ASHA_SECONDS: 7200,
};

/** PRECONDITION writes only: two journeys, five metadata docs, five content views. */
export async function seedEd2World(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const T = admin.firestore.Timestamp;
  const tag = { testrunid: RUN, _testdata: true };
  const now = new Date();
  const thisMonth = T.fromDate(new Date(now.getFullYear(), now.getMonth(), 1, 10, 0, 0));
  const lastMonth = T.fromDate(new Date(now.getFullYear(), now.getMonth() - 1, 15, 10, 0, 0));
  const P = wsEd2.people;
  // A local date `months` from this month, on `day`, 10:00.
  const at = (months: number, day: number) => T.fromDate(new Date(now.getFullYear(), now.getMonth() + months, day, 10, 0, 0));
  const meta = (p: { id: string; name: string; email: string }, customerstatus: string, activejourney: string | null,
    lastcompletedjourney: string | null, dates: Record<string, any> = {}) =>
    db.collection('participant metadata').doc(p.id).set({
      profileid: p.id, name: p.name, email: p.email, countrycode: '+91', phonenumber: '9000000000',
      customerstatus, activejourney, lastcompletedjourney, ...dates, ...tag,
    });
  const view = (id: string, profileid: string, logdate: any, totaltimespend: number, from: string, platform_name: string) =>
    db.collection('content analytics').doc(id).set({
      docid: id, profileid, logdate, totaltimespend, from, platform_name, type: 'eiflixcontent',
      videoid: `${RUN}_vid_ed2`, videoname: `TEST_VID_ED2_${RUN}`, ...tag,
    });
  const [lAsha, lBala, lChitra, lDev, lStray, lAsha2, lHari, lJai] = wsEd2.LOGS;
  const F = wsEd2.free;
  const nud = (p: { id: string; name: string; email: string }, created: any, extra: Record<string, any> = {}) =>
    db.collection('new_user_data').doc(p.id).set({
      name: p.name, email: p.email, countryCode: '+91', phonenumber: '9000000001', created, ...extra, ...tag,
    });
  await Promise.all([
    db.collection('journey').doc(wsEd2.JOURNEY_ALPHA).set({ id: wsEd2.JOURNEY_ALPHA, journey: wsEd2.ALPHA_NAME, ...tag }),
    db.collection('journey').doc(wsEd2.JOURNEY_BETA).set({ id: wsEd2.JOURNEY_BETA, journey: wsEd2.BETA_NAME, ...tag }),
    db.collection('journey').doc(wsEd2.JOURNEY_GAMMA).set({ id: wsEd2.JOURNEY_GAMMA, journey: wsEd2.GAMMA_NAME, ...tag }),
    meta(P.activeEngaged, 'active', wsEd2.JOURNEY_ALPHA, null, { subscriptionstart: at(-2, 1), subscriptionend: at(10, 1) }),
    meta(P.nonActiveLast, 'non active', null, wsEd2.JOURNEY_ALPHA, { lastsubscriptionstart: at(-8, 1), lastsubscriptionend: at(-2, 10) }),
    meta(P.activeLastMonth, 'active', wsEd2.JOURNEY_ALPHA, null, { subscriptionstart: at(-3, 1), subscriptionend: at(9, 1) }),
    meta(P.expired, 'expired', wsEd2.JOURNEY_ALPHA, null, { subscriptionstart: at(-3, 1), subscriptionend: at(9, 1) }),
    meta(P.activeBeta, 'active', wsEd2.JOURNEY_BETA, null, { subscriptionstart: at(0, 1), subscriptionend: at(12, 1) }),
    meta(P.farahFlip, 'non active', null, wsEd2.JOURNEY_GAMMA, { lastsubscriptionstart: at(-9, 1), lastsubscriptionend: at(-1, 15) }),
    meta(P.gitaUndated, 'active', wsEd2.JOURNEY_GAMMA, null),
    view(lAsha, P.activeEngaged.id, thisMonth, 5400, 'EiflixWorkshop', 'EiflixApp'),
    view(lAsha2, P.activeEngaged.id, thisMonth, 1800, 'eiflixcontent', 'eiflixweb'),
    view(lBala, P.nonActiveLast.id, thisMonth, 600, 'eiflixworkshop', 'eiflixapp'),
    view(lChitra, P.activeLastMonth.id, lastMonth, 1200, 'eiflixcontent', 'eiflixapp'),
    view(lDev, P.expired.id, thisMonth, 900, 'EiflixWorkshop', 'eiflixapp'),
    view(lStray, wsEd2.STRAY, thisMonth, 300, 'eiflixcontent', 'eiflixweb'),
    nud(F.hari, at(-2, 1)),
    nud(F.ivy, at(0, 1)),
    nud(F.jai, at(-2, 1), { movedtoexist: true }),
    nud(P.activeEngaged, at(-2, 1)),
    view(lHari, F.hari.id, thisMonth, 900, 'eiflixcontent', 'eiflixapp'),
    view(lJai, F.jai.id, thisMonth, 900, 'eiflixcontent', 'eiflixapp'),
  ]);
}

/** Undo seedEd2World, by id. */
export async function clearEd2World(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  await Promise.all([
    ...[wsEd2.JOURNEY_ALPHA, wsEd2.JOURNEY_BETA, wsEd2.JOURNEY_GAMMA].map(id => db.collection('journey').doc(id).delete().catch(() => undefined)),
    ...Object.values(wsEd2.people).map(p => db.collection('participant metadata').doc(p.id).delete().catch(() => undefined)),
    ...[...Object.values(wsEd2.free), wsEd2.people.activeEngaged].map(p => db.collection('new_user_data').doc(p.id).delete().catch(() => undefined)),
    ...wsEd2.LOGS.map(id => db.collection('content analytics').doc(id).delete().catch(() => undefined)),
  ]);
}

/**
 * INDEPENDENT oracle for the headline cards, straight from Firestore: everyone in `participant metadata`
 * with customerstatus 'active' / 'non active' (optionally one of them), once per profile, and how many of
 * them have a `content analytics` view dated inside the LOCAL calendar month of `when` — optionally only
 * views whose `from` (and `platform_name`), trimmed and lower-cased, is one of `froms` (and `platforms`).
 * For a PAST month the status comes from each person's one subscription period (subscriptionstart/end,
 * else lastsubscriptionstart/end): ran on a day of the month = active, ended before it = non active, began
 * after it = not yet (left out), no dates = undated (left out). The current month uses customerstatus.
 * Free users: `new_user_data` docs with movedtoexist not true whose id is not in the paid population; in a
 * past month one whose `created` is after the month is not yet a user (left out, counted in notYet).
 * Its own code path — the spec never reads the app's numbers back into its expectation.
 */
export async function ed2Oracle(when: Date, status: 'all' | 'active' | 'non active' | 'free', froms: string[] = [], platforms: string[] = []):
  Promise<{ total: number; engaged: number; active: number; nonActive: number; free: number; notYet: number; undated: number }> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const T = admin.firestore.Timestamp;
  const start = new Date(when.getFullYear(), when.getMonth(), 1, 0, 0, 0, 0);
  const end = new Date(when.getFullYear(), when.getMonth() + 1, 0, 23, 59, 59, 999);
  const [metas, views, nuds] = await Promise.all([
    db.collection('participant metadata').where('customerstatus', 'in', ['active', 'non active']).get(),
    // Up to the last nanosecond of the month's final second — logdate is stored to the microsecond.
    db.collection('content analytics').where('logdate', '>=', T.fromDate(start))
      .where('logdate', '<=', new T(Math.floor(end.getTime() / 1000), 999_999_999)).get(),
    db.collection('new_user_data').get(),
  ]);
  const fromOk = (d: any) => !froms.length || froms.includes(String(d.get('from') ?? '').trim().toLowerCase());
  const platformOk = (d: any) => !platforms.length || platforms.includes(String(d.get('platform_name') ?? '').trim().toLowerCase());
  const viewed = new Set(views.docs.filter(d => fromOk(d) && platformOk(d)).map(d => String(d.get('profileid') ?? '')));
  const today = new Date();
  const past = when.getFullYear() * 12 + when.getMonth() < today.getFullYear() * 12 + today.getMonth();
  const asDate = (v: any): Date | null => (v && typeof v.toDate === 'function' ? v.toDate() : null);
  const placed = (d: any): string => {
    if (!past) return String(d.get('customerstatus'));
    const s = asDate(d.get('subscriptionstart')), e = asDate(d.get('subscriptionend'));
    const from = s || e ? s : asDate(d.get('lastsubscriptionstart'));
    const to = s || e ? e : asDate(d.get('lastsubscriptionend'));
    if (to && to.getTime() < start.getTime()) return 'non active';
    if (from && from.getTime() > end.getTime()) return 'notyet';
    return from && to ? 'active' : 'undated';
  };
  const byProfile = new Map<string, string>();
  metas.docs.forEach(d => {
    const pid = String(d.get('profileid') ?? d.id);
    if (!byProfile.has(pid)) byProfile.set(pid, placed(d));
  });
  nuds.docs.forEach(d => {
    if (d.get('movedtoexist') === true || byProfile.has(d.id)) return;
    const created = asDate(d.get('created'));
    byProfile.set(d.id, past && created && created.getTime() > end.getTime() ? 'notyet' : 'free');
  });
  let total = 0, engaged = 0, active = 0, nonActive = 0, free = 0, notYet = 0, undated = 0;
  byProfile.forEach((s, pid) => {
    if (s === 'notyet') { notYet++; return; }
    if (s === 'undated') { undated++; return; }
    if (s === 'active') active++; else if (s === 'free') free++; else nonActive++;
    if (status !== 'all' && s !== status) return;
    total++;
    if (viewed.has(pid)) engaged++;
  });
  return { total, engaged, active, nonActive, free, notYet, undated };
}

// =================================================================================================
// 2026-11-04 — /newusersprofile "Referred by": a referrer can be a NEW USER (new_user_data), not only a
// participant. Four referred users, each pointing at a different kind of referrer (PRECONDITION writes only):
//   byNew      refferedprofile = NU_A's id            (new_user_data only)    -> NU_A's name
//   byNewRef   refferedprofile = DocumentReference to new_user_data/NU_B       -> NU_B's name
//   byMeta     refferedprofile = p0                   (participant metadata)   -> p0's metadata name (wins)
//   byUnknown  refferedprofile = an id nobody has                              -> the id itself
// Created "now" so they are the newest rows (top of the table).
// =================================================================================================
export const wsReferred = {
  byNew: { id: `${RUN}_nu_ref_new`, name: `Ref By New ${RUN}` },
  byNewRef: { id: `${RUN}_nu_ref_newref`, name: `Ref By NewRef ${RUN}` },
  byMeta: { id: `${RUN}_nu_ref_meta`, name: `Ref By Meta ${RUN}` },
  byUnknown: { id: `${RUN}_nu_ref_unknown`, name: `Ref By Unknown ${RUN}` },
  UNKNOWN_REFERRER: `${RUN}_nobody_refers`,
};

export async function seedReferredNewUsers(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const now = admin.firestore.Timestamp.now();
  const tag = { testrunid: RUN, _testdata: true };
  const put = (p: { id: string; name: string }, refferedprofile: any) => db.collection('new_user_data').doc(p.id).set({
    docid: p.id, name: p.name, email: `${p.id}@example.com`, phonenumber: '9999900009', countryCode: '+91',
    enable: true, created: now, tags: [], refferedby: 'E2EREF', refferedprofile, ...tag,
  });
  const R = wsReferred;
  await Promise.all([
    put(R.byNew, wsAddIds.NU_A),
    put(R.byNewRef, db.collection('new_user_data').doc(wsAddIds.NU_B)),
    put(R.byMeta, wsProfileIds.p0),
    put(R.byUnknown, R.UNKNOWN_REFERRER),
  ]);
}

export async function clearReferredNewUsers(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  await Promise.all([wsReferred.byNew, wsReferred.byNewRef, wsReferred.byMeta, wsReferred.byUnknown]
    .map(p => db.collection('new_user_data').doc(p.id).delete().catch(() => undefined)));
}

// ---------------------------------------------------------------------------------------------------
// New Users screen, From affiliate column (2026-12-17): three sign-ups through an affiliate's link, one for each thing
// the cell can show. OWNER is a participant without profile_data, so no Cloud Function renames them (see wsMetaNames).
// The code always has its own shape, so a cell showing the wrong piece can't pass.
// ---------------------------------------------------------------------------------------------------
export const wsAffiliate = {
  OWNER: { id: `${RUN}_aff_owner`, name: `Anu Affiliate ${RUN}`, email: `${RUN}_aff_owner@example.com` },
  UNKNOWN: { id: `${RUN}_aff_nobody`, email: `${RUN}_aff_nobody@example.com` },
  byName: { id: `${RUN}_nu_aff_name`, name: `Signup One ${RUN}`, code: 'ZZ-OWNERX-QMS' },
  byEmail: { id: `${RUN}_nu_aff_email`, name: `Signup Two ${RUN}`, code: 'ZZ-NOBODY-SFG' },
  byCode: { id: `${RUN}_nu_aff_code`, name: `Signup Three ${RUN}`, code: 'ZZ-OLDONE' },
};

export async function seedAffiliateNewUsers(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const now = admin.firestore.Timestamp.now();
  const tag = { testrunid: RUN, _testdata: true };
  const A = wsAffiliate;
  // The app's own shape: the web writes code/how/from/entryurl, the Cloud Function adds email and profileid later.
  const put = (p: { id: string; name: string; code: string }, owner: { profileid?: string; email?: string }) =>
    db.collection('new_user_data').doc(p.id).set({
      docid: p.id, name: p.name, email: `${p.id}@example.com`, phonenumber: '9999900011', countryCode: '+91',
      enable: true, created: now, tags: [], affiliatecode: p.code,
      affiliate: { code: p.code, how: 'link', from: 'affiliatecode', entryurl: '', workshopid: '', ...owner }, ...tag,
    });
  await db.collection('participant metadata').doc(A.OWNER.id).set({
    docid: A.OWNER.id, profileid: A.OWNER.id, name: A.OWNER.name, email: A.OWNER.email, ...tag });
  await Promise.all([
    put(A.byName, { profileid: A.OWNER.id, email: A.OWNER.email }),
    put(A.byEmail, { profileid: A.UNKNOWN.id, email: A.UNKNOWN.email }),
    put(A.byCode, {}),
  ]);
}

export async function clearAffiliateNewUsers(): Promise<void> {
  const db = seed.initAdmin().firestore();
  const A = wsAffiliate;
  await Promise.all([
    db.collection('participant metadata').doc(A.OWNER.id).delete().catch(() => undefined),
    ...[A.byName, A.byEmail, A.byCode].map(p => db.collection('new_user_data').doc(p.id).delete().catch(() => undefined)),
  ]);
}

// ---------------------------------------------------------------------------------------------------
// Workshop dashboard, Top tags → From affiliate (2026-12-18; workshop-dashboard-top-tags-affiliate.spec.ts, WTA-*).
// Two run-tagged workshops of their OWN (W_DASH and the glance worlds are untouched):
//   AFF   five enrolled people, one per pivot:
//           affNew     new_user_data with an affiliate code, still new                → counted
//           affMoved   new_user_data with the affiliate's profileid + email, moved to existing
//                      (and a participant metadata row, as a moved person has)        → counted
//           affEmail   new_user_data with an affiliate id nobody has + an email        → counted
//         The panel line (2026-12-18): affMoved → OWNER's name · code; affEmail → the email · code; affNew → the code
//         alone. OWNER is a participant metadata row with no profile_data, so no Cloud Function renames it.
//           plainNew   new_user_data, no affiliate map                                → not counted
//           blankAff   new_user_data, an affiliate map whose code/profileid/email are blank → not counted
//           meta       participant metadata only, no new_user_data                   → not counted
//         plus outsider: new_user_data WITH an affiliate code, enrolled NOWHERE              → never counted
//         → From affiliate 3 of 6 = 50%. affNew and plainNew carry one tag, so Top tags has exactly one row.
//   NONE  plainNew and meta only, no tags → no From affiliate row (although the outsider's sign-up exists),
//         and the empty line "No tags on enrolled people yet." with no hint.
// The affiliate map is the app's own shape (see seedAffiliateNewUsers). Codes have their own ZZ- shape.
// ---------------------------------------------------------------------------------------------------
export const wsTopAff = {
  AFF: `${RUN}_W_aft_aff`,
  NONE: `${RUN}_W_aft_none`,
  TAG: { id: `${RUN}_aft_tag`, name: `AFT Tag ${RUN}` },
  OWNER: { id: `${RUN}_aft_owner`, name: `AFT Owner Anu ${RUN}`, email: `${RUN}_aft_owner@example.com` },
  // The email must not contain the id: WTA-04 shows this email and asserts the raw id never appears.
  NOBODY: { id: `${RUN}_aft_nobody`, email: `${RUN}_aft_referrer@example.com` },
};
export const wsTopAffPeople = {
  affNew: { id: `${RUN}_aft_affnew`, name: `AFT Aditi Affiliate ${RUN}` },
  affMoved: { id: `${RUN}_aft_affmoved`, name: `AFT Bhavna Moved ${RUN}` },
  affEmail: { id: `${RUN}_aft_affemail`, name: `AFT Gauri Email ${RUN}` },
  plainNew: { id: `${RUN}_aft_plainnew`, name: `AFT Charu Plain ${RUN}` },
  blankAff: { id: `${RUN}_aft_blankaff`, name: `AFT Divya Blank ${RUN}` },
  meta: { id: `${RUN}_aft_meta`, name: `AFT Esha Meta ${RUN}` },
  outsider: { id: `${RUN}_aft_outsider`, name: `AFT Farah Outsider ${RUN}` },
};
export type TopAffPersonKey = keyof typeof wsTopAffPeople;
/** Who is enrolled where (the enrolled doc id is `${RUN}_aft_enr_<workshop>_<key>`). */
export const wsTopAffEnrolled: Record<'AFF' | 'NONE', TopAffPersonKey[]> = {
  AFF: ['affNew', 'affMoved', 'affEmail', 'plainNew', 'blankAff', 'meta'],
  NONE: ['plainNew', 'meta'],
};
export const wsTopAffEnrolledId = (w: 'AFF' | 'NONE', k: TopAffPersonKey) => `${RUN}_aft_enr_${w.toLowerCase()}_${k}`;

/** PRECONDITION writes only: the two workshops, the people, their enrolments and the tag. Removed by clearTopAffWorld. */
export async function seedTopAffWorld(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const T = admin.firestore.Timestamp;
  const tag = { testrunid: RUN, _testdata: true };
  const now = Date.now();
  const DAY = 24 * 60 * 60 * 1000;
  const ago = (days: number) => T.fromMillis(now - days * DAY);
  const at = (d: number) => { const x = new Date(now); x.setDate(x.getDate() + d); x.setHours(9, 0, 0, 0); return T.fromDate(x); };
  const W = wsTopAff;
  const P = wsTopAffPeople;
  const workshop = (id: string, title: string) => db.collection('workshopconfiguration').doc(id).set({
    docid: id, active: true, workshopcompleted: false, categorybased: false, atcmodel: null, created: ago(20),
    detailpage: { type: 'workshop', title, shortdescription: 'seeded top tags affiliate', workshopStartDate: at(-5), workshopEndDate: at(10) },
    challenges: [{
      type: 'challenge', challengeid: `${RUN}_aft_ch0`, heading: 'AFT Module', subheading: 'One',
      challenges: [{ type: 'video', challengeid: `${RUN}_aft_ch0_s0`, heading: 'AFT Step One', status: '' }],
    }],
    ...tag,
  });
  const affiliate = (owner: Record<string, string>) =>
    ({ how: 'link', from: 'affiliatecode', entryurl: '', workshopid: '', ...owner });
  const newUser = (k: TopAffPersonKey, extra: Record<string, any>) => db.collection('new_user_data').doc(P[k].id).set({
    docid: P[k].id, name: P[k].name, email: `${P[k].id}@example.com`, phonenumber: '9999900012', countryCode: '+91',
    enable: true, created: ago(6), tags: [], ...extra, ...tag,
  });
  const meta = (k: TopAffPersonKey) => db.collection('participant metadata').doc(P[k].id).set({
    docid: P[k].id, profileid: P[k].id, name: P[k].name, email: `${P[k].id}@example.com`, countrycode: '+91', phonenumber: '9000000012', ...tag,
  });
  await Promise.all([
    workshop(W.AFF, `Top Tags Affiliate ${RUN}`),
    workshop(W.NONE, `Top Tags No Affiliate ${RUN}`),
    db.collection('newusertags').doc(W.TAG.id).set({ docid: W.TAG.id, type: 'newusersegments', name: W.TAG.name, ...tag }),
    newUser('affNew', { affiliatecode: 'ZZ-AFTNEW-KQP', affiliate: affiliate({ code: 'ZZ-AFTNEW-KQP' }) }),
    newUser('affMoved', {
      movedtoexist: true, affiliatecode: 'ZZ-AFTOWN-RDM',
      affiliate: affiliate({ code: 'ZZ-AFTOWN-RDM', profileid: W.OWNER.id, email: W.OWNER.email }),
    }),
    meta('affMoved'),
    newUser('affEmail', {
      affiliatecode: 'ZZ-AFTNOB-TLV',
      affiliate: affiliate({ code: 'ZZ-AFTNOB-TLV', profileid: W.NOBODY.id, email: W.NOBODY.email }),
    }),
    db.collection('participant metadata').doc(W.OWNER.id).set({
      docid: W.OWNER.id, profileid: W.OWNER.id, name: W.OWNER.name, email: W.OWNER.email, ...tag }),
    newUser('plainNew', {}),
    newUser('blankAff', { affiliate: affiliate({ code: '', profileid: '', email: '  ' }) }),
    meta('meta'),
    newUser('outsider', { affiliatecode: 'ZZ-AFTOUT-WNX', affiliate: affiliate({ code: 'ZZ-AFTOUT-WNX' }) }),
  ]);
  const enrol = (w: 'AFF' | 'NONE', k: TopAffPersonKey, i: number) => {
    const id = wsTopAffEnrolledId(w, k);
    const tagged = w === 'AFF' && (k === 'affNew' || k === 'plainNew');
    return db.collection('workshop participant enrolled').doc(id).set({
      docid: id, profileid: P[k].id, status: 'enrollednotstarted',
      workshopref: db.collection('workshopconfiguration').doc(W[w]),
      enrollmentdate: ago(5 - i * 0.5), tags: tagged ? [W.TAG.id] : [], ...tag,
    });
  };
  await Promise.all((['AFF', 'NONE'] as const).flatMap(w => wsTopAffEnrolled[w].map((k, i) => enrol(w, k, i))));
}

/** Remove the Top tags → From affiliate world (teardown only). */
export async function clearTopAffWorld(): Promise<void> {
  const db = seed.initAdmin().firestore();
  const drop = (col: string, id: string) => db.collection(col).doc(id).delete().catch(() => undefined);
  const P = wsTopAffPeople;
  await Promise.all([
    drop('workshopconfiguration', wsTopAff.AFF),
    drop('workshopconfiguration', wsTopAff.NONE),
    drop('newusertags', wsTopAff.TAG.id),
    ...(['AFF', 'NONE'] as const).flatMap(w => wsTopAffEnrolled[w].map(k => drop('workshop participant enrolled', wsTopAffEnrolledId(w, k)))),
    ...(Object.keys(P) as TopAffPersonKey[]).map(k => drop('new_user_data', P[k].id)),
    drop('participant metadata', P.affMoved.id),
    drop('participant metadata', P.meta.id),
    drop('participant metadata', wsTopAff.OWNER.id),
  ]);
}

// ---------------------------------------------------------------------------------------------------
// New Users screen (2026-11-12): a tag of this run's own to rename in the Tags dialog, plus one user who
// carries it and three more tags (so the row shows 3 pills + "+1"). Never the shared seeded segment:
// campaign-dashboard and workshop-dashboard specs assert that one's name.
// ---------------------------------------------------------------------------------------------------
export const wsRenameTag = {
  id: `${RUN}_nut_rename`,
  name: `WS Rename Me ${RUN}`,
  renamed: `WS Renamed ${RUN}`,
  extras: [
    { id: `${RUN}_nut_extra1`, name: `WS Extra One ${RUN}` },
    { id: `${RUN}_nut_extra2`, name: `WS Extra Two ${RUN}` },
    { id: `${RUN}_nut_extra3`, name: `WS Extra Three ${RUN}` },
  ],
  user: { id: `${RUN}_nu_tagged`, name: `NU Tagged ${RUN}` },
};

export async function seedRenameTag(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const tag = { testrunid: RUN, _testdata: true };
  const T = wsRenameTag;
  const tagDoc = (id: string, name: string) =>
    db.collection('newusertags').doc(id).set({ docid: id, type: 'newusersegments', name, ...tag });
  await Promise.all([
    tagDoc(T.id, T.name),
    ...T.extras.map(e => tagDoc(e.id, e.name)),
    db.collection('new_user_data').doc(T.user.id).set({
      docid: T.user.id, name: T.user.name, email: `${T.user.id}@example.com`, phonenumber: '9999900010', countryCode: '+91',
      enable: true, created: admin.firestore.Timestamp.now(), tags: [T.id, ...T.extras.map(e => e.id)], ...tag,
    }),
  ]);
}

export async function clearRenameTag(): Promise<void> {
  const db = seed.initAdmin().firestore();
  const T = wsRenameTag;
  await Promise.all([
    db.collection('newusertags').doc(T.id).delete(),
    ...T.extras.map(e => db.collection('newusertags').doc(e.id).delete()),
    db.collection('new_user_data').doc(T.user.id).delete(),
  ].map(p => p.catch(() => undefined)));
}

/** Put tag ids on a seeded enrolled doc, or (null) remove the field again. Workshop dashboard, 2026-11-13. */
export async function setEnrolledTags(enrolledId: string, tags: string[] | null): Promise<void> {
  const admin = seed.initAdmin();
  await admin.firestore().collection('workshop participant enrolled').doc(enrolledId)
    .set({ tags: tags === null ? admin.firestore.FieldValue.delete() : tags }, { merge: true });
}

// ---------------------------------------------------------------------------------------------------
// /eiflixhomeconfig Upcoming Workshops, Confirmed column (2026-11-13): it counts the responses, not the number
// stored on the widget. Two widgets of this run's own, each with a stored `confirmed` that is deliberately
// wrong, so the column can only pass by counting.
//   counted: stored 99, two real responses (p0, p1)            → shows 2
//   empty:   stored 5, one response whose ref is a plain string → shows 0 (neither the column nor View counts it)
// ---------------------------------------------------------------------------------------------------
export const wsUpcomingConfirmed = {
  counted: { id: `${RUN}_hw_conf_a`, title: `HC Confirmed Counted ${RUN}`, stored: 99 },
  empty: { id: `${RUN}_hw_conf_b`, title: `HC Confirmed Empty ${RUN}`, stored: 5 },
};

const upcomingResponseId = (widgetId: string, profileId: string) => `${widgetId}_${profileId}`;

export async function seedUpcomingConfirmed(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const tag = { testrunid: RUN, _testdata: true };
  const now = admin.firestore.Timestamp.now();
  const inDays = (d: number) => admin.firestore.Timestamp.fromMillis(Date.now() + d * 86_400_000);
  const W = wsUpcomingConfirmed;
  const widget = (w: { id: string; title: string; stored: number }, order: number) =>
    db.collection('eiflixhomewidgets').doc(w.id).set({
      docid: w.id, widgettype: 'comingsoon', order, title: w.title, with: 'Coach Count', type: 'Workshop',
      cost: '0', location: 'Online', totalseats: 50, unlimitedseat: false, confirmed: w.stored,
      showconfirmedseat: true, show: true, eventdate: inDays(10), ...tag,
    });
  const response = (widgetId: string, profileId: string, ref: any) =>
    db.collection('upcomingworkshopsresponse').doc(upcomingResponseId(widgetId, profileId))
      .set({ upcomingworkshopref: ref, created: now, profileid: profileId, ...tag });
  const countedRef = db.collection('eiflixhomewidgets').doc(W.counted.id);
  await Promise.all([
    widget(W.counted, 100),
    widget(W.empty, 101),
    response(W.counted.id, wsProfileIds.p0, countedRef),
    response(W.counted.id, wsProfileIds.p1, countedRef),
    response(W.empty.id, wsProfileIds.p0, `eiflixhomewidgets/${W.empty.id}`),   // a string, not a reference
  ]);
}

/** One more real response on the counted widget, as EiFlix would write it (no change to the stored number). */
export async function addUpcomingResponse(profileId: string): Promise<void> {
  const db = seed.initAdmin().firestore();
  const W = wsUpcomingConfirmed;
  await db.collection('upcomingworkshopsresponse').doc(upcomingResponseId(W.counted.id, profileId)).set({
    upcomingworkshopref: db.collection('eiflixhomewidgets').doc(W.counted.id),
    created: seed.initAdmin().firestore.Timestamp.now(), profileid: profileId, testrunid: RUN, _testdata: true,
  });
}

export async function clearUpcomingConfirmed(): Promise<void> {
  const db = seed.initAdmin().firestore();
  const W = wsUpcomingConfirmed;
  const ids = [W.counted.id, W.empty.id];
  const responses = await db.collection('upcomingworkshopsresponse').where('testrunid', '==', RUN).get()
    .catch(() => ({ docs: [] as any[] }));
  await Promise.all([
    ...ids.map(id => db.collection('eiflixhomewidgets').doc(id).delete().catch(() => undefined)),
    ...responses.docs.filter((d: any) => ids.some(id => d.id.startsWith(`${id}_`))).map((d: any) => d.ref.delete().catch(() => undefined)),
  ]);
}

/** A second enrolled NEW user on the dashboard workshop (NU Bravo), with the given tag ids. Workshop dashboard
 *  Tag filter on New Users Enrolled (2026-11-16): gives the filter someone to drop. */
export const wsSecondNewUserEnrolledId = `${RUN}_enr_nub`;
export async function enrollSecondNewUser(tags: string[]): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  await db.collection('workshop participant enrolled').doc(wsSecondNewUserEnrolledId).set({
    docid: wsSecondNewUserEnrolledId, profileid: wsAddIds.NU_B, status: 'enrolled',
    workshopref: db.collection('workshopconfiguration').doc(wsIds.W_DASH),
    enrollmentdate: admin.firestore.Timestamp.now(), tags, testrunid: RUN, _testdata: true,
  });
}
export async function clearSecondNewUser(): Promise<void> {
  await seed.initAdmin().firestore().collection('workshop participant enrolled').doc(wsSecondNewUserEnrolledId)
    .delete().catch(() => undefined);
}

/**
 * WNU-01 (2026-11-18) PRECONDITION: mark the still-new user (NU Alpha) AND the moved person "referred, not
 * subscribed" in new_user_data. The New Users panel's Referred filter rebuilds its list from EVERY new_user_data
 * doc, so this gives that rebuild a moved candidate it must drop and a still-new one it must keep. Write it before
 * the page loads: the dashboard reads new_user_data once. clearNewUsersReferred takes it off NU Alpha again (the
 * moved doc itself goes with clearEnrolledExportCase).
 */
export const wsNewUsersReferralCode = `${RUN}_wnu01_ref`;
export async function markNewUsersReferred(): Promise<void> {
  const db = seed.initAdmin().firestore();
  await Promise.all([wsAddIds.NU_A, wsExportIds.MOVED].map(id =>
    db.collection('new_user_data').doc(id).set({ refferedby: wsNewUsersReferralCode }, { merge: true })));
}
export async function clearNewUsersReferred(): Promise<void> {
  const admin = seed.initAdmin();
  await admin.firestore().collection('new_user_data').doc(wsAddIds.NU_A)
    .set({ refferedby: admin.firestore.FieldValue.delete() }, { merge: true }).catch(() => undefined);
}

/** WNU-01: take the moved person's enrolment off the dashboard workshop WHILE the page is open (a live update).
 *  They stay in new_user_data, moved, and now not enrolled. clearEnrolledExportCase deletes it again (harmless). */
export async function unenrollMovedPerson(): Promise<void> {
  await seed.initAdmin().firestore().collection('workshop participant enrolled').doc(wsExportIds.ENR_MOVED).delete();
}

/**
 * WNU-02 (2026-11-18) PRECONDITION: a SECOND enrolled doc for the still-new user (NU Alpha) on the dashboard
 * workshop — the shape a double enrolment leaves behind. The New Users card counts people, so the panel must list
 * NU Alpha once. The id sorts after ENR_NU, so ENR_NU stays the person's first enrolled doc. Run-tagged.
 */
export const wsDuplicateNewUserEnrolledId = `${RUN}_enr_nu_a_dup`;
export async function enrollNewUserTwice(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  await db.collection('workshop participant enrolled').doc(wsDuplicateNewUserEnrolledId).set({
    docid: wsDuplicateNewUserEnrolledId, profileid: wsAddIds.NU_A, status: 'enrolled',
    workshopref: db.collection('workshopconfiguration').doc(wsIds.W_DASH),
    enrollmentdate: admin.firestore.Timestamp.now(), tags: [], testrunid: RUN, _testdata: true,
  });
}
export async function clearNewUserTwice(): Promise<void> {
  await seed.initAdmin().firestore().collection('workshop participant enrolled').doc(wsDuplicateNewUserEnrolledId)
    .delete().catch(() => undefined);
}

// =================================================================================================
// 2026-11-16 — /newusersprofile redesign (new-users-redesign.spec.ts). PRECONDITION writes + TEST-side oracles.
// =================================================================================================

const WS_MMM = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The local calendar day `seed-workshops.js at(offset)` used, as a Date at 09:00 (same setDate arithmetic). */
export function wsSeedDate(dayOffset: number): Date {
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  d.setHours(9, 0, 0, 0);
  return d;
}

/** 'd MMM yyyy' ("14 Nov 2026"): how the redesigned Created panel shows a day back, and a format it reads. */
export function wsDayDMY(d: Date): string {
  return `${d.getDate()} ${WS_MMM[d.getMonth()]} ${d.getFullYear()}`;
}

/** The seeded day `at(offset)` in 'd MMM yyyy'. WS-56 (moved to new-users-redesign.spec.ts) types it. */
export function wsSeedDayDMY(dayOffset: number): string {
  return wsDayDMY(wsSeedDate(dayOffset));
}

/**
 * A crowd of extra new users, created 30+ days ago — older than every other row, so the seeded A/B/C and the
 * "now" rows stay on page 1 — giving the list a second page of 20 (cross-page selection, the pager).
 * Run-tagged, and removed by id in clearNewUserCrowd.
 */
export const wsCrowd = {
  count: 22,
  ids: Array.from({ length: 22 }, (_, i) => `${RUN}_nu_crowd_${String(i + 1).padStart(2, '0')}`),
  names: Array.from({ length: 22 }, (_, i) => `NU Crowd ${String(i + 1).padStart(2, '0')} ${RUN}`),
  prefix: 'NU Crowd ',
};

export async function seedNewUserCrowd(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const tag = { testrunid: RUN, _testdata: true };
  await Promise.all(wsCrowd.ids.map((id, i) => db.collection('new_user_data').doc(id).set({
    docid: id, name: wsCrowd.names[i], email: `${id}@example.com`, phonenumber: '9999900100', countryCode: '+91',
    enable: true, created: admin.firestore.Timestamp.fromDate(wsSeedDate(-30 - i)), tags: [], ...tag,
  })));
}

export async function clearNewUserCrowd(): Promise<void> {
  const db = seed.initAdmin().firestore();
  await Promise.all(wsCrowd.ids.map(id => db.collection('new_user_data').doc(id).delete().catch(() => undefined)));
}

/** A new user who joined as a subscriber (`subscriber: true`): Referred by shows the Subscriber chip. Created now. */
export const wsSubscriber = { id: `${RUN}_nu_subscriber`, name: `NU Subscriber ${RUN}` };

export async function seedSubscriberNewUser(): Promise<void> {
  const admin = seed.initAdmin();
  await admin.firestore().collection('new_user_data').doc(wsSubscriber.id).set({
    docid: wsSubscriber.id, name: wsSubscriber.name, email: `${wsSubscriber.id}@example.com`, phonenumber: '9999900011',
    countryCode: '+91', enable: true, created: admin.firestore.Timestamp.now(), tags: [], subscriber: true,
    testrunid: RUN, _testdata: true,
  });
}

export async function clearSubscriberNewUser(): Promise<void> {
  await seed.initAdmin().firestore().collection('new_user_data').doc(wsSubscriber.id).delete().catch(() => undefined);
}

/** One `new_user_data` row as the TEST reads it (oracle input; never a value the test wrote for the assertion). */
export interface WsNewUserRow { id: string; name: string; email: string; created: Date | null; moved: boolean; tags: string[] }

/** Every `new_user_data` row in the emulator — the population the screen lists (other runs' rows included). */
export async function newUserRows(): Promise<WsNewUserRow[]> {
  const snap = await seed.initAdmin().firestore().collection('new_user_data').get();
  return snap.docs.map((d: any) => {
    const x = d.data() || {};
    return {
      id: d.id, name: (x.name || '').toString(), email: (x.email || '').toString(),
      created: asDate(x.created), moved: x.movedtoexist === true, tags: Array.isArray(x.tags) ? x.tags : [],
    };
  });
}

/** Ids of the `new_user_data` people enrolled in a workshop (by workshopref) — the Workshops filter's population. */
export async function newUserIdsEnrolledIn(workshopId: string): Promise<string[]> {
  const db = seed.initAdmin().firestore();
  const ref = db.collection('workshopconfiguration').doc(workshopId);
  const [enr, users] = await Promise.all([
    db.collection('workshop participant enrolled').where('workshopref', '==', ref).get(),
    db.collection('new_user_data').get(),
  ]);
  const ids = new Set(users.docs.map((d: any) => d.id));
  return [...new Set(enr.docs.map((d: any) => (d.data()?.profileid || '').toString()))].filter((id: string) => ids.has(id)) as string[];
}

/** How many workshops the Funnel-only list offers (evergreenWorkshop == true). */
export async function countFunnelWorkshops(): Promise<number> {
  const snap = await seed.initAdmin().firestore().collection('workshopconfiguration').where('evergreenWorkshop', '==', true).get();
  return snap.size;
}

/** Names of the tags the New Users screen offers (newusersegments with a name), and their count. */
export async function newUserSegmentTags(): Promise<{ id: string; name: string }[]> {
  const snap = await seed.initAdmin().firestore().collection('newusertags').where('type', '==', 'newusersegments').get();
  return snap.docs.map((d: any) => ({ id: d.id, name: (d.data()?.name || '').toString() })).filter((t: any) => t.name);
}

// =================================================================================================
// 2026-11-17 — workshop Settings → Mail template → Email template (workshop-mail-template.spec.ts).
// The editor stores { templateid, emailData } as `mail` in workshopsettings/{workshop id}. Everything
// below is a PRECONDITION write or an ORACLE read with the admin SDK; no case asserts a value it set here
// except where it says it is checking the read path (a seeded shape the screen must draw back).
// =================================================================================================

/** The run's own workshop (a copy of W_INACTIVE) and `email templates` docs for the mail cases. */
export const wsMail = {
  workshopId: `${RUN}_W_mail`,
  /** Never written by the seed: an id with no workshop document, so the editor opens in new mode. */
  newWorkshopId: `${RUN}_W_mail_new`,
  title: `Mail Template Workshop ${RUN}`,
  tpl: {
    welcome: `${RUN}_wmt_welcome`,     // active + approved; duplicates and control tags in its model
    reminder: `${RUN}_wmt_reminder`,   // active + approved; shares 'name' with welcome
    plain: `${RUN}_wmt_plain`,         // active + approved; no variables at all
    nomodel: `${RUN}_wmt_nomodel`,     // active + approved, but no templatemodel field: variables never recorded
    pending: `${RUN}_wmt_pending`,     // NEGATIVE: active, but Postmark has not approved it
    retired: `${RUN}_wmt_retired`,     // NEGATIVE: approved, but no longer active
    gone: `${RUN}_wmt_gone`,           // never seeded: a saved id whose document was deleted
  },
  /**
   * Never seeded, and NOT in `tpl` (cleanMailWorld deletes by those ids): a stored templateid the app cannot
   * even build a reference for ('email templates/<x>/<y>' has an odd number of segments), so its read fails.
   */
  unreadableId: `${RUN}_wmt/unreadable`,
  names: {
    welcome: `WMT Alpha Welcome ${RUN}`,
    reminder: `WMT Bravo Reminder ${RUN}`,
    plain: `WMT Charlie Plain ${RUN}`,
    nomodel: `WMT Foxtrot Unrecorded ${RUN}`,
    // Both negatives carry "Reminder" so a search for it would show them if the filter let them through.
    pending: `WMT Delta Reminder Pending ${RUN}`,
    retired: `WMT Echo Reminder Retired ${RUN}`,
  },
  /** welcome's raw templatemodel: 'name' twice, plus a Mustache section open/close. */
  welcomeModel: ['name', 'workshop', 'workshop_link', 'signoff', 'name', '#each items', '/each'],
  /** What the editor must offer for welcome: distinct, in template order, control tags dropped. */
  welcomeVars: ['name', 'workshop', 'workshop_link', 'signoff'],
  reminderModel: ['name', 'date'],
};

/** The seeded Dashboard Access map that shares workshopsettings/{W_MAIL} with `mail`. */
export const wsMailAccess: Record<string, string[]> = { [wsProfileIds.limited]: [...wsLimitedGrants] };

function mailTemplateDocs(): Record<string, any> {
  const tag = { testrunid: RUN, _testdata: true };
  return {
    [wsMail.tpl.welcome]: { templatename: wsMail.names.welcome, templatemodel: wsMail.welcomeModel, active: true, postmarkstatus: 'approved', ...tag },
    [wsMail.tpl.reminder]: { templatename: wsMail.names.reminder, templatemodel: wsMail.reminderModel, active: true, postmarkstatus: 'approved', ...tag },
    [wsMail.tpl.plain]: { templatename: wsMail.names.plain, templatemodel: [], active: true, postmarkstatus: 'approved', ...tag },
    // The shape communication.component.ts writes: no templatemodel at all (the approval step never adds one).
    [wsMail.tpl.nomodel]: { templatename: wsMail.names.nomodel, active: true, postmarkstatus: 'approved', ...tag },
    [wsMail.tpl.pending]: { templatename: wsMail.names.pending, templatemodel: ['name'], active: true, postmarkstatus: 'pending', ...tag },
    [wsMail.tpl.retired]: { templatename: wsMail.names.retired, templatemodel: ['name'], active: false, postmarkstatus: 'approved', ...tag },
  };
}

/** PRECONDITION: the mail workshop (copy of W_INACTIVE, own title, no `active` key) — once per file. */
export async function seedMailWorkshop(): Promise<void> {
  const db = seed.initAdmin().firestore();
  const base: any = (await db.collection('workshopconfiguration').doc(wsIds.W_INACTIVE).get()).data() || {};
  delete base.active;   // WS-13 counts active==false docs; list specs find rows by W_INACTIVE's title
  await db.collection('workshopconfiguration').doc(wsMail.workshopId).set({
    ...base,
    docid: wsMail.workshopId,
    detailpage: { ...(base.detailpage || {}), title: wsMail.title },
    testrunid: RUN, _testdata: true,
  });
}

/** PRECONDITION: the six `email templates` docs back to their baseline flags (set, not merge). */
export async function seedMailTemplates(): Promise<void> {
  const db = seed.initAdmin().firestore();
  const docs = mailTemplateDocs();
  for (const id of Object.keys(docs)) await db.collection('email templates').doc(id).set(docs[id]);
  await db.collection('email templates').doc(wsMail.tpl.gone).delete().catch(() => { });
}

/** PRECONDITION: workshopsettings/{W_MAIL} = Dashboard Access only, plus an optional stored `mail`. */
export async function resetMailSettings(mail?: any): Promise<void> {
  await seed.initAdmin().firestore().collection('workshopsettings').doc(wsMail.workshopId).set({
    workshopid: wsMail.workshopId,
    dashboardaccess: wsMailAccess,
    ...(mail ? { mail } : {}),
    testrunid: RUN, _testdata: true,
  });
}

/** PRECONDITION: flip one template's `active` flag (seedMailTemplates restores it). */
export async function setMailTemplateActive(id: string, active: boolean): Promise<void> {
  await seed.initAdmin().firestore().collection('email templates').doc(id).set({ active }, { merge: true });
}

/** ORACLE: one workshopsettings document as stored (null when it does not exist). */
export async function workshopSettingsDoc(workshopId: string): Promise<any | null> {
  const snap = await seed.initAdmin().firestore().collection('workshopsettings').doc(workshopId).get();
  return snap.exists ? (snap.data() || {}) : null;
}

/** ORACLE: a workshopconfiguration document with its server update time, to prove nothing wrote it. */
export async function workshopConfigStamp(workshopId: string): Promise<{ exists: boolean; updated: string; data: any }> {
  const snap = await seed.initAdmin().firestore().collection('workshopconfiguration').doc(workshopId).get();
  return {
    exists: snap.exists,
    updated: snap.exists && snap.updateTime ? snap.updateTime.toDate().toISOString() + `/${snap.updateTime.nanoseconds}` : '',
    data: snap.exists ? (snap.data() || {}) : null,
  };
}

/**
 * ORACLE: the template names the picker should offer — the TEST's own read of `email templates` with
 * active == true, kept when postmarkstatus is 'approved'. Other suites' docs in the shared emulator are
 * part of this population, so the cases compare against it rather than against a fixed list.
 */
export async function activeApprovedTemplateNames(): Promise<string[]> {
  const snap = await seed.initAdmin().firestore().collection('email templates').where('active', '==', true).get();
  return snap.docs
    .map((d: any) => d.data() || {})
    .filter((x: any) => x.postmarkstatus === 'approved')
    .map((x: any) => (x.templatename ?? '').toString().trim() || 'Untitled template');
}

/** Remove everything the mail cases seeded or the app wrote for them. */
export async function cleanMailWorld(): Promise<void> {
  const db = seed.initAdmin().firestore();
  for (const id of Object.values(wsMail.tpl)) await db.collection('email templates').doc(id).delete().catch(() => { });
  for (const id of [wsMail.workshopId, wsMail.newWorkshopId]) {
    await db.collection('workshopsettings').doc(id).delete().catch(() => { });
    await db.collection('workshopconfiguration').doc(id).delete().catch(() => { });
  }
}

// =================================================================================================
// 2026-11-17 — Share Claimed side panel: "Referred: <names>" (was "Enrolled via code: ..."), WDL-02 in
// workshop-dashboard-side-chips.spec.ts. Share Clicked / Share Claimed only render on an EVERGREEN workshop
// (setupWorkshopReferralSnapshot runs only then), so this world has its own evergreen workshop and never
// touches W_DASH or the WS-49 evergreen world.
//
//   workshopreferral (workshopref == W_referral):
//     REF_USED   p0, claimed 2, code USED   → Share Claimed; NU_A + p2 enrolled with this code
//     REF_IDLE   p1, claimed 1, code IDLE   → Share Claimed; NOBODY enrolled with it (negative control)
//     REF_CLICK  p2, claimed 0              → Share Clicked only (never a Share Claimed card)
//   workshop participant enrolled (workshopref == W_referral). The app lists the referred people in its
//   snapshot order (doc id), so the ids are numbered to fix that order:
//     ENR_0_SELF   p0  code USED   — the sharer used their own code: must NOT be listed
//     ENR_1_NU     NU_A code USED  — a still-new user: name from new_user_data
//     ENR_2_P2     p2  code USED   — listed once...
//     ENR_3_P2DUP  p2  code USED   — ...even with a second enrolled doc (dedupe)
//     ENR_4_ELSE   p1  code ELSE   — a code no sharer owns: listed under nobody
// PRECONDITION writes only; clearReferralWorld removes every doc by id. No ATC collection is touched.
// =================================================================================================
export const wsReferral = {
  WORKSHOP: `${RUN}_W_referral`,
  codes: { used: `E2EREF-USED-${RUN}`, idle: `E2EREF-IDLE-${RUN}`, elsewhere: `E2EREF-ELSE-${RUN}` },
  refs: { used: `${RUN}_wref_used`, idle: `${RUN}_wref_idle`, click: `${RUN}_wref_click` },
  enrolled: {
    self: `${RUN}_wref_enr_0_self`,
    nu: `${RUN}_wref_enr_1_nu`,
    p2: `${RUN}_wref_enr_2_p2`,
    p2dup: `${RUN}_wref_enr_3_p2dup`,
    elsewhere: `${RUN}_wref_enr_4_else`,
  },
};

export async function seedReferralWorld(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const T = admin.firestore.Timestamp;
  const tag = { testrunid: RUN, _testdata: true };
  const ago = (days: number) => { const d = new Date(); d.setDate(d.getDate() - days); return T.fromDate(d); };
  const R = wsReferral;

  const wsRef = db.collection('workshopconfiguration').doc(R.WORKSHOP);
  await wsRef.set({
    docid: R.WORKSHOP, active: true, workshopcompleted: false, categorybased: false,
    atcmodel: null, created: ago(10), payment: false,
    evergreenWorkshop: true,
    evergreenWorkshopMeta: { workshopDays: 7 },
    detailpage: {
      type: 'workshop', title: `Referral Workshop ${RUN}`, shortdescription: 'seeded evergreen (referrals)',
      workshopStartDate: ago(10), workshopEndDate: ago(1),
      registrationStartDate: ago(20), registrationEndDate: ago(11),
    },
    challenges: [{
      type: 'challenge', challengeid: `${RUN}_wref_ch0`, heading: 'Referral Module', subheading: 'One',
      challenges: [{ type: 'video', challengeid: `${RUN}_wref_ch0_s0`, heading: 'Referral Video', status: '' }],
    }],
    ...tag,
  });

  const referral = (id: string, profileid: string, claimed: number, referralcode?: string) =>
    db.collection('workshopreferral').doc(id).set({
      docid: id, workshopref: wsRef, profileid, claimed,
      ...(referralcode ? { referralcode } : {}), created: ago(3), ...tag,
    });
  const enrol = (id: string, profileid: string, referralcode: string) =>
    db.collection('workshop participant enrolled').doc(id).set({
      docid: id, profileid, status: 'enrolled', workshopref: wsRef, enrollmentdate: ago(2), referralcode, ...tag,
    });
  await Promise.all([
    referral(R.refs.used, wsProfileIds.p0, 2, R.codes.used),
    referral(R.refs.idle, wsProfileIds.p1, 1, R.codes.idle),
    referral(R.refs.click, wsProfileIds.p2, 0),
    enrol(R.enrolled.self, wsProfileIds.p0, R.codes.used),
    enrol(R.enrolled.nu, wsAddIds.NU_A, R.codes.used),
    enrol(R.enrolled.p2, wsProfileIds.p2, R.codes.used),
    enrol(R.enrolled.p2dup, wsProfileIds.p2, R.codes.used),
    enrol(R.enrolled.elsewhere, wsProfileIds.p1, R.codes.elsewhere),
  ]);
}

/** Remove the referral world (teardown only). */
export async function clearReferralWorld(): Promise<void> {
  const db = seed.initAdmin().firestore();
  const drop = (col: string, id: string) => db.collection(col).doc(id).delete().catch(() => undefined);
  await Promise.all([
    drop('workshopconfiguration', wsReferral.WORKSHOP),
    ...Object.values(wsReferral.refs).map(id => drop('workshopreferral', id)),
    ...Object.values(wsReferral.enrolled).map(id => drop('workshop participant enrolled', id)),
  ]);
}

// =================================================================================================
// 2026-11-17 — At a glance additions (workshop-dashboard-glance.spec.ts, WDG-*).
// Five run-tagged workshops of their OWN (W_DASH's counts, which other specs rely on, are untouched):
//   LIVE  — started 11 days ago, ends in 12 → "Day 12 of 24"; carries the people world below
//   SOON  — starts in 3 days, 24 days long; one enrolled person whose only tag id is dead (empty Top tags),
//           and one STARTED person with no participant workshop doc (Started but stuck, no progress row)
//   DONE  — ran 24 days, ended 4 days ago
//   EVER  — evergreen, 8-day journey (its dates are ignored)
//   NOEND — a start date and no end date → the strip is hidden
// Every time is relative to the seed-time "now" (wsGlanceNow), and the spec's oracle reads it back.
// =================================================================================================

export const wsGlanceIds = {
  LIVE: `${RUN}_W_gl_live`,
  SOON: `${RUN}_W_gl_soon`,
  DONE: `${RUN}_W_gl_done`,
  EVER: `${RUN}_W_gl_ever`,
  NOEND: `${RUN}_W_gl_noend`,
  ENR_SOON: `${RUN}_gl_enr_soon`,
  ENR_SOON_NOREC: `${RUN}_gl_enr_soon_norec`,
};

/** On SOON: status 'enrolled' (started) with NO participant workshop doc → Started but stuck, no progress row. */
export const wsGlanceNoRecord = { id: `${RUN}_gl_pf_norecord`, name: `GL Gita NoRecord ${RUN}` };

/** The people on LIVE: who they are and what makes each one a pivot. */
export const wsGlancePeople = {
  // joined 1 day ago; 1 of 2 steps, finished 1 day ago; workshopStartedAt 10 days ago → NOT inactive (the step wins)
  active: { id: `${RUN}_gl_pf_active`, name: `GL Asha Active ${RUN}` },
  // joined 2 days ago; started, no step finished → stuck (0%)
  stuck: { id: `${RUN}_gl_pf_stuck`, name: `GL Bala Stuck ${RUN}` },
  // joined 9 days ago; 1 of 2 steps, finished 5 days ago; workshopStartedAt 1 day ago → inactive (the step wins)
  idle: { id: `${RUN}_gl_pf_idle`, name: `GL Chitra Idle ${RUN}` },
  // joined 20 days ago (outside both weeks); 2 of 2 steps → Completed
  done: { id: `${RUN}_gl_pf_done`, name: `GL Dev Done ${RUN}` },
  // joined 10 days ago; 1 of 2 steps with NO finish time; workshopStartedAt 6 days ago → inactive via the fallback
  fallback: { id: `${RUN}_gl_pf_fallback`, name: `GL Esha Fallback ${RUN}` },
  // joined 3 days ago; enrolled, not started → in neither attention list
  waiting: { id: `${RUN}_gl_pf_waiting`, name: `GL Farah Waiting ${RUN}` },
};
export type GlancePersonKey = keyof typeof wsGlancePeople;

/** newusertags docs for the Top tags ranking (plus a dead id with no doc). */
export const wsGlanceTags = {
  alpha: { id: `${RUN}_gl_tag_alpha`, name: `GL Alpha ${RUN}` },
  beta: { id: `${RUN}_gl_tag_beta`, name: `GL Beta ${RUN}` },
  delta: { id: `${RUN}_gl_tag_delta`, name: `GL Delta ${RUN}` },
  gamma: { id: `${RUN}_gl_tag_gamma`, name: `GL Gamma ${RUN}` },
  epsilon: { id: `${RUN}_gl_tag_epsilon`, name: `GL Epsilon ${RUN}` },
  long: { id: `${RUN}_gl_tag_long`, name: 'Leadership Accelerator Cohort — Mumbai Corporate 2026' },
  ghost: `${RUN}_gl_tag_deleted`,
};

const glEnrId = (k: GlancePersonKey) => `${RUN}_gl_enr_${k}`;
const glPwId = (k: GlancePersonKey) => `${RUN}_gl_pw_${k}`;
export const wsGlanceEnrolledIds = Object.fromEntries(
  (Object.keys(wsGlancePeople) as GlancePersonKey[]).map(k => [k, glEnrId(k)])) as Record<GlancePersonKey, string>;

/** The seed-time clock every glance date was derived from (set by seedGlanceWorld). */
export let wsGlanceNow = 0;

/**
 * PRECONDITION writes only: the five workshops, six people (metadata + enrolled doc + participant
 * workshop doc) on LIVE, two people on SOON (one with no participant workshop doc), and the tag docs.
 * Removed by clearGlanceWorld.
 */
export async function seedGlanceWorld(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const T = admin.firestore.Timestamp;
  const tag = { testrunid: RUN, _testdata: true };
  const now = Date.now();
  wsGlanceNow = now;
  const DAY = 24 * 60 * 60 * 1000;
  const ago = (days: number) => T.fromMillis(now - days * DAY);
  // a local calendar day `d` from today at 09:00 (same shape as seed-workshops.js `at`)
  const at = (d: number) => { const x = new Date(now); x.setDate(x.getDate() + d); x.setHours(9, 0, 0, 0); return T.fromDate(x); };

  const steps = (prefix: string) => [{
    type: 'challenge', challengeid: `${prefix}_ch0`, heading: 'Glance Module', subheading: 'One',
    challenges: [
      { type: 'video', challengeid: `${prefix}_ch0_s0`, heading: 'Glance Step One', status: '' },
      { type: 'video', challengeid: `${prefix}_ch0_s1`, heading: 'Glance Step Two', status: '' },
    ],
  }];
  const workshop = (id: string, title: string, dates: Record<string, any>, extra: Record<string, any> = {}) =>
    db.collection('workshopconfiguration').doc(id).set({
      docid: id, active: true, workshopcompleted: false, categorybased: false, atcmodel: null, created: ago(30),
      detailpage: { type: 'workshop', title, shortdescription: 'seeded glance', ...dates },
      challenges: steps(`${RUN}_gl`), ...extra, ...tag,
    });
  await Promise.all([
    workshop(wsGlanceIds.LIVE, `Glance Live ${RUN}`, { workshopStartDate: at(-11), workshopEndDate: at(12) }),
    workshop(wsGlanceIds.SOON, `Glance Soon ${RUN}`, { workshopStartDate: at(3), workshopEndDate: at(26) }),
    workshop(wsGlanceIds.DONE, `Glance Done ${RUN}`, { workshopStartDate: at(-27), workshopEndDate: at(-4) }),
    workshop(wsGlanceIds.EVER, `Glance Evergreen ${RUN}`, { workshopStartDate: at(-30), workshopEndDate: at(-1) },
      { evergreenWorkshop: true, evergreenWorkshopMeta: { workshopDays: 8 } }),
    workshop(wsGlanceIds.NOEND, `Glance No End ${RUN}`, { workshopStartDate: at(-2) }),
    ...Object.values(wsGlanceTags).filter((t): t is { id: string; name: string } => typeof t !== 'string')
      .map(t => db.collection('newusertags').doc(t.id).set({ docid: t.id, type: 'newusersegments', name: t.name, ...tag })),
    ...[...Object.values(wsGlancePeople), wsGlanceNoRecord].map(p => db.collection('participant metadata').doc(p.id).set({
      profileid: p.id, name: p.name, email: `${p.id.toLowerCase()}@example.com`, countrycode: '+91', phonenumber: '9000000002', ...tag,
    })),
  ]);

  const live = db.collection('workshopconfiguration').doc(wsGlanceIds.LIVE);
  const G = wsGlanceTags;
  // [step one, step two] — `true` = finished with no time on record, a number = finished that many days ago
  type Step = false | true | number;
  const person: Record<GlancePersonKey, { joined: number; status: string; started?: number; steps: [Step, Step]; tags: string[] }> = {
    active: { joined: 1, status: 'enrolled', started: 10, steps: [1, false], tags: [G.alpha.id, G.alpha.id, G.beta.id, G.delta.id] },
    stuck: { joined: 2, status: 'enrolled', started: 2, steps: [false, false], tags: [G.alpha.id, G.beta.id, G.long.id] },
    idle: { joined: 9, status: 'enrolled', started: 1, steps: [5, false], tags: [G.beta.id, G.alpha.id] },
    done: { joined: 20, status: 'enrolled', started: 19, steps: [15, 14], tags: [G.gamma.id, G.alpha.id] },
    fallback: { joined: 10, status: 'enrolled', started: 6, steps: [true, false], tags: [G.ghost, G.gamma.id, G.long.id] },
    waiting: { joined: 3, status: 'enrollednotstarted', steps: [false, false], tags: [G.delta.id, G.epsilon.id] },
  };
  const stepDoc = (k: GlancePersonKey) => {
    const [a, b] = person[k].steps;
    const one = (s: Step, i: number) => ({
      type: 'video', challengeid: `${RUN}_gl_ch0_s${i}`, heading: i ? 'Glance Step Two' : 'Glance Step One',
      status: s === false ? '' : 'completed',
      ...(typeof s === 'number' ? { completed: ago(s) } : {}),
    });
    return [{ type: 'challenge', challengeid: `${RUN}_gl_ch0`, heading: 'Glance Module', challenges: [one(a, 0), one(b, 1)] }];
  };
  await Promise.all((Object.keys(person) as GlancePersonKey[]).flatMap(k => {
    const p = person[k];
    const pid = wsGlancePeople[k].id;
    const pwRef = db.collection('participant workshop').doc(glPwId(k));
    const enrRef = db.collection('workshop participant enrolled').doc(glEnrId(k));
    return [
      enrRef.set({
        docid: glEnrId(k), profileid: pid, status: p.status, workshopref: live, participantworkshopref: pwRef,
        enrollmentdate: ago(p.joined), tags: p.tags, ...(p.started !== undefined ? { workshopStartedAt: ago(p.started) } : {}), ...tag,
      }),
      pwRef.set({
        docid: glPwId(k), profileid: pid, workshopref: live, workshopparticipantenrolledRef: enrRef,
        challenges: stepDoc(k), created: ago(p.joined), ...tag,
      }),
    ];
  }));

  // SOON: one person, tagged only with a dead id → Top tags has nothing to show.
  await db.collection('workshop participant enrolled').doc(wsGlanceIds.ENR_SOON).set({
    docid: wsGlanceIds.ENR_SOON, profileid: wsGlancePeople.waiting.id, status: 'enrollednotstarted',
    workshopref: db.collection('workshopconfiguration').doc(wsGlanceIds.SOON), enrollmentdate: ago(1), tags: [G.ghost], ...tag,
  });
  // SOON: started, but no participant workshop doc was ever written (no tags, so Top tags stays empty).
  await db.collection('workshop participant enrolled').doc(wsGlanceIds.ENR_SOON_NOREC).set({
    docid: wsGlanceIds.ENR_SOON_NOREC, profileid: wsGlanceNoRecord.id, status: 'enrolled',
    workshopref: db.collection('workshopconfiguration').doc(wsGlanceIds.SOON), enrollmentdate: ago(2),
    workshopStartedAt: ago(1), tags: [], ...tag,
  });
}

/**
 * WDG-08's live tick: set one LIVE person's enrolment date (an existing field) and return the value it had,
 * so the case can put it back. Never adds a field.
 */
export async function setGlanceEnrollmentDate(k: GlancePersonKey, value: number | unknown): Promise<unknown> {
  const admin = seed.initAdmin();
  const ref = admin.firestore().collection('workshop participant enrolled').doc(glEnrId(k));
  const prev = (await ref.get()).get('enrollmentdate');
  await ref.update({ enrollmentdate: typeof value === 'number' ? admin.firestore.Timestamp.fromMillis(value) : value });
  return prev;
}

/** Remove the glance world (teardown only). */
export async function clearGlanceWorld(): Promise<void> {
  const db = seed.initAdmin().firestore();
  const drop = (col: string, id: string) => db.collection(col).doc(id).delete().catch(() => undefined);
  const keys = Object.keys(wsGlancePeople) as GlancePersonKey[];
  await Promise.all([
    ...[wsGlanceIds.LIVE, wsGlanceIds.SOON, wsGlanceIds.DONE, wsGlanceIds.EVER, wsGlanceIds.NOEND]
      .map(id => drop('workshopconfiguration', id)),
    drop('workshop participant enrolled', wsGlanceIds.ENR_SOON),
    drop('workshop participant enrolled', wsGlanceIds.ENR_SOON_NOREC),
    drop('participant metadata', wsGlanceNoRecord.id),
    ...keys.map(k => drop('workshop participant enrolled', glEnrId(k))),
    ...keys.map(k => drop('participant workshop', glPwId(k))),
    ...keys.map(k => drop('participant metadata', wsGlancePeople[k].id)),
    ...Object.values(wsGlanceTags).filter((t): t is { id: string; name: string } => typeof t !== 'string')
      .map(t => drop('newusertags', t.id)),
  ]);
}

// =================================================================================================
// 2026-11-18 — Person menu: who reads "Not enrolled in this workshop" (workshop-dashboard-side-person.spec.ts,
// WDP-05/06). Two run-tagged workshops of their OWN (W_DASH and the glance worlds are untouched):
//   PMENU  evergreen (7 days) + paid, so the Share Clicked and Purchase panels exist
//            workshopreferral, claimed 0, for outsider / waiting / started   → Share Clicked lists all three
//            workshoppaymentlog, captured, for outsider only                → Purchase lists only the outsider
//            workshop participant enrolled:
//              outsider  NONE here                                            → "Not enrolled in this workshop"
//              waiting   'enrollednotstarted', no participant workshop doc   → "Not started — no data …"
//              started   'enrolled' + participant workshop doc (1 of 2 steps) → a progress row: "In <title>"
//   OTHER  the outsider IS enrolled and started there, so the wording is about THIS workshop, not "never enrolled".
// New Users Not Enrolled on PMENU also lists the base seed's still-new NU Alpha (never enrolled here).
// Each person has profile_data AND participant metadata with the SAME name/email/phone: the sharer and buyer
// names come from profile_data, and the CF that copies profile_data → participant metadata (when the functions
// emulator loads) then writes the values already there. PRECONDITION writes only; clearPersonMenuWorld removes
// every doc by id. No ATC collection is touched.
// =================================================================================================
export const wsPmenu = {
  WORKSHOP: `${RUN}_W_pmenu`,
  OTHER: `${RUN}_W_pmenu_other`,
  title: `Person Menu Workshop ${RUN}`,
  otherTitle: `Person Menu Other ${RUN}`,
  people: {
    outsider: { id: `${RUN}_pm_pf_outsider`, name: `PM Omar Outsider ${RUN}` },
    waiting: { id: `${RUN}_pm_pf_waiting`, name: `PM Wren Waiting ${RUN}` },
    started: { id: `${RUN}_pm_pf_started`, name: `PM Sana Started ${RUN}` },
  },
  enrolled: {
    waiting: `${RUN}_pm_enr_waiting`,
    started: `${RUN}_pm_enr_started`,
    outsiderOther: `${RUN}_pm_enr_outsider_other`,
  },
  pw: {
    started: `${RUN}_pm_pw_started`,
    outsiderOther: `${RUN}_pm_pw_outsider_other`,
  },
  referrals: {
    outsider: `${RUN}_pm_ref_outsider`,
    waiting: `${RUN}_pm_ref_waiting`,
    started: `${RUN}_pm_ref_started`,
  },
  payment: `${RUN}_pm_wpl_outsider`,
};
export type PmenuPersonKey = keyof typeof wsPmenu.people;

export async function seedPersonMenuWorld(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const T = admin.firestore.Timestamp;
  const tag = { testrunid: RUN, _testdata: true };
  const ago = (days: number) => { const d = new Date(); d.setDate(d.getDate() - days); return T.fromDate(d); };
  const P = wsPmenu;

  const steps = (prefix: string, done: boolean) => [{
    type: 'challenge', challengeid: `${prefix}_ch0`, heading: 'Menu Module', subheading: 'One',
    challenges: [
      { type: 'video', challengeid: `${prefix}_ch0_s0`, heading: 'Menu Step One', status: done ? 'completed' : '' },
      { type: 'video', challengeid: `${prefix}_ch0_s1`, heading: 'Menu Step Two', status: '' },
    ],
  }];
  const workshop = (id: string, title: string, extra: Record<string, any>) =>
    db.collection('workshopconfiguration').doc(id).set({
      docid: id, active: true, workshopcompleted: false, categorybased: false, atcmodel: null, created: ago(10),
      detailpage: {
        type: 'workshop', title, shortdescription: 'seeded person menu',
        workshopStartDate: ago(10), workshopEndDate: ago(1), registrationStartDate: ago(20), registrationEndDate: ago(11),
      },
      challenges: steps(`${RUN}_pm`, false), ...extra, ...tag,
    });
  const wsRef = db.collection('workshopconfiguration').doc(P.WORKSHOP);
  const otherRef = db.collection('workshopconfiguration').doc(P.OTHER);
  const email = (id: string) => `${id.toLowerCase()}@example.com`;

  await Promise.all([
    workshop(P.WORKSHOP, P.title, { evergreenWorkshop: true, evergreenWorkshopMeta: { workshopDays: 7 }, payment: true }),
    workshop(P.OTHER, P.otherTitle, { payment: false }),
    ...Object.values(P.people).flatMap(p => [
      db.collection('profile_data').doc(p.id).set({
        docid: p.id, profileid: p.id, name: p.name, email: email(p.id), number: '9000000004', countrycode: '+91', ...tag,
      }),
      db.collection('participant metadata').doc(p.id).set({
        profileid: p.id, name: p.name, email: email(p.id), countrycode: '+91', phonenumber: '9000000004', ...tag,
      }),
    ]),
  ]);

  const referral = (id: string, profileid: string) =>
    db.collection('workshopreferral').doc(id).set({ docid: id, workshopref: wsRef, profileid, claimed: 0, created: ago(3), ...tag });
  const enrRef = (id: string) => db.collection('workshop participant enrolled').doc(id);
  const pwRef = (id: string) => db.collection('participant workshop').doc(id);
  await Promise.all([
    referral(P.referrals.outsider, P.people.outsider.id),
    referral(P.referrals.waiting, P.people.waiting.id),
    referral(P.referrals.started, P.people.started.id),
    db.collection('workshoppaymentlog').doc(P.payment).set({
      docid: P.payment, status: 'captured', profileid: P.people.outsider.id, amountRupees: 1499, datetime: ago(2), workshopref: wsRef, ...tag,
    }),
    // PMENU: waiting enrolled, not started (no participant workshop doc).
    enrRef(P.enrolled.waiting).set({
      docid: P.enrolled.waiting, profileid: P.people.waiting.id, status: 'enrollednotstarted', workshopref: wsRef,
      enrollmentdate: ago(3), tags: [], ...tag,
    }),
    // PMENU: started, with a participant workshop doc → a progress row.
    enrRef(P.enrolled.started).set({
      docid: P.enrolled.started, profileid: P.people.started.id, status: 'enrolled', workshopref: wsRef,
      participantworkshopref: pwRef(P.pw.started), enrollmentdate: ago(4), workshopStartedAt: ago(3), tags: [], ...tag,
    }),
    pwRef(P.pw.started).set({
      docid: P.pw.started, profileid: P.people.started.id, workshopref: wsRef, workshopparticipantenrolledRef: enrRef(P.enrolled.started),
      challenges: steps(`${RUN}_pm`, true), created: ago(4), ...tag,
    }),
    // OTHER: the outsider is enrolled AND started there — never on PMENU.
    enrRef(P.enrolled.outsiderOther).set({
      docid: P.enrolled.outsiderOther, profileid: P.people.outsider.id, status: 'enrolled', workshopref: otherRef,
      participantworkshopref: pwRef(P.pw.outsiderOther), enrollmentdate: ago(5), workshopStartedAt: ago(4), tags: [], ...tag,
    }),
    pwRef(P.pw.outsiderOther).set({
      docid: P.pw.outsiderOther, profileid: P.people.outsider.id, workshopref: otherRef,
      workshopparticipantenrolledRef: enrRef(P.enrolled.outsiderOther), challenges: steps(`${RUN}_pm`, true), created: ago(5), ...tag,
    }),
  ]);
}

/** Remove the person-menu world (teardown only). */
export async function clearPersonMenuWorld(): Promise<void> {
  const db = seed.initAdmin().firestore();
  const drop = (col: string, id: string) => db.collection(col).doc(id).delete().catch(() => undefined);
  const P = wsPmenu;
  await Promise.all([
    drop('workshopconfiguration', P.WORKSHOP),
    drop('workshopconfiguration', P.OTHER),
    ...Object.values(P.people).flatMap(p => [drop('profile_data', p.id), drop('participant metadata', p.id)]),
    ...Object.values(P.enrolled).map(id => drop('workshop participant enrolled', id)),
    ...Object.values(P.pw).map(id => drop('participant workshop', id)),
    ...Object.values(P.referrals).map(id => drop('workshopreferral', id)),
    drop('workshoppaymentlog', P.payment),
  ]);
}

// =================================================================================================
// 2026-11-18 — /newusersprofile person details dialog with "Delivery on hold" (new-users-details.spec.ts, NUD-*).
// Plan: starlabs-angular specs/plans/2026-11-18-new-user-details-dialog.md.
//
// PRECONDITION writes and TEST-side oracles only. Every doc is run-scoped by id and run-tagged (the teardown sweep
// is the backstop); clearNewUserDetails() removes them after the file, so the people and tags below never reach the
// counts other New Users files take from Firestore (tag panels, Converted, the ops dashboard's movedon window).
//
//   full       every field the dialog shows: phone, status, enable, last_login and movedon at FIXED instants,
//              converted, and six tag ids in a deliberate order — four of this run's own segment tags (doc order
//              is NOT alphabetical), a calendar-type tag (not a segment: the table drops it) and an id with no
//              tag doc (dropped too). The table shows three pills and "+1".
//   bare       a name and created only — every other value is the dialog's empty wording.
//   control    an untouched person: never opened, never toggled. NUD-05 proves the write landed on ONE doc.
//   throwaway  deleted by NUD-07 while its dialog is open; re-seeded by seedNewUserDetailsThrowaway() each run.
//   holder     a second staff-like profile id with a known name, in `participant metadata` ONLY (no profile_data),
//              so the caption's name lookup is also proven on its fallback branch. No CF triggers on that
//              collection, so nothing rewrites the name (unlike profile_data → participant metadata).
// Every person is created a few minutes before the seed runs, so they are the newest rows (page 1 of the list).
// =================================================================================================
export const wsDetails = {
  tags: [
    { id: `${RUN}_nut_nud_d`, name: `NUD Tag Delta ${RUN}` },
    { id: `${RUN}_nut_nud_b`, name: `NUD Tag Bravo ${RUN}` },
    { id: `${RUN}_nut_nud_c`, name: `NUD Tag Charlie ${RUN}` },
    { id: `${RUN}_nut_nud_a`, name: `NUD Tag Alpha ${RUN}` },
  ],
  /** A tag id with no `newusertags` doc: it has no name, so the table (and the dialog) leave it out. */
  ghostTag: `${RUN}_nut_nud_ghost`,
  full: { id: `${RUN}_nu_nud_full`, name: `NUD Full ${RUN}` },
  bare: { id: `${RUN}_nu_nud_bare`, name: `NUD Bare ${RUN}` },
  control: { id: `${RUN}_nu_nud_control`, name: `NUD Control ${RUN}` },
  throwaway: { id: `${RUN}_nu_nud_gone`, name: `NUD Throwaway ${RUN}` },
  holder: { id: `${RUN}_pf_nud_holder`, name: `WS Holder ${RUN}` },
  /** countryCode / phonenumber as the CF writes them (the number keeps its inner space). */
  phone: { cc: '+91', number: '98765 43210' },
  status: 'active',
  /** Fixed local instants: a single-digit PM hour and a single-digit AM hour exercise 'h:mm a'. */
  lastLogin: new Date(2026, 9, 7, 14, 5, 0, 0),
  movedOn: new Date(2026, 2, 3, 9, 40, 0, 0),
  /** The time NUD-07's out-of-app write stamps into the hold record. */
  holdAt: new Date(2026, 10, 2, 16, 45, 0, 0),
};

/** The tag ids on the full person, in their stored order (see the block comment). */
export function wsDetailsFullTagIds(): string[] {
  const T = wsDetails.tags;
  return [T[0].id, wsAddIds.NUT_CAL_A, T[1].id, wsDetails.ghostTag, T[2].id, T[3].id];
}

/** Seed the tags and the full / bare / control people (idempotent: full-document set()). */
export async function seedNewUserDetails(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const T = admin.firestore.Timestamp;
  const tag = { testrunid: RUN, _testdata: true };
  const D = wsDetails;
  const now = Date.now();
  const minutesAgo = (m: number) => { const d = new Date(now - m * 60_000); d.setSeconds(0, 0); return T.fromDate(d); };
  await Promise.all([
    ...D.tags.map(t => db.collection('newusertags').doc(t.id).set({ docid: t.id, type: 'newusersegments', name: t.name, ...tag })),
    db.collection('new_user_data').doc(D.full.id).set({
      docid: D.full.id, uid: `${RUN}_u_nud_full`, profileid: D.full.id, name: D.full.name, email: `${D.full.id}@example.com`,
      phonenumber: D.phone.number, countryCode: D.phone.cc, refferedby: '', refferedprofile: '',
      created: minutesAgo(2), emailVerified: true, registrationMethod: 'email', status: D.status, subscriber: false,
      enable: true, workshoponly: false, tags: wsDetailsFullTagIds(),
      last_login: T.fromDate(D.lastLogin), movedtoexist: true, movedon: T.fromDate(D.movedOn), ...tag,
    }),
    db.collection('new_user_data').doc(D.bare.id).set({ name: D.bare.name, created: minutesAgo(3), ...tag }),
    db.collection('new_user_data').doc(D.control.id).set({
      docid: D.control.id, name: D.control.name, email: `${D.control.id}@example.com`, phonenumber: '9999900012',
      countryCode: '+91', created: minutesAgo(4), status: 'active', enable: true, tags: [], ...tag,
    }),
  ]);
}

/** (Re)create the person NUD-07 deletes while its dialog is open. */
export async function seedNewUserDetailsThrowaway(): Promise<void> {
  const admin = seed.initAdmin();
  const d = new Date(Date.now() - 60_000);
  d.setSeconds(0, 0);
  await admin.firestore().collection('new_user_data').doc(wsDetails.throwaway.id).set({
    docid: wsDetails.throwaway.id, name: wsDetails.throwaway.name, email: `${wsDetails.throwaway.id}@example.com`,
    phonenumber: '9999900013', countryCode: '+91', created: admin.firestore.Timestamp.fromDate(d), enable: true, tags: [],
    testrunid: RUN, _testdata: true,
  });
}

/** The holder's name, where the dialog's lookup finds it on its fallback branch (`participant metadata`). */
export async function seedNewUserDetailsHolder(): Promise<void> {
  const db = seed.initAdmin().firestore();
  const H = wsDetails.holder;
  await db.collection('participant metadata').doc(H.id).set({
    docid: H.id, profileid: H.id, name: H.name, email: `${H.id}@example.com`, testrunid: RUN, _testdata: true,
  });
}

/**
 * Delete the hold fields from every details person, so each case starts from "never put on hold" (re-runs
 * included). update() on a missing doc throws, so each is guarded: a person NUD-07 deleted simply stays gone.
 */
export async function resetNewUserDetailsHold(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const FV = admin.firestore.FieldValue;
  const D = wsDetails;
  await Promise.all([D.full.id, D.bare.id, D.control.id, D.throwaway.id].map(id =>
    db.collection('new_user_data').doc(id)
      .update({ deliveryonhold: FV.delete(), deliveryonholdby: FV.delete() })
      .catch(() => undefined)));
}

/** Remove everything above (afterAll). */
export async function clearNewUserDetails(): Promise<void> {
  const db = seed.initAdmin().firestore();
  const D = wsDetails;
  const drop = (col: string, id: string) => db.collection(col).doc(id).delete().catch(() => undefined);
  await Promise.all([
    ...D.tags.map(t => drop('newusertags', t.id)),
    ...[D.full.id, D.bare.id, D.control.id, D.throwaway.id].map(id => drop('new_user_data', id)),
    drop('participant metadata', D.holder.id),
  ]);
}

/**
 * ORACLE — the name the caption must show for a profile id: `profile_data/{id}.name`, else
 * `participant metadata/{id}.name` (trimmed), else '' (the caption then leaves the name out). Read here, by the
 * test, from what the seed and the CFs wrote; never from the screen.
 */
export async function wsHoldByName(profileId: string): Promise<string> {
  const db = seed.initAdmin().firestore();
  const pick = async (col: string) => {
    const snap = await db.collection(col).doc(profileId).get();
    const v = snap.exists ? (snap.data() || {}).name : '';
    return typeof v === 'string' ? v.trim() : '';
  };
  return (await pick('profile_data')) || (await pick('participant metadata'));
}

/** Out-of-app hold write (NUD-07): the stimulus the open dialog must pick up live. */
export async function setNewUserHoldExternally(id: string, on: boolean, by: string, at: Date): Promise<void> {
  const admin = seed.initAdmin();
  await admin.firestore().collection('new_user_data').doc(id).update({
    deliveryonhold: on, deliveryonholdby: { time: admin.firestore.Timestamp.fromDate(at), user: by },
  });
}

/** Delete one new user (NUD-07's throwaway) while the screen is open. */
export async function deleteNewUser(id: string): Promise<void> {
  await seed.initAdmin().firestore().collection('new_user_data').doc(id).delete();
}

// =================================================================================================
// 2026-11-19 — Workshop dashboard person menu: "Manage tag" (workshop-dashboard-person-tags.spec.ts, WPT-*).
// Plan: starlabs-angular specs/plans/2026-11-19-dashboard-person-manage-tag.md.
//
// Eight newusertags of this run's OWN (the base seed's tags and W_DASH's people are left as they are):
//   apple, banana, add, drop, keep   type 'newusersegments' — what the Manage tag list offers. "wpt apple" is lower
//                                    case on purpose: A→Z ignoring case puts it between "WPT Add" and "WPT Banana",
//                                    a case-sensitive sort puts it last.
//   blank                            a segment whose name is empty — never listed
//   calendar                         type 'wccalendar' — never listed (only segments are)
//   venue                            type 'location' — never listed, but it sits on p0's enrolled doc, so "the
//                                    person's other tags are kept" covers a tag the menu cannot even show
// The enrolled docs' tags (ENR_A for p0, ENR_B for p1) are set per test with setEnrolledTags and removed again after.
// enrollP1Twice adds a SECOND enrolled doc for p1 on W_DASH (the plan's "a second enrolment gets the same change");
// its id sorts after ENR_B, so ENR_B stays p1's first enrolled doc. PRECONDITION writes only; clearPersonTagWorld
// removes every doc by id (the run-tag sweep is the backstop). No ATC collection is touched.
// =================================================================================================
export const wsPersonTags = {
  apple: { id: `${RUN}_nut_wpt_apple`, type: 'newusersegments', name: `wpt apple ${RUN}` },
  banana: { id: `${RUN}_nut_wpt_banana`, type: 'newusersegments', name: `WPT Banana ${RUN}` },
  add: { id: `${RUN}_nut_wpt_add`, type: 'newusersegments', name: `WPT Add ${RUN}` },
  drop: { id: `${RUN}_nut_wpt_drop`, type: 'newusersegments', name: `WPT Drop ${RUN}` },
  keep: { id: `${RUN}_nut_wpt_keep`, type: 'newusersegments', name: `WPT Keep ${RUN}` },
  blank: { id: `${RUN}_nut_wpt_blank`, type: 'newusersegments', name: '' },
  calendar: { id: `${RUN}_nut_wpt_cal`, type: 'wccalendar', name: `WPT Calendar Type ${RUN}` },
  venue: { id: `${RUN}_nut_wpt_venue`, type: 'location', name: `WPT Venue ${RUN}` },
};

/** p1's second enrolled doc on W_DASH (enrollP1Twice). */
export const wsPersonTagDupEnrolledId = `${RUN}_enr_b_wpt_dup`;

/**
 * p0's enrolment on ANOTHER workshop (2026-11-19 review): a write must stay on THIS workshop's enrolled doc, so a
 * plan built from the profile id alone (e.g. querying the enrolled collection by profileid) would show up here. The
 * workshop id names no workshopconfiguration doc, so no dashboard or list anywhere counts this enrolment.
 */
export const wsPersonTagOtherWorkshopId = `${RUN}_ws_wpt_other`;
export const wsPersonTagOtherEnrolledId = `${RUN}_enr_a_wpt_other`;

/** Seed the eight tags and p0's other-workshop enrolment (idempotent: full-document set()). */
export async function seedPersonTagWorld(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const tag = { testrunid: RUN, _testdata: true };
  await Promise.all([
    ...Object.values(wsPersonTags).map(t =>
      db.collection('newusertags').doc(t.id).set({ docid: t.id, type: t.type, name: t.name, ...tag })),
    db.collection('workshop participant enrolled').doc(wsPersonTagOtherEnrolledId).set({
      docid: wsPersonTagOtherEnrolledId, profileid: wsProfileIds.p0, status: 'enrolled',
      workshopref: db.collection('workshopconfiguration').doc(wsPersonTagOtherWorkshopId),
      enrollmentdate: admin.firestore.Timestamp.now(), tags: [wsPersonTags.keep.id], ...tag,
    }),
  ]);
}

/** A second enrolled doc for p1 on W_DASH, 'enrollednotstarted' like ENR_B, carrying the given tag ids. */
export async function enrollP1Twice(tags: string[]): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  await db.collection('workshop participant enrolled').doc(wsPersonTagDupEnrolledId).set({
    docid: wsPersonTagDupEnrolledId, profileid: wsProfileIds.p1, status: 'enrollednotstarted',
    workshopref: db.collection('workshopconfiguration').doc(wsIds.W_DASH),
    enrollmentdate: admin.firestore.Timestamp.now(), tags, testrunid: RUN, _testdata: true,
  });
}

export async function clearP1Twice(): Promise<void> {
  await seed.initAdmin().firestore().collection('workshop participant enrolled').doc(wsPersonTagDupEnrolledId)
    .delete().catch(() => undefined);
}

/** Remove the tags, p1's second enrolment and p0's other-workshop one, and take the tags off ENR_A / ENR_B (teardown only). */
export async function clearPersonTagWorld(): Promise<void> {
  const db = seed.initAdmin().firestore();
  await Promise.all([
    ...Object.values(wsPersonTags).map(t => db.collection('newusertags').doc(t.id).delete().catch(() => undefined)),
    clearP1Twice(),
    db.collection('workshop participant enrolled').doc(wsPersonTagOtherEnrolledId).delete().catch(() => undefined),
    setEnrolledTags(wsIds.ENR_A, null).catch(() => undefined),
    setEnrolledTags(wsIds.ENR_B, null).catch(() => undefined),
  ]);
}

// =================================================================================================
// 2026-11-19 — Workshop Live: the Live button on /workshops and the live feed at /workshoplive/:id
// (workshop-live.spec.ts, WLV-*). Plan: starlabs-angular specs/plans/2026-11-19-workshop-live.md.
//
// Three workshops of this run's OWN, deliberately WITHOUT testrunid (WS-01 counts exactly the base seed's three
// run-tagged workshopconfiguration docs); clearLiveWorld deletes them by id:
//   LIVE     app switch on, not completed → Live button; the feed under test (two main challenges + a zoom call)
//   EMPTY    web switch only, not completed → Live button; ONE person whose steps are finished / in review / untouched
//            (and whose zoom call is completed), so the empty state means "nothing completed", not "no documents"
//   DONE_ON  marked completed while its app and EiFlix mobile switches are still on → NO Live button (Active chip rule)
// plus a fourth workshop id, OTHER, with no config doc: p0's step there is the NEWEST completion of all, so a screen
// that ever read by person instead of by workshop would put it at the top of LIVE's feed. With no config doc,
// /workshoplive/OTHER is also the "no such workshop" error; WLV-06 then creates one (createLiveOtherWorkshop) and
// Retry must recover. (The base seed's PW_A — p0 on W_DASH, a completed step — is a second other-workshop control.)
//
// The people on LIVE (participant workshop docs, run-tagged; no spec counts that collection by tag):
//   p0, p1    existing users — `participant metadata` from seed-workshops.js; names are CF-owned, so specs assert
//             wsMetaNames after alignWorkshopMetadataNames()
//   newUser   ONLY in new_user_data (camelCase countryCode, '+44'); no participant metadata, no profile_data
//   ghost     in neither collection → "Unknown", with "—" for phone and email
//   late      `participant metadata` ONLY (no profile_data, so no CF renames them). Their participant workshop doc is
//             written by WLV-04 WHILE THE PAGE IS OPEN (addLiveLateParticipant) — never by the seed
//
// LIVE's steps (the config doc; sub names in `name`, as the v2 editor writes them):
//   m1 'Live Module One' / 'Basics'    s1 name 'WLV Welcome Video' + heading 'Video' (the name wins), s2 'WLV First
//                                      Reflection' (an assignment), s3 'WLV Bonus Audio'
//   m2 'Live Module Two' / 'Practice'  s1 'WLV Practice Quiz', s2 'WLV Practice Form', s3 heading ONLY 'WLV Practice Note'
//   zoom                               a main challenge with no sub challenges
// Pivots in the participant copies:
//   • newUser's copy has DRIFTED (as when the config sync does not run): mains and subs in another order, m2's
//     heading stale and the completed sub's name stale ('WLV Stale Copy Name') → the screen must name it from the
//     config by challengeid ('Live Module Two: Practice' / 'WLV Practice Quiz'), never from the copy or by index
//   • p0's copy has a sub the config no longer has ('WLV Retired Step') → named from the copy (the fallback)
//   • p0's 'WLV Bonus Audio' is completed with NO time → last row, "—"
//   • p1: a 'finished' step and an 'inreview' step (both stamped NEWER than every completion) and a completed zoom
//     call (a main challenge, not a sub) → none of them is a row
// PRECONDITION writes only: the specs assert what the APP renders from them. No ATC collection is touched.
// =================================================================================================
const WLV = {
  M1: `${RUN}_wlv_m1`, M1S1: `${RUN}_wlv_m1_s1`, M1S2: `${RUN}_wlv_m1_s2`, M1S3: `${RUN}_wlv_m1_s3`,
  M1S4_RETIRED: `${RUN}_wlv_m1_s4_retired`,
  M2: `${RUN}_wlv_m2`, M2S1: `${RUN}_wlv_m2_s1`, M2S2: `${RUN}_wlv_m2_s2`, M2S3: `${RUN}_wlv_m2_s3`,
  ZOOM: `${RUN}_wlv_zoom`,
  /** OTHER's own step — an id LIVE's config does not have, so a leaked row would read 'WLV Other Workshop Step'. */
  OTHER_S1: `${RUN}_wlv_other_s1`,
};

export const wsLive = {
  LIVE: `${RUN}_W_wlv_live`,
  EMPTY: `${RUN}_W_wlv_empty`,
  DONE_ON: `${RUN}_W_wlv_done_on`,
  /** A workshop id with NO workshopconfiguration doc — only p0's newest completion points at it. */
  OTHER: `${RUN}_W_wlv_other`,
  titles: {
    LIVE: `Live Feed Workshop ${RUN}`,
    EMPTY: `Live Empty Workshop ${RUN}`,
    DONE_ON: `Completed Switch On Workshop ${RUN}`,
    /** OTHER's title once createLiveOtherWorkshop() gives it a config doc (WLV-06's Retry). */
    OTHER: `Live Other Workshop ${RUN}`,
  },
  people: {
    newUser: { id: `${RUN}_pf_wlv_new`, name: `WLV Nina NewUser ${RUN}`, email: `wlv.nina.${RUN}@example.com`, cc: '+44', phone: '7700900123' },
    ghost: { id: `${RUN}_pf_wlv_ghost` },
    late: { id: `${RUN}_pf_wlv_late`, name: `WLV Lata Late ${RUN}`, email: `wlv.lata.${RUN}@example.com`, cc: '+91', phone: '9811100022' },
  },
  /** participant workshop doc ids. */
  pw: {
    p0: `${RUN}_pw_wlv_p0`, p1: `${RUN}_pw_wlv_p1`, newUser: `${RUN}_pw_wlv_new`, ghost: `${RUN}_pw_wlv_ghost`,
    late: `${RUN}_pw_wlv_late`, emptyP0: `${RUN}_pw_wlv_empty_p0`, otherP0: `${RUN}_pw_wlv_other_p0`,
  },
  /** The main challenge as the screen names it: `heading: subheading` from the CONFIG. */
  main: { one: 'Live Module One: Basics', two: 'Live Module Two: Practice' },
  sub: {
    welcome: 'WLV Welcome Video', reflection: 'WLV First Reflection', bonus: 'WLV Bonus Audio', retired: 'WLV Retired Step',
    quiz: 'WLV Practice Quiz', form: 'WLV Practice Form', note: 'WLV Practice Note',
    /** Never on screen: the drifted copy's stale names, and the other workshop's step. */
    stale: 'WLV Stale Copy Name', staleMain: 'Old Module Heading', other: 'WLV Other Workshop Step',
  },
  /** Fixed local instants (seed-time Node and the test browser share the machine's zone). */
  at: {
    p0Retired: new Date(2026, 10, 1, 7, 30, 0, 0),
    p0Welcome: new Date(2026, 10, 2, 9, 5, 0, 0),
    p1Welcome: new Date(2026, 10, 3, 10, 15, 0, 0),
    p0ReflectionSubmitted: new Date(2026, 10, 3, 8, 0, 0, 0),   // `reviewed` = submitted for review, not the completion
    p0Reflection: new Date(2026, 10, 4, 14, 20, 0, 0),          // `completed` = the approval time
    newQuiz: new Date(2026, 10, 5, 16, 45, 0, 0),
    p1Form: new Date(2026, 10, 6, 18, 30, 0, 0),
    ghostNote: new Date(2026, 10, 7, 7, 50, 0, 0),
    // negative controls — each NEWER than every real completion, so a leak would sit at the top
    p1Zoom: new Date(2026, 10, 9, 9, 0, 0, 0),
    p1Finished: new Date(2026, 10, 10, 12, 0, 0, 0),
    p1InReview: new Date(2026, 10, 10, 13, 0, 0, 0),
    otherWorkshop: new Date(2026, 10, 11, 10, 0, 0, 0),
    // WLV-04's arrivals, written while the page is open — newer still
    p1QuizLive: new Date(2026, 10, 12, 8, 10, 0, 0),
    lateWelcome: new Date(2026, 10, 13, 11, 25, 0, 0),
  },
};

export type LivePersonKey = 'p0' | 'p1' | 'newUser' | 'ghost' | 'late';
export interface LiveCompletion { who: LivePersonKey; main: string; sub: string; at: Date | null }

/** Every completion the seed puts on LIVE (in no particular order — the spec sorts). */
export const wsLiveSeededCompletions: LiveCompletion[] = [
  { who: 'p0', main: wsLive.main.one, sub: wsLive.sub.retired, at: wsLive.at.p0Retired },
  { who: 'p0', main: wsLive.main.one, sub: wsLive.sub.welcome, at: wsLive.at.p0Welcome },
  { who: 'p1', main: wsLive.main.one, sub: wsLive.sub.welcome, at: wsLive.at.p1Welcome },
  { who: 'p0', main: wsLive.main.one, sub: wsLive.sub.reflection, at: wsLive.at.p0Reflection },
  { who: 'newUser', main: wsLive.main.two, sub: wsLive.sub.quiz, at: wsLive.at.newQuiz },
  { who: 'p1', main: wsLive.main.two, sub: wsLive.sub.form, at: wsLive.at.p1Form },
  { who: 'ghost', main: wsLive.main.two, sub: wsLive.sub.note, at: wsLive.at.ghostNote },
  { who: 'p0', main: wsLive.main.one, sub: wsLive.sub.bonus, at: null },
];

/** The two completions WLV-04 writes while the page is open, in the order it writes them. */
export const wsLiveArrivals: { p1Quiz: LiveCompletion; late: LiveCompletion } = {
  p1Quiz: { who: 'p1', main: wsLive.main.two, sub: wsLive.sub.quiz, at: wsLive.at.p1QuizLive },
  late: { who: 'late', main: wsLive.main.one, sub: wsLive.sub.welcome, at: wsLive.at.lateWelcome },
};

/** LIVE's (and EMPTY's) config steps. */
function liveConfigChallenges(): any[] {
  const S = wsLive.sub;
  return [
    { type: 'challenge', challengeid: WLV.M1, heading: 'Live Module One', subheading: 'Basics', challenges: [
      { type: 'video', challengeid: WLV.M1S1, name: S.welcome, heading: 'Video', status: '' },
      { type: 'assignment', assignmenttype: 'question', submissionformat: 'text', challengeid: WLV.M1S2, name: S.reflection, status: '' },
      { type: 'audio', challengeid: WLV.M1S3, name: S.bonus, status: '' },
    ] },
    { type: 'challenge', challengeid: WLV.M2, heading: 'Live Module Two', subheading: 'Practice', challenges: [
      { type: 'quiz', challengeid: WLV.M2S1, name: S.quiz, status: '' },
      { type: 'form', challengeid: WLV.M2S2, name: S.form, status: '' },
      { type: 'note', challengeid: WLV.M2S3, heading: S.note, status: '' },
    ] },
    { type: 'zoomcall', challengeid: WLV.ZOOM, heading: 'Live Call', subheading: 'with the coach', status: 'pending' },
  ];
}

/** A participant's copy of the steps: the config with per-challengeid fields merged on (status, completed, …). */
function liveProgress(subs: Record<string, Record<string, any>>, mains: Record<string, Record<string, any>> = {}): any[] {
  return liveConfigChallenges().map(m => ({
    ...m, ...(mains[m.challengeid] || {}),
    ...(Array.isArray(m.challenges) ? { challenges: m.challenges.map((s: any) => ({ ...s, ...(subs[s.challengeid] || {}) })) } : {}),
  }));
}

/** p1's copy, as seeded; `quizAt` additionally completes m2/s1 (WLV-04's first arrival). */
function liveP1Progress(T: any, quizAt?: Date): any[] {
  const done = (d: Date) => ({ status: 'completed', completed: T.fromDate(d) });
  return liveProgress({
    [WLV.M1S1]: done(wsLive.at.p1Welcome),
    [WLV.M1S2]: { status: 'finished', finished: T.fromDate(wsLive.at.p1Finished) },
    [WLV.M1S3]: { status: 'inreview', reviewed: T.fromDate(wsLive.at.p1InReview) },
    [WLV.M2S2]: done(wsLive.at.p1Form),
    ...(quizAt ? { [WLV.M2S1]: done(quizAt) } : {}),
  }, { [WLV.ZOOM]: { status: 'completed', completed: T.fromDate(wsLive.at.p1Zoom) } });
}

/** Seed the world above (idempotent: full-document set()). Also removes WLV-04's late doc, so every case starts clean. */
export async function seedLiveWorld(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const T = admin.firestore.Timestamp;
  const tag = { testrunid: RUN, _testdata: true };
  const L = wsLive;
  const P = L.people;
  const done = (d: Date) => ({ status: 'completed', completed: T.fromDate(d) });
  const day = (n: number) => T.fromMillis(Date.now() + n * 86_400_000);
  const cfg = (id: string) => db.collection('workshopconfiguration').doc(id);
  // No testrunid on the config docs (WS-01) — same shape as seedListFilterWorkshops.
  const workshop = (id: string, title: string, flags: Record<string, any>, withSteps: boolean) => cfg(id).set({
    docid: id, atcmodel: null, categorybased: false, created: day(-3), workshoptype: 'liveworkshop',
    detailpage: { type: 'workshop', title, shortdescription: 'seeded workshop live',
      workshopStartDate: day(-2), workshopEndDate: day(8), registrationStartDate: day(-6), registrationEndDate: day(0) },
    ...flags, ...(withSteps ? { challenges: liveConfigChallenges() } : {}),
  });
  const pw = (id: string, profileid: string, workshopId: string, challenges: any[]) =>
    db.collection('participant workshop').doc(id).set({
      docid: id, profileid, workshopref: cfg(workshopId), challenges, created: day(-2), ...tag,
    });

  // p0 on LIVE: three dated completions (one on a sub the config no longer has), one undated
  const p0 = liveProgress({
    [WLV.M1S1]: done(L.at.p0Welcome),
    [WLV.M1S2]: { ...done(L.at.p0Reflection), reviewed: T.fromDate(L.at.p0ReflectionSubmitted) },
    [WLV.M1S3]: { status: 'completed' },
  });
  p0[0].challenges.push({ type: 'video', challengeid: WLV.M1S4_RETIRED, name: L.sub.retired, ...done(L.at.p0Retired) });

  // newUser on LIVE: a DRIFTED copy — mains and subs reordered, stale main heading and stale sub name
  const nu = liveProgress({ [WLV.M2S1]: { ...done(L.at.newQuiz), name: L.sub.stale } });
  const [m1, m2, zoom] = nu;
  const drifted = [{ ...m2, heading: L.sub.staleMain, challenges: [...m2.challenges].reverse() }, zoom, m1];

  const other = liveProgress({});
  other[0].challenges.push({ type: 'video', challengeid: WLV.OTHER_S1, name: L.sub.other, ...done(L.at.otherWorkshop) });

  await Promise.all([
    workshop(L.LIVE, L.titles.LIVE, { active: true, webactive: false, eiflixmobileactive: false, workshopcompleted: false }, true),
    workshop(L.EMPTY, L.titles.EMPTY, { active: false, webactive: true, eiflixmobileactive: false, workshopcompleted: false }, true),
    workshop(L.DONE_ON, L.titles.DONE_ON, { active: true, webactive: false, eiflixmobileactive: true, workshopcompleted: true }, false),
    db.collection('new_user_data').doc(P.newUser.id).set({
      docid: P.newUser.id, uid: `${RUN}_u_wlv_new`, name: P.newUser.name, email: P.newUser.email,
      phonenumber: P.newUser.phone, countryCode: P.newUser.cc, created: T.fromDate(new Date(2026, 0, 5, 9, 0, 0, 0)),
      enable: true, status: 'active', tags: [], ...tag,
    }),
    db.collection('participant metadata').doc(P.late.id).set({
      docid: P.late.id, profileid: P.late.id, name: P.late.name, email: P.late.email,
      phonenumber: P.late.phone, countrycode: P.late.cc, ...tag,
    }),
    // the ghost is in NEITHER collection (a re-run must not find a leftover)
    db.collection('participant metadata').doc(P.ghost.id).delete().catch(() => undefined),
    db.collection('new_user_data').doc(P.ghost.id).delete().catch(() => undefined),
    pw(L.pw.p0, wsProfileIds.p0, L.LIVE, p0),
    pw(L.pw.p1, wsProfileIds.p1, L.LIVE, liveP1Progress(T)),
    pw(L.pw.newUser, P.newUser.id, L.LIVE, drifted),
    pw(L.pw.ghost, P.ghost.id, L.LIVE, liveProgress({ [WLV.M2S3]: done(L.at.ghostNote) })),
    // EMPTY: p0 has touched steps, but none is completed (finished, in review; the zoom call is a main challenge)
    pw(L.pw.emptyP0, wsProfileIds.p0, L.EMPTY, liveProgress({
      [WLV.M1S1]: { status: 'finished', finished: T.fromDate(L.at.p1Finished) },
      [WLV.M1S2]: { status: 'inreview', reviewed: T.fromDate(L.at.p1InReview) },
    }, { [WLV.ZOOM]: { status: 'completed', completed: T.fromDate(L.at.p1Zoom) } })),
    // OTHER: p0's newest completion of all, on a workshop that is not LIVE — on a step id of its own (not in LIVE's
    // config), so if it ever leaked into LIVE's feed it would be named from the copy and the WLV-03 check would see it
    pw(L.pw.otherP0, wsProfileIds.p0, L.OTHER, other),
    db.collection('participant workshop').doc(L.pw.late).delete().catch(() => undefined),
    // OTHER has no config doc until WLV-06 creates one
    cfg(L.OTHER).delete().catch(() => undefined),
  ]);
}

/**
 * WLV-06: give OTHER a config doc (no testrunid, like the others) — an active workshop with a title and NO steps,
 * so its one row is named from p0's own copy. Removed again by seedLiveWorld / clearLiveWorld.
 */
export async function createLiveOtherWorkshop(): Promise<void> {
  const admin = seed.initAdmin();
  const T = admin.firestore.Timestamp;
  const day = (n: number) => T.fromMillis(Date.now() + n * 86_400_000);
  await admin.firestore().collection('workshopconfiguration').doc(wsLive.OTHER).set({
    docid: wsLive.OTHER, atcmodel: null, categorybased: false, created: day(-3), workshoptype: 'liveworkshop',
    active: true, webactive: false, eiflixmobileactive: false, workshopcompleted: false,
    detailpage: { type: 'workshop', title: wsLive.titles.OTHER, shortdescription: 'seeded workshop live (other)',
      workshopStartDate: day(-2), workshopEndDate: day(8), registrationStartDate: day(-6), registrationEndDate: day(0) },
  });
}

/**
 * WLV-04's first arrival: p1 completes m2/s1 ('WLV Practice Quiz') — the whole `challenges` array rewritten, as
 * the apps write it. Every other step of p1's stays as seeded.
 */
export async function completeLiveQuizForP1(): Promise<void> {
  const admin = seed.initAdmin();
  await admin.firestore().collection('participant workshop').doc(wsLive.pw.p1)
    .update({ challenges: liveP1Progress(admin.firestore.Timestamp, wsLive.at.p1QuizLive) });
}

/** WLV-04's second arrival: a person NOT yet on screen gets a participant workshop doc on LIVE with one completion. */
export async function addLiveLateParticipant(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const T = admin.firestore.Timestamp;
  await db.collection('participant workshop').doc(wsLive.pw.late).set({
    docid: wsLive.pw.late, profileid: wsLive.people.late.id,
    workshopref: db.collection('workshopconfiguration').doc(wsLive.LIVE),
    challenges: liveProgress({ [WLV.M1S1]: { status: 'completed', completed: T.fromDate(wsLive.at.lateWelcome) } }),
    created: T.now(), testrunid: RUN, _testdata: true,
  });
}

/** Remove everything above by id (afterAll; the run-tag sweep is the backstop for the tagged docs). */
export async function clearLiveWorld(): Promise<void> {
  const db = seed.initAdmin().firestore();
  const drop = (col: string, id: string) => db.collection(col).doc(id).delete().catch(() => undefined);
  const L = wsLive;
  await Promise.all([
    ...[L.LIVE, L.EMPTY, L.DONE_ON, L.OTHER].map(id => drop('workshopconfiguration', id)),
    ...Object.values(L.pw).map(id => drop('participant workshop', id)),
    drop('new_user_data', L.people.newUser.id),
    drop('participant metadata', L.people.late.id),
  ]);
}

// =================================================================================================
// 2026-11-19 — Workshop Live, addition: 20 rows a page and a search by name / phone / email
// (workshop-live.spec.ts WLV-08..11; the plan's last section, "Addition: pagination and search").
//
// PAGED — a live workshop of its own (app switch on, LIVE's steps; NO testrunid on the config doc, for WS-01) with 26
// completions by five people, one completion per sub challenge per person, each at its own instant: completion i
// (0 = oldest) is person ORDER[i % 5]'s sub challenge ⌊i / 5⌋, stamped on 1 Oct + i days. So:
//   • 26 rows → page 1 holds the 20 newest, page 2 the 6 oldest, and every person's rows sit on BOTH pages (a search
//     that only looked at the page on screen would miss some)
//   • names, emails and phones are distinct; the WLV-09 search terms each occur in exactly one person's name / email /
//     phone (pinned by the spec), except "crew": four of the five emails carry it (21 rows, still two pages) and Emil's
//     does not — the multi-person search and its control
//   • nobody has profile_data, so no CF rewrites their names (unlike p0/p1 — see wsMetaNames). Four are in
//     `participant metadata` only; Chen is in new_user_data only (camelCase countryCode), so the search covers both
//     ways the screen looks people up
//   • Farah is the live arrival: her metadata is seeded, but her participant workshop doc is written only WHILE THE
//     PAGE IS OPEN (addLivePagedArrivals), each arrival newer than every seeded completion
// seedLivePagedWorld(n) seeds only the n OLDEST completions (WLV-11 starts from exactly 20 — one full page, no pager).
// PRECONDITION writes only; clearLivePagedWorld removes everything by id. No ATC collection is touched.
// =================================================================================================
export type PagedPersonKey = 'asha' | 'meera' | 'chen' | 'dora' | 'emil' | 'farah';
export interface PagedPerson { id: string; name: string; email: string; cc: string; phone: string; source: 'metadata' | 'new_user_data' }
export interface PagedCompletion { who: PagedPersonKey; main: string; sub: string; at: Date }

export const wsLivePaged = {
  ID: `${RUN}_W_wlv_paged`,
  title: `Live Paged Workshop ${RUN}`,
  people: {
    asha: { id: `${RUN}_pf_wlvp_asha`, name: `WLV Asha Rao ${RUN}`, email: `asha.crew.${RUN}@example.com`, cc: '+91', phone: '9000011111', source: 'metadata' },
    meera: { id: `${RUN}_pf_wlvp_meera`, name: `WLV Meera Quinlan ${RUN}`, email: `mq.crew.${RUN}@example.com`, cc: '+91', phone: '9000022222', source: 'metadata' },
    chen: { id: `${RUN}_pf_wlvp_chen`, name: `WLV Chen Wu ${RUN}`, email: `zenith.chen.crew.${RUN}@example.com`, cc: '+44', phone: '7700900456', source: 'new_user_data' },
    dora: { id: `${RUN}_pf_wlvp_dora`, name: `WLV Dora Silva ${RUN}`, email: `dora.crew.${RUN}@example.com`, cc: '+91', phone: '9123456780', source: 'metadata' },
    emil: { id: `${RUN}_pf_wlvp_emil`, name: `WLV Emil Berg ${RUN}`, email: `emil.berg.${RUN}@example.com`, cc: '+61', phone: '412345678', source: 'metadata' },
    farah: { id: `${RUN}_pf_wlvp_farah`, name: `WLV Farah Arrival ${RUN}`, email: `farah.arrival.${RUN}@example.com`, cc: '+91', phone: '9555512345', source: 'metadata' },
  } as Record<PagedPersonKey, PagedPerson>,
  /** The five people with seeded completions, in the order completion i cycles through them. */
  order: ['asha', 'meera', 'chen', 'dora', 'emil'] as PagedPersonKey[],
  pw: (who: PagedPersonKey) => `${RUN}_pw_wlvp_${who}`,
};

/** LIVE's six sub challenges as the screen names them (config `heading: subheading` / sub name), with their ids. */
const WLVP_SUBS = [
  { id: WLV.M1S1, main: wsLive.main.one, sub: wsLive.sub.welcome },
  { id: WLV.M1S2, main: wsLive.main.one, sub: wsLive.sub.reflection },
  { id: WLV.M1S3, main: wsLive.main.one, sub: wsLive.sub.bonus },
  { id: WLV.M2S1, main: wsLive.main.two, sub: wsLive.sub.quiz },
  { id: WLV.M2S2, main: wsLive.main.two, sub: wsLive.sub.form },
  { id: WLV.M2S3, main: wsLive.main.two, sub: wsLive.sub.note },
];
const wlvpSubId = (c: PagedCompletion): string => WLVP_SUBS.find(s => s.sub === c.sub)!.id;

/** Every completion the seed can put on PAGED, OLDEST FIRST (26; distinct local instants, one a day from 1 Oct 2026). */
export const wsLivePagedCompletions: PagedCompletion[] = Array.from({ length: 26 }, (_, i) => {
  const s = WLVP_SUBS[Math.floor(i / 5)];
  return { who: wsLivePaged.order[i % 5], main: s.main, sub: s.sub, at: new Date(2026, 9, 1 + i, 8 + (i % 10), (i * 7) % 60, 0, 0) };
});

/**
 * Farah's completions, in the order WLV-11 writes them while the page is open — each newer than everything before, and
 * each on a sub challenge other than the row it displaces from the top (20 seeded: the newest is Emil's quiz), so a
 * "the top row changed" check cannot pass before the arrival lands.
 */
export const wsLivePagedArrivals: PagedCompletion[] = [
  { who: 'farah', main: WLVP_SUBS[0].main, sub: WLVP_SUBS[0].sub, at: new Date(2026, 10, 1, 9, 10, 0, 0) },
  { who: 'farah', main: WLVP_SUBS[4].main, sub: WLVP_SUBS[4].sub, at: new Date(2026, 10, 2, 10, 20, 0, 0) },
  { who: 'farah', main: WLVP_SUBS[1].main, sub: WLVP_SUBS[1].sub, at: new Date(2026, 10, 3, 11, 30, 0, 0) },
];

/** One person's participant workshop doc on PAGED: LIVE's steps with exactly these sub challenges completed. */
function pagedPwDoc(db: any, T: any, who: PagedPersonKey, mine: PagedCompletion[]): Record<string, any> {
  const subs: Record<string, Record<string, any>> = {};
  for (const c of mine) subs[wlvpSubId(c)] = { status: 'completed', completed: T.fromDate(c.at) };
  return {
    docid: wsLivePaged.pw(who), profileid: wsLivePaged.people[who].id,
    workshopref: db.collection('workshopconfiguration').doc(wsLivePaged.ID),
    challenges: liveProgress(subs), created: T.fromDate(new Date(2026, 8, 30, 9, 0, 0, 0)), testrunid: RUN, _testdata: true,
  };
}

/** Seed PAGED with its `count` OLDEST completions (idempotent: full-document set()); Farah's doc is removed. */
export async function seedLivePagedWorld(count: number = wsLivePagedCompletions.length): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const T = admin.firestore.Timestamp;
  const tag = { testrunid: RUN, _testdata: true };
  const P = wsLivePaged;
  const day = (n: number) => T.fromMillis(Date.now() + n * 86_400_000);
  const seeded = wsLivePagedCompletions.slice(0, count);
  const person = (who: PagedPersonKey) => {
    const p = P.people[who];
    const meta = db.collection('participant metadata').doc(p.id);
    const fresh = db.collection('new_user_data').doc(p.id);
    // each person in exactly ONE people collection (a leftover in the other would change which record is shown)
    return p.source === 'new_user_data'
      ? [meta.delete().catch(() => undefined), fresh.set({
        docid: p.id, uid: `${p.id}_u`, name: p.name, email: p.email, phonenumber: p.phone, countryCode: p.cc,
        created: T.fromDate(new Date(2026, 0, 6, 9, 0, 0, 0)), enable: true, status: 'active', tags: [], ...tag })]
      : [fresh.delete().catch(() => undefined), meta.set({
        docid: p.id, profileid: p.id, name: p.name, email: p.email, phonenumber: p.phone, countrycode: p.cc, ...tag })];
  };
  await Promise.all([
    db.collection('workshopconfiguration').doc(P.ID).set({
      docid: P.ID, atcmodel: null, categorybased: false, created: day(-3), workshoptype: 'liveworkshop',
      active: true, webactive: false, eiflixmobileactive: false, workshopcompleted: false,
      detailpage: { type: 'workshop', title: P.title, shortdescription: 'seeded workshop live (paged)',
        workshopStartDate: day(-2), workshopEndDate: day(8), registrationStartDate: day(-6), registrationEndDate: day(0) },
      challenges: liveConfigChallenges(),
    }),
    ...(Object.keys(P.people) as PagedPersonKey[]).flatMap(person),
    ...P.order.map((who) => {
      const ref = db.collection('participant workshop').doc(P.pw(who));
      const mine = seeded.filter(c => c.who === who);
      return mine.length ? ref.set(pagedPwDoc(db, T, who, mine)) : ref.delete().catch(() => undefined);
    }),
    db.collection('participant workshop').doc(P.pw('farah')).delete().catch(() => undefined),
  ]);
}

/**
 * WLV-11's arrivals: Farah's participant workshop doc on PAGED with her first `k` arrivals completed — k = 1 creates
 * the doc (a person not on screen yet), a later k rewrites her whole steps list, as the apps write it.
 */
export async function addLivePagedArrivals(k: number): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  await db.collection('participant workshop').doc(wsLivePaged.pw('farah'))
    .set(pagedPwDoc(db, admin.firestore.Timestamp, 'farah', wsLivePagedArrivals.slice(0, k)));
}

/** Remove PAGED's world by id (afterAll; the run-tag sweep is the backstop for the tagged docs). */
export async function clearLivePagedWorld(): Promise<void> {
  const db = seed.initAdmin().firestore();
  const drop = (col: string, id: string) => db.collection(col).doc(id).delete().catch(() => undefined);
  const P = wsLivePaged;
  const who = Object.keys(P.people) as PagedPersonKey[];
  await Promise.all([
    drop('workshopconfiguration', P.ID),
    ...who.map(w => drop('participant workshop', P.pw(w))),
    ...who.map(w => drop('participant metadata', P.people[w].id)),
    ...who.map(w => drop('new_user_data', P.people[w].id)),
  ]);
}

// =================================================================================================
// 2026-11-19 — Workshop Live, addition: the Journey and Customer status columns
// (workshop-live.spec.ts WLV-12..13; the plan's last section, "Addition: Journey and Customer status columns").
//
// KINDS — a live workshop of its own (app switch on; NO testrunid on the config doc, for WS-01) with ONE main challenge
// and one sub challenge per person, so each person's single completion — and so their row — is told apart by its sub
// name. Two run-scoped journeys, ALPHA and BETA (`journey` = the name the screen shows). Nobody here has profile_data,
// so the profile_data → participant metadata CF never rewrites a name (unlike p0/p1 — see wsMetaNames).
//   alphaActive      metadata: activejourney ALPHA, 'active'
//   noJourney        metadata: NO activejourney field, 'non active'
//   missingJourney   metadata: activejourney = an id with NO journey doc, 'discontinued'   (the raw id must never show)
//   blankJourney     metadata: activejourney '', 'banned'
//   noStatus         metadata: activejourney BETA, customerstatus ''
//   converted        metadata: BETA, 'late'  + new_user_data with movedtoexist: true (other name / email / phone)
//   stillNew         metadata: ALPHA, 'active' + new_user_data, movedtoexist ABSENT (other name / email / phone)
//   stillNewFalse    metadata: BETA, 'non active' + new_user_data with movedtoexist: false
//   newOnly          new_user_data only (camelCase countryCode)
//   ghost            in neither collection
// WLV-13's arrivals — their people docs are seeded, their participant workshop docs are written only WHILE THE PAGE IS
// OPEN (addLiveKindsArrival), each newer than every seeded completion:
//   arrivalExisting  metadata only: ALPHA, 'active'                     (the control: an arrival is not "new" per se)
//   arrivalNew       metadata: BETA, 'late' + new_user_data, movedtoexist ABSENT
// The labels each must read are DECLARED by the spec (and pinned there against these docs); this is data only.
// PRECONDITION writes only; clearLiveKindsWorld removes everything by id. No ATC collection is touched.
// =================================================================================================
export type KindsPersonKey =
  | 'alphaActive' | 'noJourney' | 'missingJourney' | 'blankJourney' | 'noStatus' | 'converted'
  | 'stillNew' | 'stillNewFalse' | 'newOnly' | 'ghost' | 'arrivalExisting' | 'arrivalNew';
export interface KindsContact { name: string; email: string; cc: string; phone: string }
export interface KindsPerson {
  id: string;
  /** Their one sub challenge on KINDS (unique per person) and when they completed it. */
  sub: string;
  subId: string;
  at: Date;
  /** participant metadata, if they have it. `journey`: the activejourney written (undefined = no such field). */
  meta?: KindsContact & { journey?: string; status: string };
  /** new_user_data, if they have it. `movedtoexist`: undefined = no such field. */
  nud?: KindsContact & { movedtoexist?: boolean };
}

const WLVK_J = {
  ALPHA: `${RUN}_J_wlvk_alpha`,
  BETA: `${RUN}_J_wlvk_beta`,
  /** An activejourney value with NO journey doc behind it. */
  MISSING: `${RUN}_J_wlvk_missing`,
};
const wlvkContact = (first: string, cc: string, phone: string): KindsContact =>
  ({ name: `WLVK ${first} ${RUN}`, email: `wlvk.${first.toLowerCase().replace(/\s+/g, '.')}.${RUN}@example.com`, cc, phone });
const wlvkPerson = (key: string, n: number, at: Date, rest: Pick<KindsPerson, 'meta' | 'nud'>): KindsPerson =>
  ({ id: `${RUN}_pf_wlvk_${key}`, sub: `WLVK Step ${n} ${key}`, subId: `${RUN}_wlvk_s${n}`, at, ...rest });

export const wsLiveKinds = {
  ID: `${RUN}_W_wlv_kinds`,
  title: `Live Kinds Workshop ${RUN}`,
  /** The main challenge as the screen names it (`heading: subheading` from the config). */
  main: 'Kinds Module: People',
  journeys: {
    alpha: { id: WLVK_J.ALPHA, name: `WLVK Alpha Journey ${RUN}` },
    beta: { id: WLVK_J.BETA, name: `WLVK Beta Journey ${RUN}` },
    missingId: WLVK_J.MISSING,
  },
  people: {
    alphaActive: wlvkPerson('alphaActive', 1, new Date(2026, 9, 3, 9, 10, 0, 0), {
      meta: { ...wlvkContact('Aarav Alpha', '+91', '9300000001'), journey: WLVK_J.ALPHA, status: 'active' } }),
    noJourney: wlvkPerson('noJourney', 2, new Date(2026, 9, 7, 10, 20, 0, 0), {
      meta: { ...wlvkContact('Bina Bare', '+91', '9300000002'), status: 'non active' } }),
    missingJourney: wlvkPerson('missingJourney', 3, new Date(2026, 9, 1, 11, 30, 0, 0), {
      meta: { ...wlvkContact('Chirag Gone', '+91', '9300000003'), journey: WLVK_J.MISSING, status: 'discontinued' } }),
    blankJourney: wlvkPerson('blankJourney', 4, new Date(2026, 9, 9, 12, 40, 0, 0), {
      meta: { ...wlvkContact('Divya Blank', '+91', '9300000004'), journey: '', status: 'banned' } }),
    noStatus: wlvkPerson('noStatus', 5, new Date(2026, 9, 5, 13, 50, 0, 0), {
      meta: { ...wlvkContact('Eshan Plain', '+91', '9300000005'), journey: WLVK_J.BETA, status: '' } }),
    converted: wlvkPerson('converted', 6, new Date(2026, 9, 2, 14, 15, 0, 0), {
      meta: { ...wlvkContact('Farida Moved', '+91', '9300000006'), journey: WLVK_J.BETA, status: 'late' },
      nud: { ...wlvkContact('Farida Signup', '+44', '7700900606'), movedtoexist: true } }),
    stillNew: wlvkPerson('stillNew', 7, new Date(2026, 9, 8, 15, 25, 0, 0), {
      meta: { ...wlvkContact('Gauri Twofold', '+91', '9300000007'), journey: WLVK_J.ALPHA, status: 'active' },
      nud: { ...wlvkContact('Gauri Signup', '+44', '7700900707') } }),
    stillNewFalse: wlvkPerson('stillNewFalse', 8, new Date(2026, 9, 4, 16, 35, 0, 0), {
      meta: { ...wlvkContact('Hiran Flagged', '+91', '9300000008'), journey: WLVK_J.BETA, status: 'non active' },
      nud: { ...wlvkContact('Hiran Signup', '+44', '7700900808'), movedtoexist: false } }),
    newOnly: wlvkPerson('newOnly', 9, new Date(2026, 9, 6, 17, 45, 0, 0), {
      nud: wlvkContact('Isha Signup', '+44', '7700900909') }),
    ghost: wlvkPerson('ghost', 10, new Date(2026, 9, 10, 8, 5, 0, 0), {}),
    arrivalExisting: wlvkPerson('arrivalExisting', 11, new Date(2026, 10, 1, 9, 0, 0, 0), {
      meta: { ...wlvkContact('Jatin Arrives', '+91', '9300000011'), journey: WLVK_J.ALPHA, status: 'active' } }),
    arrivalNew: wlvkPerson('arrivalNew', 12, new Date(2026, 10, 2, 10, 30, 0, 0), {
      meta: { ...wlvkContact('Kavya Arrives', '+91', '9300000012'), journey: WLVK_J.BETA, status: 'late' },
      nud: { ...wlvkContact('Kavya Signup', '+44', '7700901212') } }),
  } as Record<KindsPersonKey, KindsPerson>,
  /** The people with a completion on KINDS from the seed (in no particular order — the spec sorts). */
  seeded: ['alphaActive', 'noJourney', 'missingJourney', 'blankJourney', 'noStatus', 'converted',
    'stillNew', 'stillNewFalse', 'newOnly', 'ghost'] as KindsPersonKey[],
  /** WLV-13's arrivals, in the order it writes them. */
  arrivals: ['arrivalExisting', 'arrivalNew'] as KindsPersonKey[],
  pw: (who: KindsPersonKey) => `${RUN}_pw_wlvk_${who}`,
};

const WLVK_MAIN = `${RUN}_wlvk_m1`;

/** KINDS's config steps: one main challenge, one sub challenge per person (named for them). */
function kindsConfigChallenges(): any[] {
  return [{
    type: 'challenge', challengeid: WLVK_MAIN, heading: 'Kinds Module', subheading: 'People',
    challenges: (Object.keys(wsLiveKinds.people) as KindsPersonKey[]).map(k => {
      const p = wsLiveKinds.people[k];
      return { type: 'video', challengeid: p.subId, name: p.sub, status: '' };
    }),
  }];
}

/** One person's participant workshop doc on KINDS: the config's steps with exactly their own sub completed. */
function kindsPwDoc(db: any, T: any, who: KindsPersonKey): Record<string, any> {
  const p = wsLiveKinds.people[who];
  return {
    docid: wsLiveKinds.pw(who), profileid: p.id,
    workshopref: db.collection('workshopconfiguration').doc(wsLiveKinds.ID),
    challenges: kindsConfigChallenges().map(m => ({
      ...m, challenges: m.challenges.map((s: any) => (s.challengeid === p.subId ? { ...s, status: 'completed', completed: T.fromDate(p.at) } : s)),
    })),
    created: T.fromDate(new Date(2026, 8, 30, 9, 0, 0, 0)), testrunid: RUN, _testdata: true,
  };
}

/**
 * Seed KINDS (idempotent: full-document set()). Every person's people docs are written exactly as declared — and a
 * collection they are NOT declared in is cleared, so a leftover can never change which record is shown. The missing
 * journey id is deleted too. The arrivals' participant workshop docs are removed (WLV-13 writes them).
 */
export async function seedLiveKindsWorld(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const T = admin.firestore.Timestamp;
  const tag = { testrunid: RUN, _testdata: true };
  const K = wsLiveKinds;
  const day = (n: number) => T.fromMillis(Date.now() + n * 86_400_000);
  const keys = Object.keys(K.people) as KindsPersonKey[];
  const people = (who: KindsPersonKey) => {
    const p = K.people[who];
    const meta = db.collection('participant metadata').doc(p.id);
    const fresh = db.collection('new_user_data').doc(p.id);
    const m = p.meta;
    const n = p.nud;
    return [
      m ? meta.set({
        docid: p.id, profileid: p.id, name: m.name, email: m.email, phonenumber: m.phone, countrycode: m.cc,
        customerstatus: m.status, ...(m.journey !== undefined ? { activejourney: m.journey } : {}), ...tag,
      }) : meta.delete().catch(() => undefined),
      n ? fresh.set({
        docid: p.id, uid: `${p.id}_u`, name: n.name, email: n.email, phonenumber: n.phone, countryCode: n.cc,
        created: T.fromDate(new Date(2026, 0, 7, 9, 0, 0, 0)), enable: true, status: 'active', tags: [],
        ...(n.movedtoexist !== undefined ? { movedtoexist: n.movedtoexist } : {}), ...tag,
      }) : fresh.delete().catch(() => undefined),
    ];
  };
  await Promise.all([
    db.collection('workshopconfiguration').doc(K.ID).set({
      docid: K.ID, atcmodel: null, categorybased: false, created: day(-3), workshoptype: 'liveworkshop',
      active: true, webactive: false, eiflixmobileactive: false, workshopcompleted: false,
      detailpage: { type: 'workshop', title: K.title, shortdescription: 'seeded workshop live (kinds)',
        workshopStartDate: day(-2), workshopEndDate: day(8), registrationStartDate: day(-6), registrationEndDate: day(0) },
      challenges: kindsConfigChallenges(),
    }),
    db.collection('journey').doc(K.journeys.alpha.id).set({ id: K.journeys.alpha.id, journey: K.journeys.alpha.name, ...tag }),
    db.collection('journey').doc(K.journeys.beta.id).set({ id: K.journeys.beta.id, journey: K.journeys.beta.name, ...tag }),
    db.collection('journey').doc(K.journeys.missingId).delete().catch(() => undefined),
    ...keys.flatMap(people),
    ...K.seeded.map(who => db.collection('participant workshop').doc(K.pw(who)).set(kindsPwDoc(db, T, who))),
    ...K.arrivals.map(who => db.collection('participant workshop').doc(K.pw(who)).delete().catch(() => undefined)),
  ]);
}

/** WLV-13: one arrival's participant workshop doc on KINDS (a person not on screen yet), with their one completion. */
export async function addLiveKindsArrival(who: KindsPersonKey): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  await db.collection('participant workshop').doc(wsLiveKinds.pw(who)).set(kindsPwDoc(db, admin.firestore.Timestamp, who));
}

/** Remove KINDS's world by id (afterAll; the run-tag sweep is the backstop for the tagged docs). */
export async function clearLiveKindsWorld(): Promise<void> {
  const db = seed.initAdmin().firestore();
  const drop = (col: string, id: string) => db.collection(col).doc(id).delete().catch(() => undefined);
  const K = wsLiveKinds;
  const keys = Object.keys(K.people) as KindsPersonKey[];
  await Promise.all([
    drop('workshopconfiguration', K.ID),
    drop('journey', K.journeys.alpha.id),
    drop('journey', K.journeys.beta.id),
    ...keys.map(w => drop('participant workshop', K.pw(w))),
    ...keys.map(w => drop('participant metadata', K.people[w].id)),
    ...keys.map(w => drop('new_user_data', K.people[w].id)),
  ]);
}

// =================================================================================================
// 2026-11-21 — New Sign-ups on the workshop dashboard (workshop-dashboard-signups.spec.ts, WSU-*;
// starlabs-angular specs/plans/2026-11-21-dashboard-new-signups.md).
//
// The card counts every new_user_data doc whose `created` falls inside the workshop's sign-up window:
// registration start → completion date (root workshopcompletedat) when set, else the planned end
// (detailpage.workshopEndDate); both bounds inclusive; people moved to existing included.
//
// Every date here sits in 2020, so only THESE new_user_data docs can fall inside a window (the emulator's other
// new_user_data docs are created "now" or days ago). Fixed LOCAL instants: seed-time Node and the test browser share
// the machine's zone. Every day the screen shows is the 10th or later and in Mar–May, so 'd MMM yyyy' and a
// zero-padded day read the same, and no month has a long short name.
//
// Workshops — NO testrunid on the config docs (WS-01 counts exactly three); removed by id in clearSignupsWorld.
//   DONE         start 10 Mar 2020 09:00 · completed at 15 Apr 2020 17:30 · planned end 20 May 2020 18:00 (cpworkshop)
//   LEGACY       same start and planned end; workshopcompleted: true but NO completion date (completed before the
//                date was saved) → the planned end (liveworkshop: no Watson in the emulator build)
//   NOSTART      no registration start; planned end 20 May 2020                     → "Registration start date is not set"
//   NOEND        start, no planned end, no completion date                            → "Workshop end date is not set"
//   BACKWARDS    start 1 Jun 2020, after the planned end 20 May 2020                  → "Dates are not set correctly"
//   DONE_NOPLAN  start + completion date, NO planned end                              → a window (only BOTH ends absent is missing)
//   SWITCH       like LEGACY but not completed (evergreenworkshop): WSU-04 flips its Completed switch on /workshops
//   MIDNIGHT     start 11 Jun 2020 09:00 · planned end 20 Jun 2020 00:00 (no end time picked → the whole of that day)
//   CATEGORY     categorybased: true, DONE's dates and completion date: the card in the category-based layout
// new_user_data (created):
//   before        9 Mar 2020 12:00   the day before the start                → in no window
//   atStart      10 Mar 2020 09:00   exactly the registration start           → DONE, DONE_NOPLAN, LEGACY, SWITCH
//   movedEarly   25 Mar 2020 10:00   movedtoexist: true                       → DONE, DONE_NOPLAN, LEGACY, SWITCH
//   enrolledNew  11 Apr 2020 14:00   still new; ENROLLED on DONE              → DONE, DONE_NOPLAN, LEGACY, SWITCH
//   movedLate    13 Apr 2020 08:00   movedtoexist: true                       → DONE, DONE_NOPLAN, LEGACY, SWITCH
//   atCompleted  15 Apr 2020 17:30   exactly DONE's completion date           → DONE, DONE_NOPLAN, LEGACY, SWITCH
//   between      28 Apr 2020 11:00   after the completion, before the plan    → LEGACY, SWITCH only
//   atEnd        20 May 2020 18:00   exactly the planned end                  → LEGACY, SWITCH only
//   after        21 May 2020 12:00   the day after the planned end            → in no window
//   endDayNoon   20 Jun 2020 12:00   noon on MIDNIGHT's end day                → MIDNIGHT only
//   dayAfterEnd  21 Jun 2020 00:00   the first moment after MIDNIGHT's end day → in no window
//   noCreated    no created field                                             → in no window
//   badCreated   created: 'not a date' (cannot be read)                       → in no window
// PRECONDITION writes only: the spec's oracle re-reads them and the assertions are on what the APP renders.
// No ATC collection is touched.
// =================================================================================================
export type SignupPersonKey =
  'before' | 'atStart' | 'movedEarly' | 'enrolledNew' | 'movedLate' | 'atCompleted' | 'between' | 'atEnd' | 'after'
  | 'noCreated' | 'badCreated' | 'endDayNoon' | 'dayAfterEnd' | 'notEnrolled';

const wsuPerson = (key: string, first: string, n: number) => ({
  id: `${RUN}_nu_wsu_${key.toLowerCase()}`,
  name: `WSU ${first} ${RUN}`,
  email: `wsu.${key.toLowerCase()}.${RUN}@example.com`.toLowerCase(),
  phone: `98200${String(n).padStart(5, '0')}`,
});

export const wsSignups = {
  ids: {
    DONE: `${RUN}_W_wsu_done`,
    LEGACY: `${RUN}_W_wsu_legacy`,
    NOSTART: `${RUN}_W_wsu_nostart`,
    NOEND: `${RUN}_W_wsu_noend`,
    BACKWARDS: `${RUN}_W_wsu_backwards`,
    DONE_NOPLAN: `${RUN}_W_wsu_done_noplan`,
    SWITCH: `${RUN}_W_wsu_switch`,
    MIDNIGHT: `${RUN}_W_wsu_midnight`,
    CATEGORY: `${RUN}_W_wsu_category`,
  },
  titles: {
    DONE: `WSU Completed Workshop ${RUN}`,
    LEGACY: `WSU Legacy Completed Workshop ${RUN}`,
    NOSTART: `WSU No Start Workshop ${RUN}`,
    NOEND: `WSU No End Workshop ${RUN}`,
    BACKWARDS: `WSU Backwards Workshop ${RUN}`,
    DONE_NOPLAN: `WSU Completed No Plan Workshop ${RUN}`,
    SWITCH: `WSU Switch Workshop ${RUN}`,
    MIDNIGHT: `WSU Midnight End Workshop ${RUN}`,
    CATEGORY: `WSU Category Workshop ${RUN}`,
  },
  /** The enrolment that makes enrolledNew enrolled on DONE (one enrolment per person per workshop). */
  ENR_ENROLLED: `${RUN}_enr_wsu_enrolled`,
  /**
   * 2026-11-26: New Sign-ups counts people ENROLLED IN THIS WORKSHOP only. Every person except notEnrolled is
   * enrolled on each workshop that has a window, so the window rules keep their expected lists; notEnrolled signs up
   * inside every window and is enrolled nowhere (the negative control). WSU-09 enrols them on DONE live (ENR_LATE).
   */
  enrolledOn: ['DONE', 'LEGACY', 'DONE_NOPLAN', 'SWITCH', 'MIDNIGHT', 'CATEGORY'] as const,
  ENR_LATE: `${RUN}_enr_wsu_late`,
  at: {
    regStart: new Date(2020, 2, 10, 9, 0, 0, 0),
    completedAt: new Date(2020, 3, 15, 17, 30, 0, 0),
    plannedEnd: new Date(2020, 4, 20, 18, 0, 0, 0),
    backwardsStart: new Date(2020, 5, 1, 9, 0, 0, 0),
    workshopStart: new Date(2020, 3, 1, 9, 0, 0, 0),
    configCreated: new Date(2020, 2, 1, 9, 0, 0, 0),
    midnightStart: new Date(2020, 5, 11, 9, 0, 0, 0),
    /** Local midnight: a planned end saved with no time (both config screens make the end time optional). */
    midnightEnd: new Date(2020, 5, 20, 0, 0, 0, 0),
  },
  /** Names sort A→Z in neither sign-up order, so "newest first" cannot pass by sorting names. */
  people: {
    before: wsuPerson('before', 'Ivo Before', 1),
    atStart: wsuPerson('atStart', 'Yara AtStart', 2),
    movedEarly: wsuPerson('movedEarly', 'Kian MovedEarly', 3),
    enrolledNew: wsuPerson('enrolledNew', 'Asha EnrolledNew', 4),
    movedLate: wsuPerson('movedLate', 'Omar MovedLate', 5),
    atCompleted: wsuPerson('atCompleted', 'Bela AtCompleted', 6),
    between: wsuPerson('between', 'Ravi Between', 7),
    atEnd: wsuPerson('atEnd', 'Cyra AtEnd', 8),
    after: wsuPerson('after', 'Uma After', 9),
    noCreated: wsuPerson('noCreated', 'Nell NoCreated', 10),
    badCreated: wsuPerson('badCreated', 'Gus BadCreated', 11),
    endDayNoon: wsuPerson('endDayNoon', 'Lena EndDayNoon', 12),
    dayAfterEnd: wsuPerson('dayAfterEnd', 'Dov DayAfterEnd', 13),
    notEnrolled: wsuPerson('notEnrolled', 'Esha NotEnrolled', 14),
  } as Record<SignupPersonKey, { id: string; name: string; email: string; phone: string }>,
  /** created per person: a Date, 'absent' (no field) or a value that cannot be read as a date. */
  created: {
    before: new Date(2020, 2, 9, 12, 0, 0, 0),
    atStart: new Date(2020, 2, 10, 9, 0, 0, 0),
    movedEarly: new Date(2020, 2, 25, 10, 0, 0, 0),
    enrolledNew: new Date(2020, 3, 11, 14, 0, 0, 0),
    movedLate: new Date(2020, 3, 13, 8, 0, 0, 0),
    atCompleted: new Date(2020, 3, 15, 17, 30, 0, 0),
    between: new Date(2020, 3, 28, 11, 0, 0, 0),
    atEnd: new Date(2020, 4, 20, 18, 0, 0, 0),
    after: new Date(2020, 4, 21, 12, 0, 0, 0),
    noCreated: 'absent',
    badCreated: 'not a date',
    endDayNoon: new Date(2020, 5, 20, 12, 0, 0, 0),
    dayAfterEnd: new Date(2020, 5, 21, 0, 0, 0, 0),
    notEnrolled: new Date(2020, 3, 2, 10, 0, 0, 0),
  } as Record<SignupPersonKey, Date | 'absent' | 'not a date'>,
  moved: ['movedEarly', 'movedLate'] as SignupPersonKey[],
};

/** One sign-up workshop config doc, as seeded (also SWITCH's restore shape). */
function signupWorkshopDoc(T: any, id: string, title: string, dates: { reg?: Date; end?: Date }, extra: Record<string, any>) {
  const S = wsSignups;
  return {
    docid: id, active: false, webactive: false, eiflixmobileactive: false, categorybased: false, atcmodel: null,
    created: T.fromDate(S.at.configCreated),
    detailpage: {
      type: 'workshop', title, shortdescription: 'seeded new sign-ups',
      workshopStartDate: T.fromDate(S.at.workshopStart),
      ...(dates.reg ? { registrationStartDate: T.fromDate(dates.reg) } : {}),
      ...(dates.end ? { workshopEndDate: T.fromDate(dates.end) } : {}),
    },
    challenges: [{
      type: 'challenge', challengeid: `${RUN}_wsu_ch0`, heading: 'Sign-ups Module', subheading: 'One',
      challenges: [{ type: 'video', challengeid: `${RUN}_wsu_ch0_s0`, heading: 'Sign-ups Step One', status: '' }],
    }],
    ...extra,
  };
}

/** SWITCH as seeded: not completed, no completion date. */
function signupSwitchDoc(T: any) {
  const S = wsSignups;
  return signupWorkshopDoc(T, S.ids.SWITCH, S.titles.SWITCH, { reg: S.at.regStart, end: S.at.plannedEnd },
    { workshopcompleted: false, workshoptype: 'evergreenworkshop' });
}

export async function seedSignupsWorld(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const T = admin.firestore.Timestamp;
  const tag = { testrunid: RUN, _testdata: true };
  const S = wsSignups;
  const cfg = (id: string) => db.collection('workshopconfiguration').doc(id);
  const keys = Object.keys(S.people) as SignupPersonKey[];
  await Promise.all([
    cfg(S.ids.DONE).set(signupWorkshopDoc(T, S.ids.DONE, S.titles.DONE, { reg: S.at.regStart, end: S.at.plannedEnd },
      { workshopcompleted: true, workshopcompletedat: T.fromDate(S.at.completedAt), workshoptype: 'cpworkshop' })),
    cfg(S.ids.LEGACY).set(signupWorkshopDoc(T, S.ids.LEGACY, S.titles.LEGACY, { reg: S.at.regStart, end: S.at.plannedEnd },
      { workshopcompleted: true, workshoptype: 'liveworkshop' })),
    cfg(S.ids.NOSTART).set(signupWorkshopDoc(T, S.ids.NOSTART, S.titles.NOSTART, { end: S.at.plannedEnd },
      { workshopcompleted: false })),
    cfg(S.ids.NOEND).set(signupWorkshopDoc(T, S.ids.NOEND, S.titles.NOEND, { reg: S.at.regStart },
      { workshopcompleted: false })),
    cfg(S.ids.BACKWARDS).set(signupWorkshopDoc(T, S.ids.BACKWARDS, S.titles.BACKWARDS, { reg: S.at.backwardsStart, end: S.at.plannedEnd },
      { workshopcompleted: false })),
    cfg(S.ids.DONE_NOPLAN).set(signupWorkshopDoc(T, S.ids.DONE_NOPLAN, S.titles.DONE_NOPLAN, { reg: S.at.regStart },
      { workshopcompleted: true, workshopcompletedat: T.fromDate(S.at.completedAt) })),
    cfg(S.ids.SWITCH).set(signupSwitchDoc(T)),
    cfg(S.ids.MIDNIGHT).set(signupWorkshopDoc(T, S.ids.MIDNIGHT, S.titles.MIDNIGHT, { reg: S.at.midnightStart, end: S.at.midnightEnd },
      { workshopcompleted: false, workshoptype: 'cpworkshop' })),
    cfg(S.ids.CATEGORY).set(signupWorkshopDoc(T, S.ids.CATEGORY, S.titles.CATEGORY, { reg: S.at.regStart, end: S.at.plannedEnd },
      { workshopcompleted: true, workshopcompletedat: T.fromDate(S.at.completedAt), workshoptype: 'cpworkshop',
        categorybased: true, categoriesforthisworkshop: [] })),
    ...keys.map((k) => {
      const p = S.people[k];
      const c = S.created[k];
      return db.collection('new_user_data').doc(p.id).set({
        docid: p.id, name: p.name, email: p.email, phonenumber: p.phone, countryCode: '+91', enable: true, tags: [],
        ...(c instanceof Date ? { created: T.fromDate(c) } : c === 'absent' ? {} : { created: c }),
        ...(S.moved.includes(k) ? { movedtoexist: true } : {}),
        ...tag,
      });
    }),
    db.collection('workshop participant enrolled').doc(S.ENR_ENROLLED).set({
      docid: S.ENR_ENROLLED, profileid: S.people.enrolledNew.id, status: 'enrollednotstarted', workshopref: cfg(S.ids.DONE),
      enrollmentdate: T.fromDate(new Date(2020, 3, 12, 10, 0, 0, 0)), tags: [], ...tag,
    }),
    ...signupEnrolments().map(e => db.collection('workshop participant enrolled').doc(e.id).set({
      docid: e.id, profileid: S.people[e.person].id, status: 'enrollednotstarted', workshopref: cfg(S.ids[e.workshop]),
      enrollmentdate: T.fromDate(new Date(2020, 3, 12, 10, 0, 0, 0)), tags: [], ...tag,
    })),
  ]);
}

/** Every seeded enrolment besides ENR_ENROLLED: each person but notEnrolled, on each workshop in enrolledOn. */
function signupEnrolments(): { id: string; workshop: (typeof wsSignups.enrolledOn)[number]; person: SignupPersonKey }[] {
  const S = wsSignups;
  const out: { id: string; workshop: (typeof wsSignups.enrolledOn)[number]; person: SignupPersonKey }[] = [];
  for (const w of S.enrolledOn) {
    for (const k of Object.keys(S.people) as SignupPersonKey[]) {
      if (k === 'notEnrolled' || (w === 'DONE' && k === 'enrolledNew')) continue;
      out.push({ id: `${RUN}_enr_wsu_${w.toLowerCase()}_${k.toLowerCase()}`, workshop: w, person: k });
    }
  }
  return out;
}

/** WSU-09: enrol notEnrolled on DONE (a PRECONDITION write standing in for an admin's enrolment), and take it back. */
export async function enrolSignupLate(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const S = wsSignups;
  await db.collection('workshop participant enrolled').doc(S.ENR_LATE).set({
    docid: S.ENR_LATE, profileid: S.people.notEnrolled.id, status: 'enrollednotstarted',
    workshopref: db.collection('workshopconfiguration').doc(S.ids.DONE),
    enrollmentdate: admin.firestore.Timestamp.now(), tags: [], testrunid: RUN, _testdata: true,
  });
}
export async function unenrolSignupLate(): Promise<void> {
  await seed.initAdmin().firestore().collection('workshop participant enrolled').doc(wsSignups.ENR_LATE).delete().catch(() => undefined);
}

/** WSU-04's finally: put SWITCH back exactly as seeded (Completed off, no completion date). */
export async function resetSignupSwitchWorkshop(): Promise<void> {
  const admin = seed.initAdmin();
  await admin.firestore().collection('workshopconfiguration').doc(wsSignups.ids.SWITCH).set(signupSwitchDoc(admin.firestore.Timestamp));
}

/** Remove the sign-ups world by id (afterAll; the run-tag sweep is the backstop for the tagged docs). */
export async function clearSignupsWorld(): Promise<void> {
  const db = seed.initAdmin().firestore();
  const drop = (col: string, id: string) => db.collection(col).doc(id).delete().catch(() => undefined);
  const S = wsSignups;
  await Promise.all([
    ...Object.values(S.ids).map(id => drop('workshopconfiguration', id)),
    ...Object.values(S.people).map(p => drop('new_user_data', p.id)),
    drop('workshop participant enrolled', S.ENR_ENROLLED),
    drop('workshop participant enrolled', S.ENR_LATE),
    ...signupEnrolments().map(e => drop('workshop participant enrolled', e.id)),
  ]);
}


// =================================================================================================
// 2026-12-01 — /workshops opens on the Active filter, and has a Test mode filter (workshops-list-default-testmode.spec.ts,
// WLT-*). Plan: starlabs-angular specs/journals/2026-12-01-workshops-test-mode-filter.md.
// =================================================================================================

/**
 * /workshops opens on Active since 2026-12-01. A spec that looks for workshops of ANY status picks All first; on older
 * app branches, which already open on All, the click changes nothing.
 */
export async function showAllWorkshops(page: Page): Promise<void> {
  const all = page.getByTestId('wor-status-filter-7');
  await all.waitFor({ state: 'visible', timeout: 45_000 });
  await all.click();
}

/**
 * The test-mode world: four workshops of its own (W_INACTIVE from the base seed is the plain inactive control).
 *   LIVE   live, in test mode        → Active (default) AND Test mode; both chips
 *   DRAFT  off, in test mode         → Test mode only
 *   DONE   completed, in test mode   → Test mode only (completed is never Active)
 *   PLAIN  live, NOT in test mode    → Active only — the Test mode negative control
 */
export const wsTestMode = {
  ids: {
    LIVE: `${RUN}_W_tm_live`, DRAFT: `${RUN}_W_tm_draft`, DONE: `${RUN}_W_tm_done`, PLAIN: `${RUN}_W_tm_plain`,
    ENDED: `${RUN}_W_tm_ended`, ENDTEST: `${RUN}_W_tm_endtest`,
  },
  titles: {
    LIVE: `TM Live Check ${RUN}`,
    DRAFT: `TM Hidden Draft ${RUN}`,
    DONE: `TM Finished Pilot ${RUN}`,
    PLAIN: `Plain Live Check ${RUN}`,
    ENDED: `Overdue Closeout ${RUN}`,
    ENDTEST: `TM Expired Trial ${RUN}`,
  },
};

/**
 * The redesign world (2026-12-01), dates relative to now:
 *   LIVE   live + test mode, running (−2d → +5d)   → Live now, Running today,
 *                                                     Needs attention "live but still in test mode"
 *   PLAIN  live, starts in 5 days (+5d → +12d)     → Live now, Starting soon
 *   DRAFT  off + test mode, starts in 2 days        → Test mode, Starting soon
 *   DONE   completed 3 days ago, test mode          → Completed (in the last 30 days), Test mode
 *   ENDED  off, ended 2 days ago, NOT completed     → Needs attention "ended, not marked completed"
 *   ENDTEST  off + test mode, ended 2 days ago      → NOT in Needs attention (test workshops are left out)
 */
export async function seedTestModeWorkshops(): Promise<void> {
  const admin = seed.initAdmin();
  const db = admin.firestore();
  const T = admin.firestore.Timestamp;
  const tag = { testrunid: RUN, _testdata: true };
  const at = (days: number, h = 9) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(h, 0, 0, 0); return T.fromDate(d); };
  const M = wsTestMode;
  const mk = (key: keyof typeof M.ids, startDay: number, endDay: number, extra: Record<string, any>) =>
    db.collection('workshopconfiguration').doc(M.ids[key]).set({
      docid: M.ids[key], active: false, webactive: false, eiflixmobileactive: false, workshopcompleted: false,
      categorybased: false, atcmodel: null, workshoptype: 'liveworkshop', created: at(-30),
      detailpage: {
        type: 'workshop', title: M.titles[key], shortdescription: 'seeded redesign',
        workshopStartDate: at(startDay), workshopEndDate: at(endDay, 18), registrationStartDate: at(startDay - 7), registrationEndDate: at(startDay - 1),
      },
      ...extra, ...tag,
    });
  await Promise.all([
    mk('LIVE', -2, 5, { active: true, testmode: true }),
    mk('PLAIN', 5, 12, { active: true, testmode: false }),
    mk('DRAFT', 2, 9, { testmode: true }),
    mk('DONE', -20, -5, { active: true, workshopcompleted: true, workshopcompletedat: at(-3), testmode: true }),
    mk('ENDED', -20, -2, {}),
    mk('ENDTEST', -20, -2, { testmode: true }),
  ]);
}

/** WLR-07's finally: the workshop back to not completed (no completion date). */
export async function resetWorkshopNotCompleted(id: string): Promise<void> {
  const admin = seed.initAdmin();
  await admin.firestore().collection('workshopconfiguration').doc(id)
    .set({ workshopcompleted: false, workshopcompletedat: admin.firestore.FieldValue.delete() }, { merge: true });
}

export async function clearTestModeWorkshops(): Promise<void> {
  const db = seed.initAdmin().firestore();
  await Promise.all([
    ...Object.values(wsTestMode.ids).map(id => db.collection('workshopconfiguration').doc(id).delete().catch(() => undefined)),
  ]);
}

// =================================================================================================
// 2026-12-08 — EiFlix Daily Question configuration (/eiflixdailyquestion, EDQ-01..10).
//
// The world, by day relative to TODAY IN INDIA (utcoffsetminutes 330, the apps' `streakDayKey`):
//   T-3  PAST    switched-off question in the past (can't be switched on; its wording can be edited)
//   T-1  —       past and empty: plain, no "+"
//   T    ANS     today's question, ANSWERED (2 responses): Delete blocked, date locked
//   T+1  —       gap ("No question")
//   T+2  ON+OFF  an enabled question AND a switched-off spare on the same date (both listed, the spare dimmed)
//   T+3  —       gap — EDQ-04 adds here
//   T+4  —       gap — the reserved ciquestions/_streaks doc carries THIS date (negative control: never listed,
//                never counted as a clash, never touched)
//   T+5  FAR     enabled text question with an unmanaged legacy field — EDQ-06 edits it
//   T+6  DEL     enabled, unanswered — the Delete target (the last enabled day)
//   T+7  —       after the last enabled day: dashed "+"
//   (no date) NODATE — never listed
// Plus classify/eiflixstreak (or none: the first run), and two `participant metadata` people for Restore any day.
//
// Every doc is run-tagged. The app's own writes carry no tag, so the teardown also removes ciquestions docs whose
// question text carries this run's `EDQ … <run>` marker. classify/eiflixstreak and ciquestions/_streaks are fixed ids:
// both are snapshotted before the seed and put back exactly after (a `_streaks` doc we did not create is never touched).
// =================================================================================================

/** India day key `YYYY-MM-DD` of `now` + `offset` days (UTC getters on a shifted instant — never the browser zone). */
export function dqDay(offset = 0, now = Date.now(), utcOffsetMinutes = 330): string {
  const d = new Date(now + utcOffsetMinutes * 60_000);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + offset)).toISOString().slice(0, 10);
}

export const wsDq = {
  ids: {
    PAST: `${RUN}_edq_past`, ANS: `${RUN}_edq_ans`, ON: `${RUN}_edq_on`, OFF: `${RUN}_edq_off`,
    FAR: `${RUN}_edq_far`, DEL: `${RUN}_edq_del`, NODATE: `${RUN}_edq_nodate`,
    /** Written by EDQ-05 behind the open dialog's back (the fresh re-check before the write). */
    RACE: `${RUN}_edq_race`,
  },
  day: { PAST: -3, PAST_EMPTY: -1, ANS: 0, GAP_A: 1, ON: 2, GAP_ADD: 3, GAP_STREAKS: 4, FAR: 5, DEL: 6, AFTER: 7 },
  text: {
    PAST: `EDQ Past Off ${RUN}`, ANS: `EDQ Answered Today ${RUN}`, ON: `EDQ On Duty ${RUN}`, OFF: `EDQ Parked Spare ${RUN}`,
    FAR: `EDQ Far Text ${RUN}`, DEL: `EDQ Delete Me ${RUN}`, NODATE: `EDQ No Date ${RUN}`, STREAKS: `EDQ Streaks Doc ${RUN}`,
    RACE: `EDQ Race ${RUN}`,
  },
  /** Every question text this spec types or seeds starts with this and carries the run id. */
  marker: 'EDQ ',
  streaksId: '_streaks',
  responders: [`${RUN}_pf_p0`, `${RUN}_pf_p1`],
  person: {
    A: { id: `${RUN}_edq_pa`, name: `EDQ Person Alpha ${RUN}`, email: `edq.alpha+${RUN}@example.com` },
    B: { id: `${RUN}_edq_pb`, name: `EDQ Person Bravo ${RUN}`, email: `edq.bravo+${RUN}@example.com` },
    /** In restoreanydayusers but in no directory: the chip falls back to the id. */
    GHOST: `${RUN}_edq_ghost`,
  },
};

/** The stored settings doc EDQ-01/09/10 start from (updatedat is set by the seed). */
export function dqSeededSettings(): Record<string, any> {
  return {
    enabled: false,
    utcoffsetminutes: 330,
    restore: { enabled: true, maxmisseddays: 3, permonth: 4, legacynote: `keep ${RUN}` },
    restoreanydayusers: [wsDq.person.A.id, wsDq.person.GHOST],
    texts: { title: `EDQ Seeded Title ${RUN}`, skip: `EDQ Seeded Skip ${RUN}`, retiredkey: `keep me ${RUN}` },
    legacyfield: `keep ${RUN}`,
  };
}

type DqSnap = { exists: boolean; data: Record<string, any> | null };
let dqSettingsBefore: DqSnap | null = null;
let dqStreaksOurs = false;

const dqDb = () => seed.initAdmin().firestore();
const updateKey = (snap: any): string => (snap?.updateTime ? `${snap.updateTime.seconds}.${snap.updateTime.nanoseconds}` : '');

/**
 * Seed the Daily Question world (see the block comment above). `settings: false` = the first run (no settings doc).
 * Returns today's India key the world was built around.
 */
export async function seedDailyQuestionWorld(opts: { settings: boolean }): Promise<string> {
  const db = dqDb();
  const admin = seed.initAdmin();
  const T = admin.firestore.Timestamp;
  const tag = { testrunid: RUN, _testdata: true };
  const now = Date.now();
  const day = (k: keyof typeof wsDq.day) => dqDay(wsDq.day[k], now);
  const created = T.fromDate(new Date(now - 3 * 86_400_000));

  const st = await db.collection('classify').doc('eiflixstreak').get();
  dqSettingsBefore = { exists: st.exists, data: st.exists ? (st.data() || {}) : null };

  const q = (id: string, data: Record<string, any>) => db.collection('ciquestions').doc(id).set({ ...data, ...tag });
  await Promise.all([
    q(wsDq.ids.PAST, { date: day('PAST'), question: wsDq.text.PAST, type: 'text', description: '', maxlength: 500, required: true, enabled: false, createdat: created }),
    q(wsDq.ids.ANS, { date: day('ANS'), question: wsDq.text.ANS, type: 'radio', options: ['Calm', 'Busy'], description: 'How is today?', required: true, enabled: true, createdat: created }),
    q(wsDq.ids.ON, { date: day('ON'), question: wsDq.text.ON, type: 'text', description: '', maxlength: 500, required: true, enabled: true, createdat: created }),
    q(wsDq.ids.OFF, { date: day('ON'), question: wsDq.text.OFF, type: 'checkbox', options: ['A', 'B'], description: '', required: false, enabled: false, createdat: created }),
    q(wsDq.ids.FAR, { date: day('FAR'), question: wsDq.text.FAR, type: 'text', description: 'Seeded description', maxlength: 300, required: true, enabled: true, docid: wsDq.ids.FAR, createdat: created }),
    q(wsDq.ids.DEL, { date: day('DEL'), question: wsDq.text.DEL, type: 'text', description: '', maxlength: 500, required: true, enabled: true, createdat: created }),
    q(wsDq.ids.NODATE, { question: wsDq.text.NODATE, type: 'text', description: '', required: true, enabled: true }),
  ]);
  await Promise.all(wsDq.responders.map((pid, i) =>
    db.collection('ciquestions').doc(wsDq.ids.ANS).collection('responses').doc(pid)
      .set({ answer: i ? 'Busy' : 'Calm', profileid: pid, answeredat: T.fromDate(new Date(now - 3_600_000)), ...tag })));

  // The reserved streak doc: only when there is none (a `_streaks` we did not write is never touched).
  const sk = await db.collection('ciquestions').doc(wsDq.streaksId).get();
  dqStreaksOurs = !sk.exists || (sk.data() || {})['testrunid'] === RUN;
  if (dqStreaksOurs) {
    await db.collection('ciquestions').doc(wsDq.streaksId)
      .set({ date: day('GAP_STREAKS'), question: wsDq.text.STREAKS, type: 'text', enabled: true, ...tag });
    await db.collection('ciquestions').doc(wsDq.streaksId).collection('responses').doc(wsDq.responders[0])
      .set({ streak: 3, lastday: dqDay(-1, now), ...tag });
  }

  await Promise.all([wsDq.person.A, wsDq.person.B].map(p =>
    db.collection('participant metadata').doc(p.id).set({ name: p.name, email: p.email, ...tag })));

  const settingsRef = db.collection('classify').doc('eiflixstreak');
  if (opts.settings) await settingsRef.set({ ...dqSeededSettings(), ...tag, updatedat: T.fromDate(new Date('2026-01-01T00:00:00Z')) });
  else await settingsRef.delete();
  return dqDay(0, now);
}

/** classify/eiflixstreak as stored, or null. */
export async function dqSettingsDoc(): Promise<Record<string, any> | null> {
  const s = await dqDb().collection('classify').doc('eiflixstreak').get();
  return s.exists ? (s.data() || {}) : null;
}

/** Another admin's write, behind the open page's back (the stale-tab case). */
export async function dqSettingsSetBehindTheScreen(patch: Record<string, any>): Promise<void> {
  await dqDb().collection('classify').doc('eiflixstreak').set(patch, { merge: true });
}

/** One question doc's data, or null. */
export async function dqQuestion(id: string): Promise<Record<string, any> | null> {
  const s = await dqDb().collection('ciquestions').doc(id).get();
  return s.exists ? (s.data() || {}) : null;
}

/** The docs with exactly this question text (the app's creates carry no run tag). */
export async function dqQuestionsByText(text: string): Promise<Array<{ id: string; data: Record<string, any> }>> {
  const s = await dqDb().collection('ciquestions').where('question', '==', text).get();
  return s.docs.map((d: any) => ({ id: d.id, data: d.data() || {} }));
}

/** Number of answers under a question. */
export async function dqResponseCount(id: string): Promise<number> {
  const s = await dqDb().collection('ciquestions').doc(id).collection('responses').get();
  return s.size;
}

/** An enabled question written straight to Firestore (EDQ-05: another admin, while the dialog is open). */
export async function dqWriteRaceQuestion(date: string): Promise<void> {
  await dqDb().collection('ciquestions').doc(wsDq.ids.RACE).set({
    date, question: wsDq.text.RACE, type: 'text', description: '', maxlength: 500, required: true, enabled: true,
    testrunid: RUN, _testdata: true,
  });
}

/** `_streaks` and its seeded response: data + updateTime, to prove the screen never wrote either. */
export async function dqStreaksState(): Promise<{ ours: boolean; doc: any; docUpdate: string; resp: any; respUpdate: string }> {
  const db = dqDb();
  const d = await db.collection('ciquestions').doc(wsDq.streaksId).get();
  const r = await db.collection('ciquestions').doc(wsDq.streaksId).collection('responses').doc(wsDq.responders[0]).get();
  return { ours: dqStreaksOurs, doc: d.exists ? d.data() : null, docUpdate: updateKey(d), resp: r.exists ? r.data() : null, respUpdate: updateKey(r) };
}

/** Remove the world: seeded docs, the app's creates (by the run marker), responses, people; settings put back. */
export async function clearDailyQuestionWorld(): Promise<void> {
  const db = dqDb();
  const delWithResponses = async (id: string) => {
    const ref = db.collection('ciquestions').doc(id);
    const rs = await ref.collection('responses').get().catch(() => ({ docs: [] as any[] }));
    await Promise.all(rs.docs.map((d: any) => d.ref.delete().catch(() => undefined)));
    await ref.delete().catch(() => undefined);
  };
  const ids = new Set<string>(Object.values(wsDq.ids));
  const all = await db.collection('ciquestions').get().catch(() => ({ docs: [] as any[] }));
  for (const d of all.docs) {
    if (d.id === wsDq.streaksId) continue;
    const data = d.data() || {};
    const text = typeof data.question === 'string' ? data.question : '';
    if (data.testrunid === RUN || (text.startsWith(wsDq.marker) && text.includes(RUN))) ids.add(d.id);
  }
  for (const id of ids) await delWithResponses(id);
  if (dqStreaksOurs) {
    const sk = await db.collection('ciquestions').doc(wsDq.streaksId).get();
    if (!sk.exists || (sk.data() || {})['testrunid'] === RUN) await delWithResponses(wsDq.streaksId);
  }
  await Promise.all([wsDq.person.A.id, wsDq.person.B.id].map(id => db.collection('participant metadata').doc(id).delete().catch(() => undefined)));
  await clearDqInsights();
  const ref = db.collection('classify').doc('eiflixstreak');
  if (dqSettingsBefore?.exists && dqSettingsBefore.data) await ref.set(dqSettingsBefore.data);
  else await ref.delete().catch(() => undefined);
  dqSettingsBefore = null;
}

// =================================================================================================
// 2026-12-10 — answers in the calendar + the dialog's Responses tab, the Streaks tab, the closed day (EDQ-11..13).
// Seeded ON TOP of the world above (seedDailyQuestionInsights, after seedDailyQuestionWorld({ settings: true })):
//   T-8..T-5       M8 / M7 / M6 / M5  enabled past questions, no answers (the missed days the streak rule counts);
//                                 with the base world's switched-off PAST (T-3) inside the gap: the apps' read takes
//                                 the first maxmisseddays + 1 docs by date BEFORE dropping Off ones (OFFSLOT below)
//   T-2            TEXT           enabled past text question with 52 answers: a long one (Show more), 50 bulk, and a
//                                 restored one answered the next day (the 52nd row: only after Show more)
//   T   (ANS)      today's radio question (Calm | Busy) re-seeded with 4 answers: web / widget / app / none, an option
//                                 that no longer exists, a restored one, one person in no directory
// People: profile_data, participant metadata and new_user_data (with and without movedtoexist) — "New" is the shared
// StarLabs rule: a new_user_data doc whose movedtoexist is not true.
// Streak records ciquestions/_streaks/responses/{id}: one per status (+ "last day", restores used up, any day, an Off
// doc filling a read slot) and 50 bulk "answered today" ones so the list pages (50 of 59). Settings: dqSeededSettings (restore 3 days, 4 a month,
// person A may restore any day). Everything is run-tagged and removed by clearDailyQuestionWorld.
// =================================================================================================

const IN = `${RUN}_edq_in`;
export const wsDqIn = {
  q: {
    M8: { id: `${IN}_m8`, day: -8, text: `EDQ Missed Eight ${RUN}` },
    M7: { id: `${IN}_m7`, day: -7, text: `EDQ Missed Seven ${RUN}` },
    M6: { id: `${IN}_m6`, day: -6, text: `EDQ Missed Six ${RUN}` },
    M5: { id: `${IN}_m5`, day: -5, text: `EDQ Missed Five ${RUN}` },
    TEXT: { id: `${IN}_text`, day: -2, text: `EDQ Past Text ${RUN}` },
  },
  /**
   * Answers on today's question (ANS), replacing the base world's two. Own ids: the base world's responders are the
   * shared workshop roster profiles (wshop_pf_p0/p1) — never write or delete their profile docs.
   */
  ans: {
    R0: { id: `${IN}_r0`, name: `EDQ Resp Zero ${RUN}`, email: `edq.zero+${RUN}@example.com` },
    R1: { id: `${IN}_r1`, name: `EDQ Resp One ${RUN}`, email: `edq.one+${RUN}@example.com` },
    R2: { id: `${IN}_r2`, name: `EDQ Resp Two ${RUN}` },
    R3: { id: `${IN}_r3` },
  },
  /** Answers on the past text question. */
  text: {
    LONG: `${IN}_ta_long`,
    LATE: `${IN}_ta_late`,
    bulk: (i: number) => `${IN}_ta_${String(i).padStart(2, '0')}`,
    BULK: 50,
    longText: `EDQ long answer ${RUN}. ` + 'I kept answering every morning before work and it slowly became a habit. '.repeat(4),
  },
  streak: {
    DONE: { id: `${IN}_s_done`, name: `EDQ Streak Done ${RUN}`, email: `edq.sdone+${RUN}@example.com` },
    TODO: { id: `${IN}_s_todo`, name: `EDQ Streak Todo ${RUN}`, email: `edq.stodo+${RUN}@example.com` },
    RESTORE: { id: `${IN}_s_restore`, name: `EDQ Streak Restore ${RUN}` },
    LASTDAY: { id: `${IN}_s_lastday`, name: `EDQ Streak Last Day ${RUN}` },
    LOST: { id: `${IN}_s_lost`, name: `EDQ Streak Lost ${RUN}` },
    /** Missed M7, M6, M5 and TEXT by date (4 > 3), but the apps read 4 docs — M7, M6, M5 and the Off PAST — so 3. */
    OFFSLOT: { id: `${IN}_s_offslot`, name: `EDQ Streak Off Slot ${RUN}` },
    FULL: { id: `${IN}_s_full`, name: `EDQ Streak Full ${RUN}` },
    /** Person A — in restoreanydayusers. */
    ANYDAY: { id: wsDq.person.A.id, name: wsDq.person.A.name },
    NOBODY: { id: `${IN}_s_nobody` },
    /** No lastanswereddate: never listed. */
    BAD: `${IN}_s_bad`,
    bulk: (i: number) => `${IN}_s_bulk_${String(i).padStart(2, '0')}`,
    BULK: 50,
  },
};

/** India wall-clock time `h:m` on day `key` → epoch ms. */
export const dqIstAt = (key: string, h: number, m: number): number => Date.parse(`${key}T00:00:00Z`) + (h * 60 + m - 330) * 60_000;

const dqStreakCol = () => dqDb().collection('ciquestions').doc(wsDq.streaksId).collection('responses');

function dqInsightPeopleIds(): Record<'profile_data' | 'participant metadata' | 'new_user_data', string[]> {
  const a = wsDqIn.ans, s = wsDqIn.streak;
  return {
    profile_data: [a.R0.id, s.DONE.id],
    'participant metadata': [a.R2.id, s.RESTORE.id, s.LASTDAY.id, s.LOST.id, s.OFFSLOT.id, s.FULL.id],
    new_user_data: [a.R1.id, a.R2.id, s.TODO.id, s.RESTORE.id],
  };
}

/** Seed the answers / streaks / people above. `today` = the key seedDailyQuestionWorld returned. */
export async function seedDailyQuestionInsights(today: string): Promise<void> {
  const db = dqDb();
  const T = seed.initAdmin().firestore.Timestamp;
  const tag = { testrunid: RUN, _testdata: true };
  const d = (n: number) => dqDay(n, Date.parse(`${today}T12:00:00Z`) - 330 * 60_000, 330);
  const ts = (ms: number) => T.fromMillis(ms);
  const created = ts(Date.now() - 20 * 86_400_000);
  const Q = wsDqIn.q;

  const batch = () => db.batch();
  let b = batch();
  const q = (id: string, data: Record<string, any>) => b.set(db.collection('ciquestions').doc(id), { ...data, ...tag });
  q(Q.M8.id, { date: d(Q.M8.day), question: Q.M8.text, type: 'text', description: '', maxlength: 500, required: true, enabled: true, createdat: created });
  q(Q.M7.id, { date: d(Q.M7.day), question: Q.M7.text, type: 'radio', options: ['Yes', 'No'], description: '', required: true, enabled: true, createdat: created });
  q(Q.M6.id, { date: d(Q.M6.day), question: Q.M6.text, type: 'text', description: '', maxlength: 500, required: true, enabled: true, createdat: created });
  q(Q.M5.id, { date: d(Q.M5.day), question: Q.M5.text, type: 'checkbox', options: ['A', 'B'], description: '', required: true, enabled: true, createdat: created });
  q(Q.TEXT.id, { date: d(Q.TEXT.day), question: Q.TEXT.text, type: 'text', description: '', maxlength: 500, required: true, enabled: true, createdat: created });

  // Today's answers (ANS): the base world's two are removed (run-tagged, ours), these four are the only ones.
  const A = wsDqIn.ans;
  const ansCol = db.collection('ciquestions').doc(wsDq.ids.ANS).collection('responses');
  for (const pid of wsDq.responders) b.delete(ansCol.doc(pid));
  b.set(ansCol.doc(A.R0.id), { answer: 'Calm', type: 'radio', answeredon: today, platform_name: 'eiflixweb', createdat: ts(dqIstAt(today, 6, 12)), ...tag });
  b.set(ansCol.doc(A.R1.id), { answer: 'Busy', type: 'radio', answeredon: today, platform_name: 'eiflixapp', answeredfrom: 'eiflixappwidget', createdat: ts(dqIstAt(today, 8, 10)), ...tag });
  b.set(ansCol.doc(A.R2.id), { answer: 'Gone option', type: 'radio', answeredon: today, restored: true, platform_name: 'eiflixapp', createdat: ts(dqIstAt(today, 0, 40)), ...tag });
  b.set(ansCol.doc(A.R3.id), { answer: 'Calm', ...tag });
  await b.commit();

  // The past text question: 50 bulk + a long one + a restored one answered the next day.
  b = batch();
  const tCol = db.collection('ciquestions').doc(Q.TEXT.id).collection('responses');
  const tDay = d(Q.TEXT.day);
  const X = wsDqIn.text;
  b.set(tCol.doc(X.LONG), { answertext: X.longText, type: 'text', answeredon: tDay, platform_name: 'eiflixapp', createdat: ts(dqIstAt(tDay, 7, 0)), ...tag });
  b.set(tCol.doc(X.LATE), { answertext: `EDQ late answer ${RUN}`, type: 'text', answeredon: d(Q.TEXT.day + 1), restored: true, platform_name: 'eiflixweb', createdat: ts(dqIstAt(d(Q.TEXT.day + 1), 21, 5)), ...tag });
  for (let i = 0; i < X.BULK; i++) {
    b.set(tCol.doc(X.bulk(i)), { answertext: `EDQ bulk answer ${i} ${RUN}`, type: 'text', answeredon: tDay, platform_name: 'eiflixweb', createdat: ts(dqIstAt(tDay, 10, i)), ...tag });
  }
  await b.commit();

  // People.
  b = batch();
  const S = wsDqIn.streak;
  const person = (col: string, id: string, data: Record<string, any>) => b.set(db.collection(col).doc(id), { ...data, ...tag });
  person('profile_data', A.R0.id, { name: A.R0.name, email: A.R0.email });
  person('new_user_data', A.R1.id, { name: A.R1.name, email: A.R1.email });
  person('participant metadata', A.R2.id, { name: A.R2.name });
  person('new_user_data', A.R2.id, { name: A.R2.name, movedtoexist: true });
  person('profile_data', S.DONE.id, { name: S.DONE.name, email: S.DONE.email });
  person('new_user_data', S.TODO.id, { name: S.TODO.name, email: S.TODO.email });
  person('participant metadata', S.RESTORE.id, { name: S.RESTORE.name });
  person('new_user_data', S.RESTORE.id, { name: S.RESTORE.name, movedtoexist: true });
  person('participant metadata', S.LASTDAY.id, { name: S.LASTDAY.name });
  person('participant metadata', S.LOST.id, { name: S.LOST.name });
  person('participant metadata', S.OFFSLOT.id, { name: S.OFFSLOT.name });
  person('participant metadata', S.FULL.id, { name: S.FULL.name });
  await b.commit();

  // Streak records (read only by the screen).
  b = batch();
  const sk = dqStreakCol();
  const rec = (id: string, r: { first: number; cur: number; best: number; last: number; total: number; restores?: any[] }) =>
    b.set(sk.doc(id), {
      firststreakdate: d(r.first), currentstreak: r.cur, longeststreak: r.best, streakstartdate: d(Math.max(r.first, r.last - r.cur + 1)),
      lastanswereddate: d(r.last), totalanswered: r.total, restores: r.restores ?? [], ...tag,
    });
  rec(S.DONE.id, { first: -40, cur: 5, best: 9, last: 0, total: 20 });
  rec(S.TODO.id, { first: -4, cur: 3, best: 3, last: -2, total: 3 });
  rec(S.RESTORE.id, { first: -30, cur: 4, best: 6, last: -5, total: 10, restores: [{ on: today, days: [d(-9)] }] });
  rec(S.LASTDAY.id, { first: -20, cur: 2, best: 8, last: -7, total: 12 });
  rec(S.LOST.id, { first: -60, cur: 7, best: 12, last: -9, total: 30 });
  rec(S.OFFSLOT.id, { first: -45, cur: 7, best: 7, last: -8, total: 16 });
  rec(S.FULL.id, { first: -30, cur: 4, best: 5, last: -5, total: 9, restores: [0, 1, 2, 3].map(() => ({ on: today, days: [] })) });
  rec(S.ANYDAY.id, { first: -50, cur: 6, best: 6, last: -8, total: 15 });
  rec(S.NOBODY.id, { first: -1, cur: 1, best: 1, last: -1, total: 1 });
  b.set(sk.doc(S.BAD), { currentstreak: 2, ...tag });
  for (let i = 0; i < S.BULK; i++) rec(S.bulk(i), { first: 0, cur: 1, best: 1, last: 0, total: 1 });
  await b.commit();
}

/** Streak records in ciquestions/_streaks/responses that are NOT this run's and would be listed (lastanswereddate set). */
export async function dqForeignStreakCount(): Promise<number> {
  const all = await dqStreakCol().get();
  return all.docs.filter((x: any) => {
    const data = x.data() || {};
    return data.testrunid !== RUN && typeof data.lastanswereddate === 'string' && data.lastanswereddate.trim() !== '';
  }).length;
}

/** id → updateTime of this run's streak records (to prove the Streaks tab never writes). */
export async function dqStreakUpdateTimes(): Promise<Record<string, string>> {
  const s = await dqStreakCol().where('testrunid', '==', RUN).get();
  return Object.fromEntries(s.docs.map((x: any) => [x.id, updateKey(x)]));
}

/** Removes the insight extras: this run's streak records and people docs (the questions go with the world). */
async function clearDqInsights(): Promise<void> {
  const db = dqDb();
  const mine = await dqStreakCol().where('testrunid', '==', RUN).get().catch(() => ({ docs: [] as any[] }));
  await Promise.all(mine.docs.map((x: any) => x.ref.delete().catch(() => undefined)));
  for (const [col, ids] of Object.entries(dqInsightPeopleIds())) {
    await Promise.all(ids.map(async id => {
      const ref = db.collection(col).doc(id);
      const snap = await ref.get().catch(() => null);
      if (snap?.exists && (snap.data() || {})['testrunid'] === RUN) await ref.delete().catch(() => undefined);
    }));
  }
}

// 2026-12-10 (EDQ-15..17): writes made BEHIND the open page's back, so a case can tell when a re-read has landed (a
// record or an answer appears or goes while the screen still shows the old read). This run's docs only — anyone
// else's is never touched; clearDailyQuestionWorld removes what is left (the run-tagged records, the questions with
// their answers). Never the reserved ciquestions/_streaks doc itself.

/** One streak record in ciquestions/_streaks/responses (days relative to `today`, India, as in seedDailyQuestionInsights). */
export async function dqBehindPutStreak(
  today: string, id: string, r: { first: number; cur: number; best: number; last: number; total: number },
): Promise<void> {
  const d = (n: number) => dqDay(n, Date.parse(`${today}T12:00:00Z`) - 330 * 60_000, 330);
  await dqStreakCol().doc(id).set({
    firststreakdate: d(r.first), currentstreak: r.cur, longeststreak: r.best, streakstartdate: d(Math.max(r.first, r.last - r.cur + 1)),
    lastanswereddate: d(r.last), totalanswered: r.total, restores: [], testrunid: RUN, _testdata: true,
  });
}

/** Removes streak records — this run's only. */
export async function dqBehindDropStreaks(ids: string[]): Promise<void> {
  const col = dqStreakCol();
  for (const id of ids) {
    const snap = await col.doc(id).get();
    if (snap.exists && (snap.data() || {})['testrunid'] === RUN) await col.doc(id).delete();
  }
}

const dqBehindAnswers = (questionId: string) => {
  if (!questionId || questionId === wsDq.streaksId) throw new Error('dqBehind*: never ciquestions/_streaks');
  return dqDb().collection('ciquestions').doc(questionId).collection('responses');
};

/** A text answer (India 11:00 on `day`), run-tagged, to one of this run's questions. */
export async function dqBehindPutTextAnswer(questionId: string, profileId: string, day: string): Promise<void> {
  const T = seed.initAdmin().firestore.Timestamp;
  await dqBehindAnswers(questionId).doc(profileId).set({
    answertext: `EDQ behind answer ${RUN}`, type: 'text', answeredon: day, platform_name: 'eiflixweb',
    createdat: T.fromMillis(dqIstAt(day, 11, 0)), testrunid: RUN, _testdata: true,
  });
}

/** Removes answers of a question — this run's only. */
export async function dqBehindDropAnswers(questionId: string, profileIds: string[]): Promise<void> {
  const col = dqBehindAnswers(questionId);
  for (const id of profileIds) {
    const snap = await col.doc(id).get();
    if (snap.exists && (snap.data() || {})['testrunid'] === RUN) await col.doc(id).delete();
  }
}
