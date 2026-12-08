// se-waiting.spec.ts — /participant_videos_mapping "Waiting for Live Event": Scope Enhancement recordings
// that the Zoom→Dropbox server could not yet turn into Participant Videos, and the button that does it.
//
// Reference: starlabs-angular specs/journals/2026-12-09-se-recording-to-participant-videos.md
//            + specs/plans/2026-12-09-se-recording-to-participant-videos.md (logic: se-waiting.ts).
//
// Hook prefix: emn (evolution-mapping-new — the same component as evolutionmapping-addressable.spec.ts).
//   emn-se-waiting-card-90   summary card that opens the panel
//   emn-close-se-waiting-91  the overlay backdrop (click outside the panel closes)
//   emn-se-waiting-panel-92  the panel (a click inside must NOT close)
//   emn-close-se-waiting-93  the panel's X
//   emn-se-update-unmapped-94 / emn-se-cancel-update-95 / emn-se-confirm-update-96  update → confirm
//
// SEEDED WORLD (support/se-world.js, rewritten by resetSeWaiting before the run): two queues — one whose
// Live Event is set (name seeded with surrounding spaces), one with none — and five unmapped backups:
// READY and ALREADY (complete + link, Live Event set; ALREADY's video exists with a sentinel title), and
// three NEGATIVE CONTROLS that must never become videos: PROC (upload not complete), NOLINK (no video
// link), WAIT (its queue has no Live Event).
//
// ANTI-CIRCULARITY: the seed only provides raw backups, queues and the event. The per-queue split, the
// trimmed Live Event name and every participant-video field are computed and written by the app; the
// oracles read Firestore through the Admin SDK. The table is narrowed to this run's two queue rows, so
// other runs' unmapped backups on a shared project cannot move the asserted numbers.
import { test, expect, Page, Locator } from '@playwright/test';
import { evoProfileIds, installEvomapStubs, loginAsEvoAdmin, PVM_LASTVIDEO_INDEX_ERR, resetSeWaiting, seIds, seVideoId } from './support/evomap';
import { attachConsoleGuard, assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';
import { getDoc, pollUntil } from '../queue/support/firestore-admin';

const S = seIds;

test.describe.configure({ mode: 'serial' });

let guard: ConsoleGuard;

async function openPanel(page: Page): Promise<Locator> {
  await loginAsEvoAdmin(page);
  await page.goto('/participant_videos_mapping', { waitUntil: 'domcontentloaded' });
  await expect(page).toHaveURL(/participant_videos_mapping/, { timeout: 30_000 });
  const card = page.getByTestId('emn-se-waiting-card-90');
  await expect(card, 'the "Waiting for Live Event" card renders').toBeVisible({ timeout: 30_000 });
  await expect(card).toContainText('Waiting for Live Event');
  await card.click();
  const panel = page.getByTestId('emn-se-waiting-panel-92');
  await expect(panel).toBeVisible({ timeout: 20_000 });
  await expect(queueRow(panel, S.QNAME_LIVE), 'this run\'s queue row loads').toBeVisible({ timeout: 30_000 });
  return panel;
}

function queueRow(panel: Locator, queueName: string): Locator {
  return panel.locator('tbody tr', { hasText: queueName });
}

/** [queue, live event, ready, waiting, not complete, no link] as rendered. */
async function rowCells(row: Locator): Promise<string[]> {
  return (await row.locator('td').allInnerTexts()).map((t) => t.trim());
}

test.beforeAll(async () => { await resetSeWaiting(); });

test.beforeEach(async ({ page }) => {
  guard = attachConsoleGuard(page);
  await installEvomapStubs(page);
});
test.afterEach(() => assertNoFatal(guard, 'se-waiting: no fatal console errors (last-video index aux query excepted)', [PVM_LASTVIDEO_INDEX_ERR]));

test.describe('EvolutionMapping — participant_videos_mapping SE waiting panel (per-queue split, update writes videos)', () => {
  test('EMN-SE-01 the panel splits each queue\'s unmapped recordings into ready / waiting / not complete / no link', async ({ page }) => {
    const panel = await openPanel(page);

    expect(await rowCells(queueRow(panel, S.QNAME_LIVE)), 'Live-Event queue: READY+ALREADY ready, PROC not complete, NOLINK no link; event name trimmed')
      .toEqual([S.QNAME_LIVE, S.EVENT_NAME, '2', '0', '1', '1']);
    expect(await rowCells(queueRow(panel, S.QNAME_NOLIVE)), 'queue without a Live Event: WAIT is waiting, nothing ready')
      .toEqual([S.QNAME_NOLIVE, 'Not set', '0', '1', '0', '0']);

    // A click inside the panel keeps it open; the X closes it.
    await panel.locator('.se-waiting-help').click();
    await expect(panel).toBeVisible();
    await page.getByTestId('emn-close-se-waiting-93').click();
    await expect(panel).toHaveCount(0);

    // Reopen; a click on the backdrop (outside the panel) closes it. Bottom-left corner: the app's
    // toolbar sits over the backdrop's top edge.
    await page.getByTestId('emn-se-waiting-card-90').click();
    await expect(panel).toBeVisible({ timeout: 20_000 });
    const backdrop = page.getByTestId('emn-close-se-waiting-91');
    const box = (await backdrop.boundingBox())!;
    await backdrop.click({ position: { x: 5, y: box.height - 5 } });
    await expect(panel).toHaveCount(0);
  });

  test('EMN-SE-02 Cancel on the confirm step writes nothing', async ({ page }) => {
    const panel = await openPanel(page);
    await page.getByTestId('emn-se-update-unmapped-94').click();
    await expect(panel.locator('.se-confirm-text')).toContainText('Add');
    await page.getByTestId('emn-se-cancel-update-95').click();
    await expect(page.getByTestId('emn-se-update-unmapped-94'), 'back to the Update button').toBeVisible();

    expect(await getDoc('participant videos', seVideoId(S.B_READY)), 'EMN-SE-02: no video created').toBeNull();
    expect((await getDoc('zoom recordings backup', S.B_READY))?.liveEventMapped, 'EMN-SE-02: backup still unmapped').toBe(false);
  });

  test('EMN-SE-03 Yes adds the ready recordings as Event videos and flags their backups; the rest stay unmapped', async ({ page }) => {
    const panel = await openPanel(page);
    await page.getByTestId('emn-se-update-unmapped-94').click();
    await page.getByTestId('emn-se-confirm-update-96').click();
    await expect(panel.locator('.se-waiting-result')).toContainText('video(s) added to Participant Videos', { timeout: 60_000 });

    // READY → a new participant video in the server's shape.
    const video = await pollUntil(() => getDoc('participant videos', seVideoId(S.B_READY)), (d) => !!d, { label: 'se_ READY video' });
    expect(video!.profileid).toBe(S.P_READY);
    expect(video!.title, 'title = the queue\'s Live Event name, trimmed').toBe(S.EVENT_NAME);
    expect(video!.type).toBe('Event');
    expect((video!.eventref as any)?.path).toBe(`event collection/${S.EVT_SE}`);
    expect(video!.videourl).toBe(S.URL_READY);
    expect((video!.recordeddate as any)?.toMillis(), 'recorded date = the recording start').toBe(S.START_MS);
    expect(video!.uploadedby, 'uploadedby = the signed-in admin\'s PROFILE id').toBe(evoProfileIds.admin);
    expect(video!.delete).toBe(false);
    expect(video!.backupDocId).toBe(S.B_READY);

    const ready = await getDoc('zoom recordings backup', S.B_READY);
    expect(ready!.liveEventMapped).toBe(true);
    expect(ready!.participantVideoId).toBe(seVideoId(S.B_READY));
    expect(ready!.liveEventId).toBe(S.EVT_SE);
    expect(ready!.liveEventMappedBy).toBe(evoProfileIds.admin);

    // ALREADY → backup flagged, existing video left as it was.
    expect((await getDoc('zoom recordings backup', S.B_ALREADY))!.liveEventMapped).toBe(true);
    expect((await getDoc('participant videos', seVideoId(S.B_ALREADY)))!.title, 'existing video not overwritten').toBe(S.ALREADY_TITLE);

    // Negative controls: never mapped, no video.
    for (const b of [S.B_PROC, S.B_NOLINK, S.B_WAIT]) {
      expect((await getDoc('zoom recordings backup', b))!.liveEventMapped, `${b} stays unmapped`).toBe(false);
      expect(await getDoc('participant videos', seVideoId(b)), `${b} gets no video`).toBeNull();
    }

    // The panel reloads: the Live-Event queue has nothing ready left.
    await expect.poll(async () => rowCells(queueRow(panel, S.QNAME_LIVE)), { timeout: 30_000 })
      .toEqual([S.QNAME_LIVE, S.EVENT_NAME, '0', '0', '1', '1']);
  });
});
