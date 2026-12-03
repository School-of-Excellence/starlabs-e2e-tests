// app-download-screen.spec.ts — XR group: the "content is only in the mobile app" screen
// (ExceptionalroutingComponent, the router's `**` wildcard).
//
// Reference: starlabs-angular specs/journals/2026-12-03-pull-qr-screen-store-buttons.md (pulled from
// feature/qr-screen-store-buttons @ c0185595).
//
// THE RULE the app computes:
//   - A path starting with one of `mobileRoutes` (/generalcontent/, /eiflix/, /content/, …) shows the app screen.
//     Anything else shows "Invalid URL" and redirects to /EISDashboard.
//   - The platform comes from the USER AGENT (android / ios / other), not the screen width:
//       Android (phone OR tablet)  → only the Google Play button, no QR codes
//       iOS                         → only the App Store button, no QR codes
//       other, wide screen          → the two QR codes (each also a link), no buttons
//       other, narrow screen        → both buttons (unknown OS)
//   The tablet line is c0185595's fix: an Android tablet is wide, and used to fall into the desktop QR view.
//
// Hook prefix: xr (exceptionalrouting). xr-store-android, xr-store-ios, xr-qr-android, xr-qr-ios.
//
// SEEDED WORLD: none. The screen reads nothing from Firestore and needs no sign-in; the inputs are the URL,
// the user agent and the viewport, which each describe sets.
//
// ANTI-CIRCULARITY: the test only picks a URL, a user agent and a viewport. Which links exist, which are
// visible and where they point are the app's own decision (detectPlatform + the device/media CSS + the store
// URLs in the component). The hrefs are asserted against the public store addresses, which the test does
// not hand to the app.
//
// NEGATIVE CONTROLS: every platform case asserts the OTHER platform's links are absent or hidden, and
// XR-05 proves a non-deep-link path never shows the download screen at all.
import { test, expect, Page } from '@playwright/test';
import { installAuthStubs } from './support/authroles';
import { attachConsoleGuard, assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';

const DEEP_LINK = '/generalcontent/xr-check';
const PLAY = /^https:\/\/play\.google\.com\/store\/apps\/details\?id=com\.soe\.launchyourlegacy$/;
const APPSTORE = /^https:\/\/apps\.apple\.com\/in\/app\/breakthroughs\/id1450187620$/;

const UA = {
  androidPhone: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  androidTablet: 'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  desktop: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
};

let guard: ConsoleGuard;

async function openDeepLink(page: Page): Promise<void> {
  guard = attachConsoleGuard(page);
  await installAuthStubs(page);
  // The QR images come from an external generator; keep the run offline and the console clean.
  await page.route('https://api.qrserver.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>' }));
  await page.goto(DEEP_LINK, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('app-exceptionalrouting h1'), 'the app-download screen renders').toHaveText(/Breakthroughs App/, { timeout: 30_000 });
}

test.afterEach(() => { if (guard) assertNoFatal(guard, 'app-download screen: no fatal console errors / pageerrors'); });

test.describe('XR — app-download screen: Android phone', () => {
  test.use({ userAgent: UA.androidPhone, viewport: { width: 390, height: 844 } });
  test('XR-01 an Android phone gets only the Google Play button, no QR codes', async ({ page }) => {
    await openDeepLink(page);
    await expect(page.getByTestId('xr-store-android')).toBeVisible();
    await expect(page.getByTestId('xr-store-android')).toHaveAttribute('href', PLAY);
    await expect(page.getByTestId('xr-store-ios'), 'XR-01: no App Store button on Android').toHaveCount(0);
    await expect(page.getByTestId('xr-qr-android'), 'XR-01: QR codes hidden on a phone').toBeHidden();
    await expect(page.getByTestId('xr-qr-ios')).toBeHidden();
  });
});

test.describe('XR — app-download screen: Android tablet (wide)', () => {
  test.use({ userAgent: UA.androidTablet, viewport: { width: 1280, height: 800 } });
  test('XR-02 an Android tablet gets its store button, not the desktop QR view', async ({ page }) => {
    await openDeepLink(page);
    await expect(page.getByTestId('xr-store-android'), 'XR-02: wide screen, but the UA says Android').toBeVisible();
    await expect(page.getByTestId('xr-store-ios')).toHaveCount(0);
    await expect(page.getByTestId('xr-qr-android'), 'XR-02: no QR codes on a tablet').toBeHidden();
    await expect(page.getByTestId('xr-qr-ios')).toBeHidden();
  });
});

test.describe('XR — app-download screen: iPhone', () => {
  test.use({ userAgent: UA.iphone, viewport: { width: 390, height: 844 } });
  test('XR-03 an iPhone gets only the App Store button, no QR codes', async ({ page }) => {
    await openDeepLink(page);
    await expect(page.getByTestId('xr-store-ios')).toBeVisible();
    await expect(page.getByTestId('xr-store-ios')).toHaveAttribute('href', APPSTORE);
    await expect(page.getByTestId('xr-store-android'), 'XR-03: no Google Play button on iOS').toHaveCount(0);
    await expect(page.getByTestId('xr-qr-ios')).toBeHidden();
    await expect(page.getByTestId('xr-qr-android')).toBeHidden();
  });
});

test.describe('XR — app-download screen: desktop', () => {
  test.use({ userAgent: UA.desktop, viewport: { width: 1280, height: 800 } });
  test('XR-04 a desktop shows both QR codes, each linking to its store, and no buttons', async ({ page }) => {
    await openDeepLink(page);
    await expect(page.getByTestId('xr-qr-android')).toBeVisible();
    await expect(page.getByTestId('xr-qr-android')).toHaveAttribute('href', PLAY);
    await expect(page.getByTestId('xr-qr-ios')).toBeVisible();
    await expect(page.getByTestId('xr-qr-ios')).toHaveAttribute('href', APPSTORE);
    await expect(page.getByTestId('xr-store-android'), 'XR-04: buttons are for phones and tablets').toBeHidden();
    await expect(page.getByTestId('xr-store-ios')).toBeHidden();
  });

  test('XR-05 a path that is not a mobile deep link shows "Invalid URL", never the download screen', async ({ page }) => {
    guard = attachConsoleGuard(page);
    await installAuthStubs(page);
    await page.goto('/xr-not-a-deeplink', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('app-exceptionalrouting .invalid h2')).toHaveText(/Invalid URL/, { timeout: 30_000 });
    await expect(page.getByTestId('xr-qr-android')).toHaveCount(0);
    await expect(page.getByTestId('xr-store-android')).toHaveCount(0);
    await expect(page.getByTestId('xr-store-ios')).toHaveCount(0);
  });
});

test.describe('XR — app-download screen: narrow screen, unknown OS', () => {
  test.use({ userAgent: UA.desktop, viewport: { width: 390, height: 844 } });
  test('XR-06 a narrow screen with an unknown OS shows both store buttons', async ({ page }) => {
    await openDeepLink(page);
    await expect(page.getByTestId('xr-store-android')).toBeVisible();
    await expect(page.getByTestId('xr-store-ios')).toBeVisible();
    await expect(page.getByTestId('xr-qr-android')).toBeHidden();
  });
});
