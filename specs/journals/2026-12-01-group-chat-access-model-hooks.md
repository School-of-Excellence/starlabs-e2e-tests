# 2026-12-01 — Group chat access model: hook registration

App: starlabs-angular `charan-release` `cdf915cd` — the group-chat rework from `feature-test` (journal there:
`specs/journals/2026-10-06-group-chat-access-model.md`). Gate (from hub main, `--base origin/development`) blocked on
3 dead selectors + 25 unreferenced hooks.

| Change | Why |
|---|---|
| Dropped `gcs-info-participant-admin`, `gcs-create-person-admin` from `events-chat-controls-addressable` | `group_admin` is gone in the app; A&H members (`ahmember`) are the admins, so the per-person admin toggles were removed. |
| Dropped `gcs-create-event`; registered `gcs-create-event-*` and `gcs-info-event-*` | The create dialog's event dropdown became a searchable linked-event picker (`linked_event_ref`), also in Group Info. |
| Registered `gcs-subtabs-groups`, `gcs-list-loadmore-groups`, `gcs-list-uploading`, `gcs-info-team-avatar`, `gcs-person-back`, `gcs-remove-*`, `gcs-composer-announce`, `gcs-ann-*`, `gcs-composer-emoji*` | My / Other groups split with paged Other groups, uploading row, A&H section in info, Back from a profile, confirm-before-remove, announcements, reactions picker, composer emoji. |
| `support/addressable-chat-embedded`: `ccs-msg-deleted` | Customer Support chat now soft-deletes (message kept, marked deleted). |

All of it is ADDRESSABLE registration, matching how this spec already covers `gcs`. **Behaviour is not driven**: the
access model (view-only for non-members, Other groups for A&H), announcements, reactions and linked events have no
behavioural case yet. `comms/chat.spec.ts` still describes `group_admin` in its header; its cases should still pass
(chatadmin is a member) but the comms suite is not triggered by `src/app/Events/**`.

Local emulator lane: events addressable 2/2, support addressable 5/5, queue big-cohorts-duplicate + big-addressable-dialogs
19/19 (manage-coherts changed). Gate MATCHED.

Lane note: `scripts/run-isolated.sh` health-checks Firestore on a hardcoded 8080 and restarts the emulator with
`/opt/homebrew/opt/openjdk/bin` (< 21) when it is not there — so moving Firestore to 8085 makes it kill and fail to
restart the emulator. Use 8080 when it is free.
