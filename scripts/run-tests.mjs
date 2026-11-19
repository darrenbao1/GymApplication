import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";

const groups = {
  smoke: ["smoke"],
  integration: ["integration"],
  browser: ["browser"],
  all: ["smoke", "integration", "browser"],
};
export function runTests(group = "all", image = "socialgym:test") {
  if (!Object.hasOwn(groups, group))
    throw new Error(`Unknown test group: ${group}`);
  const files = groups[group].flatMap((directory) =>
    readdirSync(`tests/${directory}`)
      .filter((name) => /\.test\.(mjs|ts)$/.test(name))
      .sort()
      .map((name) => `tests/${directory}/${name}`),
  );
  const result = spawnSync(
    process.execPath,
    [
      "--import",
      "tsx",
      "--test",
      "--test-concurrency=1",
      "--test-reporter=spec",
      ...files,
    ],
    {
      stdio: "inherit",
      env: { ...process.env, TEST_IMAGE: image },
    },
  );
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}
