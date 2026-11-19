import test from "node:test";
import assert from "node:assert/strict";
import {
  planStartTarget,
  loggedLiftKeys,
  nextSetTarget,
} from "../../src/lib/routine-overview";

test("main Plan target follows the cycle, not the expanded day", () => {
  const slots = [
    { dayIndex: 0, status: "completed" },
    { dayIndex: 1, status: "pending", scheduledOn: null },
  ];
  assert.equal(
    planStartTarget(slots as never, false, "2026-11-18", null).dayIndex,
    1,
  );
  assert.equal(
    planStartTarget(slots as never, false, "2026-11-18", {
      dayIndex: 0,
    } as never).dayIndex,
    0,
  );
});
test("completed lift marks come only from this cycle and day", () => {
  const logs = [
    { cycleId: "c1", cycleDayId: "m", exercises: [{ key: "bench" }] },
    { cycleId: "c2", cycleDayId: "m", exercises: [{ key: "row" }] },
    { cycleId: "c1", cycleDayId: "t", exercises: [{ key: "squat" }] },
  ];
  assert.deepEqual([...loggedLiftKeys(logs as never, "c1", "m")], ["bench"]);
});
test("rest return targets the next unchecked set with the previous row as anchor", () => {
  const exercises = [
    { key: "bench", sets: [{ done: true }, { done: false }, { done: false }] },
    { key: "row", sets: [{ done: false }] },
  ];
  assert.deepEqual(nextSetTarget(exercises as never, "bench", 0), {
    key: "bench",
    setIndex: 1,
    previousIndex: 0,
  });
  exercises[0].sets[1].done = true;
  assert.deepEqual(nextSetTarget(exercises as never, "bench", 0), {
    key: "bench",
    setIndex: 2,
    previousIndex: 1,
  });
});
test("finished exercise moves to next lift; stale origin and complete workout do not jump", () => {
  const exercises = [
    { key: "bench", sets: [{ done: true }] },
    { key: "row", sets: [{ done: false }] },
  ];
  assert.deepEqual(nextSetTarget(exercises as never, "bench", 0), {
    key: "row",
    setIndex: 0,
    previousIndex: null,
  });
  assert.equal(nextSetTarget(exercises as never, "missing", 0), null);
  assert.equal(nextSetTarget(exercises as never, "bench", 5), null);
  exercises[1].sets[0].done = true;
  assert.equal(nextSetTarget(exercises as never, "bench", 0), null);
});
