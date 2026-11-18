import test from "node:test";
import assert from "node:assert/strict";
import { validateProfile, validatePlan, validateDraftRows } from "../src/lib/training-validation";

const exercise = { key: "row-1", exerciseId: "bench", name: "Ignored client name", group: "Ignored", unit: "kg", step: 2.5, sets: 3, reps: 8, load: 55, kind: "resistance", rest: 120 };
test("profile accepts decimal steps, rejects bad units and nonfinite numbers", () => {
  assert.deepEqual(validateProfile({ unit: "kg", step: 1.25, goal: "muscle" }), { unit: "kg", step: 1.25, goal: "muscle" });
  for (const patch of [{ unit: "stone" }, { step: 0 }, { step: Infinity }, { step: 0.001 }, { goal: "unknown" }]) {
    assert.throws(() => validateProfile({ unit: "kg", step: 2.5, goal: "muscle", ...patch }));
  }
});
test("plan validates day bounds, load bounds and unique exercise keys", () => {
  const valid = { name: " Upper ", days: [{ type: "Upper", exercises: [exercise] }] };
  assert.equal(validatePlan(valid).name, "Upper");
  assert.throws(() => validatePlan({ ...valid, days: [] }));
  assert.throws(() => validatePlan({ ...valid, days: Array.from({length:32}, () => ({type:"Rest", exercises:[]})) }));
  assert.throws(() => validatePlan({ ...valid, days: [{ type: "Upper", exercises: [exercise, exercise] }] }));
  assert.throws(() => validatePlan({ ...valid, days: [{ type: "Upper", exercises: [{...exercise, load:-1}] }] }));
  assert.throws(() => validatePlan({ name: "Rest only", days: [{type:"Rest", exercises:[]}] }));
});
test("draft rows reject invalid reps, extra/missing keys and unbounded set lists", () => {
  const valid = [{key:"row-1",sets:[{load:27.5,reps:8,done:true}]}];
  assert.deepEqual(validateDraftRows(valid, ["row-1"]), valid);
  assert.throws(() => validateDraftRows(valid, ["different"]));
  assert.throws(() => validateDraftRows([], ["row-1"]));
  assert.throws(() => validateDraftRows([{key:"row-1",sets:[{load:0,reps:0,done:true}]}], ["row-1"]));
  assert.throws(() => validateDraftRows([{key:"row-1",sets:Array.from({length:31},()=>({load:0,reps:1,done:false}))}], ["row-1"]));
});
