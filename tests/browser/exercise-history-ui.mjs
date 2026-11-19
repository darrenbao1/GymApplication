import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

export async function runExerciseHistoryBrowserTests({
  base,
  cookie,
  api,
  sql,
  userId,
}) {
  const lift = {
    key: "history-bench",
    exerciseId: "bench",
    unit: "kg",
    kind: "resistance",
    step: 2.5,
    sets: 3,
    reps: 8,
    load: 60,
    rest: 120,
  };
  const band = {
    ...lift,
    key: "history-band",
    exerciseId: "assisted",
    unit: "level",
    kind: "assistance",
    step: 1,
    load: 3,
  };
  let state = await api(cookie, {
    action: "save-plan",
    planId: null,
    expectedActiveId: null,
    expectedVersion: null,
    name: "Old split",
    days: [
      { type: "Upper", exercises: [lift, band] },
      { type: "Rest", exercises: [] },
    ],
    timeZone: "Asia/Singapore",
  });
  const old = state.activePlan;
  state = await api(cookie, {
    action: "save-plan",
    planId: null,
    expectedActiveId: old.id,
    expectedVersion: old.version,
    name: "Current split",
    days: [
      { type: "Upper", exercises: [lift, band] },
      { type: "Rest", exercises: [] },
    ],
    timeZone: "Asia/Singapore",
  });
  function seed(daysAgo, entries, legacy = false) {
    const id = randomUUID(),
      date = new Date(Date.now() - daysAgo * 86_400_000).toISOString();
    const exercises = entries.map((e, i) => ({
      key: `past-${i}`,
      exerciseId: legacy ? undefined : "bench",
      name: "Barbell bench press",
      unit: "kg",
      kind: "resistance",
      ...e,
    }));
    const snapshot = JSON.stringify(exercises).replaceAll("'", "''");
    sql(
      `INSERT INTO "LoggedWorkout" ("id","userId","planId","sourceDraftId","planName","dayLabel","dayType","exercises","completedAt","startedAt","durationSeconds") VALUES ('${id}','${userId}','${old.id}','${id}','Old split','Day 1','Upper','${snapshot}'::jsonb,'${date}','${date}',60)`,
    );
  }
  seed(70, [{ sets: [{ load: 60, reps: 8 }] }], true);
  seed(10, [{ sets: [{ load: 60, reps: 10 }] }]);
  seed(1, [
    { sets: [{ load: 65, reps: 6 }] },
    { sets: [{ load: 60, reps: 11 }] },
  ]);
  seed(1, [
    { unit: "lb", sets: [{ load: 100, reps: 99 }] },
    { exerciseId: "different", sets: [{ load: 100, reps: 99 }] },
    {
      exerciseId: "assisted",
      name: "Assisted pull-up",
      kind: "assistance",
      sets: [{ load: 30, reps: 20 }],
    },
  ]);
  state = await api(cookie, {
    action: "start-workout",
    planId: state.activePlan.id,
    expectedVersion: state.activePlan.version,
    dayIndex: 0,
  });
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
    const equals = cookie.indexOf("=");
    await context.addCookies([
      {
        name: cookie.slice(0, equals),
        value: cookie.slice(equals + 1),
        url: base,
        httpOnly: true,
        sameSite: "Lax",
      },
    ]);
    const page = await context.newPage(),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`${base}/workout`);
    await page.getByTestId("workout-elapsed").waitFor();
    assert.match(await page.title(), /GymTracker/);
    assert.equal(
      await page.locator(".app-topbar .brand img").getAttribute("src"),
      "/icons/gt-blue.svg",
    );
    const reps = page.getByRole("spinbutton", {
      name: "Barbell bench press set 1 reps",
      exact: true,
    });
    await reps.fill("12");
    await page
      .getByRole("button", {
        name: "Complete Barbell bench press set 1",
        exact: true,
      })
      .click();
    await page.getByTestId("rest-timer").waitFor();
    const rest = (await api(cookie)).restTimer;
    await page
      .getByRole("button", {
        name: "History for Barbell bench press",
        exact: true,
      })
      .click();
    const dialog = page.getByRole("dialog");
    await dialog
      .getByRole("tab", { name: "Last session", exact: true })
      .waitFor();
    assert.equal(
      await dialog.getByRole("row").count(),
      3,
      "Repeated lifts in a session combine into one full set list",
    );
    await dialog.getByRole("cell", { name: "65", exact: true }).waitFor();
    await dialog
      .getByRole("button", { name: "Older exercise session", exact: true })
      .click();
    assert.equal(await dialog.getByRole("row").count(), 2);
    await dialog.getByRole("cell", { name: "10", exact: true }).waitFor();
    await dialog
      .getByRole("button", { name: "Newer exercise session", exact: true })
      .click();
    await page.screenshot({
      path: ".runtime/test-results/exercise-history-last-390.png",
      fullPage: false,
    });
    await dialog.getByRole("tab", { name: "Progress", exact: true }).click();
    assert.equal(
      await dialog.getByLabel("Progress metric").inputValue(),
      "strength",
      "Strength estimate is the default",
    );
    assert.deepEqual(
      await dialog
        .getByLabel("Progress metric")
        .locator("option")
        .allTextContents(),
      ["Strength estimate", "Heaviest weight", "Total lifted"],
    );
    assert.equal(
      await dialog.getByLabel("History weight").count(),
      0,
      "No growing list of historical weights",
    );
    assert.equal(
      await dialog.getByText("Reps at a weight", { exact: true }).count(),
      0,
    );
    await dialog
      .locator(".exercise-progress-value")
      .getByText("82 kg", { exact: true })
      .waitFor();
    await dialog
      .locator(".exercise-progress-value")
      .getByText("From 60 kg × 11", { exact: true })
      .waitFor();
    assert.equal(
      await dialog.getByText("84 kg", { exact: true }).count(),
      0,
      "Current draft is not a saved estimate",
    );
    assert.equal(
      await dialog.getByTestId("history-chart-point").count(),
      3,
      "Same exercise spans old routines and legacy snapshots",
    );
    await dialog.getByLabel("Exercise history period").selectOption("30");
    assert.equal(await dialog.getByTestId("history-chart-point").count(), 2);
    await dialog.getByLabel("Exercise history period").selectOption("all");
    await dialog.getByTestId("history-chart-point").first().focus();
    await dialog.getByTestId("history-chart-point").first().press("Enter");
    await dialog
      .getByRole("table")
      .getByRole("cell", { name: "8", exact: true })
      .waitFor();
    await dialog
      .locator(".exercise-progress-value")
      .getByText("76 kg", { exact: true })
      .waitFor();
    for (const [width, height] of [
      [320, 640],
      [390, 844],
      [1280, 900],
    ]) {
      await page.setViewportSize({ width, height });
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      assert(
        await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        `History sheet fits ${width}`,
      );
      const box = await dialog.boundingBox();
      assert(
        Math.abs(box.x + box.width / 2 - width / 2) < 2,
        `History is horizontally centred at ${width}`,
      );
      assert(
        Math.abs(box.y + box.height / 2 - height / 2) < 2,
        `History is vertically centred at ${width}`,
      );
      assert(
        box.y >= 12 && box.y + box.height <= height - 12,
        `History has viewport space at ${width}`,
      );
      const tabs = dialog.getByRole("tablist"),
        before = await tabs.boundingBox();
      await dialog.locator(".modal-body").evaluate((el) => {
        el.scrollTop = el.scrollHeight;
      });
      assert.equal(
        (await tabs.boundingBox()).y,
        before.y,
        "Tabs stay visible while history scrolls",
      );
      assert(
        await dialog.evaluate((el) => el.scrollHeight <= el.clientHeight + 1),
        "Only the history body scrolls",
      );
      await dialog.locator(".modal-body").evaluate((el) => {
        el.scrollTop = 0;
      });
      await page.screenshot({
        path: `.runtime/test-results/exercise-history-progress-${width}.png`,
        fullPage: false,
      });
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await dialog.getByLabel("Progress metric").selectOption("volume");
    await dialog.getByTestId("history-chart-point").last().click();
    await dialog
      .locator(".exercise-progress-value")
      .getByText("1050 kg · reps", { exact: true })
      .waitFor();
    assert.equal(await dialog.getByTestId("history-chart-point").count(), 3);
    assert.equal(
      await dialog.getByRole("row").count(),
      3,
      "Volume keeps all contributing sets visible",
    );
    await dialog.locator(".modal-body").evaluate((el) => {
      el.scrollTop = 0;
    });
    await page.screenshot({
      path: ".runtime/test-results/exercise-history-volume-390.png",
      fullPage: false,
    });
    await dialog.getByLabel("Progress metric").selectOption("load");
    await dialog
      .locator(".exercise-progress-value")
      .getByText("65 kg × 6", { exact: true })
      .waitFor();
    await dialog
      .locator(".exercise-progress-value")
      .getByText("65 kg", { exact: true })
      .waitFor();
    await dialog.getByRole("button", { name: "Close", exact: true }).click();
    assert.equal(await reps.inputValue(), "12");
    assert.equal(
      (await api(cookie)).restTimer.id,
      rest.id,
      "History leaves the rest timer intact",
    );
    await page
      .getByRole("button", {
        name: "History for Assisted pull-up",
        exact: true,
      })
      .click();
    await dialog
      .getByRole("heading", { name: "No history yet", exact: true })
      .waitFor();
    await dialog.getByRole("button", { name: "Close", exact: true }).click();
    seed(2, [
      {
        exerciseId: "assisted",
        name: "Assisted pull-up",
        unit: "level",
        kind: "assistance",
        sets: [{ load: 3, reps: 10 }],
      },
    ]);
    await page.reload();
    await page
      .getByRole("button", {
        name: "History for Assisted pull-up",
        exact: true,
      })
      .click();
    await dialog.getByRole("tab", { name: "Progress", exact: true }).click();
    assert.equal(
      await dialog.getByLabel("Progress metric").inputValue(),
      "load",
    );
    assert.deepEqual(
      await dialog
        .getByLabel("Progress metric")
        .locator("option")
        .allTextContents(),
      ["Least assistance"],
    );
    await dialog
      .locator(".exercise-progress-value")
      .getByText("Level 3 × 10", { exact: true })
      .waitFor();
    await dialog.getByRole("button", { name: "Close", exact: true }).click();
    await page
      .getByRole("button", { name: "Finish workout", exact: true })
      .click();
    await page
      .getByRole("dialog")
      .getByText("Rep best", { exact: true })
      .waitFor();
    const saved = (await api(cookie)).workouts.find(
      (w) => w.sourceDraftId === state.draft.id,
    );
    assert.equal(
      saved.exercises[0].exerciseId,
      "bench",
      "New logs persist exercise identity",
    );
    assert.equal(errors.length, 0, errors.join("\n"));
    console.log(
      "PASS: exercise history, legacy/archived routines, unit/identity separation, actual sets, records, strength/load/volume metrics, assisted fallback, chart ranges/keyboard selection, preserved draft/rest, GT branding and mobile sheet layout.",
    );
  } finally {
    await browser.close();
  }
}
