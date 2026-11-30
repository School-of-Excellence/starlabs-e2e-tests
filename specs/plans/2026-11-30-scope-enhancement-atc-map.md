# 2026-11-30 — ATC suite: /scope-enhancement-atc-map (Scope Enhancement ↔ ATC map)

Status: **APPROVED 2026-11-30** (operator: "yes" — add this screen to the `atc` suite).
App: starlabs-angular `feature/scope-enhancement-atc-map`, folder `src/app/ATC-Ops/scope-enhancement-map/`
(app plan `specs/plans/2026-11-26-scope-enhancement-atc-transcript-map.md` §11–§12, journal
`specs/journals/2026-11-26-scope-enhancement-atc-map.md`).

## 0. Rules carried over (unchanged)

- **EMULATOR ONLY.** G1 (seed refuses without emulator hosts), G2 (`installAtcGuards` / `assertNoRealDb`),
  G3 (`emulator-wiring.spec.ts`) apply. All people, ids and transcripts are synthetic.
- Hooks: literal `getByTestId('…')` only. One prefix per component: `sem` (screen), `sem-import` (import
  dialog), `sem-fv` (forms dialog), `sem-tx` (transcript dialog).
- Rows are found by **participant name** — the screen deliberately renders no document id.

## 1. What the screen does (the contract under test)

Reads ONE collection, `firestore-atc/atc_se_transcript/{anchorAtcId}` (one doc per ATC episode: metadata +
`source` export rules + the pasted transcript). The operator imports an `episodes_export_*.json` file once;
pastes a transcript (+ optional Dropbox video link, format-checked) per episode; can edit or remove it.
Specialist names missing from the export (stored name == id) are looked up in `profile_data` for those ids
only. Product filter (uP!/LYL/B!G/LFL); "Core" is never shown.

## 2. Seed (atc/seed-atc.js — `seedScopeEnhancement`)

| What | Where | Why |
|---|---|---|
| route grant `/scope-enhancement-atc-map` | `dashboard` (ROUTES) | authGuard needs a dashboard entry |
| `profile_data/${RUN}_sem_lfl_author` `{ name }` | default DB, tagged | the LFL author whose export name is the id |
| 3 `formsByClient` docs (Pre-ATC, B!G, Aspiration) with `formarray` | firestore-forms, tagged | View forms dialog |
| `atc_se_transcript` added to `ATC_COLLECTIONS` | firestore-atc | teardown clears what the app/spec wrote |

The episodes themselves are NOT seeded: the spec builds the export files (uP!/LYL, LFL, an older export
without `products`) in the test output dir and drives the real Import dialog; cases that need a loaded
collection write the same doc shape with the Admin SDK (`seedEpisodes`).

## 3. Cases (`atc/scope-enhancement-map.spec.ts`)

| Id | Case | Negative control |
|---|---|---|
| SEM-01 | empty state → older export rejected → uP!/LYL import (preview names products) → rows + tiles + rules strip | old file: confirm disabled, nothing written |
| SEM-02 | LFL import → second rules line; Product filter scopes rows + tiles; tile click keeps product; Clear resets | uP!/LYL rows absent under LFL |
| SEM-03 | LFL author stored with id-as-name shows the `profile_data` name (row + specialist filter) | the id never appears |
| SEM-04 | search by name, class, queue, specialist, transcript filters | search by an id finds nothing |
| SEM-05 | View forms: why line (queue, gap, group-date rule), form toggle, Q&A, close | label/empty fields dropped |
| SEM-06 | Paste: too-short blocks Save; video link check (folder / no rlkey / pdf / other host rejected; valid → direct URL); save writes doc | Save disabled while a link is invalid |
| SEM-07 | View/Edit: saved link shown; Edit pre-fills; change only the link; clear it → "no video" | transcript text unchanged |
| SEM-08 | Remove: confirm → transcript + video fields deleted, `removedby` set, row "missing" | episode metadata kept |
| SEM-09 | re-import keeps a saved transcript | — |
| SEM-10 | a doc without `source` shows the re-import notice; no document id in DOM or console | — |

`sem-load-error` / `sem-progress` / `sem-tx-error` / `sem-import-cancel` are referenced by the cases where
reachable (progress during import, cancel) — `sem-load-error` and `sem-tx-error` need a failing backend and
are registered as addressable only.

## 4. Manifest

`suites-manifest.json` → `atc.appPaths += "src/app/ATC-Ops/scope-enhancement-map/**"` (+ reviewNote).
Every other `src/app/ATC-Ops/**` screen stays unclaimed.
