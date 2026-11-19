import { execFileSync } from "node:child_process";
import { createECDH, createHash, createHmac, randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { createServer } from "node:net";

export function createTestEnvironment(
  image = process.env.TEST_IMAGE ?? "socialgym:test",
) {
  let info;
  // Every container, account and database below is disposable test-only state.
  // No app login bypass or production fixture endpoint is used.

  const docker = (...args) =>
    execFileSync("docker", args, { encoding: "utf8", timeout: 120_000 }).trim();
  const suffix = randomBytes(6).toString("hex");
  const network = `socialgym-test-${suffix}`;
  const password = randomBytes(24).toString("hex");
  const secret = randomBytes(32).toString("hex");
  const vapid = createECDH("prime256v1");
  vapid.generateKeys();
  const vapidPublic = vapid.getPublicKey().toString("base64url");
  const privateBytes = vapid.getPrivateKey();
  const vapidPrivate = Buffer.concat([
    Buffer.alloc(32 - privateBytes.length),
    privateBytes,
  ]).toString("base64url");
  let origin;
  const postgresImage =
    "postgres:17-alpine@sha256:a77aa70e641402a21411b92b721c58d10f23b50ae5fdd2333efd22d166e1e5f7";
  const sleep = () => new Promise((resolve) => setTimeout(resolve, 1000));
  let container;
  let database;
  let networkCreated = false;
  let base;
  const sessionCookieName = () =>
    `socialgym-${createHash("sha256").update(origin).digest("hex").slice(0, 12)}.session_token`;

  function sql(query) {
    return docker(
      "exec",
      database,
      "psql",
      "-v",
      "ON_ERROR_STOP=1",
      "-U",
      "socialgym",
      "-d",
      "socialgym",
      "-tAc",
      query,
    );
  }

  function seedUser(label) {
    // IDs/tokens contain only generated hex, and labels below are test constants.
    const id = randomBytes(16).toString("hex");
    const sessionId = randomBytes(16).toString("hex");
    const token = randomBytes(32).toString("hex");
    const name = label.replaceAll("'", "''");
    sql(`INSERT INTO "user" ("id","name","email","emailVerified","createdAt","updatedAt") VALUES ('${id}','${name}','${id}@test.invalid',true,NOW(),NOW());
      INSERT INTO "session" ("id","userId","token","expiresAt","createdAt","updatedAt") VALUES ('${sessionId}','${id}','${token}',NOW()+INTERVAL '1 day',NOW(),NOW());`);
    const signature = createHmac("sha256", secret)
      .update(token)
      .digest("base64");
    return {
      id,
      cookie: `${sessionCookieName()}=${encodeURIComponent(`${token}.${signature}`)}`,
    };
  }

  async function api(cookie, command, expected = 200, options = {}) {
    // Legacy workflow fixtures choose arbitrary plan days; include the current
    // cycle guard just as both production Start buttons do.
    if (command?.action === "start-workout" && command.cycleId === undefined) {
      const current = await api(cookie);
      const cycle = current.cycles.find(
        (c) => c.planId === command.planId && !c.closedAt,
      );
      command = {
        ...command,
        cycleId: cycle?.id,
        expectedCycleVersion: cycle?.version,
      };
    }

    const headers = { Cookie: cookie, ...options.headers };
    const init =
      command === undefined
        ? { headers }
        : {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Origin: origin,
              ...headers,
            },
            body: JSON.stringify(command),
          };
    const response = await fetch(`${base}/api/training`, {
      ...init,
      signal: AbortSignal.timeout(20_000),
    });
    const result = await response.json();
    assert.equal(
      response.status,
      expected,
      `Training API ${command?.action || "GET"}: ${JSON.stringify(result.error || "unexpected status")}`,
    );
    return result;
  }

  async function waitForApp() {
    for (let attempt = 0; attempt < 90; attempt++) {
      try {
        const response = await fetch(`${base}/api/ready`, {
          signal: AbortSignal.timeout(2000),
        });
        if (response.status === 200) return;
      } catch {
        /* Startup includes committed Prisma migrations. */
      }
      await sleep();
    }
    assert.fail("App must migrate and become ready");
  }

  async function start() {
    docker("network", "create", network);
    networkCreated = true;
    database = docker(
      "run",
      "--detach",
      "--network",
      network,
      "--network-alias",
      "db",
      "--tmpfs",
      "/var/lib/postgresql/data",
      "--env",
      `POSTGRES_PASSWORD=${password}`,
      "--env",
      "POSTGRES_USER=socialgym",
      "--env",
      "POSTGRES_DB=socialgym",
      postgresImage,
    );
    let databaseReady = false;
    for (let attempt = 0; attempt < 60; attempt++) {
      try {
        docker(
          "exec",
          database,
          "pg_isready",
          "-U",
          "socialgym",
          "-d",
          "socialgym",
        );
        databaseReady = true;
        break;
      } catch {
        await sleep();
      }
    }
    assert.ok(databaseReady, "Temporary PostgreSQL must start");
    // Choose the test URL before app startup so browser Origin and auth base URL
    // agree. Never weaken the production same-origin check for browser tests.
    const listener = createServer();
    await new Promise((resolve) => listener.listen(0, "127.0.0.1", resolve));
    const hostPort = listener.address().port;
    await new Promise((resolve) => listener.close(resolve));
    origin = `http://127.0.0.1:${hostPort}`;
    container = docker(
      "run",
      "--detach",
      "--network",
      network,
      "--publish",
      `127.0.0.1:${hostPort}:3000`,
      "--env",
      `DATABASE_URL=postgresql://socialgym:${password}@db:5432/socialgym`,
      "--env",
      `BETTER_AUTH_SECRET=${secret}`,
      "--env",
      `BETTER_AUTH_URL=${origin}`,
      "--env",
      `VAPID_PUBLIC_KEY=${vapidPublic}`,
      "--env",
      `VAPID_PRIVATE_KEY=${vapidPrivate}`,
      "--env",
      "VAPID_SUBJECT=mailto:timer-test@example.com",
      image,
    );
    info = JSON.parse(docker("inspect", container))[0];
    const port = info.NetworkSettings.Ports["3000/tcp"][0].HostPort;
    base = `http://127.0.0.1:${port}`;
    await waitForApp();
  }
  function logs() {
    for (const id of [container, database]) {
      if (!id) continue;
      try {
        console.error(docker("logs", id));
      } catch (error) {
        console.error("Could not read test logs:", error.message);
      }
    }
  }
  function stop() {
    const errors = [];
    for (const id of [container, database]) {
      if (!id) continue;
      try {
        docker("rm", "--force", "--volumes", id);
      } catch (error) {
        errors.push(error);
      }
    }
    if (networkCreated) {
      try {
        docker("network", "rm", network);
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length)
      throw new AggregateError(
        errors,
        "Could not remove disposable test resources",
      );
  }
  return {
    start,
    stop,
    logs,
    docker,
    sql,
    seedUser,
    api,
    waitForApp,
    sessionCookieName,
    sleep,
    get base() {
      return base;
    },
    get origin() {
      return origin;
    },
    get container() {
      return container;
    },
    get info() {
      return info;
    },
    suffix,
    image,
  };
}
