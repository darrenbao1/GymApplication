import { test } from "node:test";
import { containerSuite } from "../helpers/container-suite.mjs";
import { runCycleBrowserTests } from "./cycles-ui.mjs";

containerSuite("Cycle browser journey", (env) => {
  test("completes the user journey in a real browser", async () => {
    const user = env.seedUser("Cycle browser journey");
    await runCycleBrowserTests({
      base: env.base,
      origin: env.origin,
      cookie: user.cookie,
      api: env.api,
      sql: env.sql,
      userId: user.id,
    });
  });
});
