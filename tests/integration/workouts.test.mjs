import assert from "node:assert/strict";
import { test } from "node:test";
import { containerSuite } from "../helpers/container-suite.mjs";
import { trainingFixtures } from "../helpers/training-fixtures.mjs";

containerSuite("Plan and workout lifecycle", (env) => {
  test("enforces ownership, versions, snapshots, idempotency, concurrency and restart persistence", async () => {
    const { base, origin, api, seedUser, sql, docker, container, waitForApp } =
      env;
    const { lift, assisted, days, newPlan } = trainingFixtures();
    const a = seedUser("Workout A"),
      b = seedUser("Workout B");
    await api(a.cookie, {
      action: "save-profile",
      profile: { unit: "lb", step: 1.25, goal: "strength" },
    });
    let data = await api(a.cookie, {
      action: "create-exercise",
      name: "Private test fly",
    });
    const custom = data.exercises.find(
      (e) => e.custom && e.name === "Private test fly",
    );
    await api(
      b.cookie,
      {
        ...newPlan,
        days: [
          { type: "Custom", exercises: [{ ...lift, exerciseId: custom.id }] },
        ],
      },
      404,
    );
    data = await api(a.cookie, newPlan);
    const original = data.activePlan;
    assert.equal(original.count, 7);
    assert.equal(
      original.days[0].exercises[0].name,
      "Barbell bench press",
      "Server owns catalogue metadata",
    );
    assert.equal(original.days[0].exercises[1].name, "Assisted pull-up");
    await api(
      b.cookie,
      {
        action: "start-workout",
        planId: original.id,
        expectedVersion: original.version,
        dayIndex: 0,
      },
      404,
    );
    await api(
      b.cookie,
      {
        ...newPlan,
        planId: original.id,
        expectedActiveId: original.id,
        expectedVersion: original.version,
      },
      404,
    );
    await api(
      a.cookie,
      {
        action: "start-workout",
        planId: original.id,
        expectedVersion: original.version,
        dayIndex: 1,
      },
      400,
    );
    data = await api(a.cookie, {
      action: "start-workout",
      planId: original.id,
      expectedVersion: original.version,
      dayIndex: 0,
    });
    let draft = data.draft;
    assert.equal(draft.dayLabel, "Monday");
    assert.equal(
      (
        await api(a.cookie, {
          action: "start-workout",
          planId: original.id,
          expectedVersion: original.version,
          dayIndex: 0,
        })
      ).draft.id,
      draft.id,
      "Repeated start does not duplicate a draft",
    );
    await api(
      a.cookie,
      {
        ...newPlan,
        name: "Blocked replacement",
        expectedActiveId: original.id,
        expectedVersion: original.version,
      },
      409,
    );
    await api(
      a.cookie,
      {
        action: "finish-workout",
        draftId: draft.id,
        expectedVersion: draft.version,
      },
      400,
    );
    await api(
      b.cookie,
      {
        action: "save-draft",
        draftId: draft.id,
        expectedVersion: draft.version,
        exercises: [],
      },
      404,
    );
    await api(
      b.cookie,
      {
        action: "discard-draft",
        draftId: draft.id,
        expectedVersion: draft.version,
      },
      404,
    );
    await api(
      b.cookie,
      {
        action: "finish-workout",
        draftId: draft.id,
        expectedVersion: draft.version,
      },
      404,
    );
    await api(
      a.cookie,
      {
        action: "save-draft",
        draftId: draft.id,
        expectedVersion: draft.version,
        exercises: [
          {
            key: lift.key,
            sets: Array.from({ length: 31 }, () => ({
              load: 55,
              reps: 8,
              done: false,
            })),
          },
          { key: assisted.key, sets: [{ load: 30, reps: 8, done: false }] },
        ],
      },
      400,
    );
    const staleVersion = draft.version;
    data = await api(a.cookie, {
      action: "save-draft",
      draftId: draft.id,
      expectedVersion: draft.version,
      exercises: [
        {
          key: lift.key,
          name: "Client cannot change this",
          sets: [
            { load: 57.5, reps: 9, done: true },
            { load: 55, reps: 8, done: false },
          ],
        },
        {
          key: assisted.key,
          sets: [
            { load: 27.5, reps: 8, done: true },
            { load: 30, reps: 8, done: false },
          ],
        },
      ],
    });
    draft = data.draft;
    assert.equal(draft.exercises[0].name, "Barbell bench press");
    assert.equal(draft.exercises[1].kind, "assistance");
    await api(
      a.cookie,
      {
        action: "save-draft",
        draftId: draft.id,
        expectedVersion: staleVersion,
        exercises: draft.exercises,
      },
      409,
    );
    const finishedAt = new Date().toISOString();
    data = await api(a.cookie, {
      action: "finish-workout",
      draftId: draft.id,
      expectedVersion: draft.version,
      finishedAt,
    });
    assert.equal(data.draft, null);
    assert.equal(data.workouts[0].startedAt, draft.startedAt);
    assert.equal(
      data.workouts[0].durationSeconds,
      Math.floor((Date.parse(finishedAt) - Date.parse(draft.startedAt)) / 1000),
    );
    const recordedDuration = data.workouts[0].durationSeconds;
    assert.equal(data.workouts.length, 1);
    assert.deepEqual(data.workouts[0].exercises[0].sets, [
      { load: 57.5, reps: 9 },
    ]);
    assert.deepEqual(data.workouts[0].exercises[1].sets, [
      { load: 27.5, reps: 8 },
    ]);
    assert.equal(
      data.workouts[0].exercises[0].unit,
      "kg",
      "Profile units do not rewrite workout snapshots",
    );
    const finishRetry = await api(a.cookie, {
      action: "finish-workout",
      draftId: draft.id,
      expectedVersion: draft.version,
      finishedAt: new Date().toISOString(),
    });
    assert.equal(
      finishRetry.workouts.length,
      1,
      "Lost-response retries are idempotent",
    );
    assert.equal(
      finishRetry.workouts[0].durationSeconds,
      recordedDuration,
      "Finish retry cannot extend the logged duration",
    );

    const fourDays = [
      days[0],
      ...Array.from({ length: 3 }, () => ({ type: "Rest", exercises: [] })),
    ];
    data = await api(a.cookie, {
      ...newPlan,
      planId: original.id,
      expectedActiveId: original.id,
      expectedVersion: original.version,
      name: "Edited split",
      days: fourDays,
    });
    assert.equal(data.activePlan.count, 4);
    assert.equal(data.workouts[0].planName, "Original split");
    assert.equal(
      data.workouts[0].dayLabel,
      "Monday",
      "Old seven-day labels survive a four-day plan edit",
    );
    let active = data.activePlan;
    await api(
      a.cookie,
      {
        ...newPlan,
        planId: active.id,
        expectedActiveId: active.id,
        expectedVersion: original.version,
        name: "Stale edit",
      },
      409,
    );
    data = await api(a.cookie, {
      ...newPlan,
      expectedActiveId: active.id,
      expectedVersion: active.version,
      name: "Replacement split",
      days: fourDays,
    });
    active = data.activePlan;
    assert.equal(data.archivedPlans.length, 1);
    assert.equal(data.archivedPlans[0].id, original.id);
    assert.equal(data.workouts[0].planName, "Original split");
    await api(
      a.cookie,
      {
        ...newPlan,
        planId: original.id,
        expectedActiveId: active.id,
        expectedVersion: active.version,
        name: "Cannot edit archive",
      },
      409,
    );
    await api(
      a.cookie,
      {
        action: "start-workout",
        planId: original.id,
        expectedVersion: original.version,
        dayIndex: 0,
      },
      404,
    );

    const concurrent = await Promise.all(
      ["Race A", "Race B"].map((name) =>
        fetch(`${base}/api/training`, {
          method: "POST",
          headers: {
            Cookie: a.cookie,
            "Content-Type": "application/json",
            Origin: origin,
          },
          body: JSON.stringify({
            ...newPlan,
            expectedActiveId: active.id,
            expectedVersion: active.version,
            name,
            days: fourDays,
          }),
        }),
      ),
    );
    assert.deepEqual(
      concurrent.map((r) => r.status).sort(),
      [200, 409],
      "Only one concurrent replacement can win",
    );
    data = await api(a.cookie);
    assert.equal(data.archivedPlans.length, 2);
    assert.equal(
      sql(
        `SELECT count(*) FROM "TrainingPlan" WHERE "userId"='${a.id}' AND "archivedAt" IS NULL`,
      ),
      "1",
      "Database contains one active plan",
    );
    const other = await api(b.cookie);
    assert.equal(other.activePlan, null);
    assert.deepEqual(other.workouts, []);
    assert.deepEqual(other.archivedPlans, []);

    // Restart only this test app. Durable training data must survive process replacement.
    docker("restart", container);
    const restarted = JSON.parse(docker("inspect", container))[0];
    assert.equal(
      base,
      `http://127.0.0.1:${restarted.NetworkSettings.Ports["3000/tcp"][0].HostPort}`,
    );
    await waitForApp();
    const afterRestart = await api(a.cookie);
    assert.equal(afterRestart.activePlan.id, data.activePlan.id);
    assert.equal(afterRestart.workouts[0].id, data.workouts[0].id);
    assert.equal(afterRestart.archivedPlans.length, 2);
  });
});
