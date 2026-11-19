import type { LoggedWorkout, PlanExercise } from "./training-types";

export function dayLabel(count: number, index: number) {
  return count === 7
    ? [
        "Monday",
        "Tuesday",
        "Wednesday",
        "Thursday",
        "Friday",
        "Saturday",
        "Sunday",
      ][index]
    : `Day ${index + 1}`;
}

export function stepLoad(load: number, step: number, direction: 1 | -1) {
  return Math.min(
    100_000,
    Math.max(0, Math.round((load + step * direction) * 100) / 100),
  );
}

export function nextLoad(
  exercise: Pick<PlanExercise, "load" | "step" | "kind">,
) {
  return stepLoad(
    exercise.load,
    exercise.step,
    exercise.kind === "assistance" ? -1 : 1,
  );
}

export function lastSet(workouts: LoggedWorkout[], name: string, unit: string) {
  for (const workout of workouts) {
    const exercise = workout.exercises.find(
      (e) => e.name === name && e.unit === unit,
    );
    if (exercise?.sets.length)
      return `${formatLoad(exercise.sets[0].load, unit)} × ${exercise.sets[0].reps}`;
  }
  return "No sets yet";
}

export function formatLoad(load: number, unit: string) {
  return unit === "level" ? `Level ${load}` : `${load} ${unit}`;
}

export function dateLabel(date: string) {
  return new Date(date).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}
