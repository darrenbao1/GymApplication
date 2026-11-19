// Compatibility entry point: run all container-backed checks, including browsers.
import { runTests } from "./run-tests.mjs";
runTests("all", process.argv[2] ?? "socialgym:test");
