// notification-dialog-redesign.spec.ts — the redesigned Notification dialog (ah-notification, operator-approved mockup
// 2026-12-18: starlabs-angular specs/journals/2026-12-18-notification-dialog-redesign/), opened from /newusersprofile.
//
// Hooks: `ahn-*` (ah-notification.component.html), plus the new users screen's `new-*` to open the dialog. Its own
// file: the hub-ahead guard skips the whole file on app branches without the redesign's hooks.
// The app-checkbox rules live in notification-app-checkboxes.spec.ts (WNA) and the Missed mark in
// notification-schedule-missed.spec.ts (WNS).
//
// THE RULES UNDER TEST
//   · Header: "N people will get this", a list to open, Compose / Saved tabs; × and Cancel close it.
//   · The footer says what is missing or who gets it; the main button is "Send now to …" or "Schedule for …".
//   · Image: over 1 MB is refused with a message; a chosen image can be removed.
//   · Save for later keeps subtitle, link, pop-up and list switches and the apps; nothing is scheduled.
//   · Later: a past time is refused; a future one is saved scheduled (schedule true, sent false, the time, the people)
//     and the Saved tab opens; the row's cancel turns the schedule off.
//   · Saved list: search, filters (Scheduled / Missed / Sent / Saved / All), pages of 10, empty state, and per row
//     Schedule (Compose with Later), Edit (Save changes), Send now (sends it from this screen), Delete.
//   · Images (operator 2026-12-18 "fix both"): a chosen image that fails to upload stops Save / Schedule with a
//     message — before, it was saved or scheduled without the image and nobody was told. Scheduling with an image
//     stores its link. "Send now" on a saved notification (from the list, or after Edit) keeps its image: the dialog
//     hands the screen the saved image as a file, the way the screens upload a newly chosen one — before, the link
//     failed their upload and the image was dropped. An image that cannot be fetched stops the send with a message.
//     Storage here is the emulator's (CI starts it); the seeded image links are answered by the test itself.
//   · Editing a saved one: "keep in list" off stays off (it used to turn itself back on), removing its image saves it
//     with none, Schedule (clock) re-schedules that same one (no copy), and Send now on a scheduled one turns its
//     schedule off so the 5-minute job cannot send it a second time.
import { test, expect, Page } from '@playwright/test';
import { wsAddNames, installWshopStubs, loginAsWshopAdmin } from './support/wshop';
import { attachConsoleGuard, assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';
import { db, queryWhere } from '../queue/support/firestore-admin';

const RUN = process.env.WSHOP_RUNID || 'wshop';
const USERS_ROW = 'table.users-table tr.mat-mdc-row, table.users-table tr[mat-row]';
const TAG = `WND ${RUN}`;   // every title this file writes or seeds starts with this
const HOUR = 60 * 60 * 1000;
const PNG_1PX = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

// Two groups, so the list counts (WND-04) never depend on the row actions (WND-05) or on what WND-02/03 write.
const SEED_NAMES = ['list scheduled', 'list missed', 'list sent',
  ...Array.from({ length: 10 }, (_, i) => `list filler ${i + 1}`),
  'act edit me', 'act delete me', 'act send me',
  'img send me', 'img edit me', 'img broken',
  'edit keep off', 'edit reschedule', 'edit scheduled send'];
// Seeded image links, answered by serveSeedImages(): nothing leaves the machine.
const IMG_URL = 'https://wnd-images.test/v0/b/test-bucket/o/Notification%20Images%2F2026-01-01T00%3A00%3A00.000Zdot.png?alt=media';
const BROKEN_IMG_URL = 'https://wnd-images.test/v0/b/test-bucket/o/Notification%20Images%2Fgone.png?alt=media';
/** A link the screen's upload produced (Storage emulator or real bucket), never the seeded one handed back. */
const UPLOADED_IMAGE = /^https?:\/\/(?!wnd-images\.test)[^/]+\/v0\/b\/[^/]+\/o\/Notification%20Images%2F/;
const seedId = (name: string) => `${RUN}_wnd_${name.replace(/\s+/g, '_')}`;

async function seed(): Promise<void> {
  const col = (db() as any).collection('savednotifications');
  const now = Date.now();
  for (const [i, name] of SEED_NAMES.entries()) {
    const extra: Record<string, unknown> =
      name === 'list scheduled' ? { schedule: true, sent: false, scheduledat: new Date(now + 24 * HOUR), profiles: [`${RUN}_nu_a`] }
      : name === 'list missed' ? { schedule: true, sent: false, scheduledat: new Date(now - 2 * HOUR), profiles: [`${RUN}_nu_a`] }
      : name === 'list sent' ? { schedule: false, sent: true, scheduledat: new Date(now - HOUR), sentat: new Date(now - HOUR) }
      : name === 'img broken' ? { notificationimage: BROKEN_IMG_URL }
      : name === 'edit keep off' ? { logged: false, notificationimage: IMG_URL }
      : name === 'edit scheduled send' ? { schedule: true, sent: false, scheduledat: new Date(now + 24 * HOUR), profiles: [`${RUN}_nu_a`] }
      : name.startsWith('img ') ? { notificationimage: IMG_URL }
      : {};
    await col.doc(seedId(name)).set({
      title: `${TAG} ${name}`, subtitle: '', message: `Seeded row ${name}.`, landingpage: '', broadcastname: '',
      sticky: false, logged: true, receivingapp: 'breakthroughsapp', notificationimage: null,
      created: new Date(now - i * 1000), ...extra,
    });
  }
}

/** Removes every saved notification and record this file made (seeded or written through the dialog). */
async function cleanup(): Promise<void> {
  for (const coll of ['savednotifications', 'notificationrecord']) {
    const docs = await queryWhere(coll, [['title', '>=', TAG], ['title', '<=', `${TAG}\uf8ff`]]);
    for (const d of docs) await (db() as any).collection(coll).doc(d.id).delete();
  }
}

async function savedByTitle(title: string): Promise<any[]> {
  return queryWhere('savednotifications', [['title', '==', title]]);
}

/** Ticks NU Alpha on the new users screen and opens the Notification dialog for them. */
async function openDialog(page: Page): Promise<void> {
  await page.goto('/newusersprofile', { waitUntil: 'domcontentloaded' });
  const row = page.locator(USERS_ROW).filter({ hasText: wsAddNames.nuAlpha });
  await expect(row, 'the table must render').toHaveCount(1, { timeout: 30_000 });
  await row.getByTestId('new-change-selection-24').locator('input').click();
  await page.getByTestId('new-toggle-comm-31').click();
  await page.getByTestId('new-send-notificationin-breakthrough-34').click();
  await expect(page.getByTestId('ahn-apps'), 'the Notification dialog opens').toBeVisible({ timeout: 30_000 });
}

/** Saved tab, searched down to this file's rows. (The app checkboxes live on the Compose tab only: whether the
 *  dialog is open is read from its header ×, `ahn-close`, which both tabs show.) */
async function openSaved(page: Page, search: string = TAG): Promise<void> {
  await page.getByTestId('ahn-tab-saved').click();
  await page.getByTestId('ahn-table-filter').fill(search);
}

/** Answers the seeded image links (cross-origin, as Storage does): the good one with a PNG, the broken one 404. */
async function serveSeedImages(page: Page): Promise<void> {
  const cors = { 'access-control-allow-origin': '*' };
  await page.route('https://wnd-images.test/**', route => route.request().url().includes('gone.png')
    ? route.fulfill({ status: 404, headers: cors, body: 'not found' })
    : route.fulfill({ status: 200, headers: cors, contentType: 'image/png', body: PNG_1PX }));
}

/** Makes every image upload to Storage fail (403, so the SDK gives up at once instead of retrying). */
async function failImageUploads(page: Page): Promise<() => Promise<void>> {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PUT,OPTIONS' };
  const upload = /\/v0\/b\/[^/]+\/o(\?|$)/;
  const handler = async (route: any) => {
    const method = route.request().method();
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (method === 'POST') return route.fulfill({ status: 403, headers: cors, contentType: 'application/json',
      body: JSON.stringify({ error: { code: 403, message: 'Permission denied.' } }) });
    return route.fallback();
  };
  await page.route(upload, handler);
  return () => page.unroute(upload, handler);
}

/** A date input value for tomorrow. */
function tomorrowText(): string {
  const t = new Date(Date.now() + 24 * HOUR);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
}

/** The dialog's messages stay until OK is pressed; press it so the message cannot cover the next button. */
async function dismissMessage(page: Page): Promise<void> {
  const ok = page.locator('.mat-mdc-snack-bar-container button, .mat-mdc-snack-bar-action');
  await ok.first().click();
  await expect(page.locator('.mat-mdc-snack-bar-container')).toHaveCount(0);
}

async function recordsTitled(title: string): Promise<any[]> {
  return queryWhere('notificationrecord', [['title', '==', title]]);
}

const rowNamed = (page: Page, name: string) => page.getByTestId('ahn-saved-row').filter({ hasText: `${TAG} ${name}` });

test.describe('Notification dialog — redesign', () => {
  let guard: ConsoleGuard;
  let expectedErrors: RegExp[] = [];   // console errors a case provokes on purpose
  test.beforeAll(async () => { await cleanup(); await seed(); });
  test.afterAll(() => cleanup());
  test.beforeEach(async ({ page }) => {
    guard = attachConsoleGuard(page);
    expectedErrors = [];
    page.on('dialog', d => d.accept());   // "Are you sure…" confirms and the screen's "sent" alert
    await installWshopStubs(page);
    await loginAsWshopAdmin(page);
  });
  test.afterEach(() => assertNoFatal(guard, 'notification dialog redesign: no fatal console errors / pageerrors', expectedErrors));

  test('WND-01 header, people list, tabs, footer guidance and closing', async ({ page }) => {
    await openDialog(page);
    await expect(page.getByTestId('ahn-people-count'), 'WND-01: one person selected').toHaveText(/^\s*1 person will get this\s*$/);
    await expect(page.getByTestId('ahn-recipients')).toHaveCount(0);
    await page.getByTestId('ahn-recipients-toggle').click();
    await expect(page.getByTestId('ahn-recipients'), 'WND-01: the list names them').toContainText(wsAddNames.nuAlpha);
    await page.getByTestId('ahn-recipients-toggle').click();
    await expect(page.getByTestId('ahn-recipients')).toHaveCount(0);

    // Footer guidance, in order of what is missing.
    const note = page.getByTestId('ahn-foot-note');
    await expect(note).toHaveText('Add a title and a message to continue.');
    await expect(page.getByTestId('ahn-send-now')).toBeDisabled();
    await expect(page.getByTestId('ahn-save')).toBeDisabled();
    await page.getByTestId('ahn-title').fill(`${TAG} draft`);
    await page.getByTestId('ahn-message').fill('Hello there.');
    await expect(note).toHaveText('Goes to 1 person in Breakthroughs.');
    await expect(page.getByTestId('ahn-send-now'), 'WND-01: the main button names the people').toHaveText(/Send now to 1 person/);
    await page.getByTestId('ahn-app-eiflix').click();
    await expect(note).toHaveText('Goes to 1 person in Breakthroughs and EiFlix.');
    await page.getByTestId('ahn-app-breakthroughs').click();
    await page.getByTestId('ahn-app-eiflix').click();
    await expect(note, 'WND-01 [NEGATIVE CONTROL] no app').toHaveText('Choose an app to continue.');
    await page.getByTestId('ahn-app-breakthroughs').click();

    // Tabs keep what was typed.
    await page.getByTestId('ahn-tab-saved').click();
    await expect(page.getByTestId('ahn-title')).toHaveCount(0);
    await page.getByTestId('ahn-tab-compose').click();
    await expect(page.getByTestId('ahn-title')).toHaveValue(`${TAG} draft`);

    // × closes it; Cancel closes it. [NEGATIVE CONTROL] Nothing is saved or sent: the old × closed with an empty result,
    // which the screen read as "send" (an empty notification record).
    await page.getByTestId('ahn-close').click();
    await expect(page.getByTestId('ahn-apps')).toHaveCount(0);
    await openDialog(page);
    await page.getByTestId('ahn-title').fill(`${TAG} draft`);
    await page.getByTestId('ahn-cancel').click();
    await expect(page.getByTestId('ahn-apps')).toHaveCount(0);
    await page.waitForTimeout(1500);   // give a wrongly-started send time to write
    expect(await savedByTitle(`${TAG} draft`), 'WND-01: closing saves nothing').toHaveLength(0);
    expect(await queryWhere('notificationrecord', [['title', '==', `${TAG} draft`]]), 'WND-01: closing sends nothing').toHaveLength(0);
    expect(await queryWhere('notificationrecord', [['profileid', 'array-contains', `${RUN}_nu_a`], ['title', '==', '']]),
      'WND-01: no empty record either').toHaveLength(0);
  });

  test('WND-02 image checks, then Save for later keeps every option', async ({ page }) => {
    await openDialog(page);
    const title = `${TAG} saved for later`;
    await page.getByTestId('ahn-image-input').setInputFiles({ name: 'big.png', mimeType: 'image/png', buffer: Buffer.alloc(1024 * 1024 + 10) });
    await expect(page.getByTestId('ahn-image-error'), 'WND-02: over 1 MB is refused').toContainText('Choose one under 1 MB');
    await expect(page.getByTestId('ahn-image-remove')).toHaveCount(0);
    await page.getByTestId('ahn-image-input').setInputFiles({ name: 'dot.png', mimeType: 'image/png', buffer: PNG_1PX });
    await expect(page.getByTestId('ahn-image-error')).toHaveCount(0);
    await page.getByTestId('ahn-image-remove').click();
    await expect(page.getByTestId('ahn-image-remove'), 'WND-02: the image is removed').toHaveCount(0);

    await page.getByTestId('ahn-title').fill(title);
    await page.getByTestId('ahn-subtitle').fill('A subtitle');
    await page.getByTestId('ahn-message').fill('Kept for later.');
    await page.getByTestId('ahn-landing').fill('app://sessions');
    await page.getByTestId('ahn-sticky').check();
    await page.getByTestId('ahn-logged').uncheck();
    await page.getByTestId('ahn-app-eiflix').click();
    await page.getByTestId('ahn-save').click();

    await expect.poll(async () => (await savedByTitle(title)).length, { message: 'WND-02: saved once', timeout: 30_000 }).toBe(1);
    const [doc] = await savedByTitle(title);
    expect(doc).toMatchObject({ subtitle: 'A subtitle', message: 'Kept for later.', landingpage: 'app://sessions',
      sticky: true, logged: false, receivingapp: 'breakthroughsapp,eiflixapp', notificationimage: null });
    expect((doc as any).schedule, 'WND-02 [NEGATIVE CONTROL] not scheduled').toBeUndefined();
    await expect(page.getByTestId('ahn-title'), 'WND-02: the form is cleared').toHaveValue('');
  });

  test('WND-03 Later: a past time is refused, a future one is scheduled; cancel and re-open from the list', async ({ page }) => {
    await openDialog(page);
    const title = `${TAG} scheduled from compose`;
    await page.getByTestId('ahn-title').fill(title);
    await page.getByTestId('ahn-message').fill('See you tomorrow.');
    await page.getByTestId('ahn-when-later').click();
    await expect(page.getByTestId('ahn-send-now')).toHaveCount(0);

    // [NEGATIVE CONTROL] earlier today is refused.
    await page.getByTestId('ahn-later-time').fill('00:00');
    await expect(page.getByTestId('ahn-later-error')).toHaveText('Pick a time in the future.');
    await expect(page.getByTestId('ahn-schedule')).toBeDisabled();

    const tomorrow = new Date(Date.now() + 24 * HOUR);
    const pad = (n: number) => String(n).padStart(2, '0');
    await page.getByTestId('ahn-later-date').fill(`${tomorrow.getFullYear()}-${pad(tomorrow.getMonth() + 1)}-${pad(tomorrow.getDate())}`);
    await page.getByTestId('ahn-later-time').fill('10:00');
    await expect(page.getByTestId('ahn-later-error')).toHaveCount(0);
    await expect(page.getByTestId('ahn-schedule'), 'WND-03: the button names the time').toHaveText(/Schedule for \w{3} \d{1,2} \w{3}, 10:00 AM/);
    await page.getByTestId('ahn-schedule').click();

    await expect.poll(async () => (await savedByTitle(title)).length, { message: 'WND-03: scheduled once', timeout: 30_000 }).toBe(1);
    const [doc] = await savedByTitle(title) as any[];
    expect(doc).toMatchObject({ schedule: true, sent: false, receivingapp: 'breakthroughsapp' });
    expect(doc.profiles, 'WND-03: the selected person').toHaveLength(1);
    const at = doc.scheduledat.toDate().getTime();
    expect(at, 'WND-03: tomorrow').toBeGreaterThan(Date.now() + 2 * HOUR);
    expect(at).toBeLessThan(Date.now() + 48 * HOUR);

    // The Saved tab opens on its own; the row is Scheduled; cancel turns it off.
    await page.getByTestId('ahn-table-filter').fill(title);
    const row = page.getByTestId('ahn-saved-row').filter({ hasText: title });
    await expect(row.getByTestId('ahn-status-scheduled')).toBeVisible({ timeout: 30_000 });
    await row.getByTestId('ahn-row-cancel-schedule').click();
    await expect(row.getByTestId('ahn-status-saved'), 'WND-03: schedule turned off').toBeVisible({ timeout: 30_000 });
    await expect.poll(async () => ((await savedByTitle(title))[0] as any).schedule).toBe(false);

    // Schedule (clock) opens it in Compose with Later; Cancel edit clears the form.
    await row.getByTestId('ahn-row-schedule').click();
    await expect(page.getByTestId('ahn-edit-banner')).toContainText(title);
    await expect(page.getByTestId('ahn-title')).toHaveValue(title);
    await expect(page.getByTestId('ahn-schedule')).toBeVisible();
    await page.getByTestId('ahn-when-now').click();
    await expect(page.getByTestId('ahn-send-now')).toBeVisible();
    await page.getByTestId('ahn-cancel-edit').click();
    await expect(page.getByTestId('ahn-edit-banner')).toHaveCount(0);
    await expect(page.getByTestId('ahn-title')).toHaveValue('');
  });

  test('WND-04 Saved list: search, filters, pages, empty state', async ({ page }) => {
    await openDialog(page);
    await openSaved(page, `${TAG} list`);
    const rows = page.getByTestId('ahn-saved-row');
    await expect(rows, 'WND-04: first page of the 13 seeded list rows').toHaveCount(10, { timeout: 30_000 });
    await page.getByTestId('ahn-saved-next').click();
    await expect(rows, 'WND-04: second page').toHaveCount(3);
    await page.getByTestId('ahn-saved-prev').click();
    await expect(rows).toHaveCount(10);

    await page.getByTestId('ahn-filter-scheduled').click();
    await expect(rows).toHaveCount(1);
    await expect(rowNamed(page, 'list scheduled').getByTestId('ahn-status-scheduled')).toBeVisible();
    await page.getByTestId('ahn-filter-missed').click();
    await expect(rows).toHaveCount(1);
    await expect(rowNamed(page, 'list missed').getByTestId('ahn-schedule-missed')).toBeVisible();
    await page.getByTestId('ahn-filter-sent').click();
    await expect(rows).toHaveCount(1);
    await expect(rowNamed(page, 'list sent').getByTestId('ahn-status-sent')).toBeVisible();
    await page.getByTestId('ahn-filter-saved').click();
    await expect(rows, 'WND-04: the ten only-saved rows').toHaveCount(10);
    await expect(page.getByTestId('ahn-saved-next')).toHaveCount(0);
    await page.getByTestId('ahn-filter-all').click();
    await expect(rows).toHaveCount(10);

    await page.getByTestId('ahn-table-filter').fill(`${TAG} list filler 3`);
    await expect(rows).toHaveCount(1);
    await page.getByTestId('ahn-table-filter').fill(`${TAG} no such notification`);
    await expect(page.getByTestId('ahn-saved-empty'), 'WND-04 [NEGATIVE CONTROL] nothing matches')
      .toHaveText(/Nothing matches this search or filter\./);
  });

  test('WND-05 Saved row actions: edit and save changes, delete, send now', async ({ page }) => {
    await openDialog(page);
    await openSaved(page, `${TAG} act`);

    // Edit → Save changes updates that saved notification.
    await rowNamed(page, 'act edit me').getByTestId('ahn-row-edit').click();
    await expect(page.getByTestId('ahn-edit-banner')).toContainText(`${TAG} act edit me`);
    await expect(page.getByTestId('ahn-save')).toHaveText(/Save changes/);
    await page.getByTestId('ahn-message').fill('Edited message.');
    await page.getByTestId('ahn-save').click();
    await expect.poll(async () => ((await savedByTitle(`${TAG} act edit me`))[0] as any)?.message,
      { message: 'WND-05: the change is saved', timeout: 30_000 }).toBe('Edited message.');

    // Delete (after "Are you sure?") removes it.
    await openSaved(page, `${TAG} act`);
    await rowNamed(page, 'act delete me').getByTestId('ahn-row-delete').click();
    await expect(rowNamed(page, 'act delete me')).toHaveCount(0, { timeout: 30_000 });
    expect(await savedByTitle(`${TAG} act delete me`), 'WND-05: deleted').toHaveLength(0);

    // Send now (after "Are you sure?") sends it from this screen to the selected person.
    await rowNamed(page, 'act send me').getByTestId('ahn-row-send').click();
    await expect(page.getByTestId('ahn-close'), 'WND-05: the dialog closes').toHaveCount(0, { timeout: 30_000 });
    await expect.poll(async () => (await queryWhere('notificationrecord', [['title', '==', `${TAG} act send me`]])).length,
      { message: 'WND-05: a notification record is written', timeout: 30_000 }).toBe(1);
  });

  test('WND-06 an image that fails to upload stops Save and Schedule; once it uploads, it is scheduled with the image', async ({ page }) => {
    expectedErrors = [/Image upload failed/, /status of 403/];
    await openDialog(page);
    const title = `${TAG} scheduled with image`;
    const stopUploads = await failImageUploads(page);
    await page.getByTestId('ahn-image-input').setInputFiles({ name: 'dot.png', mimeType: 'image/png', buffer: PNG_1PX });
    await page.getByTestId('ahn-title').fill(title);
    await page.getByTestId('ahn-message').fill('With a picture.');

    // [NEGATIVE CONTROL] Save for later: stopped, told, nothing saved, the form kept.
    await page.getByTestId('ahn-save').click();
    await expect(page.getByTestId('ahn-image-error'), 'WND-06: the failed upload is shown')
      .toHaveText("The image didn't upload. Try again, or remove it.", { timeout: 30_000 });
    await expect(page.getByTestId('ahn-title')).toHaveValue(title);
    await expect(page.getByTestId('ahn-image-remove'), 'WND-06: the chosen image is kept').toBeVisible();
    await dismissMessage(page);

    // [NEGATIVE CONTROL] Schedule: stopped the same way.
    await page.getByTestId('ahn-when-later').click();
    await page.getByTestId('ahn-later-date').fill(tomorrowText());
    await page.getByTestId('ahn-later-time').fill('10:00');
    await page.getByTestId('ahn-schedule').click();
    await expect(page.getByTestId('ahn-image-error')).toHaveText("The image didn't upload. Try again, or remove it.");
    await expect(page.locator('.mat-mdc-snack-bar-container').last()).toContainText("The image didn't upload, so nothing was saved");
    await dismissMessage(page);
    await page.waitForTimeout(1500);   // give a wrong save time to land
    expect(await savedByTitle(title), 'WND-06: nothing saved or scheduled without the image').toHaveLength(0);

    // Uploads work again → Schedule stores the image link.
    await stopUploads();
    await page.getByTestId('ahn-schedule').click();
    await expect.poll(async () => (await savedByTitle(title)).length, { message: 'WND-06: scheduled once', timeout: 30_000 }).toBe(1);
    const [doc] = await savedByTitle(title) as any[];
    expect(doc).toMatchObject({ schedule: true, sent: false });
    expect(doc.notificationimage, 'WND-06: scheduled with the uploaded image').toMatch(UPLOADED_IMAGE);
  });

  test('WND-07 Send now on a saved notification keeps its image (from the list and after Edit); a missing image stops it', async ({ page }) => {
    expectedErrors = [/Saved image download failed/, /status of 404/];
    await serveSeedImages(page);
    await openDialog(page);
    await openSaved(page, `${TAG} img`);

    // [NEGATIVE CONTROL] its image cannot be fetched → not sent, the dialog stays, the admin is told.
    await rowNamed(page, 'img broken').getByTestId('ahn-row-send').click();
    await expect(page.locator('.mat-mdc-snack-bar-container').last(), 'WND-07: told why')
      .toContainText("Couldn't get this notification's image", { timeout: 30_000 });
    await expect(page.getByTestId('ahn-close'), 'WND-07: the dialog stays open').toBeVisible();
    await dismissMessage(page);
    await page.waitForTimeout(1500);
    expect(await recordsTitled(`${TAG} img broken`), 'WND-07: nothing sent').toHaveLength(0);

    // From the list: sent with its image (uploaded again by the screen, like a newly chosen one).
    await rowNamed(page, 'img send me').getByTestId('ahn-row-send').click();
    await expect(page.getByTestId('ahn-close'), 'WND-07: the dialog closes').toHaveCount(0, { timeout: 30_000 });
    await expect.poll(async () => ((await recordsTitled(`${TAG} img send me`))[0] as any)?.notificationimage ?? null,
      { message: 'WND-07: sent from the list with its image', timeout: 30_000 }).toMatch(UPLOADED_IMAGE);

    // After Edit, Send now: the kept image goes too.
    await openDialog(page);
    await openSaved(page, `${TAG} img`);
    await rowNamed(page, 'img edit me').getByTestId('ahn-row-edit').click();
    await expect(page.getByTestId('ahn-image-remove'), 'WND-07: the saved image is shown').toBeVisible();
    await page.getByTestId('ahn-send-now').click();
    await expect(page.getByTestId('ahn-close'), 'WND-07: the dialog closes').toHaveCount(0, { timeout: 30_000 });
    await expect.poll(async () => ((await recordsTitled(`${TAG} img edit me`))[0] as any)?.notificationimage ?? null,
      { message: 'WND-07: sent after Edit with its image', timeout: 30_000 }).toMatch(UPLOADED_IMAGE);
  });

  test('WND-08 editing a saved one: keep-in-list off stays off, image removed, re-scheduled in place, Send now ends its schedule', async ({ page }) => {
    await serveSeedImages(page);
    await openDialog(page);

    // "Keep in list" off is shown off and kept off; removing its image saves it with none.
    await openSaved(page, `${TAG} edit`);
    await rowNamed(page, 'edit keep off').getByTestId('ahn-row-edit').click();
    await expect(page.getByTestId('ahn-edit-banner')).toContainText(`${TAG} edit keep off`);
    await expect(page.getByTestId('ahn-logged'), 'WND-08: keep-in-list stays off').not.toBeChecked();
    await page.getByTestId('ahn-image-remove').click();
    await expect(page.getByTestId('ahn-image-remove')).toHaveCount(0);
    await page.getByTestId('ahn-save').click();
    await expect.poll(async () => {
      const [d] = await savedByTitle(`${TAG} edit keep off`) as any[];
      return d ? d.notificationimage : 'no such notification';
    }, { message: 'WND-08: saved without its image', timeout: 30_000 }).toBeNull();
    const [kept] = await savedByTitle(`${TAG} edit keep off`) as any[];
    expect(kept.logged, 'WND-08 [NEGATIVE CONTROL] not turned back on').toBe(false);
    await dismissMessage(page);

    // Schedule (clock) on a saved one re-schedules that same notification: no copy.
    await openSaved(page, `${TAG} edit`);
    await rowNamed(page, 'edit reschedule').getByTestId('ahn-row-schedule').click();
    await page.getByTestId('ahn-later-date').fill(tomorrowText());
    await page.getByTestId('ahn-later-time').fill('10:00');
    await page.getByTestId('ahn-schedule').click();
    await expect.poll(async () => ((await savedByTitle(`${TAG} edit reschedule`))[0] as any)?.schedule ?? null,
      { message: 'WND-08: re-scheduled', timeout: 30_000 }).toBe(true);
    const again = await savedByTitle(`${TAG} edit reschedule`) as any[];
    expect(again, 'WND-08 [NEGATIVE CONTROL] the same one, not a copy').toHaveLength(1);
    expect(again[0].scheduledat.toDate().getTime()).toBeGreaterThan(Date.now() + 2 * HOUR);
    await dismissMessage(page);

    // Send now on a scheduled one: sent, and its schedule is off (the 5-minute job will not send it again).
    await openSaved(page, `${TAG} edit`);
    await rowNamed(page, 'edit scheduled send').getByTestId('ahn-row-edit').click();
    await expect(page.getByTestId('ahn-schedule'), 'WND-08: a scheduled one opens on Later').toBeVisible();
    await page.getByTestId('ahn-when-now').click();
    await page.getByTestId('ahn-send-now').click();
    await expect(page.getByTestId('ahn-close'), 'WND-08: the dialog closes').toHaveCount(0, { timeout: 30_000 });
    await expect.poll(async () => (await recordsTitled(`${TAG} edit scheduled send`)).length,
      { message: 'WND-08: sent now', timeout: 30_000 }).toBe(1);
    await expect.poll(async () => ((await savedByTitle(`${TAG} edit scheduled send`))[0] as any)?.schedule,
      { message: 'WND-08: its schedule is off', timeout: 30_000 }).toBe(false);
  });
});
