# 2026-12-09 — journey: JC Health slide-over Products timeline (JCH-21)

App change: starlabs-angular pulls Sashong `158ae620` (participant-slideover Products section) onto charan-release
(app journal `specs/journals/2026-12-09-pull-sashong-products-timeline.md`). Hooks `jcso-prod-toggle / -count /
-node / -detail / -consumed / -unconsumed / -row`, all driven by `journey/coach-health.spec.ts` JCH-21.

## Why the seed looks like this (participant G, seed step 6)
- **A new participant, not A–F.** Writing `participantjourneyproduct` fires `journey_to_pmd`, which rebuilds
  `participant metadata` customerstatus / subscription dates for that person. Hanging purchases off A–F would
  have rewritten the statuses the other JCH cases count.
- **Only one journey has a journeyref.** `journey_to_pmd` only looks at journeyref'd rows, and two of them
  (ongoing + completed, or + cancelled) make the person `none`. G's live journey ends at +200 days like
  the metadata seed, so the CF derives exactly the `active` we seed. The old completed purchase and the cancelled
  one carry no journeyref: the CF skips them, and the slide-over still reads them.
  The completed one is named from its `journeyproductpurchase.watsonpurchaselabel`, which is the fallback
  the app takes.
- **Negative controls:**
  - a cancelled journey that must not show;
  - a cancelled PP inside the live journey that must not be listed or counted;
  - PKG1 ('Test Package') on the consumed rows, which must not become a tag (only bonus / addons / gift names do).
- **Duplicate product.** Two completed PPs of the same product must render as one row ×2.
- G is clean on every other JC Health rule (regular finance, no A&H, no tickets, no appointments), like E.
  `productsdata_to_pmd` rebuilds only G's product lists, which no case reads for G.
- `journeyproductpurchase` joined `SEEDED` for the testrunid teardown.

## Runs
Local emulator lane (Firestore on 8085):
- coach-health: 21 passed + 3 ADDR fixmes, twice.
- Full journey suite: 121 passed, 3 failed. The 3 failures were `update-delivery-media` `page.goto` timeouts late in a 25-minute run; that spec passes 4/4 alone.
- A third coach-health run hit one `page.goto` timeout on JCH-12. JCH-12 passed in both earlier runs, and it does not touch products. The lane's dev server slows down after many runs.
