# 2026-12-11 — PI: Fetch gate, Requested, last event attended, extend-subscription checks

App: starlabs-angular `charan-release`, pulled from `feature/pi-event-queue-filters` (`9e874691`, `8c8315dc`).
App journals: `specs/journals/2026-12-08-pi-event-queue-filters.md` (incl. the extend-dialog addendum),
`specs/journals/2026-12-09-bulk-add-products-ignore-addons.md`. 31 new `pi-` hooks; bulk-add-products adds none.

## Cases

| Case | What it proves | Why the seed looks like this |
|---|---|---|
| PI-08 (changed) | Confirmed now needs the rail's Fetch: until then the group is skipped (count stays 6), after it only Delta. | Unchanged world; requests are no longer loaded on a tick. |
| PI-21 (changed) | The product subscription applies only after Fetch ("product subscription" in the bar). | Unchanged PSUB world. |
| PI-23 | Requested = request `status == 'requested'`, applied only after Fetch; the bar goes idle → Fetch "2 events" (the merged option names two ids) → Data fetched → Refetch; the chip says "(fetch to apply)" until then. | New `EPR_REQ`: Foxtrot `requested` on the shared OLD id. Echo's `pending` and Delta's `approved` requests are the two that must stay out. |
| PI-24 | Last event attended = each person's LATEST attended event (productevent × event `start_date`), not any attended event; its date range keeps people whose last event falls inside it. | New `EV_LATE` (2 days ago, named `PILATE-…`, outside `PI_SEARCH` so PI-08's event search never lists it) added to Alpha's productevent: Alpha attended the shared event but her last is the late one, so "last = shared" is Bravo alone. Ranges: −7..−3 → Bravo; −12..−3 → Bravo + Charlie. |
| PI-25 | The extend dialog lists only people with a subscription (the discontinued one is "left out"), flags no-end-date rows (duration) and a fixed date earlier than the current end (date), blocks Extend while a ticked row is flagged, and writes only the ticked purchases: product `subscriptionend` ≈ +90 days, `extendreason`, `journeystatus` ongoing, one `subscription extend log` copy each. | Own PEXT world (see below). The write is read back from `participantjourneyproduct` / `subscription extend log` through the admin SDK. |
| PI-ADDR4 | `pi-filter-fetching` (transient), `pi-filter-fetch-error` (needs a failing read), `pi-filter-queue-needs-fetch` (needs a ticked queue — queue tokens are not seeded here), `pi-filter-fetch-bar`. | — |

## PEXT world (why it is shaped by journey_to_pmd)
Extend writes `participantjourneyproduct`; `journey_to_pmd` then rebuilds the person's metadata from ALL their
journeyref'd products. So each PEXT person has exactly one product and the seeded metadata equals what that function
computes: Alpha ongoing (+60 d) → active / purchaseref; Bravo completed (−10 d) and Charlie completed with no end →
non active / lastsubscribedpurchaseref; Delta cancelled → discontinued (no purchase id → left out). The case calls
`resetPextWorld()` first, because a successful extend moves Alpha and Bravo on (Bravo becomes ongoing). `subscription
extend log` joined SEEDED: the app's log doc is a copy of the product doc, `testrunid` included.

## Local lane, 2026-12-11
Firestore on 8085 (iOS Simulator Runner). `lib/emulator-playwright-config.ts` probes `localhost:4200` for reuse, so a
lane on 4201 needs that url pointed at 4201 for the run (not committed).
- `participant-intelligence.spec.ts`: 25 passed, 4 skipped (ADDR1–4).
