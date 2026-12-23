import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { createECDH, randomBytes } from "node:crypto";

export async function runCycleBrowserTests({
  base,
  origin,
  cookie,
  api,
  sql,
  userId,
}) {
  const browser = await chromium.launch({
    channel:
      process.env.PLAYWRIGHT_CHANNEL ||
      (process.platform === "win32" ? "msedge" : undefined),
    headless: true,
  });
  try {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      timezoneId: "Asia/Singapore",
    });
    const split = cookie.indexOf("=");
    await context.addCookies([
      {
        name: cookie.slice(0, split),
        value: cookie.slice(split + 1),
        url: base,
        httpOnly: true,
        sameSite: "Lax",
      },
    ]);
    await context.addInitScript(() => {
      if ("Notification" in window) {
        Object.defineProperty(Notification, "permission", {
          configurable: true,
          get: () => "default",
        });
        Notification.requestPermission = async () => "denied";
      }
    });
    const page = await context.newPage(),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const lift = {
      key: "ui-push",
      exerciseId: "bench",
      unit: "kg",
      kind: "resistance",
      step: 2.5,
      sets: 2,
      reps: 8,
      load: 20,
      rest: 120,
    };
    await api(cookie, {
      action: "save-plan",
      planId: null,
      expectedActiveId: null,
      expectedVersion: null,
      name: "Flexible split",
      timeZone: "Asia/Singapore",
      days: [
        { type: "Push", exercises: [lift] },
        { type: "Rest", exercises: [] },
        { type: "Legs", exercises: [{ ...lift, key: "ui-leg" }] },
        { type: "Upper", exercises: [{ ...lift, key: "ui-upper" }] },
      ],
    });
    await page.goto(`${base}/plan`);
    await page.getByText("Cycle 1", { exact: true }).waitFor();
    assert.equal(await page.locator(".routine-day").count(), 4);
    assert.equal(
      await page.getByTestId("routine-day-0").getAttribute("data-next"),
      "true",
    );
    await page
      .getByTestId("routine-day-3")
      .getByRole("button", { expanded: false })
      .click();
    assert.equal(
      await page.getByTestId("routine-day-0").getAttribute("data-next"),
      "true",
      "Browsing Upper does not change the suggested Push",
    );
    await page
      .getByRole("button", { name: "Start workout", exact: true })
      .click();
    await page.getByTestId("workout-elapsed").waitFor();
    assert.equal(
      (await api(cookie)).draft.dayIndex,
      0,
      "Main Start uses the highlighted day",
    );
    await page.getByRole("button", { name: "Discard", exact: true }).click();
    await page
      .getByRole("button", { name: "Discard workout", exact: true })
      .click();
    await page
      .locator(".mobile-nav")
      .getByRole("button", { name: "Plan", exact: true })
      .click();
    await page
      .getByTestId("routine-day-3")
      .getByRole("button", { expanded: false })
      .click();
    await page
      .getByRole("button", { name: "Start Day 4 Upper", exact: true })
      .click();
    const card = page.getByTestId("next-workout");
    await page.getByTestId("workout-elapsed").waitFor();
    await page.evaluate(() => document.fonts.ready);
    assert(
      await page.evaluate(async () => {
        await document.fonts.ready;
        return [
          [document.body, "Instrument Sans Variable"],
          [document.querySelector("h1"), "Space Grotesk Variable"],
        ].every(
          ([element, family]) =>
            getComputedStyle(element).fontFamily.includes(family) &&
            [...document.fonts].some(
              (face) =>
                face.family.includes(family) && face.status === "loaded",
            ),
        );
      }),
      "Relay body and heading fonts load",
    );
    await page
      .getByRole("button", {
        name: "Complete Barbell bench press set 1",
        exact: true,
      })
      .click();
    await page.getByTestId("rest-timer").waitFor();
    let restState = await api(cookie);
    const returnId = restState.restTimer.id;
    sql(
      `UPDATE "RestTimer" SET "endsAt"=NOW()-INTERVAL '1 second' WHERE "id"='${returnId}'`,
    );
    // A notification click message must retain unsaved edits and reveal the
    // next row, with its preceding completed row visible above it.
    await page
      .getByRole("spinbutton", {
        name: "Barbell bench press set 2 weight in kg",
        exact: true,
      })
      .fill("25");
    await page.evaluate(
      (id) =>
        navigator.serviceWorker.dispatchEvent(
          new MessageEvent("message", {
            data: { type: "REST_NOTIFICATION_CLICK", timerId: id },
          }),
        ),
      returnId,
    );
    await page.locator(".next-set").waitFor();
    assert.equal(
      await page
        .getByRole("spinbutton", {
          name: "Barbell bench press set 2 weight in kg",
          exact: true,
        })
        .inputValue(),
      "25",
    );
    assert.equal(
      await page.evaluate(() => document.activeElement?.tagName),
      "INPUT",
      "Returning does not move keyboard focus",
    );
    const previous = await page
      .locator('[data-set-key="ui-upper:0"]')
      .boundingBox();
    const nextRow = await page
      .locator('[data-set-key="ui-upper:1"]')
      .boundingBox();
    assert(
      previous.y >= 54 && nextRow.y + nextRow.height < 770,
      "Previous and next set are visible above the workout controls",
    );
    await page.screenshot({
      path: ".runtime/test-results/rest-return-390.png",
      fullPage: false,
    });
    assert.equal(
      (await api(cookie)).restTimer,
      null,
      "Notification return acknowledges rest",
    );
    // A stale tap does not highlight an unrelated row or alter the draft.
    await page.reload();
    await page.getByTestId("workout-elapsed").waitFor();
    await page.evaluate(
      (id) =>
        navigator.serviceWorker.dispatchEvent(
          new MessageEvent("message", {
            data: { type: "REST_NOTIFICATION_CLICK", timerId: id },
          }),
        ),
      returnId,
    );
    assert.equal(await page.locator(".next-set").count(), 0);
    // Start another real countdown for the master-off cancellation regression.
    await page
      .getByRole("button", {
        name: "Unmark Barbell bench press set 1",
        exact: true,
      })
      .click();
    await page
      .getByRole("button", {
        name: "Complete Barbell bench press set 1",
        exact: true,
      })
      .click();
    await page.getByTestId("rest-timer").waitFor();

    await page
      .locator(".mobile-nav")
      .getByRole("button", { name: "Profile", exact: true })
      .click();
    await page.getByRole("heading", { name: "Timers", exact: true }).waitFor();
    assert.equal(await page.getByRole("checkbox").count(), 2);
    const screen = page.getByRole("checkbox", { name: /Keep screen on/ });
    const screenBefore = await screen.isChecked();
    await page
      .getByRole("checkbox", { name: "Rest timer", exact: true })
      .click();
    await page.getByTestId("rest-timer").waitFor({ state: "hidden" });
    await page.waitForFunction(
      () =>
        JSON.parse(localStorage.getItem("socialgym_timer_preferences"))
          .autoRest === false,
    );
    let prefs = await page.evaluate(() =>
      JSON.parse(localStorage.getItem("socialgym_timer_preferences")),
    );
    assert.equal(prefs.sound, false);
    assert.equal(prefs.vibrate, false);
    assert.equal(prefs.keepScreenOn, screenBefore);
    assert.equal(
      (await api(cookie)).restTimer,
      null,
      "Turning rest off cancels the server deadline",
    );
    await page
      .getByRole("checkbox", { name: "Rest timer", exact: true })
      .check();
    await page
      .getByRole("button", { name: "Allow notifications", exact: true })
      .waitFor();
    await page.waitForFunction(
      () =>
        JSON.parse(localStorage.getItem("socialgym_timer_preferences"))
          .sound === true,
    );
    prefs = await page.evaluate(() =>
      JSON.parse(localStorage.getItem("socialgym_timer_preferences")),
    );
    assert.equal(prefs.vibrate, true);
    assert.equal(prefs.keepScreenOn, screenBefore);
    await page.reload();
    assert(
      await page
        .getByRole("checkbox", { name: "Rest timer", exact: true })
        .isChecked(),
      "Master switch persists",
    );
    // Use a synthetic browser subscription and the real authenticated API.
    // No browser push service or real notification is contacted by this fixture.
    const ec = createECDH("prime256v1");
    ec.generateKeys();
    const testSubscription = {
      endpoint: `https://fcm.googleapis.com/fcm/send/profile-test-${randomBytes(12).toString("hex")}`,
      keys: {
        p256dh: ec.getPublicKey().toString("base64url"),
        auth: randomBytes(16).toString("base64url"),
      },
    };
    await page.evaluate((subscription) => {
      let current = null;
      Object.defineProperty(Notification, "permission", {
        configurable: true,
        get: () => "granted",
      });
      Notification.requestPermission = async () => "granted";
      PushManager.prototype.getSubscription = async () => current;
      PushManager.prototype.subscribe = async function (options) {
        current = {
          options: { applicationServerKey: options.applicationServerKey },
          toJSON: () => subscription,
          unsubscribe: async () => {
            current = null;
            return true;
          },
        };
        return current;
      };
    }, testSubscription);
    await page
      .getByRole("button", { name: "Allow notifications", exact: true })
      .click();
    await page
      .getByText("Notifications on. One alert when rest ends.", { exact: true })
      .waitFor();
    const deviceId = await page.evaluate(() =>
      localStorage.getItem("socialgym_device_id"),
    );
    const pushStatus = async () =>
      await (
        await context.request.get(`${base}/api/push?deviceId=${deviceId}`)
      ).json();
    assert.equal(
      (await pushStatus()).enabled,
      true,
      "Rest alerts subscribe this device",
    );
    await page
      .getByRole("checkbox", { name: "Rest timer", exact: true })
      .click();
    await page.waitForFunction(
      () =>
        JSON.parse(localStorage.getItem("socialgym_timer_preferences"))
          .autoRest === false,
    );
    // Wait for the handler's server/browser unsubscribe to finish.
    await page.waitForFunction(
      () => !document.querySelector('input[type="checkbox"]')?.disabled,
    );
    assert.equal(
      (await pushStatus()).enabled,
      false,
      "Master off removes its push subscription",
    );
    await page
      .getByRole("checkbox", { name: "Rest timer", exact: true })
      .check();
    await page
      .getByText("Notifications on. One alert when rest ends.", { exact: true })
      .waitFor();
    assert.equal(
      (await pushStatus()).enabled,
      true,
      "Master on restores already-permitted push",
    );
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      await page.screenshot({
        path: `.runtime/test-results/profile-minimal-${width}.png`,
        fullPage: true,
      });
    }
    await page
      .locator(".mobile-nav")
      .getByRole("button", { name: "Workout", exact: true })
      .click();

    await page
      .getByRole("button", { name: "Finish workout", exact: true })
      .click();
    await page
      .getByRole("heading", { name: "Workout saved", exact: true })
      .waitFor();
    await page.getByRole("button", { name: "Done", exact: true }).click();
    await card.getByRole("heading", { name: "Push", exact: true }).waitFor();
    await page
      .locator(".mobile-nav")
      .getByRole("button", { name: "Plan", exact: true })
      .click();
    await page
      .getByTestId("routine-day-3")
      .getByText("Done", { exact: true })
      .waitFor();
    assert.equal(
      await page.getByTestId("routine-day-0").getAttribute("data-next"),
      "true",
    );
    await page
      .getByTestId("routine-day-3")
      .getByRole("button", { expanded: false })
      .click();
    await page
      .getByTestId("routine-day-3")
      .getByText("1 sets logged this cycle", { exact: true })
      .waitFor();
    assert(
      await page
        .getByRole("button", { name: "Start Day 4 Upper", exact: true })
        .isDisabled(),
    );
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        `Routine fits ${width}`,
      );
      await page.screenshot({
        path: `.runtime/test-results/routine-overview-${width}.png`,
        fullPage: true,
      });
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page
      .locator(".mobile-nav")
      .getByRole("button", { name: "Workout", exact: true })
      .click();
    await card
      .getByRole("button", { name: "Skip this workout", exact: true })
      .click();
    await page.getByLabel("Reason (optional)", { exact: true }).fill("Sick");
    await page
      .getByRole("button", { name: "Skip workout", exact: true })
      .click();
    await card.getByRole("heading", { name: "Legs", exact: true }).waitFor();
    await page.reload();
    await card.getByRole("heading", { name: "Legs", exact: true }).waitFor();
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        `Cycle card fits ${width}`,
      );
      await page.getByRole("button", { name: "Change", exact: true }).click();
      await page
        .getByRole("dialog")
        .getByText("Skipped · Sick", { exact: true })
        .waitFor();
      const box = await page.getByRole("dialog").boundingBox();
      assert(
        Math.abs(box.x + box.width / 2 - width / 2) < 2,
        "Cycle picker is centered",
      );
      assert(
        await page
          .getByRole("button", { name: "Start Day 4 Upper", exact: true })
          .isDisabled(),
        "Already completed day is clearly disabled",
      );
      await page.screenshot({
        path: `.runtime/test-results/cycle-change-${width}.png`,
        fullPage: true,
      });
      await page.getByRole("button", { name: "Close", exact: true }).click();
    }
    await page.getByRole("button", { name: "Next cycle", exact: true }).click();
    await page
      .getByRole("button", { name: "Start next cycle", exact: true })
      .click();
    await page.getByText("Cycle 2 · Week 1", { exact: true }).waitFor();
    await card.getByRole("heading", { name: "Push", exact: true }).waitFor();
    await page.goto(`${base}/history`);
    await page.getByTestId("session-count").waitFor();
    assert.equal(
      await page.getByTestId("session-count").textContent(),
      "1",
      "Skipped workouts do not inflate session count",
    );
    await page.getByText("Cycles & skipped days", { exact: true }).click();
    await page.getByText(/Skipped · Sick/).waitFor();
    await page.getByText(/Skipped · Next cycle/).waitFor();
    sql(
      `UPDATE "LoggedWorkout" SET "startedAt"=NOW()-INTERVAL '40 days',"completedAt"=NOW()-INTERVAL '40 days' WHERE "userId"='${userId}'`,
    );
    await page.reload();
    for (const [range, count] of [
      ["7", "0"],
      ["30", "0"],
      ["365", "1"],
      ["all", "1"],
    ]) {
      await page
        .getByRole("combobox", { name: "Session range", exact: true })
        .selectOption(range);
      assert.equal(
        await page.getByTestId("session-count").textContent(),
        count,
      );
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({
      path: ".runtime/test-results/cycle-history-390.png",
      fullPage: true,
    });
    assert.equal(errors.length, 0, errors.join("\n"));
    assert.equal(base, origin);
    console.log(
      "PASS: cycle UI suggestions, early session, skip reason persistence, next cycle, session ranges, responsive picker and Relay fonts.",
    );
  } finally {
    await browser.close();
  }
}
