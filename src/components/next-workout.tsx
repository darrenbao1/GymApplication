"use client";

import { useState } from "react";
import { useTraining } from "./training-provider";
import { Icon } from "./icon";
import { Modal } from "./modal";
import { dateLabel } from "@/lib/training-utils";
import { localDate, suggestWorkout, weeksOnPlan } from "@/lib/training-cycles";
import type { CycleDay } from "@/lib/training-types";

export function NextWorkout() {
  const { data, busy, mutate, navigate } = useTraining();
  const [sheet, setSheet] = useState<"change" | "skip" | "next" | null>(null);
  const [skipDay, setSkipDay] = useState<CycleDay | null>(null);
  const [reason, setReason] = useState("");
  const plan = data.activePlan!;
  const cycle = data.cycles.find((c) => c.planId === plan.id && !c.closedAt);
  if (!cycle)
    return (
      <div className="panel p-5" role="status">
        Preparing your cycle…
      </div>
    );
  const now = new Date(data.serverNow),
    today = localDate(now, cycle.timeZone);
  const suggestion = suggestWorkout(cycle.days, plan.count === 7, today);
  const slot = cycle.days.find((s) => s.dayIndex === suggestion.dayIndex);
  const day = slot ? plan.days[slot.dayIndex] : null;
  const doneToday =
    plan.count === 7 &&
    data.workouts.some(
      (w) =>
        w.planId === plan.id &&
        localDate(new Date(w.startedAt || w.completedAt), cycle.timeZone) ===
          today,
    );
  async function start(target: CycleDay) {
    try {
      await mutate({
        action: "start-workout",
        planId: plan.id,
        expectedVersion: plan.version,
        dayIndex: target.dayIndex,
        cycleId: cycle!.id,
        expectedCycleVersion: cycle!.version,
      });
      setSheet(null);
    } catch {
      /* Shared error banner. */
    }
  }
  async function skip() {
    if (!skipDay) return;
    try {
      await mutate({
        action: "skip-cycle-day",
        cycleId: cycle!.id,
        expectedVersion: cycle!.version,
        dayId: skipDay.id,
        reason: reason.trim(),
      });
      setSheet(null);
      setSkipDay(null);
    } catch {
      /* Shared error banner. */
    }
  }
  async function next() {
    try {
      await mutate({
        action: "next-cycle",
        cycleId: cycle!.id,
        expectedVersion: cycle!.version,
      });
      setSheet(null);
    } catch {
      /* Shared error banner. */
    }
  }
  return (
    <>
      <div className="cycle-heading">
        <span>{plan.name}</span>
        <span>
          Cycle {cycle.number} · Week{" "}
          {weeksOnPlan(plan.createdAt, now, cycle.timeZone)}
        </span>
      </div>
      <div className="panel next-workout" data-testid="next-workout">
        <header className="track-band">
          <div className="section-head">
            <p className="muted text-xs">
              {doneToday ? "Done today" : suggestion.reason}
            </p>
            <button className="text-button" onClick={() => setSheet("change")}>
              <Icon name="reverse" />
              Change
            </button>
          </div>
          <h2>
            {doneToday
              ? "Nice work."
              : suggestion.state === "rest"
                ? "Rest today"
                : slot?.type || "Cycle complete"}
          </h2>
          <p className="muted text-xs mt-2">
            {slot
              ? `${suggestion.state === "rest" || doneToday ? "Next: " : ""}${slot.label} · ${slot.type} · ${day?.exercises.length || 0} lifts`
              : "Start a new cycle when you’re ready."}
          </p>
        </header>
        {slot && suggestion.state === "ready" && !doneToday && (
          <>
            <div className="next-lifts">
              {day?.exercises.map((e) => (
                <div key={e.key}>
                  <span>{e.name}</span>
                  <span className="mono muted">
                    {e.sets} × {e.reps}
                  </span>
                </div>
              ))}
            </div>
            <button
              className="btn primary full"
              disabled={busy}
              onClick={() => void start(slot)}
            >
              <Icon name="train" />
              Start workout
            </button>
            <button
              className="text-button mt-3"
              onClick={() => {
                setSkipDay(slot);
                setReason("");
                setSheet("skip");
              }}
            >
              Skip this workout
            </button>
          </>
        )}
        {suggestion.state === "rest" && !doneToday && (
          <button className="btn mt-5" onClick={() => setSheet("change")}>
            <Icon name="train" />
            Train anyway
          </button>
        )}
        <div className="next-links">
          <button
            className="text-button"
            onClick={() => void navigate("/plan")}
          >
            <Icon name="plan" />
            View plan
          </button>
          <button className="text-button" onClick={() => setSheet("next")}>
            Next cycle
            <Icon name="arrow" />
          </button>
        </div>
      </div>
      <details className="cycle-progress">
        <summary>
          This cycle ·{" "}
          {cycle.days.filter((s) => s.status === "completed").length} done
        </summary>
        {cycle.days.map((s) => (
          <div className="cycle-row" key={s.id}>
            <span>
              {s.label} / {s.type}
            </span>
            <span className="muted">
              {s.status === "outside"
                ? "Before start"
                : s.status === "pending"
                  ? "Planned"
                  : s.status === "completed"
                    ? "Done"
                    : s.status === "skipped"
                      ? `Skipped${s.reason ? ` · ${s.reason}` : ""}`
                      : "Rest"}
            </span>
          </div>
        ))}
      </details>
      {sheet === "change" && (
        <Modal title="Choose workout" onClose={() => setSheet(null)}>
          <p className="hint mb-4">
            Other workouts stay available in this cycle.
          </p>
          <div className="cycle-choices">
            {cycle.days
              .filter((s) => s.status !== "rest")
              .map((s) => {
                const last = data.workouts.find(
                  (w) => w.planId === plan.id && w.cycleDayId === s.id,
                );
                return (
                  <div className="cycle-choice" key={s.id}>
                    <div>
                      <h3>{s.type}</h3>
                      <p>
                        {s.label}
                        {s.scheduledOn
                          ? ` · ${dateLabel(`${s.scheduledOn}T12:00:00`)}`
                          : ""}
                      </p>
                      <small>
                        {s.status === "completed"
                          ? "Done this cycle"
                          : s.status === "skipped"
                            ? `Skipped${s.reason ? ` · ${s.reason}` : ""}`
                            : last
                              ? `Last done ${dateLabel(last.startedAt || last.completedAt)}`
                              : "Not done yet"}
                      </small>
                    </div>
                    <div className="cycle-choice-actions">
                      <button
                        className="btn"
                        disabled={busy || s.status === "completed"}
                        aria-label={`Start ${s.label} ${s.type}`}
                        onClick={() => void start(s)}
                      >
                        <Icon name="train" />
                        Start
                      </button>
                      {s.status === "pending" && (
                        <button
                          className="text-button"
                          disabled={busy}
                          aria-label={`Skip ${s.label} ${s.type}`}
                          onClick={() => {
                            setSkipDay(s);
                            setReason("");
                            setSheet("skip");
                          }}
                        >
                          Skip
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
          </div>
        </Modal>
      )}
      {sheet === "skip" && skipDay && (
        <Modal
          title={`Skip ${skipDay.type}?`}
          onClose={() => setSheet(null)}
          footer={
            <>
              <button className="btn" onClick={() => setSheet("change")}>
                Back
              </button>
              <button
                className="btn primary"
                disabled={busy}
                onClick={() => void skip()}
              >
                Skip workout
              </button>
            </>
          }
        >
          <p className="muted text-sm mb-5">
            Just this cycle. Your plan stays the same.
          </p>
          <div className="field">
            <label htmlFor="skip-reason">Reason (optional)</label>
            <input
              id="skip-reason"
              maxLength={200}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Sick or recovery"
            />
          </div>
        </Modal>
      )}
      {sheet === "next" && (
        <Modal
          title="Start next cycle?"
          onClose={() => setSheet(null)}
          footer={
            <>
              <button className="btn" onClick={() => setSheet(null)}>
                Cancel
              </button>
              <button
                className="btn primary"
                disabled={busy}
                onClick={() => void next()}
              >
                Start next cycle
              </button>
            </>
          }
        >
          <p className="muted text-sm">
            Remaining workouts will be marked skipped. Your completed sessions
            stay saved.
          </p>
        </Modal>
      )}
    </>
  );
}
