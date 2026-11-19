import type { DraftTimerEvent } from "./training-types";
import { TrainingError, number, object, text } from "./training-validation";

export function deviceId(value: unknown) {
  const id = text(value, "Device ID", 36);
  if (
    !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id)
  )
    throw new TrainingError("Invalid device ID.");
  return id;
}

export function validateTimerEvent(value: unknown): DraftTimerEvent {
  const v = object(value);
  if (typeof v.autoRest !== "boolean")
    throw new TrainingError("Choose whether to start rest timers.");
  const result: DraftTimerEvent = { autoRest: v.autoRest };
  if (v.deviceId !== undefined) result.deviceId = deviceId(v.deviceId);
  if (v.completed !== undefined) {
    const completed = object(v.completed);
    result.completed = {
      key: text(completed.key, "Exercise key", 100),
      setIndex: number(completed.setIndex, "Set", 0, 29, true),
    };
  }
  return result;
}

export function finishTiming(
  startedAt: Date,
  input: unknown,
  now = new Date(),
) {
  let completedAt = now;
  if (input !== undefined) {
    if (
      typeof input !== "string" ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(input)
    )
      throw new TrainingError("Invalid workout finish time.");
    const value = new Date(input);
    if (!Number.isFinite(value.getTime()) || value.toISOString() !== input)
      throw new TrainingError("Invalid workout finish time.");
    // The client normally uses the server clock offset. A clock change or an
    // older client must still be able to finish: use authoritative server time.
    if (value < startedAt || value.getTime() > now.getTime() + 10_000)
      return {
        startedAt,
        completedAt: now,
        durationSeconds: Math.max(
          0,
          Math.floor((now.getTime() - startedAt.getTime()) / 1000),
        ),
      };
    completedAt = value > now ? now : value;
  }
  return {
    startedAt,
    completedAt,
    durationSeconds: Math.max(
      0,
      Math.floor((completedAt.getTime() - startedAt.getTime()) / 1000),
    ),
  };
}
