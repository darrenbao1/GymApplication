import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { MessageChannel } from "node:worker_threads";

async function tap(
  windows: {
    url: string;
    postMessage: (
      v: unknown,
      ports?: { postMessage: (v: unknown) => void }[],
    ) => void;
    navigate: (v: string) => Promise<void>;
    focus: () => Promise<void>;
  }[],
) {
  const handlers = new Map<string, (e: unknown) => void>(),
    opened: string[] = [];
  runInNewContext(readFileSync("public/sw.js", "utf8"), {
    URL,
    MessageChannel,
    setTimeout,
    clearTimeout,
    self: {
      location: { origin: "https://gym.test" },
      addEventListener: (name: string, handler: (e: unknown) => void) =>
        handlers.set(name, handler),
      clients: {
        matchAll: async () => windows,
        openWindow: async (url: string) => opened.push(url),
      },
    },
  });
  let pending: Promise<unknown> = Promise.resolve();
  handlers.get("notificationclick")!({
    notification: { close: () => {}, data: { timerId: "rest123" } },
    waitUntil: (value: Promise<unknown>) => {
      pending = value;
    },
  });
  await pending;
  return opened;
}
test("notification tap focuses and messages an existing workout without reloading edits", async () => {
  const messages: unknown[] = [],
    navigated: string[] = [];
  let focused = 0;
  const opened = await tap([
    {
      url: "https://gym.test/workout",
      postMessage: (v, ports) => {
        messages.push(structuredClone(v));
        ports?.[0]?.postMessage({ received: true });
      },
      navigate: async (v) => {
        navigated.push(v);
      },
      focus: async () => {
        focused++;
      },
    },
  ]);
  assert.deepEqual(messages, [
    { type: "REST_NOTIFICATION_CLICK", timerId: "rest123" },
  ]);
  assert.equal(navigated.length, 0);
  assert.equal(opened.length, 0);
  assert.equal(focused, 1);
});
test("notification tap navigates another app page or opens a workout when closed", async () => {
  const navigated: string[] = [];
  await tap([
    {
      url: "https://gym.test/profile",
      postMessage: () => {},
      navigate: async (v) => {
        navigated.push(v);
      },
      focus: async () => {},
    },
  ]);
  assert.deepEqual(navigated, ["https://gym.test/workout?rest=rest123"]);
  assert.deepEqual(await tap([]), ["https://gym.test/workout?rest=rest123"]);
});
test("a loading workout without a receiver falls back to the notification URL", async () => {
  const navigated: string[] = [];
  await tap([
    {
      url: "https://gym.test/workout",
      postMessage: () => {},
      navigate: async (v) => {
        navigated.push(v);
      },
      focus: async () => {},
    },
  ]);
  assert.deepEqual(navigated, ["https://gym.test/workout?rest=rest123"]);
});
