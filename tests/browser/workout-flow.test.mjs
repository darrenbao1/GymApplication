import { test } from "node:test";
import { containerSuite } from "../helpers/container-suite.mjs";
import { runBrowserTests } from "./workout-flow.mjs";

containerSuite("Workout browser journey", (env) => {
  test("completes the user journey in a real browser", async () => {
    const user = env.seedUser("Workout browser journey");
    await runBrowserTests({
      base: env.base,
      origin: env.origin,
      cookie: user.cookie,
      api: env.api,
      sql: env.sql,
      userId: user.id,
    });
  });
});
