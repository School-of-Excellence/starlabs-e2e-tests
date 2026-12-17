#!/usr/bin/env node
// @ts-check
/**
 * plan-parts.cjs — split a slow suite into parts that run at the same time, each on its own machine.
 *
 * Used by .github/workflows/web-e2e.yml (job `plan`). run-isolated.sh runs every spec FILE on its own fresh seed, so the
 * files of a suite can be shared out in any way; this only decides which machine runs which file.
 *
 *   node scripts/ci/plan-parts.cjs --suite workshops [--only "a.spec.ts b.spec.ts"]
 *     stdout: [{"part":"1-of-5","only":"workshops/a.spec.ts …"}, …]  — one entry per machine
 *             [{"part":"","only":"<--only>"}]                        — a suite that is not split, or a chosen subset
 *
 *   node scripts/ci/plan-parts.cjs --suite workshops --only "<a part's files>" --planned '<the whole plan>'
 *     stdout: the part's files, corrected for this checkout. "Re-run failed jobs" keeps the old plan but clones hub main
 *     again, so a spec renamed or added in between would be in no part: every part runs such a file. Never re-plan inside
 *     a part: one renamed file moves dozens of others to another part.
 *
 * ci/suite-parts.json holds, per split suite, how many parts and the seconds each file took in CI. Files are handed out
 * longest first, always to the part with the least work. A file with no time yet (new) counts as the median, so it runs
 * without anyone touching the list. The times only balance the parts; refresh them when the parts drift apart:
 *
 *   gh api repos/School-of-Excellence/starlabs-angular/actions/jobs/<job id>/logs > part1.log   (one per part)
 *   node scripts/ci/plan-parts.cjs --suite workshops --learn part1.log part2.log …
 */
'use strict';

const fs = require('fs');
const path = require('path');

const HUB = path.join(__dirname, '..', '..');
const CONFIG = path.join(HUB, 'ci', 'suite-parts.json');

/** Every *.spec.ts under <hub>/<suite>, as run-isolated.sh finds them: sorted, relative to the hub. */
function specFiles(hub, suite) {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(path.join(hub, dir), { withFileTypes: true })) {
      const rel = `${dir}/${e.name}`;
      if (e.isDirectory()) walk(rel);
      else if (e.name.endsWith('.spec.ts')) out.push(rel);
    }
  };
  walk(suite);
  return out.sort();
}

function median(numbers) {
  const s = [...numbers].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 60;
}

/** Shares [files] over [count] parts: [{files, seconds}], never an empty part. */
function share(files, count, seconds = {}) {
  const fallback = median(Object.values(seconds));
  const cost = (f) => seconds[f] ?? fallback;
  const parts = Array.from({ length: Math.max(1, Math.min(count, files.length)) }, () => ({ files: [], seconds: 0 }));
  for (const f of [...files].sort((a, b) => cost(b) - cost(a) || (a < b ? -1 : 1))) {
    const least = parts.reduce((m, p) => (p.seconds < m.seconds ? p : m));
    least.files.push(f);
    least.seconds += cost(f);
  }
  for (const p of parts) p.files.sort();
  return parts;
}

/** The matrix entries for [suite]. */
function plan({ hub = HUB, config, suite, only = '' }) {
  const def = config[suite];
  if (only.trim() || !def || !(def.parts > 1)) return { entries: [{ part: '', only }], parts: [] };
  const files = specFiles(hub, suite);
  if (files.length < 2) return { entries: [{ part: '', only }], parts: [] };
  const parts = share(files, def.parts, def.seconds);
  return { entries: parts.map((p, i) => ({ part: `${i + 1}-of-${parts.length}`, only: p.files.join(' ') })), parts };
}

/** A part's files for this checkout: [mine] that still exist, plus any file of the suite that is in no part of [entries]. */
function catchUp(now, mine, entries) {
  const planned = new Set(entries.flatMap((e) => e.only.split(' ')));
  const files = [...mine.filter((f) => now.includes(f)), ...now.filter((f) => !planned.has(f))];
  return files.length ? files : mine;   // never empty: that would run the whole suite
}

/** Seconds per spec file from a CI job log: the time between run-isolated.sh's "──────── <file> ────────" lines. */
function timesFromLog(text) {
  const times = {};
  let cur = null;
  for (const line of text.split('\n')) {
    const at = Date.parse((line.match(/^﻿?(\d{4}-\d\d-\d\dT[\d:.]+Z)/) || [])[1] || '');
    const file = (line.match(/──────── (\S+\.spec\.ts) ────────/) || [])[1];
    if (!file && !line.includes('ISOLATED SUITE SUMMARY')) continue;
    if (cur && at) times[cur.file] = Math.round((at - cur.at) / 1000);
    cur = file ? { file, at } : null;
  }
  return times;
}

module.exports = { specFiles, share, plan, catchUp, timesFromLog };

if (require.main === module) {
  const argv = process.argv.slice(2);
  const arg = (name) => { const i = argv.indexOf(`--${name}`); return i > -1 ? argv[i + 1] ?? '' : ''; };
  const suite = arg('suite');
  const config = JSON.parse(fs.readFileSync(CONFIG, 'utf8'));
  if (argv.includes('--learn')) {
    const def = config[suite];
    if (!def) { console.error(`"${suite}" is not in ci/suite-parts.json`); process.exit(1); }
    const logs = argv.slice(argv.indexOf('--learn') + 1).filter((a) => a.endsWith('.log'));
    const seen = Object.assign({}, def.seconds, ...logs.map((f) => timesFromLog(fs.readFileSync(f, 'utf8'))));
    def.seconds = Object.fromEntries(specFiles(HUB, suite).filter((f) => f in seen).map((f) => [f, seen[f]]));
    fs.writeFileSync(CONFIG, JSON.stringify(config, null, 2) + '\n');
    console.error(`${Object.keys(def.seconds).length} file times saved for ${suite}`);
  } else if (arg('planned')) {
    const mine = arg('only').split(/\s+/).filter(Boolean);
    const files = catchUp(specFiles(HUB, suite), mine, JSON.parse(arg('planned')));
    if (files.join() !== mine.join()) console.error(`spec files changed since the plan — this part now runs: ${files.join(' ')}`);
    process.stdout.write(files.join(' '));
  } else {
    const { entries, parts } = plan({ config, suite, only: arg('only') });
    parts.forEach((p, i) => console.error(`part ${i + 1}/${parts.length}: ${p.files.length} files, about ${Math.round(p.seconds / 60)} min`));
    process.stdout.write(JSON.stringify(entries));
  }
}
