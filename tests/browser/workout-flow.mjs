import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";

// This suite receives a session seeded into the disposable test database by the
// test environment. There is no corresponding login bypass in the application.
export async function runBrowserTests({ base, cookie, origin }) {
  const browser = await chromium.launch({
    channel:
      process.env.PLAYWRIGHT_CHANNEL ||
      (process.platform === "win32" ? "msedge" : undefined),
    headless: true,
  });
  const errors = [];
  await mkdir(".runtime/test-results", { recursive: true });
  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1050 },
      reducedMotion: "reduce",
    });
    assert.equal(
      base,
      origin,
      "The browser URL must match the app's auth origin",
    );
    const separator = cookie.indexOf("=");
    await context.addCookies([
      {
        name: cookie.slice(0, separator),
        value: cookie.slice(separator + 1),
        url: base,
        httpOnly: true,
        sameSite: "Lax",
      },
    ]);
    await context.addCookies([
      {
        name: "socialgym_setup",
        value: encodeURIComponent(
          JSON.stringify({ unit: "kg", step: 2.5, goal: "strength" }),
        ),
        url: base,
        sameSite: "Lax",
      },
    ]);
    const page = await context.newPage();
    // Timer displays and finish requests must use the server clock even when
    // the phone is two minutes ahead. The service worker keeps its own clock.
    await page.addInitScript(() => {
      const realNow = Date.now.bind(Date);
      Date.now = () => realNow() + 120_000;
    });
    // Denied notification permission must be a normal settings state. No real
    // browser push subscription or notification is sent by this fixture.
    await page.addInitScript(() => {
      if ("Notification" in window) {
        Object.defineProperty(Notification, "permission", {
          configurable: true,
          get: () => "default",
        });
        Notification.requestPermission = async () => "denied";
      }
    });
    page.on("pageerror", (error) => errors.push(error.message));
    const nav = (name) =>
      page.locator(".desktop-nav").getByRole("button", { name, exact: true });
    async function checkModalPosition() {
      const dialog = page.getByRole("dialog");
      await dialog.waitFor();
      const box = await dialog.boundingBox();
      const viewport = page.viewportSize();
      assert(box && viewport);
      assert(
        Math.abs(box.x + box.width / 2 - viewport.width / 2) <= 2,
        "Modal is horizontally centered",
      );
      assert(
        Math.abs(box.y + box.height / 2 - viewport.height / 2) <= 2,
        "Modal is vertically centered",
      );
      assert(
        box.x >= 0 &&
          box.y >= 0 &&
          box.x + box.width <= viewport.width &&
          box.y + box.height <= viewport.height,
        "Modal fits the viewport",
      );
    }
    async function reviewRoutine() {
      for (let i = 0; i < 31; i++) {
        const review = page.getByRole("button", {
          name: "Review",
          exact: true,
        });
        if (await review.count()) {
          await review.click();
          return;
        }
        await page.getByRole("button", { name: "Next", exact: true }).click();
      }
      assert.fail("Wizard must reach review");
    }
    let checkedCancel = false;
    async function addLift(query, name) {
      const before = await page.locator(".builder-lift").count();
      await page
        .getByRole("button", { name: "Add exercise", exact: true })
        .click();
      await page.getByLabel("Search lifts").fill(query);
      await page
        .getByRole("dialog")
        .getByRole("button", { name: new RegExp(`^${name}`) })
        .click();
      if (!checkedCancel) {
        checkedCancel = true;
        await page
          .getByRole("dialog")
          .getByRole("button", { name: "Cancel", exact: true })
          .click();
        assert.equal(
          await page.locator(".builder-lift").count(),
          before,
          "Cancelling settings does not add a lift",
        );
        await page
          .getByRole("button", { name: "Add exercise", exact: true })
          .click();
        await page.getByLabel("Search lifts").fill(query);
        await page
          .getByRole("dialog")
          .getByRole("button", { name: new RegExp(`^${name}`) })
          .click();
      }
    }
    async function settings(name, load, kind = "resistance") {
      await page
        .getByRole("dialog")
        .getByRole("heading", { name, exact: true })
        .waitFor();
      await checkModalPosition();
      const add = page
        .getByRole("dialog")
        .getByRole("button", { name: "Add", exact: true });
      for (const label of ["Weight step", "Sets", "Reps", "Start weight"])
        assert.equal(
          await page.getByLabel(label, { exact: true }).inputValue(),
          "",
          `${label} starts blank`,
        );
      assert.equal(
        await page.getByLabel("Rest, seconds", { exact: true }).inputValue(),
        "120",
      );
      assert(await add.isDisabled(), "Blank fields disable Add");
      if (name === "Barbell bench press") {
        await page.setViewportSize({ width: 390, height: 844 });
        await checkModalPosition();
        await page.screenshot({
          path: ".runtime/test-results/add-lift-blank-390.png",
          fullPage: false,
        });
        await page.setViewportSize({ width: 1440, height: 1050 });
      }
      for (const label of ["Sets", "Reps", "Rest, seconds"])
        assert.equal(
          await page
            .getByLabel(label, { exact: true })
            .getAttribute("inputmode"),
          "numeric",
        );
      for (const label of ["Weight step", "Start weight"])
        assert.equal(
          await page
            .getByLabel(label, { exact: true })
            .getAttribute("inputmode"),
          "decimal",
        );
      const entries = {
        "Weight step": "2.5",
        Sets: "3",
        Reps: "8",
        "Start weight": String(load),
        "Rest, seconds": "120",
      };
      for (const [label, value] of Object.entries(entries))
        await page.getByLabel(label, { exact: true }).fill(value);
      for (const [label, value] of Object.entries(entries)) {
        await page.getByLabel(label, { exact: true }).fill("");
        assert(await add.isDisabled(), `${label} is required`);
        await page.getByLabel(label, { exact: true }).fill(value);
      }
      for (const label of ["Sets", "Reps", "Rest, seconds"]) {
        await page.getByLabel(label, { exact: true }).fill("1.5");
        assert(await add.isDisabled(), `${label} rejects decimals`);
        await page.getByLabel(label, { exact: true }).fill(entries[label]);
      }
      await page.getByLabel("Weight type", { exact: true }).selectOption(kind);
      assert(await add.isEnabled());
      await add.click();
    }
    await page.goto(`${base}/plan`);
    await page
      .getByRole("heading", { name: "No plan yet", exact: true })
      .waitFor();
    const manifestUrl = await page
      .locator('link[rel="manifest"]')
      .getAttribute("href");
    assert(manifestUrl, "App exposes its PWA manifest");
    const manifestResponse = await context.request.get(
      new URL(manifestUrl, base).href,
    );
    assert.equal(manifestResponse.status(), 200);
    const manifest = await manifestResponse.json();
    assert.equal(manifest.name, "GymTracker");
    assert.equal(manifest.display, "standalone");
    assert.equal(manifest.start_url, "/workout");
    assert(manifest.icons.some((icon) => icon.sizes === "192x192"));
    assert(
      manifest.icons.every((icon) => icon.src.includes("gt-blue-")),
      "Install icons use new blue asset URLs",
    );
    assert(manifest.icons.some((icon) => icon.sizes === "512x512"));
    for (const icon of manifest.icons) {
      const response = await context.request.get(new URL(icon.src, base).href);
      assert.equal(response.status(), 200, `PWA icon exists: ${icon.src}`);
      assert.match(response.headers()["content-type"], /^image\//);
    }
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.waitForFunction(
      () => navigator.serviceWorker.controller !== null,
    );
    assert.equal(
      (await (await context.request.get(`${base}/api/training`)).json()).profile
        .goal,
      "strength",
      "Pre-login setup initializes a new profile",
    );
    await page
      .getByRole("button", { name: "Create plan", exact: true })
      .click();
    await page.getByLabel("Plan name", { exact: true }).fill("Weekly A");
    assert.equal(
      await page.getByLabel("Days", { exact: true }).inputValue(),
      "7",
    );
    assert.equal(
      await page.getByLabel("Day type", { exact: true }).count(),
      0,
      "First step only asks for routine details",
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({
      path: ".runtime/test-results/routine-wizard-setup.png",
      fullPage: true,
    });
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await page.getByLabel("Day type", { exact: true }).selectOption("Upper");
    await page.getByRole("button", { name: "Back", exact: true }).click();
    assert.equal(
      await page.getByLabel("Plan name", { exact: true }).inputValue(),
      "Weekly A",
    );
    await page.getByLabel("Days", { exact: true }).fill("8");
    await page.getByRole("button", { name: "Next", exact: true }).click();
    assert.equal(
      await page.getByLabel("Day type", { exact: true }).inputValue(),
      "Upper",
      "Changing duration keeps the first day",
    );
    for (let i = 0; i < 7; i++)
      await page.getByRole("button", { name: "Next", exact: true }).click();
    await page.getByLabel("Day type", { exact: true }).selectOption("Lower");
    await page.getByRole("button", { name: "Routine", exact: true }).click();
    await page.getByLabel("Days", { exact: true }).fill("7");
    await page.getByLabel("Days", { exact: true }).blur();
    await page.getByLabel("Days", { exact: true }).fill("8");
    await page.getByRole("button", { name: "Next", exact: true }).click();
    assert.equal(
      await page.getByLabel("Day type", { exact: true }).inputValue(),
      "Rest",
      "Selected day clamps when duration shrinks",
    );
    await page.getByRole("button", { name: "Next", exact: true }).click();
    assert.equal(
      await page.getByLabel("Day type", { exact: true }).inputValue(),
      "Lower",
      "Temporarily hidden days retain their details",
    );
    await page.getByRole("button", { name: "Routine", exact: true }).click();
    await page.getByLabel("Days", { exact: true }).fill("7");
    await page.getByRole("button", { name: "Next", exact: true }).click();
    for (let i = 0; i < 6; i++)
      await page.getByRole("button", { name: "Back", exact: true }).click();
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        `Wizard fits ${width}`,
      );
      await page.screenshot({
        path: `.runtime/test-results/routine-wizard-day-${width}.png`,
        fullPage: true,
      });
    }
    await page.setViewportSize({ width: 1440, height: 1050 });
    await page.getByLabel("Day type", { exact: true }).selectOption("Upper");
    await addLift("bench press", "Barbell bench press");
    await settings("Barbell bench press", 55);
    await addLift("assisted pull", "Assisted pull-up");
    await settings("Assisted pull-up", 30, "assistance");
    const exerciseNames = () =>
      page.locator(".builder-lift strong").allTextContents();
    const originalOrder = ["Barbell bench press", "Assisted pull-up"];
    const reversed = [...originalOrder].reverse();
    await page.setViewportSize({ width: 320, height: 844 });
    const moveUp = page.getByRole("button", {
      name: "Move Assisted pull-up up",
    });
    await moveUp.click();
    assert.deepEqual(await exerciseNames(), reversed);
    assert(await moveUp.isDisabled());
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.setViewportSize({ width: 1440, height: 1050 });
    await reviewRoutine();
    await page.getByRole("button", { name: "Use plan", exact: true }).click();
    await page
      .getByRole("heading", { name: "Weekly A", exact: true })
      .waitFor();
    await page.goto(`${base}/plan/edit?day=0`);
    const grip = page.getByRole("button", { name: /Drag Assisted pull-up/ });
    await grip.waitFor();
    assert.deepEqual(await exerciseNames(), reversed);
    await grip.press("ArrowDown");
    assert.deepEqual(await exerciseNames(), originalOrder);
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await page
      .getByRole("heading", { name: "Weekly A", exact: true })
      .waitFor();
    await page.goto(`${base}/plan/edit?day=0`);
    await grip.waitFor();
    assert.deepEqual(
      await exerciseNames(),
      reversed,
      "Cancel leaves saved order intact",
    );
    const target = page.getByRole("button", {
      name: /Drag Barbell bench press/,
    });
    await grip.hover();
    const destination = await target.boundingBox();
    await page.mouse.down();
    await page.mouse.move(destination.x + 20, destination.y + 22, {
      steps: 12,
    });
    await page.mouse.up();
    // The pointer sensor suppresses the synthetic click after a drop for 50 ms.
    await page.waitForTimeout(60);
    await page
      .getByText("Moved Assisted pull-up to position 2 of 2.", { exact: true })
      .waitFor();
    assert.deepEqual(await exerciseNames(), originalOrder);
    await page.getByRole("button", { name: "Save plan", exact: true }).click();
    await page
      .getByRole("heading", { name: "Weekly A", exact: true })
      .waitFor();
    await page.reload();
    await page
      .getByRole("heading", { name: "Weekly A", exact: true })
      .waitFor();
    await page
      .getByTestId("routine-day-0")
      .getByRole("button", { expanded: false })
      .first()
      .click();
    await page
      .getByRole("button", { name: "More assistance", exact: true })
      .click();
    await page.getByText("32.5 kg", { exact: true }).waitFor();
    await page
      .getByRole("button", { name: "Less assistance", exact: true })
      .click();
    await page.getByText("30 kg", { exact: true }).waitFor();
    await page.screenshot({
      path: ".runtime/test-results/plan-desktop.png",
      fullPage: true,
    });
    await page
      .getByRole("button", { name: "Start Monday Upper", exact: true })
      .click();
    await page.getByTestId("workout-elapsed").waitFor();
    await page.waitForFunction(() =>
      /^0:\d{2}$/.test(
        document
          .querySelector('[data-testid="workout-elapsed"]')
          ?.textContent?.trim() || "",
      ),
    );
    assert.deepEqual(
      await page.locator(".log-card h3").allTextContents(),
      originalOrder,
      "New workout follows the saved edit",
    );
    const draftWriteErrors = [];
    page.on("response", (response) => {
      if (
        response.status() >= 400 &&
        response.url() === `${base}/api/training` &&
        response.request().postDataJSON()?.action === "save-draft"
      ) {
        draftWriteErrors.push(response.status());
      }
    });
    let holdFirstSave = true;
    let releaseFirstSave;
    const firstSaveGate = new Promise((resolve) => {
      releaseFirstSave = resolve;
    });
    await page.route("**/api/training", async (route) => {
      if (route.request().postDataJSON()?.action === "save-draft") {
        if (holdFirstSave) {
          holdFirstSave = false;
          await firstSaveGate;
        }
        await new Promise((resolve) => setTimeout(resolve, 120));
      }
      await route.continue();
    });
    // A completion queued behind a weight save must disappear when the same
    // set is unchecked before that earlier save returns. This used to send a
    // stale completed event with done:false and leave every queued edit unsaved.
    const firstSaveRequest = page.waitForRequest(
      (request) =>
        request.url() === `${base}/api/training` &&
        request.postDataJSON()?.action === "save-draft",
    );
    await page
      .getByRole("button", {
        name: "Increase Barbell bench press set 2 weight",
        exact: true,
      })
      .click();
    await firstSaveRequest;
    try {
      await page
        .getByRole("button", {
          name: "Complete Assisted pull-up set 2",
          exact: true,
        })
        .click();
      await page
        .getByRole("button", {
          name: "Unmark Assisted pull-up set 2",
          exact: true,
        })
        .click();
    } finally {
      releaseFirstSave();
    }
    await nav("Plan").click();
    await page
      .getByRole("heading", { name: "Weekly A", exact: true })
      .waitFor();
    await page
      .getByTestId("routine-day-0")
      .getByRole("button", { expanded: false })
      .first()
      .click();
    await page
      .getByRole("button", { name: "Resume workout", exact: true })
      .click();
    await page.getByText("Draft saved", { exact: true }).waitFor();
    assert.equal(
      await page
        .getByRole("spinbutton", {
          name: "Barbell bench press set 2 weight in kg",
          exact: true,
        })
        .inputValue(),
      "57.5",
    );
    assert.equal(
      await page
        .getByRole("button", {
          name: "Complete Assisted pull-up set 2",
          exact: true,
        })
        .getAttribute("aria-pressed"),
      "false",
    );
    const toggledDraft = await (
      await context.request.get(`${base}/api/training`)
    ).json();
    assert.equal(toggledDraft.draft.exercises[1].sets[1].done, false);
    assert.equal(
      toggledDraft.restTimer,
      null,
      "An undone queued set does not start rest",
    );
    assert.deepEqual(
      draftWriteErrors,
      [],
      "Rapid check/uncheck never rejects a queued save",
    );
    await page
      .getByRole("button", {
        name: "Increase Barbell bench press set 1 weight",
        exact: true,
      })
      .click();
    const reps = page.getByRole("spinbutton", {
      name: "Barbell bench press set 1 reps",
      exact: true,
    });
    await page
      .getByRole("button", {
        name: "Increase Barbell bench press set 1 reps",
        exact: true,
      })
      .click();
    await page
      .getByRole("button", {
        name: "Increase Barbell bench press set 1 reps",
        exact: true,
      })
      .click();
    assert.equal(
      await reps.inputValue(),
      "10",
      "Reps can exceed the planned target by whole steps",
    );
    await nav("Plan").click();
    await page
      .getByRole("button", { name: "Resume workout", exact: true })
      .click();
    await page.getByTestId("workout-elapsed").waitFor();
    await page.reload();
    assert.equal(
      await reps.inputValue(),
      "10",
      "Rep stepper changes persist after reload",
    );
    await reps.fill("1");
    assert(
      await page
        .getByRole("button", {
          name: "Decrease Barbell bench press set 1 reps",
          exact: true,
        })
        .isDisabled(),
    );
    await reps.fill("999");
    assert(
      await page
        .getByRole("button", {
          name: "Increase Barbell bench press set 1 reps",
          exact: true,
        })
        .isDisabled(),
    );
    await reps.fill("9");
    await page
      .getByRole("button", {
        name: "Complete Barbell bench press set 1",
        exact: true,
      })
      .click();
    await page
      .getByRole("button", {
        name: "Decrease Assisted pull-up set 1 weight",
        exact: true,
      })
      .click();
    await page
      .getByRole("button", {
        name: "Complete Assisted pull-up set 1",
        exact: true,
      })
      .click();
    await page.getByTestId("rest-timer").waitFor();
    // Navigation must wait for queued edits, including edits made during a save.
    await nav("Plan").click();
    await page
      .getByRole("heading", { name: "Weekly A", exact: true })
      .waitFor();
    await page
      .getByTestId("routine-day-0")
      .getByRole("button", { expanded: false })
      .first()
      .click();
    await page
      .getByRole("button", { name: "Resume workout", exact: true })
      .click();
    await page.getByText("Draft saved", { exact: true }).waitFor();
    await page.reload();
    await page.getByTestId("workout-elapsed").waitFor();
    await page.getByTestId("rest-timer").waitFor();
    const savedRest = (
      await (await context.request.get(`${base}/api/training`)).json()
    ).restTimer;
    assert(savedRest, "Rest survives navigation and reload");
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
      const island = await page.getByTestId("rest-timer").boundingBox();
      assert(
        island && island.height <= 48,
        "Collapsed rest island stays small",
      );
      assert(
        island.y >= 54 && island.y <= 70,
        "Rest island docks below the top navigation while scrolling",
      );
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        "Island fits narrow phones",
      );
      await page.screenshot({
        path: `.runtime/test-results/rest-island-${width}.png`,
        fullPage: false,
      });
    }
    await page.setViewportSize({ width: 1440, height: 1050 });
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({
      path: ".runtime/test-results/workout-rest-desktop.png",
      fullPage: true,
    });
    await page
      .getByRole("button", { name: "Rest timer controls", exact: true })
      .click();
    assert.equal(
      await page
        .getByRole("button", { name: "Rest timer controls", exact: true })
        .getAttribute("aria-expanded"),
      "true",
    );
    await page.getByRole("button", { name: "+30s", exact: true }).click();
    await page.waitForFunction(
      async ({ base, prior }) => {
        const data = await (await fetch(`${base}/api/training`)).json();
        return data.restTimer && data.restTimer.id !== prior;
      },
      { base, prior: savedRest.id },
    );
    const extendedRest = (
      await (await context.request.get(`${base}/api/training`)).json()
    ).restTimer;
    assert.equal(
      Date.parse(extendedRest.endsAt) - Date.parse(savedRest.endsAt),
      30_000,
      "Rest extension adds thirty seconds",
    );
    await page
      .getByRole("button", { name: "Rest timer controls", exact: true })
      .click();
    await page.keyboard.press("Escape");
    assert.equal(
      await page
        .getByRole("button", { name: "Rest timer controls", exact: true })
        .getAttribute("aria-expanded"),
      "false",
    );
    await page
      .getByRole("button", { name: "Rest timer controls", exact: true })
      .click();
    await page.getByRole("button", { name: "Skip rest", exact: true }).click();
    await page.getByTestId("rest-timer").waitFor({ state: "hidden" });
    assert.equal(
      await page
        .getByRole("spinbutton", {
          name: "Barbell bench press set 1 weight in kg",
          exact: true,
        })
        .inputValue(),
      "57.5",
    );
    assert.equal(
      await page
        .getByRole("spinbutton", {
          name: "Barbell bench press set 1 reps",
          exact: true,
        })
        .inputValue(),
      "9",
    );
    assert.equal(
      await page
        .getByRole("spinbutton", {
          name: "Assisted pull-up set 1 weight in kg",
          exact: true,
        })
        .inputValue(),
      "27.5",
    );
    await page
      .getByRole("button", { name: "Finish workout", exact: true })
      .click();
    await page
      .getByRole("heading", { name: "Workout saved", exact: true })
      .waitFor();
    await page.getByRole("dialog").getByTestId("workout-duration").waitFor();
    await checkModalPosition();
    await page
      .getByRole("button", { name: "View history", exact: true })
      .click();
    await page
      .getByRole("button", { name: "View Upper workout", exact: true })
      .click();
    await page
      .getByRole("dialog")
      .getByText("1. 57.5 kg × 9", { exact: true })
      .waitFor();
    await page
      .getByRole("dialog")
      .getByText("1. 27.5 kg assistance × 8", { exact: true })
      .waitFor();
    await page.getByRole("dialog").getByTestId("workout-duration").waitFor();
    await page.getByRole("button", { name: "Close", exact: true }).click();

    // Change only future pull-ups to band levels; existing kg logs stay intact.
    await nav("Plan").click();
    await page
      .getByTestId("routine-day-0")
      .getByRole("button", { expanded: false })
      .first()
      .click();
    await page
      .getByRole("button", { name: "Edit this day", exact: true })
      .click();
    await page
      .getByRole("heading", { name: "Edit plan", exact: true })
      .waitFor();
    assert.equal(
      await page.locator(".editor-day").count(),
      7,
      "Existing routine editor lists every day vertically",
    );
    await page.setViewportSize({ width: 390, height: 844 });
    const editorRows = await page.locator(".editor-day").evaluateAll((rows) =>
      rows.map((row) => ({
        top: row.getBoundingClientRect().top,
        left: row.getBoundingClientRect().left,
      })),
    );
    assert(
      editorRows.every((row, i) => i === 0 || row.top > editorRows[i - 1].top),
    );
    assert(
      editorRows.every((row) => Math.abs(row.left - editorRows[0].left) < 2),
    );
    await page.screenshot({
      path: ".runtime/test-results/routine-editor-390.png",
      fullPage: true,
    });
    await page.setViewportSize({ width: 1440, height: 1050 });
    await page
      .getByRole("button", {
        name: "Settings for Assisted pull-up",
        exact: true,
      })
      .click();
    await page.getByLabel("Unit", { exact: true }).selectOption("level");
    assert.equal(
      await page.getByLabel("Level step", { exact: true }).inputValue(),
      "",
    );
    assert.equal(
      await page
        .getByLabel("Level step", { exact: true })
        .getAttribute("inputmode"),
      "numeric",
    );
    await page.getByLabel("Level step", { exact: true }).fill("1");
    assert.equal(
      await page.getByLabel("Start level", { exact: true }).inputValue(),
      "",
    );
    assert.equal(
      await page
        .getByLabel("Start level", { exact: true })
        .getAttribute("inputmode"),
      "numeric",
    );
    await page.getByLabel("Start level", { exact: true }).fill("4");
    await page.screenshot({
      path: ".runtime/test-results/band-settings.png",
      fullPage: true,
    });
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Save", exact: true })
      .click();
    await page.getByRole("button", { name: "Save plan", exact: true }).click();
    await page
      .getByTestId("routine-day-0")
      .getByRole("button", { expanded: false })
      .first()
      .click();
    await page.getByText("Level 4", { exact: true }).waitFor();
    await page
      .getByRole("button", { name: "More assistance", exact: true })
      .click();
    await page.getByText("Level 5", { exact: true }).waitFor();
    await page
      .getByRole("button", { name: "Less assistance", exact: true })
      .click();
    await page.getByText("Level 4", { exact: true }).waitFor();
    await page
      .getByRole("button", { name: "Start Monday Upper", exact: true })
      .click();
    const bandLevel = () =>
      page.getByRole("spinbutton", {
        name: "Assisted pull-up set 1 level",
        exact: true,
      });
    await bandLevel().waitFor();
    const bandData = await (
      await context.request.get(`${base}/api/training`)
    ).json();
    const invalidLevel = await context.request.post(`${base}/api/training`, {
      headers: { Origin: origin },
      data: {
        action: "save-draft",
        draftId: bandData.draft.id,
        expectedVersion: bandData.draft.version,
        exercises: bandData.draft.exercises.map((e) => ({
          key: e.key,
          sets: e.sets.map((s) => ({
            ...s,
            load: e.unit === "level" ? 2.5 : s.load,
          })),
        })),
      },
    });
    assert.equal(
      invalidLevel.status(),
      400,
      "API rejects fractional band levels using the saved exercise unit",
    );
    await bandLevel().fill("0");
    await page
      .getByRole("button", {
        name: "Decrease Assisted pull-up set 1 level",
        exact: true,
      })
      .click();
    assert.equal(
      await bandLevel().inputValue(),
      "0",
      "Band assistance cannot go below zero",
    );
    await bandLevel().fill("4");
    await page
      .getByRole("button", {
        name: "Decrease Assisted pull-up set 1 level",
        exact: true,
      })
      .click();
    await page
      .getByRole("button", {
        name: "Complete Assisted pull-up set 1",
        exact: true,
      })
      .click();
    await nav("Plan").click();
    await page
      .getByRole("button", { name: "Resume workout", exact: true })
      .click();
    await page.getByText("Draft saved", { exact: true }).waitFor();
    await page.reload();
    assert.equal(
      await bandLevel().inputValue(),
      "3",
      "Band levels persist across reload",
    );
    await page
      .getByRole("button", { name: "Finish workout", exact: true })
      .click();
    await page
      .getByRole("button", { name: "View history", exact: true })
      .click();
    await page
      .getByRole("button", { name: "View Upper workout", exact: true })
      .first()
      .click();
    await page
      .getByRole("dialog")
      .getByText("1. Level 3 assistance × 8", { exact: true })
      .waitFor();
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await page
      .getByRole("button", { name: "View Upper workout", exact: true })
      .nth(1)
      .click();
    await page
      .getByRole("dialog")
      .getByText("1. 27.5 kg assistance × 8", { exact: true })
      .waitFor();
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await nav("Profile").click();
    await page.getByRole("heading", { name: "Timers", exact: true }).waitFor();
    await page
      .getByRole("button", { name: "Allow notifications", exact: true })
      .click();
    await page
      .getByText(
        "Notifications are blocked. Allow them in your browser or phone settings.",
        { exact: true },
      )
      .first()
      .waitFor();
    assert(
      await page
        .getByRole("button", { name: "Allow notifications", exact: true })
        .isDisabled(),
      "Denied notification permission leaves a clear disabled state",
    );
    assert(
      await page
        .getByRole("checkbox", { name: "Rest timer", exact: true })
        .isChecked(),
    );
    await page.getByRole("button", { name: "lbs", exact: true }).click();
    assert.equal(
      await page.getByRole("checkbox").count(),
      2,
      "Only Rest timer and Keep screen on are shown",
    );
    assert.equal(
      await page.getByText("Weight step", { exact: true }).count(),
      0,
    );
    assert.equal(await page.getByText("Goal", { exact: true }).count(), 0);
    await page
      .getByRole("button", { name: "Save settings", exact: true })
      .click();
    await page.getByRole("button", { name: "Saved", exact: true }).waitFor();
    await nav("Plan").click();
    await page
      .getByRole("button", { name: "Plan options", exact: true })
      .click();
    await page.getByRole("button", { name: "New plan", exact: true }).click();
    await page.getByLabel("Plan name", { exact: true }).fill("Four-day B");
    await page.getByLabel("Days", { exact: true }).fill("4");
    await page.getByLabel("Days", { exact: true }).blur();
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await page.getByLabel("Day type", { exact: true }).selectOption("custom");
    await page
      .getByLabel("Custom name", { exact: true })
      .fill("Pull technique");
    await page
      .getByRole("button", { name: "Add exercise", exact: true })
      .click();
    await page
      .getByRole("button", { name: "New exercise", exact: true })
      .click();
    await page
      .getByLabel("Exercise name", { exact: true })
      .fill("Custom supported row");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Next", exact: true })
      .click();
    await settings("Custom supported row", 0);
    await page.getByText("3 × 8 · lb · 2.5 steps", { exact: true }).waitFor();
    await reviewRoutine();
    await page.getByRole("button", { name: "Use plan", exact: true }).click();
    await page
      .getByRole("button", { name: "Use new plan", exact: true })
      .click();
    await page
      .getByRole("heading", { name: "Four-day B", exact: true })
      .waitFor();
    assert.equal(
      await page.getByText("1 active plan", { exact: true }).count(),
      1,
    );
    await page.getByRole("button", { name: /Past plans/ }).click();
    await page
      .getByRole("button", { name: "View Weekly A", exact: true })
      .click();
    await page
      .getByRole("dialog")
      .getByText("Archived · Read-only", { exact: true })
      .waitFor();
    await page
      .getByRole("dialog")
      .getByRole("heading", { name: "Monday / Upper", exact: true })
      .waitFor();
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await page.getByRole("tab", { name: /Workouts/ }).click();
    await page
      .getByRole("button", { name: "View Upper workout", exact: true })
      .first()
      .waitFor();
    await page.screenshot({
      path: ".runtime/test-results/history-desktop.png",
      fullPage: true,
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page
      .locator(".mobile-nav")
      .getByRole("button", { name: "Plan", exact: true })
      .click();
    await page.screenshot({
      path: ".runtime/test-results/plan-mobile.png",
      fullPage: true,
    });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "Phone plan fits",
    );
    await page
      .getByRole("button", { name: "Start workout", exact: true })
      .click();
    await page
      .getByRole("button", {
        name: "Increase Custom supported row set 1 weight",
        exact: true,
      })
      .click();
    await page.getByText("Draft saved", { exact: true }).waitFor();
    assert.equal(
      await page
        .getByRole("spinbutton", {
          name: "Custom supported row set 1 weight in lb",
          exact: true,
        })
        .inputValue(),
      "2.5",
    );
    await page.screenshot({
      path: ".runtime/test-results/workout-mobile.png",
      fullPage: true,
    });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "Phone logger fits",
    );
    await page.getByRole("button", { name: "Discard", exact: true }).click();
    await checkModalPosition();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Discard workout", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Start workout", exact: true })
      .waitFor();
    for (const width of [320, 360, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${base}/plan`);
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        `Plan fits ${width}`,
      );
      await page.getByRole("button", { name: "Menu", exact: true }).click();
      const menu = page.getByRole("dialog"),
        box = await menu.boundingBox();
      assert(
        box && Math.abs(box.y) < 2 && Math.abs(box.height - 900) < 2,
        "Navigation fills the viewport height",
      );
      assert(
        Math.abs(box.x + box.width - width) < 2,
        "Navigation sits at the right edge",
      );
      assert(
        Math.abs(box.width - (width <= 760 ? width : 420)) < 2,
        "Mobile menu fills the screen; desktop uses a drawer",
      );
      assert.equal(
        await menu
          .getByRole("navigation", { name: "Menu navigation" })
          .getByRole("button")
          .count(),
        4,
      );
      assert.equal(
        await menu
          .getByRole("button", { name: "Plan", exact: true })
          .getAttribute("aria-current"),
        "page",
      );
      await page.screenshot({
        path: `.runtime/test-results/menu-${width}.png`,
        fullPage: true,
      });
      await page.getByRole("button", { name: "Close", exact: true }).click();
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page
      .locator(".mobile-nav")
      .getByRole("button", { name: "Profile", exact: true })
      .click();
    assert.equal(
      await page.getByText("For new lifts.", { exact: true }).count(),
      0,
      "Profile unit preferences have no extra new-lifts caption",
    );
    await page
      .getByRole("heading", { name: "Install GymTracker", exact: true })
      .waitFor();
    await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
    await page
      .getByRole("heading", { name: "Install GymTracker", exact: true })
      .waitFor({ state: "hidden" });
    await page
      .locator(".mobile-nav")
      .getByRole("button", { name: "Plan", exact: true })
      .click();
    await page
      .getByRole("heading", { name: "Four-day B", exact: true })
      .waitFor();
    await page
      .locator(".mobile-nav")
      .getByRole("button", { name: "Profile", exact: true })
      .click();
    await page.getByRole("heading", { name: "Timers", exact: true }).waitFor();
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    );
    assert.equal(
      await page
        .getByRole("heading", { name: "Install GymTracker", exact: true })
        .count(),
      0,
      "Installation stays known across page navigation",
    );
    await page.addInitScript(() => {
      const original = window.matchMedia.bind(window);
      window.matchMedia = (query) => {
        const result = original(query);
        if (query === "(display-mode: standalone)")
          Object.defineProperty(result, "matches", { value: true });
        return result;
      };
    });
    await page.reload();
    await page.getByRole("heading", { name: "Timers", exact: true }).waitFor();
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    );
    assert.equal(
      await page
        .getByRole("heading", { name: "Install GymTracker", exact: true })
        .count(),
      0,
      "Installed PWA hides the whole install section",
    );
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await page
      .getByRole("banner")
      .getByRole("link", { name: "Log in", exact: true })
      .waitFor();
    await page.goto(`${base}/plan`);
    await page
      .getByRole("button", { name: "Continue with Google", exact: true })
      .waitFor();
    assert.equal(
      (await context.request.get(`${base}/api/training`)).status(),
      401,
    );
    const cachedUrls = await page.evaluate(async () => {
      const urls = [];
      for (const name of await caches.keys())
        for (const request of await (await caches.open(name)).keys())
          urls.push(request.url);
      return urls;
    });
    assert(
      cachedUrls.every(
        (url) =>
          !/\/(api|plan|workout|history|profile)(\/|\?|$)/.test(
            new URL(url).pathname,
          ),
      ),
      "PWA never caches private pages or APIs",
    );
    await context.setOffline(true);
    await page.goto(`${base}/offline-navigation-test`);
    assert.match(
      await page.locator("body").textContent(),
      /offline|connection/i,
      "Offline navigation has a safe fallback",
    );
    await context.setOffline(false);
    assert.deepEqual(errors, [], "No browser runtime errors");
    assert.deepEqual(
      draftWriteErrors,
      [],
      "All browser draft saves were accepted",
    );
    console.log(
      "PASS: browser PWA manifest/icons/worker/offline privacy, workout duration/rest persistence and controls, first plan, band levels, saved drafts/logs, profile defaults, immutable history, responsive modals and sign-out protection.",
    );
  } catch (error) {
    for (const context of browser.contexts())
      for (const page of context.pages())
        await page
          .screenshot({
            path: ".runtime/test-results/failure.png",
            fullPage: true,
          })
          .catch(() => {});
    throw error;
  } finally {
    await browser.close();
  }
}
