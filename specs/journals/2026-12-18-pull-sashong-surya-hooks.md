# 2026-12-18 — Hooks for the Sashong and Surya pulls (JCH-ADDR4, JCD-ADDR2, ECTA-ADDR1, BLD-ADDR2, pf-insights / pf-us)

App: starlabs-angular `charan-release`, journals `2026-12-18-pull-sashong-opportunity-health.md` and
`2026-12-18-pull-surya-hero-event-funnel-ladder.md`.

## What this adds
Registration only (`test.fixme` / addressable blocks): every new hook in the two pulls, so the readiness gate is MATCHED.
No behaviour of the pulled code is driven by a case yet. Not run before the push: CI is the first run.

## Why registration and not cases
- **Opportunity (journey):** no seeded participant has an OPPORTUNITY health state. Adding one changes the state counts
  other JCH cases read, so it needs its own world and a local run first.
- **Event insights / approve pop-up (events):** the pop-up only opens for a hero arena with eligible sub-event requests.
  The events seed has no hero arena (ARENAEVT1 is `heroevent: false`), which is also why EPC-02's approve path is unchanged.
- **B!G leaderboard (queue):** the Extended Life Impact tab reads ATC (`firestore-atc` `atc_alpha`). ATC readers stay out of
  the test pipeline, so `bld-cell-extended-impact` and `bld-side-tab-impact` must never be clicked. The app was changed in
  the same pull to read ATC only when that tab is shown, so BLD-03's side panel (Level tab) makes no ATC read.
  Surya's copy had given the new tab the same id as Level (`bld-side-tab-level`), which would have made BLD-03's click
  ambiguous; the new tab is `bld-side-tab-impact`.

## Next
Behavioural cases: an OPPORTUNITY world for JCH/JCD (counts, drills, Status filter = Active gives the old total); a hero
arena with one eligible sub-event request for the approve pop-up; the finance pills (needs financialstatus on the ladder world).

## First CI run (2026-12-18, run 50240938311): events failed 3, journey and queue green
- **ECTA-02:** the hero event message is a required field, so the valid Submit was refused ("Fill all Values"). ECTA-02 now
  types one and checks it was written; that drives `ecta-heroeventmessage`, so ECTA-ADDR1 was removed.
- **EVT-02:** an event with products must have exactly one Hero Event, else Save alerts and writes nothing. EVT-02 ticks
  `ued-product-hero` on its only sub-event.
- **EPC-02:** a real bug in the pulled approve. For a participant with no earlier request the app built the request with
  `productRef` (capital R) and no `profileid`, so the batch had undefined fields and Firestore refused it: nobody in
  "Not requested" could be approved. Fixed in the app (charan-release); the case is unchanged.
