import test from "node:test";
import assert from "node:assert/strict";
import {
  elapsedSeconds,
  remainingSeconds,
  formatDuration,
} from "../../src/lib/timer-display";

test("elapsed and rest clocks use deadlines across a suspended page or reload", () => {
  const start = "2026-11-18T10:00:00.000Z";
  const end = "2026-11-18T10:02:00.000Z";
  assert.equal(elapsedSeconds(start, Date.parse("2026-11-18T10:01:30Z")), 90);
  assert.equal(remainingSeconds(end, Date.parse("2026-11-18T10:01:30Z")), 30);
  assert.equal(remainingSeconds(end, Date.parse("2026-11-18T10:05:00Z")), 0);
  assert.equal(elapsedSeconds(start, Date.parse("2026-11-18T09:59:59Z")), 0);
  assert.equal(remainingSeconds(end, Date.parse(end) - 1), 1);
});

test("duration includes hours without wrapping at sixty minutes", () => {
  assert.equal(formatDuration(0), "0:00");
  assert.equal(formatDuration(125), "2:05");
  assert.equal(formatDuration(3661), "1:01:01");
});
