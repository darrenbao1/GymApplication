import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
const database = process.env.TRAINING_TEST_DATABASE_URL;
test(
  "private group lifecycle and access boundaries",
  { skip: !database },
  async () => {
    process.env.DATABASE_URL = database;
    const { getDb } = await import("../../src/lib/db");
    const { friends } = await import("../../src/lib/friends");
    const db = getDb();
    const [a, b, c] = [randomUUID(), randomUUID(), randomUUID()];
    try {
      await db.user.createMany({
        data: [a, b, c].map((id) => ({
          id,
          name: id,
          email: id + "@gmail.com",
          emailVerified: true,
        })),
      });
      const link = await db.friendship.create({
        data: { senderId: b, recipientId: a },
      });
      const groupId = (
        await friends(a, { action: "group.create", name: "Team" })
      ).groups[0].id;
      const act = (id: string, action: string, fields = {}) =>
        friends(id, { action: "group." + action, groupId, ...fields });
      const invite = () => act(a, "invite", { friendId: link.id });
      await assert.rejects(invite);
      await friends(a, { action: "accept", id: link.id });
      await invite();
      await invite();
      assert.equal((await friends(b)).groups[0].members.length, 0);
      assert.equal((await friends(c)).groups.length, 0);
      await assert.rejects(act(c, "join"));
      await assert.rejects(act(b, "privacy", { steps: true, sleep: true }));
      await act(b, "decline");
      await invite();
      const group = (await act(b, "join")).groups[0];
      assert.equal(group.members.length, 2);
      assert.equal(group.steps, false);
      assert.equal(group.sleep, false);
      await assert.rejects(act(b, "delete"));
      await assert.rejects(act(b, "invite", { friendId: link.id }));
      const memberId = group.members.find((m) => m.self)!.id;
      await act(b, "privacy", { steps: true, sleep: false });
      assert.equal((await friends(a)).groups[0].steps, false);
      const localDate = new Date().toISOString().slice(0, 10);
      const yesterday = new Date(Date.now() - 86400000)
        .toISOString()
        .slice(0, 10);
      const sync = (steps: number) =>
        act(b, "sync", {
          days: [
            { localDate, steps, sleepMinutes: 425 },
            { localDate: yesterday, steps: 0 },
          ],
        });
      await assert.rejects(sync(-1));
      await assert.rejects(act(c, "sync", { days: [{ localDate, steps: 5 }] }));
      await assert.rejects(act(a, "sync", { days: [{ localDate, steps: 5 }] }));
      await sync(400);
      await sync(500);
      const data = async () =>
        (await friends(a)).groups[0].members.find((m) => m.id === memberId)!
          .days;
      assert.deepEqual(await data(), [
        { localDate: yesterday, steps: 0, sleepMinutes: null },
        { localDate, steps: 500, sleepMinutes: null },
      ]);
      await act(b, "privacy", { steps: true, sleep: true });
      await sync(500);
      assert.equal((await data())[1].sleepMinutes, 425);
      await act(b, "privacy", { steps: false, sleep: true });
      assert.deepEqual(await data(), [
        { localDate, steps: null, sleepMinutes: 425 },
      ]);
      await act(b, "privacy", { steps: true, sleep: true });
      assert.equal((await data())[0].steps, null);
      await sync(10000);
      await sync(11000);
      const feed = async () => (await friends(a)).groups[0].posts;
      assert.equal((await feed()).length, 1);
      assert.equal((await feed())[0].kind, "Achievement");
      await act(b, "privacy", { steps: false, sleep: true });
      assert.deepEqual(await feed(), []);
      const postId = (await act(a, "cheer", { body: "Great work!" })).groups[0]
        .posts[0].id;
      await assert.rejects(act(b, "unpost", { postId }));
      await assert.rejects(act(c, "react", { postId, emoji: "🔥" }));
      await assert.rejects(act(b, "react", { postId, emoji: "bad" }));
      const other = (
        await friends(b, { action: "group.create", name: "Second" })
      ).groups.find((g) => g.owner)!;
      await assert.rejects(
        act(b, "react", { postId, emoji: "👏", groupId: other.id }),
      );
      await act(b, "delete", { groupId: other.id });
      await act(b, "react", { postId, emoji: "🔥" });
      await act(b, "react", { postId, emoji: "👏" });
      assert.deepEqual((await feed())[0].reactions, [
        { member: memberId, emoji: "👏" },
      ]);
      await act(b, "react", { postId, emoji: null });
      assert.deepEqual((await feed())[0].reactions, []);
      await act(a, "unpost", { postId });
      const plan = await db.trainingPlan.create({
        data: { userId: b, name: "Private", days: [] },
      });
      const workout = await db.loggedWorkout.create({
        data: {
          userId: b,
          planId: plan.id,
          sourceDraftId: randomUUID(),
          planName: "Private",
          dayLabel: "Monday",
          dayType: "Push",
          exercises: [],
        },
      });
      await assert.rejects(act(a, "workout", { workoutId: workout.id }));
      await act(b, "workout", { workoutId: workout.id });
      assert.equal((await feed())[0].body, "Completed Push · Monday");
      await db.loggedWorkout.delete({ where: { id: workout.id } });
      await act(a, "remove", { memberId });
      assert.deepEqual(await feed(), []);
      assert.equal(
        await db.groupDay.count({ where: { membershipId: memberId } }),
        0,
      );
      assert.equal((await friends(b)).groups.length, 0);
      await invite();
      await act(b, "join");
      await act(b, "leave");
      await act(a, "delete");
      assert.equal((await friends(a)).groups.length, 0);
    } finally {
      await db.user.deleteMany({ where: { id: { in: [a, b, c] } } });
      await db.$disconnect();
    }
  },
);
