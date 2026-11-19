# GymTracker

GymTracker is a self-hosted workout tracker for planning routines, logging sets, and seeing how lifts progress across sessions. I built it as an installable web app and set up the deployment pipeline from GitHub to my own Docker host.

[Open GymTracker](https://app.darnfel.fyi) · [GitHub Actions workflow](.github/workflows/container.yml)

| Log a workout | Track progress over time |
| --- | --- |
| <img src="assets/readme/workout-mobile.png" width="280" alt="GymTracker on mobile showing an active rest timer, assisted pull-up sets, and bottom navigation"> | <img src="assets/readme/exercise-progress-mobile.png" width="280" alt="GymTracker on mobile showing estimated bench press strength across three sessions, with the selected session's logged weight and reps"> |

*Mobile screenshots from browser tests using sample data. The live app uses Google sign-in.*

## What you can do

- Build a training split and see which session is next, with options to train ahead or skip a day.
- Log weights and reps in a saved workout draft, and check exercise history without leaving the session.
- Track rest between sets and opt in to Web Push alerts on supported devices.

### Three ways to track a lift

![GymTracker homepage preview with strength estimate, heaviest weight, and total lifted charts for four sample bench press sessions](assets/readme/progress-charts.png)

- **Strength estimate** uses the weight and reps you log to estimate your one-rep max for each session.
- **Heaviest weight** shows the most weight you lifted in a single set each session.
- **Total lifted** multiplies weight by reps for each set and adds those amounts for the session.

## How I ship it

```text
GitHub → Actions builds and tests the Docker image → GHCR → Docker Compose on my host
```

GitHub Actions runs unit checks during the build, then runs container smoke tests, API integration tests against disposable PostgreSQL, and Chromium browser tests against that image. On release runs, the same runner pushes the tested image directly to GitHub Container Registry. Docker Compose runs the app and its rest timer worker from the published image alongside PostgreSQL.

The app uses Next.js, TypeScript, and Tailwind CSS, with Better Auth for Google sign-in and Prisma for PostgreSQL access. A separate worker reads rest deadlines from the database and sends Web Push alerts, so a backgrounded tab can still receive a notification.

## Run the tests

With Node.js 24 installed, run `npm ci` and `npm test` for the unit checks. For the suites that run against the packaged app, start Docker in Linux container mode and run:

```sh
docker build -t socialgym:test .
npm run test:container
```

The browser tests use Microsoft Edge on Windows. On Linux, install Chromium first with `npx playwright install --with-deps chromium`. The suites create a disposable database and use sample accounts, so they don’t need production credentials.
