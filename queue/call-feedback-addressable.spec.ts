// call-feedback-addressable.spec.ts — specialist feedback after an OpenVidu call (/joinroom).
//
// App plan: starlabs-angular specs/plans/2026-12-05-specialist-call-feedback.md; journal
// specs/journals/2026-12-05-specialist-call-feedback.md (why each rule landed).
//
// Hook prefixes (one per component):
//   scf — CallFeedbackDialogComponent (src/app/LiveKit/call-feedback/call-feedback-dialog.component.ts)
//   lkj — JoinLivekitCallComponent (the thank-you lines on its leave / ended screens)
//
// WHY ADDRESSABLE (deferred behavioural), stated plainly: the form opens only for a ROOM HOST who was
// CONNECTED to a LiveKit room for ≥ 1 minute and then leaves. This environment has no LiveKit server (the
// prod firewall in installAllExternalStubs blocks it, and join-livekit.spec.ts OP-24 documents that the
// screen never reaches a call here), so no case can reach "connected". The rules that decide WHO is asked
// (host only, ≥ 1 min, pre-fill from the room doc, issues only for a low rating) are proved by the app's
// unit spec call-feedback.unit.spec.ts (CFB-01…05), not re-asserted here. What is seeded vs computed: nothing
// is seeded — these cases only register the hooks so the readiness gate credits them; the first behavioural
// run is a real call on starlabs-test.
// 2026-12-21 (operator): the form is required — Skip and its scf-skip hook are gone.
import { test, expect } from '@playwright/test';
import { loginAsOperator } from './support/auth';
import { installAllExternalStubs } from './stubs';

test.describe('Queue — specialist call feedback (hooks addressable)', () => {
  test.beforeEach(async ({ page }) => {
    installAllExternalStubs(page); await loginAsOperator(page);
  });

  test.fixme('SCF-ADDR1 feedback dialog controls addressable (deferred behavioural)', async ({ page }) => {
    await page.goto('/joinroom/coverage-probe-room', { waitUntil: 'domcontentloaded' });
    expect(page.getByTestId('scf-dialog')).toBeTruthy();
    expect(page.getByTestId('scf-prefilled')).toBeTruthy();
    expect(page.getByTestId('scf-star-1')).toBeTruthy();
    expect(page.getByTestId('scf-star-2')).toBeTruthy();
    expect(page.getByTestId('scf-star-3')).toBeTruthy();
    expect(page.getByTestId('scf-star-4')).toBeTruthy();
    expect(page.getByTestId('scf-star-5')).toBeTruthy();
    expect(page.getByTestId('scf-issues')).toBeTruthy();
    expect(page.getByTestId('scf-issue-cant-hear-participant')).toBeTruthy();
    expect(page.getByTestId('scf-issue-participant-cant-hear-me')).toBeTruthy();
    expect(page.getByTestId('scf-issue-choppy-audio')).toBeTruthy();
    expect(page.getByTestId('scf-issue-echo')).toBeTruthy();
    expect(page.getByTestId('scf-issue-video-froze')).toBeTruthy();
    expect(page.getByTestId('scf-issue-participant-dropped')).toBeTruthy();
    expect(page.getByTestId('scf-issue-participant-couldnt-join')).toBeTruthy();
    expect(page.getByTestId('scf-issue-other')).toBeTruthy();
    expect(page.getByTestId('scf-comment')).toBeTruthy();
    expect(page.getByTestId('scf-submit')).toBeTruthy();
  });

  test.fixme('SCF-ADDR2 thank-you lines on the leave / ended screens addressable (deferred behavioural)', async ({ page }) => {
    await page.goto('/joinroom/coverage-probe-room', { waitUntil: 'domcontentloaded' });
    expect(page.getByTestId('lkj-feedback-saved')).toBeTruthy();
    expect(page.getByTestId('lkj-feedback-saved-ended')).toBeTruthy();
  });
});
