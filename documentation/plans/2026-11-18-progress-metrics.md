# Exercise progress metrics implementation plan

**Goal:** Replace the weight-specific reps chart with Strength estimate (default), Heaviest weight and Total lifted, without a separate estimate badge.

**Architecture:** Derive all three metrics from finished matching exercise sessions in the existing pure history module. Preserve the centred modal, last-session view, time filters, selectable chart points and full set details. No schema or infrastructure changes.

**Tech stack:** Next.js, React, TypeScript, existing SVG chart and Node/Playwright tests.

- [x] Test and implement `chartSeries(sessions, metric)` for strength/load/volume in `src/lib/exercise-history.ts`. Epley: load * (1 + reps / 30); a single rep uses its actual load. Choose maximum per-session estimate; total lifted sums every saved set, including repeated exercise entries. Retain full precision for chart selection, round display only. Omit zero-load strength estimates. Assisted exercises expose assistance only; do not turn band levels or counterweights into strength/volume scores.
- [x] Update `src/components/exercise-history.tsx` and its workout entry: remove weight selector/currentLoad, default strength for resistance and load for assistance. Show selected metric value, contributing set where applicable, and all saved sets. Records show heaviest set and best strength estimate; assisted records show least assistance. Chart accessible labels describe the plotted metric, including aggregate volume.
- [x] Update browser tests for all three options, defaults, removal of the weight picker, actual computed values, selected session, period filters and assisted fallback. Preserve responsive centring/fixed tabs, draft edits and rest timers.
- [x] Update feature list/project flow, run unit checks and production/browser verification, inspect screenshots. Keep changes local; preserve existing work and next-env.d.ts.

Verification:
- Watched the new metric tests fail on the previous implementation, then pass after the calculation update.
- Production Docker build `socialgym:progress-metrics-test`: 45 unit tests passed, one optional direct-database test skipped; lint, TypeScript and Next build passed. Local `npm run typecheck` passed.
- `npm run test:e2e -- socialgym:progress-metrics-test`: passed API, worker, PWA and browser checks, including all three metric values, defaults/options, no weight picker, period filters, keyboard selection, full sets, assisted-level fallback, responsive centring/fixed tabs, preserved draft reps/rest and finishing the workout.
- Fresh review: no material findings. Inspected 390px Strength estimate and Total lifted screenshots.
- Updated feature list, project flow, README and superseded the earlier metric design. No migration, environment change, commit or push.
