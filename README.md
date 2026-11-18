# SocialGym

Next.js + TypeScript + Tailwind CSS, with Better Auth, Prisma 7 and PostgreSQL 17.

- [Project flow](documentation/project-flow.html)
- [Function list](documentation/function-list.html)
- [Application stack](documentation/applicationStack.html)
- [Infrastructure](documentation/infrastructure.html)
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

**Status:** implemented locally. Real Google sign-in still needs your credentials and a real-account check. No demo-login endpoint exists in the application. This work has not been pushed or deployed; WUD and Cloudflare are not configured.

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
npm run build
docker build -t socialgym:phase1-test .
node scripts/smoke-test.mjs socialgym:phase1-test
npm run test:e2e -- socialgym:phase1-test
```

- Unit tests cover settings, day labels, steps and validation.
- The smoke suite creates disposable PostgreSQL/app containers, applies migrations, and tests the real HTTP API: sessions, ownership, drafts, logs, stale writes, active-plan races and restart persistence.
- Browser tests use temporary signed sessions created only inside that test database. They do not test Google's consent screen or add an app login bypass.
- Windows browser tests use installed Microsoft Edge. On Linux, first run `npx playwright install --with-deps chromium`.
- Browser screenshots are written to `.runtime/test-results/` (ignored by Git).
- Existing hosting containers and data are outside the test fixture.

`tests/training-service.test.ts` also supports an explicit `TRAINING_TEST_DATABASE_URL`; it skips without that variable. Never point it at a hosting database.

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

## GitHub Actions → GHCR

Workflow: `.github/workflows/container.yml`.

| Event | Result |
| --- | --- |
| PR into main / develop | Build + tests; no publishing |
| Push to develop | Publish the tested image as `:dev` |
| Push to main | Publish the tested image as `:prod` |
| Manual run on either branch | Same pipeline for that branch |

Publishing uses the exact tested image and also tags `sha-<full-commit>`. The built-in `GITHUB_TOKEN` has package write access only in the publishing job.

WUD labels watch only the selected tag's digest. WUD and Cloudflare remain future setup. Database-image auto-updates are disabled; schema rollback and data recovery need a release-specific backup plan.
