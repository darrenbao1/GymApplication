import type {
  CycleDay,
  DraftExercise,
  LoggedWorkout,
  WorkoutDraft,
} from "./training-types";
import { suggestWorkout } from "./training-cycles";

export function planStartTarget(
  days: CycleDay[],
  weekly: boolean,
  today: string,
  draft: Pick<WorkoutDraft, "dayIndex"> | null,
) {
  return draft
    ? {
        dayIndex: draft.dayIndex,
        state: "ready" as const,
        reason: "In progress",
      }
    : suggestWorkout(days, weekly, today);
}
export function loggedLiftKeys(
  workouts: LoggedWorkout[],
  cycleId: string,
  dayId: string,
) {
  return new Set(
    workouts
      .filter((w) => w.cycleId === cycleId && w.cycleDayId === dayId)
      .flatMap((w) => w.exercises.map((e) => e.key)),
  );
}
export function nextSetTarget(
  exercises: DraftExercise[],
  originKey: string,
  originSet: number,
) {
  const origin = exercises.findIndex((e) => e.key === originKey);
  if (origin < 0 || !exercises[origin].sets[originSet]?.done) return null;
  for (let i = origin; i < exercises.length; i++) {
    const first = i === origin ? originSet + 1 : 0;
    const index = exercises[i].sets.findIndex((s, n) => n >= first && !s.done);
    if (index >= 0)
      return {
        key: exercises[i].key,
        setIndex: index,
        previousIndex: index > 0 ? index - 1 : null,
      };
  }
  return null;
}
