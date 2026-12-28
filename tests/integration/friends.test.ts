import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const database = process.env.TRAINING_TEST_DATABASE_URL;
test(
  "friends require acceptance and explicit sharing",
  { skip: !database },
  async () => {
    process.env.DATABASE_URL = database;
    const { getDb } = await import("../../src/lib/db");
    const { friends } = await import("../../src/lib/friends");
    const db = getDb();
    const [a, b, c] = [randomUUID(), randomUUID(), randomUUID()];
    const email = (id: string) => id.replaceAll("-", "") + "@gmail.com";
    const share = {
      action: "share",
      localDate: new Date().toISOString().slice(0, 10),
      steps: 5555,
      sleepMinutes: 458,
    };
    try {
      await db.user.createMany({
        data: [a, b, c].map((id) => ({
          id,
          email: email(id),
          name: id,
          emailVerified: true,
        })),
      });
      await assert.rejects(friends(a, { action: "request", email: email(a) }));
      await assert.rejects(friends(a, { ...share, steps: -10 }));
      await friends(a, share);
      const invite = { action: "request", email: email(b).toUpperCase() };
      const hidden = await friends(a, {
        action: "request",
        email: "unknownaddress@gmail.com",
      });
      assert.deepEqual(await friends(a, invite), hidden);
      await friends(a, invite);
      const pending = await friends(b);
      assert.equal(pending.incoming.length, 1);
      const { id } = pending.incoming[0];
      assert.deepEqual(pending.incoming, [{ id, name: a, email: email(a) }]);
      assert.equal(pending.friends.length, 0);
      await friends(b, { action: "request", email: email(a) });
      assert.equal((await friends(a)).friends.length, 0);
      for (const who of [a, c])
        await assert.rejects(friends(who, { id, action: "accept" }));
      const result = await friends(b, { id, action: "accept" });
      assert.equal(result.friends[0].totals?.sleepMinutes, 458);
      assert.equal(result.friends[0].totals?.steps, 5555);
      assert.equal((await friends(a)).friends[0].totals, null);
      assert.equal((await friends(c)).friends.length, 0);
      await assert.rejects(friends(c, { action: "remove", id }));
      await db.sharedTotals.update({
        where: { userId: a },
        data: { updatedAt: new Date(0) },
      });
      assert.equal((await friends(b)).friends[0].totals, null);
      await friends(a, { ...share, steps: null });
      assert.equal((await friends(b)).friends[0].totals?.steps, null);
      await friends(a, { action: "stop" });
      assert.equal(await db.sharedTotals.count({ where: { userId: a } }), 0);
      await friends(a, share);
      await friends(a, { action: "remove", id });
      assert.equal((await friends(b)).friends.length, 0);
      await friends(a, invite);
      await friends(a, { ...invite, action: "withdraw" });
      assert.equal((await friends(b)).incoming.length, 0);
      await friends(a, invite);
      await friends(b, {
        id: (await friends(b)).incoming[0].id,
        action: "decline",
      });
      assert.equal((await friends(b)).incoming.length, 0);
    } finally {
      await db.user.deleteMany({ where: { id: { in: [a, b, c] } } });
      await db.$disconnect();
    }
  },
);
