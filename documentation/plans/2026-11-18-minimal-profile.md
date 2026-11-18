# Minimal Profile implementation plan

Approved: Profile keeps Weight unit and removes Weight step and Goal. Rest timer combines automatic countdown, sound, vibration and available push; Keep screen on stays independent. Push permission remains explicit and device-controlled. No database migration or environment changes.

- [x] Test preference normalization: migrate existing settings to one rest switch, preserve wake-lock choice, and handle invalid saved data.
- [x] Limit the Profile settings panel to units; preserve stored legacy fields and per-lift step controls. Leave the separate sign-in setup unchanged.
- [x] Combine timer controls; request sound/push capability from the enabling user gesture. Keep a conditional Allow notifications action when rest is on but permission/subscription is missing. Turning off cancels rest and unsubscribes this device; failures remain visible.
- [x] Update browser coverage for two switches, blocked permission, persistence, unit-only Profile and unchanged per-lift steps.
- [x] Update feature documentation, run unit/lint/build/API/browser checks, review, commit and push main using personal Git.

Verification ledger follows below.

- Implemented the unit-only Profile and combined rest preference normalization. Existing stored profile fields remain compatible; per-lift steps stay editable.
- Unit verification: 29 passed, one opt-in direct-database test skipped; typecheck passed.
- Independent review returned no material findings. Docker build and full isolated API/browser verification are in progress.

- Browser test adjustment: master-off waits for server cancellation before changing the controlled checkbox. Use click plus an explicit completed-state wait instead of Playwright's immediate-state uncheck assertion. Production behavior was unchanged.

- Final verification passed: `npm test` (29 pass, one optional direct-DB skip), `npm run typecheck`, Docker unit/lint/production build, and `npm run test:e2e -- socialgym:minimal-profile-test` against disposable PostgreSQL.
- Browser verification covers two switches, unit-only Profile, denied permission, cancelling active rest, saved preferences, removing/restoring a synthetic subscription through the real authenticated API, and existing training/cycle/PWA/worker flows. No real push service was contacted by the test subscription.
- Profile screenshots checked at 390px; automated layout checks also cover 320px. No live hosting settings or containers changed by this task.
- Review: no material findings. Personal author dbao <x3bao97@gmail.com>; GitHub credential username darrenbao1. Origin main matched local main before integration.
