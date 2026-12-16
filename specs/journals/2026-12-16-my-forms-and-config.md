# 2026-12-16 — My Forms and its settings (MFS-*, MFC-*)

App: starlabs-angular `charan-release`, `specs/journals/2026-12-16-my-forms-screen.md`.

## Why the world looks like this
- **Its own seed, written and removed by the spec.** Other profiles specs read `formsByClient` and the form templates, so
  this data is not part of the suite seed. seed-profiles only grants the two routes and sweeps leftovers.
- **All dates are in last month:** one "previous month" click away in the calendar, and never in the future.
- **15th 18:30 and 16th 00:30:** the pair shows the range includes its whole last day and stops at midnight.
- **The newest form belongs to someone else, the next has no template:** if the owner or the allowed-forms filter
  stopped working, the first row would change.
- **MFC-01 uses two browsers at once,** because the point is that a save reaches an open My Forms without a reload.
- **MFS-03 reuses the `formsdenied` user,** the only way to get a real refusal from the emulator.

## Not covered
- More than 30 ticked templates (several queries merged). The app session checked it by hand with 44.
- The phone layout, and the settings page's own read error (registered in MFS-ADDR1).

## Status
Registered and aligned with the app's hooks. Not run before the push (operator's call): CI is the first real run.

## First CI run (2026-12-16): MFS-01, MFS-02 and MFC-01 failed
They sign in as a participant, and the `/my-forms` grant in seed-profiles was staff only, so the app's route guard refused
them. `seedDashboardRoutes` adds participants only to routes marked `participant: true`; the route now has it. The lists,
filters and live setting have therefore still not been checked in CI: the next `profiles` run is the first.
