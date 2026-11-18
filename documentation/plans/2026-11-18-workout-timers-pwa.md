# Workout timers and PWA implementation plan

**Goal:** Implement the approved timer design and an installable SocialGym PWA with a white S in a black circle.
**Spec:** `documentation/function-list.html` F10–F13 and `documentation/workout-timers.html`; one push per rest, no reminders.
**Architecture:** Timestamp-based elapsed/rest UI. PostgreSQL stores rest jobs and device subscriptions. A separate worker runs from the same image, claims due jobs once, and sends Web Push. No reliance on page timers for background delivery. The hosting bundle remains Compose plus environment settings.

## Constraints
- Preserve existing environment files, live containers and user data. No commit, push or deployment in this task.
- Session and origin checks on all writes; subscriptions owned per user/device and only known HTTPS push-service endpoints allowed.
- No caching authenticated pages/API responses in the service worker. Offline fallback explains that logging needs a connection.
- Notifications require consent and configured VAPID keys. iPhone installation and real-device testing remain explicit requirements.
- Background delivery is best effort; at most one send attempt per timer, no repeated reminders. Claim-before-send avoids duplicate delivery after worker crashes, with a documented chance of a missed notification on crash.

## Interfaces
- `RestTimer`: id, exerciseKey, exerciseName, setIndex (zero-based), endsAt ISO, deviceId nullable, version.
- `TrainingData.restTimer: RestTimer|null`; `LoggedWorkout.startedAt: string|null`, `durationSeconds: number|null`.
- `save-draft` optionally includes `timer: {autoRest:boolean,deviceId?:string,completed?:{key:string,setIndex:number}}`. Start only on a newly checked set; clear when its originating set is unchecked, rest is zero, all sets are complete or auto rest is disabled.
- `finish-workout` optionally includes `finishedAt` ISO; persist duration using saved start and the first finish tap; old logs stay null.
- Commands: `extend-rest {timerId,expectedVersion}`, `ack-rest {timerId}`, `cancel-rest {timerId}`. Extension invalidates the old job and creates a new timer.
- `/api/push`: GET returns `{available,publicKey}`; POST accepts `subscribe {deviceId,subscription}` or `unsubscribe {deviceId}`. Server validates subscription keys, endpoint, ownership and same origin.
- `/api/rest/[id]`: authenticated GET returns `{active}` for service worker stale-event checks.
- `scripts/rest-worker.mjs` exports `dispatchDueTimers(pool,send)` for DB-backed tests; runs as worker when executed directly. Serializes on the same user row lock as training mutations and rechecks current state before a single delivery attempt.
- `src/components/timer-preferences.tsx`: `useTimerPreferences()` returns `{preferences,setPreferences,deviceId,enableAudio,playAlert,stopAlert}`. Preferences: autoRest true, sound false, vibrate true, keepScreenOn false. Device ID stable in local storage. Settings are per-device.
- `TimerSettings` component renders device preferences and notification subscription controls. It registers/uses `/sw.js` and gets runtime public VAPID key from `/api/push`.

## Tasks
- [x] Backend: additive migration, duration/rest commands, push APIs, persistent worker, domain and PostgreSQL regression checks.
- [x] PWA: manifest, S icons, service worker, offline fallback, install/help and per-device timer settings; permission-denied/unsupported states.
- [x] Workout UI: elapsed clock, countdown, +30s/Skip/OK, single completion cue, finish duration, history; safe autosave interaction and restore after navigation.
- [x] Hosting: worker in Compose, runtime VAPID settings and key generation, Docker script copying; migration and worker health checks.
- [x] Verify unit/lint/build/API/browser/worker behavior; update feature list, project map and setup instructions with honest limits.

## Review focus
- Delayed/out-of-order draft saves must not start rest for the wrong set or reset it on a reload.
- Finish/skip/extend/uncheck/sign-out must prevent stale scheduled notifications; worker/client validation and ownership checks.
- Multiple workers and retries must not produce repeated pushes. Dead subscriptions are removed, and delivery failures do not log secrets.
- Permission denial and absent VAPID settings must leave ordinary workout tracking usable.
- PWA navigation, notification-click target, offline handling and icon assets must not expose cached account data.

## Verification and handoff
- Production Docker build passed: unit tests (19 passed; 1 opt-in DB suite skipped), ESLint and Next.js type/production compilation.
- Combined disposable PostgreSQL/API/worker/browser suite passed: private ownership/CSRF/input limits, duration/retry stability, deadline restoration, skip/extend/uncheck/final-set rules, concurrent single-delivery claim, expired subscription cleanup, worker process heartbeat, PWA registration/icons/offline privacy and denied permissions.
- Browser regression covers rapid check/uncheck behind a held save and a phone clock two minutes ahead. Clock display/finish use the server offset; unreasonable finish timestamps fall back to server time.
- Independent read-only review completed; both reported issues fixed and covered.
- Updated source and hosting templates only; existing hosting containers, environment files and database were not changed by this task. No commit, push or deployment.
- Remaining external verification: stable VAPID keys in hosting env, deployed HTTPS origin, notification permission and actual iPhone/Android delivery. See README.
