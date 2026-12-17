# 2026-12-17 — New users screen: the From affiliate column

App side: starlabs-angular `specs/journals/2026-12-17-new-users-from-affiliate-column.md`.

- **New file `workshops/new-users-affiliate-column.spec.ts`** (NUA-01, NUA-02) instead of a case in `new-users-screen.spec.ts`:
  the hub-ahead guard skips a whole file on branches without its hooks, and the older column cases must keep running there.
- **Data:** three sign-ups, one per thing the cell can show (name + code, email + code, code alone). The affiliate is a participant
  without `profile_data`, so no Cloud Function renames them. NU Alpha is the negative control.
- **NUR-13** read "5 of 7" / "6 of 7". It now compares with the number of options in the chooser (7 or 8), so it passes on branches
  with and without the column.
- **Run:** NUA 2/2, and the four other spec files of this screen 43/43, on the local emulator.
- **First CI run (50062320984) failed NUR-13, both tries:** the new check called `count()` right after the click and got 0. The app
  draws after the click (`eventCoalescing`), about 43 ms later here, so it passed locally and not there. Now M is read from the button
  and `toHaveCount` waits. Reproduced locally by delaying the draw 250 ms: old 3/3 failed with CI's message, new 3/3 passed. Slowing
  the CPU does NOT reproduce it. **Never use a plain `count()` straight after an action.**
