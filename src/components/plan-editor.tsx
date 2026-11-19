"use client";

import { useRef, useState } from "react";
import type { PlanDay, PlanExercise } from "@/lib/training-types";
import { dayLabel } from "@/lib/training-utils";
import { useTraining } from "./training-provider";
import { Icon } from "./icon";
import { Modal } from "./modal";
import { LiftSettings } from "./lift-settings";
import type { LiftIdentity } from "./lift-settings";

const DAY_TYPES = [
  "Upper",
  "Lower",
  "Push",
  "Pull",
  "Legs",
  "Chest",
  "Arms",
  "Back",
  "Shoulders",
  "Full-body",
  "Rest",
];
type EditorModal =
  | { type: "picker" }
  | { type: "custom" }
  | { type: "settings"; index: number }
  | { type: "add"; exercise: LiftIdentity }
  | { type: "replace" }
  | null;

export function PlanEditor({
  mode,
  initialDay = 0,
}: {
  mode: "new" | "edit";
  initialDay?: number;
}) {
  const { data, busy, mutate, navigate } = useTraining();
  const [base] = useState(data.activePlan);
  const [name, setName] = useState(mode === "edit" ? base?.name || "" : "");
  const [days, setDays] = useState<PlanDay[]>(() =>
    mode === "edit" && base
      ? structuredClone(base.days)
      : Array.from({ length: 7 }, () => ({ type: "Rest", exercises: [] })),
  );
  const [countText, setCountText] = useState(String(days.length));
  const [selected, setSelected] = useState(
    Math.max(0, Math.min(initialDay, days.length - 1)),
  );
  const [dayOpen, setDayOpen] = useState(true);
  const [stage, setStage] = useState<"setup" | "days" | "review">("setup");
  const dayCache = useRef<PlanDay[]>([]);
  const [modal, setModal] = useState<EditorModal>(null);
  const [query, setQuery] = useState("");
  const [customName, setCustomName] = useState("");
  const [error, setError] = useState("");
  const day = days[selected];
  if (mode === "edit" && !base)
    return (
      <div className="empty">
        <h1>No active plan</h1>
        <button
          className="btn primary mt-5"
          onClick={() => void navigate("/plan/new")}
        >
          Create plan
        </button>
      </div>
    );
  function updateDay(next: PlanDay) {
    setDays((previous) => previous.map((d, i) => (i === selected ? next : d)));
  }
  function resize() {
    const count = Math.max(
      1,
      Math.min(31, Math.floor(Number(countText) || days.length)),
    );
    setCountText(String(count));
    days.forEach((day, i) => {
      dayCache.current[i] = day;
    });
    setDays(
      Array.from(
        { length: count },
        (_, i) => dayCache.current[i] || { type: "Rest", exercises: [] },
      ),
    );
    setSelected((i) => Math.min(i, count - 1));
  }
  function addExercise(definition: {
    id: string;
    name: string;
    group: string;
  }) {
    setModal({
      type: "add",
      exercise: {
        key: crypto.randomUUID(),
        exerciseId: definition.id,
        name: definition.name,
        group: definition.group,
        unit: data.profile.unit,
        kind: definition.id.startsWith("assisted")
          ? "assistance"
          : "resistance",
      },
    });
  }
  function appendExercise(lift: PlanExercise) {
    updateDay({
      ...day,
      type: day.type === "Rest" ? "Full-body" : day.type,
      exercises: [...day.exercises, lift],
    });
    setModal(null);
  }

  async function createExercise(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    try {
      const updated = await mutate({
        action: "create-exercise",
        name: customName.trim(),
      });
      const definition = updated.exercises.find(
        (e) =>
          e.custom && e.name.toLowerCase() === customName.trim().toLowerCase(),
      );
      if (definition) addExercise(definition);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add this lift.");
    }
  }
  async function save() {
    setError("");
    try {
      await mutate({
        action: "save-plan",
        planId: mode === "edit" ? base!.id : null,
        expectedVersion: base?.version || null,
        expectedActiveId: base?.id || null,
        name: name.trim(),
        days,
      });
      await navigate("/plan");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save this plan.");
      setModal(null);
    }
  }
  function requestSave() {
    if (!name.trim()) {
      setError("Name your plan.");
      return;
    }
    if (days.some((d) => !d.type.trim())) {
      setError("Name each day.");
      return;
    }
    if (!days.some((d) => d.exercises.length)) {
      setError("Add a lift first.");
      return;
    }
    if (data.draft) {
      setError("Finish or discard your workout before changing plans.");
      return;
    }
    if (mode === "new" && base) setModal({ type: "replace" });
    else void save();
  }
  const matches = data.exercises.filter((e) =>
    e.name.toLowerCase().includes(query.toLowerCase().trim()),
  );
  const dayEditor = (
    <div
      className="routine-details editor-day-body"
      id={`editor-details-${selected}`}
    >
      <div className="section-head">
        <div>
          <p className="muted text-xs">{dayLabel(days.length, selected)}</p>
          <h2 className="mt-1">Day setup</h2>
        </div>
        <span className="tag">{day.exercises.length} lifts</span>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="field">
          <label htmlFor="day-type">Day type</label>
          <select
            id="day-type"
            value={DAY_TYPES.includes(day.type) ? day.type : "custom"}
            onChange={(e) =>
              updateDay({
                ...day,
                type: e.target.value === "custom" ? "" : e.target.value,
              })
            }
          >
            {DAY_TYPES.map((t) => (
              <option key={t}>{t}</option>
            ))}
            <option value="custom">Custom</option>
          </select>
        </div>
        {!DAY_TYPES.includes(day.type) && (
          <div className="field">
            <label htmlFor="custom-day">Custom name</label>
            <input
              id="custom-day"
              maxLength={40}
              value={day.type}
              onChange={(e) => updateDay({ ...day, type: e.target.value })}
            />
          </div>
        )}
      </div>
      <div className="divider" />
      <div className="section-head">
        <h3>Exercises</h3>
        <button
          className="btn"
          disabled={day.exercises.length >= 20}
          onClick={() => {
            setQuery("");
            setModal({ type: "picker" });
          }}
        >
          <Icon name="plus" />
          Add exercise
        </button>
      </div>
      {day.exercises.map((e, i) => (
        <div className="builder-lift" key={e.key}>
          <span className="muted mono text-xs">{i + 1}</span>
          <div className="grow min-w-0">
            <strong>{e.name}</strong>
            <p>
              {e.sets} × {e.reps} · {e.unit} · {e.step} steps
              {e.kind === "assistance" ? " · Assisted" : ""}
            </p>
          </div>
          <button
            className="icon-btn"
            aria-label={`Settings for ${e.name}`}
            onClick={() => setModal({ type: "settings", index: i })}
          >
            <Icon name="settings" />
          </button>
          <button
            className="icon-btn"
            aria-label={`Remove ${e.name}`}
            onClick={() =>
              updateDay({
                ...day,
                exercises: day.exercises.filter((_, n) => n !== i),
              })
            }
          >
            <Icon name="close" />
          </button>
        </div>
      ))}
      {!day.exercises.length && (
        <div className="empty compact">
          <p>
            {day.type === "Rest"
              ? "Rest day. No lifts needed."
              : "Find a lift or add your own."}
          </p>
        </div>
      )}
    </div>
  );
  const routineBasics = (
    <div className="panel p-5 grid gap-5 routine-basics">
      <div className="field">
        <label htmlFor="plan-name">Plan name</label>
        <input
          id="plan-name"
          maxLength={70}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Upper / lower"
        />
      </div>
      <div className="field">
        <label htmlFor="plan-count">Days</label>
        <input
          id="plan-count"
          type="number"
          min="1"
          max="31"
          value={countText}
          onChange={(e) => setCountText(e.target.value)}
          onBlur={resize}
        />
        <p className="hint">7 days: Mon–Sun. Other plans: Day 1, Day 2…</p>
      </div>
    </div>
  );
  return (
    <section className="plan-editor-page">
      <header className="page-head">
        <div>
          <h1>{mode === "edit" ? "Edit plan" : "New plan"}</h1>
          <p>Pick your days and lifts.</p>
        </div>
        <button className="btn quiet" onClick={() => void navigate("/plan")}>
          Cancel
        </button>
      </header>
      {mode === "new" ? (
        <>
          <p className="hint mb-5">
            {stage === "setup"
              ? "1 · Routine"
              : stage === "days"
                ? `2 · ${dayLabel(days.length, selected)} · ${selected + 1} / ${days.length}`
                : "3 · Review"}
          </p>
          {stage === "setup" ? (
            routineBasics
          ) : stage === "days" ? (
            <>
              <div className="section-head">
                <h2>{dayLabel(days.length, selected)}</h2>
                <button
                  className="text-button"
                  onClick={() => {
                    setStage("setup");
                    setError("");
                  }}
                >
                  <Icon name="edit" />
                  Routine
                </button>
              </div>
              <div className="panel wizard-day">{dayEditor}</div>
            </>
          ) : (
            <div className="routine-days" aria-label="Review routine">
              {days.map((d, i) => (
                <article className="routine-day" key={d.id || i}>
                  <button
                    className="routine-day-toggle"
                    aria-label={`Edit ${dayLabel(days.length, i)}`}
                    onClick={() => {
                      setSelected(i);
                      setStage("days");
                    }}
                  >
                    <span className="routine-day-name">
                      {dayLabel(days.length, i)}
                    </span>
                    <span className="routine-day-info">
                      <strong>{d.type}</strong>
                      <small>
                        {d.exercises.length
                          ? d.exercises.map((e) => e.name).join(" · ")
                          : "Rest"}
                      </small>
                    </span>
                    <Icon name="edit" />
                  </button>
                </article>
              ))}
            </div>
          )}
          <div className="activation wizard-actions">
            {stage !== "setup" ? (
              <button
                className="btn"
                onClick={() => {
                  setError("");
                  if (stage === "review") {
                    setStage("days");
                    setSelected(days.length - 1);
                  } else if (selected === 0) setStage("setup");
                  else setSelected((i) => i - 1);
                }}
              >
                <Icon name="back" />
                Back
              </button>
            ) : (
              <span />
            )}
            {stage === "review" ? (
              <button
                className="btn primary"
                disabled={busy}
                onClick={requestSave}
              >
                <Icon name="check" />
                Use plan
              </button>
            ) : (
              <button
                className="btn primary"
                onClick={() => {
                  setError("");
                  if (stage === "setup") {
                    if (!name.trim()) {
                      setError("Name your routine.");
                      return;
                    }
                    resize();
                    setStage("days");
                  } else {
                    if (!day.type.trim()) {
                      setError("Name this day.");
                      return;
                    }
                    if (selected === days.length - 1) setStage("review");
                    else setSelected((i) => i + 1);
                  }
                }}
              >
                {stage === "days" && selected === days.length - 1
                  ? "Review"
                  : "Next"}
                <Icon name="arrow" />
              </button>
            )}
          </div>
        </>
      ) : (
        <>
          {routineBasics}
          <div className="routine-days editor-days" aria-label="Plan days">
            {days.map((d, i) => {
              const expanded = selected === i && dayOpen;
              return (
                <article
                  className={`routine-day editor-day ${expanded ? "is-selected" : ""}`}
                  data-testid={`editor-day-${i}`}
                  key={d.id || i}
                >
                  <button
                    type="button"
                    className="routine-day-toggle"
                    aria-expanded={expanded}
                    aria-controls={`editor-details-${i}`}
                    onClick={() => {
                      setDayOpen(i !== selected || !dayOpen);
                      setSelected(i);
                    }}
                  >
                    <span className="routine-day-name">
                      {dayLabel(days.length, i)}
                    </span>
                    <span className="routine-day-info">
                      <strong>{d.type || "Custom"}</strong>
                      <small>
                        {d.exercises.length
                          ? `${d.exercises.length} ${d.exercises.length === 1 ? "lift" : "lifts"}`
                          : "No lifts"}
                      </small>
                    </span>
                    <span className={`tag ${expanded ? "black" : ""}`}>
                      {expanded
                        ? "Editing"
                        : d.exercises.length
                          ? "Ready"
                          : "Rest"}
                    </span>
                    <Icon name="arrow" />
                  </button>
                  {expanded && dayEditor}
                </article>
              );
            })}
          </div>
          <div className="activation">
            <p>Past workouts stay the same.</p>
            <button
              className="btn primary"
              disabled={busy}
              onClick={requestSave}
            >
              <Icon name="check" />
              Save plan
            </button>
          </div>
        </>
      )}

      {error && (
        <p className="error mt-4" role="alert">
          {error}
        </p>
      )}
      {modal?.type === "picker" && (
        <Modal
          title="Add exercise"
          onClose={() => setModal(null)}
          footer={
            <button
              className="btn"
              onClick={() => {
                setCustomName(query);
                setError("");
                setModal({ type: "custom" });
              }}
            >
              <Icon name="plus" />
              New exercise
            </button>
          }
        >
          <div className="field">
            <label htmlFor="exercise-search">Search lifts</label>
            <input
              id="exercise-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="e.g. bench press"
              autoFocus
            />
          </div>
          <div className="search-results">
            {matches.map((e) => (
              <button key={e.id} onClick={() => addExercise(e)}>
                <span>
                  <strong>{e.name}</strong>
                  <small>
                    {e.group}
                    {e.custom ? " · Your lift" : ""}
                  </small>
                </span>
                <Icon name="plus" />
              </button>
            ))}
            {!matches.length && <p className="muted py-5">No lifts found.</p>}
          </div>
        </Modal>
      )}
      {modal?.type === "custom" && (
        <Modal
          title="New exercise"
          onClose={() => setModal(null)}
          footer={
            <>
              <button
                className="btn"
                onClick={() => setModal({ type: "picker" })}
              >
                Back
              </button>
              <button
                type="submit"
                form="new-exercise"
                className="btn primary"
                disabled={busy}
              >
                Next
              </button>
            </>
          }
        >
          <form id="new-exercise" onSubmit={createExercise}>
            <div className="field">
              <label htmlFor="custom-exercise">Exercise name</label>
              <input
                id="custom-exercise"
                maxLength={80}
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                required
                autoFocus
              />
            </div>
            <p className="hint mt-4">Saved to your exercise list.</p>
            {error && <p className="error mt-3">{error}</p>}
          </form>
        </Modal>
      )}
      {modal?.type === "add" && (
        <LiftSettings
          key={modal.exercise.key}
          exercise={modal.exercise}
          onClose={() => setModal(null)}
          onSave={appendExercise}
        />
      )}
      {modal?.type === "settings" && (
        <LiftSettings
          key={day.exercises[modal.index].key}
          exercise={day.exercises[modal.index]}
          onClose={() => setModal(null)}
          onSave={(e) => {
            updateDay({
              ...day,
              exercises: day.exercises.map((old, i) =>
                i === modal.index ? e : old,
              ),
            });
            setModal(null);
          }}
        />
      )}
      {modal?.type === "replace" && (
        <Modal
          title="Use this plan?"
          onClose={() => setModal(null)}
          footer={
            <>
              <button className="btn" onClick={() => setModal(null)}>
                Back
              </button>
              <button
                className="btn primary"
                disabled={busy}
                onClick={() => void save()}
              >
                Use new plan
              </button>
            </>
          }
        >
          <p>
            <strong>{name}</strong> will be your active plan.
          </p>
          <p className="muted mt-3">
            {base!.name} moves to history. Past workouts stay saved.
          </p>
        </Modal>
      )}
    </section>
  );
}
