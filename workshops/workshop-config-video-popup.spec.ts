// workshop-config-video-popup.spec.ts — the popup of a VIDEO activity in the workshop editor (starlabs-angular,
// Challenges tab, operator ask 2026-12-16: "the same for the video type"). Same fields and stored keys as the Zoom call
// popup (workshop-config-call-popup.spec.ts), texts only: no WhatsApp / email.
//
//   WVP-01  End to end. Show popup starts OFF with no popup fields, and only a video has it (NEGATIVE CONTROLS: an audio
//           and an offer activity). ON with no "Popup at" second blocks the save, names the set and the activity, and
//           flags the field and the activity; the second shows as a clock (95 → 1:35). Save writes EXACTLY
//           showpopup: true, showpopupat: 95, popup { title, description, buttonname, link (trimmed) } on that video.
//           NEGATIVE CONTROLS: the other video, switched on and off again, and every other activity and set save none of
//           the three keys. Reload → every value comes back.
//   WVP-02  A stored popup opens as stored without marking the page edited. Switched off, its fields go and the save keeps
//           the data with showpopup: false; the second video's own popup is untouched.
//   WVP-03  Changing the video's type asks first ("Keep" leaves the popup alone); "Change type" to Audio and back to Video
//           gives an empty, switched-off popup, and the save has none of the three keys. A video with a blocking popup
//           inside a set that is then made a Zoom call no longer blocks (its activities are hidden there).
//
// Recon (starlabs-angular, working tree): src/app/New-Workshop/workshop-configurationv2/challenges/
//   workshop-challengesv2.component.ts — popupTexts / videoPopupProblem / activityProblemIn / videoPopupForSave;
//   .html — the Popup block inside *ngSwitchCase="'video'".
//
// THE WORLD (seeded per test, removed after; emulator only): workshopconfiguration/<run>_W_wvp (inactive,
//   triggerFunction false): set 1 Activity set C0 with [audio, video A, video B, offer]. 'stored' gives both videos a popup.
//
// Hooks — prefix wc1 (workshop-challengesv2.component.html), one component. New with this change, so the hub-ahead guard
// skips this file on app branches without them: wc1-video-popup-show, wc1-video-popup-at, wc1-video-popup-button,
//   wc1-video-popup-title, wc1-video-popup-link, wc1-video-popup-description.
// Reused: wc1-set-set-type-13, wc1-set-set-type-14, wc1-toggle-set-10, wc1-toggle-act-25, wc1-toggle-popover-28, wc1-change-activity-type-29,
//   wc1-save-challenges-page-61, wc1-button-64, wc1-button-65, wc1-answer-confirm-67, wc1-answer-confirm-68.
import { test, expect, Page, Locator } from '@playwright/test';
import { installWshopStubs, loginAsWshopAdmin } from './support/wshop';
import { attachConsoleGuard, assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';
import { db, getDoc } from '../queue/support/firestore-admin';

const RUN = process.env.WSHOP_RUNID || 'wshop';
const W = `${RUN}_W_wvp`;
const C0 = `${RUN}_wvp_c0`;
const AUDIO = `${RUN}_wvp_audio`;
const VIDEO_A = `${RUN}_wvp_video_a`;
const VIDEO_B = `${RUN}_wvp_video_b`;
const OFFER = `${RUN}_wvp_offer`;
const HEAD = `WVP Day ${RUN}`;
const KEYS = ['showpopup', 'showpopupat', 'popup'];

const STORED_A = { showpopup: true, showpopupat: 3690, popup: {
  title: `WVP Stored ${RUN}`, description: 'Stored description', buttonname: 'Watch now', link: 'https://example.com/wvp-stored' } };
const STORED_B = { showpopup: true, showpopupat: 0, popup: {
  title: `WVP Other ${RUN}`, description: '', buttonname: 'Open', link: 'https://example.com/wvp-other' } };

const isOn = /(^|\s)on(\s|$)/;
const isError = /(^|\s)error(\s|$)/;

async function seedWorld(stored: boolean): Promise<void> {
  const now = new Date();
  await (db() as any).collection('workshopconfiguration').doc(W).set({
    docid: W, active: false, webactive: false, workshoptype: 'liveworkshop', workshopcompleted: false,
    triggerFunction: false, created: now, testrunid: RUN, _testdata: true,
    detailpage: { type: 'workshop', title: `WVP Workshop ${RUN}`, description: '<p>Seeded for WVP.</p>',
      registrationStartDate: now, registrationEndDate: now, workshopStartDate: now, workshopEndDate: now },
    challenges: [
      { type: 'challenge', challengeid: C0, heading: HEAD, subheading: 'Day', challenges: [
        { type: 'audio', challengeid: AUDIO, name: `WVP Audio ${RUN}`, description: '' },
        { type: 'video', challengeid: VIDEO_A, name: `WVP Video A ${RUN}`, description: '', ...(stored ? STORED_A : {}) },
        { type: 'video', challengeid: VIDEO_B, name: `WVP Video B ${RUN}`, description: '', ...(stored ? STORED_B : {}) },
        { type: 'offer', challengeid: OFFER, name: `WVP Offer ${RUN}`, description: '', rewardhead: 'Reward',
          rewarddescription: 'Seeded reward', rewardlink: 'https://example.com/wvp-reward' },
      ] },
    ],
  });
}

async function openEditor(page: Page): Promise<Locator> {
  await page.goto(`/workshopconfig/${W}`, { waitUntil: 'domcontentloaded' });
  const tab = page.locator('.tabs .tab', { hasText: 'Challenges' });
  await expect(tab, 'the Challenges tab renders for someone who can edit').toBeVisible({ timeout: 60_000 });
  await tab.click();
  const set = page.locator(`section[id="set-${C0}"]`);
  await expect(set.getByTestId('wc1-toggle-set-10'), 'the seeded curriculum loaded').toContainText(HEAD, { timeout: 30_000 });
  await set.getByTestId('wc1-toggle-set-10').click();
  await expect(set.locator('.sec-body'), 'the set opens').toBeVisible();
  return set;
}

async function openAct(set: Locator, id: string): Promise<Locator> {
  const box = set.locator(`[data-activity-id="${id}"]`);
  await box.getByTestId('wc1-toggle-act-25').click();
  await expect(box.locator('.act-body'), `activity ${id} opens`).toBeVisible();
  return box;
}

async function saveCurriculum(page: Page, label: string): Promise<void> {
  const save = page.getByTestId('wc1-save-challenges-page-61');
  await expect(save, `${label}: the curriculum is saveable`).toBeVisible({ timeout: 15_000 });
  await save.click();
  await expect(page.getByTestId('wc1-button-65'), `${label}: saved`).toBeVisible({ timeout: 30_000 });
}

async function expectBlocked(page: Page, reason: string, label: string): Promise<void> {
  await expect(page.locator('.savebar .pill-err', { hasText: reason }), `${label}: the save bar says why`).toBeVisible();
  await expect(page.getByTestId('wc1-button-64'), `${label}: Save is disabled`).toBeDisabled();
}

async function savedSet(): Promise<any> {
  const d = (await getDoc('workshopconfiguration', W)) as any;
  return (d?.challenges || []).find((s: any) => s.challengeid === C0);
}
function actOf(set: any, id: string): any { return (set?.challenges || []).find((a: any) => a.challengeid === id); }
function popupOf(act: any): any { return { showpopup: act?.showpopup, showpopupat: act?.showpopupat, popup: act?.popup }; }
function expectNoPopup(obj: any, label: string): void {
  expect(obj, `${label}: present in the saved curriculum`).toBeTruthy();
  for (const k of KEYS) expect(Object.prototype.hasOwnProperty.call(obj, k), `${label}: no "${k}"`).toBe(false);
}

async function pickType(act: Locator, name: string): Promise<void> {
  await act.getByTestId('wc1-toggle-popover-28').click();
  await act.getByTestId('wc1-change-activity-type-29').filter({ hasText: new RegExp(`^\\s*${name}\\s*$`) }).click();
}

test.describe('Workshop editor — video activity popup', () => {
  let guard: ConsoleGuard | null = null;

  test.beforeEach(async ({ page }) => {
    test.skip(!process.env.FIRESTORE_EMULATOR_HOST, 'emulator only: writes its own workshop');
    guard = attachConsoleGuard(page);
    page.on('dialog', (d) => { void (d.type() === 'beforeunload' ? d.accept() : d.dismiss()); });
    await installWshopStubs(page);
  });

  test.afterEach(async () => {
    if (!guard) return;
    await (db() as any).collection('workshopconfiguration').doc(W).delete().catch(() => undefined);
    assertNoFatal(guard, 'workshop editor video popup: no fatal console errors / pageerrors');
    guard = null;
  });

  test('WVP-01 a video popup: needs a second, saves exactly its fields on that video only, back after reload', async ({ page }) => {
    test.setTimeout(240_000);
    await seedWorld(false);
    const P = { title: `Keep going ${RUN}`, description: 'You are halfway through.\nBook your next session.', button: 'Book now', link: 'https://example.com/wvp-book' };

    await loginAsWshopAdmin(page);
    const set = await openEditor(page);

    for (const id of [AUDIO, OFFER]) {
      const other = await openAct(set, id);
      await expect(other.getByTestId('wc1-video-popup-show'), `WVP-01: NEGATIVE — no popup on ${id}`).toHaveCount(0);
    }

    // video B: on and off again
    const b = await openAct(set, VIDEO_B);
    await b.getByTestId('wc1-video-popup-show').click();
    await expectBlocked(page, 'Set 1 activity 3 popup: "Popup at" is empty', 'WVP-01 (B on, no second)');
    await b.getByTestId('wc1-video-popup-show').click();
    await expect(b.getByTestId('wc1-video-popup-show')).not.toHaveClass(isOn);
    await expect(b.getByTestId('wc1-video-popup-title'), 'WVP-01: off again hides the fields').toHaveCount(0);

    // video A: the popup itself
    const a = await openAct(set, VIDEO_A);
    await expect(a.getByTestId('wc1-video-popup-show'), 'WVP-01: starts off').not.toHaveClass(isOn);
    await expect(a.getByTestId('wc1-video-popup-at'), 'WVP-01: no fields while off').toHaveCount(0);
    await a.getByTestId('wc1-video-popup-show').click();
    await expect(a.getByTestId('wc1-video-popup-show')).toHaveClass(isOn);
    await expectBlocked(page, 'Set 1 activity 2 popup: "Popup at" is empty', 'WVP-01 (A on, no second)');
    await expect(a.getByTestId('wc1-video-popup-at').locator('..'), 'WVP-01: the empty second is flagged').toHaveClass(isError);
    await expect(a.locator('.act-head .dot-err'), 'WVP-01: so is the activity').toHaveAttribute('title', '"Popup at" is empty');
    await a.getByTestId('wc1-video-popup-at').fill('95');
    await expect(a.locator('.clock'), 'WVP-01: the second as a clock').toHaveText('1:35');
    await expect(a.locator('.act-head .dot-err'), 'WVP-01: no longer flagged').toHaveCount(0);
    await a.getByTestId('wc1-video-popup-button').fill(P.button);
    await a.getByTestId('wc1-video-popup-title').fill(P.title);
    await a.getByTestId('wc1-video-popup-link').fill(`  ${P.link}  `);
    await a.getByTestId('wc1-video-popup-description').fill(P.description);
    if (process.env.EKD_SHOTS_DIR) await a.screenshot({ path: `${process.env.EKD_SHOTS_DIR}/wvp-video-popup.png` });
    await saveCurriculum(page, 'WVP-01');

    const saved = await savedSet();
    expect(popupOf(actOf(saved, VIDEO_A)), 'WVP-01: the three keys, exactly').toEqual({
      showpopup: true, showpopupat: 95, popup: { title: P.title, description: P.description, buttonname: P.button, link: P.link },
    });
    for (const id of [AUDIO, VIDEO_B, OFFER]) expectNoPopup(actOf(saved, id), `WVP-01 NEGATIVE (${id})`);
    expectNoPopup(saved, 'WVP-01 NEGATIVE (the set)');

    const again = await openEditor(page);
    const a2 = await openAct(again, VIDEO_A);
    await expect(a2.getByTestId('wc1-video-popup-show'), 'WVP-01 reload: on').toHaveClass(isOn);
    await expect(a2.getByTestId('wc1-video-popup-at')).toHaveValue('95');
    await expect(a2.getByTestId('wc1-video-popup-button')).toHaveValue(P.button);
    await expect(a2.getByTestId('wc1-video-popup-title')).toHaveValue(P.title);
    await expect(a2.getByTestId('wc1-video-popup-link'), 'WVP-01 reload: the trimmed link').toHaveValue(P.link);
    await expect(a2.getByTestId('wc1-video-popup-description')).toHaveValue(P.description);
  });

  test('WVP-02 a stored video popup opens untouched; switched off it keeps its data', async ({ page }) => {
    test.setTimeout(180_000);
    await seedWorld(true);
    await loginAsWshopAdmin(page);
    const set = await openEditor(page);
    const a = await openAct(set, VIDEO_A);
    await expect(a.getByTestId('wc1-video-popup-at')).toHaveValue('3690');
    await expect(a.locator('.clock')).toHaveText('1:01:30');
    await expect(a.getByTestId('wc1-video-popup-title')).toHaveValue(STORED_A.popup.title);
    await expect(page.getByTestId('wc1-save-challenges-page-61'), 'WVP-02: opening edits nothing').toHaveCount(0);

    await a.getByTestId('wc1-video-popup-show').click();
    await expect(a.getByTestId('wc1-video-popup-title'), 'WVP-02: off hides the fields').toHaveCount(0);
    await saveCurriculum(page, 'WVP-02');
    const saved = await savedSet();
    expect(popupOf(actOf(saved, VIDEO_A)), 'WVP-02: off keeps the data').toEqual({ ...STORED_A, showpopup: false });
    expect(popupOf(actOf(saved, VIDEO_B)), 'WVP-02: NEGATIVE — the other video, second 0 included').toEqual(STORED_B);
  });

  test('WVP-03 a type change empties the video popup, after asking; a hidden one never blocks', async ({ page }) => {
    test.setTimeout(180_000);
    await seedWorld(true);
    await loginAsWshopAdmin(page);
    const set = await openEditor(page);
    const a = await openAct(set, VIDEO_A);

    await pickType(a, 'Audio');
    await page.getByTestId('wc1-answer-confirm-67').click();
    await expect(a.getByTestId('wc1-video-popup-title'), 'WVP-03: Keep leaves the popup alone').toHaveValue(STORED_A.popup.title);

    await pickType(a, 'Audio');
    await page.getByTestId('wc1-answer-confirm-68').click();
    await expect(a.getByTestId('wc1-video-popup-show'), 'WVP-03: an audio has no popup').toHaveCount(0);
    await pickType(a, 'Video');
    await expect(a.getByTestId('wc1-video-popup-show'), 'WVP-03: back to Video, off').not.toHaveClass(isOn);
    await a.getByTestId('wc1-video-popup-show').click();
    for (const field of [a.getByTestId('wc1-video-popup-at'), a.getByTestId('wc1-video-popup-title'), a.getByTestId('wc1-video-popup-button'),
      a.getByTestId('wc1-video-popup-link'), a.getByTestId('wc1-video-popup-description')]) {
      await expect(field, 'WVP-03: and empty').toHaveValue('');
    }

    // on with no second blocks here, but not while the set is a Zoom call
    await expectBlocked(page, 'Set 1 activity 2 popup: "Popup at" is empty', 'WVP-03 (on, no second)');
    await set.getByTestId('wc1-set-set-type-14').click();
    await expect(page.getByTestId('wc1-save-challenges-page-61'), 'WVP-03: hidden activities do not block').toBeVisible();
    await set.getByTestId('wc1-set-set-type-13').click();
    await expectBlocked(page, 'Set 1 activity 2 popup: "Popup at" is empty', 'WVP-03 (Activity set again)');

    await a.getByTestId('wc1-video-popup-show').click();
    await saveCurriculum(page, 'WVP-03');
    const saved = await savedSet();
    expect(actOf(saved, VIDEO_A)?.type).toBe('video');
    expectNoPopup(actOf(saved, VIDEO_A), 'WVP-03 (emptied)');
    expect(popupOf(actOf(saved, VIDEO_B)), 'WVP-03: NEGATIVE — the other video keeps its popup').toEqual(STORED_B);
  });
});
