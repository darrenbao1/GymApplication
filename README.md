# GymTracker

Next.js + TypeScript + Tailwind CSS, with Better Auth, Prisma 7 and PostgreSQL 17.

- [Project flow](documentation/project-flow.html)
- [Function list](documentation/function-list.html)
- [Application stack](documentation/applicationStack.html)
- [Infrastructure](documentation/infrastructure.html)
- [Deployment guide with copyable commands](documentation/deployment.html)
- [Phase 1 design preview](documentation/phase1.html) — browser-only sample data, separate from the app

## Phase 1

- Home → Google sign-in → Plan, Workout, History and Profile.
- One active plan per user; replacing it archives the old plan.
- Plans with 1–31 days. Seven days use weekdays; other lengths use Day 1, Day 2…
- Suggested/custom day names, a small lift list, and private custom exercises.
- Per-lift units, steps, sets, reps, starting load, rest and assisted-load mode.
- Assisted lifts can use band levels: step 1 by default; lower means less help; level 0 means no help. Switching between weight and levels resets the starting value to 0, and history keeps its original unit.
- Server-saved workout drafts; checked sets become completed workout logs.
- Past plans are read-only. Old workouts keep the names, units and loads used at the time.
- Server ownership checks, stale-write rejection and a database rule for one active plan.

**Status:** implemented and verified with local API, worker and browser tests. Google sign-in and Web Push require environment credentials. There is no demo-login endpoint. Apply hosting Compose/environment changes separately from image updates; verify Google login and notification delivery on your deployed origin.

## Edit the application locally

Requires Node.js 24, npm and Docker with Linux containers. Source development uses port 3002, so an existing hosting container can remain on port 3000.

```powershell
npm ci
# Only if .env.local does not already exist:
Copy-Item .env.development.example .env.local
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Paste the generated value into `BETTER_AUTH_SECRET` in `.env.local`. Keep `.env.local` for source development and `.env` for hosting Compose settings. Existing environment files are not replaced by this setup.

```powershell
# Use the explicit project name for all source-database up/down commands.
docker compose -p socialgym-source-development -f compose.development.yml up -d --wait
npm run db:deploy
npm run dev -- --port 3002
```

Open http://localhost:3002. The source database is loopback-only on port 5433. Its development-only credentials match `.env.development.example`; do not use them for hosting.

## Enable Google sign-in

Create a Google OAuth **Web application** client, then set these server-side values in `.env.local` (or the hosting `.env`):

```text
BETTER_AUTH_URL=http://localhost:3002
GOOGLE_CLIENT_ID=your-client-id
GOOGLE_CLIENT_SECRET=your-client-secret
```

Register this exact callback in Google Cloud:

```text
http://localhost:3002/api/auth/callback/google
```

For another environment, use its actual browser URL followed by `/api/auth/callback/google`. Use separate development and production clients. `BETTER_AUTH_URL` must match the origin opened in the browser, including the port. Restart the app after changing credentials.

Session cookie names are separate for each app origin, so local dev and prod on different ports can stay signed in independently.

The sign-in button is disabled when credentials are missing. Configure test users/consent settings in Google Cloud and decide the public registration policy before opening access. No secrets are included in browser code or baked into the image.

## Hosting machine: two-file deployment

Copy `compose.yml` and `.env.example` into each hosting directory. Rename `.env.example` to `.env` and set:

| Setting | Dev | Prod |
| --- | --- | --- |
| `COMPOSE_PROJECT_NAME` | `socialgym-dev` | `socialgym-prod` |
| `IMAGE_TAG` | `dev` | `prod` |
| `HOST_PORT` | `3001` | `3000` |
| `BETTER_AUTH_URL` | `http://localhost:3001` | `http://localhost:3000` |

Keep `IMAGE_REPOSITORY=ghcr.io/darrenbao1/socialgym`. Generate separate hex values for `POSTGRES_PASSWORD` and `BETTER_AUTH_SECRET` per environment. Add the new settings to existing hosting `.env` files before using this Compose version. The hosting machine needs Docker and Compose v2; no source code, Node installation or Git checkout.

For private images, log in once using a classic GitHub PAT with `read:packages` as the password:

```sh
docker login ghcr.io --username darrenbao1
```

After the image has been published, run inside each hosting directory:

```sh
docker compose config --quiet
docker compose pull
docker compose up -d --wait --wait-timeout 180
docker compose ps
```

Each project has its own database and named volume. Database ports stay private. App ports bind to loopback by default; `localhost` means the hosting machine.

Back up PostgreSQL before schema changes. Do not use `docker compose down -v` for routine updates. Changing `POSTGRES_PASSWORD` in `.env` does not change an initialized database password; rotate it in PostgreSQL too. Hex passwords avoid URL-encoding issues in the constructed `DATABASE_URL`.

## Test the functionality

```powershell
npm test
npm run lint
npm run typecheck
docker build -t socialgym:test .
npm run test:smoke -- socialgym:test
npm run test:integration -- socialgym:test
npm run test:browser -- socialgym:test
# Or run all three container-backed groups:
npm run test:container -- socialgym:test
```

Tests are organized by responsibility:

- `tests/unit/`: fast logic, validation, settings and service-worker checks. `npm test` runs these without Docker. The Dockerfile also runs them, lint and the application build.
- `tests/integration/`: real HTTP API checks for authentication, profiles, privacy, plans/workouts, cycles, timers and push delivery.
- `tests/browser/`: real browser journeys for the workout flow, cycles and exercise history.
- `tests/smoke/`: packaged application startup, migrations, non-root runtime, readiness and worker heartbeat.
- `tests/helpers/`: disposable Docker/PostgreSQL environment, sessions, API client and training fixtures.

Node's test runner reports named suites and scenarios with assertion details and stack traces. Independent suites continue after another suite fails; a failed step within a stateful journey stops that journey. Each container suite owns its temporary database, app and network. Tests within a suite and container suites run sequentially to avoid schema/restart races and excessive resource use. No hosting containers or data are used.

To run one file or filter a named test:

```powershell
# TEST_IMAGE defaults to socialgym:test
node --import tsx --test --test-reporter=spec tests/integration/auth.test.mjs
node --import tsx --test --test-name-pattern="forged" tests/integration/auth.test.mjs
```

Browser tests use temporary signed sessions created only inside the test database. They do not test Google's consent screen or add an application login bypass. Windows uses installed Microsoft Edge. On Linux, first run `npx playwright install --with-deps chromium`. Browser screenshots are written to `.runtime/test-results/` (ignored by Git), and CI uploads that folder even when tests fail.

The optional `tests/integration/training-service.test.ts` requires an explicit `TRAINING_TEST_DATABASE_URL` pointing to a migrated, disposable test database; it skips without that variable. Never point it at a hosting database. Container-backed HTTP tests run without this variable.

The existing `npm run test:e2e -- IMAGE` command still runs all container-backed groups. `node scripts/smoke-test.mjs IMAGE` remains a compatibility command for smoke plus API integration checks. No phase flags are needed.

Maintenance: the production-dependency audit is clean. The lint tooling has a dev-only `picomatch` advisory (`GHSA-fc5q-39xc-vjpf`) awaiting an upstream patch; do not use a forced dependency downgrade to clear it.

## Data and updates

| Area | Where it lives |
| --- | --- |
| Screens | `src/app/` routes + `src/components/` |
| Session checks | `src/lib/session.ts`, protected layout and `/api/training` |
| Input rules and ownership | `src/lib/training-validation.ts`, `training-service.ts` |
| Tables and migrations | `prisma/` |
| Plan days and lift settings | `TrainingPlan.days` JSON |
| Current session | `WorkoutDraft` snapshot + version |
| Completed sets | `LoggedWorkout` snapshot |

Draft saves are sent in order. A stale version is rejected rather than overwriting another tab. Finish retries do not create duplicate logs. Profile defaults apply to new lifts; changing units does not convert existing plans or history. Assisted mode means lower support is harder; progression remains manual.

After editing the Prisma schema, use `npm run db:migrate -- --name descriptive_name` against the source database and commit the migration. Hosting images apply committed migrations before the server starts; migration failure prevents startup. Never run `db push` or `migrate dev` against production. Keep the Prisma CLI, client and adapter on the same version (7.10.1); Better Auth's adapter does not yet support Prisma 8.

## Timers, notifications and PWA

Start workout starts an elapsed clock, including rest time. Finish records the duration in the workout summary and history. Older workouts keep an unknown duration. Checking a set starts that exercise's saved rest time in a compact island below the top navigation. Tap it for +30s and Skip; OK dismisses Rest done. The collapsed island stays small while scrolling through sets. Zero rest and the final set do not start another countdown.

Profile → Timers controls auto rest, a short in-app sound/vibration cue, screen wake lock and push notifications. Test sound & vibration plays only inside the app; it does not send a push notification. Preferences are saved on the current device. A rest sends at most one push to the device that started it, when enabled. There are no reminder notifications.

The hosting Compose file now runs **app + rest-worker + db**. Copy the updated Compose file when upgrading; WUD image updates do not add new services or environment settings. Both app and worker use the same GHCR image, and WUD watches both. PostgreSQL stores the deadline and delivery claim so page suspension and container restarts do not restart the timer or repeat a push.

To enable push, generate one VAPID key pair per environment:

```powershell
# Source checkout:
npm run push:keys

# Hosting machine, after pulling the image containing this feature:
docker compose run --rm --no-deps app node -e "console.log(require('web-push').generateVAPIDKeys())"
```

Add the generated `publicKey` and `privateKey` to the hosting `.env` as `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`. Set `VAPID_SUBJECT=mailto:your-real-contact-email`. Keep the key pair stable across deployments; replacing it requires subscribing devices again. The private key is runtime-only. Without valid keys, ordinary workout clocks/rest timers still work and push controls explain that setup is needed.

```powershell
docker compose pull
docker compose up -d --wait
docker compose logs -f rest-worker
```

For source development, run the worker in a second terminal with `node --env-file=.env.local scripts/rest-worker.mjs`. It uses the same source database and VAPID settings as Next.js.

Open the app over HTTPS (or localhost for desktop testing), then use Profile → Timers → Rest timer on → Allow notifications. Install through the browser's Install app option; on iPhone/iPad use Share → Add to Home Screen and enable notifications from the installed app. The app uses the S icon and opens in standalone mode. It caches only the public offline screen and icons: signing in, logging sets and syncing still require a connection.

Phone notification settings control push sound/vibration. Delivery is best effort, and alerts older than a minute are skipped rather than appearing long after a rest. The worker records its claim before sending, so a crash at that moment can miss a notification rather than send it twice. Cancellation is rechecked server-side and again before the service worker shows a notification. End-to-end delivery on physical iPhone/Android devices still needs verification with your deployed HTTPS origin.

## GitHub Actions → GHCR

Workflow: `.github/workflows/container.yml`.

| Event | Result |
| --- | --- |
| PR into main / develop | Build + tests; no publishing |
| Push to develop | Publish the tested image as `:dev` |
| Push to main | Publish the tested image as `:prod` |
| Manual run on either branch | Same pipeline for that branch |

Publishing uses the exact tested image and also tags `sha-<full-commit>`. The built-in `GITHUB_TOKEN` has package write access only in the publishing job.

WUD labels watch only the selected tag's digest. The WUD bundle is in `WUD/`; Cloudflare routing is configured on the hosting machine. Database-image auto-updates are disabled; schema rollback and data recovery need a release-specific backup plan.

### Flexible workout cycles

After sign-in, Workout suggests the next session. Weekly plans begin on today's weekday in the browser's time zone; other splits begin at Day 1. Missed sessions remain pending across Mondays. Change lets you train another day early, skip with an optional reason, or explicitly start the next cycle. Opening the app does not advance it. Only successful Finish creates a session.

Cycle numbers track rounds through the split; Week tracks elapsed weeks on the plan. History counts sessions by their actual start date (or finish date for old logs), with 7/30/365-day and all-time filters. Skipped days and reasons appear separately. Changing the number of days or which slots are rest/training starts a new cycle and preserves the old snapshot; changing names, lifts or loads keeps it.

The cycle migration is additive and runs at normal app startup. Existing logs remain unchanged; an existing plan gets its first cycle when opened after the update. No additional environment variables are needed.

### Exercise history and GymTracker branding

Each active workout lift opens Last session and Progress without leaving the workout. Finished sessions span routines; weight units and resistance/assistance stay separate. New log snapshots store exercise IDs; older snapshots use name/unit/type matching. Progress defaults to Strength estimate (best per-session Epley estimate), with Heaviest weight and Total lifted (sum of weight × reps) alternatives. Tapping a point shows the metric and all actual sets. Assisted exercises use Least assistance instead; band levels and counterweights are not used for strength estimates or volume charts. Draft sets do not count as records.

The visible app is GymTracker with a GT monogram. Existing SocialGym directories, image/database names, cookie prefixes and storage keys remain compatible. Brand source is `public/icons/gt-icon.svg`; regenerate raster icons with `node scripts/generate-brand-icons.mjs` from the repository root.
