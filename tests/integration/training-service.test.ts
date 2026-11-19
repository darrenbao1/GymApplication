import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { PlanDay } from "../../src/lib/training-types";

const database = process.env.TRAINING_TEST_DATABASE_URL;
test(
  "training service: real PostgreSQL ownership, snapshots, concurrency and idempotency",
  { skip: !database },
  async () => {
    // Only the explicitly supplied test connection is used, never the normal app database.
    process.env.DATABASE_URL = database;
    const { getDb } = await import("../../src/lib/db");
    const {
      applyTrainingCommand: applyCommand,
      getTrainingData,
      TrainingError,
    } = await import("../../src/lib/training-service");
    const applyTrainingCommand = async (
      userId: string,
      input: Record<string, unknown>,
    ) => {
      if (input.action === "start-workout") {
        const state = await getTrainingData(userId);
        const cycle = state.cycles.find(
          (c) => c.planId === input.planId && !c.closedAt,
        );
        input = {
          ...input,
          cycleId: cycle?.id,
          expectedCycleVersion: cycle?.version,
        };
      }
      return applyCommand(userId, input);
    };
    const db = getDb(),
      a = randomUUID(),
      b = randomUUID();
    const lift = {
      key: "bench-row",
      exerciseId: "bench",
      name: "Spoofed title",
      group: "Spoofed",
      unit: "kg" as const,
      step: 2.5,
      sets: 3,
      reps: 8,
      load: 55,
      kind: "resistance" as const,
      rest: 120,
    };
    const days: PlanDay[] = [
      { type: "Upper", exercises: [lift] },
      ...Array.from({ length: 6 }, () => ({ type: "Rest", exercises: [] })),
    ];
    const rejects = async (fn: () => Promise<unknown>, status: number) =>
      assert.rejects(
        fn,
        (e) => e instanceof TrainingError && e.status === status,
      );
    try {
      await db.user.createMany({
        data: [
          { id: a, name: "A", email: `${a}@test.invalid` },
          { id: b, name: "B", email: `${b}@test.invalid` },
        ],
      });
      let data = await getTrainingData(a, {
        unit: "lb",
        step: 1.25,
        goal: "strength",
      });
      assert.equal(data.activePlan, null);
      assert.equal(data.workouts.length, 0);
      assert.equal(data.profile.unit, "lb");
      await applyTrainingCommand(a, {
        action: "create-exercise",
        name: "Private fly",
      });
      data = await getTrainingData(a);
      const privateLift = data.exercises.find((e) => e.name === "Private fly")!;
      assert(privateLift.custom);
      assert.equal(
        (await getTrainingData(b)).exercises.some(
          (e) => e.id === privateLift.id,
        ),
        false,
      );
      await rejects(
        () =>
          applyTrainingCommand(b, {
            action: "save-plan",
            planId: null,
            expectedActiveId: null,
            expectedVersion: null,
            name: "Stolen",
            days: [
              {
                type: "Upper",
                exercises: [{ ...lift, exerciseId: privateLift.id }],
              },
            ],
          }),
        404,
      );
      data = await applyTrainingCommand(a, {
        action: "save-plan",
        planId: null,
        expectedActiveId: null,
        expectedVersion: null,
        name: "Original",
        days,
      });
      const original = data.activePlan!;
      assert.equal(original.days[0].exercises[0].name, "Barbell bench press");
      assert.equal(original.count, 7);
      await rejects(
        () =>
          applyTrainingCommand(b, {
            action: "start-workout",
            planId: original.id,
            expectedVersion: original.version,
            dayIndex: 0,
          }),
        404,
      );
      await rejects(
        () =>
          applyTrainingCommand(b, {
            action: "save-plan",
            planId: original.id,
            expectedActiveId: original.id,
            expectedVersion: original.version,
            name: "Stolen",
            days,
          }),
        404,
      );
      data = await applyTrainingCommand(a, {
        action: "start-workout",
        planId: original.id,
        expectedVersion: original.version,
        dayIndex: 0,
      });
      let draft = data.draft!;
      assert.equal(draft.dayLabel, "Monday");
      assert.equal(
        (
          await applyTrainingCommand(a, {
            action: "start-workout",
            planId: original.id,
            expectedVersion: original.version,
            dayIndex: 0,
          })
        ).draft!.id,
        draft.id,
      );
      await rejects(
        () =>
          applyTrainingCommand(a, {
            action: "finish-workout",
            draftId: draft.id,
            expectedVersion: draft.version,
          }),
        400,
      );
      await rejects(
        () =>
          applyTrainingCommand(a, {
            action: "save-plan",
            planId: null,
            expectedActiveId: original.id,
            expectedVersion: original.version,
            name: "Replacement",
            days,
          }),
        409,
      );
      await rejects(
        () =>
          applyTrainingCommand(b, {
            action: "save-draft",
            draftId: draft.id,
            expectedVersion: draft.version,
            exercises: [],
          }),
        404,
      );
      data = await applyTrainingCommand(a, {
        action: "save-draft",
        draftId: draft.id,
        expectedVersion: draft.version,
        exercises: [
          {
            key: lift.key,
            sets: [
              { load: 57.5, reps: 9, done: true },
              { load: 55, reps: 8, done: false },
            ],
          },
        ],
      });
      await rejects(
        () =>
          applyTrainingCommand(a, {
            action: "save-draft",
            draftId: draft.id,
            expectedVersion: draft.version,
            exercises: [
              { key: lift.key, sets: [{ load: 0, reps: 1, done: true }] },
            ],
          }),
        409,
      );
      draft = data.draft!;
      data = await applyTrainingCommand(a, {
        action: "finish-workout",
        draftId: draft.id,
        expectedVersion: draft.version,
      });
      assert.equal(data.draft, null);
      assert.equal(data.workouts.length, 1);
      assert.deepEqual(data.workouts[0].exercises[0].sets, [
        { load: 57.5, reps: 9 },
      ]);
      assert.equal(
        (
          await applyTrainingCommand(a, {
            action: "finish-workout",
            draftId: draft.id,
            expectedVersion: draft.version,
          })
        ).workouts.length,
        1,
      );
      data = await applyTrainingCommand(a, {
        action: "save-plan",
        planId: original.id,
        expectedActiveId: original.id,
        expectedVersion: original.version,
        name: "Edited",
        days: [{ ...days[0], type: "Chest" }],
      });
      assert.equal(data.workouts[0].planName, "Original");
      assert.equal(data.workouts[0].dayLabel, "Monday");
      assert.equal(data.activePlan!.count, 1);
      const active = data.activePlan!;
      const concurrent = await Promise.allSettled(
        ["New A", "New B"].map((name) =>
          applyTrainingCommand(a, {
            action: "save-plan",
            planId: null,
            expectedActiveId: active.id,
            expectedVersion: active.version,
            name,
            days,
          }),
        ),
      );
      assert.equal(
        concurrent.filter((r) => r.status === "fulfilled").length,
        1,
      );
      assert.equal(concurrent.filter((r) => r.status === "rejected").length, 1);
      data = await getTrainingData(a);
      assert.equal(data.archivedPlans.length, 1);
      assert.equal(data.workouts.length, 1);
      assert.equal(
        await db.trainingPlan.count({ where: { userId: a, archivedAt: null } }),
        1,
      );
      await rejects(
        () =>
          applyTrainingCommand(a, {
            action: "save-plan",
            planId: original.id,
            expectedActiveId: data.activePlan!.id,
            expectedVersion: data.activePlan!.version,
            name: "Unarchive",
            days,
          }),
        409,
      );
      await assert.rejects(() =>
        db.trainingPlan.create({
          data: { userId: a, name: "Bypass", days: [] },
        }),
      );
      assert.equal((await getTrainingData(b)).workouts.length, 0);
      assert.equal((await getTrainingData(b)).activePlan, null);
      console.log(
        "Verified partial unique index, row locking, stale writes, ownership and immutable workout snapshots.",
      );
    } finally {
      await db.workoutDraft.deleteMany({ where: { userId: { in: [a, b] } } });
      await db.loggedWorkout.deleteMany({ where: { userId: { in: [a, b] } } });
      await db.user.deleteMany({ where: { id: { in: [a, b] } } });
      await db.$disconnect();
      delete (globalThis as unknown as { prisma?: unknown }).prisma;
    }
  },
);
