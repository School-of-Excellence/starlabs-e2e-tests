// new-users-affiliate-column.spec.ts — /newusersprofile: the opt-in "From affiliate" column (operator 2026-12-17).
//
// Hooks: `new-*` (newusersprofile.component.html). Its own file, not a case in new-users-screen.spec.ts: the
// hub-ahead guard (scripts/readiness/landed-specs.cjs) skips a whole file on app branches without its hooks, and the
// older column cases must keep running there.
//
// THE RULES UNDER TEST
//   · Off by default. In "Show columns" it sits before Status; in the table it comes after Created.
//   · The cell: the affiliate's name with the code under it; their email when no participant has that id; the code
//     alone when that is all there is; a dash for everyone else.
//   · Sorting keeps the people without an affiliate last in both directions. The search finds the affiliate's name.
import { test, expect, Page } from '@playwright/test';
import {
  wsAddNames, installWshopStubs, loginAsWshopAdmin, wsAffiliate, seedAffiliateNewUsers, clearAffiliateNewUsers,
} from './support/wshop';
import { attachConsoleGuard, assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';

const ROW = 'table.users-table tr.mat-mdc-row, table.users-table tr[mat-row]';
const HEADERS = 'table.users-table th.mat-mdc-header-cell:not(.select-col)';
const A = wsAffiliate;
const row = (page: Page, name: string) => page.locator(ROW).filter({ hasText: name });

async function openScreen(page: Page): Promise<void> {
  await page.goto('/newusersprofile', { waitUntil: 'domcontentloaded' });
  await expect(row(page, A.byName.name), 'the table must render').toHaveCount(1, { timeout: 30_000 });
}

async function turnOn(page: Page): Promise<void> {
  await page.getByTestId('new-columns-btn').click();
  await page.getByTestId('new-column-affiliate').click();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('new-columns-panel')).toHaveCount(0);
}

test.describe('Workshops — new users screen: From affiliate column', () => {
  let guard: ConsoleGuard;
  test.beforeAll(() => seedAffiliateNewUsers());
  test.afterAll(() => clearAffiliateNewUsers());
  test.beforeEach(async ({ page }) => {
    guard = attachConsoleGuard(page);
    await installWshopStubs(page);
    await loginAsWshopAdmin(page);
  });
  test.afterEach(() => assertNoFatal(guard, 'new users, From affiliate: no fatal console errors / pageerrors'));

  test('NUA-01 off by default; turned on before Status it shows the name and code, the email, or the code', async ({ page }) => {
    await openScreen(page);
    // [NEGATIVE CONTROL] the affiliate sign-ups are listed, but nothing about the affiliate is.
    await expect(page.getByTestId('new-affiliate'), 'NUA-01: hidden by default').toHaveCount(0);

    await page.getByTestId('new-columns-btn').click();
    await expect(page.getByTestId('new-columns-panel').locator('button[aria-pressed]'), 'NUA-01: listed before Status')
      .toHaveText(['Name', 'Phone', 'Email', 'Created', 'From affiliate', 'Status', 'Referred by', 'Tags']);
    await expect(page.getByTestId('new-column-affiliate')).toHaveAttribute('aria-pressed', 'false');
    await page.getByTestId('new-column-affiliate').click();
    await page.getByTestId('new-column-status').click();
    await expect(page.getByTestId('new-column-affiliate')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    const on = ['Name', 'Phone', 'Email', 'Created', 'From affiliate', 'Status', 'Tags'];
    await expect(page.locator(HEADERS), 'NUA-01: before Status in the table').toHaveText(on);

    const who = (name: string) => row(page, name).getByTestId('new-affiliate');
    const code = (name: string) => row(page, name).getByTestId('new-affiliate-code');
    await expect(who(A.byName.name), 'NUA-01: a known affiliate -> their name').toHaveText(A.OWNER.name);
    await expect(code(A.byName.name), 'NUA-01: ...with the code').toHaveText(A.byName.code);
    await expect(who(A.byEmail.name), 'NUA-01: nobody has that id -> the email, never the id').toHaveText(A.UNKNOWN.email);
    await expect(code(A.byEmail.name), 'NUA-01: ...with the code').toHaveText(A.byEmail.code);
    await expect(who(A.byCode.name), 'NUA-01: only a code -> the code').toHaveText(A.byCode.code);
    await expect(code(A.byCode.name), 'NUA-01: ...and not twice').toHaveCount(0);
    // [NEGATIVE CONTROL] someone who did not come through an affiliate.
    await expect(row(page, wsAddNames.nuAlpha)).toHaveCount(1);
    await expect(who(wsAddNames.nuAlpha), 'NUA-01: others have no affiliate').toHaveCount(0);

    await openScreen(page);
    await expect(page.locator(HEADERS), 'NUA-01: the choice is kept after a reload').toHaveText(on);
    await expect(who(A.byName.name), 'NUA-01: and the name is read again').toHaveText(A.OWNER.name);
  });

  test('NUA-02 sorting keeps everyone else last, and the search finds the affiliate', async ({ page }) => {
    await openScreen(page);
    await turnOn(page);
    await expect(row(page, A.byName.name).getByTestId('new-affiliate')).toHaveText(A.OWNER.name);
    const heading = page.locator(HEADERS).filter({ hasText: 'From affiliate' });
    const top = async () => (await page.locator(ROW).locator('td.mat-column-affiliate').allInnerTexts()).slice(0, 4)
      .map(t => t.trim().split(/\s*\n\s*/)[0]);
    // The email starts with the run id, so work out the order instead of writing it down.
    const asc = [A.OWNER.name, A.UNKNOWN.email, A.byCode.code].sort((a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : 1));

    await heading.click();
    await expect(heading).toHaveAttribute('aria-sort', 'ascending');
    await expect.poll(top, { message: 'NUA-02: A-Z, the rest after them' }).toEqual([...asc, '—']);
    await heading.click();
    await expect(heading).toHaveAttribute('aria-sort', 'descending');
    await expect.poll(top, { message: 'NUA-02: Z-A, the rest still after them' }).toEqual([...asc.slice().reverse(), '—']);

    await page.getByTestId('new-search-input').fill(A.OWNER.name);
    await expect(page.locator(ROW), 'NUA-02: searching the affiliate finds who they brought').toHaveCount(1);
    await expect(row(page, A.byName.name)).toHaveCount(1);
    await page.getByTestId('new-search-input').fill(A.byCode.code);
    await expect(row(page, A.byCode.name), 'NUA-02: ...and so does the code').toHaveCount(1);
    await expect(page.locator(ROW)).toHaveCount(1);
  });
});
