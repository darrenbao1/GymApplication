import type { LoadKind, LoggedWorkout, Unit } from "./training-types";

export interface ExerciseTarget {
  exerciseId?: string;
  name: string;
  unit: Unit;
  kind: LoadKind;
}
export interface ExerciseSession {
  id: string;
  date: string;
  planName: string;
  dayType: string;
  dayLabel: string;
  unit: Unit;
  kind: LoadKind;
  sets: { load: number; reps: number }[];
}
export type ProgressMetric = "strength" | "load" | "volume";
export interface ExercisePoint {
  id: string;
  date: string;
  value: number;
  set?: { load: number; reps: number };
}
const sameLoad = (a: number, b: number) => Math.abs(a - b) < 0.005;

export function exerciseSessions(
  workouts: LoggedWorkout[],
  target: ExerciseTarget,
): ExerciseSession[] {
  return workouts
    .flatMap((w) => {
      const matches = w.exercises.filter(
        (e) =>
          e.unit === target.unit &&
          e.kind === target.kind &&
          (e.exerciseId && target.exerciseId
            ? e.exerciseId === target.exerciseId
            : e.name.trim().toLocaleLowerCase() ===
              target.name.trim().toLocaleLowerCase()),
      );
      const sets = matches.flatMap((e) => e.sets.map((s) => ({ ...s })));
      return sets.length
        ? [
            {
              id: w.id,
              date: w.startedAt || w.completedAt,
              planName: w.planName,
              dayType: w.dayType,
              dayLabel: w.dayLabel,
              unit: target.unit,
              kind: target.kind,
              sets,
            },
          ]
        : [];
    })
    .sort(
      (a, b) =>
        Date.parse(b.date) - Date.parse(a.date) || b.id.localeCompare(a.id),
    );
}
function topSet(session: ExerciseSession) {
  return [...session.sets].sort(
    (a, b) =>
      (session.kind === "assistance" ? a.load - b.load : b.load - a.load) ||
      b.reps - a.reps,
  )[0];
}
export function chartSeries(
  sessions: ExerciseSession[],
  metric: ProgressMetric,
): ExercisePoint[] {
  return [...sessions].reverse().flatMap((s) => {
    if (
      !s.sets.length ||
      (metric !== "load" && (s.kind === "assistance" || s.unit === "level"))
    )
      return [];
    if (metric === "volume")
      return [
        {
          id: s.id,
          date: s.date,
          value: s.sets.reduce((sum, set) => sum + set.load * set.reps, 0),
        },
      ];
    const strength = (set: { load: number; reps: number }) =>
      set.reps === 1 ? set.load : set.load * (1 + set.reps / 30);
    const set =
      metric === "load"
        ? topSet(s)
        : [...s.sets]
            .filter((row) => row.load > 0)
            .sort((a, b) => strength(b) - strength(a) || b.load - a.load)[0];
    return set
      ? [
          {
            id: s.id,
            date: s.date,
            value: metric === "load" ? set.load : strength(set),
            set: { ...set },
          },
        ]
      : [];
  });
}
export function exerciseRecords(sessions: ExerciseSession[], load: number) {
  const all = sessions.flatMap((s) =>
    s.sets.map((set) => ({ ...set, date: s.date, id: s.id })),
  );
  const top =
    [...all].sort(
      (a, b) =>
        (sessions[0]?.kind === "assistance"
          ? a.load - b.load
          : b.load - a.load) || b.reps - a.reps,
    )[0] ?? null;
  const atWeight =
    all
      .filter((s) => sameLoad(s.load, load))
      .sort((a, b) => b.reps - a.reps)[0] ?? null;
  return { top, atWeight };
}
export function newExerciseRecords(
  workout: LoggedWorkout,
  workouts: LoggedWorkout[],
) {
  const prior = workouts.filter(
    (w) =>
      w.id !== workout.id &&
      Date.parse(w.completedAt) < Date.parse(workout.completedAt),
  );
  const seen = new Set<string>();
  return workout.exercises.flatMap((e) => {
    const identity = `${e.exerciseId || e.name}:${e.unit}:${e.kind}`;
    if (seen.has(identity)) return [];
    seen.add(identity);
    const previous = exerciseSessions(prior, e),
      current = exerciseSessions([workout], e);
    if (!previous.length || !current.length) return [];
    const before = exerciseRecords(previous, 0).top!,
      now = exerciseRecords(current, 0).top!;
    if (
      e.kind === "assistance" ? now.load < before.load : now.load > before.load
    )
      return [
        {
          key: e.key,
          name: e.name,
          label: e.kind === "assistance" ? "Least assistance" : "Heaviest set",
          unit: e.unit,
          load: now.load,
          reps: now.reps,
        },
      ];
    for (const load of new Set(
      current.flatMap((s) => s.sets.map((row) => row.load)),
    )) {
      const old = exerciseRecords(previous, load).atWeight,
        next = exerciseRecords(current, load).atWeight;
      if (old && next && next.reps > old.reps)
        return [
          {
            key: e.key,
            name: e.name,
            label: "Rep best",
            unit: e.unit,
            load,
            reps: next.reps,
          },
        ];
    }
    return [];
  });
}
