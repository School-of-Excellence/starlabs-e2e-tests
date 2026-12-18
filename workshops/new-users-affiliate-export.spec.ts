// new-users-affiliate-export.spec.ts — /newusersprofile: "From affiliate" in the Excel export (operator 2026-12-18).
//
// Hooks: `new-*` (newusersprofile.component.html). Its own file, not a case in new-users-redesign.spec.ts or
// new-users-affiliate-column.spec.ts: the hub-ahead guard (scripts/readiness/landed-specs.cjs) skips a whole file on
// app branches without `new-export-col-affiliate`, and the older export and column cases must keep running there.
//
// THE RULES UNDER TEST
//   · Export offers From affiliate before Status, off by default (like its table column); Select all adds it.
//   · Ticked, the file gets a "From affiliate" column right before "Status": the affiliate's name with the code in
//     brackets; their email (and code) when no participant has that id; the code alone when that is all there is;
//     empty for everyone else.
//   · The names are read for the file itself: the table column stays off and nothing is searched.
import { test, expect, Page, Download } from '@playwright/test';
import { readFileSync } from 'fs';
import {
  wsAddNames, installWshopStubs, loginAsWshopAdmin, wsAffiliate, seedAffiliateNewUsers, clearAffiliateNewUsers,
} from './support/wshop';
import { readXlsx } from './support/xlsx-read';
import { attachConsoleGuard, assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';

const ROW = 'table.users-table tr.mat-mdc-row, table.users-table tr[mat-row]';
const A = wsAffiliate;
const row = (page: Page, name: string) => page.locator(ROW).filter({ hasText: name });
const PEOPLE = [A.byName.name, A.byEmail.name, A.byCode.name, wsAddNames.nuAlpha];

async function openScreen(page: Page): Promise<void> {
  await page.goto('/newusersprofile', { waitUntil: 'domcontentloaded' });
  await expect(row(page, A.byName.name), 'the table must render').toHaveCount(1, { timeout: 30_000 });
}

/** The downloaded file's only sheet, as rows of strings (header first). */
async function sheetOf(download: Download): Promise<string[][]> {
  expect(download.suggestedFilename()).toMatch(/^new_users_\d{4}-\d{2}-\d{2}\.xlsx$/);
  const sheets = readXlsx(readFileSync((await download.path())!));
  expect(sheets.map(s => s.name), 'one sheet').toEqual(['New Users']);
  return sheets[0].rows;
}

async function download(page: Page): Promise<string[][]> {
  const file = page.waitForEvent('download', { timeout: 60_000 });
  await page.getByTestId('new-export-excel-30').click();
  return sheetOf(await file);
}

test.describe('Workshops — new users screen: From affiliate in the Excel export', () => {
  let guard: ConsoleGuard;
  test.beforeAll(() => seedAffiliateNewUsers());
  test.afterAll(() => clearAffiliateNewUsers());
  test.beforeEach(async ({ page }) => {
    guard = attachConsoleGuard(page);
    await installWshopStubs(page);
    await loginAsWshopAdmin(page);
  });
  test.afterEach(() => assertNoFatal(guard, 'new users, From affiliate export: no fatal console errors / pageerrors'));

  test('NAX-01 off by default; ticked, the file has From affiliate before Status with the name and code', async ({ page }) => {
    await openScreen(page);
    // [PRECONDITION] the table column is off: the export has to read the names itself.
    await expect(page.getByTestId('new-affiliate'), 'NAX-01: the table column is off').toHaveCount(0);
    for (const name of PEOPLE) {
      await row(page, name).getByTestId('new-change-selection-24').locator('input').click();
    }
    await expect(page.getByTestId('new-dock-count')).toContainText(/\b4\s*selected/);

    await page.getByTestId('new-toggle-export-28').click();
    const chips = page.getByTestId('new-export-panel').locator('button[aria-pressed]');
    await expect(chips, 'NAX-01: offered before Status').toHaveText(
      ['Name', 'Country code', 'Phone', 'Email', 'Created', 'From affiliate', 'Status', 'Referred by', 'Tags']);
    const chip = page.getByTestId('new-export-col-affiliate');
    await expect(chip, 'NAX-01: off by default').toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByTestId('new-export-summary')).toHaveText('Excel file · 8 columns · 4 rows');

    // [NEGATIVE CONTROL] left off, the file is as before.
    const before = await download(page);
    expect(before[0], 'NAX-01: no From affiliate unless ticked')
      .toEqual(['Name', 'Country Code', 'Phone', 'Email', 'Created', 'Status', 'Referred By', 'Tags']);

    await chip.click();
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('new-export-summary')).toHaveText('Excel file · 9 columns · 4 rows');
    const rows = await download(page);
    const header = rows[0];
    expect(header, 'NAX-01: From affiliate right before Status')
      .toEqual(['Name', 'Country Code', 'Phone', 'Email', 'Created', 'From affiliate', 'Status', 'Referred By', 'Tags']);
    const col = header.indexOf('From affiliate');
    const cell = (name: string) => {
      const r = rows.slice(1).filter(x => x[0] === name);
      expect(r, `NAX-01: one row for ${name}`).toHaveLength(1);
      return r[0][col];
    };
    expect(rows.length, 'NAX-01: a row per ticked person').toBe(5);
    expect(cell(A.byName.name), 'NAX-01: a known affiliate -> name (code)').toBe(`${A.OWNER.name} (${A.byName.code})`);
    expect(cell(A.byEmail.name), 'NAX-01: nobody has that id -> email (code), never the id')
      .toBe(`${A.UNKNOWN.email} (${A.byEmail.code})`);
    expect(cell(A.byCode.name), 'NAX-01: only a code -> the code once').toBe(A.byCode.code);
    expect(cell(wsAddNames.nuAlpha), 'NAX-01: not from an affiliate -> empty').toBe('');
    // The table column was never turned on: the names came from the export.
    await expect(page.getByTestId('new-affiliate')).toHaveCount(0);
  });

  test('NAX-02 Select all adds From affiliate; unticking it takes it out again', async ({ page }) => {
    await openScreen(page);
    await row(page, A.byName.name).getByTestId('new-change-selection-24').locator('input').click();
    await page.getByTestId('new-toggle-export-28').click();
    const chip = page.getByTestId('new-export-col-affiliate');
    await expect(chip).toHaveAttribute('aria-pressed', 'false');
    await page.getByTestId('new-select-all-export-columns-29').click();
    await expect(chip, 'NAX-02: Select all ticks it').toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('new-export-summary')).toHaveText('Excel file · 9 columns · 1 row');
    await chip.click();
    await expect(chip).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByTestId('new-export-summary'), 'NAX-02: and unticking takes it out')
      .toHaveText('Excel file · 8 columns · 1 row');
  });
});
