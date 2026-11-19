import test from "node:test";
import assert from "node:assert/strict";
import {
  exerciseSessions,
  chartSeries,
  exerciseRecords,
  newExerciseRecords,
} from "../../src/lib/exercise-history";
import type { LoggedWorkout } from "../../src/lib/training-types";

const target = {
  exerciseId: "bench",
  name: "Bench",
  unit: "kg" as const,
  kind: "resistance" as const,
};
function log(
  id: string,
  date: string,
  sets: { load: number; reps: number }[],
  patch: Record<string, unknown> = {},
): LoggedWorkout {
  return {
    id,
    planId: "p",
    planName: "Routine",
    dayLabel: "Monday",
    dayType: "Upper",
    sourceDraftId: id,
    completedAt: date,
    startedAt: date,
    durationSeconds: 60,
    exercises: [
      {
        key: id,
        exerciseId: "bench",
        name: "Bench",
        unit: "kg",
        kind: "resistance",
        sets,
        ...patch,
      },
    ],
  } as LoggedWorkout;
}
test("exercise history spans routines, groups repeated lifts and isolates identity, unit and kind", () => {
  const first = log("a", "2026-11-01T10:00:00Z", [{ load: 60, reps: 8 }]);
  first.exercises.push({
    ...first.exercises[0],
    key: "repeat",
    sets: [{ load: 60, reps: 9 }],
  });
  const old = log("b", "2026-11-10T10:00:00Z", [{ load: 60, reps: 10 }], {
    exerciseId: undefined,
    name: "bench",
  });
  old.planId = "old-plan";
  const sessions = exerciseSessions(
    [
      first,
      old,
      log("c", "2026-11-11T10:00:00Z", [{ load: 60, reps: 99 }], {
        exerciseId: "different",
      }),
      log("d", "2026-11-11T10:00:00Z", [{ load: 60, reps: 99 }], {
        unit: "lb",
      }),
      log("e", "2026-11-11T10:00:00Z", [{ load: 60, reps: 99 }], {
        kind: "assistance",
      }),
    ],
    target,
  );
  assert.deepEqual(
    sessions.map((s) => s.id),
    ["b", "a"],
  );
  assert.equal(sessions[1].sets.length, 2);
});
test("strength combines changing weights and reps while load and volume show distinct session metrics", () => {
  const sessions = exerciseSessions(
    [
      log("a", "2026-11-18T10:00:00Z", [
        { load: 60, reps: 8 },
        { load: 60, reps: 10 },
      ]),
      log("b", "2026-11-18T12:00:00Z", [{ load: 65, reps: 5 }]),
    ],
    target,
  );
  assert.deepEqual(
    chartSeries(sessions, "strength").map((p) => p.value),
    [80, 65 * (1 + 5 / 30)],
  );
  assert.deepEqual(
    chartSeries(sessions, "load").map((p) => p.value),
    [60, 65],
  );
  assert.deepEqual(
    chartSeries(sessions, "volume").map((p) => p.value),
    [1080, 325],
  );
  assert.equal(
    chartSeries(sessions, "volume")[0].set,
    undefined,
    "An aggregate is not presented as one actual set",
  );
});
test("strength picks the best estimate rather than the heaviest set, skips zero load and preserves single reps", () => {
  const sessions = exerciseSessions(
    [
      log("a", "2026-11-01T10:00:00Z", [
        { load: 65, reps: 3 },
        { load: 60, reps: 12 },
      ]),
      log("b", "2026-11-02T10:00:00Z", [{ load: 90, reps: 1 }]),
      log("c", "2026-11-03T10:00:00Z", [{ load: 0, reps: 20 }]),
    ],
    target,
  );
  assert.deepEqual(
    chartSeries(sessions, "strength").map((p) => p.value),
    [84, 90],
  );
  assert.deepEqual(chartSeries(sessions, "strength")[0].set, {
    load: 60,
    reps: 12,
  });
  assert.deepEqual(
    chartSeries(sessions, "volume").map((p) => p.value),
    [915, 90, 0],
  );
});
test("total lifted combines repeated exercise entries without mixing units or assistance", () => {
  const workout = log("a", "2026-11-01T10:00:00Z", [{ load: 62.5, reps: 8 }]);
  workout.exercises.push({
    ...workout.exercises[0],
    key: "second",
    sets: [{ load: 60, reps: 10 }],
  });
  workout.exercises.push({
    ...workout.exercises[0],
    key: "lb",
    unit: "lb",
    sets: [{ load: 100, reps: 10 }],
  });
  assert.equal(
    chartSeries(exerciseSessions([workout], target), "volume")[0].value,
    1100,
  );
});
test("assistance records use less assistance and keep the reps on that actual set", () => {
  const assisted = { ...target, kind: "assistance" as const };
  const sessions = exerciseSessions(
    [
      log("a", "2026-11-01T10:00:00Z", [{ load: 40, reps: 10 }], {
        kind: "assistance",
      }),
      log(
        "b",
        "2026-11-02T10:00:00Z",
        [
          { load: 30, reps: 6 },
          { load: 40, reps: 12 },
        ],
        { kind: "assistance" },
      ),
    ],
    assisted,
  );
  assert.deepEqual(
    chartSeries(sessions, "load").map((p) => p.value),
    [40, 30],
  );
  assert.deepEqual(chartSeries(sessions, "strength"), []);
  assert.deepEqual(chartSeries(sessions, "volume"), []);
  const records = exerciseRecords(sessions, 40);
  assert.equal(records.top?.load, 30);
  assert.equal(records.top?.reps, 6);
  assert.equal(records.atWeight?.reps, 12);
});
test("a new record compares only earlier finished sessions and first sessions are not fake records", () => {
  const old = log("old", "2026-11-01T10:00:00Z", [{ load: 60, reps: 8 }]);
  const next = log("new", "2026-11-10T10:00:00Z", [{ load: 60, reps: 10 }]);
  assert.equal(newExerciseRecords(next, [next]).length, 0);
  assert.equal(newExerciseRecords(next, [next, old]).length, 1);
  assert.equal(newExerciseRecords(old, [next, old]).length, 0);
});
