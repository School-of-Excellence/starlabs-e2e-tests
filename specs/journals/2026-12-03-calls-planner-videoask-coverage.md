# 2026-12-03 — Coverage for the call work (join-ready-check), Queue Planner enhancements, VideoAsk question column

App: starlabs-angular `charan-release` (after `f1387bab` + merge of development). Gate from hub main blocked on: `src/app/build-info.ts`
in no suite, 3 new components and 88 hooks no spec referenced. `src/app/app.component.ts` changed too, so every CI-ready suite runs.

| Change | Why |
|---|---|
| `suites-manifest.json`: `src/app/build-info.ts` → `queue` | It is the deploy-stamped web version; its only reader is `src/app/LiveKit/ready-check/web-release.ts` (update gate), which `queue` already owns via `src/app/LiveKit/**`. Not made neutral: a wrong version would wrongly block calls. |
| `profiles` PA-54 + seed | Behaviour: the Video Ask Question column. Two new `arenavideoask` templates (image question as a data: PNG, video question on a stubbed Publitio URL); PVA_NOVA and PVA_WS move onto them. The other five rows stay on VA_TPL, which has no `questionurl` — the negative control (no question media). No case reads a row's template, so PA-47..53 counts are unchanged. Expected counts re-derived from the seeded rows + templates. |
| `queue/livekit-controls-addressable`: LKJ-ADDR2, RCK-ADDR1, CTB-ADDR1/UPD-ADDR1 (`test.fixme`) | Ready check, waiting room, reconnect / weak network, old-release flags, Deep Filter leveller, call-tab-blocked + update-required dialogs. Registered only — each needs real media devices, a LiveKit server or a second participant; the emulator lane has none. |
| `queue/queue-controls-planning`: QPC-ADDR2 (`test.fixme`) | Planner filters, searches, row summary, appointment day / Free only / per-specialist count, reserve success dialog. Registered only; `appointment-slots.spec.ts` already drives the reserve write path. |

**Not driven (stated plainly):** all call behaviour (Ready check, waiting room, reconnect, update gate) and the planner filters / summary.
The delivery-dashboard Locked/Defaulted → Not Eligible change added no hooks; it rides on the existing journey specs.

## Two existing cases changed with the app (found on the local lane)
| Case | Was | Now | Why |
|---|---|---|---|
| `queue/appointment-slots` QPA-07 | "an already-reserved slot drops out of the picker" (count − 1); next click blocked | Reserved slot stays listed, greyed (`appt-slot--taken`), checkbox disabled; that specialist "n−1 free of n", the other untouched; Free only → count − 1. Reserve ends on the success dialog (count 1, range shown, no Segments row for one segment) → Done | Dharshan's picker rework is intended behaviour: taken slots are shown, not hidden; the snackbar became a dialog that stayed open over the next click |
| `queue/pages/join-room.page.ts` (LKJ-03) | Join clicked right after Enable access | Fake mic is a resumed oscillator tone; `clickJoinCall()` plays the test sound and answers "Yes" first | Ready check: Join stays disabled until camera, mic (heard) and speaker ("Yes") are ticked. Only LKJ-03 calls `clickJoinCall()` |

Local emulator lane (all on run id d3, fresh emulator): profiles participant-videoask 8/8; queue livekit-addressable, join-livekit, join-livekit-server-wait 3 + 1 fixme, openvidu-addressable, queue-controls-planning, appointment-slots 8/8, studio-core, studio-session, openmeeting — all green; appointments specialist-appointment-studio 9 + 5 fixme; journey delivery-dashboard-stuck + sales-and-coach 15 + 5 fixme.
Lane note: a second run id (d3b) on the same emulator hit `toDate` of undefined on every page — leftovers from the first run. Restart the emulator between run ids.
