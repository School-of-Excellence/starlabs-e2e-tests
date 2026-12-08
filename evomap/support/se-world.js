// @ts-nocheck
/**
 * se-world.js — the "Scope Enhancement recordings waiting for a Live Event" world for
 * /participant_videos_mapping (EMN-SE-01..03, evomap/se-waiting.spec.ts).
 *
 * Shared by seed-evomap.js (initial seed) and support/evomap.ts (resetSeWaiting, the per-run
 * precondition reset), so the doc shapes live in ONE place.
 *
 * The app (evolution-mapping-new se-waiting.ts) reads `zoom recordings backup` where
 * liveEventMapped == false, joins each backup's queueId → `queue generation`.liveeventid →
 * `event collection`.name, and splits each queue's backups into four buckets. One backup per bucket,
 * plus one that is "ready" but whose participant video already exists (the server got there first):
 *
 *   B_READY   completed + link, queue HAS a Live Event   → ready        → the button creates se_<id>
 *   B_ALREADY completed + link, queue HAS a Live Event   → ready        → se_<id> pre-exists: NOT overwritten
 *   B_PROC    status 'processing'                       → notComplete  → never mapped (negative control)
 *   B_NOLINK  completed, no seVideoUrl                  → noLink       → never mapped (negative control)
 *   B_WAIT    completed + link, queue has NO Live Event → waiting      → never mapped (negative control)
 *
 * The Live Event name is seeded with surrounding spaces: the app must TRIM it (title + table cell).
 * Participants are bare run-scoped profile ids (no Auth user — the screen never signs them in).
 */
'use strict';

function seIds(RUN) {
  return {
    QSE_LIVE: `${RUN}_qse_live`,
    QSE_NOLIVE: `${RUN}_qse_nolive`,
    EVT_SE: `${RUN}_evt_se`,
    B_READY: `${RUN}_seb_ready`,
    B_ALREADY: `${RUN}_seb_already`,
    B_PROC: `${RUN}_seb_proc`,
    B_NOLINK: `${RUN}_seb_nolink`,
    B_WAIT: `${RUN}_seb_wait`,
    P_READY: `${RUN}_pf_seReady`,
    P_ALREADY: `${RUN}_pf_seAlready`,
    P_PROC: `${RUN}_pf_seProc`,
    P_NOLINK: `${RUN}_pf_seNolink`,
    P_WAIT: `${RUN}_pf_seWait`,
    QNAME_LIVE: `EVOM SE Queue Live ${RUN}`,
    QNAME_NOLIVE: `EVOM SE Queue NoLive ${RUN}`,
    EVENT_NAME_RAW: `  EVOM SE Live ${RUN}  `,
    EVENT_NAME: `EVOM SE Live ${RUN}`,
    ALREADY_TITLE: `EVOM SE Already There ${RUN}`,
    URL_READY: `https://dl.dropboxusercontent.com/evomap/${RUN}/se-ready.mp4?raw=1`,
    URL_ALREADY: `https://dl.dropboxusercontent.com/evomap/${RUN}/se-already.mp4?raw=1`,
    URL_PROC: `https://dl.dropboxusercontent.com/evomap/${RUN}/se-proc.mp4?raw=1`,
    URL_WAIT: `https://dl.dropboxusercontent.com/evomap/${RUN}/se-wait.mp4?raw=1`,
    START_MS: Date.UTC(2026, 10, 20, 10, 0, 0),
  };
}

/** Same id the app and the server use for the participant video. */
const seVideoId = (backupId) => `se_${backupId}`;

/** (Re)write the whole SE world. Idempotent: set() without merge wipes any liveEventMapped:true. */
async function writeSeWorld(db, T, RUN) {
  const S = seIds(RUN);
  const tag = { testrunid: RUN, _testdata: true };

  await db.collection('event collection').doc(S.EVT_SE).set({ docid: S.EVT_SE, name: S.EVENT_NAME_RAW, ...tag });
  await db.collection('queue generation').doc(S.QSE_LIVE).set({
    docid: S.QSE_LIVE, queuename: S.QNAME_LIVE, liveeventid: S.EVT_SE, stages: ['Scope Enhancement'], ...tag,
  });
  await db.collection('queue generation').doc(S.QSE_NOLIVE).set({
    docid: S.QSE_NOLIVE, queuename: S.QNAME_NOLIVE, stages: ['Scope Enhancement'], ...tag,
  });

  const backup = (id, queueId, participantId, status, seVideoUrl, seVideoMissing) =>
    db.collection('zoom recordings backup').doc(id).set({
      status, queueId, participantId, participantName: participantId, stage: 'Scope Enhancement',
      seVideoUrl, seVideoMissing, startTime: T.fromMillis(S.START_MS),
      meetingTopic: `EVOM SE ${RUN}`, liveEventMapped: false, ...tag,
    });
  await backup(S.B_READY, S.QSE_LIVE, S.P_READY, 'completed', S.URL_READY, null);
  await backup(S.B_ALREADY, S.QSE_LIVE, S.P_ALREADY, 'completed', S.URL_ALREADY, null);
  await backup(S.B_PROC, S.QSE_LIVE, S.P_PROC, 'processing', S.URL_PROC, null);
  await backup(S.B_NOLINK, S.QSE_LIVE, S.P_NOLINK, 'completed', null, 'no gallery view');
  await backup(S.B_WAIT, S.QSE_NOLIVE, S.P_WAIT, 'completed', S.URL_WAIT, null);

  // B_ALREADY's video exists already (sentinel title): the app must flag the backup, not rewrite this.
  await db.collection('participant videos').doc(seVideoId(S.B_ALREADY)).set({
    docid: seVideoId(S.B_ALREADY), profileid: S.P_ALREADY, title: S.ALREADY_TITLE, type: 'Event',
    videourl: S.URL_ALREADY, delete: false, remarks: [], backupDocId: S.B_ALREADY, ...tag,
  });
  // Every other se_ video is the APP's to create: remove what a previous run left.
  for (const b of [S.B_READY, S.B_PROC, S.B_NOLINK, S.B_WAIT]) {
    await db.collection('participant videos').doc(seVideoId(b)).delete().catch(() => {});
  }
  return S;
}

/** Teardown of the app-written se_ videos (they carry no testrunid). */
async function deleteSeVideos(db, RUN) {
  const S = seIds(RUN);
  for (const b of [S.B_READY, S.B_ALREADY, S.B_PROC, S.B_NOLINK, S.B_WAIT]) {
    await db.collection('participant videos').doc(seVideoId(b)).delete().catch(() => {});
  }
}

module.exports = { seIds, seVideoId, writeSeWorld, deleteSeVideos };
