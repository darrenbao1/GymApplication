import { runTests } from "./run-tests.mjs";
runTests(process.argv[2] ?? "all", process.argv[3] ?? "socialgym:test");
