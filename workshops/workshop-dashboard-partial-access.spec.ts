// workshop-dashboard-partial-access.spec.ts — the shared "Partial dashboard access" list (operator 2026-12-01).
//
// THE RULE UNDER TEST (starlabs-angular workshop-access.model.ts → WorkshopAccess):
//   Someone on `static meta data/Workshop Admin`.workshopdashboardpartial opens EVERY workshop dashboard, but can only
//   Export, see Participant progress, All Assignments, All Forms and All VideoAsk — never Send communication, Q & A,
//   Diagnose, Enroll or Clear. Full access wins: a full admin is never offered on the partial list, and picking a
//   partial person into Full moves them off it.
//
//   WPA-01  Settings: the Partial picker leaves full admins out; picking a partial person into Full moves them; Save
//           Access writes workshopdashboardpartial and leaves the full list alone
//   WPA-02  Dashboard: off every list → no access; on the partial list → the dashboard opens with only the five
//           read-and-export actions, labelled Limited access
//
// Hooks — one prefix per component:
//   `ws-access-*`   workshop-settingsv2.component.html. New: ws-access-partial-picker, ws-access-partial-remove,
//                   ws-access-partial-option, ws-access-partial-done, ws-access-partial-help. Reused: ws-access-section,
//                   ws-access-state, ws-access-admins-picker, ws-access-admins-option, ws-access-admins-done,
//                   ws-access-admins-remove, ws-access-save.
//   `wd-*`/`wdash-*` workshop-dashboard.component.html. Reused: wdash-no-access, wdash-access-notice,
//                   wd-export-participants-to-csv-35, wdash-comm-open-btn, wd-open-qadialog-2, wd-open-diagnose-dialog-3,
//                   wd-manualenroll-5, wd-open-clear-dialog-4.
// The ws-access-partial-* hooks are newer than many app branches, so the hub-ahead guard skips this FILE there.
//
// THE WORLD (seed-workshops.js): admin and mover are on the full list; limited is on no shared list and holds grants
// only on W_DASH, so W_ACTIVE is a dashboard limited can open ONLY through the partial list. Every write is undone in a
// finally (resetWorkshopAdminLists / resetDashboardAccess).
import { test, expect, Page } from '@playwright/test';
import {
  wsIds, wsMetaNames, wsProfileIds, installWshopStubs, loginAsWshopAdmin, loginAsWshopLimited, alignWorkshopMetadataNames,
  workshopAdminLists, resetWorkshopAdminLists, resetDashboardAccess, setWorkshopPartialList,
} from './support/wshop';
import { attachConsoleGuard, assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';
import { pollUntil } from '../queue/support/firestore-admin';

const LIMITED = wsMetaNames.limited;
const CHARLIE = wsMetaNames.p2;
const ADMIN = wsMetaNames.admin;

async function openDashboard(page: Page, workshopId: string): Promise<void> {
  await page.goto(`/workshop_dashboard/${workshopId}`, { waitUntil: 'domcontentloaded' });
  await expect(page).toHaveURL(new RegExp(`workshop_dashboard/${workshopId}`), { timeout: 30_000 });
}

async function openDashboardAccessSection(page: Page): Promise<void> {
  await page.goto(`/workshopconfig/${wsIds.W_DASH}`, { waitUntil: 'domcontentloaded' });
  const settingsTab = page.locator('.tabs .tab', { hasText: 'Settings' });
  await expect(settingsTab, 'the Settings tab must render for someone who can edit').toBeVisible({ timeout: 30_000 });
  await settingsTab.click();
  const head = page.getByTestId('ws-access-section');
  await expect(head, 'the Dashboard Access section header must render').toBeVisible({ timeout: 30_000 });
  if (!(await page.getByTestId('ws-access-state').isVisible().catch(() => false))) await head.click();
  await expect(page.getByTestId('ws-access-state'), 'the section must finish loading its people').toBeVisible({ timeout: 60_000 });
}

async function searchPopover(page: Page, text: string): Promise<void> {
  const search = page.locator('.pop input.txt').first();
  await expect(search).toBeVisible({ timeout: 15_000 });
  await search.fill(text);
}

test.describe('Workshop dashboard — Partial dashboard access', () => {
  let guard: ConsoleGuard;
  test.beforeEach(async ({ page }) => {
    guard = attachConsoleGuard(page);
    await installWshopStubs(page);
    await alignWorkshopMetadataNames();
  });
  test.afterEach(() => assertNoFatal(guard, 'partial access: no fatal console errors / pageerrors'));

  test('WPA-01 settings: full admins are not offered; a pick into Full moves them; Save writes the partial list', async ({ page }) => {
    const before = await workshopAdminLists();
    expect(before.dashboardAdmins.sort(), 'WPA-01 precondition: admin and mover have full access')
      .toEqual([wsProfileIds.admin, wsProfileIds.mover].sort());
    expect(before.partialDashboard, 'WPA-01 precondition: nobody is partial').toEqual([]);
    try {
      await loginAsWshopAdmin(page);
      await openDashboardAccessSection(page);
      await expect(page.getByTestId('ws-access-partial-help'), 'WPA-01: what partial gives')
        .toContainText('only Export, Participant progress, All Assignments, All Forms and All VideoAsk');

      // A full admin is not offered on the partial list.
      await page.getByTestId('ws-access-partial-picker').click();
      await searchPopover(page, ADMIN);
      await expect(page.getByTestId('ws-access-partial-option').filter({ hasText: ADMIN }), 'WPA-01: a full admin is not offered').toHaveCount(0);
      await searchPopover(page, LIMITED);
      const opt = page.getByTestId('ws-access-partial-option').filter({ hasText: LIMITED }).first();
      await expect(opt, 'WPA-01: someone without full access is offered').toBeVisible({ timeout: 15_000 });
      await opt.click();
      await page.getByTestId('ws-access-partial-done').click();
      const partialChip = (name: string) => page.getByTestId('ws-access-partial-picker').locator('.chip', { hasText: name });
      await expect(partialChip(LIMITED), 'WPA-01: picked into Partial').toBeVisible();

      // Picking the same person into Full moves them off Partial.
      await page.getByTestId('ws-access-admins-picker').click();
      await searchPopover(page, LIMITED);
      await page.getByTestId('ws-access-admins-option').filter({ hasText: LIMITED }).first().click();
      await page.getByTestId('ws-access-admins-done').click();
      const fullChip = page.getByTestId('ws-access-admins-picker').locator('.chip', { hasText: LIMITED });
      await expect(fullChip, 'WPA-01: now under Full').toBeVisible();
      await expect(partialChip(LIMITED), 'WPA-01: ...and off Partial').toHaveCount(0);

      // Undo that, put Charlie on Partial instead, and save.
      await fullChip.getByTestId('ws-access-admins-remove').click();
      await expect(fullChip).toHaveCount(0);
      await page.getByTestId('ws-access-partial-picker').click();
      await searchPopover(page, CHARLIE);
      await page.getByTestId('ws-access-partial-option').filter({ hasText: CHARLIE }).first().click();
      await page.getByTestId('ws-access-partial-done').click();
      await expect(partialChip(CHARLIE)).toBeVisible();
      await page.getByTestId('ws-access-partial-picker').locator('.chip', { hasText: CHARLIE })
        .getByTestId('ws-access-partial-remove').waitFor({ state: 'visible' });
      await page.getByTestId('ws-access-save').click();

      const after = await pollUntil(workshopAdminLists, l => l.partialDashboard.length === 1,
        { label: 'WPA-01: the partial list is saved', timeoutMs: 30_000 });
      expect(after.partialDashboard, 'WPA-01: exactly Charlie').toEqual([wsProfileIds.p2]);
      expect(after.dashboardAdmins.sort(), 'WPA-01: the full list is unchanged').toEqual([wsProfileIds.admin, wsProfileIds.mover].sort());
    } finally {
      await resetWorkshopAdminLists();
      await resetDashboardAccess();
    }
  });

  test('WPA-02 dashboard: the partial list opens every dashboard with only the read-and-export actions', async ({ page }) => {
    try {
      await setWorkshopPartialList([]);
      await loginAsWshopLimited(page);
      await openDashboard(page, wsIds.W_ACTIVE);
      await expect(page.getByTestId('wdash-no-access'), 'WPA-02: on no list and no grant here → no access').toBeVisible({ timeout: 45_000 });

      await setWorkshopPartialList([wsProfileIds.limited]);
      await openDashboard(page, wsIds.W_ACTIVE);
      await expect(page.getByTestId('wd-export-participants-to-csv-35'), 'WPA-02: Export is there').toBeVisible({ timeout: 45_000 });
      await expect(page.getByTestId('wdash-no-access'), 'WPA-02: the dashboard opens').toHaveCount(0);
      await expect(page.getByTestId('wdash-access-notice'), 'WPA-02: labelled Limited access').toHaveText(/Limited access/i);
      for (const title of ['All Assignments', 'All Forms', 'All VideoAsk']) {
        await expect(page.locator('.arc-title', { hasText: title }), `WPA-02: ${title} is shown`).toBeVisible();
      }
      await expect(page.getByTestId('wdash-comm-open-btn'), 'WPA-02: no Communication').toHaveCount(0);
      await expect(page.getByTestId('wd-open-qadialog-2'), 'WPA-02: no Q & A').toHaveCount(0);
      await expect(page.getByTestId('wd-open-diagnose-dialog-3'), 'WPA-02: no Diagnose').toHaveCount(0);
      await expect(page.getByTestId('wd-manualenroll-5'), 'WPA-02: no Enroll').toHaveCount(0);
      await expect(page.getByTestId('wd-open-clear-dialog-4'), 'WPA-02: no Clear').toHaveCount(0);
    } finally {
      await resetWorkshopAdminLists();
    }
  });
});
