# 2026-12-04 — /scope-enhancement-atc-map: Mapped videos, queue ↔ event map, saved SE video links (SEM-13..19)

App: `src/app/ATC-Ops/scope-enhancement-map/` (app plan `specs/plans/2026-12-04-se-map-queue-event-mapping.md`).
Suite: `atc` (folder already claimed 2026-11-30). **Emulator only.**

## What changed in the app
- **Mapped videos** column: the participant's `participant videos` (default DB), ★ = on one of the queue's mapped events.
- **Map SE events** dialog (`sem-em-*`): queue × event grid saved to `classify/sequeueeventmap`; pre-filled from
  queue creation's links (`queue generation.liveeventid`, `event collection.mappedqueue[]`) until saved.
- Matched links are **saved on the episode** (`video_links`, `video_source` auto/manual, `video_matchkey`) by Save
  mapping or the out-of-date banner's Apply. Manual changes confirm first (`sem-vc-*`); a remap over manual links asks
  per participant (`sem-va-*`).
- The transcript dialog now confirms a changed link (`sem-vc-*`) and leaves an unchanged one alone
  (`sem-tx-video-unchanged`) → SEM-06/07/12 updated to press Confirm.

## Seed (per case, `seedVideoWorld` in the spec; tagged `testrunid`)
| What | Data |
|---|---|
| queues | Prep 2025-09-01 → 10-31 (liveeventid = Arena Oct) · Diagnostics 11-15 → 12-31 |
| events | Arena Oct 10-15 · Arena Jan 2026-01-20 (mappedqueue = Diagnostics; ⚑ late) · Bonus Nov 11-20 (not pre-ticked) · Far 2024 (outside every window) |
| videos | Anika: Arena Oct (★), Bonus Nov, no-event · Rohan: 2 on Arena Jan (one Google Drive → ⚠ not Dropbox) · Kavya: blank link on Arena Oct, Bonus Nov · Dev: none · 1 deleted (never shown) |
Teardown: `participant videos` + `event collection` join `DEFAULT_SEEDED`; `classify/sequeueeventmap` is deleted.

## Cases
| # | Covers | Negative controls |
|---|---|---|
| SEM-13 | column states: ★/multi/no-link/none, pv-* parts, banner counts, Out-of-date filter | deleted video hidden; opening writes nothing (no map doc, no link) |
| SEM-14 | Apply → auto links; 2 links + ⚠ flag; first link mirrored; Auto/Multiple/Missing filters | Kavya (no match) untouched |
| SEM-15 | dialog: pre-fill, existing ⛓, ⚑/⚠, search all, Show all, live count, Save → doc + Apply | Cancel writes nothing |
| SEM-16 | + add / ✕ remove / Clear link / Back to auto, each confirmed | Cancel keeps the row |
| SEM-17 | approval: Use all / Keep all / per row; Keep manual remembered (matchkey) | Cancel = keep all |
| SEM-18 | transcript save with unchanged auto link (Dropbox and not) → no confirm, stays auto | — |
| SEM-19 | queue with no events → "no events mapped" | mapped queue's row doesn't show it |

Run locally 2026-12-04: SEM-01..19 green twice; with `emulator-wiring` + `prescribe-atc` 29/29. Gate: ✅ MATCHED.
