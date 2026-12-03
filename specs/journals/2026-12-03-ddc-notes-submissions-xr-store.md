# 2026-12-03 — delivery-dashboard notes + Submissions hooks; app-download store buttons (XR)

App commits on `charan-release`: `4dc82fae` (Submissions dialog), `98847be7` (notes saved), `863f8f13`
(exceptionalrouting pull from feature/qr-screen-store-buttons + `xr-*` hooks).

## DDC-NOTE-01 (journey/delivery-dashboard-stuck.spec.ts)
- **Why a behavioural case and not just hooks:** the fix is a Firestore write. Before it, a note lived only on the
  in-memory row and was gone on reload, which is a data-loss bug a hook registration can't catch.
- **World:** the existing `seedDdcStuck` world, with no new seed. The note goes on UNATT. MID, a stuck row on the
  same table, is the negative control and must not gain the note.
- **Oracle:** `participant metadata/<run>_ddc_pf_unatt.generalnotes`, read through the Admin handle. The test only
  types the note. The `source` / `section` / `product` tags are the app's. `section` is 'Stuck' because stuck rows
  carry `issuetype`, not `status`.
- **Reload proof:** the second visit re-navigates to the page (still signed in) and finds the note in
  `ddc-span-118`, which is rebuilt from `mapMetaData`.

## DDC-ADDR6
The Submissions dialog / VideoAsk viewer hooks are registered only. Driving them needs a stage card whose enrolment
has loaded forms and `participantvideoask` rows in three states (uploaded, recorded-not-uploaded, not converted).
That's a seed of its own, so it's deferred.

## XR-01..06 (authroles/app-download-screen.spec.ts)
- The screen reads no data and needs no sign-in. The inputs are the URL, the user agent and the viewport, set per
  describe with `test.use`.
- XR-02 (Android tablet, 1280 wide) is the case that pins `c0185595`: before it, a wide screen meant the QR view
  whatever the device.
- The iPadOS-as-Mac branch (Mac UA + `maxTouchPoints > 1`) is not covered: Chromium's touch emulation doesn't
  reliably report more than one touch point.
- The QR images come from api.qrserver.com, which is route-stubbed so the run stays offline.
- XR-05 is the negative control: a path outside `mobileRoutes` shows "Invalid URL" with no store links.

## Verified
Local emulator lane: delivery-dashboard-stuck 11 passed / 6 skipped (fixme ADDR blocks), dashboards.spec 11/11,
app-download-screen 6/6. Readiness gate (`--base origin/development`) MATCHED → journey, authroles.
