import assert from "node:assert/strict";
import { test } from "node:test";
import { containerSuite } from "../helpers/container-suite.mjs";

containerSuite("Profile and exercise privacy", (env) => {
  test("validates request bodies and isolates profiles and custom exercises", async () => {
    const { base, origin, api, seedUser } = env;
    const a = seedUser("API Test A"),
      b = seedUser("API Test B");
    let data = await api(a.cookie);
    assert.equal(
      data.user.id,
      a.id,
      "Signed test session authenticates the right account",
    );
    assert.equal(data.activePlan, null);
    assert.deepEqual(data.workouts, []);
    assert.deepEqual(data.archivedPlans, []);
    assert.deepEqual(data.profile, { unit: "kg", step: 2.5, goal: "muscle" });

    const forbidden = await fetch(`${base}/api/training`, {
      method: "POST",
      headers: {
        Cookie: a.cookie,
        "Content-Type": "application/json",
        Origin: "https://untrusted.example",
      },
      body: JSON.stringify({ action: "save-profile", profile: data.profile }),
    });
    assert.equal(
      forbidden.status,
      403,
      "Training writes require the trusted origin",
    );
    const missingOrigin = await fetch(`${base}/api/training`, {
      method: "POST",
      headers: { Cookie: a.cookie, "Content-Type": "application/json" },
      body: "{}",
    });
    assert.equal(missingOrigin.status, 403);
    const invalidJson = await fetch(`${base}/api/training`, {
      method: "POST",
      headers: {
        Cookie: a.cookie,
        "Content-Type": "application/json",
        Origin: origin,
      },
      body: "{",
    });
    assert.equal(invalidJson.status, 400);
    const wrongType = await fetch(`${base}/api/training`, {
      method: "POST",
      headers: {
        Cookie: a.cookie,
        "Content-Type": "text/plain",
        Origin: origin,
      },
      body: "{}",
    });
    assert.equal(wrongType.status, 415);
    const tooLarge = await fetch(`${base}/api/training`, {
      method: "POST",
      headers: {
        Cookie: a.cookie,
        "Content-Type": "application/json",
        Origin: origin,
      },
      body: JSON.stringify({ padding: "x".repeat(270_000) }),
    });
    assert.equal(tooLarge.status, 413);
    await api(
      a.cookie,
      {
        action: "save-profile",
        profile: { unit: "kg", step: -1, goal: "muscle" },
      },
      400,
    );
    data = await api(a.cookie, {
      action: "save-profile",
      profile: { unit: "lb", step: 1.25, goal: "strength" },
    });
    assert.deepEqual(data.profile, {
      unit: "lb",
      step: 1.25,
      goal: "strength",
    });
    data = await api(a.cookie, {
      action: "create-exercise",
      name: "Private test fly",
    });
    const custom = data.exercises.find(
      (e) => e.custom && e.name === "Private test fly",
    );
    assert.ok(custom);
    assert.ok(
      !(await api(b.cookie)).exercises.some((e) => e.id === custom.id),
      "Private exercises never leak to another account",
    );
    await api(
      a.cookie,
      { action: "create-exercise", name: "private TEST fly" },
      409,
    );
  });
});
