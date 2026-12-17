#!/usr/bin/env node
/**
 * run-isolated.test.cjs — the runner's verdict, with the real script and the real Playwright on tiny specs.
 * Run: node scripts/ci/run-isolated.test.cjs       (no network, no browser, no emulator; about half a minute)
 *
 * Works on a copy in a temp folder. `lsof` and `pkill` are stubs, so the emulator target sees "healthy" ports and nothing
 * on this machine can be stopped.
 */
'use strict';

const assert = require('assert');
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const HUB = path.join(__dirname, '..', '..');
const DIR = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'run-isolated-')));
const write = (rel, text, mode) => { fs.mkdirSync(path.dirname(path.join(DIR, rel)), { recursive: true }); fs.writeFileSync(path.join(DIR, rel), text, { mode }); };

write('scripts/run-isolated.sh', fs.readFileSync(path.join(HUB, 'scripts', 'run-isolated.sh')));
fs.symlinkSync(path.join(HUB, 'node_modules'), path.join(DIR, 'node_modules'));
write('bin/pkill', '#!/bin/sh\nexit 0\n', 0o755);
write('bin/lsof', `#!/bin/sh\n[ ! -f "${DIR}/emulator-dead" ]\n`, 0o755);

const config = (extra = '') => `import { defineConfig } from '@playwright/test';
export default defineConfig({ testDir: '.', testMatch: '**/*.spec.ts', testIgnore: '**/mobile/**', workers: 1, retries: 1, ${extra} });`;
write('ok.config.ts', config());
write('bad-seed.config.ts', config(`globalSetup: './throws.ts'`));
write('bad-teardown.config.ts', config(`globalTeardown: './throws.ts'`));
write('emulator-dies.config.ts', config(`globalSetup: './dies.ts'`));
write('throws.ts', `export default async () => { throw new Error('seed: 14 UNAVAILABLE'); };`);
write('dies.ts', `import fs from 'fs'; export default async () => { fs.writeFileSync('${DIR}/emulator-dead', ''); throw new Error('ECONNREFUSED 8080'); };`);

const spec = (body) => `import { test, expect } from '@playwright/test';\n${body}`;
const PASS = spec(`test('P-01', () => {}); test('P-02', () => {});`);
write('x/pass.spec.ts', PASS);
write('x/skip.spec.ts', spec(`test.skip('S-01', () => {});`));
write('x/flaky.spec.ts', spec(`test('R-01', ({}, info) => { if (!info.retry) throw new Error('first try'); });`));
write('x/fail.spec.ts', spec(`test('F-01', () => { expect(1).toBe(2); }); test('F-02', () => {});`));
write('x/noload.spec.ts', spec(`import './gone'; test('L-01', () => {});`));
write('x/empty.spec.ts', spec(''));
write('queue/a.spec.ts', PASS);
write('queue/mobile/mobile-walk.spec.ts', PASS);
fs.mkdirSync(path.join(DIR, 'nothing'));

function run(files, env = {}) {
  fs.rmSync(path.join(DIR, 'emulator-dead'), { force: true });
  const r = cp.spawnSync('bash', ['scripts/run-isolated.sh'], {
    cwd: DIR, encoding: 'utf8',
    env: { ...process.env, TARGET: 'cloud', CONFIG: 'ok.config.ts', EVIDENCE: '0', GITHUB_ACTIONS: '', SUITE_DIR: 'x', ONLY: files, TMPDIR: DIR,
      EMU_MAX_WRITE_MS: '0', EMU_AUTORESTART: '0', PATH: `${DIR}/bin:${process.env.PATH}`, ...env },
  });
  return { code: r.status, out: r.stdout + r.stderr };
}

let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`  ✓ ${name}`); };

try {
  test('passed, skipped and passed-on-retry files are clean', () => {
    const r = run('x/pass.spec.ts x/skip.spec.ts x/flaky.spec.ts');
    assert.strictEqual(r.code, 0, r.out);
    assert.match(r.out, /tests: 2 passed · 0 failed · 1 skipped/);
    assert.doesNotMatch(r.out, /could not run/);
  });
  test('a failed test fails its file, as before, and is named', () => {
    const r = run('x/fail.spec.ts x/pass.spec.ts');
    assert.strictEqual(r.code, 1, r.out);
    assert.match(r.out, /failing test\(s\) in x\/fail\.spec\.ts/);
    assert.match(r.out, /tests: 3 passed · 1 failed/);
    assert.doesNotMatch(r.out, /could not run/);
  });
  for (const [why, file, reason] of [['does not load', 'x/noload.spec.ts', /Cannot find module/], ['has no tests', 'x/empty.spec.ts', /No tests found/], ['does not exist', 'x/gone.spec.ts', /No tests found/]]) {
    test(`a spec file that ${why} fails, with the reason, and the next file still runs`, () => {
      const r = run(`${file} x/pass.spec.ts`);
      assert.strictEqual(r.code, 1, r.out);
      assert.ok(r.out.includes(`${file} could not run`), r.out);
      assert.match(r.out, reason);
      assert.ok(r.out.includes(`FAIL(1) ${file}`), r.out);
      assert.match(r.out, /tests: 2 passed/);
    });
  }
  test('a seed that throws fails every file it was meant for', () => {
    const r = run('x/pass.spec.ts x/skip.spec.ts', { CONFIG: 'bad-seed.config.ts', GITHUB_ACTIONS: 'true' });
    assert.strictEqual(r.code, 2, r.out);
    assert.match(r.out, /seed: 14 UNAVAILABLE/);
    assert.match(r.out, /::error::x\/pass\.spec\.ts could not run/);
  });
  test('a teardown that throws fails the file', () => assert.strictEqual(run('x/pass.spec.ts', { CONFIG: 'bad-teardown.config.ts' }).code, 1));
  test('evidence mode (what CI uses) gives the same verdicts', () => {
    const r = run('x/pass.spec.ts x/flaky.spec.ts x/noload.spec.ts', { EVIDENCE: '1' });
    assert.strictEqual(r.code, 1, r.out);
    assert.match(r.out, /FAIL\(1\) x\/noload\.spec\.ts/);
    assert.ok(fs.existsSync(path.join(DIR, 'playwright-report', 'report.json')), 'the report is still written');
  });
  test('the emulator dying under the seed gives the file its retry', () => {
    const r = run('x/pass.spec.ts', { TARGET: 'emulator', CONFIG: 'emulator-dies.config.ts' });
    assert.strictEqual(r.code, 1, r.out);
    assert.match(r.out, /emulator died during x\/pass\.spec\.ts/);
  });
  test('the whole queue folder on the emulator leaves the phone walk out', () => {
    const r = run('', { TARGET: 'emulator', SUITE_DIR: 'queue' });
    assert.strictEqual(r.code, 0, r.out);
    assert.match(r.out, /tests: 2 passed/);
    assert.doesNotMatch(r.out, /mobile-walk/);
  });
  test('no spec files at all is not a pass', () => {
    for (const TARGET of ['emulator', 'cloud']) assert.strictEqual(run('', { TARGET, SUITE_DIR: 'nothing' }).code, 5);
  });
  console.log(`${n} passed`);
} finally {
  fs.rmSync(DIR, { recursive: true, force: true });
}
