import { test } from "node:test";
import { containerSuite } from "../helpers/container-suite.mjs";
import { runExerciseHistoryBrowserTests } from "./exercise-history-ui.mjs";

containerSuite("Exercise history browser journey", (env) => {
  test("completes the user journey in a real browser", async () => {
    const user = env.seedUser("Exercise history browser journey");
    await runExerciseHistoryBrowserTests({
      base: env.base,
      origin: env.origin,
      cookie: user.cookie,
      api: env.api,
      sql: env.sql,
      userId: user.id,
    });
  });
});
