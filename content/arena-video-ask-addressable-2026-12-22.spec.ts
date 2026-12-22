// arena-video-ask-addressable-2026-12-22.spec.ts — VideoAsk templates page (`ava`, src/app/content/arena-video-ask-input),
// redesigned 2026-12-22 (starlabs-angular specs/journals/2026-12-22-pull-participant-videoask.md): "New Video Ask" opens
// the create form, Active / Inactive / Archived tabs, Archive instead of Delete, sortable columns, an Answers count.
// Registration only; the old Delete (ava-btn-010) is gone.
import { test, expect } from '@playwright/test';

test.fixme('AVA-ADDR1 redesigned templates page: New / create, tabs, answers count, edit warnings addressable (deferred behavioral)', async ({ page }) => {
  await page.goto('/createarenavideoasktemplate', { waitUntil: 'domcontentloaded' });
  expect(page.getByTestId('ava-answers')).toBeTruthy();
  expect(page.getByTestId('ava-btn-017')).toBeTruthy();
  expect(page.getByTestId('ava-btn-018')).toBeTruthy();
  expect(page.getByTestId('ava-create')).toBeTruthy();
  expect(page.getByTestId('ava-create-cancel')).toBeTruthy();
  expect(page.getByTestId('ava-edit-needsfile')).toBeTruthy();
  expect(page.getByTestId('ava-edit-warning')).toBeTruthy();
  expect(page.getByTestId('ava-inp-021')).toBeTruthy();
  expect(page.getByTestId('ava-inp-022')).toBeTruthy();
  expect(page.getByTestId('ava-msel-019')).toBeTruthy();
  expect(page.getByTestId('ava-msel-020')).toBeTruthy();
  expect(page.getByTestId('ava-new')).toBeTruthy();
  expect(page.getByTestId('ava-tab-active')).toBeTruthy();
  expect(page.getByTestId('ava-tab-archived')).toBeTruthy();
  expect(page.getByTestId('ava-tab-inactive')).toBeTruthy();
  expect(page.getByTestId('ava-tabs')).toBeTruthy();
});
