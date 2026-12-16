# 2026-12-16 — Ready check: speed, face and pop-up coverage

App plan: starlabs-angular `specs/plans/2026-12-16-ready-check-common-component.md`.

- **Global stubs** (`queue/stubs/index.ts`): `speedProbe` answers 204, so tests don't upload to a deployed project. The face model is blocked, because the pretend camera shows no person and every join case would otherwise stay stuck. That is the app's own "can't run here" path.
- **LKJ-05:** a slow upload warns, never mentions the camera, and Join still works.
- **LKJ-06:** real face model, nobody in the picture → Join stays off with camera, mic and speaker ticked.
- **RCK-ADDR1 / RCD-ADDR1:** lighting and pop-up hooks registered. No screen opens the pop-up yet.
- **Console guard:** ignores MediaPipe's start-up INFO line, which it prints through console.error.
- **NOT RUN.** Cases list only. LKJ-06 needs the detector to start in headless Chrome; if CI can't run it, the row disappears and LKJ-06 fails while the rest pass.
