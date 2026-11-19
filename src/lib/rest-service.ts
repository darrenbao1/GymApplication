import type { Prisma } from "@/generated/prisma/client";
import type { DraftExercise } from "./training-types";
import { validateTimerEvent } from "./timer-validation";
import { TrainingError, text, version } from "./training-validation";

type Store = Prisma.TransactionClient;
export async function updateRestForDraft(
  store: Store,
  userId: string,
  draftId: string,
  before: DraftExercise[],
  after: DraftExercise[],
  timerInput: unknown,
) {
  const event =
    timerInput === undefined ? undefined : validateTimerEvent(timerInput);
  const active = await store.restTimer.findFirst({
    where: { userId, cancelledAt: null, acknowledgedAt: null },
  });
  const allDone = after.every((e) => e.sets.every((s) => s.done));
  const sourceStillDone = active
    ? after.find((e) => e.key === active.exerciseKey)?.sets[active.setIndex]
        ?.done === true
    : false;
  if (active && (allDone || !sourceStillDone || event?.autoRest === false)) {
    await store.restTimer.update({
      where: { id: active.id },
      data: { cancelledAt: new Date(), version: { increment: 1 } },
    });
  }
  if (!event?.autoRest || !event.completed) return;
  const { key, setIndex } = event.completed;
  const lift = after.find((e) => e.key === key),
    previous = before.find((e) => e.key === key)?.sets[setIndex];
  if (!lift?.sets[setIndex]?.done)
    throw new TrainingError("Complete this set before starting rest.");
  // A repeated snapshot, load edit or reload must never restart an existing rest.
  if (previous?.done) return;
  await store.restTimer.updateMany({
    where: { userId, cancelledAt: null, acknowledgedAt: null },
    data: { cancelledAt: new Date(), version: { increment: 1 } },
  });
  if (allDone || lift.rest === 0) return;
  if (event.deviceId) {
    const device = await store.pushDevice.findUnique({
      where: { id: event.deviceId },
      select: { userId: true },
    });
    if (device && device.userId !== userId)
      throw new TrainingError("Notification device not found.", 404);
  }
  await store.restTimer.create({
    data: {
      userId,
      draftId,
      deviceId: event.deviceId ?? null,
      exerciseKey: key,
      exerciseName: lift.name,
      setIndex,
      endsAt: new Date(Date.now() + lift.rest * 1000),
    },
  });
}

export async function applyRestCommand(
  store: Store,
  userId: string,
  input: Record<string, unknown>,
  action: string,
) {
  const id = text(input.timerId, "Timer ID", 100);
  const timer = await store.restTimer.findFirst({ where: { id, userId } });
  if (!timer) throw new TrainingError("Rest timer not found.", 404);
  if (action === "extend-rest") {
    const expected = version(input.expectedVersion);
    if (
      timer.cancelledAt ||
      timer.acknowledgedAt ||
      timer.version !== expected ||
      timer.endsAt <= new Date()
    )
      throw new TrainingError(
        "This rest timer changed. Reload to continue.",
        409,
      );
    if (timer.endsAt.getTime() > Date.now() + 86_400_000)
      throw new TrainingError("Rest is already too long.");
    await store.restTimer.update({
      where: { id },
      data: { cancelledAt: new Date(), version: { increment: 1 } },
    });
    await store.restTimer.create({
      data: {
        userId,
        draftId: timer.draftId,
        deviceId: timer.deviceId,
        exerciseKey: timer.exerciseKey,
        exerciseName: timer.exerciseName,
        setIndex: timer.setIndex,
        endsAt: new Date(timer.endsAt.getTime() + 30_000),
      },
    });
  } else if (!timer.cancelledAt && !timer.acknowledgedAt) {
    await store.restTimer.update({
      where: { id },
      data:
        action === "ack-rest"
          ? { acknowledgedAt: new Date(), version: { increment: 1 } }
          : { cancelledAt: new Date(), version: { increment: 1 } },
    });
  }
}
