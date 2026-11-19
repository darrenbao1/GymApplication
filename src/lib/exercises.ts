import type { ExerciseDefinition } from "./training-types";

// Small built-in catalogue; no third-party exercise content or coaching claims.
export const EXERCISES: ExerciseDefinition[] = [
  {
    id: "bench",
    name: "Barbell bench press",
    group: "Chest · Barbell",
    custom: false,
  },
  {
    id: "incline-bench",
    name: "Barbell incline bench",
    group: "Chest · Barbell",
    custom: false,
  },
  {
    id: "squat",
    name: "Barbell back squat",
    group: "Legs · Barbell",
    custom: false,
  },
  {
    id: "deadlift",
    name: "Barbell deadlift",
    group: "Back · Barbell",
    custom: false,
  },
  {
    id: "rdl",
    name: "Romanian deadlift",
    group: "Legs · Barbell",
    custom: false,
  },
  { id: "legpress", name: "Leg press", group: "Legs · Machine", custom: false },
  { id: "row", name: "Seated cable row", group: "Back · Cable", custom: false },
  { id: "lat", name: "Lat pulldown", group: "Back · Cable", custom: false },
  {
    id: "press",
    name: "Dumbbell shoulder press",
    group: "Shoulders · Dumbbell",
    custom: false,
  },
  {
    id: "raise",
    name: "Dumbbell lateral raise",
    group: "Shoulders · Dumbbell",
    custom: false,
  },
  {
    id: "curl",
    name: "Dumbbell curl",
    group: "Arms · Dumbbell",
    custom: false,
  },
  {
    id: "assisted",
    name: "Assisted pull-up",
    group: "Back · Assistance machine",
    custom: false,
  },
  {
    id: "assisted-dip",
    name: "Assisted dip",
    group: "Chest · Assistance machine",
    custom: false,
  },
];
