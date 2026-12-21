// openvidu-recording-feedback.spec.ts — OpenVidu Recordings screen shows each call's specialist feedback
// (REAL-UI, emulator).
//
// HOOK PREFIX: `or` (OpenviduRecordingComponent, src/app/OpenVidu/openvidu-recording — the prefix its existing
// controls already use).
//
// Why (operator 2026-12-21): the feedback a host gives after a call (app plan
// specs/plans/2026-12-05-specialist-call-feedback.md, stored at openviduroom/<roomId>.feedback.<hostId>) had no
// screen. It now shows under each recording of the room; a room without recordings shows it under "No recordings".
//
// SEEDED WORLD (run-unique ids, removed in afterAll):
//   • openviduroom/<run>_orfb_with — closed room, a feedback map with two hosts plus one junk entry (rating 0).
//   • openviduroom/<run>_orfb_none — closed room, no feedback (NEGATIVE CONTROL).
//   • profile_data/<run>_orfb_host1 — a name for one host; host2 has none, so the APP must fall back to the id.
//
// ANTI-CIRCULARITY: seeded = the raw map (issue KEYS, numeric rating, timestamps). Asserted = what the APP made of
// it: issue LABELS ("Echo", not "echo"), the stars it lit, the junk entry dropped, the host name it looked up, and
// "No feedback for this call" for the control room. No case drives a recording (needs egress events from a real
// server), so or-feedback-row is registered in OR-ADDR1.
import { test, expect } from '@playwright/test';
import { loginAs, actors, PASSWORD, TESTRUNID } from './support/actors';
import { installAllExternalStubs } from './stubs';
import { installProdFirewall } from '../_shared/prod-firewall';
import { db } from './support/firestore-admin';

const WITH = `${TESTRUNID}_orfb_with`;
const NONE = `${TESTRUNID}_orfb_none`;
const HOST1 = `${TESTRUNID}_orfb_host1`;
const HOST2 = `${TESTRUNID}_orfb_host2`;
const TAG = { testrunid: TESTRUNID, _testdata: true };

function room(id: string, title: string, extra: Record<string, unknown> = {}) {
  return { active: false, createddate: new Date(), sessiontype: 'private', sessionid: id, roomid: id, hosts: [HOST1, HOST2],
    participantid: null, title, metadata: {}, mediaProvider: 'oci', ...TAG, ...extra };
}

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  await db().collection('profile_data').doc(HOST1).set({ name: `Feedback Host ${TESTRUNID}`, ...TAG });
  await db().collection('openviduroom').doc(WITH).set(room(WITH, `ORFB with ${TESTRUNID}`, {
    feedback: {
      [HOST1]: { rating: 2, issues: ['echo', 'video_froze'], comment: 'Line kept breaking', version: '1.0.150', at: new Date(Date.now() - 60_000) },
      [HOST2]: { rating: 5, issues: [], comment: '', version: '1.0.150', at: new Date() },
      junk: { rating: 0 },
    },
  }));
  await db().collection('openviduroom').doc(NONE).set(room(NONE, `ORFB none ${TESTRUNID}`));
});

test.afterAll(async () => {
  await Promise.all([
    db().collection('openviduroom').doc(WITH).delete(),
    db().collection('openviduroom').doc(NONE).delete(),
    db().collection('profile_data').doc(HOST1).delete(),
  ]);
});

test.describe('OpenVidu — Recordings screen shows the call feedback (real UI)', () => {
  test.beforeEach(async ({ page }) => {
    await installProdFirewall(page);
    installAllExternalStubs(page);
    await loginAs(page, actors.operatorAdmin, PASSWORD);
    await page.goto('/openvidurecordings', { waitUntil: 'domcontentloaded' });
  });

  test('OR-FB1 a room with feedback lists each host: name, stars, issues as labels, comment; junk dropped', async ({ page }) => {
    await page.getByTestId('or-select-room-3').filter({ hasText: `ORFB with ${TESTRUNID}` }).click();
    const box = page.getByTestId('or-feedback-norec');   // no egress events are seeded → the "no recordings" place
    await expect(box).toBeVisible({ timeout: 20_000 });
    const entries = box.getByTestId('or-feedback-entry');
    await expect(entries, 'OR-FB1: two valid answers, the rating-0 entry dropped').toHaveCount(2);
    // Oldest first: host1's low rating, then host2.
    await expect(entries.nth(0)).toContainText(`Feedback Host ${TESTRUNID}`);
    await expect(entries.nth(0).getByTestId('or-feedback-stars')).toHaveAttribute('aria-label', '2 of 5 stars');
    await expect(entries.nth(0).getByTestId('or-feedback-issues')).toContainText('Echo');
    await expect(entries.nth(0).getByTestId('or-feedback-issues')).toContainText('Video froze');
    await expect(entries.nth(0).getByTestId('or-feedback-comment')).toHaveText('Line kept breaking');
    // host2 has no profile_data name → the id; a high rating has no issues and no comment.
    await expect(entries.nth(1)).toContainText(HOST2);
    await expect(entries.nth(1).getByTestId('or-feedback-stars')).toHaveAttribute('aria-label', '5 of 5 stars');
    await expect(entries.nth(1).getByTestId('or-feedback-issues')).toHaveCount(0);
    await expect(box.getByTestId('or-feedback-none')).toHaveCount(0);
  });

  test('OR-FB2 NEGATIVE CONTROL: a room without feedback says so and lists nobody', async ({ page }) => {
    await page.getByTestId('or-select-room-3').filter({ hasText: `ORFB none ${TESTRUNID}` }).click();
    const box = page.getByTestId('or-feedback-norec');
    await expect(box.getByTestId('or-feedback-none')).toHaveText('No feedback for this call', { timeout: 20_000 });
    await expect(box.getByTestId('or-feedback-entry')).toHaveCount(0);
  });

  test.fixme('OR-ADDR1 feedback row under a recording addressable (needs egress events from a real recording)', async ({ page }) => {
    expect(page.getByTestId('or-feedback-row')).toBeTruthy();
  });
});
