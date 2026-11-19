import test from "node:test";
import assert from "node:assert/strict";
import { parseLiftFields } from "../../src/lib/lift-form";

const valid = { step: "2.5", sets: "3", reps: "8", load: "0", rest: "120" };
test("every numeric field is required; explicitly entered zero load/rest is valid", () => {
  assert.deepEqual(parseLiftFields(valid, false), {
    step: 2.5,
    sets: 3,
    reps: 8,
    load: 0,
    rest: 120,
  });
  for (const key of Object.keys(valid))
    assert.equal(parseLiftFields({ ...valid, [key]: "" }, false), null);
  assert.equal(parseLiftFields({ ...valid, rest: "0" }, false)?.rest, 0);
});
test("sets, reps and seconds reject decimals while weight and step accept them", () => {
  for (const key of ["sets", "reps", "rest"])
    assert.equal(parseLiftFields({ ...valid, [key]: "1.5" }, false), null);
  assert.equal(
    parseLiftFields({ ...valid, step: "1.25", load: "42.5" }, false)?.load,
    42.5,
  );
  assert.equal(
    parseLiftFields({ ...valid, step: "1,25", load: "42,5" }, false)?.step,
    1.25,
  );
});
test("bounds, invalid notation and whole band levels are enforced", () => {
  for (const patch of [
    { step: "0" },
    { sets: "21" },
    { reps: "0" },
    { load: "-1" },
    { rest: "3601" },
    { sets: "1e1" },
    { step: "0.001" },
  ])
    assert.equal(parseLiftFields({ ...valid, ...patch }, false), null);
  assert.equal(
    parseLiftFields({ ...valid, step: "1", load: "4" }, true)?.load,
    4,
  );
  assert.equal(
    parseLiftFields({ ...valid, step: "1", load: "4.5" }, true),
    null,
  );
});
