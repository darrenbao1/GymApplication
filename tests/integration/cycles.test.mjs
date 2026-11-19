import { test } from "node:test";
import { containerSuite } from "../helpers/container-suite.mjs";
import { runCycleApiTests } from "./cycles-scenario.mjs";

containerSuite("Training cycles", (env) => {
  test("handles progression, skips, ownership and concurrent updates", async () => {
    await runCycleApiTests(env);
  });
});
