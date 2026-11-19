import type { CycleDay, PlanDay } from "./training-types";

export function localDate(now: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}
export function addDays(date: string, days: number) {
  return new Date(Date.parse(`${date}T12:00:00Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10);
}
export function mondayOf(date: string) {
  return addDays(date, -((new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7));
}
export function nextCycleStart(
  weekly: boolean,
  previous: string,
  today: string,
) {
  return weekly
    ? [addDays(previous, 7), mondayOf(today)].sort().at(-1)!
    : today;
}
export function cycleDays(
  days: PlanDay[],
  startDate: string,
  firstDate?: string,
): CycleDay[] {
  return days.map((day, i) => {
    const scheduledOn = days.length === 7 ? addDays(startDate, i) : null;
    return {
      id: day.id || `day-${i}`,
      dayIndex: i,
      label:
        days.length === 7
          ? [
              "Monday",
              "Tuesday",
              "Wednesday",
              "Thursday",
              "Friday",
              "Saturday",
              "Sunday",
            ][i]
          : `Day ${i + 1}`,
      type: day.type,
      scheduledOn,
      status: !day.exercises.length
        ? "rest"
        : scheduledOn && firstDate && scheduledOn < firstDate
          ? "outside"
          : "pending",
      reason: null,
      resolvedAt: null,
    };
  });
}
export function suggestWorkout(
  days: CycleDay[],
  weekly: boolean,
  today: string,
): {
  dayIndex: number | null;
  state: "ready" | "rest" | "complete";
  reason: string;
} {
  const next = days.find((d) => d.status === "pending");
  if (!next)
    return { dayIndex: null, state: "complete", reason: "Cycle complete" };
  if (!weekly)
    return {
      dayIndex: next.dayIndex,
      state: "ready",
      reason: "Next in your cycle",
    };
  if (next.scheduledOn! > today)
    return { dayIndex: next.dayIndex, state: "rest", reason: "Rest today" };
  return {
    dayIndex: next.dayIndex,
    state: "ready",
    reason: next.scheduledOn === today ? "Today" : "Continue your split",
  };
}
export function weeksOnPlan(createdAt: string, now: Date, timeZone: string) {
  const days =
    (Date.parse(localDate(now, timeZone)) -
      Date.parse(localDate(new Date(createdAt), timeZone))) /
    86_400_000;
  return Math.max(1, Math.floor(days / 7) + 1);
}
export function sessionsInRange<
  T extends { startedAt: string | null; completedAt: string },
>(logs: T[], range: number | null, now: Date, timeZone: string): T[] {
  const today = localDate(now, timeZone),
    start = range === null ? "0000-01-01" : addDays(today, 1 - range);
  return logs.filter((w) => {
    const date = localDate(new Date(w.startedAt || w.completedAt), timeZone);
    return date >= start && date <= today;
  });
}
