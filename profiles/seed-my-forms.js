// @ts-nocheck
/**
 * seed-my-forms.js — the world of my-forms.spec.ts (/my-forms, hook prefix `mfs`; /my-forms-config, prefix `mfc`).
 * App: starlabs-angular src/app/Participants Profile Management/{my-forms,my-forms-config}/
 * App journal: specs/journals/2026-12-16-my-forms-screen.md
 *
 * Written and removed by the spec, not by seed-profiles: other specs of this suite count `formsByClient` rows and list
 * `delivery forms` templates. seed-profiles only grants the two routes and sweeps leftovers (tag `<run>_mfs`).
 *
 * Every date is in LAST month, so the calendar is one "previous month" click away and no date is in the future.
 *   ALPHA   template, 12 forms on the 1st..12th at 10:00             → ticked
 *   BRAVO   template, one form on the 15th 18:30, one on the 16th 00:30 → ticked. The pair proves the range's end day
 *                                                                        counts in full and stops at midnight
 *   GONE    NO template doc, one form on the 20th, the newest         → never tickable: hidden under Specific forms,
 *                                                                        listed under All forms, View says it can't show
 *   DELETED template marked delete:true, no forms                     → not offered on the settings page
 *   another participant's ALPHA form on the 21st                      → newer than everything, must never be listed
 */
'use strict';

const { seed, TAG } = require('../lib/seed-common');

const TESTRUNID = process.env.PROF_RUNID || 'prof';
const RUN = `${TESTRUNID}_mfs`;
const OWNER = `${TESTRUNID}_pf_p3`;
const OTHER = `${TESTRUNID}_pf_p2`;
const MFS = {
  RUN, OWNER,
  T: { ALPHA: `${RUN}_T_ALPHA`, BRAVO: `${RUN}_T_BRAVO`, GONE: `${RUN}_T_GONE`, DELETED: `${RUN}_T_DELETED` },
  NAME: { ALPHA: `MFS Alpha ${TESTRUNID}`, BRAVO: `MFS Bravo ${TESTRUNID}`, GONE: `MFS Gone ${TESTRUNID}`, DELETED: `MFS Deleted ${TESTRUNID}` },
  ANSWER: `MFS answer ${TESTRUNID}`,
};

function admin() {
  if (process.env.FIRESTORE_EMULATOR_HOST) {
    const a = require('firebase-admin');
    const PROJECT = process.env.FIREBASE_PROJECT || 'starlabs-cicd';
    if (!a.apps.length) a.initializeApp({ projectId: PROJECT, storageBucket: `${PROJECT}.appspot.com` });
    return a;
  }
  return seed.initAdmin();
}
const formsDb = () => require('firebase-admin/firestore').getFirestore(admin().app(), 'firestore-forms');
const configRef = () => admin().firestore().collection('classify').doc('myforms config');

/** A moment in last month, in the runner's timezone (the browser uses the same one). */
const lastMonth = (day, h = 10, m = 0) => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth() - 1, day, h, m); };

async function seedMyForms() {
  const a = admin();
  const db = a.firestore();
  const tag = TAG(RUN);
  const template = (k, extra = {}) => db.collection('delivery forms').doc(MFS.T[k]).set({
    docid: MFS.T[k], formname: MFS.NAME[k], formarray: [{ fieldname: 'Goal', type: 'text' }], ...extra, ...tag });
  await Promise.all([template('ALPHA'), template('BRAVO'), template('DELETED', { delete: true })]);

  const form = (id, k, date, profileid = OWNER) => formsDb().collection('formsByClient').doc(`${RUN}_${id}`).set({
    docid: `${RUN}_${id}`, profileid, formid: MFS.T[k], formname: MFS.NAME[k], date: a.firestore.Timestamp.fromDate(date),
    queueref: null, workshopref: null, formarray: [{ fieldname: 'Goal', type: 'text', value: MFS.ANSWER }], ...tag });
  await Promise.all([
    ...Array.from({ length: 12 }, (_, i) => form(`A${i + 1}`, 'ALPHA', lastMonth(i + 1))),
    form('B1', 'BRAVO', lastMonth(15, 18, 30)),
    form('B2', 'BRAVO', lastMonth(16, 0, 30)),
    form('G1', 'GONE', lastMonth(20)),
    form('X1', 'ALPHA', lastMonth(21), OTHER),
  ]);
}

/** The admin's setting: ids to tick, 'all', or null for "never saved". PRECONDITION only. */
async function setMyFormsConfig(value) {
  if (value === null) return void (await configRef().delete());
  await configRef().set({ showall: value === 'all', formids: value === 'all' ? [] : value, lastupdatedby: '', ...TAG(RUN) });
}
const getMyFormsConfig = async () => (await configRef().get()).data() ?? null;

async function removeMyForms() {
  await configRef().delete().catch(() => {});       // the app's own save carries no testrunid
  let n = await seed.teardownCollections(admin().firestore(), ['delivery forms'], RUN);
  const snap = await formsDb().collection('formsByClient').where('testrunid', '==', RUN).get();
  await Promise.all(snap.docs.map((d) => d.ref.delete()));
  return n + snap.size;
}

module.exports = { MFS, lastMonth, seedMyForms, setMyFormsConfig, getMyFormsConfig, removeMyForms };
