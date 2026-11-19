import { Prisma } from "@/generated/prisma/client";
import { getDb } from "./db";
import { readPushConfig, validatePushSubscription } from "./push-validation";
import { deviceId } from "./timer-validation";
import { TrainingError, object, text } from "./training-validation";

export async function updatePushDevice(userId: string, input: unknown) {
  const value = object(input),
    action = text(value.action, "Action", 30),
    id = deviceId(value.deviceId);
  if (!["subscribe", "unsubscribe"].includes(action))
    throw new TrainingError("Unknown notification action.");
  const subscription =
    action === "subscribe"
      ? validatePushSubscription(value.subscription)
      : null;
  if (subscription && !readPushConfig())
    throw new TrainingError("Push notifications are not configured yet.", 503);
  try {
    await getDb().$transaction(async (store) => {
      await store.$queryRaw`SELECT "id" FROM "user" WHERE "id"=${userId} FOR UPDATE`;
      const previous = await store.pushDevice.findUnique({ where: { id } });
      if (previous && previous.userId !== userId)
        throw new TrainingError(
          "This notification device belongs to another account.",
          409,
        );
      if (!subscription) {
        await store.pushDevice.deleteMany({ where: { id, userId } });
        return;
      }
      const endpointOwner = await store.pushDevice.findUnique({
        where: { endpoint: subscription.endpoint },
      });
      if (
        endpointOwner &&
        (endpointOwner.userId !== userId || endpointOwner.id !== id)
      )
        throw new TrainingError(
          "This notification subscription is already registered.",
          409,
        );
      if (
        !previous &&
        (await store.pushDevice.count({ where: { userId } })) >= 10
      )
        throw new TrainingError(
          "Remove an old notification device before adding another.",
          409,
        );
      const data = {
        endpoint: subscription.endpoint,
        p256dh: subscription.keys.p256dh,
        auth: subscription.keys.auth,
      };
      await store.pushDevice.upsert({
        where: { id },
        create: { id, userId, ...data },
        update: data,
      });
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    )
      throw new TrainingError(
        "This notification subscription is already registered.",
        409,
      );
    throw error;
  }
}

export async function restIsActive(userId: string, timerId: string) {
  const now = new Date();
  const timer = await getDb().restTimer.findFirst({
    where: {
      id: timerId,
      userId,
      cancelledAt: null,
      acknowledgedAt: null,
      endsAt: { lte: now, gte: new Date(now.getTime() - 300_000) },
    },
  });
  return Boolean(
    timer?.deviceId && (await pushDeviceEnabled(userId, timer.deviceId)),
  );
}

export async function pushDeviceEnabled(userId: string, value: unknown) {
  const id = deviceId(value);
  return Boolean(
    await getDb().pushDevice.findFirst({
      where: { id, userId },
      select: { id: true },
    }),
  );
}

export async function restReturnTarget(userId: string, timerId: string) {
  return findRestReturn(getDb(), userId, timerId);
}

async function findRestReturn(
  store: Prisma.TransactionClient,
  userId: string,
  timerId: string,
) {
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(timerId)) return null;
  const timer = await store.restTimer.findFirst({
    where: {
      id: timerId,
      userId,
      cancelledAt: null,
      acknowledgedAt: null,
      endsAt: {
        lte: new Date(Date.now() + 5000),
        gte: new Date(Date.now() - 300_000),
      },
    },
    select: {
      draftId: true,
      exerciseKey: true,
      setIndex: true,
      deviceId: true,
    },
  });
  if (
    !timer ||
    !(await store.workoutDraft.findFirst({
      where: { id: timer.draftId, userId },
      select: { id: true },
    }))
  )
    return null;
  return timer;
}

export async function acknowledgeRestReturn(
  userId: string,
  timerId: string,
  input: unknown,
) {
  const value = object(input),
    expectedDraft = text(value.draftId, "Workout", 100),
    expectedDevice = deviceId(value.deviceId);
  return getDb().$transaction(async (store) => {
    await store.$queryRaw`SELECT "id" FROM "user" WHERE "id"=${userId} FOR UPDATE`;
    const target = await findRestReturn(store, userId, timerId);
    if (
      !target ||
      target.draftId !== expectedDraft ||
      target.deviceId !== expectedDevice
    )
      return null;
    await store.restTimer.update({
      where: { id: timerId },
      data: { acknowledgedAt: new Date(), version: { increment: 1 } },
    });
    return target;
  });
}
