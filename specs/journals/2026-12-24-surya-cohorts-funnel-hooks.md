# 2026-12-24 — Hooks for Surya's cohort management + product funnel pull

App side: starlabs-angular `charan-release`, pull of surya-development (8f544f71 / fc477914 / 2078ed96).
Journal there: `specs/journals/2026-12-23-pull-surya-cohorts-funnel.md`.

- **Why only addressable checks:** these are new controls in Surya's educational-cohort review-logs dialog,
  warning badge, confirm dialog and review reminder (`cman-*`), plus the update-status dialog's select-a-column
  checkbox (`pf-update-col-all`). They appear only with seeded cohort-log data. The queue and events seeds
  don't have that yet, so they're registered addressable (no world, no behavioural oracle) rather than driven.
- **Where:** `cman-*` join the existing cohort-management block in `queue/big-addressable-routed.spec.ts`
  (count-guarded, like the rest of that block). `pf-update-col-all` joins the product-funnel list in
  `events/events-controls-addressable.spec.ts`.
- **Deferred:** a behavioural case for the review-logs dialog (seed `big cohorts log` rows with `reviewed:false`
  for one event, plus a reviewed row as the negative control).
