# 2026-12-17 — The workshops suite runs in 5 parts

Operator ask: the workshops suite takes longer and longer in CI while the others finish fast; split it and run it in parallel.

**Why it was slow.** 56 spec files, one after another on one machine: 55 of the 59 minutes on 2026-12-16 (29 minutes in total on
12-01). The job is stopped at 75 minutes, so it would soon have failed for that alone.

**What changed**
- `web-e2e.yml` has a small `plan` job, and `web-e2e` is now a matrix. A suite listed in `ci/suite-parts.json` gets one job per
  part; every other suite, and any run with `only`, is one job as before.
- `scripts/ci/plan-parts.cjs` shares the files out, longest first, to the part with the least work.

**Why this way**
- **In the hub's engine, not in `branch-suites.yml`:** all callers use `web-e2e.yml@main`, so every app branch gets it without an
  app change, and the callers' verdict ("did the suite job succeed") still means every part passed.
- **More machines, not more Playwright workers:** the specs share one seed and one emulator. `run-isolated.sh` reseeds before
  every file, so files can move between machines, but two files can never share one.
- **5 parts:** the org is on GitHub's free plan, 20 jobs at once. A full run has 15 suite jobs, so 5 parts make 19.
- **Times in a file, not measured live:** they only balance the parts. A new spec file counts as the median and always runs.
  Refresh with `--learn` (see the script's header) when the parts drift apart.
- **If the plan fails, the suite runs in one piece:** slower, never skipped. An empty part would run the whole suite (an empty
  `ONLY` means "everything" in `run-isolated.sh`), so the planner never makes one.
- **A part re-run later also takes spec files that are in no part.** "Re-run failed jobs" keeps the old plan but clones hub
  `main` again, so a file renamed or added by the fix would otherwise never run, with a green result. Re-planning inside the
  part is worse: renaming one file moves 42 of the 56 to another part.
- In the run history each part is its own entry ("workshops 1-of-5"), with its own report.

**First real run** (50013434232, `nanda-development`, the commit that took 59 minutes the day before): green in 15 min 39 s, parts
9.5 to 15.1 minutes, each of the 56 files run once. Two tests passed only on Playwright's automatic retry (ZAT-01, WNU-01).
Earlier one-machine runs had 0 or 1 of those, never these two: watch them.

**Not touched, found in the review:** `run-isolated.sh` decides a file by the text "N failed" and ignores Playwright's exit code, so
a spec file that cannot load, or a seed that throws, counts as clean. (Fixed the same day, for workshops only: `2026-12-17-spec-file-that-cannot-run.md`.)

**Workshops only** (operator decision, 2026-12-17): no other suite is split. `atc` takes 31 minutes and could be, only if asked.
