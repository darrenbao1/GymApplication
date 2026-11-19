# GymTracker

GymTracker is a self-hosted workout tracker for planning routines, logging sets, and seeing how lifts progress across sessions. I built it as an installable web app and set up the deployment pipeline from GitHub to my own Docker host.

[Open GymTracker](https://app.darnfel.fyi) · [Developer guide](documentation/developer-guide.md) · [GitHub Actions workflow](.github/workflows/container.yml)

| Log a workout | Track progress over time |
| --- | --- |
| <img src="documentation/images/workout-mobile.png" width="280" alt="GymTracker on mobile showing an active rest timer, assisted pull-up sets, and bottom navigation"> | <img src="documentation/images/exercise-progress-mobile.png" width="280" alt="GymTracker on mobile showing estimated bench press strength across three sessions, with the selected session's logged weight and reps"> |

*Mobile screenshots from browser tests using sample data. The live app uses Google sign-in.*

## What you can do

- Build a training split and see which session is next, with options to train ahead or skip a day.
- Log weights and reps in a saved workout draft, and check exercise history without leaving the session.
- Track rest between sets and opt in to Web Push alerts on supported devices.

### Three ways to track a lift

![GymTracker homepage preview with strength estimate, heaviest weight, and total lifted charts for four sample bench press sessions](documentation/images/progress-charts.png)

- **Strength estimate** uses the weight and reps you log to estimate your one-rep max for each session.
- **Heaviest weight** shows the most weight you lifted in a single set each session.
- **Total lifted** multiplies weight by reps for each set and adds those amounts for the session.

## How I ship it

```text
GitHub → Actions builds and tests the Docker image → GHCR → Docker Compose on my host
```

GitHub Actions runs unit checks during the build, then runs container smoke tests, API integration tests against disposable PostgreSQL, and Chromium browser tests against that image. The publishing job pushes the same image that passed those checks to GitHub Container Registry. `main` publishes `:prod`, and `develop` publishes `:dev`. Docker Compose runs the app and its rest timer worker from the published image alongside PostgreSQL.

The app uses Next.js, TypeScript, and Tailwind CSS, with Better Auth for Google sign-in and Prisma for PostgreSQL access. A separate worker reads rest deadlines from the database and sends Web Push alerts, so a backgrounded tab can still receive a notification.

## Develop locally

Use Node.js 24 and Docker with Linux containers. The [local setup guide](documentation/developer-guide.md#local-development) covers the environment file, development database, and migrations. Follow the [Google sign-in setup](documentation/developer-guide.md#enable-google-sign-in) to use the authenticated screens locally.

Run `npm test` for fast unit checks. The [testing guide](documentation/developer-guide.md#test-the-functionality) shows how to run the API, browser, and container suites against a local Docker build.

## Documentation

- [Deployment walkthrough](documentation/deployment.html) for hosting setup and copyable commands.
- [Infrastructure diagram](documentation/infrastructure.html) for the build pipeline, containers, and request flow.
- [Developer guide](documentation/developer-guide.md) for local setup, tests, migrations, and Web Push configuration.
- [Project flow](documentation/project-flow.html), [feature reference](documentation/function-list.html), and [application stack](documentation/applicationStack.html) for a closer look at the app.
- [Early design prototype](documentation/phase1.html) for the original browser-only concept using sample data.
