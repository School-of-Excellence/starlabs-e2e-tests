# 2026-12-17 — Workshops: test people no longer change name under a test

**Seen:** with the suite in 5 parts, WNU-01 and ZAT-01 passed only on the retry in both runs, WNE-10 in one. Each looks for p0 by
name, and each is the FIRST test of its file.

**Cause:** the function `profiledata_to_participantmetadata` copies name / email / phone from `profile_data` to
`participant metadata`. The seed wrote "WS Alpha wshop" there, the function replaced it with the email seconds later. Measured on
the local emulator: all six people renamed 4 to 16 seconds after the seed had finished. A test that read the old name, or gave p0
a special one, then looked for a name that was gone. Why it showed only in parts: not measured; the timing on a fresh machine is
different.

**Fix**
- `seed-workshops.js` writes the final names (the emails) itself. The late copy then changes nothing: no rename in 12 local seeds.
- `stampP0DistinctName()` (ZAT-01, the dashboard's email search) first waits until the function is done with the seed. Functions run
  one at a time and in order in the emulator, so it sends a throwaway profile through and waits for its copy.

**Why not wait in the seed for every file:** tried first. It is correct, but adds about 10 seconds to each of the 56 files.

**For new specs:** p0, p1, p2 and the staff are named by their email (`wsMetaNames`). To give one of them another name, call
`nameFunctionCaughtUp()` first. People without `profile_data` are never renamed.

**Local runs:** firebase-tools 14.4.0 cannot load the functions (it calls the removed `functions.config()`), so no function runs and
this race is invisible. Use 15.36.0, the version CI pins.

**Confirmed in CI** (run 50038085191): WNU-01, WNE-10 and ZAT-01 passed first time, 398 passed, 0 failed, 14 min 50 s. The wait in
ZAT's file does not show in its time (45 s, before 66 s with the retry). One retry left in that run: `form-template-workshop`, "no
fatal console errors". It does not read people's names; first time seen.
