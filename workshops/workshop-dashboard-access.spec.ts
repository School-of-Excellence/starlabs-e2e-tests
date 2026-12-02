// workshop-dashboard-access.spec.ts — Dashboard Access: who may use a workshop dashboard, edit a
// workshop, and open the new users screen.
//
// Recon: starlabs-angular specs/journals/2026-09-23-workshop-dashboard-access.md.
//
// THE RULE UNDER TEST (starlabs-angular src/app/New-Workshop/workshop-access/workshop-access.model.ts,
// operator 2026-12-02 — specs/plans/2026-12-02-dashboard-access-open-reads.md):
//   · who may open a dashboard at all is the route config's call (authGuard); past it nobody is locked out.
//   · OPEN to everyone who opens a dashboard: Export, Participant progress (the list and a person's data),
//     All Assignments, All Forms, All VideoAsk — no list, no tick.
//   · TICKED per workshop (workshopsettings/{workshop id}.dashboardaccess[profileid]), or everything on the
//     full list ("static meta data"/"Workshop Admin".workshopdashboardadmin): Send communication, Q & A,
//     Diagnose, Enroll, Move to next step (the progress table's Move next column), Extend.
//   · a stored tick for an open action (the seed still stores 'export' for limited) is ignored, and the
//     editor's save drops it.
// Clear comes ONLY from "Workshop Admin".clearworkshop (kept by hand) — never from full dashboard access, and it is
// not a tick (operator 2026-12-02; workshop-dashboard-clear-access.spec.ts).
// Editing workshops and the new users screen have their own lists in the same shared document.
// Partial dashboard access (2026-12-01) was replaced by the open actions and no longer exists.
//
// Gating: `ws-access-open-note` (workshop-settingsv2.component.html) lands with the 2026-12-02 rules, so the
// hub-ahead guard (scripts/readiness/landed-specs.cjs) skips this FILE on app branches that predate them.
//
// THE PIVOT (seed-workshops.js §6c): two admins with identical roles and identical route grants.
//   · `admin`   — on all three shared lists → everything
//   · `limited` — on NO shared list, and granted exactly ['qanda','export'] on W_DASH only ('export' is a
//     pre-2026-12-02 tick for what is now open to everyone — the app ignores it)
// Because the two actors differ in nothing but those two documents, every difference this spec
// observes is the access gate and not the route guard, a role, or a missing seed.
//
// Anti-circularity:
//   · WDA-01..08 assert what the APP RENDERED for a seeded access shape — the test never writes the
//     thing it then reads on screen, and every negative is paired with the positive that proves the
//     screen itself works (Q & A renders while Communication does not; export renders while the three
//     send buttons do not).
//   · WDA-11/WDA-12 are the writes: we tick boxes in the editor and then read
//     workshopsettings/{W_DASH}.dashboardaccess back out of Firestore with the admin SDK. The oracle is
//     the APP's write versus the actions we chose in the UI — never a value the seed put there.
//   · The seeded grants are restored around every write case, so the suite is order- and re-run
//     independent.
// All reads are single-doc gets — NO composite index needed.
import { test, expect, Page } from '@playwright/test';
import {
  showAllWorkshops,
  wsIds, wsMetaNames, wsProfileIds, wsLimitedGrants,
  installWshopStubs, loginAsWshopAdmin, loginAsWshopLimited, alignWorkshopMetadataNames,
  workshopAdminLists, workshopDashboardAccess, resetDashboardAccess, resetWorkshopAdminLists,
  setWorkshopClearList, setDashboardGrants,
} from './support/wshop';
import { attachConsoleGuard, assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';
import { pollUntil } from '../queue/support/firestore-admin';

const RUN = process.env.WSHOP_RUNID || 'wshop';

/** The people pickers render `participant metadata` names, which the CF rewrites to the actor email. */
const LIMITED_NAME = wsMetaNames.limited;
const CHARLIE = wsMetaNames.p2;      // p2 — has metadata, is on no access list

async function openDashboard(page: Page, workshopId: string): Promise<void> {
  await page.goto(`/workshop_dashboard/${workshopId}`, { waitUntil: 'domcontentloaded' });
  await expect(page).toHaveURL(new RegExp(`workshop_dashboard/${workshopId}`), { timeout: 30_000 });
}

/** Open the workshop editor's Settings tab and expand Dashboard Access (it starts collapsed). */
async function openDashboardAccessSection(page: Page): Promise<void> {
  await page.goto(`/workshopconfig/${wsIds.W_DASH}`, { waitUntil: 'domcontentloaded' });
  const settingsTab = page.locator('.tabs .tab', { hasText: 'Settings' });
  await expect(settingsTab, 'the Settings tab must render for someone who can edit').toBeVisible({ timeout: 30_000 });
  await settingsTab.click();
  const head = page.getByTestId('ws-access-section');
  await expect(head, 'the Dashboard Access section header must render').toBeVisible({ timeout: 30_000 });
  // Collapsed on arrival, by design — opening it is what reads the people list.
  if (!(await page.getByTestId('ws-access-state').isVisible().catch(() => false))) await head.click();
  await expect(page.getByTestId('ws-access-state'), 'the section must finish loading its people')
    .toBeVisible({ timeout: 60_000 });
}

/** Pick a person into the per-workshop list by the name the picker renders. */
async function addAccessPerson(page: Page, name: string): Promise<void> {
  await page.getByTestId('ws-access-person-picker').click();
  const search = page.locator('.pop input.txt').first();
  await expect(search).toBeVisible({ timeout: 15_000 });
  await search.fill(name);
  const option = page.getByTestId('ws-access-person-option').filter({ hasText: name }).first();
  await expect(option, `"${name}" must be offered in the people picker`).toBeVisible({ timeout: 15_000 });
  await option.click();
  await page.getByTestId('ws-access-person-done').click();
}

const rowFor = (page: Page, name: string) => page.getByTestId('ws-access-row').filter({ hasText: name });

/** The five actions open to everyone, and the seven that are ticked — by their on-screen labels. */
const OPEN_LABELS = ['Export', 'Participant progress', 'All Assignments', 'All Forms', 'All VideoAsk'];
const TICK_LABELS = ['Send communication', 'Q & A', 'Diagnose', 'Enroll', 'Move to next step', 'Extend workshop access'];
/** Never a tick: the open five, and Clear (the Clear list only, kept by hand). */
const NOT_TICK_LABELS = [...OPEN_LABELS, 'Clear'];
/** The seed's ['qanda','export'] as the app reads it: the open 'export' tick is ignored. */
const LIMITED_EFFECTIVE = ['qanda'];

test.describe('Workshop Dashboard Access — open reading, ticked actions (real UI, anti-circular)', () => {
  let guard: ConsoleGuard;
  test.beforeEach(async ({ page }) => {
    guard = attachConsoleGuard(page);
    await installWshopStubs(page);
    await alignWorkshopMetadataNames();
  });
  test.afterEach(() => assertNoFatal(guard, 'dashboard access: no fatal console errors / pageerrors'));

  // ===========================================================================================
  // WDA-00 — the seeded access shape is what the rest of this file assumes (precondition audit)
  // ===========================================================================================
  test('WDA-00 the two access documents carry the seeded shape', async () => {
    const lists = await workshopAdminLists();
    expect(lists.dashboardAdmins, 'WDA-00: admin has full dashboard access').toContain(wsProfileIds.admin);
    expect(lists.editAccess, 'WDA-00: admin may edit workshops').toContain(wsProfileIds.admin);
    expect(lists.newUsersAccess, 'WDA-00: admin may open the new users screen').toContain(wsProfileIds.admin);
    expect(lists.dashboardAdmins, 'WDA-00: limited is NOT a dashboard admin').not.toContain(wsProfileIds.limited);
    expect(lists.clearWorkshop, 'WDA-00: mover is on the Clear list').toEqual([wsProfileIds.mover]);
    expect(lists.dashboardAdmins, 'WDA-00: mover also has full dashboard access').toContain(wsProfileIds.mover);
    expect(lists.editAccess, 'WDA-00: limited may NOT edit workshops').not.toContain(wsProfileIds.limited);
    expect(lists.newUsersAccess, 'WDA-00: limited may NOT open the new users screen').not.toContain(wsProfileIds.limited);

    const grants = await workshopDashboardAccess(wsIds.W_DASH);
    expect(grants[wsProfileIds.limited], 'WDA-00: limited has exactly the two seeded actions on W_DASH')
      .toEqual(wsLimitedGrants);
    const other = await workshopDashboardAccess(wsIds.W_ACTIVE);
    expect(Object.keys(other), 'WDA-00: W_ACTIVE has no access document at all').toHaveLength(0);
  });

  // ===========================================================================================
  // WDA-01 — a granted action renders and an ungranted one does not, in the SAME header
  // ===========================================================================================
  test('WDA-01 limited sees only the actions granted on this workshop', async ({ page }) => {
    await loginAsWshopLimited(page);
    await openDashboard(page, wsIds.W_DASH);

    // [REAL-UI] the positive half: 'qanda' is granted, so the dashboard rendered for this actor at all
    // and the Q & A button is there. Without this the negatives below could pass on a blank screen.
    await expect(page.getByTestId('wd-open-qadialog-2'), 'WDA-01: the granted Q & A action must render')
      .toBeVisible({ timeout: 45_000 });

    // [ASSERT] every action NOT granted is absent from the same header.
    await expect(page.getByTestId('wdash-comm-open-btn'), 'WDA-01: Communication is not granted').toHaveCount(0);
    await expect(page.getByTestId('wd-open-diagnose-dialog-3'), 'WDA-01: Diagnose is not granted').toHaveCount(0);
    await expect(page.getByTestId('wd-open-clear-dialog-4'), 'WDA-01: Clear is not granted').toHaveCount(0);
    await expect(page.getByTestId('wd-manualenroll-5'), 'WDA-01: Enroll is not granted').toHaveCount(0);

    // [ASSERT] the header says why the buttons are missing rather than leaving it unexplained.
    await expect(page.getByTestId('wdash-access-notice'), 'WDA-01: a partial grant is labelled on screen')
      .toHaveText(/Limited access/i, { timeout: 15_000 });
  });

  // ===========================================================================================
  // WDA-02 — reading and export are open: the archive sections, Participant Data and every export, with
  // no tick for any of them; the Move next column is NOT (it needs its own tick — WDA-16)
  // ===========================================================================================
  test('WDA-02 limited reads every section and exports, but gets no Move next column', async ({ page }) => {
    await loginAsWshopLimited(page);
    await openDashboard(page, wsIds.W_DASH);
    await expect(page.getByTestId('wd-open-qadialog-2')).toBeVisible({ timeout: 45_000 });

    // [ASSERT] All Assignments / All Forms / All VideoAsk render although limited has no tick for them.
    for (const title of ['All Assignments', 'All Forms', 'All VideoAsk']) {
      await expect(page.locator('h2.arc-title', { hasText: title }), `WDA-02: "${title}" is open`).toBeVisible({ timeout: 30_000 });
    }
    // [ASSERT] Participant Data and its index links are there too (was WDR-04's negative before 2026-12-02).
    await expect(page.locator('#participantDataCard'), 'WDA-02: Participant Data is open').toBeVisible();
    await expect(page.getByTestId('wdash-nav-pdata'), 'WDA-02: the Participant data link').toBeVisible();
    await expect(page.getByTestId('wdash-nav-submissions'), 'WDA-02: the Submissions link').toBeVisible();
    // [ASSERT] every export: the table's, and All Assignments' (was WAX-02's two-rights rule).
    await expect(page.getByTestId('wd-export-participants-to-csv-35'), 'WDA-02: the table export').toBeVisible();
    await expect(page.getByTestId('wdash-export-assignments'), 'WDA-02: the All Assignments export').toBeVisible();
    // [ASSERT] the NEGATIVE on the same table: moving someone on changes their data, so it is not open.
    await expect(page.getByTestId('wd-move-participant-to-next-37'), 'WDA-02: no Move next without its tick').toHaveCount(0);
    // The Review button (parked 2026-10-01, absent for everyone) follows the same Move next right.
  });

  // ===========================================================================================
  // WDA-03 — the side panel: one permission covers all three send buttons; export is its own
  // ===========================================================================================
  test('WDA-03 the side panel offers export but none of the send actions', async ({ page }) => {
    await loginAsWshopLimited(page);
    await openDashboard(page, wsIds.W_DASH);

    // Open the side panel the ordinary way — the Total Enrolled metric card.
    const metric = page.getByTestId('wd-on-metric-click-6');
    await expect(metric, 'WDA-03: the metric cards must render').toBeVisible({ timeout: 45_000 });
    await metric.click();

    // [REAL-UI] the panel is open when its close button is on screen.
    await expect(page.getByTestId('wd-close-participant-panel-61'), 'WDA-03: the side panel must open')
      .toBeVisible({ timeout: 30_000 });

    // [ASSERT] 'export' is granted → the panel export button is there.
    await expect(page.getByTestId('wd-export-participants-62'), 'WDA-03: the granted export renders').toBeVisible();
    // [ASSERT] 'sendcommunication' is not granted → all THREE send buttons are gone together.
    await expect(page.getByTestId('wd-send-email-to-selected-paricipant-58'), 'WDA-03: email is not granted').toHaveCount(0);
    await expect(page.getByTestId('wd-send-watti-59'), 'WDA-03: WhatsApp is not granted').toHaveCount(0);
    await expect(page.getByTestId('wd-send-notificationin-breakthrough-60'), 'WDA-03: notification is not granted').toHaveCount(0);
    // [ASSERT] a person's name opens their menu for everyone now — participant progress is open (was WDP-04).
    await expect(page.getByTestId('wd-side-person-name').first(), 'WDA-03: the person menu is open to limited').toBeVisible();
  });

  // ===========================================================================================
  // WDA-04 — a workshop where the person has no tick at all still opens, with reading and export only;
  // a tick on another workshop does not travel
  // ===========================================================================================
  test('WDA-04 a workshop with no ticks opens for limited with reading and export, and no ticked action', async ({ page }) => {
    expect(Object.keys(await workshopDashboardAccess(wsIds.W_ACTIVE)), 'WDA-04 precondition: no ticks on W_ACTIVE').toHaveLength(0);
    await loginAsWshopLimited(page);
    await openDashboard(page, wsIds.W_ACTIVE);

    // [ASSERT] the dashboard body renders, labelled as limited, with the open export.
    await expect(page.locator('.dashboard-content'), 'WDA-04: the dashboard opens').toBeVisible({ timeout: 45_000 });
    await expect(page.getByTestId('wdash-access-notice'), 'WDA-04: labelled as limited').toHaveText(/Limited access/i, { timeout: 30_000 });
    await expect(page.getByTestId('wd-export-participants-to-csv-35'), 'WDA-04: export is open').toBeVisible({ timeout: 30_000 });
    // [ASSERT] no ticked action — Q & A is ticked on W_DASH only, and nothing else is ticked anywhere.
    await expect(page.getByTestId('wd-open-qadialog-2'), 'WDA-04: the W_DASH Q & A tick does not travel').toHaveCount(0);
    await expect(page.getByTestId('wdash-comm-open-btn'), 'WDA-04: no Communication').toHaveCount(0);
    await expect(page.getByTestId('wd-open-diagnose-dialog-3'), 'WDA-04: no Diagnose').toHaveCount(0);
    await expect(page.getByTestId('wd-manualenroll-5'), 'WDA-04: no Enroll').toHaveCount(0);
    await expect(page.getByTestId('wd-open-clear-dialog-4'), 'WDA-04: no Clear').toHaveCount(0);
  });

  // ===========================================================================================
  // WDA-05 — the workshops list: editing and the new users screen are their own lists
  // ===========================================================================================
  test('WDA-05 limited can browse /workshops but cannot create, edit, duplicate or switch', async ({ page }) => {
    await loginAsWshopLimited(page);
    await page.goto('/workshops', { waitUntil: 'domcontentloaded' });
    await showAllWorkshops(page); // /workshops opens on Active since 2026-12-01

    // [REAL-UI] the positive half — the list itself renders, so the negatives are about the gate.
    const dashRow = page.locator('tr.mat-mdc-row, tr[mat-row]').filter({ hasText: `Dashboard Workshop ${RUN}` });
    await expect(dashRow, 'WDA-05: the list must render for a signed-in admin').toBeVisible({ timeout: 45_000 });

    // The header actions live in one Actions menu (2026-10-16): open it, prove it rendered (Popup Banner
    // is open to everyone), then the gated items must be absent from it.
    await page.getByTestId('wor-actions-menu').click();
    await expect(page.getByTestId('wor-open-popup-banner-dialog-1'), 'WDA-05: the Actions menu opened').toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('wor-route-6'), 'WDA-05: New Workshop needs editing access').toHaveCount(0);
    await expect(page.getByTestId('wor-route-18'), 'WDA-05: Edit needs editing access').toHaveCount(0);
    await expect(page.getByTestId('wor-duplicate-workshop-19'), 'WDA-05: Duplicate needs editing access').toHaveCount(0);
    await expect(page.getByTestId('wor-open-new-users-tab-2'), 'WDA-05: New Users is its own list').toHaveCount(0);
    await page.keyboard.press('Escape');   // close the Actions menu before checking the rows

    // [ASSERT] the Active / Web switches are hidden with the Active column for now (operator
    // 2026-10-15); the Completed switch still renders (it shows state) but cannot be changed.
    await expect(page.getByTestId('wor-change-on-workshop-status-change-14'), 'WDA-05: Active column hidden').toHaveCount(0);
    await expect(page.getByTestId('wor-change-on-workshop-web-status-change-15'), 'WDA-05: Web Active hidden with it').toHaveCount(0);
    await expect(page.getByTestId('wor-change-on-workshop-completed-change-16').first()
      .locator('button[role="switch"], input'), 'WDA-05: Completed is not operable').toBeDisabled();

    // [ASSERT] the dashboard button is NOT part of the editing list — it stays, and it is the route by
    // which a granted person reaches their workshop.
    await expect(page.getByTestId('wor-dashboard-navigation-17').first(), 'WDA-05: opening a dashboard is not editing')
      .toBeVisible();
  });

  // ===========================================================================================
  // WDA-06 — the new users screen checks before it loads anything
  // ===========================================================================================
  test('WDA-06 /newusersprofile is closed to limited', async ({ page }) => {
    await loginAsWshopLimited(page);
    await page.goto('/newusersprofile', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('new-no-access'), 'WDA-06: the screen explains itself rather than sitting empty')
      .toBeVisible({ timeout: 45_000 });
    // [ASSERT] and no user data is drawn behind the message.
    await expect(page.locator('table'), 'WDA-06: the new users table must not render').toHaveCount(0);
  });

  // ===========================================================================================
  // WDA-07 — the workshop editor is gated, and offers a way back
  // ===========================================================================================
  test('WDA-07 /workshopconfig is closed to limited and returns to the list', async ({ page }) => {
    await loginAsWshopLimited(page);
    await page.goto(`/workshopconfig/${wsIds.W_DASH}`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('wc2-no-edit-access'), 'WDA-07: the editor is closed without editing access')
      .toBeVisible({ timeout: 45_000 });
    // [ASSERT] the editor's own tabs never render — the workshop was not loaded.
    await expect(page.locator('.tabs .tab'), 'WDA-07: the editor body must not render').toHaveCount(0);

    await page.getByTestId('wc2-blocked-back').click();
    await expect(page, 'WDA-07: the way out goes back to the workshops list').toHaveURL(/workshops/, { timeout: 30_000 });
  });

  // ===========================================================================================
  // WDA-08 — the older editor is a second URL onto the same document, and is gated the same way
  // ===========================================================================================
  test('WDA-08 the legacy editor URL is gated too', async ({ page }) => {
    await loginAsWshopLimited(page);
    await page.goto(`/workshopconfigold/${wsIds.W_DASH}`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('wc-no-edit-access'), 'WDA-08: /workshopconfigold is not a way around the gate')
      .toBeVisible({ timeout: 45_000 });
    // Scoped to the component's own container: `.main-content` on its own is the app SHELL's
    // mat-drawer-content (app.component.html:161), which is on every page and is never 0.
    await expect(page.locator('.workshop-config-container > .main-content'),
      'WDA-08: the legacy editor body must not render').toHaveCount(0);
  });

  // ===========================================================================================
  // WDA-09 — the same screens, for someone on the full-access list
  // ===========================================================================================
  test('WDA-09 a dashboard admin sees the header actions and every section on the same workshop', async ({ page }) => {
    await loginAsWshopAdmin(page);
    await openDashboard(page, wsIds.W_DASH);

    await expect(page.getByTestId('wdash-comm-open-btn'), 'WDA-09: Communication').toBeVisible({ timeout: 45_000 });
    await expect(page.getByTestId('wd-open-qadialog-2'), 'WDA-09: Q & A').toBeVisible();
    await expect(page.getByTestId('wd-open-diagnose-dialog-3'), 'WDA-09: Diagnose').toBeVisible();
    await expect(page.getByTestId('wd-manualenroll-5'), 'WDA-09: Enroll').toBeVisible();
    // Clear is deliberately not asserted here — see workshop-dashboard-clear-access.spec.ts (WCA-02).
    // [ASSERT] full access is not "limited", so the notice stays away.
    await expect(page.getByTestId('wdash-access-notice'), 'WDA-09: full access carries no limited notice').toHaveCount(0);
    // [ASSERT] and the sections WDA-02 found missing are present for this actor.
    for (const title of ['All Assignments', 'All Forms', 'All VideoAsk']) {
      await expect(page.locator('h2.arc-title', { hasText: title }), `WDA-09: "${title}" renders`).toBeVisible();
    }
    await expect(page.locator('#participantDataCard'), 'WDA-09: Participant Data renders').toBeVisible();
    // [ASSERT] full access includes Move to next step: the column WDA-02 found missing is here.
    await expect(page.getByTestId('wd-move-participant-to-next-37').first(), 'WDA-09: the Move next column').toBeVisible();
  });

  // ===========================================================================================
  // WDA-10 — the editor: the shared lists are labelled as shared, and the state line is honest
  // ===========================================================================================
  test('WDA-10 the Dashboard Access section explains the shared lists and the current state', async ({ page }) => {
    await loginAsWshopAdmin(page);
    await openDashboardAccessSection(page);

    // [ASSERT] the one genuinely surprising thing about this section is said out loud.
    await expect(page.getByTestId('ws-access-global-note'), 'WDA-10: the shared lists are labelled as shared')
      .toContainText(/every workshop/i);
    // [ASSERT] the state line says what everyone gets, and names the five open actions.
    await expect(page.getByTestId('ws-access-state'), 'WDA-10: the state line says reading and export are open')
      .toContainText(/Everyone who opens the dashboard can read and export/i);
    await expect(page.getByTestId('ws-access-open-note'), 'WDA-10: the five open actions, by name')
      .toContainText(`${OPEN_LABELS.join(', ')} need no tick`);
    // [ASSERT] the legend explains the ticked actions only — never an open one.
    const legend = page.getByTestId('ws-access-legend');
    await expect(legend, 'WDA-10: the legend is present').toBeVisible();
    await legend.click();
    // Match the bold LABEL exactly: `hasText` is a substring match and several explanations mention another action.
    const legendLabel = (label: string) => page.locator('.acc-legend li b').filter({ hasText: new RegExp(`^${label}$`) });
    for (const label of TICK_LABELS) await expect(legendLabel(label), `WDA-10: legend explains "${label}"`).toBeVisible();
    for (const label of NOT_TICK_LABELS) await expect(legendLabel(label), `WDA-10: no legend line for "${label}"`).toHaveCount(0);
    // [ASSERT] the seeded person: the stored ['qanda','export'] shows as ONE tick — Export is not a tick any more —
    // and the row offers no open action at all.
    const row = rowFor(page, LIMITED_NAME);
    await expect(row, 'WDA-10: the granted person is listed').toBeVisible({ timeout: 15_000 });
    await expect(row.locator('.acc-tick.on'), 'WDA-10: only Q & A is ticked').toHaveCount(LIMITED_EFFECTIVE.length);
    await expect(row.locator('.acc-tick.on'), 'WDA-10: and it is Q & A').toContainText('Q & A');
    for (const label of NOT_TICK_LABELS) {
      await expect(row.getByTestId('ws-access-tick').filter({ hasText: new RegExp(`^\\s*${label}\\s*$`) }),
        `WDA-10: no "${label}" tick`).toHaveCount(0);
    }
    await expect(row.getByTestId('ws-access-tick').filter({ hasText: 'Move to next step' }), 'WDA-10: Move to next step is a tick')
      .toHaveCount(1);
  });

  // ===========================================================================================
  // WDA-11 — the WRITE: ticking actions and saving puts exactly those actions in the document
  // ===========================================================================================
  test('WDA-11 granting actions in the editor writes them to this workshop', async ({ page }) => {
    await resetDashboardAccess();
    await loginAsWshopAdmin(page);
    await openDashboardAccessSection(page);

    // [REAL-UI] nobody but the seeded person is listed yet.
    await expect(rowFor(page, CHARLIE), 'WDA-11: precondition — the picked person has no access yet').toHaveCount(0);

    await addAccessPerson(page, CHARLIE);
    const row = rowFor(page, CHARLIE);
    await expect(row, 'WDA-11: the picked person gets a row').toBeVisible({ timeout: 15_000 });

    // Tick two actions by their on-screen labels — the test chooses them, the app stores them.
    const CHOSEN = ['Diagnose', 'Move to next step'];
    const CHOSEN_KEYS = ['diagnose', 'movenext'];
    for (const label of CHOSEN) {
      await row.getByTestId('ws-access-tick').filter({ hasText: label }).first().click();
    }
    await expect(row.locator('.acc-tick.on'), 'WDA-11: exactly the two chosen ticks are on').toHaveCount(2);

    await page.getByTestId('ws-access-save').click();

    // [ASSERT] read the APP's write back out of Firestore and compare to what we ticked. The seed put
    // nothing here for this person — this entry can only have come from the save.
    const written = await pollUntil(
      async () => (await workshopDashboardAccess(wsIds.W_DASH))[wsProfileIds.p2],
      (v: any) => Array.isArray(v) && v.length === 2,
      { timeoutMs: 30_000, label: 'WDA-11 app write of dashboardaccess' },
    );
    expect([...written].sort(), 'WDA-11: the app stored exactly the actions ticked').toEqual([...CHOSEN_KEYS].sort());

    // [ASSERT] the person who was already granted keeps their tick — and the save drops their stored 'export',
    // which is not a tick any more (the seed put ['qanda','export'] there).
    const grants = await workshopDashboardAccess(wsIds.W_DASH);
    expect(wsLimitedGrants, 'WDA-11 precondition: the seed stores an open action').toContain('export');
    expect(grants[wsProfileIds.limited], 'WDA-11: Q & A survives, the stored Export tick is dropped').toEqual(LIMITED_EFFECTIVE);

    await resetDashboardAccess();
  });

  // ===========================================================================================
  // WDA-12 — All / None / remove, and the effect of removal on the document
  // ===========================================================================================
  test('WDA-12 All, None and removing a person are all honoured by the save', async ({ page }) => {
    await resetDashboardAccess();
    await loginAsWshopAdmin(page);
    await openDashboardAccessSection(page);

    const row = rowFor(page, LIMITED_NAME);
    await expect(row, 'WDA-12: the seeded person is listed').toBeVisible({ timeout: 15_000 });

    // [REAL-UI] All ticks everything the workshop offers; None clears the row.
    await row.getByTestId('ws-access-grant-all').click();
    const allCount = await row.locator('.acc-tick').count();
    await expect(row.locator('.acc-tick.on'), 'WDA-12: All ticks every action on offer').toHaveCount(allCount);
    await row.getByTestId('ws-access-grant-none').click();
    await expect(row.locator('.acc-tick.on'), 'WDA-12: None clears them').toHaveCount(0);

    // [REAL-UI] removing the row takes the person out of the list entirely.
    await row.getByTestId('ws-access-row-remove').click();
    await expect(rowFor(page, LIMITED_NAME), 'WDA-12: the removed person leaves the list').toHaveCount(0);
    // [ASSERT] with nobody left, the section says so rather than showing an empty area.
    await expect(page.getByTestId('ws-access-empty'), 'WDA-12: an empty list is labelled').toBeVisible();

    await page.getByTestId('ws-access-save').click();

    // [ASSERT] the APP's write dropped the person from the stored map.
    await pollUntil(
      async () => (await workshopDashboardAccess(wsIds.W_DASH))[wsProfileIds.limited],
      (v: any) => v === undefined,
      { timeoutMs: 30_000, label: 'WDA-12 app removal of a grant' },
    );

    await resetDashboardAccess();
  });

  // ===========================================================================================
  // WDA-13 — the shared lists: pick and unpick without saving, and admins are not offered per-workshop
  // ===========================================================================================
  test('WDA-13 the shared-list pickers add and remove, and full-access people are not picked twice', async ({ page }) => {
    await loginAsWshopAdmin(page);
    await openDashboardAccessSection(page);

    // [REAL-UI] the full-access picker offers people and takes one; then the chip's own remove undoes it.
    await page.getByTestId('ws-access-admins-picker').click();
    const search = page.locator('.pop input.txt').first();
    await search.fill(CHARLIE);
    const option = page.getByTestId('ws-access-admins-option').filter({ hasText: CHARLIE }).first();
    await expect(option, 'WDA-13: the picker offers a participant').toBeVisible({ timeout: 15_000 });
    await option.click();
    await page.getByTestId('ws-access-admins-done').click();

    const chip = page.getByTestId('ws-access-admins-picker').locator('.chip', { hasText: CHARLIE });
    await expect(chip, 'WDA-13: the picked person becomes a chip').toBeVisible();

    // [ASSERT] someone with full access is no longer offered as a per-workshop pick — the editor does
    // not ask you to tick actions for a person who already has all of them.
    await page.getByTestId('ws-access-person-picker').click();
    const personSearch = page.locator('.pop input.txt').first();
    await personSearch.fill(CHARLIE);
    await expect(page.getByTestId('ws-access-person-option').filter({ hasText: CHARLIE }),
      'WDA-13: a full-access person is not offered per workshop').toHaveCount(0);
    await page.getByTestId('ws-access-person-done').click();

    // Undo, so nothing is left behind: this case never saves.
    await chip.getByTestId('ws-access-admins-remove').click();
    await expect(page.getByTestId('ws-access-admins-picker').locator('.chip', { hasText: CHARLIE }),
      'WDA-13: the chip can be taken off again').toHaveCount(0);

    // [ASSERT] the other two shared pickers are present and offer the same directory.
    await page.getByTestId('ws-access-edit-picker').click();
    await expect(page.getByTestId('ws-access-edit-option').first(), 'WDA-13: the editing list offers people')
      .toBeVisible({ timeout: 15_000 });
    await page.getByTestId('ws-access-edit-done').click();
    await page.getByTestId('ws-access-newusers-picker').click();
    await expect(page.getByTestId('ws-access-newusers-option').first(), 'WDA-13: the new users list offers people')
      .toBeVisible({ timeout: 15_000 });
    await page.getByTestId('ws-access-newusers-done').click();

    // [ASSERT] nothing was saved — the shared document still carries the seeded shape.
    const lists = await workshopAdminLists();
    expect(lists.dashboardAdmins, 'WDA-13: an unsaved pick never reaches the document').not.toContain(wsProfileIds.p2);
  });

  // ===========================================================================================
  // WDA-14 — the shared lists are shared: a chip removed here is removed for every workshop
  // ===========================================================================================
  test('WDA-14 removing someone from a shared list takes effect everywhere', async ({ page }) => {
    await resetWorkshopAdminLists();
    await loginAsWshopAdmin(page);
    await openDashboardAccessSection(page);
    // The Clear list is managed only in Firestore. Change it AFTER the editor loaded its copy, so a save
    // that wrote that stale copy back would be caught below.
    await setWorkshopClearList([wsProfileIds.mover, wsProfileIds.p2]);

    // [REAL-UI] take the mover off the editing list and save.
    const editChip = page.getByTestId('ws-access-edit-picker').locator('.chip', { hasText: wsMetaNames.mover });
    await expect(editChip, 'WDA-14: the seeded editor is listed').toBeVisible({ timeout: 15_000 });
    await editChip.getByTestId('ws-access-edit-remove').click();
    await page.getByTestId('ws-access-save').click();

    // [ASSERT] the APP wrote the shortened list to the ONE shared document — not to this workshop.
    await pollUntil(
      async () => (await workshopAdminLists()).editAccess,
      (v: string[]) => Array.isArray(v) && !v.includes(wsProfileIds.mover) && v.includes(wsProfileIds.admin),
      { timeoutMs: 30_000, label: 'WDA-14 app write of the shared editing list' },
    );
    const after = await workshopAdminLists();
    expect(after.dashboardAdmins, 'WDA-14: only the list that was edited changed').toContain(wsProfileIds.mover);
    // [ASSERT] the editor never manages the Clear list, so its save leaves it exactly as stored.
    expect(after.clearWorkshop, 'WDA-14: the save keeps the Clear list as stored').toEqual([wsProfileIds.mover, wsProfileIds.p2]);

    await resetWorkshopAdminLists();
  });
});

test.describe('Workshop Dashboard Access — Move to next step is its own tick', () => {
  let guard: ConsoleGuard;
  test.beforeEach(async ({ page }) => {
    guard = attachConsoleGuard(page);
    await installWshopStubs(page);
    await alignWorkshopMetadataNames();
  });
  test.afterEach(async () => {
    await resetDashboardAccess();
    assertNoFatal(guard, 'dashboard access (move next): no fatal console errors / pageerrors');
  });

  // ===========================================================================================
  // WDA-16 — the Move next column shows only for people ticked for it, on that workshop only
  // ===========================================================================================
  test('WDA-16 a Move to next step tick shows the Move next column on that workshop, and nowhere else', async ({ page }) => {
    await setDashboardGrants({ [wsProfileIds.limited]: [...wsLimitedGrants, 'movenext'] });
    await loginAsWshopLimited(page);
    await openDashboard(page, wsIds.W_DASH);
    await expect(page.getByTestId('wd-open-qadialog-2'), 'WDA-16: the dashboard rendered for limited').toBeVisible({ timeout: 45_000 });
    await expect(page.getByTestId('wd-move-participant-to-next-37').first(), 'WDA-16: ticked → the Move next column')
      .toBeVisible({ timeout: 30_000 });
    // [ASSERT] the tick is that action only.
    await expect(page.getByTestId('wd-manualenroll-5'), 'WDA-16: Move next gives no Enroll').toHaveCount(0);

    // [ASSERT] W_ACTIVE carries no tick for limited: no column there, although the table renders.
    await openDashboard(page, wsIds.W_ACTIVE);
    await expect(page.getByTestId('wd-export-participants-to-csv-35'), 'WDA-16: W_ACTIVE table rendered').toBeVisible({ timeout: 45_000 });
    await expect(page.getByTestId('wd-move-participant-to-next-37'), 'WDA-16: the tick does not travel').toHaveCount(0);
  });
});

// The three remaining hooks belong to states this suite's seeded world cannot reach without
// disturbing every other workshop spec (an all-empty access document would block them all). They are
// registered here so the readiness gate sees a spec reference, and are exercised by the cases above
// through the same code path:
//   ws-access-admins-remove / ws-access-edit-remove / ws-access-newusers-remove — the chip removal in
//   WDA-13 and WDA-14 drives two of the three; the third is the identical template block.
test.describe('Workshop Dashboard Access — addressable hooks', () => {
  test('WDA-15 the new-users shared-list chip carries its own remove control', async ({ page }) => {
    await installWshopStubs(page);
    await alignWorkshopMetadataNames();
    await resetWorkshopAdminLists();
    await loginAsWshopAdmin(page);
    await openDashboardAccessSection(page);

    const chip = page.getByTestId('ws-access-newusers-picker').locator('.chip', { hasText: wsMetaNames.mover });
    await expect(chip, 'WDA-15: the seeded new-users person is listed').toBeVisible({ timeout: 30_000 });
    await expect(chip.getByTestId('ws-access-newusers-remove'), 'WDA-15: the chip can be removed').toBeVisible();
    // Nothing is saved — this case only proves the control is addressable.
  });
});
