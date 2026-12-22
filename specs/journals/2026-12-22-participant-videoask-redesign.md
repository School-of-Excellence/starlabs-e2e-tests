# 2026-12-22 — Participant VideoAsk redesign: hooks registered, two cases parked

App: starlabs-angular `charan-release`, `specs/journals/2026-12-22-pull-participant-videoask.md` (pull of
`feature/participant-videoask`: answers page, review player, notes, participant panel, tag log, templates page).

## What changed here
- `profiles/participant-videoask-controls-addressable.spec.ts`: the 10 hooks the redesign removed are dropped (Search button,
  Product / Queue / Workshop filters, clear pills, their search boxes); PVA-ADDR1 registers the 107 new `pva` / `pvr` / `pvn`
  / `pvp` / `pvl` hooks.
- `profiles/participant-videoask.spec.ts`: PA-48 (product offered only with a videoask step) and PA-50 (product OR workshop)
  are parked as placeholders: they drove the removed filters, and the new Type filter + Event picker is live (onSnapshot),
  so a port needs a local run to get the waits right. The rules are unchanged in the app. PA-47, 49, 51–54 still run; they use
  hooks the redesign kept, but the screen around them changed, so CI is their first check against it.
- `content`: `ava-btn-010` (old Delete) dropped from the dashboards smoke (10 → 9); AVA-ADDR1 registers the 16 new `ava` hooks.

## Not done
Behavioural cases for the new screen (grouping, live counts, tag chips, player, notes, archive/restore) and the PA-48 / PA-50
ports. Nothing here was run before the push.
