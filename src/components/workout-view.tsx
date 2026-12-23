"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  DraftExercise,
  LoggedWorkout,
  WorkoutDraft,
} from "@/lib/training-types";
import { dateLabel, stepLoad } from "@/lib/training-utils";
import { useTraining } from "./training-provider";
import { NextWorkout } from "./next-workout";
import { Icon } from "./icon";
import { Modal } from "./modal";
import { WorkoutClock, useWorkoutWakeLock } from "./workout-timers";
import {
  closeRestNotifications,
  useTimerPreferences,
} from "./timer-preferences";
import { formatDuration } from "@/lib/timer-display";
import { useSearchParams } from "next/navigation";
import { nextSetTarget } from "@/lib/routine-overview";
import { exerciseSessions, newExerciseRecords } from "@/lib/exercise-history";
import { ExerciseHistory } from "./exercise-history";

export function WorkoutView() {
  const { data, navigate } = useTraining();
  const [finished, setFinished] = useState<LoggedWorkout | null>(null);
  const plan = data.activePlan;
  const records = finished ? newExerciseRecords(finished, data.workouts) : [];
  return (
    <section className={data.draft ? "workout-active" : "page-narrow"}>
      <header className="page-head">
        <div>
          <h1>Workout</h1>
          <p>
            {data.draft
              ? "Log each set. Tap ✓ when done."
              : "Your next session, ready."}
          </p>
        </div>
        {data.draft && (
          <span className="tag black">
            <Icon name="train" />
            In progress
          </span>
        )}
      </header>
      {data.draft ? (
        <WorkoutSession
          key={data.draft.id}
          initial={data.draft}
          onFinish={setFinished}
        />
      ) : !plan ? (
        <div className="empty">
          <h2>No plan yet</h2>
          <p>Add a plan before your first workout.</p>
          <button
            className="btn primary"
            onClick={() => void navigate("/plan/new")}
          >
            <Icon name="plus" />
            Create plan
          </button>
        </div>
      ) : (
        <NextWorkout />
      )}
      {finished && (
        <Modal
          title="Workout saved"
          onClose={() => setFinished(null)}
          footer={
            <>
              <button className="btn" onClick={() => setFinished(null)}>
                Done
              </button>
              <button
                className="btn primary"
                onClick={() => void navigate("/history")}
              >
                View history
              </button>
            </>
          }
        >
          <div className="round-icon">
            <Icon name="check" />
          </div>
          <p className="text-center muted text-sm">
            {finished.dayType} · {finished.planName}
          </p>
          <div className="summary-grid">
            <div>
              <strong>
                {finished.exercises.reduce((n, e) => n + e.sets.length, 0)}
              </strong>
              <small>sets logged</small>
            </div>
            <div>
              <strong>{finished.exercises.length}</strong>
              <small>lifts</small>
            </div>
          </div>
          {finished.durationSeconds !== null && (
            <p className="workout-duration" data-testid="workout-duration">
              <strong className="mono">
                {formatDuration(finished.durationSeconds)}
              </strong>
              <span>Workout time · includes rest</span>
            </p>
          )}
          {records.length > 0 && (
            <div className="new-records" aria-label="New exercise records">
              {records.map((record) => (
                <p key={record.key}>
                  <Icon name="chart" />
                  <span>
                    <strong>{record.label}</strong> · {record.name}
                    <small>
                      {record.load} {record.unit} × {record.reps}
                    </small>
                  </span>
                </p>
              ))}
            </div>
          )}
          <p className="hint text-center">Only checked sets were saved.</p>
        </Modal>
      )}
    </section>
  );
}

function WorkoutSession({
  initial,
  onFinish,
}: {
  initial: WorkoutDraft;
  onFinish: (workout: LoggedWorkout) => void;
}) {
  const {
    data,
    mutate,
    busy,
    registerFlush,
    serverOffset,
    restReturnId,
    clearRestReturn,
    refreshRestTimer,
  } = useTraining();
  const { preferences, deviceId, enableAudio, stopAlert } =
    useTimerPreferences();
  useWorkoutWakeLock();
  const [exercises, setExercises] = useState(initial.exercises);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [discard, setDiscard] = useState(false);
  const [historyExercise, setHistoryExercise] = useState<DraftExercise | null>(
    null,
  );
  const items = useRef(initial.exercises);
  const version = useRef(initial.version);
  const revision = useRef(0);
  const savedRevision = useRef(0);
  const pending = useRef<Promise<void> | null>(null);
  const completedEvent = useRef<{ key: string; setIndex: number } | undefined>(
    undefined,
  );
  const finishedAt = useRef<string | null>(null);
  const search = useSearchParams();
  const restFromUrl = search.get("rest");
  const handledRest = useRef(new Set<string>());
  const [nextSet, setNextSet] = useState<{
    key: string;
    setIndex: number;
  } | null>(null);
  const setRows = useRef(new Map<string, HTMLDivElement>());
  const flush = useCallback(async () => {
    if (pending.current) return pending.current;
    const task = (async () => {
      setSaving(true);
      setSaveError("");
      try {
        while (savedRevision.current < revision.current) {
          const snapshotRevision = revision.current;
          const snapshot = structuredClone(items.current);
          const completion = completedEvent.current;
          const result = await mutate({
            action: "save-draft",
            draftId: initial.id,
            expectedVersion: version.current,
            exercises: snapshot.map((e) => ({ key: e.key, sets: e.sets })),
            timer: {
              autoRest: preferences.autoRest,
              deviceId: deviceId || undefined,
              completed: completion,
            },
          });
          if (!result.draft || result.draft.id !== initial.id)
            throw new Error("This workout changed. Reload to continue.");
          version.current = result.draft.version;
          savedRevision.current = snapshotRevision;
          if (completedEvent.current === completion)
            completedEvent.current = undefined;
        }
      } catch (e) {
        setSaveError(
          e instanceof Error ? e.message : "Sets not saved. Please retry.",
        );
        throw e;
      } finally {
        setSaving(false);
      }
    })();
    pending.current = task;
    try {
      await task;
    } finally {
      pending.current = null;
    }
  }, [initial.id, mutate, preferences.autoRest, deviceId]);
  useEffect(() => {
    registerFlush(flush);
    return () => registerFlush(null);
  }, [flush, registerFlush]);
  useEffect(() => {
    let disposed = false;
    async function returnToSet(timerId: unknown) {
      if (
        typeof timerId !== "string" ||
        !/^[A-Za-z0-9_-]{1,100}$/.test(timerId) ||
        !deviceId ||
        handledRest.current.has(timerId)
      )
        return;
      try {
        // Save edits before focusing this window's authoritative workout state.
        await flush();
        if (disposed) return;
        const savedRevision = revision.current;
        const response = await fetch(
          `/api/rest/${encodeURIComponent(timerId)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ draftId: initial.id, deviceId }),
            cache: "no-store",
          },
        );
        if (!response.ok || disposed) return;
        const { target } = await response.json();
        if (
          !target ||
          target.draftId !== initial.id ||
          target.deviceId !== deviceId ||
          disposed
        ) {
          clearRestReturn(timerId);
          return;
        }
        if (handledRest.current.has(timerId)) return;
        handledRest.current.add(timerId);
        // The server validates and acknowledges under the same user lock as
        // cancel/replace. Edits made while the request runs win over auto-scroll.
        void refreshRestTimer();
        if (revision.current !== savedRevision) {
          clearRestReturn(timerId);
          return;
        }
        const next = nextSetTarget(
          items.current,
          target.exerciseKey,
          target.setIndex,
        );
        stopAlert();
        await closeRestNotifications(timerId);
        if (!next || disposed) {
          clearRestReturn(timerId);
          return;
        }
        setNextSet(next);
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => {
            if (!disposed)
              setRows.current
                .get(`${next.key}:${next.previousIndex ?? next.setIndex}`)
                ?.scrollIntoView({ block: "start", behavior: "instant" });
            resolve();
          }),
        );
        clearRestReturn(timerId);
      } catch {
        handledRest.current.delete(
          timerId,
        ); /* Preserve the draft and retry from a later tap. */
      }
    }
    void returnToSet(restReturnId || restFromUrl);
    return () => {
      disposed = true;
    };
  }, [
    restFromUrl,
    restReturnId,
    clearRestReturn,
    refreshRestTimer,
    initial.id,
    deviceId,
    flush,
    stopAlert,
  ]);
  useEffect(() => {
    if (!nextSet) return;
    const timer = setTimeout(() => setNextSet(null), 5000);
    return () => clearTimeout(timer);
  }, [nextSet]);
  useEffect(() => {
    function beforeUnload(event: BeforeUnloadEvent) {
      if (revision.current > savedRevision.current) {
        event.preventDefault();
        event.returnValue = "";
      }
    }
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, []);
  function update(next: DraftExercise[]) {
    const completion = completedEvent.current;
    if (
      completion &&
      !next.find((e) => e.key === completion.key)?.sets[completion.setIndex]
        ?.done
    )
      completedEvent.current = undefined;
    finishedAt.current = null;
    items.current = next;
    revision.current++;
    setExercises(next);
    void flush().catch(() => {
      /* Keep failed edits visible; Retry runs the same pending snapshot. */
    });
  }
  function setValue(
    ex: number,
    set: number,
    key: "load" | "reps" | "done",
    value: number | boolean,
  ) {
    if (key === "done" && value === true && !items.current[ex].sets[set].done) {
      completedEvent.current = { key: items.current[ex].key, setIndex: set };
      if (preferences.sound) void enableAudio();
    }
    update(
      items.current.map((e, i) =>
        i === ex
          ? {
              ...e,
              sets: e.sets.map((s, n) =>
                n === set ? { ...s, [key]: value } : s,
              ),
            }
          : e,
      ),
    );
  }
  async function openHistory(exercise: DraftExercise) {
    try {
      await flush();
      setHistoryExercise(
        items.current.find((e) => e.key === exercise.key) || exercise,
      );
    } catch {
      /* Keep failed edits visible. */
    }
  }
  const done = exercises.reduce(
    (n, e) => n + e.sets.filter((s) => s.done).length,
    0,
  );
  const total = exercises.reduce((n, e) => n + e.sets.length, 0);
  async function finish() {
    finishedAt.current ??= new Date(
      Math.max(Date.parse(initial.startedAt), Date.now() + serverOffset),
    ).toISOString();
    stopAlert();
    try {
      await flush();
      const result = await mutate({
        action: "finish-workout",
        draftId: initial.id,
        expectedVersion: version.current,
        finishedAt: finishedAt.current,
      });
      const log = result.workouts.find((w) => w.sourceDraftId === initial.id);
      if (log) {
        void closeRestNotifications();
        onFinish(log);
      }
    } catch {
      /* Keep the draft and its sets visible on failure. */
    }
  }
  async function discardWorkout() {
    stopAlert();
    try {
      await flush();
      await mutate({
        action: "discard-draft",
        draftId: initial.id,
        expectedVersion: version.current,
      });
      void closeRestNotifications();
    } catch {
      setDiscard(false);
    }
  }
  return (
    <>
      <div className="session-heading">
        <div className="section-head">
          <div>
            <h2>{initial.dayType}</h2>
            <p>
              {initial.dayLabel} · {initial.planName}
            </p>
            <p className="hint">Started {dateLabel(initial.startedAt)}</p>
          </div>
          <div className="workout-session-tools">
            <WorkoutClock startedAt={initial.startedAt} />
            <button className="text-button" onClick={() => setDiscard(true)}>
              Discard
            </button>
          </div>
        </div>
        <div className="draft-status" role="status">
          {saveError ? (
            <>
              <span className="error">Not saved</span>
              <button
                className="text-button"
                onClick={() => void flush().catch(() => {})}
              >
                Retry
              </button>
              <button className="text-button" onClick={() => location.reload()}>
                Reload
              </button>
            </>
          ) : (
            <>
              <Icon name={saving ? "history" : "check"} />
              {saving ? "Saving sets…" : "Draft saved"}
            </>
          )}
        </div>
      </div>
      {saveError && (
        <p className="error mb-4" role="alert">
          {saveError}
        </p>
      )}
      <div className="log-grid">
        {exercises.map((e, ei) => (
          <section className="panel log-card" key={e.key}>
            <header>
              <div className="min-w-0">
                <h3>{e.name}</h3>
                <ExerciseHistoryLink
                  exercise={e}
                  workouts={data.workouts}
                  onOpen={() => void openHistory(e)}
                />
              </div>
              <span className="tag">
                {e.step} {e.unit === "level" ? "level step" : e.unit}
              </span>
            </header>
            <div className="set-table">
              <div className="set-row labels">
                <span>Set</span>
                <span>
                  {e.unit === "level"
                    ? "Level"
                    : `${e.kind === "assistance" ? "Support" : "Weight"} · ${e.unit}`}
                </span>
                <span>Reps</span>
                <span>Done</span>
              </div>
              {e.sets.map((s, si) => (
                <div
                  ref={(node) => {
                    const key = `${e.key}:${si}`;
                    if (node) setRows.current.set(key, node);
                    else setRows.current.delete(key);
                  }}
                  data-set-key={`${e.key}:${si}`}
                  className={`set-row ${s.done ? "checked" : ""} ${nextSet?.key === e.key && nextSet.setIndex === si ? "next-set" : ""}`}
                  key={si}
                >
                  <span className="set-number">{si + 1}</span>
                  <div className="load-input">
                    <button
                      aria-label={`Decrease ${e.name} set ${si + 1} ${e.unit === "level" ? "level" : "weight"}`}
                      onClick={() =>
                        setValue(ei, si, "load", stepLoad(s.load, e.step, -1))
                      }
                    >
                      −
                    </button>
                    <input
                      aria-label={`${e.name} set ${si + 1} ${e.unit === "level" ? "level" : `weight in ${e.unit}`}`}
                      type="number"
                      inputMode={e.unit === "level" ? "numeric" : "decimal"}
                      min="0"
                      max="100000"
                      step={e.unit === "level" ? 1 : 0.01}
                      value={s.load}
                      onChange={(event) =>
                        setValue(
                          ei,
                          si,
                          "load",
                          Math.max(
                            0,
                            Math.min(
                              100000,
                              e.unit === "level"
                                ? Math.round(Number(event.target.value) || 0)
                                : Math.round(
                                    (Number(event.target.value) || 0) * 100,
                                  ) / 100,
                            ),
                          ),
                        )
                      }
                    />
                    <button
                      aria-label={`Increase ${e.name} set ${si + 1} ${e.unit === "level" ? "level" : "weight"}`}
                      onClick={() =>
                        setValue(ei, si, "load", stepLoad(s.load, e.step, 1))
                      }
                    >
                      +
                    </button>
                  </div>
                  <div className="load-input reps-input">
                    <button
                      type="button"
                      aria-label={`Decrease ${e.name} set ${si + 1} reps`}
                      disabled={s.reps <= 1}
                      onClick={() =>
                        setValue(ei, si, "reps", Math.max(1, s.reps - 1))
                      }
                    >
                      −
                    </button>
                    <input
                      className="reps"
                      aria-label={`${e.name} set ${si + 1} reps`}
                      type="number"
                      inputMode="numeric"
                      min="1"
                      max="999"
                      step="1"
                      value={s.reps}
                      onChange={(event) =>
                        setValue(
                          ei,
                          si,
                          "reps",
                          Math.max(
                            1,
                            Math.min(
                              999,
                              Math.round(Number(event.target.value) || 1),
                            ),
                          ),
                        )
                      }
                    />
                    <button
                      type="button"
                      aria-label={`Increase ${e.name} set ${si + 1} reps`}
                      disabled={s.reps >= 999}
                      onClick={() =>
                        setValue(ei, si, "reps", Math.min(999, s.reps + 1))
                      }
                    >
                      +
                    </button>
                  </div>
                  <button
                    className={`set-check ${s.done ? "complete" : ""}`}
                    aria-pressed={s.done}
                    aria-label={`${s.done ? "Unmark" : "Complete"} ${e.name} set ${si + 1}`}
                    onClick={() => setValue(ei, si, "done", !s.done)}
                  >
                    <Icon name="check" />
                  </button>
                </div>
              ))}
              <div className="flex items-center justify-between pt-3">
                <button
                  className="text-button"
                  disabled={e.sets.length >= 30}
                  onClick={() =>
                    update(
                      items.current.map((old, i) =>
                        i === ei
                          ? {
                              ...old,
                              sets: [
                                ...old.sets,
                                { ...old.sets.at(-1)!, done: false },
                              ],
                            }
                          : old,
                      ),
                    )
                  }
                >
                  <Icon name="plus" />
                  Add set
                </button>
                {e.sets.length > 1 && !e.sets.at(-1)!.done && (
                  <button
                    className="icon-btn small-icon"
                    aria-label={`Remove last set of ${e.name}`}
                    onClick={() =>
                      update(
                        items.current.map((old, i) =>
                          i === ei
                            ? { ...old, sets: old.sets.slice(0, -1) }
                            : old,
                        ),
                      )
                    }
                  >
                    <Icon name="close" />
                  </button>
                )}
              </div>
            </div>
          </section>
        ))}
      </div>
      <div className="session-bar">
        <span className="text-xs">
          {done} / {total} sets
        </span>
        <button
          className="btn primary"
          disabled={!done || busy || saving || Boolean(saveError)}
          onClick={() => void finish()}
        >
          <Icon name="check" />
          Finish workout
        </button>
      </div>
      {historyExercise && (
        <ExerciseHistory
          exercise={historyExercise}
          workouts={data.workouts}
          now={data.serverNow}
          onClose={() => setHistoryExercise(null)}
        />
      )}
      {discard && (
        <Modal
          title="Discard workout?"
          onClose={() => setDiscard(false)}
          footer={
            <>
              <button className="btn" onClick={() => setDiscard(false)}>
                Keep going
              </button>
              <button
                className="btn primary danger"
                disabled={busy}
                onClick={() => void discardWorkout()}
              >
                Discard workout
              </button>
            </>
          }
        >
          <p>These sets will not be added to history.</p>
        </Modal>
      )}
    </>
  );
}

function ExerciseHistoryLink({
  exercise,
  workouts,
  onOpen,
}: {
  exercise: DraftExercise;
  workouts: LoggedWorkout[];
  onOpen: () => void;
}) {
  const last = exerciseSessions(workouts, exercise)[0];
  return (
    <button
      className="exercise-history-link"
      aria-label={`History for ${exercise.name}`}
      onClick={onOpen}
    >
      <Icon name="history" />
      {last
        ? `Last session · ${dateLabel(last.date)} · ${last.sets.length} ${last.sets.length === 1 ? "set" : "sets"}`
        : "Exercise history"}
    </button>
  );
}
