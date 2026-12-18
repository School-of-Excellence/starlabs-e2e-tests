// workshop-dashboard-top-tags-affiliate.spec.ts — the workshop dashboard's Top tags card: the "From affiliate" row
// (operator 2026-12-18: "in the Top tags i want to show the user from affiliate also … in the new_user_data we have affiliate").
//   WTA-01  The row: "From affiliate", "<n> · <pct>%" against a Firestore oracle (3 of 6 = 50%); it is NOT one of the
//           tag rows (the single tag row is unchanged) and the click hint shows
//   WTA-02  A click opens the side panel titled "From affiliate" with exactly the three affiliate sign-ups — never the
//           new user without an affiliate, the blank affiliate map, the metadata-only person or the non-enrolled one
//   WTA-03  A workshop whose enrolled people have no affiliate shows no row once new_user_data has landed, although
//           an affiliate sign-up exists in new_user_data (enrolled nowhere); the empty tag line stays, with no hint
//   WTA-04  In that panel each person shows who they came through (operator 2026-12-18): the affiliate's name read from
//           participant metadata by the saved id, else the saved email, else the code; the code after a name or email
//
// Recon: starlabs-angular src/app/New-Workshop/workshop-dashboard/
//   • workshop-dashboard.glance.ts — hasAffiliate (the new_user_data doc's `affiliate` map has a non-blank code,
//     profileid or email; moved-to-existing people still count) and affiliateEnrolled (one entry per enrolled person;
//     pct over Total Enrolled).
//   • workshop-dashboard.component.ts computeAffiliateRow — runs with the Top tags rows; empty until the one-time
//     new_user_data read is 'ready'; fills metrics 'fromAffiliate', which onMetricClick's generic branch opens
//     (heading = statusDisplayMap 'From affiliate', subtitle "All Participants - From affiliate").
//   • affiliateLine / affiliateOwnerIds (glance.ts) + loadAffiliateNames (component) — the names are read from
//     `participant metadata` when the panel opens; until then the line shows the email or code.
//   • workshop-dashboard.component.html — a div.wdx-gl-aff under the tag list (or the empty line), shown only when n > 0;
//     span[data-testid=wdash-side-affiliate] "Affiliate: <who>" + span wdash-side-affiliate-code " · <code>" on each card.
//
// Hook prefix: `wdash-*` (workshop-dashboard.component.html). wdash-top-tags-affiliate, -affiliate-count,
// wdash-side-affiliate and -affiliate-code are new with this change, so the hub-ahead guard (scripts/readiness/landed-specs.cjs) skips this FILE on app branches that predate it;
// the Top tags cases in workshop-dashboard-glance.spec.ts keep running there.
//
// THE WORLD (seedTopAffWorld in support/wshop.ts — its OWN run-tagged workshops; W_DASH and the glance worlds are untouched).
// Anti-circularity: the expected people and numbers are re-derived from the docs read back from Firestore, and the oracle
// is first pinned to the seeded shape, so a wrong seed cannot pass by agreeing with a wrong app.
import { test, expect, Page } from '@playwright/test';
import {
  installWshopStubs, loginAsWshopAdmin,
  wsTopAff, wsTopAffPeople, wsTopAffEnrolled, wsTopAffEnrolledId, TopAffPersonKey, seedTopAffWorld, clearTopAffWorld,
} from './support/wshop';
import { attachConsoleGuard, assertNoFatal, ConsoleGuard } from '../queue/support/console-guard';
import { getDoc } from '../queue/support/firestore-admin';

const P = wsTopAffPeople;
const sorted = (a: string[]) => [...a].sort((x, y) => x.localeCompare(y));
const nameOf = (pid: string) => (Object.values(P).find(p => p.id === pid)?.name) ?? `?${pid}`;

/** The rule, written again here: the affiliate map carries a non-blank code, profileid or email. */
function signedUpThroughAffiliate(nu: any): boolean {
  const a = nu?.affiliate;
  if (!a || typeof a !== 'object') return false;
  return ['code', 'profileid', 'email'].some(k => typeof a[k] === 'string' && a[k].trim() !== '');
}

interface Oracle { enrolled: string[]; affiliate: string[]; existing: number; pct: number; }

/** Read the workshop's enrolled docs and their new_user_data back from Firestore and derive what the card must show. */
async function oracle(w: 'AFF' | 'NONE'): Promise<Oracle> {
  const enrolled: string[] = [];
  for (const k of wsTopAffEnrolled[w]) {
    const e: any = await getDoc('workshop participant enrolled', wsTopAffEnrolledId(w, k));
    expect(e, `oracle: enrolled doc for ${k} on ${w}`).not.toBeNull();
    expect(e.workshopref?.id, `oracle: ${k}'s enrolment points at ${w}`).toBe(wsTopAff[w]);
    if (!enrolled.includes(e.profileid)) enrolled.push(e.profileid);
  }
  const affiliate: string[] = [];
  let existing = 0;
  for (const pid of enrolled) {
    const nu: any = await getDoc('new_user_data', pid);
    if (signedUpThroughAffiliate(nu)) affiliate.push(pid);
    if (!nu || nu.movedtoexist === true) existing++;
  }
  return { enrolled, affiliate, existing, pct: Math.round((affiliate.length / enrolled.length) * 100) };
}

async function openDashboard(page: Page, workshopId: string): Promise<void> {
  await page.goto(`/workshop_dashboard/${workshopId}`, { waitUntil: 'domcontentloaded' });
  await expect(page).toHaveURL(new RegExp(`workshop_dashboard/${workshopId}`), { timeout: 30_000 });
  await expect(page.locator('nav.wdx-nav'), 'the dashboard has loaded').toBeVisible({ timeout: 90_000 });
}

/** new_user_data has landed: the Existing Participants count (which it decides) shows the oracle's number. */
async function newUserDataLanded(page: Page, o: Oracle, what: string): Promise<void> {
  await expect(page.getByTestId('wdash-exist-users-count'), `${what}: new_user_data has landed (Existing Participants)`)
    .toHaveText(String(o.existing), { timeout: 90_000 });
}

const panelNames = async (page: Page) =>
  sorted((await page.locator('.participant-panel mat-card.participant-card .participant-name').allTextContents()).map(n => n.trim()));

test.describe('Workshop dashboard — Top tags: From affiliate', () => {
  let guard: ConsoleGuard;
  test.beforeAll(async () => { await clearTopAffWorld(); await seedTopAffWorld(); });
  test.afterAll(async () => { await clearTopAffWorld(); });
  test.beforeEach(async ({ page }) => {
    guard = attachConsoleGuard(page);
    await installWshopStubs(page);
  });
  test.afterEach(async () => {
    assertNoFatal(guard, 'top tags affiliate: no fatal console errors / pageerrors');
  });

  test('WTA-01 the From affiliate row: its count and percent, apart from the tag rows', async ({ page }) => {
    const o = await oracle('AFF');
    // Pinned to the seed: a wrong seed fails here, not as an app bug.
    expect(sorted(o.affiliate), 'WTA-01 oracle: the three affiliate sign-ups')
      .toEqual(sorted([P.affNew.id, P.affMoved.id, P.affEmail.id]));
    expect(o.enrolled.length, 'WTA-01 oracle: six enrolled').toBe(6);
    expect(o.pct, 'WTA-01 oracle: 3 of 6').toBe(50);

    await loginAsWshopAdmin(page);
    await openDashboard(page, wsTopAff.AFF);
    await newUserDataLanded(page, o, 'WTA-01');

    const card = page.getByTestId('wdash-top-tags');
    const row = page.getByTestId('wdash-top-tags-affiliate');
    await expect(row, 'WTA-01: one From affiliate row').toHaveCount(1, { timeout: 30_000 });
    await expect(card.getByTestId('wdash-top-tags-affiliate'), 'WTA-01: the row sits in the Top tags card').toHaveCount(1);
    await expect(row, 'WTA-01: labelled From affiliate').toContainText('From affiliate');
    await expect(page.getByTestId('wdash-top-tags-affiliate-count'), 'WTA-01: "<n> · <pct>%"')
      .toHaveText(`${o.affiliate.length} · ${o.pct}%`);

    // Not a tag: the one seeded tag is still the only tag row, with its own count.
    await expect(page.getByTestId('wdash-top-tag'), 'WTA-01: the tag rows are unchanged').toHaveCount(1);
    await expect(page.getByTestId('wdash-top-tag-name'), 'WTA-01: the tag row is the seeded tag').toHaveText([wsTopAff.TAG.name]);
    // affNew and plainNew carry the tag.
    await expect(page.getByTestId('wdash-top-tag-count'), 'WTA-01: the tag row counts its own people')
      .toHaveText([`2 · ${Math.round((2 / o.enrolled.length) * 100)}%`]);
    await expect(page.getByTestId('wdash-top-tags-empty'), 'WTA-01: no empty line').toHaveCount(0);
    await expect(card, 'WTA-01: the click hint').toContainText('click a tag to open its people');
  });

  test('WTA-02 a click opens exactly the people who signed up through an affiliate', async ({ page }) => {
    const o = await oracle('AFF');
    expect(sorted(o.affiliate), 'WTA-02 oracle: the three affiliate sign-ups')
      .toEqual(sorted([P.affNew.id, P.affMoved.id, P.affEmail.id]));

    await loginAsWshopAdmin(page);
    await openDashboard(page, wsTopAff.AFF);
    await newUserDataLanded(page, o, 'WTA-02');
    await expect(page.getByTestId('wdash-top-tags-affiliate'), 'WTA-02: the row is there').toHaveCount(1, { timeout: 30_000 });

    await page.getByTestId('wdash-top-tags-affiliate').click();
    await expect(page.getByTestId('wd-close-participant-panel-61'), 'WTA-02: the side panel opens').toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('wdash-panel-heading'), 'WTA-02: panel heading').toHaveText('From affiliate');
    await expect(page.getByTestId('wdash-panel-title'), 'WTA-02: panel subtitle').toContainText('From affiliate');
    await expect.poll(() => panelNames(page), { message: 'WTA-02: exactly the affiliate sign-ups', timeout: 30_000 })
      .toEqual(sorted(o.affiliate.map(nameOf)));
    // The negative controls, by name, so a failure says who leaked in.
    for (const k of ['plainNew', 'blankAff', 'meta', 'outsider'] as TopAffPersonKey[]) {
      await expect(page.locator('.participant-panel mat-card.participant-card .participant-name').filter({ hasText: P[k].name }),
        `WTA-02: ${k} is not listed`).toHaveCount(0);
    }
    await page.getByTestId('wd-close-participant-panel-61').click();
    await expect(page.locator('aside.participant-panel'), 'WTA-02: panel closed').not.toHaveClass(/panel-visible/);
  });

  test('WTA-03 no affiliate among the enrolled: no row, even with an affiliate sign-up elsewhere', async ({ page }) => {
    const o = await oracle('NONE');
    expect(o.affiliate, 'WTA-03 oracle: nobody enrolled here came through an affiliate').toEqual([]);
    const outsider: any = await getDoc('new_user_data', P.outsider.id);
    expect(signedUpThroughAffiliate(outsider), 'WTA-03 oracle: an affiliate sign-up exists in new_user_data').toBe(true);
    expect(o.enrolled, 'WTA-03 oracle: the outsider is not enrolled here').not.toContain(P.outsider.id);

    await loginAsWshopAdmin(page);
    await openDashboard(page, wsTopAff.NONE);
    await newUserDataLanded(page, o, 'WTA-03');
    await expect(page.getByTestId('wdash-top-tags-empty'), 'WTA-03: the empty tag line')
      .toHaveText('No tags on enrolled people yet.', { timeout: 30_000 });
    await expect(page.getByTestId('wdash-top-tags-affiliate'), 'WTA-03: no From affiliate row').toHaveCount(0);
    await expect(page.getByTestId('wdash-top-tags-affiliate-count'), 'WTA-03: no count').toHaveCount(0);
    await expect(page.getByTestId('wdash-top-tags'), 'WTA-03: no click hint').not.toContainText('click a tag to open its people');
  });

  test('WTA-04 each person in the panel shows who they came through: name, else email, else code', async ({ page }) => {
    const o = await oracle('AFF');
    // The expected line per person, re-derived from Firestore: the name behind the saved id, else the email, else the code.
    const want = new Map<string, { who: string; code: string }>();
    for (const pid of o.affiliate) {
      const a: any = (await getDoc('new_user_data', pid) as any)?.affiliate || {};
      const t = (v: any) => (typeof v === 'string' ? v.trim() : '');
      const owner: any = t(a.profileid) ? await getDoc('participant metadata', t(a.profileid)) : null;
      const who = t(owner?.name) || t(a.email) || t(a.code);
      want.set(pid, { who, code: t(a.code) && t(a.code) !== who ? t(a.code) : '' });
    }
    // Pinned to the seed: one person per fallback.
    expect(want.get(P.affMoved.id), 'WTA-04 oracle: affMoved → the owner\'s name').toEqual({ who: wsTopAff.OWNER.name, code: 'ZZ-AFTOWN-RDM' });
    expect(want.get(P.affEmail.id), 'WTA-04 oracle: affEmail → the email').toEqual({ who: wsTopAff.NOBODY.email, code: 'ZZ-AFTNOB-TLV' });
    expect(want.get(P.affNew.id), 'WTA-04 oracle: affNew → the code alone').toEqual({ who: 'ZZ-AFTNEW-KQP', code: '' });

    await loginAsWshopAdmin(page);
    await openDashboard(page, wsTopAff.AFF);
    await newUserDataLanded(page, o, 'WTA-04');
    await expect(page.getByTestId('wdash-top-tags-affiliate'), 'WTA-04: the row is there').toHaveCount(1, { timeout: 30_000 });
    await page.getByTestId('wdash-top-tags-affiliate').click();
    await expect(page.getByTestId('wdash-panel-heading'), 'WTA-04: the From affiliate panel').toHaveText('From affiliate', { timeout: 30_000 });

    const card = (k: TopAffPersonKey) => page.locator('.participant-panel mat-card.participant-card').filter({ hasText: P[k].name });
    for (const k of ['affMoved', 'affEmail', 'affNew'] as TopAffPersonKey[]) {
      const w = want.get(P[k].id)!;
      await expect(card(k), `WTA-04: ${k}'s card`).toHaveCount(1, { timeout: 30_000 });
      // The name arrives with a read made when the panel opens: wait for the final text.
      await expect(card(k).getByTestId('wdash-side-affiliate'), `WTA-04: ${k}'s line`)
        .toHaveText(`Affiliate: ${w.who}${w.code ? ` · ${w.code}` : ''}`, { timeout: 30_000 });
      await expect(card(k).getByTestId('wdash-side-affiliate-code'), `WTA-04: ${k}'s code part`).toHaveCount(w.code ? 1 : 0);
      if (w.code) await expect(card(k).getByTestId('wdash-side-affiliate-code')).toHaveText(`· ${w.code}`);
    }
    // The raw ids never show.
    await expect(page.locator('.participant-panel'), 'WTA-04: no raw affiliate id').not.toContainText(wsTopAff.OWNER.id);
    await expect(page.locator('.participant-panel'), 'WTA-04: no raw unknown id').not.toContainText(wsTopAff.NOBODY.id);
    await page.getByTestId('wd-close-participant-panel-61').click();
    await expect(page.locator('aside.participant-panel'), 'WTA-04: panel closed').not.toHaveClass(/panel-visible/);

    // Only in this panel: Total Enrolled lists the same people without the line.
    await page.getByTestId('wd-on-metric-click-6').click();
    await expect(page.getByTestId('wd-close-participant-panel-61'), 'WTA-04: Total Enrolled opens').toBeVisible({ timeout: 30_000 });
    await expect(card('affMoved'), 'WTA-04: affMoved is in Total Enrolled').toHaveCount(1, { timeout: 30_000 });
    await expect(page.locator('.participant-panel').getByTestId('wdash-side-affiliate'), 'WTA-04: no affiliate line elsewhere').toHaveCount(0);
  });
});
