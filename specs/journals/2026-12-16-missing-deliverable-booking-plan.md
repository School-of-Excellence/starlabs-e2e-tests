# 2026-12-16 — A participant's list names a deleted deliverable (APPT-21, DPS-01)

App: starlabs-angular `charan-release`, `specs/journals/2026-12-16-book-appointment-missing-deliverable.md`.
No new hooks. The gate was already MATCHED; the cases exist because both screens crashed in production and nothing
drove "Update Delivery Plan" at all (its hooks were only registered).

## Why the seeds look like this
- **APPT-21** puts the bad entry FIRST, before the healthy one. The old loop threw on it, so the healthy appointment
  only shows if the bad one no longer stops the loop. It reuses the p1 booking subject and resets it before and after,
  because deep.spec.ts books with the same subject.
- **DPS-01** has its own participant (`<run>_dpl`), reset by the spec, with teardown in seed-journey. The bad entries sit
  on a CANCELLED product, as in production, with a good entry (KEPT) between them: saving an empty list would lose it.
- DPS-01 also removes a step on screen and checks the record is still there before the save and gone after it, because
  the old screen deleted first and saved the list last.
- The deliverables are type `form`, so the `startParticipantNextDeliverySequence` trigger has no queue or slot to find.

## Checked
Both fail on the old app code (`reading 'data'` on booking, `reading 'deliveryref'` when the cancelled product is opened)
and pass on the new one.

## Not covered here
- The failed-save message: the emulator can't reject the commit. Unit-tested in the app.
- A booking still writes back the copy of the sequence read when the participant was picked. Open in the app journal.

## DPS-01 was skipped on its first CI run (2026-12-16)
The run was green without it. The spec named `pds-product-select-1` and `pds-delivery-delete-0`; the app builds those ids in
code, so `landed-specs.cjs` took them for hooks that hadn't landed and skipped the file. It now finds the row buttons by
prefix (`[data-testid^="pds-delivery-delete-"]`), like the atc suite. A green run doesn't show this: compare the passed
count, or read the "spec file(s) skipped" table in the run summary.
