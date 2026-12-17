#!/usr/bin/env node
/**
 * plan-parts.test.cjs — unit tests for the suite splitter.
 * Run: node scripts/ci/plan-parts.test.cjs        (no deps, no network, no emulator)
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { specFiles, share, plan, catchUp, timesFromLog } = require('./plan-parts.cjs');

const HUB = path.join(__dirname, '..', '..');
const config = JSON.parse(fs.readFileSync(path.join(HUB, 'ci', 'suite-parts.json'), 'utf8'));
const manifest = JSON.parse(fs.readFileSync(path.join(HUB, 'suites-manifest.json'), 'utf8'));
const filesOf = (entries) => entries.flatMap((e) => e.only.split(' ')).sort();

let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`  ✓ ${name}`); };

test('every split suite is a real suite, and each of its files runs in exactly one part', () => {
  for (const suite of Object.keys(config).filter((k) => k !== '_readme')) {
    assert.strictEqual(manifest.suites[suite].specDir, suite);
    const { entries, parts } = plan({ config, suite });
    assert.strictEqual(entries.length, config[suite].parts);
    assert.deepStrictEqual(filesOf(entries), specFiles(HUB, suite));
    assert.ok(entries.every((e) => e.only), 'an empty part would run the whole suite');
    const work = parts.map((p) => p.seconds);
    assert.ok(Math.max(...work) - Math.min(...work) < 120, `the parts are balanced: ${work}`);
  }
});

test('a suite that is not split, and a chosen subset, stay one job', () => {
  assert.deepStrictEqual(plan({ config, suite: 'journey' }).entries, [{ part: '', only: '' }]);
  assert.deepStrictEqual(plan({ config, suite: 'unit' }).entries, [{ part: '', only: '' }]);
  assert.deepStrictEqual(plan({ config, suite: 'workshops', only: 'workshops/a.spec.ts' }).entries, [{ part: '', only: 'workshops/a.spec.ts' }]);
});

test('a new file (no time yet) runs, a deleted one is ignored, and support files are not specs', () => {
  const hub = fs.mkdtempSync(path.join(os.tmpdir(), 'parts-'));
  fs.mkdirSync(path.join(hub, 'x', 'deep'), { recursive: true });
  for (const f of ['x/a.spec.ts', 'x/new.spec.ts', 'x/deep/b.spec.ts', 'x/seed.js']) fs.writeFileSync(path.join(hub, f), '');
  const cfg = { x: { parts: 2, seconds: { 'x/a.spec.ts': 100, 'x/deep/b.spec.ts': 50, 'x/gone.spec.ts': 900 } } };
  const { entries } = plan({ hub, config: cfg, suite: 'x' });
  assert.deepStrictEqual(filesOf(entries), ['x/a.spec.ts', 'x/deep/b.spec.ts', 'x/new.spec.ts']);
  assert.strictEqual(plan({ hub, config: { x: { parts: 9, seconds: {} } }, suite: 'x' }).entries.length, 3, 'never more parts than files');
  fs.rmSync(hub, { recursive: true });
});

test('longest first, to the part with the least work', () => {
  const parts = share(['a', 'b', 'c', 'd'], 2, { a: 10, b: 60, c: 30, d: 25 });
  assert.deepStrictEqual(parts.map((p) => [p.files, p.seconds]), [[['b'], 60], [['a', 'c', 'd'], 65]]);
});

test('a part re-run on a newer checkout: renamed and new files run, deleted ones go, nothing changes otherwise', () => {
  const entries = [{ part: '1-of-2', only: 'x/a x/b' }, { part: '2-of-2', only: 'x/c' }];
  assert.deepStrictEqual(catchUp(['x/a', 'x/b', 'x/c'], ['x/a', 'x/b'], entries), ['x/a', 'x/b']);
  assert.deepStrictEqual(catchUp(['x/a', 'x/b', 'x/c2'], ['x/c'], entries), ['x/c2'], 'renamed');
  assert.deepStrictEqual(catchUp(['x/a', 'x/b', 'x/c', 'x/d'], ['x/a', 'x/b'], entries), ['x/a', 'x/b', 'x/d'], 'added');
  assert.deepStrictEqual(catchUp(['x/a', 'x/b'], ['x/c'], entries), ['x/c'], 'its only file deleted: never an empty list');
});

test('file times are read from a CI log', () => {
  const log = ['2026-12-16T10:00:00.1Z ──────── x/a.spec.ts ────────', '2026-12-16T10:00:40.1Z   2 passed',
    '2026-12-16T10:01:00.1Z ──────── x/b.spec.ts ────────', '2026-12-16T10:01:30.1Z ════════ ISOLATED SUITE SUMMARY ════════'].join('\n');
  assert.deepStrictEqual(timesFromLog(log), { 'x/a.spec.ts': 60, 'x/b.spec.ts': 30 });
});

console.log(`${n} passed`);
