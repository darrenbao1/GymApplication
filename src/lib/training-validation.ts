import type {
  PlanDay,
  PlanExercise,
  TrainingProfile,
  WorkoutSet,
} from "./training-types";

export class TrainingError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new TrainingError("Invalid request.");
  return value as Record<string, unknown>;
}
export function text(value: unknown, label: string, max = 100): string {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max)
    throw new TrainingError(`${label} is required (up to ${max} characters).`);
  return value.trim();
}
export function number(
  value: unknown,
  label: string,
  min: number,
  max: number,
  integer = false,
): number {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < min ||
    value > max ||
    (integer && !Number.isInteger(value)) ||
    Math.abs(value * 100 - Math.round(value * 100)) > 1e-7
  ) {
    throw new TrainingError(
      `${label} must be ${integer ? "a whole number" : "a number with up to 2 decimal places"} from ${min} to ${max}.`,
    );
  }
  return value;
}
function choice<T extends string>(
  value: unknown,
  choices: readonly T[],
  label: string,
): T {
  if (!choices.includes(value as T))
    throw new TrainingError(`Invalid ${label}.`);
  return value as T;
}
export function version(value: unknown): number {
  return number(value, "Version", 1, 2_147_483_647, true);
}
export function nullableId(value: unknown): string | null {
  return value === null ? null : text(value, "ID", 100);
}
export function validateProfile(value: unknown): TrainingProfile {
  const v = object(value);
  return {
    unit: choice(v.unit, ["kg", "lb"], "unit"),
    step: number(v.step, "Weight step", 0.01, 1000),
    goal: choice(v.goal, ["muscle", "strength", "fitness"], "goal"),
  };
}
export function validatePlan(value: unknown): {
  name: string;
  days: PlanDay[];
} {
  const v = object(value);
  if (!Array.isArray(v.days) || v.days.length < 1 || v.days.length > 31)
    throw new TrainingError("Choose 1 to 31 days.");
  const keys = new Set<string>();
  let total = 0;
  const days = v.days.map((raw) => {
    const d = object(raw);
    if (!Array.isArray(d.exercises) || d.exercises.length > 20)
      throw new TrainingError("Each day supports up to 20 lifts.");
    const exercises: PlanExercise[] = d.exercises.map((rawExercise) => {
      const e = object(rawExercise),
        key = text(e.key, "Exercise key", 100);
      if (keys.has(key))
        throw new TrainingError("Each exercise row needs a unique key.");
      keys.add(key);
      total++;
      const unit = choice(e.unit, ["kg", "lb", "level"], "unit");
      const kind = choice(e.kind, ["resistance", "assistance"], "weight type");
      if (unit === "level" && kind !== "assistance")
        throw new TrainingError("Levels are for assisted lifts.");
      const levels = unit === "level";
      return {
        key,
        exerciseId: text(e.exerciseId, "Exercise", 100),
        // The service replaces these with trusted catalogue/user-exercise metadata.
        name: "",
        group: "",
        unit,
        kind,
        step: number(
          e.step,
          levels ? "Level step" : "Weight step",
          levels ? 1 : 0.01,
          1000,
          levels,
        ),
        sets: number(e.sets, "Sets", 1, 20, true),
        reps: number(e.reps, "Reps", 1, 999, true),
        load: number(e.load, levels ? "Level" : "Weight", 0, 100_000, levels),
        rest: number(e.rest, "Rest", 0, 3600, true),
      };
    });
    return { type: text(d.type, "Day name", 40), exercises };
  });
  if (!total) throw new TrainingError("Add a lift first.");
  return { name: text(v.name, "Plan name", 70), days };
}
export function validateDraftRows(
  value: unknown,
  expectedKeys: string[],
  levelKeys: string[] = [],
): { key: string; sets: WorkoutSet[] }[] {
  if (!Array.isArray(value) || value.length !== expectedKeys.length)
    throw new TrainingError("The workout exercise list has changed.");
  const seen = new Set<string>();
  return value.map((raw) => {
    const e = object(raw),
      key = text(e.key, "Exercise key", 100);
    if (!expectedKeys.includes(key) || seen.has(key))
      throw new TrainingError("Invalid workout exercise.");
    seen.add(key);
    if (!Array.isArray(e.sets) || e.sets.length < 1 || e.sets.length > 30)
      throw new TrainingError("Use 1 to 30 sets per lift.");
    return {
      key,
      sets: e.sets.map((rawSet) => {
        const s = object(rawSet);
        if (typeof s.done !== "boolean")
          throw new TrainingError("Set completion must be true or false.");
        const levels = levelKeys.includes(key);
        return {
          load: number(s.load, levels ? "Level" : "Weight", 0, 100_000, levels),
          reps: number(s.reps, "Reps", 1, 999, true),
          done: s.done,
        };
      }),
    };
  });
}
