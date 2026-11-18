"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { useTraining } from "./training-provider";
import { dateLabel, dayLabel, formatLoad } from "@/lib/training-utils";
import { Icon } from "./icon";
import { Modal } from "./modal";
import { formatDuration } from "@/lib/timer-display";
import type { LoggedWorkout, TrainingPlan } from "@/lib/training-types";

export function HistoryView() {
  const { data, navigate } = useTraining();
  const search = useSearchParams();
  const [tab, setTab] = useState(search.get("view") === "plans" ? "plans" : "workouts");
  const [workout, setWorkout] = useState<LoggedWorkout | null>(null);
  const [plan, setPlan] = useState<TrainingPlan | null>(null);
  return <section className="page-narrow"><header className="page-head"><div><h1>History</h1><p>Your past workouts and plans.</p></div></header><div className="tabs" role="tablist" aria-label="History views"><button role="tab" aria-selected={tab === "workouts"} className={tab === "workouts" ? "current" : ""} onClick={() => setTab("workouts")}><Icon name="train" />Workouts <span>{data.workouts.length}</span></button><button role="tab" aria-selected={tab === "plans"} className={tab === "plans" ? "current" : ""} onClick={() => setTab("plans")}><Icon name="folder" />Past plans <span>{data.archivedPlans.length}</span></button></div>
    {tab === "workouts" ? data.workouts.length ? <div className="panel">{data.workouts.map(w => <article className="history-row" key={w.id}><div className="min-w-0"><h3>{w.dayType} <span className="muted text-xs">/ {w.dayLabel}</span></h3><p>{dateLabel(w.completedAt)} · {w.planName}<br />{w.exercises.length} lifts · {w.exercises.reduce((n, e) => n + e.sets.length, 0)} sets{w.durationSeconds !== null && <> · <span data-testid="workout-duration">{formatDuration(w.durationSeconds)}</span></>}</p></div><button className="icon-btn" aria-label={`View ${w.dayType} workout`} onClick={() => setWorkout(w)}><Icon name="arrow" /></button></article>)}</div> : <div className="empty"><h2>No workouts yet</h2><p>Finish a workout to start your history.</p><button className="btn" onClick={() => void navigate("/workout")}><Icon name="train" />Go train</button></div> : data.archivedPlans.length ? <div className="panel">{data.archivedPlans.map(p => <article className="history-row" key={p.id}><div className="min-w-0"><h3>{p.name}</h3><p>{p.count} days · {dateLabel(p.createdAt)} – {dateLabel(p.archivedAt!)}<br />{data.workouts.filter(w => w.planId === p.id).length} workouts</p></div><span className="tag">Archived</span><button className="icon-btn" aria-label={`View ${p.name}`} onClick={() => setPlan(p)}><Icon name="arrow" /></button></article>)}</div> : <div className="empty"><h2>No past plans</h2><p>Old plans will appear here.</p></div>}
    {workout && <Modal title={`${workout.dayType} / ${workout.dayLabel}`} onClose={() => setWorkout(null)}><p className="muted text-sm mb-5">{dateLabel(workout.completedAt)} · {workout.planName}</p>{workout.durationSeconds !== null && <p className="workout-duration" data-testid="workout-duration"><strong className="mono">{formatDuration(workout.durationSeconds)}</strong><span>Workout time · includes rest</span></p>}{workout.exercises.map(e => <div className="summary-lift" key={e.key}><h3>{e.name}</h3><p className="mono mt-3 text-sm">{e.sets.map((s, i) => <span className="block" key={i}>{i + 1}. {formatLoad(s.load, e.unit)}{e.kind === "assistance" ? " assistance" : ""} × {s.reps}</span>)}</p></div>)}</Modal>}
    {plan && <Modal title={plan.name} onClose={() => setPlan(null)}><span className="tag">Archived · Read-only</span><p className="muted mt-3 mb-4 text-sm">{dateLabel(plan.createdAt)} – {dateLabel(plan.archivedAt!)}</p>{plan.days.map((d, i) => <div className="summary-lift" key={i}><h3>{dayLabel(plan.count, i)} / {d.type}</h3><p className="muted mt-2 text-xs">{d.exercises.map(e => e.name).join(" · ") || "Rest"}</p></div>)}</Modal>}
  </section>;
}
