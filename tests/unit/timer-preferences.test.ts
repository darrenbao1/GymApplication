import test from "node:test";
import assert from "node:assert/strict";
import { normalizeTimerPreferences } from "../../src/lib/timer-preferences";

test("one rest switch enables automatic rest, sound and vibration together", () => {
  assert.deepEqual(
    normalizeTimerPreferences({
      autoRest: true,
      sound: false,
      vibrate: false,
      keepScreenOn: false,
    }),
    { autoRest: true, sound: true, vibrate: true, keepScreenOn: false },
  );
});
test("turning rest off disables all rest cues without changing keep screen on", () => {
  assert.deepEqual(
    normalizeTimerPreferences({
      autoRest: false,
      sound: true,
      vibrate: true,
      keepScreenOn: true,
    }),
    { autoRest: false, sound: false, vibrate: false, keepScreenOn: true },
  );
});
test("missing or malformed stored preferences use safe defaults", () => {
  for (const value of [
    null,
    [],
    "invalid",
    { autoRest: "false", keepScreenOn: 1 },
  ]) {
    assert.deepEqual(normalizeTimerPreferences(value), {
      autoRest: true,
      sound: true,
      vibrate: true,
      keepScreenOn: false,
    });
  }
});
