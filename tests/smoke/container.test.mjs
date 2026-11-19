import assert from "node:assert/strict";
import { test } from "node:test";
import { containerSuite } from "../helpers/container-suite.mjs";

containerSuite("Packaged application", (env) => {
  test("serves the homepage, health endpoint and not-found response", async () => {
    const { base } = env;
    const home = await fetch(base);
    assert.equal(home.status, 200);
    assert.match(home.headers.get("content-type"), /text\/html/);
    assert.match(
      await home.text(),
      /Track your lifts\./,
      "GymTracker landing page is rendered",
    );
    assert.equal(await (await fetch(`${base}/health`)).text(), "ok\n");
    assert.equal((await fetch(`${base}/missing-page`)).status, 404);
  });
  test("applies migrations idempotently and runs as a non-root user", async () => {
    const { sql, docker, container, info } = env;
    const authTables = sql(
      "SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_name IN ('user','session','account','verification')",
    );
    assert.equal(authTables, "4");
    const trainingTables = sql(
      "SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_name IN ('TrainingProfile','CustomExercise','TrainingPlan','WorkoutDraft','LoggedWorkout')",
    );
    assert.equal(trainingTables, "5", "Training migration is applied");
    docker(
      "exec",
      container,
      "node",
      "node_modules/prisma/build/index.js",
      "migrate",
      "deploy",
    );
    assert.notEqual(info.Config.User, "root");
    assert.ok(info.Config.User);
  });
  test("rejects incomplete schemas and recovers readiness", async () => {
    const { base, sql } = env;
    // A reachable Postgres with an incomplete training schema is not ready.
    sql('ALTER TABLE "TrainingPlan" RENAME TO "TrainingPlan_test_unavailable"');
    try {
      assert.equal(
        (await fetch(`${base}/api/ready`)).status,
        503,
        "Readiness checks the training schema too",
      );
    } finally {
      sql(
        'ALTER TABLE "TrainingPlan_test_unavailable" RENAME TO "TrainingPlan"',
      );
    }
    assert.equal((await fetch(`${base}/api/ready`)).status, 200);
    console.log(
      "PASS: readiness rejects an incomplete training schema and recovers after restoration.",
    );
  });
  test("starts the rest worker and records a healthy heartbeat without VAPID", async () => {
    const { docker, container, sleep } = env;
    // Verify the actual sidecar entry point and heartbeat without sending any
    // network pushes. It lives only inside this disposable app container.
    docker(
      "exec",
      "--detach",
      "--env",
      "VAPID_PUBLIC_KEY=",
      "--env",
      "VAPID_PRIVATE_KEY=",
      "--env",
      "VAPID_SUBJECT=",
      container,
      "node",
      "scripts/rest-worker.mjs",
    );
    let workerHealthy = false;
    for (let attempt = 0; attempt < 10; attempt++) {
      try {
        docker(
          "exec",
          container,
          "node",
          "scripts/rest-worker.mjs",
          "--healthcheck",
        );
        workerHealthy = true;
        break;
      } catch {
        await sleep();
      }
    }
    assert(
      workerHealthy,
      "Worker entry point starts and writes a healthy database heartbeat",
    );
    console.log(
      "PASS: rest-worker process and heartbeat run without VAPID settings.",
    );
  });
});
