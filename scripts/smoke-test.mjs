import { execFileSync } from "node:child_process";
import { createHash, createHmac, randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { createServer } from "node:net";

// Every container, account and database below is disposable test-only state.
// No app login bypass or production fixture endpoint is used.
const image = process.argv[2] ?? "socialgym:test";
const docker = (...args) => execFileSync("docker", args, { encoding: "utf8", timeout: 120_000 }).trim();
const suffix = randomBytes(6).toString("hex");
const network = `socialgym-test-${suffix}`;
const password = randomBytes(24).toString("hex");
const secret = randomBytes(32).toString("hex");
let origin;
const postgresImage = "postgres:17-alpine@sha256:a77aa70e641402a21411b92b721c58d10f23b50ae5fdd2333efd22d166e1e5f7";
const sleep = () => new Promise(resolve => setTimeout(resolve, 1000));
let container;
let database;
let networkCreated = false;
let base;
const sessionCookieName = () => `socialgym-${createHash("sha256").update(origin).digest("hex").slice(0, 12)}.session_token`;

function sql(query) {
  return docker("exec", database, "psql", "-v", "ON_ERROR_STOP=1", "-U", "socialgym", "-d", "socialgym", "-tAc", query);
}

function seedUser(label) {
  // IDs/tokens contain only generated hex, and labels below are test constants.
  const id = randomBytes(16).toString("hex");
  const sessionId = randomBytes(16).toString("hex");
  const token = randomBytes(32).toString("hex");
  const name = label.replaceAll("'", "''");
  sql(`INSERT INTO "user" ("id","name","email","emailVerified","createdAt","updatedAt") VALUES ('${id}','${name}','${id}@test.invalid',true,NOW(),NOW());
    INSERT INTO "session" ("id","userId","token","expiresAt","createdAt","updatedAt") VALUES ('${sessionId}','${id}','${token}',NOW()+INTERVAL '1 day',NOW(),NOW());`);
  const signature = createHmac("sha256", secret).update(token).digest("base64");
  return { id, cookie: `${sessionCookieName()}=${encodeURIComponent(`${token}.${signature}`)}` };
}

async function api(cookie, command, expected = 200, options = {}) {
  const headers = { Cookie: cookie, ...options.headers };
  const init = command === undefined ? { headers } : {
    method: "POST", headers: { "Content-Type": "application/json", Origin: origin, ...headers }, body: JSON.stringify(command),
  };
  const response = await fetch(`${base}/api/training`, { ...init, signal: AbortSignal.timeout(20_000) });
  const result = await response.json();
  assert.equal(response.status, expected, `Training API ${command?.action || "GET"}: ${JSON.stringify(result.error || "unexpected status")}`);
  return result;
}

async function waitForApp() {
  for (let attempt = 0; attempt < 90; attempt++) {
    try {
      const response = await fetch(`${base}/api/ready`, { signal: AbortSignal.timeout(2000) });
      if (response.status === 200) return;
    } catch { /* Startup includes committed Prisma migrations. */ }
    await sleep();
  }
  assert.fail("App must migrate and become ready");
}

try {
  docker("network", "create", network);
  networkCreated = true;
  database = docker("run", "--detach", "--network", network, "--network-alias", "db",
    "--tmpfs", "/var/lib/postgresql/data", "--env", `POSTGRES_PASSWORD=${password}`,
    "--env", "POSTGRES_USER=socialgym", "--env", "POSTGRES_DB=socialgym", postgresImage);
  let databaseReady = false;
  for (let attempt = 0; attempt < 60; attempt++) {
    try { docker("exec", database, "pg_isready", "-U", "socialgym", "-d", "socialgym"); databaseReady = true; break; }
    catch { await sleep(); }
  }
  assert.ok(databaseReady, "Temporary PostgreSQL must start");
  // Choose the test URL before app startup so browser Origin and auth base URL
  // agree. Never weaken the production same-origin check for browser tests.
  const listener = createServer();
  await new Promise(resolve => listener.listen(0, "127.0.0.1", resolve));
  const hostPort = listener.address().port;
  await new Promise(resolve => listener.close(resolve));
  origin = `http://127.0.0.1:${hostPort}`;
  container = docker("run", "--detach", "--network", network, "--publish", `127.0.0.1:${hostPort}:3000`,
    "--env", `DATABASE_URL=postgresql://socialgym:${password}@db:5432/socialgym`,
    "--env", `BETTER_AUTH_SECRET=${secret}`, "--env", `BETTER_AUTH_URL=${origin}`, image);
  const info = JSON.parse(docker("inspect", container))[0];
  const port = info.NetworkSettings.Ports["3000/tcp"][0].HostPort;
  base = `http://127.0.0.1:${port}`;
  await waitForApp();

  const home = await fetch(base);
  assert.equal(home.status, 200);
  assert.match(home.headers.get("content-type"), /text\/html/);
  assert.match(await home.text(), /Your lifts\./, "Real Phase 1 home is rendered");
  assert.equal(await (await fetch(`${base}/health`)).text(), "ok\n");
  assert.equal((await fetch(`${base}/missing-page`)).status, 404);
  const session = await fetch(`${base}/api/auth/get-session`);
  assert.equal(session.status, 200);
  assert.equal(await session.json(), null, "Anonymous request has no session");
  const forged = await fetch(`${base}/api/auth/get-session`, { headers: { Cookie: `${sessionCookieName()}=forged-token.forged-signature` } });
  assert.equal(await forged.json(), null, "Forged cookie cannot authenticate");
  await api("", undefined, 401);
  await api(`${sessionCookieName()}=forged-token.forged-signature`, undefined, 401);
  await api("", { action: "save-profile", profile: {} }, 401);
  for (const page of ["plan", "workout", "history", "profile"]) {
    const protectedPage = await fetch(`${base}/${page}`, { redirect: "manual" });
    assert.ok([302, 303, 307, 308].includes(protectedPage.status), `${page} must redirect anonymous users`);
    assert.match(protectedPage.headers.get("location"), /\/sign-in/);
  }
  const signup = await fetch(`${base}/api/auth/sign-up/email`, {
    method: "POST", headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify({ name: "Not allowed", email: "nobody@example.com", password: "not-enabled-password" }),
  });
  assert.equal(signup.status, 400);
  assert.equal((await signup.json()).code, "EMAIL_PASSWORD_SIGN_UP_DISABLED");
  const untrustedAuth = await fetch(`${base}/api/auth/sign-up/email`, {
    method: "POST", headers: { "Content-Type": "application/json", Origin: "https://untrusted.example" },
    body: JSON.stringify({ name: "Not allowed", email: "nobody@example.com", password: "not-enabled-password" }),
  });
  assert.equal(untrustedAuth.status, 403, "Better Auth rejects untrusted origins");

  const a = seedUser("API Test A"), b = seedUser("API Test B");
  let data = await api(a.cookie);
  assert.equal(data.user.id, a.id, "Signed test session authenticates the right account");
  assert.equal(data.activePlan, null);
  assert.deepEqual(data.workouts, []);
  assert.deepEqual(data.archivedPlans, []);
  assert.deepEqual(data.profile, { unit: "kg", step: 2.5, goal: "muscle" });

  const forbidden = await fetch(`${base}/api/training`, { method: "POST", headers: { Cookie: a.cookie, "Content-Type": "application/json", Origin: "https://untrusted.example" }, body: JSON.stringify({ action: "save-profile", profile: data.profile }) });
  assert.equal(forbidden.status, 403, "Training writes require the trusted origin");
  const missingOrigin = await fetch(`${base}/api/training`, { method: "POST", headers: { Cookie: a.cookie, "Content-Type": "application/json" }, body: "{}" });
  assert.equal(missingOrigin.status, 403);
  const invalidJson = await fetch(`${base}/api/training`, { method: "POST", headers: { Cookie: a.cookie, "Content-Type": "application/json", Origin: origin }, body: "{" });
  assert.equal(invalidJson.status, 400);
  const wrongType = await fetch(`${base}/api/training`, { method: "POST", headers: { Cookie: a.cookie, "Content-Type": "text/plain", Origin: origin }, body: "{}" });
  assert.equal(wrongType.status, 415);
  const tooLarge = await fetch(`${base}/api/training`, { method: "POST", headers: { Cookie: a.cookie, "Content-Type": "application/json", Origin: origin }, body: JSON.stringify({ padding: "x".repeat(270_000) }) });
  assert.equal(tooLarge.status, 413);
  await api(a.cookie, { action: "save-profile", profile: { unit: "kg", step: -1, goal: "muscle" } }, 400);
  data = await api(a.cookie, { action: "save-profile", profile: { unit: "lb", step: 1.25, goal: "strength" } });
  assert.deepEqual(data.profile, { unit: "lb", step: 1.25, goal: "strength" });
  data = await api(a.cookie, { action: "create-exercise", name: "Private test fly" });
  const custom = data.exercises.find(e => e.custom && e.name === "Private test fly");
  assert.ok(custom);
  assert.ok(!(await api(b.cookie)).exercises.some(e => e.id === custom.id), "Private exercises never leak to another account");
  await api(a.cookie, { action: "create-exercise", name: "private TEST fly" }, 409);

  const lift = { key: "test-bench", exerciseId: "bench", name: "Spoofed name", group: "Spoofed group", unit: "kg", step: 2.5, sets: 3, reps: 8, load: 55, kind: "resistance", rest: 180 };
  const assisted = { ...lift, key: "test-assisted", exerciseId: "assisted", kind: "assistance", load: 30, rest: 120 };
  const days = [{ type: "Upper", exercises: [lift, assisted] }, ...Array.from({ length: 6 }, () => ({ type: "Rest", exercises: [] }))];
  const newPlan = { action: "save-plan", planId: null, expectedActiveId: null, expectedVersion: null, name: "Original split", days };
  await api(b.cookie, { ...newPlan, days: [{ type: "Custom", exercises: [{ ...lift, exerciseId: custom.id }] }] }, 404);
  data = await api(a.cookie, newPlan);
  const original = data.activePlan;
  assert.equal(original.count, 7);
  assert.equal(original.days[0].exercises[0].name, "Barbell bench press", "Server owns catalogue metadata");
  assert.equal(original.days[0].exercises[1].name, "Assisted pull-up");
  await api(b.cookie, { action: "start-workout", planId: original.id, expectedVersion: original.version, dayIndex: 0 }, 404);
  await api(b.cookie, { ...newPlan, planId: original.id, expectedActiveId: original.id, expectedVersion: original.version }, 404);
  await api(a.cookie, { action: "start-workout", planId: original.id, expectedVersion: original.version, dayIndex: 1 }, 400);
  data = await api(a.cookie, { action: "start-workout", planId: original.id, expectedVersion: original.version, dayIndex: 0 });
  let draft = data.draft;
  assert.equal(draft.dayLabel, "Monday");
  assert.equal((await api(a.cookie, { action: "start-workout", planId: original.id, expectedVersion: original.version, dayIndex: 0 })).draft.id, draft.id, "Repeated start does not duplicate a draft");
  await api(a.cookie, { ...newPlan, name: "Blocked replacement", expectedActiveId: original.id, expectedVersion: original.version }, 409);
  await api(a.cookie, { action: "finish-workout", draftId: draft.id, expectedVersion: draft.version }, 400);
  await api(b.cookie, { action: "save-draft", draftId: draft.id, expectedVersion: draft.version, exercises: [] }, 404);
  await api(b.cookie, { action: "discard-draft", draftId: draft.id, expectedVersion: draft.version }, 404);
  await api(b.cookie, { action: "finish-workout", draftId: draft.id, expectedVersion: draft.version }, 404);
  await api(a.cookie, { action: "save-draft", draftId: draft.id, expectedVersion: draft.version, exercises: [{ key: lift.key, sets: Array.from({ length: 31 }, () => ({ load: 55, reps: 8, done: false })) }, { key: assisted.key, sets: [{ load: 30, reps: 8, done: false }] }] }, 400);
  const staleVersion = draft.version;
  data = await api(a.cookie, { action: "save-draft", draftId: draft.id, expectedVersion: draft.version, exercises: [
    { key: lift.key, name: "Client cannot change this", sets: [{ load: 57.5, reps: 9, done: true }, { load: 55, reps: 8, done: false }] },
    { key: assisted.key, sets: [{ load: 27.5, reps: 8, done: true }, { load: 30, reps: 8, done: false }] },
  ] });
  draft = data.draft;
  assert.equal(draft.exercises[0].name, "Barbell bench press");
  assert.equal(draft.exercises[1].kind, "assistance");
  await api(a.cookie, { action: "save-draft", draftId: draft.id, expectedVersion: staleVersion, exercises: draft.exercises }, 409);
  data = await api(a.cookie, { action: "finish-workout", draftId: draft.id, expectedVersion: draft.version });
  assert.equal(data.draft, null);
  assert.equal(data.workouts.length, 1);
  assert.deepEqual(data.workouts[0].exercises[0].sets, [{ load: 57.5, reps: 9 }]);
  assert.deepEqual(data.workouts[0].exercises[1].sets, [{ load: 27.5, reps: 8 }]);
  assert.equal(data.workouts[0].exercises[0].unit, "kg", "Profile units do not rewrite workout snapshots");
  assert.equal((await api(a.cookie, { action: "finish-workout", draftId: draft.id, expectedVersion: draft.version })).workouts.length, 1, "Lost-response retries are idempotent");

  const fourDays = [days[0], ...Array.from({ length: 3 }, () => ({ type: "Rest", exercises: [] }))];
  data = await api(a.cookie, { ...newPlan, planId: original.id, expectedActiveId: original.id, expectedVersion: original.version, name: "Edited split", days: fourDays });
  assert.equal(data.activePlan.count, 4);
  assert.equal(data.workouts[0].planName, "Original split");
  assert.equal(data.workouts[0].dayLabel, "Monday", "Old seven-day labels survive a four-day plan edit");
  let active = data.activePlan;
  await api(a.cookie, { ...newPlan, planId: active.id, expectedActiveId: active.id, expectedVersion: original.version, name: "Stale edit" }, 409);
  data = await api(a.cookie, { ...newPlan, expectedActiveId: active.id, expectedVersion: active.version, name: "Replacement split", days: fourDays });
  active = data.activePlan;
  assert.equal(data.archivedPlans.length, 1);
  assert.equal(data.archivedPlans[0].id, original.id);
  assert.equal(data.workouts[0].planName, "Original split");
  await api(a.cookie, { ...newPlan, planId: original.id, expectedActiveId: active.id, expectedVersion: active.version, name: "Cannot edit archive" }, 409);
  await api(a.cookie, { action: "start-workout", planId: original.id, expectedVersion: original.version, dayIndex: 0 }, 404);

  const concurrent = await Promise.all(["Race A", "Race B"].map(name => fetch(`${base}/api/training`, { method: "POST", headers: { Cookie: a.cookie, "Content-Type": "application/json", Origin: origin }, body: JSON.stringify({ ...newPlan, expectedActiveId: active.id, expectedVersion: active.version, name, days: fourDays }) })));
  assert.deepEqual(concurrent.map(r => r.status).sort(), [200, 409], "Only one concurrent replacement can win");
  data = await api(a.cookie);
  assert.equal(data.archivedPlans.length, 2);
  assert.equal(sql(`SELECT count(*) FROM "TrainingPlan" WHERE "userId"='${a.id}' AND "archivedAt" IS NULL`), "1", "Database contains one active plan");
  const other = await api(b.cookie);
  assert.equal(other.activePlan, null);
  assert.deepEqual(other.workouts, []);
  assert.deepEqual(other.archivedPlans, []);

  // Restart only this test app. Durable training data must survive process replacement.
  docker("restart", container);
  const restarted = JSON.parse(docker("inspect", container))[0];
  base = `http://127.0.0.1:${restarted.NetworkSettings.Ports["3000/tcp"][0].HostPort}`;
  await waitForApp();
  const afterRestart = await api(a.cookie);
  assert.equal(afterRestart.activePlan.id, data.activePlan.id);
  assert.equal(afterRestart.workouts[0].id, data.workouts[0].id);
  assert.equal(afterRestart.archivedPlans.length, 2);

  const authTables = sql("SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_name IN ('user','session','account','verification')");
  assert.equal(authTables, "4");
  const trainingTables = sql("SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_name IN ('TrainingProfile','CustomExercise','TrainingPlan','WorkoutDraft','LoggedWorkout')");
  assert.equal(trainingTables, "5", "Training migration is applied");
  docker("exec", container, "node", "node_modules/prisma/build/index.js", "migrate", "deploy");
  assert.notEqual(info.Config.User, "root");
  assert.ok(info.Config.User);
  console.log(`PASS: HTTP auth/CSRF/body limits, profile and exercise privacy, plans, durable drafts/logs, stale writes, ownership, single-active-plan concurrency, snapshots, idempotent finish, restart persistence and non-root runtime (${image})`);

  if (process.env.PHASE1_BROWSER_TEST === "1") {
    const browserUser = seedUser("UI Test");
    const { runBrowserTests } = await import("../tests/browser/phase1.mjs");
    await runBrowserTests({ base, cookie: browserUser.cookie, origin });
  }
  // A reachable Postgres with an incomplete training schema is not ready.
  sql('ALTER TABLE "TrainingPlan" RENAME TO "TrainingPlan_test_unavailable"');
  try {
    assert.equal((await fetch(`${base}/api/ready`)).status, 503, "Readiness checks the training schema too");
  } finally {
    sql('ALTER TABLE "TrainingPlan_test_unavailable" RENAME TO "TrainingPlan"');
  }
  assert.equal((await fetch(`${base}/api/ready`)).status, 200);
  console.log("PASS: readiness rejects an incomplete training schema and recovers after restoration.");
} catch (error) {
  if (container) console.error(docker("logs", container));
  throw error;
} finally {
  // Remove only resources created by this test, never existing hosting stacks.
  if (container) docker("rm", "--force", "--volumes", container);
  if (database) docker("rm", "--force", "--volumes", database);
  if (networkCreated) docker("network", "rm", network);
}
