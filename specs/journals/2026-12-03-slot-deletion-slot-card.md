# 2026-12-03 — slot-deletion locators follow the planner's slot cards

**Trigger:** app CI run 47046244489 (`charan-release` 38c8f9d6). Dharshan's queue planner rework was pulled
there, and QSD-01..07 failed on the first locator.

## What changed in the app
- The slot card used to be `.date-entry`. It is now `.slot-card` (with `qp-slotcard-…` ids).
- The bin used to be `mat-icon.btn-delete`. It is now `mat-icon.slot-card__icon--delete`.
- The card's date label used to be zero-padded (`dd MMM yyyy`). It is now `d MMM y`, e.g. "7 Dec 2026".
- `removeDateFromStage` is unchanged: the same booked check, now named `isSlotBooked`.

## Why the spec looks like this
- Cards are still addressed by **date**, never by position, for the reason the header gives: an nth index
  once let QSD-02 delete the wrong slot and pass anyway.
- The date match is a regex with a non-digit boundary. Without the zero padding, "7 Dec 2026" is also a
  substring of "17 Dec 2026".
- These are still class locators, not test ids. The bin's id is runtime-built (`qp-slotdel-<row>-<stage>-<i>`),
  which the literal-hook rule can't credit. Fixing that is app work and out of scope here.

## Verified
Local emulator lane: `queue/slot-deletion.spec.ts`, 7 passed, 1 skipped (the QSD-ADDR1 fixme).
`atc/ei-ai.spec.ts` (failed EIA-04 in the same CI run): 4/4 passed locally with no ATC change, so it is
treated as flaky.
