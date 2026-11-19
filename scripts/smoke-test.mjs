// Compatibility entry point: smoke and API integration checks, without a browser.
import { runTests } from "./run-tests.mjs";
runTests("smoke", process.argv[2] ?? "socialgym:test");
if (!process.exitCode)
  runTests("integration", process.argv[2] ?? "socialgym:test");
