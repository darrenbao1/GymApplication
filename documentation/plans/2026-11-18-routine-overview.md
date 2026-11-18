# Routine overview and rest return

Approved direction: replace the horizontal Plan day strip with a single-column routine. One day expands inline to show lifts/settings. Show cycle number and actual current-cycle progress. The main Start workout uses the same suggestion as Workout, independently of the browsed day. Resume an open draft first. Explicit Start this day trains another day without skipping pending workouts.

Notification tap: open/resume the matching workout, acknowledge its rest and position the next unchecked set with its previous set visible. Do not focus inputs or change values. An old, cancelled, replaced or other-workout timer must not scroll an unrelated draft. Avoid navigating/reloading an already-open workout with unsaved edits.

- [x] Add pure tests for main workout target, cycle-scoped logged lifts, next unchecked set and previous-row anchor.
- [x] Implement vertical accessible day accordion, cycle/status badges and independent main/explicit Start controls.
- [x] Add authenticated rest-navigation metadata for the owned active draft, and a guarded notification return effect.
- [x] Update service-worker click handling to message an existing workout window before using navigation/openWindow fallbacks.
- [x] Cover routine progress/selection, early training, stale notification returns, set scrolling and existing workout/PWA flows in isolated API/browser tests.
- [x] Update HTML feature/project documentation and verify unit tests, lint, production build and browser screenshots.

No schema, environment or hosting configuration changes. Initially implemented locally; the user subsequently authorized pushing the tested changes.

## Verification ledger

- Unit tests: 36 passed, one opt-in direct-database test skipped. New tests cover current-cycle lift marks, main target vs expanded day, next-set/previous-row selection, SW window reuse/open/loading fallback.
- Docker build `socialgym:routine-overview-test`: unit tests, lint, TypeScript and production build passed.
- `npm run test:e2e -- socialgym:routine-overview-test`: real PostgreSQL/API ownership/CSRF/atomic rest-return validation, routine browsing vs Start target, explicit early workouts, completed lift counts, stale rest taps, preserved draft edits, previous/next row visibility, plus existing timer/profile/cycle/PWA/worker flows all passed.
- Independent review found two issues, both fixed: return validation/acknowledgment now share the user's transaction lock; a root-level pending request plus SW message acknowledgment retains taps while WorkoutSession loads, with URL fallback when the app cannot receive the message.
- Mobile screenshots inspected: routine-overview-390.png and rest-return-390.png. Automated layout checks include 320px and 1280px.
- No schema or environment changes, no live hosting containers changed, and no push was performed during implementation. The subsequent push request authorizes delivery to main.

- Pre-push verification: unit suite rerun, 36 passed and one optional direct-database test skipped. Personal Git identity and origin/main synchronization verified. The opening Workout summary layout remains unchanged by this release.
