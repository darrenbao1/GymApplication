import { randomUUID } from "node:crypto";
import type {
  Prisma,
  TrainingCycle as StoredCycle,
} from "@/generated/prisma/client";
import type { CycleDay, PlanDay } from "./training-types";
import {
  addDays,
  cycleDays,
  localDate,
  mondayOf,
  nextCycleStart,
} from "./training-cycles";
import { TrainingError, text, version } from "./training-validation";

type Store = Prisma.TransactionClient;
const json = (value: unknown) => value as Prisma.InputJsonValue;
export function validTimeZone(value: unknown) {
  if (value === undefined) return "UTC";
  const zone = text(value, "Time zone", 80);
  try {
    localDate(new Date(), zone);
  } catch {
    throw new TrainingError("Invalid time zone.");
  }
  return zone;
}
export async function ensureCycle(
  store: Store,
  plan: { id: string; days: unknown },
  timeZone: string,
  legacyDraft?: { startedAt: Date },
) {
  const current = await store.trainingCycle.findFirst({
    where: { planId: plan.id, closedAt: null },
  });
  if (current) return current;
  const previous = await store.trainingCycle.findFirst({
    where: { planId: plan.id },
    orderBy: { number: "desc" },
  });
  const days = plan.days as PlanDay[],
    today = localDate(legacyDraft?.startedAt ?? new Date(), timeZone);
  let startDate = days.length === 7 ? mondayOf(today) : today;
  let slots = cycleDays(days, startDate, today);
  if (!legacyDraft && !slots.some((s) => s.status === "pending")) {
    startDate = addDays(startDate, 7);
    slots = cycleDays(days, startDate);
  }
  return store.trainingCycle.create({
    data: {
      planId: plan.id,
      number: (previous?.number ?? 0) + 1,
      timeZone,
      startDate,
      days: json(slots),
    },
  });
}
export async function advanceCycle(
  store: Store,
  cycle: StoredCycle,
  days: PlanDay[],
  explicit = false,
) {
  const today = localDate(new Date(), cycle.timeZone),
    now = new Date();
  await store.trainingCycle.update({
    where: { id: cycle.id },
    data: { closedAt: now, version: { increment: 1 } },
  });
  const startDate = explicit
    ? days.length === 7
      ? mondayOf(today)
      : today
    : nextCycleStart(days.length === 7, cycle.startDate, today);
  return store.trainingCycle.create({
    data: {
      planId: cycle.planId,
      number: cycle.number + 1,
      timeZone: cycle.timeZone,
      startDate,
      days: json(cycleDays(days, startDate)),
    },
  });
}
export async function resolveCycleDay(
  store: Store,
  cycleId: string,
  dayId: string,
  status: "completed" | "skipped",
  reason: string | null = null,
) {
  const cycle = await store.trainingCycle.findUniqueOrThrow({
    where: { id: cycleId },
    include: { plan: true },
  });
  if (cycle.closedAt)
    throw new TrainingError("This cycle has ended. Reload to continue.", 409);
  const slots = cycle.days as unknown as CycleDay[];
  const slot = slots.find((d) => d.id === dayId);
  if (!slot || slot.status === "rest")
    throw new TrainingError("Workout day not found.", 404);
  if (
    slot.status === "completed" ||
    (status === "skipped" && slot.status !== "pending")
  )
    throw new TrainingError("This workout day has already been resolved.", 409);
  slot.status = status;
  slot.reason = reason;
  slot.resolvedAt = new Date().toISOString();
  const updated = await store.trainingCycle.update({
    where: { id: cycle.id },
    data: { days: json(slots), version: { increment: 1 } },
  });
  if (!slots.some((d) => d.status === "pending"))
    await advanceCycle(store, updated, cycle.plan.days as unknown as PlanDay[]);
}
export async function applyCycleCommand(
  store: Store,
  userId: string,
  v: Record<string, unknown>,
  action: string,
) {
  if (action === "init-cycle") {
    const plan = await store.trainingPlan.findFirst({
      where: { id: text(v.planId, "Plan", 100), userId, archivedAt: null },
    });
    if (!plan) throw new TrainingError("Active plan not found.", 404);
    const draft = await store.workoutDraft.findUnique({ where: { userId } });
    const legacy =
      draft && draft.planId === plan.id && !draft.cycleId ? draft : undefined;
    const cycle = await ensureCycle(
      store,
      plan,
      validTimeZone(v.timeZone),
      legacy,
    );
    if (draft && draft.planId === plan.id && !draft.cycleId) {
      const slot = (cycle.days as unknown as CycleDay[]).find(
        (s) => s.dayIndex === draft.dayIndex,
      );
      if (slot)
        await store.workoutDraft.update({
          where: { id: draft.id },
          data: { cycleId: cycle.id, cycleDayId: slot.id },
        });
    }
    return;
  }
  const cycle = await store.trainingCycle.findFirst({
    where: {
      id: text(v.cycleId, "Cycle", 100),
      plan: { userId, archivedAt: null },
    },
    include: { plan: true },
  });
  if (!cycle) throw new TrainingError("Cycle not found.", 404);
  if (cycle.closedAt || cycle.version !== version(v.expectedVersion))
    throw new TrainingError("Your cycle changed. Reload and try again.", 409);
  if (await store.workoutDraft.findUnique({ where: { userId } }))
    throw new TrainingError("Finish or discard your open workout first.", 409);
  if (action === "skip-cycle-day") {
    const reason =
      v.reason === undefined || v.reason === ""
        ? null
        : text(v.reason, "Reason", 200);
    await resolveCycleDay(
      store,
      cycle.id,
      text(v.dayId, "Day", 100),
      "skipped",
      reason,
    );
    return;
  }
  const slots = cycle.days as unknown as CycleDay[];
  for (const slot of slots)
    if (slot.status === "pending") {
      slot.status = "skipped";
      slot.reason = "Next cycle";
      slot.resolvedAt = new Date().toISOString();
    }
  await store.trainingCycle.update({
    where: { id: cycle.id },
    data: { days: json(slots) },
  });
  await advanceCycle(
    store,
    cycle,
    cycle.plan.days as unknown as PlanDay[],
    true,
  );
}
export function identifyDays(days: PlanDay[], previous: PlanDay[] = []) {
  return days.map((d, i) => ({ ...d, id: previous[i]?.id || randomUUID() }));
}
