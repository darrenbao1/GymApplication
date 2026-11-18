import { test } from "node:test";
import assert from "node:assert/strict";
import { dayLabel, stepLoad, nextLoad } from "../src/lib/training-utils";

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
