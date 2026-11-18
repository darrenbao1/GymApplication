# Exercise history

Approved: one tap from each active workout exercise opens Last session and Progress. Last session lists every saved set and browses older sessions. Progress shows a selectable weight's best reps per session by default, a top-weight/lowest-assistance alternative, 30/90/all ranges, and all-time records. A chart point reveals that session's sets. Closing preserves workout edits/position and timers. No estimated-strength score or coaching claims.

Implementation choices:
- Persist exerciseId in new logged-exercise JSON snapshots (additive; no schema migration). Existing logs fall back to exact case-insensitive exercise name, only when unit and resistance/assistance match. Explicit different IDs never merge.
- Combine repeated appearances of the same exercise in a finished session; retain all actually logged sets. Current drafts never contribute to records or charts.
- Default the weight selector to the next unchecked set's weight. Missing data is shown as empty, never as zero reps. Kg, lb and assistance levels stay separate.
- Records cover all finished matching history; date filters affect the chart. Include a small new-record note inside the existing Workout saved summary when prior history exists.

Work:
- [x] Pure matching/series/record tests, including old JSON, changed routines, duplicate appearances, units and assistance.
- [x] Exercise history sheet and accessible interactive SVG chart; no chart dependency.
- [x] Add active-workout entry, identity snapshots and saved-summary records.
- [x] Document F24 and verify real API/browser flows, chart interactions, empty history, active drafts/rest and phone layout.

Local development only; preserve existing uncommitted routine wizard, explicit lift forms, rep steppers and generated next-env.d.ts.

Added user steering: visible name GymTracker, minimal geometric GT for the header/top-right Profile action and all PWA sizes. Preserve existing install id `/`, storage, auth cookie and infrastructure identifiers. New icon URLs and static cache v2 refresh public brand assets. Native GT paths require no system font.

## Verification

- `npm test`: 43 pass, one optional direct-database test skipped; new exercise-history unit tests pass.
- `npm run typecheck`, lint and Docker production build `socialgym:exercise-history-test` passed.
- `npm run test:e2e -- socialgym:exercise-history-test` passed all existing API/browser/worker/PWA flows plus a dedicated exercise-history fixture: archived routines and legacy JSON, identity/unit/kind isolation, duplicate rows, all saved sets, chart weights/ranges/keyboard interaction, draft exclusion, preserved edited reps and rest timer, new-record summary and exercise identity persistence.
- Independent review: no material findings. Inspected mobile Last session and Progress screenshots and the GT 512px logo. Layout checked at 320/390/1280px; manifest icons fetched successfully.
- Visible branding is GymTracker, including auth app name, header/top-right GT, install help, manifest/title/offline and notification assets. Existing install identity, sessions, Docker/GHCR/database names and local-storage keys remain unchanged.
- No hosting configuration changes, new dependencies, database migrations or push performed. Local development state and generated next-env.d.ts preserved.

User layout refinement: centre exercise history on phone and desktop, with viewport margins and a taller bounded popup. Keep title, tabs and Close fixed above one scrolling content area. Responsive browser checks cover 320x640, 390x844 and 1280x900, centring, viewport bounds and fixed tabs.

Progress design superseded by the approved three-metric design in `2026-11-18-progress-metrics.md`: Strength estimate by default, Heaviest weight and Total lifted. The weight-specific reps chart and weight picker are removed.
