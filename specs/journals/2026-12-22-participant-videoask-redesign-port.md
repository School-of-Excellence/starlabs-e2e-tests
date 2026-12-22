# Participant VideoAsk — PA-48..PA-54 ported to the redesigned screen (2026-12-22)

**Why:** the VideoAsk redesign (app `33a65a2d`, pulled from `feature/participant-videoask`) failed
PA-49 and PA-51..54 in profiles CI (run 51035507256). Each failure was the same first step: the cases
waited for the old "Showing newest N" line, which the redesign removed. The app was right; the cases
described the old screen.

## What changed under the cases, and how each case answers it

| Old screen | Redesign | Case change |
|---|---|---|
| "Showing newest N" after the default load | `pva-statusline` ("N answers"), list is live | `openScreen` waits for the statusline to equal the seeded row count (read back with `queryWhere`), then the same number of `pva-answer-row` |
| Paginator 5 by default, rows 6–7 on page 2 | Default 25, options 5..50 | `showAllRows` dropped |
| Product and Workshop pickers + Search, ORed | One Type select (`pva-etype`) + one event select (`pva-event`), applied as picked; changing Type clears the picks | PA-48 reads the DFU Product options; PA-50 now proves each pick matches the row's own ref field and that the both-refs row appears under each pick (a cross-type OR cannot be built any more) |
| Event cell "title (Kind)" | `<b>title</b><small>kind</small>` | `eventRef(title, kind)` matches the two parts; PA-49 adds the "No event" negative control |
| `<video><source src>` after Play | `pva-inline-video [src]` | PA-51 checks the `src` attribute; Storage path checked on both `video` and `source` |
| One status line + Retry, alone in a cell | The status line + Retry under the answer, inside the Question-and-answer cell | PA-52 scopes to the answer row and checks `data-status`, the "No video" placeholder and no Play |
| Stale Retry refused with `pva-retry-error` | The list is live: a record that converts drops its status and Retry in place | PA-53 now asserts the live update plus the Conversion failed card (all-time `countWhere`) and its failed-only view; the stale-refusal path is a race now and is not staged |
| Question video placeholder | Thumbnail video (preloads `questionurl`) | Publitio stubbed in `beforeEach` for every case; overlay closes by Esc and by a click outside the box (the box stops propagation) |

## Seed

No seed change. The seven §3c rows are uploaded minutes ago, inside the default 30-day window.

## Not run locally

Per operator ("dont run local simulator just push"), the CI profiles re-run is the first execution.
