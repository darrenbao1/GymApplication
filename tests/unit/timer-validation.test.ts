import test from "node:test";
import assert from "node:assert/strict";
import { createECDH, randomBytes } from "node:crypto";
import {
  finishTiming,
  validateTimerEvent,
} from "../../src/lib/timer-validation";
import {
  readPushConfig,
  validatePushSubscription,
} from "../../src/lib/push-validation";

test("finish duration includes rests and uses the first finish timestamp", () => {
  const started = new Date("2026-11-18T10:00:00.000Z"),
    now = new Date("2026-11-18T10:30:10.000Z");
  const result = finishTiming(started, "2026-11-18T10:30:00.000Z", now);
  assert.equal(result.durationSeconds, 1800);
  assert.equal(result.completedAt.toISOString(), "2026-11-18T10:30:00.000Z");
  // A changed/skewed phone clock must not prevent saving the workout.
  assert.equal(
    finishTiming(
      started,
      "2026-11-18T09:59:59.000Z",
      now,
    ).completedAt.toISOString(),
    now.toISOString(),
  );
  assert.equal(
    finishTiming(
      started,
      "2026-11-18T10:40:00.000Z",
      now,
    ).completedAt.toISOString(),
    now.toISOString(),
  );
  assert.throws(() => finishTiming(started, "not a date", now));
});

test("timer events require an explicit checked set and bounded device ID", () => {
  const id = "77d38f24-b336-4fba-aebf-1e0c808e0105";
  assert.deepEqual(
    validateTimerEvent({
      autoRest: true,
      deviceId: id,
      completed: { key: "bench", setIndex: 0 },
    }),
    { autoRest: true, deviceId: id, completed: { key: "bench", setIndex: 0 } },
  );
  assert.throws(() => validateTimerEvent({ autoRest: "true" }));
  assert.throws(() =>
    validateTimerEvent({ autoRest: true, deviceId: "anything" }),
  );
  assert.throws(() =>
    validateTimerEvent({
      autoRest: true,
      completed: { key: "bench", setIndex: 30 },
    }),
  );
});

test("push subscriptions allow trusted push providers and reject SSRF targets", () => {
  const ec = createECDH("prime256v1");
  ec.generateKeys();
  const subscription = {
    endpoint: "https://fcm.googleapis.com/fcm/send/example",
    keys: {
      p256dh: ec.getPublicKey().toString("base64url"),
      auth: randomBytes(16).toString("base64url"),
    },
  };
  assert.deepEqual(validatePushSubscription(subscription), subscription);
  for (const endpoint of [
    "http://fcm.googleapis.com/test",
    "https://127.0.0.1/x",
    "https://localhost/x",
    "https://fcm.googleapis.com.evil.example/x",
    "https://user:pass@fcm.googleapis.com/x",
    "https://fcm.googleapis.com:444/x",
  ])
    assert.throws(() =>
      validatePushSubscription({ ...subscription, endpoint }),
    );
  assert.throws(() =>
    validatePushSubscription({
      ...subscription,
      keys: { ...subscription.keys, auth: "short" },
    }),
  );
  assert.throws(() =>
    validatePushSubscription({
      ...subscription,
      keys: {
        ...subscription.keys,
        p256dh: Buffer.alloc(65).toString("base64url"),
      },
    }),
  );
});

test("missing or invalid VAPID configuration disables push without breaking tracking", () => {
  assert.equal(readPushConfig({}), null);
  const ec = createECDH("prime256v1");
  ec.generateKeys();
  const config = {
    VAPID_PUBLIC_KEY: ec.getPublicKey().toString("base64url"),
    VAPID_PRIVATE_KEY: ec.getPrivateKey().toString("base64url"),
    VAPID_SUBJECT: "mailto:owner@example.com",
  };
  assert.equal(readPushConfig(config)?.subject, "mailto:owner@example.com");
  assert.equal(readPushConfig({ ...config, VAPID_PRIVATE_KEY: "bad" }), null);
  assert.equal(
    readPushConfig({ ...config, VAPID_SUBJECT: "https://localhost" }),
    null,
  );
});
