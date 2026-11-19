export function trainingFixtures() {
  const lift = {
    key: "test-bench",
    exerciseId: "bench",
    name: "Spoofed name",
    group: "Spoofed group",
    unit: "kg",
    step: 2.5,
    sets: 3,
    reps: 8,
    load: 55,
    kind: "resistance",
    rest: 180,
  };
  const assisted = {
    ...lift,
    key: "test-assisted",
    exerciseId: "assisted",
    kind: "assistance",
    load: 30,
    rest: 120,
  };
  const days = [
    { type: "Upper", exercises: [lift, assisted] },
    ...Array.from({ length: 6 }, () => ({ type: "Rest", exercises: [] })),
  ];
  const newPlan = {
    action: "save-plan",
    planId: null,
    expectedActiveId: null,
    expectedVersion: null,
    name: "Original split",
    days,
  };
  return { lift, assisted, days, newPlan };
}
