# 2026-12-24 — SAS design rounds 3-4 + who-cancelled dialog: hub specs

App: starlabs-angular `feature/sas-design-round-3` (tip 1881e0a8) pulled into charan-release. App journal:
`specs/journals/2026-12-24-pull-sas-design-round-3.md` (and the branch's own round-3 / round-4 / A&H-feedback journals).

## What changed and why
| Spec | Change | Why |
|---|---|---|
| `appointments/specialist-appointment-studio.spec.ts` | SAS-01 nav: Utilisation → Specialists. SAS-02/03/06: utilisation is the line under Delivered (`17% utilisation · 1 session`), Total booked card asserted (1h 45m = 45 min + 1h), "to close" wording, `Not booked:` prefix. SAS-03/04: "Completion pending" → "To close"; No-show is its own calendar status (calf-noshow 1, calf-cancel 1) and filters combine. New SAS-ADDR6 registers the 67 round 3-4 hooks; `sas-home-month-count` and `sas-util-role` dropped | Round 4 (2026-12-11) and the A&H feedback (2026-12-16). The seeded docs and every hour number are unchanged: `summaryHours` partitions the same windows/sessions the same way, so the anti-circularity argument still holds |
| `appointments/status.spec.ts` APPT-06 | Un-tick "Happened" → pick **Participant** + type a note → Update Status. Asserts the app wrote `cancelledreason: 'Cancelled By Client'` (fixed text from the kind, not typed), `cancelledby` = the booking's participant, `cancelledon` set | Update Status lost its "Select Reason" list; the shared who-cancelled question writes who + fixed text + note |
| `appointments/deep.spec.ts` APPT-17 | Same conditional-UI check against the new question (no-show / A&H / note) and the disabled Update Status | Same |
| `appointments/scheduling-addressable-dialogs.spec.ts` | `ad-cancelled-by`, `ad-cancelled-note`, and a new `csd` block for the shared cancel dialog + cancel-who child | New hooks; behavioral cancel cases (slot release, late-cancel rule) stay unit-tested in the app for now |
| `journey/coach-dashboards.spec.ts` | JCD-ADDR3 `jcd-sched-cancelled-by` | New hook; needs a cancelled journey call in the seed |
| `journey/onboarding-controls/dialogs.spec.ts` | `jschd-btn-008/-txt-009/-btn-010` removed | The schedule dialog's own cancel block was replaced by the shared dialog |

The studio's Reschedule menu item is commented out in the app (operator, 2026-12-24); its hook stays registered so it needs no spec change when it returns.

## Deferred
Behavioral cases for groups (`availability_studio_filters`), Remove availability, the cancel dialog's slot release / late-cancel rule, and the month dots + day list.
