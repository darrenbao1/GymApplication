# Flexible training cycles implementation plan

**Goal:** Open the app to a useful workout suggestion, with flexible skips, early sessions, cycles and session totals.

**Approved design:** Weekly plans start on today's weekday; other plans start at Day 1. Pending workouts carry forward across Mondays. Completing another day early leaves the earlier workout pending. Skip accepts an optional reason. Next cycle closes pending slots as skipped. Opening the app never completes or skips a workout. Show cycle number separately from calendar weeks on the plan. History counts finished sessions, not skips.

**Architecture:** Store versioned, per-plan cycle snapshots with stable slot IDs. Drafts and workout logs reference a cycle slot. Serialize all writes using the existing user row lock. Suggest workouts using dates in the cycle's IANA time zone. Preserve old logs and keep past cycles read-only. Plan edits close the old cycle and create a new one only when day structure changes; load/rep edits retain it.

**Tech stack:** Next.js, Prisma, PostgreSQL, React, existing Tailwind/CSS.

## Constraints and review focus

- No changes to live hosting containers, secrets or authentication.
- Existing historical logs remain valid with nullable cycle references.
- Stale cycle writes, other users' cycle IDs, repeat requests and open drafts must not silently skip workouts.
- Thursday rest, Friday missed, Saturday visit must suggest Friday; Monday must retain that pending slot.
- Browser timezone initializes the cycle; server/container timezone must not choose the weekday.
- Renamed days and editing loads must retain slot identity; structural changes preserve the old cycle snapshot.
- Counts use the actual session start date, local calendar date boundaries, and only completed sessions.

## Task 1: Cycle selection and date rules

- [x] Add failing tests for weekly midweek activation, rest days, carry-forward across Monday, nonweekly Day 1/wrap, early completion, skips, timezones, and inclusive 7/30/365-day session ranges.
- [x] Implement pure cycle creation/suggestion/stat helpers in `src/lib/training-cycles.ts`.
- [x] Run `npm test`; expect all pure tests to pass.

## Task 2: Durable cycles and authenticated commands

- [x] Add migration and Prisma models/nullable draft and log cycle metadata.
- [x] Extend training types/service with init-cycle, skip-cycle-day and next-cycle commands, version checks and snapshot updates on successful finish only.
- [x] Extend disposable DB/API tests for ownership, stale requests, draft blocking, skip reasons, early workouts, idempotent finish and archived cycle history.
- [x] Verify migrations and commands against a disposable PostgreSQL database using the existing smoke harness.

## Task 3: Minimal workout controls and history

- [x] Add shared next-workout card and Change sheet; retain plan browsing/editing separately. Route signed-in entry to Workout.
- [x] Add skip reason and next-cycle confirmation, cycle/week labels, draft start date and completed/skipped cycle view.
- [x] Add History session count and 7/30/365/all-time dropdown plus skipped-day history.
- [x] Refresh server data on foreground/date changes without overwriting local draft edits; initialize old plans with the browser timezone.
- [x] Extend browser tests for controls, responsive layout, existing timers and typography.

## Task 4: Documentation, verification and delivery

- [x] Update HTML feature list and project flow to reflect final behavior.
- [x] Run unit tests, lint, production Docker build and isolated API/browser smoke tests.
- [x] Review the final diff, verify personal Git identity and remote, commit with descriptive messages, merge locally and push main.

## Execution ledger

- Working branch: `feat/training-cycles`. Existing uncommitted rest-island/font/deployment-documentation work stays included and is reviewed before push, as requested in this conversation.
- Default selected: unfinished workouts remain pending across calendar weeks; Next cycle is explicit.

- Task 1 complete: seven cycle/date/statistics tests pass, including missed Friday across Monday, early Upper, nonweekly rests and timezone boundaries.
- Tasks 2–3 implemented; isolated API/browser verification pending.
- Independent review: stale Plan-page starts and legacy drafts consuming a future weekly slot were found and corrected. Added cycle-version guards to both Start paths and anchored legacy draft initialization to the original start date.
- TypeScript checks pass. Initial Docker build tests/lint/build pass; final image export and the latest-source rebuild are pending.

- Final verification: `npm test` — 26 passed, one opt-in direct-database test skipped; equivalent real-PostgreSQL ownership/concurrency/migration checks passed through the HTTP harness.
- `npm run typecheck` and `npm run lint` passed. `docker build -t socialgym:cycles-test .` passed unit tests, lint and the production build. Production dependency audit: zero vulnerabilities.
- `npm run test:e2e -- socialgym:cycles-test` passed cycle API tests (including both review regressions), existing auth/training/timer/worker/PWA browser flows, responsive cycle controls, history filters and font loading. Disposable resources were removed by the harness; hosting containers were not changed during testing.
- Visually checked cycle picker and history screenshots at 390px; automated fit/centering checks cover 320px, 390px and desktop.
- Personal identity verified: dbao / x3bao97@gmail.com, GitHub credential username darrenbao1. Remote main matched local main before integration.
