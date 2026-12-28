import { getDb } from "./db";
import { number, object, text, TrainingError } from "./training-validation";

const day = 86400000;
const cutoff = () =>
  new Date(Date.now() - 366 * day).toISOString().slice(0, 10);

function parseDays(input: unknown, steps: boolean, sleep: boolean) {
  if (!Array.isArray(input) || !input.length || input.length > 30)
    throw new TrainingError("Sync up to 30 days.");
  return input.map((raw) => {
    const row = object(raw);
    const localDate = text(row.localDate, "Date", 10);
    const date = new Date(localDate + "T00:00:00Z");
    const age = Date.now() - date.getTime();
    if (
      !Number.isFinite(age) ||
      date.toISOString().slice(0, 10) !== localDate ||
      age < -14 * 3600000 ||
      age > 31 * day
    )
      throw new TrainingError("Invalid sync date.");
    const values = {
      ...(steps && row.steps != null
        ? { steps: number(row.steps, "Steps", 0, 500000, true) }
        : {}),
      ...(sleep && row.sleepMinutes != null
        ? { sleepMinutes: number(row.sleepMinutes, "Sleep", 0, 1500, true) }
        : {}),
    };
    if (!Object.keys(values).length)
      throw new TrainingError("Check your sharing settings.");
    return { localDate, values };
  });
}

function denied(): never {
  throw new TrainingError("Group or invitation unavailable.", 403);
}

export async function changeGroup(userId: string, c: Record<string, unknown>) {
  await getDb().$transaction(
    async (db) => {
      if (c.action === "group.create") {
        if ((await db.socialGroup.count({ where: { ownerId: userId } })) >= 12)
          throw new TrainingError("You can own up to 12 groups.");
        await db.socialGroup.create({
          data: {
            name: text(c.name, "Group name", 48),
            ownerId: userId,
            members: { create: { userId, joined: true } },
          },
        });
        return;
      }
      const groupId = text(c.groupId, "Group");
      const mine = await db.membership.findUnique({
        where: { groupId_userId: { groupId, userId } },
        include: { group: true },
      });
      if (!mine) return denied();
      const owner = mine.group.ownerId === userId;
      const where = { id: mine.id };
      if (!mine.joined) {
        if (c.action === "group.join")
          await db.membership.update({ where, data: { joined: true } });
        else if (c.action === "group.decline")
          await db.membership.delete({ where });
        else denied();
        return;
      }
      if (c.action === "group.privacy") {
        const { steps, sleep } = c;
        if (typeof steps !== "boolean" || typeof sleep !== "boolean")
          throw new TrainingError("Choose sharing settings.");
        await db.membership.update({ where, data: { steps, sleep } });
        const history = { membershipId: mine.id };
        if (!steps)
          await db.groupPost.deleteMany({
            where: { memberId: mine.id, milestoneDate: { not: null } },
          });
        if (!steps)
          await db.groupDay.updateMany({
            where: history,
            data: { steps: null },
          });
        if (!sleep)
          await db.groupDay.updateMany({
            where: history,
            data: { sleepMinutes: null },
          });
        await db.groupDay.deleteMany({
          where: { ...history, steps: null, sleepMinutes: null },
        });
        return;
      }
      if (c.action === "group.sync") {
        const earned: string[] = [];
        const lost: string[] = [];
        for (const { localDate, values } of parseDays(
          c.days,
          mine.steps,
          mine.sleep,
        )) {
          const key = { membershipId: mine.id, localDate };
          await db.groupDay.upsert({
            where: { membershipId_localDate: key },
            create: { ...key, ...values },
            update: values,
          });
          if (values.steps !== undefined)
            (values.steps >= 10000 ? earned : lost).push(localDate);
        }
        const memberId = mine.id;
        await db.groupPost.deleteMany({
          where: {
            memberId,
            OR: [
              { milestoneDate: { in: lost } },
              { milestoneDate: { lt: cutoff() } },
            ],
          },
        });
        if (earned.length)
          await db.groupPost.createMany({
            data: earned
              .sort()
              .map((milestoneDate) => ({
                memberId,
                groupId,
                milestoneDate,
                body: "Reached 10,000 steps · " + milestoneDate,
              })),
            skipDuplicates: true,
          });
        await db.groupDay.deleteMany({
          where: { membershipId: mine.id, localDate: { lt: cutoff() } },
        });
        return;
      }
      if (c.action === "group.leave" && !owner) {
        await db.membership.delete({ where });
        return;
      }
      const memberId = mine.id;
      if (c.action === "group.cheer" || c.action === "group.workout") {
        if (
          (await db.groupPost.count({
            where: {
              memberId,
              milestoneDate: null,
              createdAt: { gt: new Date(Date.now() - day) },
            },
          })) >= 30
        )
          throw new TrainingError("Daily post limit reached.");
        if (c.action === "group.cheer") {
          await db.groupPost.create({
            data: { groupId, memberId, body: text(c.body, "Message", 180) },
          });
        } else {
          const workout = await db.loggedWorkout.findFirst({
            where: { userId, id: text(c.workoutId, "Workout") },
          });
          if (!workout) return denied();
          await db.groupPost.createMany({
            data: [
              {
                groupId,
                memberId,
                workoutId: workout.id,
                body: "Completed " + workout.dayType + " · " + workout.dayLabel,
              },
            ],
            skipDuplicates: true,
          });
        }
        return;
      }
      if (c.action === "group.unpost") {
        if (
          !(
            await db.groupPost.deleteMany({
              where: {
                memberId,
                id: text(c.postId, "Post"),
                milestoneDate: null,
              },
            })
          ).count
        )
          denied();
        return;
      }
      if (c.action === "group.react") {
        const postId = text(c.postId, "Post");
        if (!(await db.groupPost.findFirst({ where: { id: postId, groupId } })))
          return denied();
        const pair = { postId, memberId };
        if (c.emoji === null)
          await db.groupReaction.deleteMany({ where: pair });
        else {
          const emoji = text(c.emoji, "Reaction", 8);
          if (!["❤️", "🔥", "💪", "👏"].includes(emoji))
            throw new TrainingError("Unknown reaction.");
          await db.groupReaction.upsert({
            where: { postId_memberId: pair },
            create: { ...pair, emoji },
            update: { emoji },
          });
        }
        return;
      }
      if (!owner) return denied();
      switch (c.action) {
        case "group.invite": {
          const link = await db.friendship.findFirst({
            where: {
              id: text(c.friendId, "Friend"),
              acceptedAt: { not: null },
              OR: [{ senderId: userId }, { recipientId: userId }],
            },
          });
          if (!link) return denied();
          if ((await db.membership.count({ where: { groupId } })) >= 20)
            throw new TrainingError("Group is full.");
          const target =
            link.senderId === userId ? link.recipientId : link.senderId;
          await db.membership.createMany({
            data: [{ groupId, userId: target }],
            skipDuplicates: true,
          });
          break;
        }
        case "group.remove":
          if (
            !(
              await db.membership.deleteMany({
                where: {
                  groupId,
                  id: text(c.memberId, "Member"),
                  userId: { not: userId },
                },
              })
            ).count
          )
            denied();
          break;
        case "group.delete":
          await db.socialGroup.delete({ where: { id: groupId } });
          break;
        default:
          denied();
      }
    },
    { isolationLevel: "Serializable" },
  );
}

export async function groups(userId: string) {
  const rows = await getDb().$transaction(
    (db) =>
      db.socialGroup.findMany({
        where: { members: { some: { userId } } },
        orderBy: { id: "asc" },
        include: {
          posts: {
            take: 30,
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            include: { reactions: true },
          },
          owner: { select: { name: true } },
          members: {
            orderBy: { id: "asc" },
            include: {
              user: { select: { name: true } },
              days: {
                where: { localDate: { gte: cutoff() } },
                orderBy: { localDate: "asc" },
              },
            },
          },
        },
      }),
    { isolationLevel: "RepeatableRead" },
  );
  return rows.flatMap((g) => {
    const mine = g.members.find((m) => m.userId === userId);
    if (!mine) return [];
    const owner = g.ownerId === userId;
    return [
      {
        id: g.id,
        name: g.name,
        host: g.owner.name,
        owner,
        joined: mine.joined,
        steps: mine.steps,
        sleep: mine.sleep,
        posts: mine.joined
          ? g.posts.map((p) => ({
              id: p.id,
              author: p.memberId,
              body: p.body,
              createdAt: p.createdAt,
              kind: p.milestoneDate
                ? "Achievement"
                : p.workoutId
                  ? "Workout"
                  : "Encouragement",
              reactions: p.reactions.map((r) => ({
                member: r.memberId,
                emoji: r.emoji,
              })),
            }))
          : [],
        members: mine.joined
          ? g.members
              .filter((m) => owner || m.joined)
              .map((m) => ({
                id: m.id,
                name: m.user.name,
                joined: m.joined,
                self: m.id === mine.id,
                host: m.userId === g.ownerId,
                days: m.days.map((d) => ({
                  localDate: d.localDate,
                  steps: m.steps ? d.steps : null,
                  sleepMinutes: m.sleep ? d.sleepMinutes : null,
                })),
              }))
          : [],
      },
    ];
  });
}
