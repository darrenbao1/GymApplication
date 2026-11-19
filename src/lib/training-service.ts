import { Prisma } from "@/generated/prisma/client";
import { getDb } from "./db";
import { EXERCISES } from "./exercises";
import type {
  CycleDay,
  DraftExercise,
  LoggedWorkout,
  PlanDay,
  TrainingCycle,
  TrainingData,
  TrainingPlan,
  TrainingProfile,
  WorkoutDraft,
} from "./training-types";
import {
  TrainingError,
  nullableId,
  number,
  object,
  text,
  validateDraftRows,
  validatePlan,
  validateProfile,
  version,
} from "./training-validation";
import { applyRestCommand, updateRestForDraft } from "./rest-service";
import { finishTiming } from "./timer-validation";
import {
  applyCycleCommand,
  ensureCycle,
  identifyDays,
  resolveCycleDay,
  validTimeZone,
} from "./cycle-service";

export { TrainingError, validateProfile } from "./training-validation";
type Store = Prisma.TransactionClient;
const defaults: TrainingProfile = { unit: "kg", step: 2.5, goal: "muscle" };
const json = (value: unknown) => value as Prisma.InputJsonValue;
const weekdays = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

async function profile(store: Store, userId: string, initial?: unknown) {
  let values = defaults;
  if (initial !== undefined) {
    try {
      values = validateProfile(initial);
    } catch {
      /* Untrusted setup cookie cannot prevent sign-in. */
    }
  }
  return store.trainingProfile.upsert({
    where: { userId },
    create: { userId, ...values },
    update: {},
  });
}

async function loadData(store: Store, userId: string): Promise<TrainingData> {
  // Interactive transactions share one PostgreSQL connection; do not issue parallel queries on it.
  const user = await store.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, email: true },
  });
  const settings = await store.trainingProfile.findUnique({
    where: { userId },
  });
  const plans = await store.trainingPlan.findMany({
    where: { userId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  const custom = await store.customExercise.findMany({
    where: { userId },
    orderBy: { name: "asc" },
  });
  const drafts = await store.workoutDraft.findUnique({ where: { userId } });
  const logs = await store.loggedWorkout.findMany({
    where: { userId },
    orderBy: [{ completedAt: "desc" }, { id: "desc" }],
  });
  const rest = await store.restTimer.findFirst({
    where: { userId, cancelledAt: null, acknowledgedAt: null },
  });
  const cycles = await store.trainingCycle.findMany({
    where: { plan: { userId } },
    orderBy: [{ createdAt: "desc" }, { number: "desc" }],
  });
  if (!user) throw new TrainingError("Account not found.", 404);
  const mapped: TrainingPlan[] = plans.map((p) => ({
    id: p.id,
    name: p.name,
    days: p.days as unknown as PlanDay[],
    count: (p.days as unknown as PlanDay[]).length,
    version: p.version,
    createdAt: p.createdAt.toISOString(),
    archivedAt: p.archivedAt?.toISOString() ?? null,
  }));
  const draft: WorkoutDraft | null = drafts
    ? {
        id: drafts.id,
        planId: drafts.planId,
        planName: drafts.planName,
        dayLabel: drafts.dayLabel,
        dayIndex: drafts.dayIndex,
        dayType: drafts.dayType,
        exercises: drafts.exercises as unknown as DraftExercise[],
        version: drafts.version,
        startedAt: drafts.startedAt.toISOString(),
        cycleId: drafts.cycleId,
        cycleDayId: drafts.cycleDayId,
      }
    : null;
  return {
    serverNow: new Date().toISOString(),
    user,
    profile: settings
      ? {
          unit: settings.unit as TrainingProfile["unit"],
          step: settings.step,
          goal: settings.goal as TrainingProfile["goal"],
        }
      : defaults,
    activePlan: mapped.find((p) => !p.archivedAt) ?? null,
    archivedPlans: mapped.filter((p) => p.archivedAt),
    exercises: [
      ...EXERCISES,
      ...custom.map((e) => ({
        id: e.id,
        name: e.name,
        group: e.group,
        custom: true,
      })),
    ],
    draft,
    cycles: cycles.map((c) => ({
      ...c,
      days: c.days as unknown as TrainingCycle["days"],
      createdAt: c.createdAt.toISOString(),
      closedAt: c.closedAt?.toISOString() ?? null,
    })),
    restTimer: rest
      ? {
          id: rest.id,
          exerciseKey: rest.exerciseKey,
          exerciseName: rest.exerciseName,
          setIndex: rest.setIndex,
          endsAt: rest.endsAt.toISOString(),
          deviceId: rest.deviceId,
          version: rest.version,
        }
      : null,
    workouts: logs.map((l) => ({
      id: l.id,
      planId: l.planId,
      planName: l.planName,
      dayLabel: l.dayLabel,
      dayType: l.dayType,
      sourceDraftId: l.sourceDraftId,
      completedAt: l.completedAt.toISOString(),
      startedAt: l.startedAt?.toISOString() ?? null,
      durationSeconds: l.durationSeconds,
      cycleId: l.cycleId,
      cycleDayId: l.cycleDayId,
      exercises: l.exercises as unknown as LoggedWorkout["exercises"],
    })),
  };
}

export async function getTrainingData(
  userId: string,
  initialProfile?: unknown,
): Promise<TrainingData> {
  const store = getDb();
  if (
    !(await store.user.findUnique({
      where: { id: userId },
      select: { id: true },
    }))
  )
    throw new TrainingError("Account not found.", 404);
  await profile(store, userId, initialProfile);
  return loadData(store, userId);
}

async function canonicalDays(store: Store, userId: string, days: PlanDay[]) {
  const custom = await store.customExercise.findMany({ where: { userId } });
  const definitions = new Map([...EXERCISES, ...custom].map((e) => [e.id, e]));
  return days.map((d) => ({
    ...d,
    exercises: d.exercises.map((e) => {
      const definition = definitions.get(e.exerciseId);
      if (!definition) throw new TrainingError("Exercise not found.", 404);
      return { ...e, name: definition.name, group: definition.group };
    }),
  }));
}

async function mutate(store: Store, userId: string, input: unknown) {
  const v = object(input);
  const action = text(v.action, "Action", 40);
  if (["init-cycle", "skip-cycle-day", "next-cycle"].includes(action)) {
    await applyCycleCommand(store, userId, v, action);
    return;
  }
  if (["extend-rest", "ack-rest", "cancel-rest"].includes(action)) {
    await applyRestCommand(store, userId, v, action);
    return;
  }
  if (action === "save-profile") {
    const values = validateProfile(v.profile);
    await store.trainingProfile.upsert({
      where: { userId },
      create: { userId, ...values },
      update: values,
    });
    return;
  }
  if (action === "create-exercise") {
    const name = text(v.name, "Exercise name", 80),
      group =
        v.group === undefined
          ? "Custom exercise"
          : text(v.group, "Exercise group", 80);
    if (
      EXERCISES.some(
        (e) => e.name.toLocaleLowerCase() === name.toLocaleLowerCase(),
      ) ||
      (await store.customExercise.findFirst({
        where: { userId, name: { equals: name, mode: "insensitive" } },
      }))
    ) {
      throw new TrainingError("That exercise already exists.", 409);
    }
    await store.customExercise.create({ data: { userId, name, group } });
    return;
  }
  if (action === "save-plan") {
    const values = validatePlan(v),
      planId = nullableId(v.planId),
      expectedActiveId = nullableId(v.expectedActiveId);
    const active = await store.trainingPlan.findFirst({
      where: { userId, archivedAt: null },
    });
    if (planId) {
      const owned = await store.trainingPlan.findFirst({
        where: { id: planId, userId },
      });
      if (!owned) throw new TrainingError("Plan not found.", 404);
      if (owned.archivedAt)
        throw new TrainingError("Past plans are read-only.", 409);
    }
    if (
      (active?.id ?? null) !== expectedActiveId ||
      (active
        ? version(v.expectedVersion) !== active.version
        : v.expectedVersion !== null)
    ) {
      throw new TrainingError("Your plan changed. Reload and try again.", 409);
    }
    if (planId && planId !== active?.id)
      throw new TrainingError("Only the active plan can be edited.", 409);
    if (await store.workoutDraft.findUnique({ where: { userId } }))
      throw new TrainingError(
        "Finish or discard your workout before changing plans.",
        409,
      );
    const previous = active?.days as unknown as PlanDay[] | undefined;
    const days = identifyDays(
      await canonicalDays(store, userId, values.days),
      planId ? previous : [],
    );
    if (planId) {
      const structural =
        previous?.length !== days.length ||
        days.some(
          (d, i) =>
            Boolean(d.exercises.length) !==
            Boolean(previous?.[i]?.exercises.length),
        );
      await store.trainingPlan.update({
        where: { id: planId },
        data: {
          name: values.name,
          days: json(days),
          version: { increment: 1 },
        },
      });
      if (structural)
        await store.trainingCycle.updateMany({
          where: { planId, closedAt: null },
          data: { closedAt: new Date(), version: { increment: 1 } },
        });
      // Preserve completed slots and history; only pending day names follow an edit.
      else {
        const current = await store.trainingCycle.findFirst({
          where: { planId, closedAt: null },
        });
        if (current)
          await store.trainingCycle.update({
            where: { id: current.id },
            data: {
              days: json(
                (current.days as unknown as CycleDay[]).map((s) =>
                  s.status === "pending"
                    ? { ...s, type: days[s.dayIndex].type }
                    : s,
                ),
              ),
              version: { increment: 1 },
            },
          });
      }
      await ensureCycle(store, { id: planId, days }, validTimeZone(v.timeZone));
    } else {
      if (active)
        await store.trainingPlan.update({
          where: { id: active.id },
          data: { archivedAt: new Date(), version: { increment: 1 } },
        });
      if (active)
        await store.trainingCycle.updateMany({
          where: { planId: active.id, closedAt: null },
          data: { closedAt: new Date(), version: { increment: 1 } },
        });
      const created = await store.trainingPlan.create({
        data: { userId, name: values.name, days: json(days) },
      });
      await ensureCycle(store, created, validTimeZone(v.timeZone));
    }
    return;
  }
  if (action === "start-workout") {
    const planId = text(v.planId, "Plan ID", 100),
      expected = version(v.expectedVersion);
    const plan = await store.trainingPlan.findFirst({
      where: { id: planId, userId, archivedAt: null },
    });
    if (!plan) throw new TrainingError("Active plan not found.", 404);
    if (plan.version !== expected)
      throw new TrainingError("Your plan changed. Reload and try again.", 409);
    const days = plan.days as unknown as PlanDay[];
    const index = number(v.dayIndex, "Day", 0, days.length - 1, true);
    const existing = await store.workoutDraft.findUnique({ where: { userId } });
    if (existing) {
      if (existing.planId === planId && existing.dayIndex === index) return;
      throw new TrainingError(
        "A workout is already open. Finish or discard it first.",
        409,
      );
    }
    const day = days[index];
    if (!day.exercises.length)
      throw new TrainingError("This day has no exercises.");
    const cycle = await ensureCycle(store, plan, validTimeZone(v.timeZone));
    const expectedCycleId = text(v.cycleId, "Cycle", 100),
      expectedCycleVersion = version(v.expectedCycleVersion);
    if (expectedCycleId !== cycle.id || expectedCycleVersion !== cycle.version)
      throw new TrainingError("Your cycle changed. Reload and try again.", 409);
    const slot = (cycle.days as unknown as CycleDay[]).find(
      (d) => d.dayIndex === index,
    );
    if (!slot || slot.status === "completed")
      throw new TrainingError(
        "This workout is already complete in this cycle. Choose another or start the next cycle.",
        409,
      );
    const exercises: DraftExercise[] = day.exercises.map((e) => ({
      ...e,
      sets: Array.from({ length: e.sets }, () => ({
        load: e.load,
        reps: e.reps,
        done: false,
      })),
    }));
    await store.workoutDraft.create({
      data: {
        userId,
        planId,
        planName: plan.name,
        dayIndex: index,
        dayLabel: days.length === 7 ? weekdays[index] : `Day ${index + 1}`,
        dayType: day.type,
        exercises: json(exercises),
        cycleId: cycle.id,
        cycleDayId: slot.id,
      },
    });
    return;
  }
  if (["save-draft", "finish-workout", "discard-draft"].includes(action)) {
    const draftId = text(v.draftId, "Workout ID", 100),
      expected = version(v.expectedVersion);
    const draft = await store.workoutDraft.findFirst({
      where: { id: draftId, userId },
    });
    if (!draft) {
      // A successful finish can be retried after a lost response without a duplicate log.
      if (
        action === "finish-workout" &&
        (await store.loggedWorkout.findFirst({
          where: { userId, sourceDraftId: draftId },
        }))
      )
        return;
      throw new TrainingError("Workout not found.", 404);
    }
    if (draft.version !== expected)
      throw new TrainingError(
        "This workout changed in another tab. Reload before editing.",
        409,
      );
    const exercises = draft.exercises as unknown as DraftExercise[];
    if (action === "save-draft") {
      const rows = validateDraftRows(
        v.exercises,
        exercises.map((e) => e.key),
        exercises.filter((e) => e.unit === "level").map((e) => e.key),
      );
      const sets = new Map(rows.map((e) => [e.key, e.sets]));
      const next = exercises.map((e) => ({ ...e, sets: sets.get(e.key)! }));
      await updateRestForDraft(
        store,
        userId,
        draftId,
        exercises,
        next,
        v.timer,
      );
      await store.workoutDraft.update({
        where: { id: draftId },
        data: { exercises: json(next), version: { increment: 1 } },
      });
    } else if (action === "discard-draft") {
      await store.workoutDraft.delete({ where: { id: draftId } });
    } else {
      const completed = exercises
        .map((e) => ({
          key: e.key,
          exerciseId: e.exerciseId,
          name: e.name,
          unit: e.unit,
          kind: e.kind,
          sets: e.sets
            .filter((s) => s.done)
            .map((s) => ({ load: s.load, reps: s.reps })),
        }))
        .filter((e) => e.sets.length);
      if (!completed.length)
        throw new TrainingError("Complete at least one set before saving.");
      const timing = finishTiming(draft.startedAt, v.finishedAt);
      await store.loggedWorkout.create({
        data: {
          userId,
          planId: draft.planId,
          planName: draft.planName,
          dayLabel: draft.dayLabel,
          dayType: draft.dayType,
          sourceDraftId: draftId,
          exercises: json(completed),
          cycleId: draft.cycleId,
          cycleDayId: draft.cycleDayId,
          ...timing,
        },
      });
      if (draft.cycleId && draft.cycleDayId)
        await resolveCycleDay(
          store,
          draft.cycleId,
          draft.cycleDayId,
          "completed",
        );
      await store.workoutDraft.delete({ where: { id: draftId } });
    }
    return;
  }
  throw new TrainingError("Unknown action.");
}

export async function applyTrainingCommand(
  userId: string,
  input: unknown,
): Promise<TrainingData> {
  return getDb().$transaction(
    async (store) => {
      // All mutations for this user serialize, including create/replace races and double finish.
      const users = await store.$queryRaw<
        { id: string }[]
      >`SELECT "id" FROM "user" WHERE "id" = ${userId} FOR UPDATE`;
      if (!users.length) throw new TrainingError("Account not found.", 404);
      await profile(store, userId);
      await mutate(store, userId, input);
      return loadData(store, userId);
    },
    { timeout: 15_000 },
  );
}
