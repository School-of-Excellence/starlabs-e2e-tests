# 2026-12-17 — A workshops spec file that cannot run is a failure

Found while splitting the workshops suite: `run-isolated.sh` took a file's verdict only from the text "N failed". When Playwright
stops before any test (the seed throws, the spec does not load, no test is found) or a teardown breaks, there is no such line, so
the file counted as clean and the gate was green with nothing tested.

**Operator decision, same day: workshops only.** A first version (`b8d88d8`) covered every suite; the operator wants no other suite
touched. The rule now applies to `workshops/*` files. Every other suite gives the same output and exit code as before today,
checked by running the old and the new script side by side on the same files. Do not widen it without asking.

**What changed, all in `scripts/run-isolated.sh`**
- For a workshops file, Playwright's exit code decides when there is no failed test. Measured with 1.60: skipped tests, and tests
  that pass on a retry, exit 0; every "could not run" case exits 1. The log shows the last lines of the reason, and the run page
  gets an error line.
- If the emulator died during the seed, the file now gets the same single retry as a file with failing tests.

**Why it should not turn the workshops suite red by itself:** in the last 40 "branch suites" runs no file was without a result
line, and every file that printed an error and still passed had one test fewer passed, so it was a retried test.

**If this is ever wanted for `queue`:** `queue/mobile/mobile-walk.spec.ts` drives a real phone app under its own config and the
emulator configs ignore it, so it "cannot run" there. `cf-e2e.yml` runs the whole `queue` folder: leave that file out first.

**Test:** `node scripts/ci/run-isolated.test.cjs` runs the real script and the real Playwright on tiny specs in a temp folder.
