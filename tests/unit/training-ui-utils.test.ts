import { test } from "node:test";
import assert from "node:assert/strict";
import {
  dayLabel,
  stepLoad,
  nextLoad,
  formatLoad,
  lastSet,
} from "../../src/lib/training-utils";
import type { LoggedWorkout } from "../../src/lib/training-types";

test("only a seven-day split gets weekday names", () => {
  assert.equal(dayLabel(7, 0), "Monday");
  assert.equal(dayLabel(7, 6), "Sunday");
  assert.equal(dayLabel(4, 0), "Day 1");
  assert.equal(dayLabel(8, 7), "Day 8");
});

test("decimal steps remain exact and cannot go below zero", () => {
  assert.equal(stepLoad(0.2, 0.1, 1), 0.3);
  assert.equal(stepLoad(30, 2.5, -1), 27.5);
  assert.equal(stepLoad(0, 2.5, -1), 0);
});

test("the next step reduces assistance and increases resistance", () => {
  assert.equal(nextLoad({ load: 30, step: 2.5, kind: "assistance" }), 27.5);
  assert.equal(nextLoad({ load: 55, step: 1.25, kind: "resistance" }), 56.25);
  assert.equal(nextLoad({ load: 1, step: 2.5, kind: "assistance" }), 0);
});

test("band progression reduces whole levels and keeps history separate from kg", () => {
  assert.equal(nextLoad({ load: 4, step: 1, kind: "assistance" }), 3);
  assert.equal(nextLoad({ load: 0, step: 1, kind: "assistance" }), 0);
  assert.equal(formatLoad(3, "level"), "Level 3");
  assert.equal(formatLoad(27.5, "kg"), "27.5 kg");
  const workouts = [
    {
      exercises: [
        { name: "Pull-up", unit: "level", sets: [{ load: 3, reps: 8 }] },
      ],
    },
    {
      exercises: [
        { name: "Pull-up", unit: "kg", sets: [{ load: 27.5, reps: 8 }] },
      ],
    },
  ] as LoggedWorkout[];
  assert.equal(lastSet(workouts, "Pull-up", "level"), "Level 3 × 8");
  assert.equal(lastSet(workouts, "Pull-up", "kg"), "27.5 kg × 8");
});
