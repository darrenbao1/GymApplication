import test from "node:test";
import assert from "node:assert/strict";
import {
  cycleDays,
  suggestWorkout,
  localDate,
  nextCycleStart,
  sessionsInRange,
  weeksOnPlan,
} from "../../src/lib/training-cycles";
import type { PlanDay } from "../../src/lib/training-types";

const days = ["Push", "Pull", "Upper", "Rest", "Legs", "Upper", "Rest"].map(
  (type, i) => ({
    id: `slot-${i}`,
    type,
    exercises: type === "Rest" ? [] : [{ key: `lift-${i}` }],
  }),
) as PlanDay[];
const wed = new Date("2026-11-18T10:00:00Z"),
  sat = new Date("2026-11-21T10:00:00Z");
test("new weekly plan starts Wednesday without a Monday/Tuesday backlog", () => {
  const slots = cycleDays(days, "2026-11-16", "2026-11-18");
  assert.equal(slots[0].status, "outside");
  assert.equal(suggestWorkout(slots, true, "2026-11-18").dayIndex, 2);
});
test("rest Thursday, Friday due, Saturday and Monday retain missed Friday", () => {
  const slots = cycleDays(days, "2026-11-16", "2026-11-18");
  slots[2].status = "completed";
  slots[2].resolvedAt = wed.toISOString();
  assert.equal(suggestWorkout(slots, true, "2026-11-19").state, "rest");
  assert.equal(suggestWorkout(slots, true, "2026-11-20").dayIndex, 4);
  assert.equal(suggestWorkout(slots, true, "2026-11-21").dayIndex, 4);
  assert.equal(suggestWorkout(slots, true, "2026-11-23").dayIndex, 4);
  slots[4].status = "skipped";
  slots[4].reason = "Sick";
  assert.equal(suggestWorkout(slots, true, "2026-11-21").dayIndex, 5);
});
test("training Saturday early leaves Friday pending and does not train it twice", () => {
  const slots = cycleDays(days, "2026-11-16", "2026-11-18");
  slots[2].status = "completed";
  slots[5].status = "completed";
  assert.equal(suggestWorkout(slots, true, "2026-11-20").dayIndex, 4);
  slots[4].status = "skipped";
  assert.equal(suggestWorkout(slots, true, "2026-11-21").state, "complete");
});
test("nonweekly starts workout one, skips rest and waits through days away", () => {
  const slots = cycleDays(days.slice(0, 4), "2026-11-18", "2026-11-18");
  assert.equal(suggestWorkout(slots, false, "2026-11-18").dayIndex, 0);
  slots[0].status = "completed";
  assert.equal(suggestWorkout(slots, false, "2026-12-25").dayIndex, 1);
  slots[1].status = "skipped";
  slots[2].status = "completed";
  assert.equal(suggestWorkout(slots, false, "2026-12-25").state, "complete");
});
test("weekly wrap respects future rest days while nonweekly wraps immediately", () => {
  assert.equal(nextCycleStart(true, "2026-11-16", "2026-11-20"), "2026-11-23");
  assert.equal(nextCycleStart(true, "2026-11-16", "2026-12-02"), "2026-11-30");
  assert.equal(nextCycleStart(false, "2026-11-16", "2026-11-20"), "2026-11-20");
});
test("weekday and plan weeks use saved local time zone, including DST", () => {
  assert.equal(
    localDate(new Date("2026-11-17T17:00:00Z"), "Asia/Singapore"),
    "2026-11-18",
  );
  assert.equal(
    localDate(new Date("2026-11-18T01:00:00Z"), "America/Los_Angeles"),
    "2026-11-17",
  );
  assert.equal(weeksOnPlan("2026-11-18T01:00:00Z", sat, "Asia/Singapore"), 1);
  assert.equal(
    weeksOnPlan(
      "2026-11-18T01:00:00Z",
      new Date("2026-11-25T01:00:00Z"),
      "Asia/Singapore",
    ),
    2,
  );
});
test("session ranges include seven local dates and count actual training date", () => {
  const logs = [
    { startedAt: "2026-11-15T16:01:00Z", completedAt: "2026-11-16T01:00:00Z" },
    { startedAt: "2026-11-14T15:59:00Z", completedAt: "2026-11-16T01:00:00Z" },
    { startedAt: null, completedAt: "2026-11-21T12:00:00Z" },
  ];
  assert.equal(sessionsInRange(logs, 7, sat, "Asia/Singapore").length, 2);
  assert.equal(sessionsInRange(logs, 30, sat, "Asia/Singapore").length, 3);
  assert.equal(sessionsInRange(logs, null, sat, "Asia/Singapore").length, 3);
});
