# 2026-12-09 — join-livekit-server-wait: LiveKit re-check + "service down" text

App plan: starlabs-angular `specs/plans/2026-12-09-oci-ready-means-livekit-answers.md`.

## Changes
- **LKJ-02** now stubs `ociStatusCheck` at the network boundary and asserts the app calls it while the master runs with nothing ready.
  - The stub also stops a real emulator function from rewriting the status doc the test drives (it would race the test's own `ready: 1` write).
- **New LKJ-04:** `service: 'down'` shows `lkj-server-service-down`, with no pre-join (negative control); `up` + `ready: 1` opens the pre-join.
- **afterEach** deletes `master.service`, so a `down` can't leak into other specs that read the shared status doc.
