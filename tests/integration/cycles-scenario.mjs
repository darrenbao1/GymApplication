import assert from "node:assert/strict";

export async function runCycleApiTests({ api, seedUser, sql }) {
  const a = seedUser("Cycles A"),
    b = seedUser("Cycles B");
  const lift = {
    key: "cycle-bench",
    exerciseId: "bench",
    unit: "kg",
    kind: "resistance",
    step: 2.5,
    sets: 1,
    reps: 8,
    load: 20,
    rest: 0,
  };
  const days = [
    { type: "Push", exercises: [lift] },
    { type: "Rest", exercises: [] },
    { type: "Legs", exercises: [{ ...lift, key: "cycle-leg" }] },
    { type: "Upper", exercises: [{ ...lift, key: "cycle-upper" }] },
  ];
  let data = await api(a.cookie, {
    action: "save-plan",
    planId: null,
    expectedActiveId: null,
    expectedVersion: null,
    name: "Cycle test",
    days,
    timeZone: "Asia/Singapore",
  });
  const plan = data.activePlan;
  let cycle = data.cycles.find((c) => !c.closedAt);
  assert.equal(cycle.timeZone, "Asia/Singapore");
  assert.equal(cycle.number, 1);
  assert.equal(cycle.days[0].status, "pending");
  await api(
    b.cookie,
    {
      action: "skip-cycle-day",
      cycleId: cycle.id,
      expectedVersion: cycle.version,
      dayId: cycle.days[0].id,
    },
    404,
  );
  await api(
    a.cookie,
    {
      action: "skip-cycle-day",
      cycleId: cycle.id,
      expectedVersion: cycle.version,
      dayId: cycle.days[0].id,
      reason: "x".repeat(201),
    },
    400,
  );
  await api(
    a.cookie,
    { action: "next-cycle", cycleId: cycle.id, expectedVersion: 0 },
    400,
  );
  const start = async (index) => {
    data = await api(a.cookie, {
      action: "start-workout",
      planId: data.activePlan.id,
      expectedVersion: data.activePlan.version,
      dayIndex: index,
      cycleId: cycle.id,
      expectedCycleVersion: cycle.version,
    });
    return data.draft;
  };
  const finish = async (draft) => {
    data = await api(a.cookie, {
      action: "save-draft",
      draftId: draft.id,
      expectedVersion: draft.version,
      exercises: draft.exercises.map((e) => ({
        key: e.key,
        sets: e.sets.map((s) => ({ ...s, done: true })),
      })),
    });
    const saved = data.draft;
    data = await api(a.cookie, {
      action: "finish-workout",
      draftId: saved.id,
      expectedVersion: saved.version,
    });
    return saved;
  };
  let draft = await start(3); // Upper early: Push and Legs must remain available.
  await api(
    a.cookie,
    { action: "next-cycle", cycleId: cycle.id, expectedVersion: cycle.version },
    409,
  );
  await api(
    a.cookie,
    {
      action: "skip-cycle-day",
      cycleId: cycle.id,
      expectedVersion: cycle.version,
      dayId: cycle.days[0].id,
    },
    409,
  );
  const finished = await finish(draft);
  assert.equal(data.workouts[0].cycleId, cycle.id);
  assert.equal(data.workouts[0].cycleDayId, cycle.days[3].id);
  assert.equal(
    data.cycles.find((c) => c.id === cycle.id).days[0].status,
    "pending",
  );
  assert.equal(
    data.cycles.find((c) => c.id === cycle.id).days[3].status,
    "completed",
  );
  await api(a.cookie, {
    action: "finish-workout",
    draftId: finished.id,
    expectedVersion: finished.version,
  });
  await api(
    a.cookie,
    {
      action: "skip-cycle-day",
      cycleId: cycle.id,
      expectedVersion: cycle.version,
      dayId: cycle.days[0].id,
    },
    409,
  );
  cycle = data.cycles.find((c) => !c.closedAt);
  const beforeVersion = cycle.version;
  data = await api(a.cookie, {
    action: "skip-cycle-day",
    cycleId: cycle.id,
    expectedVersion: cycle.version,
    dayId: cycle.days[0].id,
    reason: "Sick",
  });
  let current = data.cycles.find((c) => !c.closedAt);
  assert.equal(current.days[0].reason, "Sick");
  assert.equal(current.days[0].status, "skipped");
  assert.equal(data.workouts.length, 1);
  await api(
    a.cookie,
    { action: "next-cycle", cycleId: cycle.id, expectedVersion: beforeVersion },
    409,
  );
  await api(
    a.cookie,
    {
      action: "start-workout",
      planId: plan.id,
      expectedVersion: plan.version,
      dayIndex: 2,
      cycleId: cycle.id,
      expectedCycleVersion: beforeVersion,
    },
    409,
  );
  // Discard never resolves or advances a slot.
  cycle = current;
  draft = await start(2);
  data = await api(a.cookie, {
    action: "discard-draft",
    draftId: draft.id,
    expectedVersion: draft.version,
  });
  assert.equal(data.cycles.find((c) => !c.closedAt).days[2].status, "pending");
  data = await api(a.cookie, {
    action: "next-cycle",
    cycleId: cycle.id,
    expectedVersion: cycle.version,
  });
  assert.equal(data.cycles.find((c) => !c.closedAt).number, 2);
  const closed = data.cycles.find((c) => c.id === cycle.id);
  assert.equal(closed.days[2].reason, "Next cycle");
  assert.equal(closed.days[3].status, "completed");
  assert(closed.closedAt);
  cycle = data.cycles.find((c) => !c.closedAt);
  // A resolved cycle cannot be advanced again; snapshots survive renamed days and load edits.
  await api(
    a.cookie,
    {
      action: "next-cycle",
      cycleId: closed.id,
      expectedVersion: closed.version,
    },
    409,
  );
  data = await api(a.cookie, {
    action: "save-plan",
    planId: plan.id,
    expectedActiveId: plan.id,
    expectedVersion: data.activePlan.version,
    name: "Edited cycle",
    days: days.map((d) => ({
      ...d,
      type: d.type === "Push" ? "Chest" : d.type,
    })),
  });
  current = data.cycles.find((c) => !c.closedAt);
  assert.equal(current.id, cycle.id);
  assert.equal(current.days[0].id, cycle.days[0].id);
  assert.equal(
    data.cycles.find((c) => c.id === closed.id).days[0].type,
    "Push",
  );
  assert.equal(current.days[0].type, "Chest");
  assert.equal((await api(b.cookie)).cycles.length, 0);
  // Old data has nullable cycle references; no fabricated historical sessions.
  assert.equal(
    sql(`SELECT COUNT(*) FROM "LoggedWorkout" WHERE "userId"='${a.id}'`),
    "1",
  );
  // An unfinished pre-upgrade Monday belongs to its original week, even if
  // upgrading on a rest day would otherwise initialize next Monday's cycle.
  const legacy = seedUser("Legacy draft");
  let old = await api(legacy.cookie, {
    action: "save-plan",
    planId: null,
    expectedActiveId: null,
    expectedVersion: null,
    name: "Monday only",
    days: [
      days[0],
      ...Array.from({ length: 6 }, () => ({ type: "Rest", exercises: [] })),
    ],
    timeZone: "UTC",
  });
  old = await api(legacy.cookie, {
    action: "start-workout",
    planId: old.activePlan.id,
    expectedVersion: old.activePlan.version,
    dayIndex: 0,
  });
  const date = new Date();
  date.setUTCHours(9, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7) - 7);
  sql(
    `UPDATE "WorkoutDraft" SET "cycleId"=NULL,"cycleDayId"=NULL,"startedAt"='${date.toISOString()}' WHERE "userId"='${legacy.id}'; DELETE FROM "TrainingCycle" WHERE "planId"='${old.activePlan.id}'`,
  );
  old = await api(legacy.cookie, {
    action: "init-cycle",
    planId: old.activePlan.id,
    timeZone: "UTC",
  });
  assert.equal(
    old.cycles[0].startDate,
    date.toISOString().slice(0, 10),
    "Old draft must remain in its original week",
  );
  assert.equal(old.draft.cycleId, old.cycles[0].id);
  console.log(
    "PASS: durable cycles, early sessions, skip reasons, next cycle, stale writes, ownership, draft blocking and immutable cycle snapshots.",
  );
}
