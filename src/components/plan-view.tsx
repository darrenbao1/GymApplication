"use client";

import { useState } from "react";
import { useTraining } from "./training-provider";
import { Icon } from "./icon";
import { Modal } from "./modal";
import {
  dayLabel,
  formatLoad,
  lastSet,
  nextLoad,
  stepLoad,
} from "@/lib/training-utils";
import type { PlanExercise } from "@/lib/training-types";
import { localDate } from "@/lib/training-cycles";
import { loggedLiftKeys, planStartTarget } from "@/lib/routine-overview";

export function PlanView() {
  const { data, busy, mutate, navigate } = useTraining();
  const [expanded, setExpanded] = useState<number | null>(null);
  const [menu, setMenu] = useState(false);
  const plan = data.activePlan;
  if (!plan)
    return (
      <section className="plan-page">
        <div className="page-head track-band">
          <h1>My plan</h1>
        </div>
        <div className="empty">
          <div className="round-icon">
            <Icon name="plan" />
          </div>
          <h2>No plan yet</h2>
          <p>Choose your days and add your lifts.</p>
          <button
            className="btn primary"
            onClick={() => void navigate("/plan/new")}
          >
            <Icon name="plus" />
            Create plan
          </button>
        </div>
      </section>
    );
  const cycle = data.cycles.find((c) => c.planId === plan.id && !c.closedAt);
  const today = cycle
    ? localDate(new Date(data.serverNow), cycle.timeZone)
    : "";
  const target = planStartTarget(
    cycle?.days || [],
    plan.count === 7,
    today,
    data.draft,
  );
  const doneToday =
    plan.count === 7 &&
    Boolean(cycle) &&
    data.workouts.some(
      (w) =>
        w.planId === plan.id &&
        localDate(new Date(w.startedAt || w.completedAt), cycle!.timeZone) ===
          today,
    );
  const targetDay =
    target.dayIndex === null ? null : plan.days[target.dayIndex];
  async function start(dayIndex = target.dayIndex) {
    if (data.draft) {
      await navigate("/workout");
      return;
    }
    if (!cycle || dayIndex === null) return;
    try {
      await mutate({
        action: "start-workout",
        planId: plan!.id,
        expectedVersion: plan!.version,
        dayIndex,
        cycleId: cycle.id,
        expectedCycleVersion: cycle.version,
      });
      await navigate("/workout");
    } catch {
      /* Shared error banner. */
    }
  }
  async function adjust(
    dayIndex: number,
    liftIndex: number,
    direction: 1 | -1,
  ) {
    const days = structuredClone(plan!.days),
      lift = days[dayIndex].exercises[liftIndex];
    lift.load = stepLoad(lift.load, lift.step, direction);
    try {
      await mutate({
        action: "save-plan",
        planId: plan!.id,
        expectedActiveId: plan!.id,
        expectedVersion: plan!.version,
        name: plan!.name,
        days,
      });
    } catch {
      /* Shared error banner. */
    }
  }
  const edit = (index: number) => void navigate(`/plan/edit?day=${index}`);
  const completed =
    cycle?.days.filter((d) => d.status === "completed").length || 0;
  return (
    <section className="plan-page routine-page">
      <header className="track-band">
        <div className="plan-top">
          <div>
            <p className="muted text-xs">Your routine</p>
            <h1 className="mt-2">{plan.name}</h1>
          </div>
          <button
            className="icon-btn"
            aria-label="Plan options"
            onClick={() => setMenu(true)}
          >
            <Icon name="more" />
          </button>
        </div>
        <div className="meta-pills">
          <span className="tag black">
            {cycle ? `Cycle ${cycle.number}` : "Preparing cycle…"}
          </span>
          <span className="tag">{plan.count} days</span>
          <span className="tag">
            <Icon name="check" />
            {completed} done
          </span>
          <span className="sr-only">1 active plan</span>
        </div>
      </header>
      <div
        className="routine-layout"
        style={{ "--sidebar-rows": plan.count + 2 } as React.CSSProperties}
      >
        <div className="routine-days" aria-label="Routine days">
          {plan.days.map((day, index) => {
            const slot = cycle?.days.find((d) => d.dayIndex === index);
            const logged =
              cycle && slot
                ? loggedLiftKeys(data.workouts, cycle.id, slot.id)
                : new Set<string>();
            const current =
              data.draft?.planId === plan.id && data.draft.dayIndex === index;
            const next = target.dayIndex === index;
            const status = current
              ? "In progress"
              : slot?.status === "completed"
                ? "Done"
                : slot?.status === "skipped"
                  ? "Skipped"
                  : !day.exercises.length
                    ? "Rest"
                    : next
                      ? "Next"
                      : slot?.status === "outside"
                        ? "Before start"
                        : "Planned";
            const open = expanded === index;
            return (
              <article
                key={day.id || index}
                className={`routine-day ${next ? "is-next" : ""} ${slot?.status === "completed" ? "is-done" : ""}`}
                data-testid={`routine-day-${index}`}
                data-next={next ? "true" : "false"}
              >
                <button
                  className="routine-day-toggle"
                  aria-expanded={open}
                  aria-controls={`routine-details-${index}`}
                  onClick={() => setExpanded(open ? null : index)}
                >
                  <span className="routine-day-name">
                    {dayLabel(plan.count, index)}
                  </span>
                  <span className="routine-day-info">
                    <strong>{day.type}</strong>
                    <small>
                      {day.exercises.length
                        ? `${logged.size ? `${day.exercises.filter((e) => logged.has(e.key)).length} / ` : ""}${day.exercises.length} lifts${logged.size ? " logged" : ""}`
                        : "Recovery"}
                    </small>
                  </span>
                  <span className={`tag ${next ? "black" : ""}`}>
                    {status === "Done" && <Icon name="check" />}
                    {status}
                  </span>
                  <Icon name="arrow" />
                </button>
                {open && (
                  <div
                    className="routine-details"
                    id={`routine-details-${index}`}
                  >
                    <div className="section-head">
                      <div>
                        <h2 className="day-title">
                          {dayLabel(plan.count, index)} · {day.type}
                        </h2>
                        <p className="hint">
                          {day.exercises.reduce((n, e) => n + e.sets, 0)} sets
                        </p>
                      </div>
                      <button
                        className="icon-btn"
                        aria-label="Edit this day"
                        onClick={() => edit(index)}
                      >
                        <Icon name="edit" />
                      </button>
                    </div>
                    {day.exercises.length ? (
                      <>
                        <div className="routine-lifts">
                          {day.exercises.map((e, i) => {
                            const loggedExercise = data.workouts
                              .find(
                                (w) =>
                                  w.cycleId === cycle?.id &&
                                  w.cycleDayId === slot?.id &&
                                  w.exercises.some((l) => l.key === e.key),
                              )
                              ?.exercises.find((l) => l.key === e.key);
                            return (
                              <div
                                className={`routine-lift ${logged.has(e.key) ? "is-logged" : ""}`}
                                key={e.key}
                              >
                                {loggedExercise && (
                                  <p className="lift-logged">
                                    <Icon name="check" />
                                    {loggedExercise.sets.length} sets logged
                                    this cycle
                                  </p>
                                )}
                                <LiftCard
                                  exercise={e}
                                  index={i}
                                  last={lastSet(data.workouts, e.name, e.unit)}
                                  onEdit={() => edit(index)}
                                  disabled={busy || Boolean(data.draft)}
                                  onAdjust={(direction) =>
                                    void adjust(index, i, direction)
                                  }
                                />
                              </div>
                            );
                          })}
                        </div>
                        <button
                          className="btn primary full mt-4"
                          aria-label={`Start ${dayLabel(plan.count, index)} ${day.type}`}
                          disabled={
                            busy ||
                            Boolean(data.draft) ||
                            !cycle ||
                            slot?.status === "completed"
                          }
                          onClick={() => void start(index)}
                        >
                          <Icon name="train" />
                          Start this day
                        </button>
                      </>
                    ) : (
                      <p className="muted text-sm">Rest and recover.</p>
                    )}
                    <button
                      className="text-button mt-4"
                      onClick={() => edit(index)}
                    >
                      <Icon name="plus" />
                      Add exercise
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
        <button
          className="past-row"
          onClick={() => void navigate("/history?view=plans")}
        >
          <Icon name="folder" />
          <span>
            <strong>Past plans</strong>
            <small>{data.archivedPlans.length} saved</small>
          </span>
          <Icon name="arrow" />
        </button>
        <div className="routine-start">
          <p className="hint">
            {targetDay
              ? `${data.draft ? "Resume" : target.state === "rest" ? "Next" : "Up next"}: ${dayLabel(plan.count, target.dayIndex!)} / ${targetDay.type}`
              : "No workout selected"}
          </p>
          <button
            className="btn primary full"
            disabled={
              busy ||
              (!data.draft &&
                (!cycle ||
                  target.dayIndex === null ||
                  target.state !== "ready" ||
                  doneToday))
            }
            onClick={() => void start()}
          >
            <Icon name="train" />
            {data.draft
              ? "Resume workout"
              : doneToday
                ? "Done today"
                : target.state === "rest"
                  ? "Rest today"
                  : "Start workout"}
          </button>
        </div>
      </div>
      {menu && (
        <Modal title="Plan options" onClose={() => setMenu(false)}>
          <div className="grid gap-3">
            <button
              className="btn"
              onClick={() => edit(expanded ?? target.dayIndex ?? 0)}
            >
              <Icon name="edit" />
              Edit plan
            </button>
            <button className="btn" onClick={() => void navigate("/plan/new")}>
              <Icon name="plus" />
              New plan
            </button>
            <button
              className="btn"
              onClick={() => void navigate("/history?view=plans")}
            >
              <Icon name="folder" />
              Past plans
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}

function LiftCard({
  exercise: e,
  index,
  last,
  onEdit,
  disabled,
  onAdjust,
}: {
  exercise: PlanExercise;
  index: number;
  last: string;
  onEdit: () => void;
  disabled: boolean;
  onAdjust: (direction: 1 | -1) => void;
}) {
  const assisted = e.kind === "assistance";
  return (
    <article className={`lift-card ${assisted ? "assisted" : ""}`}>
      <div className="lift-top">
        <span className="lift-number">{index + 1}</span>
        <div className="min-w-0 grow">
          <h3>{e.name}</h3>
          <p>{e.group}</p>
        </div>
        <span className={`tag ${assisted ? "black" : ""}`}>
          {assisted ? (
            <>
              <Icon name="reverse" />
              Assisted
            </>
          ) : e.step < 2.5 ? (
            "Small steps"
          ) : (
            "Standard"
          )}
        </span>
      </div>
      {assisted ? (
        <div className="assist-panel">
          <strong className="flex items-center gap-2 text-xs">
            <Icon name="reverse" />
            Less help = more work
          </strong>
          <p>
            {e.unit === "level"
              ? "Lower the level for less band help."
              : "Lower the support weight to make it harder."}
          </p>
          <div className="assist-values">
            <div>
              <small>{e.unit === "level" ? "Level now" : "Support now"}</small>
              <strong>{e.load}</strong>
              {e.unit !== "level" && <span> {e.unit}</span>}
            </div>
            <Icon name="arrow" />
            <div>
              <small>Next step</small>
              <strong>{nextLoad(e)}</strong>
              {e.unit !== "level" && <span> {e.unit}</span>}
            </div>
          </div>
          <p className="text-xs">
            {e.sets} × {e.reps} · {e.rest}s rest · −{e.step} {e.unit}
          </p>
        </div>
      ) : (
        <div className="lift-metrics">
          <div>
            <small>Sets × reps</small>
            <strong>
              {e.sets} × {e.reps}
            </strong>
            <span>Target</span>
          </div>
          <div>
            <small>Rest</small>
            <strong>{e.rest}s</strong>
            <span>Between sets</span>
          </div>
          <div>
            <small>Step</small>
            <strong>+{e.step}</strong>
            <span>{e.unit} / step</span>
          </div>
        </div>
      )}
      {assisted && (
        <div className="assist-stepper">
          <button
            className="icon-btn"
            disabled={disabled}
            onClick={() => onAdjust(-1)}
            aria-label="Less assistance"
          >
            −
          </button>
          <strong>{formatLoad(e.load, e.unit)}</strong>
          <button
            className="icon-btn"
            disabled={disabled}
            onClick={() => onAdjust(1)}
            aria-label="More assistance"
          >
            +
          </button>
          <button
            className="icon-btn"
            onClick={onEdit}
            aria-label={`Edit ${e.name}`}
          >
            <Icon name="settings" />
          </button>
        </div>
      )}
      <div className="lift-footer">
        <span>
          <Icon name="history" />
          Last: {last}
        </span>
        {!assisted && (
          <button
            className="icon-btn"
            onClick={onEdit}
            aria-label={`Edit ${e.name}`}
          >
            <Icon name="settings" />
          </button>
        )}
      </div>
    </article>
  );
}
