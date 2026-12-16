// my-forms.spec.ts — /my-forms (hook prefix `mfs`), its admin settings /my-forms-config (prefix `mfc`), and the message
// of the shared form dialog (prefix `fov`).
//
// App journal: starlabs-angular specs/journals/2026-12-16-my-forms-screen.md. World: seed-my-forms.js, with controls that
// must stay OUT: another participant's newer form, a form whose template isn't ticked, one filled 30 minutes after the
// range ends, and a template marked deleted.
//
// ANTI-CIRCULARITY: the seed writes forms and (as a precondition) the setting. Which rows are listed, their order, the
// totals and the pages come from the app's own queries; the setting the admin saves is read back with the Admin SDK.
import { test, expect, Page } from '@playwright/test';
import { installProfileStubs, loginAsProfileAdmin, loginAsFormsDenied, profActors, profProfileIds, PASSWORD } from './support/profiles';
import { loginAs } from '../queue/support/actors';
import { attachConsoleGuard, assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { MFS, lastMonth, seedMyForms, setMyFormsConfig, getMyFormsConfig, removeMyForms } = require('./seed-my-forms.js');

const { ALPHA, BRAVO, GONE, DELETED } = MFS.NAME;
const TICKED = [MFS.T.ALPHA, MFS.T.BRAVO];

/** Each listed row as "<name> <day>", e.g. "MFS Alpha prof 12". */
async function listed(page: Page): Promise<string[]> {
  const names = await page.getByTestId('mfs-cell-form').allInnerTexts();
  const dates = await page.getByTestId('mfs-cell-date').allInnerTexts();
  return names.map((name, i) => `${name.trim()} ${parseInt(dates[i], 10)}`);
}
const alphas = (from: number, to: number) => Array.from({ length: from - to + 1 }, (_, i) => `${ALPHA} ${from - i}`);

async function openMyForms(page: Page): Promise<void> {
  await page.goto('/my-forms', { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('mfs-page')).toBeVisible({ timeout: 30_000 });
}

test.describe('Profiles — My Forms (own forms only, as the admin allows) and its settings', () => {
  let guard: ConsoleGuard;
  test.beforeAll(async () => { await removeMyForms(); await seedMyForms(); });
  test.afterAll(async () => { await removeMyForms(); });
  test.beforeEach(async ({ page }) => {
    guard = attachConsoleGuard(page);
    await installProfileStubs(page);
  });

  test('MFS-01 lists the participant\'s own ticked forms, newest first, a page at a time; View opens the answers', async ({ page }) => {
    await setMyFormsConfig(TICKED);
    await loginAs(page, profActors.p3, PASSWORD);
    await openMyForms(page);

    await expect(page.getByTestId('mfs-count')).toHaveText('14 forms', { timeout: 30_000 });
    await expect(page.getByTestId('mfs-row')).toHaveCount(10);
    expect(await listed(page), 'newest first; no other participant\'s form, no unticked form').toEqual([`${BRAVO} 16`, `${BRAVO} 15`, ...alphas(12, 5)]);

    await page.getByTestId('mfs-paginator').getByRole('button', { name: /next page/i }).click();
    await expect(page.getByTestId('mfs-row')).toHaveCount(4);
    expect(await listed(page), 'page 2 continues where page 1 stopped').toEqual(alphas(4, 1));

    await page.getByTestId('mfs-view').first().click();
    await expect(page.getByTestId('fov-panel-3')).toContainText(MFS.ANSWER, { timeout: 20_000 });
    await expect(page.getByTestId('fov-message')).toHaveCount(0);
    await page.getByTestId('fov-close-2').click();
    await expect(page.getByTestId('fov-panel-3')).toHaveCount(0);
    assertNoFatal(guard, 'MFS-01');
  });

  test('MFS-02 search covers every page, and the date range includes its whole last day', async ({ page }) => {
    await setMyFormsConfig(TICKED);
    await loginAs(page, profActors.p3, PASSWORD);
    await openMyForms(page);
    await expect(page.getByTestId('mfs-count')).toHaveText('14 forms', { timeout: 30_000 });

    await page.getByTestId('mfs-search').fill('mfs alpha');
    await expect(page.getByTestId('mfs-count'), 'counts matches beyond the open page').toHaveText('12 forms');
    expect(await listed(page)).toEqual(alphas(12, 3));
    await page.getByTestId('mfs-search').fill('no such form');
    await expect(page.getByTestId('mfs-empty')).toHaveText('No forms match your search or dates.');
    await page.getByTestId('mfs-clear').click();
    await expect(page.getByTestId('mfs-count')).toHaveText('14 forms');
    await expect(page.getByTestId('mfs-clear')).toHaveCount(0);

    // 10th to 15th of last month: the 15th 18:30 is in, the 16th 00:30 is out.
    const day = (n: number) => page.locator('.mat-calendar-body-cell').filter({ hasText: new RegExp(`^\\s*${n}\\s*$`) });
    const shown = (n: number) => [n, lastMonth(n).getMonth() + 1].map((v) => String(v).padStart(2, '0')).join('/') + `/${lastMonth(n).getFullYear()}`;
    await expect(page.getByTestId('mfs-date-range')).toBeVisible();
    await page.getByTestId('mfs-date-toggle').locator('button').click();
    await page.locator('.mat-calendar-previous-button').click();
    await day(10).click();
    await day(15).click();
    await expect(page.getByTestId('mfs-date-start')).toHaveValue(shown(10));
    await expect(page.getByTestId('mfs-date-end')).toHaveValue(shown(15));
    await expect(page.getByTestId('mfs-count')).toHaveText('4 forms');
    expect(await listed(page)).toEqual([`${BRAVO} 15`, ...alphas(12, 10)]);
    assertNoFatal(guard, 'MFS-02');
  });

  test('MFC-01 nothing saved shows no forms; each save reaches an open My Forms at once; ticks survive All forms', async ({ page, browser }) => {
    await setMyFormsConfig(null);
    const theirs = await browser.newContext();
    const participant = await theirs.newPage();
    try {
      await installProfileStubs(participant);
      await loginAs(participant, profActors.p3, PASSWORD);
      await openMyForms(participant);
      await expect(participant.getByTestId('mfs-empty'), 'nothing saved = nothing shown').toHaveText('No forms to show yet.', { timeout: 30_000 });

      await loginAsProfileAdmin(page);
      await page.goto('/my-forms-config', { waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('mfc-page')).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId('mfc-never-saved')).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId('mfc-mode-selected').locator('input')).toBeChecked();
      await expect(page.getByTestId('mfc-status')).toHaveText(/No form is selected/);

      const row = (name: string) => page.getByTestId('mfc-row').filter({ hasText: name });
      await page.getByTestId('mfc-search').fill(DELETED);
      await expect(page.getByTestId('mfc-empty'), 'a deleted template is not offered').toBeVisible();
      await page.getByTestId('mfc-search').fill('MFS ');
      await expect(row(BRAVO)).toHaveCount(1);
      await row(ALPHA).getByTestId('mfc-toggle').getByRole('switch').click();
      await expect(page.getByTestId('mfc-count')).toHaveText(/^1 of \d+ selected$/);
      await expect(page.getByTestId('mfc-status')).toHaveText('Changes not saved');
      await page.getByTestId('mfc-search').fill('');
      await page.getByTestId('mfc-selected-only').getByRole('switch').click();
      await expect(page.getByTestId('mfc-row'), 'Selected only leaves just the ticked one').toHaveCount(1);
      await expect(row(ALPHA)).toHaveCount(1);

      await page.getByTestId('mfc-save').click();
      await expect(page.getByTestId('mfc-status')).toHaveText(/^\s*Last saved/);
      await expect(page.getByTestId('mfc-never-saved')).toHaveCount(0);
      await expect(page.getByTestId('mfc-save'), 'nothing left to save').toBeDisabled();
      expect(await getMyFormsConfig()).toMatchObject({ showall: false, formids: [MFS.T.ALPHA], lastupdatedby: profProfileIds.admin });
      await expect(participant.getByTestId('mfs-count'), 'without a reload').toHaveText('12 forms');

      await page.getByTestId('mfc-mode-all').locator('input').click();
      await expect(page.getByTestId('mfc-list')).toHaveCount(0);
      await page.getByTestId('mfc-save').click();
      await expect(participant.getByTestId('mfs-count')).toHaveText('15 forms');
      expect(await getMyFormsConfig(), 'the tick is kept while All forms is on').toMatchObject({ showall: true, formids: [MFS.T.ALPHA] });

      // Under All forms the newest is the one whose template no longer exists.
      await expect(participant.getByTestId('mfs-cell-form').first()).toHaveText(GONE);
      await participant.getByTestId('mfs-view').first().click();
      await expect(participant.getByTestId('fov-message')).toHaveText('This form can no longer be displayed.', { timeout: 20_000 });
      assertNoFatal(guard, 'MFC-01');
    } finally {
      await theirs.close();
    }
  });

  // The emulator rules refuse this user's firestore-forms reads (see VPF-F03), so the error is a real server refusal.
  test('MFS-03 a refused read shows the error with Try again, not an empty list', async ({ page }) => {
    await setMyFormsConfig('all');
    await loginAsFormsDenied(page);
    await openMyForms(page);
    await expect(page.getByTestId('mfs-error')).toContainText('Could not load your forms', { timeout: 30_000 });
    await expect(page.getByTestId('mfs-table')).toBeHidden();
    await page.getByTestId('mfs-retry').click();
    await expect(page.getByTestId('mfs-error'), 'still refused, so the error comes back').toContainText('Could not load your forms', { timeout: 30_000 });
  });

  // Registered, not driven: the progress bars live only for one read, and the emulator can't refuse the settings page's
  // reads (its rules only refuse the forms database). `mfc-mode` is the wrapper of the two options MFC-01 uses.
  test.fixme('MFS-ADDR1 transient and refused-read hooks addressable (deferred behavioral)', async ({ page }) => {
    await page.goto('/my-forms-config', { waitUntil: 'domcontentloaded' });
    expect(page.getByTestId('mfs-loading')).toBeTruthy();
    expect(page.getByTestId('mfc-loading')).toBeTruthy();
    expect(page.getByTestId('mfc-error')).toBeTruthy();
    expect(page.getByTestId('mfc-retry')).toBeTruthy();
    expect(page.getByTestId('mfc-mode')).toBeTruthy();
  });
});
