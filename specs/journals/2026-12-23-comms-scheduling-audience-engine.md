# Comms scheduling on the shared audience engine — hooks registered (2026-12-23)

**Why:** starlabs-angular `charan-release` takes Surya's communication grid planner (scheduling round) and PI "For
Communication" flag, puts PI and the planner on the shared participant-filter engine
(`src/app/Participant Intelligence/audience-engine`, also packaged for Cloud Functions), and adds Sending / Failed / Missed
statuses and send analytics. App journal: `specs/journals/2026-12-23-pull-surya-scheduling-audience-engine.md`.

| Spec | Change | Why registered, not driven |
|---|---|---|
| `comms/communication-grid-planner.spec.ts` | CGP-ADDR3 (61 hooks: template variables, cc/bcc, attachments, WATI presets/params, schedule section, `cgp-form-savedfilter`, audience preview, failed error, analytics rows); CGP-ADDR2 drops `cgp-form-apptemplate` (the App-notification picker left the create form) | A behavioural case needs a seeded `searchquery` with `communication: true`, PI-shaped participants and the scheduler on the emulator; the send path was verified by hand on starlabs-test instead (email + WhatsApp sent at the slot, 0-match → failed, >2 h late → missed) |
| `profiles/participant-intelligence.spec.ts` | PI-ADDR5 `pi-dlg-communication` | Save-with-flag + planner listing is a cross-suite flow |
| `profiles/participant-videoask-controls-addressable.spec.ts` | PVA-ADDR1 + `pvr-loading`, `pvr-seekflash`, `pvr-vaname` (VideoAsk second pull) | Phone-player states (loading, seek flash) need a real video on the phone layout |

Pending: a comms behavioural case for the audience preview (`cgp-audience-preview-count` = seeded matches minus delivery hold).
