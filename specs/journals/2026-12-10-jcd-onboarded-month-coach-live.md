# 2026-12-10 — JCD-08 Onboarded this month · JCD-09 Overall Participants coaching Live pill

App: starlabs-angular `charan-release` — journals there: `specs/journals/2026-12-10-jc-dashboard-onboarded-this-month.md`
and `specs/journals/2026-12-10-specialist-onboarding-mark.md` (section "Overall Participants: Live pill + ⋯ → View details").

| Case | What it proves | Why the seed looks like this |
|---|---|---|
| JCD-08 | "Onboarded this month" counts every product with `onboarded == true` and `onboardedtime` in the month, whatever its `journeystatus` now. A product set to `upgraded` after onboarding used to drop out. | `PJP_MON_UP` (onboarded a minute ago, now `upgraded`) must count. `PJP_MON_LAST` (onboarded 45 days ago) and `PJP_MON_NOTON` (`upgraded`, never onboarded) are the negative controls. No `productref`, so no onboarding-by-product row (JCD-07) moves. The tile's number is re-derived from every `participantjourneyproduct` with a payment plan through the Admin SDK — the same docs the app streams. |
| JCD-09 | Overall Participants shows "Live" (`jcd-span-coach-live`) only while the participant's coaching call has started, not ended, and is not attended/cancelled. ⋯ (`jcd-btn-coach-menu`) → View details (`jcd-btn-coach-details`) opens the appointment detail dialog: Update Status once the call has started, never Cancel. | `seedCoachLive()`: NOW (running, unmarked) → Live + Update Status; NEXT (tomorrow) → not Live, no Update Status; DONE (running but attended) → not Live. Own run tag `<run>_live`: JCH-12's oracle counts every attended appointment tagged with the journey run, and DONE must not move it. Hosts = the admin, so no coach-scoped JC Health figure moves. |

Both cases close the dialog without saving — the save path of Mark Appointment Status is the existing appointments suite's.

## Local lane, 2026-12-10
Another session held the default emulator ports (Firestore 8080, auth 9099, UI websocket 9150, hub 4400, logging 4500),
so this lane ran on Firestore 8085, auth 9098, websocket 9151, hub 4402, logging 4502 (`FIREBASE_AUTH_EMULATOR_HOST`
overrides the hub's auth host). The reuse check in `playwright.journey.emulator.config.ts` probes `localhost:4200`, not
`BASE_URL`, so a lane on another port fails when nothing is on 4200 — pointed at 4201 for the run only.
`coach-dashboards.spec.ts`: 11 passed, 1 skipped (JCD-ADDR1 fixme).
