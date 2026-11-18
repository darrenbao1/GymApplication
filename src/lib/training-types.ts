export type WeightUnit = "kg" | "lb";
export type Unit = WeightUnit | "level";
export type Goal = "muscle" | "strength" | "fitness";
export type LoadKind = "resistance" | "assistance";

export interface TrainingProfile { unit: WeightUnit; step: number; goal: Goal }
export interface ExerciseDefinition { id: string; name: string; group: string; custom: boolean }
export interface PlanExercise {
  key: string;
  exerciseId: string;
  name: string;
  group: string;
  unit: Unit;
  step: number;
  sets: number;
  reps: number;
  load: number;
  kind: LoadKind;
  rest: number;
}
export interface PlanDay { type: string; exercises: PlanExercise[] }
export interface TrainingPlan {
  id: string; name: string; count: number; days: PlanDay[]; version: number;
  createdAt: string; archivedAt: string | null;
}
export interface WorkoutSet { load: number; reps: number; done: boolean }
export type DraftExercise = Omit<PlanExercise, "sets"> & { sets: WorkoutSet[] };
export interface WorkoutDraft {
  id: string; planId: string; planName: string; dayLabel: string; dayIndex: number;
  dayType: string; exercises: DraftExercise[]; version: number; startedAt: string;
}
export interface RestTimer {
  id: string; exerciseKey: string; exerciseName: string; setIndex: number;
  endsAt: string; deviceId: string | null; version: number;
}
export interface DraftTimerEvent {
  autoRest: boolean; deviceId?: string;
  completed?: {key: string; setIndex: number};
}
export interface LoggedWorkout {
  id: string; planId: string; planName: string; dayLabel: string; dayType: string;
  completedAt: string; sourceDraftId: string;
  startedAt: string | null; durationSeconds: number | null;
  exercises: { key: string; name: string; unit: Unit; kind: LoadKind; sets: { load: number; reps: number }[] }[];
}
export interface TrainingData {
  serverNow: string;
  user: { id: string; name: string; email: string };
  profile: TrainingProfile;
  activePlan: TrainingPlan | null;
  archivedPlans: TrainingPlan[];
  workouts: LoggedWorkout[];
  draft: WorkoutDraft | null;
  restTimer: RestTimer | null;
  exercises: ExerciseDefinition[];
}
export type TrainingCommand =
  | { action: "save-profile"; profile: TrainingProfile }
  | { action: "create-exercise"; name: string; group?: string }
  | { action: "save-plan"; planId: string | null; expectedVersion: number | null; expectedActiveId: string | null; name: string; days: PlanDay[] }
  | { action: "start-workout"; planId: string; expectedVersion: number; dayIndex: number }
  | { action: "save-draft"; draftId: string; expectedVersion: number; exercises: { key: string; sets: WorkoutSet[] }[]; timer?: DraftTimerEvent }
  | { action: "finish-workout"; draftId: string; expectedVersion: number; finishedAt?: string }
  | { action: "discard-draft"; draftId: string; expectedVersion: number }
  | { action: "extend-rest"; timerId: string; expectedVersion: number }
  | { action: "ack-rest"; timerId: string }
  | { action: "cancel-rest"; timerId: string };
