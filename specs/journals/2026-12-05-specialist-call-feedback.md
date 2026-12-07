# 2026-12-05 — Specialist call feedback: hooks registered, behaviour deferred

App side: starlabs-angular `feature/specialist-call-feedback`. Plan and journal
`specs/{plans,journals}/2026-12-05-specialist-call-feedback.md`.

## What
- **Added `queue/call-feedback-addressable.spec.ts`** with two `test.fixme` ADDR cases:
  - SCF-ADDR1: the 19 `scf-*` hooks of `CallFeedbackDialogComponent`;
  - SCF-ADDR2: `lkj-feedback-saved` and `lkj-feedback-saved-ended` on the join screen.
- **No new suite or seed:** `src/app/LiveKit/**` is already owned by `queue`.

## Why addressable only
- **The form needs a real call.** It opens only for a room host who was connected to a LiveKit room for at
  least 1 minute and then leaves.
- **This environment can't reach "connected":**
  - it has no LiveKit server, and the prod firewall in the stubs blocks it;
  - `join-livekit.spec.ts` OP-24 already documents that `/joinlivekit` never gets to a call here.
- **So a behavioural case would test a stub, not the app.**
- **Where the rules are proved instead:** the app's unit spec `call-feedback.unit.spec.ts` (CFB-01…05) covers:
  - host only, never the participant;
  - the 1-minute rule;
  - pre-fill from the room doc;
  - issues only for a low rating.
- **First behavioural run:** a real call on starlabs-test.

## Verification
- `npx playwright test --config=playwright.queue.config.ts --list`: both cases register.
- `hook-diff.py src/app/LiveKit/call-feedback queue --hub <this worktree>`: aligned, 0 missing and 0 unreferenced.
- The same check on `src/app/LiveKit/join-livekit-call`: aligned.
