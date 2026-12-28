import { getDb } from "./db";
import { changeGroup, groups } from "./groups";
import { number, object, text, TrainingError } from "./training-validation";

const day = 86400000;
function gmail(input: unknown) {
  const email = text(input, "Gmail address", 254).toLowerCase();
  if (!/^[a-z0-9][a-z0-9.]{0,63}@gmail\.com$/.test(email))
    throw new TrainingError("Use an exact Gmail address.");
  return email;
}

function summary(input: Record<string, unknown>) {
  const localDate = text(input.localDate, "Date", 10);
  const date = new Date(localDate + "T00:00:00Z");
  const age = Date.now() - date.getTime();
  if (
    !Number.isFinite(age) ||
    date.toISOString().slice(0, 10) !== localDate ||
    age < -14 * 3600000 ||
    age > 36 * 3600000
  )
    throw new TrainingError("Check your phone date.");
  const steps =
    input.steps === null ? null : number(input.steps, "Steps", 0, 500000, true);
  const sleepMinutes =
    input.sleepMinutes === null
      ? null
      : number(input.sleepMinutes, "Sleep", 0, 1500, true);
  if (steps === null && sleepMinutes === null)
    throw new TrainingError("No totals to share.");
  return { localDate, steps, sleepMinutes };
}

export async function friends(userId: string, command?: unknown) {
  const db = getDb();
  const me = await db.user.findUnique({
    where: { id: userId },
    select: { email: true, emailVerified: true },
  });
  if (!me?.emailVerified)
    throw new TrainingError("A verified Google account is required.", 403);
  const participant = { OR: [{ senderId: userId }, { recipientId: userId }] };
  if (command !== undefined) {
    const c = object(command);
    if (typeof c.action === "string" && c.action.startsWith("group."))
      await changeGroup(userId, c);
    else
      switch (c.action) {
        case "request":
        case "withdraw": {
          const email = gmail(c.email);
          if (email === me.email.toLowerCase())
            throw new TrainingError("You cannot add yourself.");
          const other = await db.user.findFirst({
            where: {
              email: { equals: email, mode: "insensitive" },
              emailVerified: true,
            },
            select: { id: true },
          });
          // Do not expose lookup results, outgoing identities or whether a request was declined.
          if (other && other.id !== userId) {
            const pair = { senderId: userId, recipientId: other.id };
            if (c.action === "withdraw")
              await db.friendship.deleteMany({
                where: { ...pair, acceptedAt: null },
              });
            else if (
              (await db.friendship.count({
                where: {
                  senderId: userId,
                  createdAt: { gt: new Date(Date.now() - day) },
                },
              })) < 25
            )
              await db.friendship.createMany({
                data: [pair],
                skipDuplicates: true,
              });
          }
          break;
        }
        case "accept":
        case "decline":
        case "remove": {
          const id = text(c.id, "Friendship");
          const incoming = { id, recipientId: userId, acceptedAt: null };
          const result =
            c.action === "accept"
              ? await db.friendship.updateMany({
                  where: incoming,
                  data: { acceptedAt: new Date() },
                })
              : await db.friendship.deleteMany({
                  where:
                    c.action === "decline"
                      ? incoming
                      : { id, ...participant, acceptedAt: { not: null } },
                });
          if (!result.count)
            throw new TrainingError(
              "This friendship changed. Refresh to continue.",
              409,
            );
          break;
        }
        case "share": {
          const values = summary(c);
          await db.sharedTotals.upsert({
            where: { userId },
            create: { userId, ...values },
            update: values,
          });
          break;
        }
        case "stop":
          await db.sharedTotals.deleteMany({ where: { userId } });
          break;
        default:
          throw new TrainingError("Unknown friend action.");
      }
  }
  const profile = { select: { name: true, email: true, sharedTotals: true } };
  const links = await db.friendship.findMany({
    where: {
      ...participant,
      AND: [{ OR: [{ recipientId: userId }, { acceptedAt: { not: null } }] }],
    },
    select: {
      id: true,
      acceptedAt: true,
      senderId: true,
      sender: profile,
      recipient: profile,
    },
    orderBy: { createdAt: "desc" },
  });
  const visible = (value: (typeof links)[number]["sender"]["sharedTotals"]) =>
    value && Date.now() - value.updatedAt.getTime() < day
      ? {
          localDate: value.localDate,
          steps: value.steps,
          sleepMinutes: value.sleepMinutes,
          updatedAt: value.updatedAt,
        }
      : null;
  const mine = await db.sharedTotals.findUnique({ where: { userId } });
  return {
    mine: visible(mine),
    groups: await groups(userId),
    stored: !!mine,
    incoming: links
      .filter((l) => !l.acceptedAt)
      .map((l) => ({ id: l.id, name: l.sender.name, email: l.sender.email })),
    friends: links
      .filter((l) => l.acceptedAt)
      .map((l) => {
        const other = l.senderId === userId ? l.recipient : l.sender;
        return {
          id: l.id,
          name: other.name,
          totals: visible(other.sharedTotals),
        };
      }),
  };
}
