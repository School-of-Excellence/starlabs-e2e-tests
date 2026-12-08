# 2026-12-09 — evomap: SE recordings waiting for a Live Event (EMN-SE-01..03)

App change: starlabs-angular `evolution-mapping-new` (`/participant_videos_mapping`) gets a "Waiting for
Live Event" card and panel (app journal `specs/journals/2026-12-09-se-recording-to-participant-videos.md`).
Hooks `emn-se-waiting-card-90` … `emn-se-confirm-update-96`, all driven by `evomap/se-waiting.spec.ts`.

## Why the seed looks like this
- **One backup per bucket.** The app splits each queue's unmapped `zoom recordings backup` docs into
  ready / waiting for Live Event / upload not complete / no video link. Each bucket has a seeded doc, so a
  wrong split moves a number in a row we assert exactly.
- **Three negative controls** (`B_PROC`, `B_NOLINK`, `B_WAIT`). The button must never turn them into
  videos. Without them, "only the ready ones were mapped" can't be told apart from "there was nothing else".
- **`B_ALREADY` with its video already present (sentinel title).** The server may create the video first.
  The app must flag the backup and leave the video alone. The sentinel title proves it wasn't rewritten.
- **The Live Event name has spaces around it.** The app trims it for the title and the table cell.
- **Bare participant profile ids, no Auth users.** The screen never signs them in, and leaving them out
  keeps them off the participant lists and counts of the other evomap cases.
- **The table is narrowed to this run's two queue rows.** On a shared project other runs' unmapped
  backups change the card total and the button count, so neither is asserted.
- **`support/se-world.js` is shared** by the seed and `resetSeWaiting()` (beforeAll), so the case can be
  re-run without a teardown and the doc shapes live in one place.
- Teardown: `zoom recordings backup` and `event collection` join `SEEDED`. The app-written
  `se_<backupId>` videos carry no testrunid, so they are deleted by id.

## Also fixed
EM-05 (`evolution-mapping.spec.ts`) clicked `getByRole('button', { name: /Make Live/ })`. The page's
Make-Live FAB has `aria-label="make live"`, so the locator matched two buttons (strict mode). It now
clicks the dialog's `lem-make-live-3`. This was not caused by the SE change: it failed the same way alone.

## Runs
Local emulator lane (Firestore on 8085, because the iOS Simulator Runner holds 8080): full evomap,
22/22 after the EM-05 fix. EMN-SE 3/3.
