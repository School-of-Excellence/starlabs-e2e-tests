# 2026-12-17 — A spec file that cannot run is a failure

Found while splitting the workshops suite: `run-isolated.sh` took a file's verdict only from the text "N failed". When Playwright
stops before any test (the seed throws, the spec does not load, no test is found) or a teardown breaks, there is no such line, so
the file counted as clean and the gate was green with nothing tested.

**What changed, all in `scripts/run-isolated.sh`**
- Playwright's exit code decides when there is no failed test. Measured with 1.60: skipped tests, and tests that pass on a retry,
  exit 0; every "could not run" case exits 1. The log shows the last lines of the reason, and the run page gets an error line.
- If the emulator died during the seed, the file now gets the same single retry as a file with failing tests.
- An empty list of spec files is exit 5. It was "0 passed, 0 failed", so green.
- `queue/mobile/` is left out on the emulator. It drives a real phone app under its own config, and the emulator configs ignore
  it. `cf-e2e.yml` runs the whole `queue` folder, so this file would have turned that gate red for no reason.

**Why it should not turn healthy suites red**
- The last 40 "branch suites" runs (187 suite jobs, 3388 file runs): no file without a result line. 33 files printed an error and
  still passed; in each of them one test fewer passed than the file holds, so the error was a retried test, not a broken file.
- All spec files named in the workflows of the 24 app branches updated since November exist, and every suite's config accepts every
  file in its folder.

**Test:** `node scripts/ci/run-isolated.test.cjs` runs the real script and the real Playwright on tiny specs in a temp folder. 9 of
its 11 cases fail on the old script.
