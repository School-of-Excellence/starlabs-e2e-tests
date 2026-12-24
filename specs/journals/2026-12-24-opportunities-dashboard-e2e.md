# 2026-12-24 — E2E for the Opportunities Dashboard (`/opportunities-dashboard`, hooks `opd-*`)

App side: starlabs-angular `manoja-release` (origin/development + the dashboard only). Suite: journey, OPD-01..15.

- **World:** `journey/seed-opportunities.js`, 26 made-up people, one of them a test user. Its header says who must be in or out of each group and why.
- **WHY the spec seeds it, not `seedJourney()`:** the dashboard reads participant metadata, salesleads, appointments and
  users_roles, which other journey specs count. Seeding in `beforeAll` and removing in `afterAll` leaves them alone.
- **WHY every case picks the seeded coach:** the screen is base-wide, so whatever else is in the emulator would move the numbers.
- **Not covered:** Pitch 2-year bonus and Sales CRM income (Watson / Sales CRM are not in the emulator build).
- **Found:** the app uses `eventCoalescing`, so the page redraws a moment after a click. Wait for a count before clicking a
  row that the click should have replaced (OPD-12 first failed on this).
- **Checked the tests can fail:** 70% rule set to 50%, LYL taken out of FTM, last day left out of the date range → OPD-04, 05, 06 failed.
- **Run:** firestore + auth emulators only (`FUNCTIONS` not needed), `ng serve --configuration emulator --port 4201`, then
  `BASE_URL=http://localhost:4201 EMU_REUSE=1 EMU_REUSE_APP=1`. Port 4200 had a server on real data: never point the tests at it.
- **Order:** the app branch must land first; the specs need the `opd-*` hooks.
