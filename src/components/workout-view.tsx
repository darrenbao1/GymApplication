"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { DraftExercise, LoggedWorkout, WorkoutDraft } from "@/lib/training-types";
import { dayLabel, lastSet, stepLoad } from "@/lib/training-utils";
import { useTraining } from "./training-provider";
import { DayStrip } from "./plan-view";
import { Icon } from "./icon";
import { Modal } from "./modal";
import { RestCountdown, WorkoutClock, useWorkoutWakeLock } from "./workout-timers";
import { closeRestNotifications, useTimerPreferences } from "./timer-preferences";
import { formatDuration } from "@/lib/timer-display";

export function WorkoutView() {
  const { data, busy, mutate, navigate } = useTraining();
  const [selected, setSelected] = useState(0);
  const [finished, setFinished] = useState<LoggedWorkout | null>(null);
  const plan = data.activePlan;
  const index = Math.min(selected, (plan?.count || 1) - 1);
  const day = plan?.days[index];
  async function start() {
    if (!plan) return;
    try { await mutate({ action: "start-workout", planId: plan.id, expectedVersion: plan.version, dayIndex: index }); } catch { /* Shared error banner. */ }
  }
  return <section className="page-narrow"><header className="page-head"><div><h1>Workout</h1><p>{data.draft ? "Log each set. Tap ✓ when done." : "Pick a day to start."}</p></div>{data.draft && <span className="tag black"><Icon name="train" />In progress</span>}</header>
    {data.draft ? <WorkoutSession key={data.draft.id} initial={data.draft} onFinish={setFinished} /> : !plan ? <div className="empty"><h2>No plan yet</h2><p>Add a plan before your first workout.</p><button className="btn primary" onClick={() => void navigate("/plan/new")}><Icon name="plus" />Create plan</button></div> : <><div className="flex justify-between items-center"><h2 className="text-lg">{plan.name}</h2><span className="muted text-xs">{plan.count} days</span></div><DayStrip count={plan.count} days={plan.days} selected={index} onSelect={setSelected} />{day?.exercises.length ? <div className="panel"><div className="p-5 border-b border-[var(--border)]"><h2>{day.type}</h2><p className="hint mt-2">{dayLabel(plan.count, index)} · {day.exercises.length} lifts</p></div>{day.exercises.map((e, i) => <div className="exercise-row" key={e.key}><span className="muted mono text-xs">{i + 1}</span><div className="grow min-w-0"><h3>{e.name}</h3><p>Last: {lastSet(data.workouts, e.name, e.unit)}</p></div><span className="mono text-xs muted whitespace-nowrap">{e.sets} × {e.reps}</span></div>)}<div className="p-4"><button className="btn primary full" disabled={busy} onClick={() => void start()}><Icon name="train" />Start workout</button></div></div> : <div className="empty"><div className="round-icon"><Icon name="rest" /></div><h2>Rest day</h2><p>Pick another day when you’re ready.</p></div>}</>}
    {finished && <Modal title="Workout saved" onClose={() => setFinished(null)} footer={<><button className="btn" onClick={() => setFinished(null)}>Done</button><button className="btn primary" onClick={() => void navigate("/history")}>View history</button></>}><div className="round-icon"><Icon name="check" /></div><p className="text-center muted text-sm">{finished.dayType} · {finished.planName}</p><div className="summary-grid"><div><strong>{finished.exercises.reduce((n, e) => n + e.sets.length, 0)}</strong><small>sets logged</small></div><div><strong>{finished.exercises.length}</strong><small>lifts</small></div></div>{finished.durationSeconds !== null && <p className="workout-duration" data-testid="workout-duration"><strong className="mono">{formatDuration(finished.durationSeconds)}</strong><span>Workout time · includes rest</span></p>}<p className="hint text-center">Only checked sets were saved.</p></Modal>}
  </section>;
}

function WorkoutSession({ initial, onFinish }: { initial: WorkoutDraft; onFinish: (workout: LoggedWorkout) => void }) {
  const { data, mutate, busy, registerFlush, serverOffset } = useTraining();
  const { preferences, deviceId, enableAudio, stopAlert } = useTimerPreferences();
  useWorkoutWakeLock();
  const [exercises, setExercises] = useState(initial.exercises);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [discard, setDiscard] = useState(false);
  const items = useRef(initial.exercises);
  const version = useRef(initial.version);
  const revision = useRef(0);
  const savedRevision = useRef(0);
  const pending = useRef<Promise<void> | null>(null);
  const completedEvent = useRef<{ key: string; setIndex: number } | undefined>(undefined);
  const finishedAt = useRef<string | null>(null);
  const flush = useCallback(async () => {
    if (pending.current) return pending.current;
    const task = (async () => {
      setSaving(true); setSaveError("");
      try {
        while (savedRevision.current < revision.current) {
          const snapshotRevision = revision.current;
          const snapshot = structuredClone(items.current);
          const completion = completedEvent.current;
          const result = await mutate({ action: "save-draft", draftId: initial.id, expectedVersion: version.current, exercises: snapshot.map(e => ({ key: e.key, sets: e.sets })), timer: { autoRest: preferences.autoRest, deviceId: deviceId || undefined, completed: completion } });
          if (!result.draft || result.draft.id !== initial.id) throw new Error("This workout changed. Reload to continue.");
          version.current = result.draft.version;
          savedRevision.current = snapshotRevision;
          if (completedEvent.current === completion) completedEvent.current = undefined;
        }
      } catch (e) { setSaveError(e instanceof Error ? e.message : "Sets not saved. Please retry."); throw e; }
      finally { setSaving(false); }
    })();
    pending.current = task;
    try { await task; } finally { pending.current = null; }
  }, [initial.id, mutate, preferences.autoRest, deviceId]);
  useEffect(() => { registerFlush(flush); return () => registerFlush(null); }, [flush, registerFlush]);
  useEffect(() => {
    function beforeUnload(event: BeforeUnloadEvent) {
      if (revision.current > savedRevision.current) { event.preventDefault(); event.returnValue = ""; }
    }
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, []);
  function update(next: DraftExercise[]) {
    const completion = completedEvent.current;
    if (completion && !next.find(e => e.key === completion.key)?.sets[completion.setIndex]?.done) completedEvent.current = undefined;
    finishedAt.current = null;
    items.current = next; revision.current++; setExercises(next);
    void flush().catch(() => { /* Keep failed edits visible; Retry runs the same pending snapshot. */ });
  }
  function setValue(ex: number, set: number, key: "load" | "reps" | "done", value: number | boolean) {
    if (key === "done" && value === true && !items.current[ex].sets[set].done) {
      completedEvent.current = { key: items.current[ex].key, setIndex: set };
      if (preferences.sound) void enableAudio();
    }
    update(items.current.map((e, i) => i === ex ? { ...e, sets: e.sets.map((s, n) => n === set ? { ...s, [key]: value } : s) } : e));
  }
  const done = exercises.reduce((n, e) => n + e.sets.filter(s => s.done).length, 0);
  const total = exercises.reduce((n, e) => n + e.sets.length, 0);
  async function finish() {
    finishedAt.current ??= new Date(Math.max(Date.parse(initial.startedAt), Date.now() + serverOffset)).toISOString();
    stopAlert();
    try {
      await flush();
      const result = await mutate({ action: "finish-workout", draftId: initial.id, expectedVersion: version.current, finishedAt: finishedAt.current });
      const log = result.workouts.find(w => w.sourceDraftId === initial.id);
      if (log) { void closeRestNotifications(); onFinish(log); }
    } catch { /* Keep the draft and its sets visible on failure. */ }
  }
  async function discardWorkout() {
    stopAlert();
    try { await flush(); await mutate({ action: "discard-draft", draftId: initial.id, expectedVersion: version.current }); void closeRestNotifications(); }
    catch { setDiscard(false); }
  }
  return <><div className="section-head"><div><h2>{initial.dayType}</h2><p>{initial.dayLabel} · {initial.planName}</p></div><div className="workout-session-tools"><WorkoutClock startedAt={initial.startedAt} /><button className="text-button" onClick={() => setDiscard(true)}>Discard</button></div></div>
    <div className="draft-status" role="status">{saveError ? <><span className="error">Not saved</span><button className="text-button" onClick={() => void flush().catch(() => {})}>Retry</button><button className="text-button" onClick={() => location.reload()}>Reload</button></> : <><Icon name={saving ? "history" : "check"} />{saving ? "Saving sets…" : "Draft saved"}</>}</div>
    {saveError && <p className="error mb-4" role="alert">{saveError}</p>}
    {exercises.map((e, ei) => <section className="panel log-card" key={e.key}><header><div className="min-w-0"><h3>{e.name}</h3><p>Last: {lastSet(data.workouts, e.name, e.unit)}{e.kind === "assistance" ? " · Less help = harder" : ""}</p></div><span className="tag">{e.step} {e.unit === "level" ? "level step" : e.unit}</span></header><div className="set-table"><div className="set-row labels"><span>Set</span><span>{e.unit === "level" ? "Level" : `${e.kind === "assistance" ? "Support" : "Weight"} · ${e.unit}`}</span><span>Reps</span><span>Done</span></div>{e.sets.map((s, si) => <div className={`set-row ${s.done ? "checked" : ""}`} key={si}><span className="set-number">{si + 1}</span><div className="load-input"><button aria-label={`Decrease ${e.name} set ${si + 1} ${e.unit === "level" ? "level" : "weight"}`} onClick={() => setValue(ei, si, "load", stepLoad(s.load, e.step, -1))}>−</button><input aria-label={`${e.name} set ${si + 1} ${e.unit === "level" ? "level" : `weight in ${e.unit}`}`} type="number" inputMode={e.unit === "level" ? "numeric" : "decimal"} min="0" max="100000" step={e.unit === "level" ? 1 : .01} value={s.load} onChange={event => setValue(ei, si, "load", Math.max(0, Math.min(100000, e.unit === "level" ? Math.round(Number(event.target.value) || 0) : Math.round((Number(event.target.value) || 0) * 100) / 100)))} /><button aria-label={`Increase ${e.name} set ${si + 1} ${e.unit === "level" ? "level" : "weight"}`} onClick={() => setValue(ei, si, "load", stepLoad(s.load, e.step, 1))}>+</button></div><input className="reps" aria-label={`${e.name} set ${si + 1} reps`} type="number" inputMode="numeric" min="1" max="999" value={s.reps} onChange={event => setValue(ei, si, "reps", Math.max(1, Math.min(999, Math.round(Number(event.target.value) || 1))))} /><button className={`set-check ${s.done ? "complete" : ""}`} aria-pressed={s.done} aria-label={`${s.done ? "Unmark" : "Complete"} ${e.name} set ${si + 1}`} onClick={() => setValue(ei, si, "done", !s.done)}><Icon name="check" /></button></div>)}<div className="flex items-center justify-between pt-3"><button className="text-button" disabled={e.sets.length >= 30} onClick={() => update(items.current.map((old, i) => i === ei ? { ...old, sets: [...old.sets, { ...old.sets.at(-1)!, done: false }] } : old))}><Icon name="plus" />Add set</button>{e.sets.length > 1 && !e.sets.at(-1)!.done && <button className="icon-btn small-icon" aria-label={`Remove last set of ${e.name}`} onClick={() => update(items.current.map((old, i) => i === ei ? { ...old, sets: old.sets.slice(0, -1) } : old))}><Icon name="close" /></button>}</div></div></section>)}
    <RestCountdown flush={flush} />
    <div className="session-bar"><span className="text-xs">{done} / {total} sets</span><button className="btn primary" disabled={!done || busy || saving || Boolean(saveError)} onClick={() => void finish()}><Icon name="check" />Finish workout</button></div>
    {discard && <Modal title="Discard workout?" onClose={() => setDiscard(false)} footer={<><button className="btn" onClick={() => setDiscard(false)}>Keep going</button><button className="btn primary" disabled={busy} onClick={() => void discardWorkout()}>Discard workout</button></>}><p>These sets will not be added to history.</p></Modal>}
  </>;
}
