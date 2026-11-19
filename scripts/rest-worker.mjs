import { Pool } from "pg";
import * as webpush from "web-push";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const heartbeat = "/tmp/socialgym-rest-worker-heartbeat";
const MAX_AGE_MS = 60_000;

/**
 * One send attempt per due timer. A committed claim survives a worker crash.
 * The second user-row lock serializes the final stale check/send with app writes.
 * A crash between claim and send can miss an alert, but cannot duplicate it.
 * @param {import('pg').Pool} pool
 * @param {(subscription: {endpoint:string,keys:{p256dh:string,auth:string}}, payload: {timerId:string,draftId:string,exerciseName:string,setIndex:number,endsAt:string}) => Promise<unknown>} send
 */
export async function dispatchDueTimers(pool, send) {
  const candidates = await pool.query(
    'SELECT "id","userId" FROM "RestTimer" WHERE "claimedAt" IS NULL AND "cancelledAt" IS NULL AND "acknowledgedAt" IS NULL AND "endsAt" <= NOW() ORDER BY "endsAt" LIMIT 5',
  );
  let delivered = 0;
  for (const candidate of candidates.rows) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const owner = await client.query(
        'SELECT "id" FROM "user" WHERE "id"=$1 FOR UPDATE SKIP LOCKED',
        [candidate.userId],
      );
      if (!owner.rowCount) {
        await client.query("ROLLBACK");
        continue;
      }
      const claim = await client.query(
        'UPDATE "RestTimer" SET "claimedAt"=NOW() WHERE "id"=$1 AND "claimedAt" IS NULL AND "cancelledAt" IS NULL AND "acknowledgedAt" IS NULL AND "endsAt"<=NOW() RETURNING "id"',
        [candidate.id],
      );
      await client.query("COMMIT");
      if (!claim.rowCount) continue;

      await client.query("BEGIN");
      await client.query('SELECT "id" FROM "user" WHERE "id"=$1 FOR UPDATE', [
        candidate.userId,
      ]);
      const result = await client.query(
        'SELECT r.*,p."endpoint",p."p256dh",p."auth" FROM "RestTimer" r LEFT JOIN "PushDevice" p ON p."id"=r."deviceId" AND p."userId"=r."userId" WHERE r."id"=$1 AND r."cancelledAt" IS NULL AND r."acknowledgedAt" IS NULL',
        [candidate.id],
      );
      const timer = result.rows[0];
      if (!timer) {
        await client.query("COMMIT");
        continue;
      }
      const age = Date.now() - new Date(timer.endsAt).getTime();
      if (!timer.endpoint || age > MAX_AGE_MS || !send) {
        await client.query(
          'UPDATE "RestTimer" SET "deliveryError"=$2 WHERE "id"=$1',
          [
            timer.id,
            age > MAX_AGE_MS
              ? "expired"
              : !timer.endpoint
                ? "no-subscription"
                : "not-configured",
          ],
        );
        await client.query("COMMIT");
        continue;
      }
      const subscription = {
        endpoint: timer.endpoint,
        keys: { p256dh: timer.p256dh, auth: timer.auth },
      };
      const payload = {
        timerId: timer.id,
        draftId: timer.draftId,
        exerciseName: timer.exerciseName,
        setIndex: timer.setIndex,
        endsAt: new Date(timer.endsAt).toISOString(),
      };
      try {
        await send(subscription, payload);
        await client.query(
          'UPDATE "RestTimer" SET "deliveredAt"=NOW() WHERE "id"=$1',
          [timer.id],
        );
        delivered++;
        console.log("Rest notification sent", timer.id);
      } catch (error) {
        // Log only a numeric HTTP status; endpoint URLs and subscription keys are secrets.
        const status = Number(error?.statusCode) || 0;
        await client.query(
          'UPDATE "RestTimer" SET "deliveryError"=$2 WHERE "id"=$1',
          [timer.id, status ? `http-${status}` : "send-failed"],
        );
        if ([404, 410].includes(status))
          await client.query(
            'DELETE FROM "PushDevice" WHERE "id"=$1 AND "userId"=$2 AND "endpoint"=$3',
            [timer.deviceId, timer.userId, timer.endpoint],
          );
        console.warn("Rest notification failed", timer.id, status || "network");
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }
  return delivered;
}

function configuredSender() {
  if (
    !process.env.VAPID_PUBLIC_KEY ||
    !process.env.VAPID_PRIVATE_KEY ||
    !process.env.VAPID_SUBJECT
  )
    return undefined;
  const vapidDetails = {
    subject: process.env.VAPID_SUBJECT,
    publicKey: process.env.VAPID_PUBLIC_KEY,
    privateKey: process.env.VAPID_PRIVATE_KEY,
  };
  return async (subscription, payload) => {
    const topic = createHash("sha256")
      .update(payload.timerId)
      .digest("base64url")
      .slice(0, 32);
    let timeout;
    try {
      return await Promise.race([
        webpush.sendNotification(subscription, JSON.stringify(payload), {
          vapidDetails,
          TTL: 60,
          urgency: "high",
          topic,
          timeout: 5000,
        }),
        new Promise((_, reject) => {
          timeout = setTimeout(
            () => reject(new Error("Push deadline exceeded")),
            6000,
          );
        }),
      ]);
    } finally {
      clearTimeout(timeout);
    }
  };
}

async function run() {
  if (process.argv.includes("--healthcheck")) {
    const stamp = Number(await readFile(heartbeat, "utf8"));
    if (!Number.isFinite(stamp) || Date.now() - stamp > 90_000)
      throw new Error("Worker heartbeat expired");
    return;
  }
  if (!process.env.DATABASE_URL)
    throw new Error("DATABASE_URL must be configured");
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 2,
    connectionTimeoutMillis: 3000,
  });
  let stopping = false;
  const stop = () => {
    stopping = true;
  };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
  const send = configuredSender();
  console.log(
    send
      ? "Rest notification worker started"
      : "Rest worker started; push is disabled until VAPID is configured",
  );
  try {
    while (!stopping) {
      try {
        await dispatchDueTimers(pool, send);
        await writeFile(heartbeat, String(Date.now()));
      } catch (error) {
        console.error(
          "Rest worker database check failed",
          error?.code || "unknown",
        );
      }
      if (!stopping) await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  } finally {
    await pool.end();
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  run().catch(() => {
    console.error(
      "Rest worker stopped; check database and VAPID configuration",
    );
    process.exitCode = 1;
  });
}
