import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";

// This suite receives a session seeded into the disposable test database by the
// smoke harness. There is no corresponding login bypass in the application.
export async function runBrowserTests({ base, cookie, origin }) {
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || (process.platform === "win32" ? "msedge" : undefined), headless: true });
  const errors = [];
  await mkdir(".runtime/test-results", { recursive: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1050 }, reducedMotion: "reduce" });
    assert.equal(base, origin, "The browser URL must match the app's auth origin");
    const separator = cookie.indexOf("=");
    await context.addCookies([{ name: cookie.slice(0, separator), value: cookie.slice(separator + 1), url: base, httpOnly: true, sameSite: "Lax" }]);
    await context.addCookies([{ name: "socialgym_setup", value: encodeURIComponent(JSON.stringify({ unit: "kg", step: 2.5, goal: "strength" })), url: base, sameSite: "Lax" }]);
    const page = await context.newPage();
    page.on("pageerror", error => errors.push(error.message));
    const nav = name => page.locator(".desktop-nav").getByRole("button", { name, exact: true });
    async function checkModalPosition() {
      const dialog = page.getByRole("dialog");
      await dialog.waitFor();
      const box = await dialog.boundingBox();
      const viewport = page.viewportSize();
      assert(box && viewport);
      assert(Math.abs(box.x + box.width / 2 - viewport.width / 2) <= 2, "Modal is horizontally centered");
      assert(Math.abs(box.y + box.height / 2 - viewport.height / 2) <= 2, "Modal is vertically centered");
      assert(box.x >= 0 && box.y >= 0 && box.x + box.width <= viewport.width && box.y + box.height <= viewport.height, "Modal fits the viewport");
    }
    async function addLift(query, name) {
      await page.getByRole("button", { name: "Add exercise", exact: true }).click();
      await page.getByLabel("Search lifts").fill(query);
      await page.getByRole("dialog").getByRole("button", { name: new RegExp(`^${name}`) }).click();
    }
    async function settings(name, load, kind = "resistance") {
      await page.getByRole("button", { name: `Settings for ${name}`, exact: true }).click();
      await checkModalPosition();
      await page.getByLabel("Start weight", { exact: true }).fill(String(load));
      await page.getByLabel("Weight type", { exact: true }).selectOption(kind);
      await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
    }
    await page.goto(`${base}/plan`);
    await page.getByRole("heading", { name: "No plan yet", exact: true }).waitFor();
    assert.equal((await (await context.request.get(`${base}/api/training`)).json()).profile.goal, "strength", "Pre-login setup initializes a new profile");
    await page.getByRole("button", { name: "Create plan", exact: true }).click();
    await page.getByLabel("Plan name", { exact: true }).fill("Weekly A");
    await page.getByLabel("Day type", { exact: true }).selectOption("Upper");
    await addLift("bench press", "Barbell bench press");
    await settings("Barbell bench press", 55);
    await addLift("assisted pull", "Assisted pull-up");
    await settings("Assisted pull-up", 30, "assistance");
    await page.getByRole("button", { name: "Use plan", exact: true }).click();
    await page.getByRole("heading", { name: "Weekly A", exact: true }).waitFor();
    await page.getByRole("button", { name: "More assistance", exact: true }).click();
    await page.getByText("32.5 kg", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Less assistance", exact: true }).click();
    await page.getByText("30 kg", { exact: true }).waitFor();
    await page.screenshot({ path: ".runtime/test-results/plan-desktop.png", fullPage: true });
    await page.getByRole("button", { name: "Start workout", exact: true }).click();
    await page.route("**/api/training", async route => {
      if (route.request().postDataJSON()?.action === "save-draft") await new Promise(resolve => setTimeout(resolve, 120));
      await route.continue();
    });
    await page.getByRole("button", { name: "Increase Barbell bench press set 1 weight", exact: true }).click();
    await page.getByRole("spinbutton", { name: "Barbell bench press set 1 reps", exact: true }).fill("9");
    await page.getByRole("button", { name: "Complete Barbell bench press set 1", exact: true }).click();
    await page.getByRole("button", { name: "Decrease Assisted pull-up set 1 weight", exact: true }).click();
    await page.getByRole("button", { name: "Complete Assisted pull-up set 1", exact: true }).click();
    // Navigation must wait for queued edits, including edits made during a save.
    await nav("Plan").click();
    await page.getByRole("heading", { name: "Weekly A", exact: true }).waitFor();
    await page.getByRole("button", { name: "Resume workout", exact: true }).click();
    await page.getByText("Draft saved", { exact: true }).waitFor();
    await page.reload();
    assert.equal(await page.getByRole("spinbutton", { name: "Barbell bench press set 1 weight in kg", exact: true }).inputValue(), "57.5");
    assert.equal(await page.getByRole("spinbutton", { name: "Barbell bench press set 1 reps", exact: true }).inputValue(), "9");
    assert.equal(await page.getByRole("spinbutton", { name: "Assisted pull-up set 1 weight in kg", exact: true }).inputValue(), "27.5");
    await page.getByRole("button", { name: "Finish workout", exact: true }).click();
    await page.getByRole("heading", { name: "Workout saved", exact: true }).waitFor();
    await checkModalPosition();
    await page.getByRole("button", { name: "View history", exact: true }).click();
    await page.getByRole("button", { name: "View Upper workout", exact: true }).click();
    await page.getByRole("dialog").getByText("1. 57.5 kg × 9", { exact: true }).waitFor();
    await page.getByRole("dialog").getByText("1. 27.5 kg assistance × 8", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Close", exact: true }).click();

    // Change only future pull-ups to band levels; existing kg logs stay intact.
    await nav("Plan").click();
    await page.getByRole("button", { name: "Edit this day", exact: true }).click();
    await page.getByRole("button", { name: "Settings for Assisted pull-up", exact: true }).click();
    await page.getByLabel("Unit", { exact: true }).selectOption("level");
    assert.equal(await page.getByLabel("Level step", { exact: true }).inputValue(), "1");
    assert.equal(await page.getByLabel("Start level", { exact: true }).inputValue(), "0");
    await page.getByLabel("Start level", { exact: true }).fill("4");
    await page.screenshot({ path: ".runtime/test-results/band-settings.png", fullPage: true });
    await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
    await page.getByRole("button", { name: "Save plan", exact: true }).click();
    await page.getByText("Level 4", { exact: true }).waitFor();
    await page.getByRole("button", { name: "More assistance", exact: true }).click();
    await page.getByText("Level 5", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Less assistance", exact: true }).click();
    await page.getByText("Level 4", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Start workout", exact: true }).click();
    const bandLevel = () => page.getByRole("spinbutton", { name: "Assisted pull-up set 1 level", exact: true });
    await bandLevel().waitFor();
    const bandData = await (await context.request.get(`${base}/api/training`)).json();
    const invalidLevel = await context.request.post(`${base}/api/training`, {
      headers: { Origin: origin },
      data: { action: "save-draft", draftId: bandData.draft.id, expectedVersion: bandData.draft.version,
        exercises: bandData.draft.exercises.map(e => ({key:e.key,sets:e.sets.map(s => ({...s,load:e.unit === "level" ? 2.5 : s.load}))})) },
    });
    assert.equal(invalidLevel.status(), 400, "API rejects fractional band levels using the saved exercise unit");
    await bandLevel().fill("0");
    await page.getByRole("button", { name: "Decrease Assisted pull-up set 1 level", exact: true }).click();
    assert.equal(await bandLevel().inputValue(), "0", "Band assistance cannot go below zero");
    await bandLevel().fill("4");
    await page.getByRole("button", { name: "Decrease Assisted pull-up set 1 level", exact: true }).click();
    await page.getByRole("button", { name: "Complete Assisted pull-up set 1", exact: true }).click();
    await nav("Plan").click();
    await page.getByRole("button", { name: "Resume workout", exact: true }).click();
    await page.getByText("Draft saved", { exact: true }).waitFor();
    await page.reload();
    assert.equal(await bandLevel().inputValue(), "3", "Band levels persist across reload");
    await page.getByRole("button", { name: "Finish workout", exact: true }).click();
    await page.getByRole("button", { name: "View history", exact: true }).click();
    await page.getByRole("button", { name: "View Upper workout", exact: true }).first().click();
    await page.getByRole("dialog").getByText("1. Level 3 assistance × 8", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await page.getByRole("button", { name: "View Upper workout", exact: true }).nth(1).click();
    await page.getByRole("dialog").getByText("1. 27.5 kg assistance × 8", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await nav("Profile").click();
    await page.getByRole("button", { name: "lbs", exact: true }).click();
    await page.getByRole("button", { name: "1.25 lb", exact: true }).click();
    await page.getByRole("button", { name: "Save settings", exact: true }).click();
    await page.getByRole("button", { name: "Saved", exact: true }).waitFor();
    await nav("Plan").click();
    await page.getByRole("button", { name: "New plan", exact: true }).click();
    await page.getByLabel("Plan name", { exact: true }).fill("Four-day B");
    await page.getByLabel("Days", { exact: true }).fill("4");
    await page.getByLabel("Days", { exact: true }).blur();
    await page.getByLabel("Day type", { exact: true }).selectOption("custom");
    await page.getByLabel("Custom name", { exact: true }).fill("Pull technique");
    await page.getByRole("button", { name: "Add exercise", exact: true }).click();
    await page.getByRole("button", { name: "New exercise", exact: true }).click();
    await page.getByLabel("Exercise name", { exact: true }).fill("Custom supported row");
    await page.getByRole("button", { name: "Add lift", exact: true }).click();
    await page.getByText("3 × 8 · lb · 1.25 steps", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Use plan", exact: true }).click();
    await page.getByRole("button", { name: "Use new plan", exact: true }).click();
    await page.getByRole("heading", { name: "Four-day B", exact: true }).waitFor();
    assert.equal(await page.getByText("1 active plan", { exact: true }).count(), 1);
    await page.getByRole("button", { name: /Past plans/ }).click();
    await page.getByRole("button", { name: "View Weekly A", exact: true }).click();
    await page.getByRole("dialog").getByText("Archived · Read-only", { exact: true }).waitFor();
    await page.getByRole("dialog").getByRole("heading", { name: "Monday / Upper", exact: true }).waitFor();
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await page.getByRole("tab", { name: /Workouts/ }).click();
    await page.getByRole("button", { name: "View Upper workout", exact: true }).first().waitFor();
    await page.screenshot({ path: ".runtime/test-results/history-desktop.png", fullPage: true });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator(".mobile-nav").getByRole("button", { name: "Plan", exact: true }).click();
    await page.screenshot({ path: ".runtime/test-results/plan-mobile.png", fullPage: true });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Phone plan fits");
    await page.getByRole("button", { name: "Start workout", exact: true }).click();
    await page.getByRole("button", { name: "Increase Custom supported row set 1 weight", exact: true }).click();
    await page.getByText("Draft saved", { exact: true }).waitFor();
    assert.equal(await page.getByRole("spinbutton", { name: "Custom supported row set 1 weight in lb", exact: true }).inputValue(), "1.25");
    await page.screenshot({ path: ".runtime/test-results/workout-mobile.png", fullPage: true });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Phone logger fits");
    await page.getByRole("button", { name: "Discard", exact: true }).click();
    await checkModalPosition();
    await page.getByRole("dialog").getByRole("button", { name: "Discard workout", exact: true }).click();
    await page.getByRole("button", { name: "Start workout", exact: true }).waitFor();
    for (const width of [320, 360, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${base}/plan`);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Plan fits ${width}`);
      await page.getByRole("button", { name: "Menu", exact: true }).click();
      await checkModalPosition();
      await page.screenshot({ path: `.runtime/test-results/menu-${width}.png`, fullPage: true });
      await page.getByRole("button", { name: "Close", exact: true }).click();
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator(".mobile-nav").getByRole("button", { name: "Profile", exact: true }).click();
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await page.getByRole("link", { name: "Log in", exact: false }).waitFor();
    await page.goto(`${base}/plan`);
    await page.getByRole("button", { name: "Continue with Google", exact: true }).waitFor();
    assert.equal((await context.request.get(`${base}/api/training`)).status(), 401);
    assert.deepEqual(errors, [], "No browser runtime errors");
    console.log("PASS: browser first plan, custom lifts/day types, settings, band levels/steps, saved draft reload, lift logs, profile defaults, replacement archive, immutable kg/level history, phone/desktop layouts and sign-out protection.");
  } catch (error) {
    for (const context of browser.contexts()) for (const page of context.pages()) await page.screenshot({ path: ".runtime/test-results/failure.png", fullPage: true }).catch(() => {});
    throw error;
  } finally { await browser.close(); }
}
