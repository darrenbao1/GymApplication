import assert from "node:assert/strict";
import { test } from "node:test";
import { containerSuite } from "../helpers/container-suite.mjs";
import { createECDH, randomBytes, randomUUID } from "node:crypto";
import { trainingFixtures } from "../helpers/training-fixtures.mjs";

containerSuite("Rest timers and push delivery", (env) => {
  test("validates subscriptions, enforces ownership and dispatches durable timers at most once", async () => {
    const { base, origin, api, seedUser, sql, docker, container, waitForApp } =
      env;
    const { assisted, newPlan } = trainingFixtures();
    const b = seedUser("Other timer user");
    const { suffix } = env;
    // Rest deadlines and Web Push jobs use only this disposable database. The
    // injected sender below verifies the real worker without contacting phones.
    const timerUser = seedUser("Timer API Test");
    const deviceId = randomUUID();
    const deviceKey = createECDH("prime256v1");
    deviceKey.generateKeys();
    const subscription = {
      endpoint: `https://fcm.googleapis.com/fcm/send/test-${suffix}`,
      keys: {
        p256dh: deviceKey.getPublicKey().toString("base64url"),
        auth: randomBytes(16).toString("base64url"),
      },
    };
    async function pushApi(cookie, command, expected = 200, headers = {}) {
      const response = await fetch(
        `${base}/api/push`,
        command === undefined
          ? { headers: { Cookie: cookie } }
          : {
              method: "POST",
              headers: {
                Cookie: cookie,
                Origin: origin,
                "Content-Type": "application/json",
                ...headers,
              },
              body: JSON.stringify(command),
            },
      );
      const result = await response.json();
      assert.equal(
        response.status,
        expected,
        `Push API: ${JSON.stringify(result.error || "unexpected status")}`,
      );
      return result;
    }
    await pushApi("", undefined, 401);
    assert.equal((await pushApi(timerUser.cookie)).available, true);
    const subscribe = { action: "subscribe", deviceId, subscription };
    await pushApi(timerUser.cookie, subscribe, 403, {
      Origin: "https://untrusted.example",
    });
    await pushApi(
      timerUser.cookie,
      {
        ...subscribe,
        subscription: {
          ...subscription,
          endpoint: "https://127.0.0.1/private",
        },
      },
      400,
    );
    await pushApi(
      timerUser.cookie,
      {
        ...subscribe,
        subscription: {
          ...subscription,
          keys: { ...subscription.keys, auth: "invalid" },
        },
      },
      400,
    );
    await pushApi(timerUser.cookie, subscribe);
    await pushApi(b.cookie, subscribe, 409);
    await pushApi(b.cookie, { action: "unsubscribe", deviceId }, 409);

    let timerData = await api(timerUser.cookie, {
      ...newPlan,
      name: "Timer split",
      days: [
        { type: "Pull", exercises: [{ ...assisted, sets: 2, rest: 120 }] },
      ],
    });
    async function startTimerWorkout() {
      timerData = await api(timerUser.cookie, {
        action: "start-workout",
        planId: timerData.activePlan.id,
        expectedVersion: timerData.activePlan.version,
        dayIndex: 0,
      });
    }
    async function saveTimerSets(done, completed, autoRest = true) {
      timerData = await api(timerUser.cookie, {
        action: "save-draft",
        draftId: timerData.draft.id,
        expectedVersion: timerData.draft.version,
        exercises: [
          {
            key: assisted.key,
            sets: done.map((value) => ({ load: 30, reps: 8, done: value })),
          },
        ],
        timer: {
          autoRest,
          deviceId,
          ...(completed === undefined
            ? {}
            : { completed: { key: assisted.key, setIndex: completed } }),
        },
      });
    }
    async function restStatus(cookie, id, expected = 200) {
      const response = await fetch(`${base}/api/rest/${id}`, {
        headers: { Cookie: cookie },
      });
      assert.equal(response.status, expected);
      return response.json();
    }
    function dispatchFakeWorker(mode = "success") {
      const script = `
        import pg from 'pg';
        import { dispatchDueTimers } from '/app/scripts/rest-worker.mjs';
        const pool = new pg.Pool({connectionString:process.env.DATABASE_URL});
        const calls = [];
        const send = async (subscription,payload) => { calls.push({endpoint:subscription.endpoint,payload}); ${mode === "gone" ? "throw Object.assign(new Error('Expired test subscription'),{statusCode:410});" : ""} };
        try {
          await Promise.all([dispatchDueTimers(pool,send),dispatchDueTimers(pool,send)]);
          await dispatchDueTimers(pool,send);
          console.log('WORKER_CHECK:'+JSON.stringify(calls));
        } finally { await pool.end(); }
      `;
      const output = docker(
        "exec",
        container,
        "node",
        "--input-type=module",
        "-e",
        script,
      );
      const match = output.match(/WORKER_CHECK:(\[.*\])/);
      assert(match, "Worker fixture must return its delivery attempts");
      return JSON.parse(match[1]);
    }
    await startTimerWorkout();
    await saveTimerSets([true, false], 0);
    let rest = timerData.restTimer;
    assert(rest, "Newly checked set starts a rest timer");
    assert.equal(rest.exerciseName, "Assisted pull-up");
    assert.equal(rest.deviceId, deviceId);
    assert.equal(rest.setIndex, 0);
    assert(
      Math.abs(Date.parse(rest.endsAt) - Date.now() - 120_000) < 10_000,
      "Timer uses the saved exercise rest time",
    );
    assert.equal(
      (await restStatus(timerUser.cookie, rest.id)).active,
      false,
      "Service worker cannot show a notification before the rest deadline",
    );
    assert.equal((await restStatus(b.cookie, rest.id)).active, false);
    await restStatus("", rest.id, 401);
    await api(b.cookie, { action: "ack-rest", timerId: rest.id }, 404);
    await api(b.cookie, { action: "cancel-rest", timerId: rest.id }, 404);
    const priorEnd = rest.endsAt;
    timerData = await api(timerUser.cookie, {
      action: "extend-rest",
      timerId: rest.id,
      expectedVersion: rest.version,
    });
    assert.notEqual(
      timerData.restTimer.id,
      rest.id,
      "Extension replaces the scheduled event",
    );
    assert.equal(
      Date.parse(timerData.restTimer.endsAt) - Date.parse(priorEnd),
      30_000,
    );
    assert.equal(
      (await restStatus(timerUser.cookie, rest.id)).active,
      false,
      "Extended timer cannot deliver the old deadline",
    );
    await api(
      timerUser.cookie,
      {
        action: "extend-rest",
        timerId: rest.id,
        expectedVersion: rest.version,
      },
      409,
    );
    rest = timerData.restTimer;
    await saveTimerSets([false, false]);
    assert.equal(
      timerData.restTimer,
      null,
      "Unchecking the originating set cancels rest",
    );
    sql(
      `UPDATE "RestTimer" SET "endsAt"=NOW()-INTERVAL '1 second' WHERE "id"='${rest.id}'`,
    );
    assert.deepEqual(dispatchFakeWorker(), [], "Canceled jobs never send");

    await saveTimerSets([true, false], 0);
    rest = timerData.restTimer;
    await saveTimerSets([true, false], 0);
    assert.equal(
      timerData.restTimer.id,
      rest.id,
      "Saving an already checked set never restarts its rest",
    );
    sql(
      `UPDATE "RestTimer" SET "endsAt"=NOW()-INTERVAL '10 minutes' WHERE "id"='${rest.id}'`,
    );
    assert.equal(
      (await restStatus(timerUser.cookie, rest.id)).active,
      false,
      "Very old deadlines do not reopen a stale rest alert",
    );
    assert.equal(
      (
        await (
          await fetch(`${base}/api/rest/${rest.id}?return=1`, {
            headers: { Cookie: timerUser.cookie },
          })
        ).json()
      ).target,
      null,
      "Old rest notification cannot scroll a workout",
    );
    assert.deepEqual(
      dispatchFakeWorker(),
      [],
      "Stale deadlines do not produce late notifications",
    );
    await saveTimerSets([false, false]);
    await saveTimerSets([true, false], 0);
    rest = timerData.restTimer;
    docker("restart", container);
    await waitForApp();
    timerData = await api(timerUser.cookie);
    assert.equal(
      timerData.restTimer.id,
      rest.id,
      "Rest deadline survives app process replacement",
    );
    sql(
      `UPDATE "RestTimer" SET "endsAt"=NOW()-INTERVAL '1 second' WHERE "id"='${rest.id}'`,
    );
    const returned = await fetch(`${base}/api/rest/${rest.id}?return=1`, {
      headers: { Cookie: timerUser.cookie },
    });
    assert.equal(
      (await returned.json()).target.draftId,
      timerData.draft.id,
      "Rest-return metadata points to the current owned draft",
    );
    assert.equal(
      (
        await (
          await fetch(`${base}/api/rest/${rest.id}?return=1`, {
            headers: { Cookie: b.cookie },
          })
        ).json()
      ).target,
      null,
      "Another user cannot inspect rest navigation metadata",
    );
    const sends = dispatchFakeWorker();
    assert.equal(
      (await restStatus(timerUser.cookie, rest.id)).active,
      true,
      "Due notification is valid for the owning registered device",
    );
    assert.equal(
      sends.length,
      1,
      "Concurrent workers and repeated scans send only once",
    );
    assert.equal(sends[0].payload.timerId, rest.id);
    assert.equal(sends[0].payload.exerciseName, "Assisted pull-up");
    assert.equal(sends[0].endpoint, subscription.endpoint);
    assert.deepEqual(
      dispatchFakeWorker(),
      [],
      "There are no reminder notifications",
    );
    const returnBody = { draftId: timerData.draft.id, deviceId };
    const acceptReturn = async (cookie, body = returnBody, headers = {}) => {
      const response = await fetch(`${base}/api/rest/${rest.id}`, {
        method: "POST",
        headers: {
          Cookie: cookie,
          Origin: origin,
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify(body),
      });
      return { status: response.status, ...(await response.json()) };
    };
    assert.equal((await acceptReturn(b.cookie)).target, null);
    assert.equal(
      (
        await acceptReturn(timerUser.cookie, returnBody, {
          Origin: "https://untrusted.example",
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await acceptReturn(timerUser.cookie, {
          ...returnBody,
          draftId: "wrong-draft",
        })
      ).target,
      null,
    );
    assert.equal(
      (await acceptReturn(timerUser.cookie)).target.draftId,
      timerData.draft.id,
    );
    assert.equal(
      (await acceptReturn(timerUser.cookie)).target,
      null,
      "Repeated or stale notification tap cannot scroll again",
    );
    timerData = await api(timerUser.cookie);
    assert.equal(timerData.restTimer, null);
    assert.equal((await restStatus(timerUser.cookie, rest.id)).active, false);

    await saveTimerSets([false, false]);
    await saveTimerSets([true, false], 0);
    rest = timerData.restTimer;
    sql(
      `UPDATE "RestTimer" SET "endsAt"=NOW()-INTERVAL '1 second' WHERE "id"='${rest.id}'`,
    );
    assert.equal(dispatchFakeWorker("gone").length, 1);
    assert.equal(
      sql(`SELECT count(*) FROM "PushDevice" WHERE "id"='${deviceId}'`),
      "0",
      "Expired push subscriptions are removed",
    );
    assert.deepEqual(
      dispatchFakeWorker(),
      [],
      "Failed deliveries are not repeated reminders",
    );
    await saveTimerSets([false, false]);
    await saveTimerSets([true, false], 0);
    await saveTimerSets([true, false], undefined, false);
    assert.equal(
      timerData.restTimer,
      null,
      "Disabling auto rest clears the current countdown",
    );
    await saveTimerSets([false, false]);
    await saveTimerSets([true, false], 0);
    timerData = await api(timerUser.cookie, {
      action: "cancel-rest",
      timerId: timerData.restTimer.id,
    });
    assert.equal(timerData.restTimer, null, "Skip cancels the pending alert");
    await saveTimerSets([false, false]);
    await saveTimerSets([true, false], 0);
    const finalRestId = timerData.restTimer.id;
    const timerFinishedAt = new Date().toISOString();
    timerData = await api(timerUser.cookie, {
      action: "finish-workout",
      draftId: timerData.draft.id,
      expectedVersion: timerData.draft.version,
      finishedAt: timerFinishedAt,
    });
    assert.equal(timerData.restTimer, null, "Finishing a workout cancels rest");
    assert.equal(
      (await restStatus(timerUser.cookie, finalRestId)).active,
      false,
    );
    assert(Number.isInteger(timerData.workouts[0].durationSeconds));
    await startTimerWorkout();
    await saveTimerSets([true, true], 1);
    assert.equal(
      timerData.restTimer,
      null,
      "No rest starts after the final workout set",
    );
    timerData = await api(timerUser.cookie, {
      action: "discard-draft",
      draftId: timerData.draft.id,
      expectedVersion: timerData.draft.version,
    });
    timerData = await api(timerUser.cookie, {
      ...newPlan,
      planId: timerData.activePlan.id,
      expectedActiveId: timerData.activePlan.id,
      expectedVersion: timerData.activePlan.version,
      name: "No rest",
      days: [{ type: "Pull", exercises: [{ ...assisted, sets: 2, rest: 0 }] }],
    });
    await startTimerWorkout();
    await saveTimerSets([true, false], 0);
    assert.equal(
      timerData.restTimer,
      null,
      "Zero rest does not schedule a notification",
    );
    timerData = await api(timerUser.cookie, {
      action: "discard-draft",
      draftId: timerData.draft.id,
      expectedVersion: timerData.draft.version,
    });
    assert.deepEqual(dispatchFakeWorker(), []);
    console.log(
      "PASS: workout duration, durable rest deadlines, cancellation/extension/ownership, push subscription validation, worker at-most-once delivery and expired-device cleanup.",
    );
  });
});
