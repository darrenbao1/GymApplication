import { before, after, afterEach, describe } from "node:test";
import { createTestEnvironment } from "./test-environment.mjs";

// Each suite owns a disposable database and app. No production stack is used.
// Tests within a suite run sequentially: restart/schema/worker checks cannot race.
export function containerSuite(name, register) {
  describe(name, { concurrency: false }, () => {
    const environment = createTestEnvironment();
    before(async () => {
      try {
        await environment.start();
      } catch (error) {
        environment.logs();
        throw error;
      }
    });
    afterEach((context) => {
      if (!context.passed) environment.logs();
    });
    after(() => environment.stop());
    register(environment);
  });
}
