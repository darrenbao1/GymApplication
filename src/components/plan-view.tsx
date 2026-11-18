"use client";

import { useState } from "react";
import { useTraining } from "./training-provider";
import { Icon } from "./icon";
import { Modal } from "./modal";
import { dayLabel, formatLoad, lastSet, nextLoad, stepLoad } from "@/lib/training-utils";
import type { PlanExercise } from "@/lib/training-types";
import { localDate, suggestWorkout } from "@/lib/training-cycles";

export function PlanView() {
  const { data, busy, mutate, navigate } = useTraining();
  const [selected, setSelected] = useState<number|null>(null);
  const [menu, setMenu] = useState(false);
  const plan = data.activePlan;
  if (!plan) return <section className="page-narrow"><div className="page-head"><h1>My plan</h1></div><div className="empty"><div className="round-icon"><Icon name="plan" /></div><h2>No plan yet</h2><p>Choose your days and add your lifts.</p><button className="btn primary" onClick={() => void navigate("/plan/new")}><Icon name="plus" />Create plan</button></div></section>;
  const cycle=data.cycles.find(c=>c.planId===plan.id&&!c.closedAt);
  const suggested=cycle?suggestWorkout(cycle.days,plan.count===7,localDate(new Date(data.serverNow),cycle.timeZone)).dayIndex:0;
  const index = Math.min(selected??data.draft?.dayIndex??suggested??0, plan.days.length - 1);
  const day = plan.days[index];
  const completed=cycle?.days.some(d=>d.dayIndex===index&&d.status==="completed");
  async function start() {
    if (data.draft) { await navigate("/workout"); return; }
    if (!cycle) return;
    try { await mutate({ action: "start-workout", planId: plan!.id, expectedVersion: plan!.version, dayIndex: index, cycleId:cycle.id, expectedCycleVersion:cycle.version }); await navigate("/workout"); } catch { /* Shared error banner. */ }
  }
  async function adjust(liftIndex: number, direction: 1 | -1) {
    const days = structuredClone(plan!.days);
    const lift = days[index].exercises[liftIndex];
    lift.load = stepLoad(lift.load, lift.step, direction);
    try { await mutate({ action: "save-plan", planId: plan!.id, expectedActiveId: plan!.id, expectedVersion: plan!.version, name: plan!.name, days }); }
    catch { /* Shared error banner; stale writes never overwrite another tab. */ }
  }
  const edit = () => void navigate(`/plan/edit?day=${index}`);
  return <section className="plan-page"><div className="plan-top"><div><p className="muted text-xs">Your plan</p><h1 className="mt-2">{plan.name}</h1></div><button className="icon-btn" aria-label="Plan options" onClick={() => setMenu(true)}><Icon name="more" /></button></div>
    <div className="meta-pills"><span className="tag">{plan.count} days</span><span className="tag">{day.exercises[0]?.unit === "level" ? "Levels" : day.exercises[0]?.unit || data.profile.unit}</span><span className="tag"><Icon name="check" />1 active plan</span></div>
    <div className="flex justify-between muted text-xs mt-6"><span>Split</span><span>{index + 1} / {plan.count}</span></div><DayStrip count={plan.count} days={plan.days} selected={index} onSelect={setSelected} />
    <div className="section-head"><div><h2>{day.type}</h2><p>{day.exercises.length ? `${day.exercises.length} lifts · ${day.exercises.reduce((n, e) => n + e.sets, 0)} sets` : "Rest and recover"}</p></div><button className="icon-btn" aria-label="Edit this day" onClick={edit}><Icon name="edit" /></button></div>
    {day.exercises.length ? <div className="plan-cards">{day.exercises.map((e, i) => <LiftCard key={e.key} exercise={e} index={i} last={lastSet(data.workouts, e.name, e.unit)} onEdit={edit} disabled={busy || Boolean(data.draft)} onAdjust={direction => void adjust(i, direction)} />)}</div> : <div className="empty"><div className="round-icon"><Icon name="rest" /></div><h2>Rest day</h2></div>}
    <button className="plan-add" onClick={edit}><Icon name="plus" />Add exercise</button>
    <button className="past-row" onClick={() => void navigate("/history?view=plans")}><Icon name="folder" /><span><strong>Past plans</strong><small>{data.archivedPlans.length} saved</small></span><Icon name="arrow" /></button>
    <div className="plan-actions"><button className="btn primary grow" disabled={busy || (!data.draft && (!day.exercises.length || !cycle || completed))} onClick={() => void start()}><Icon name="train" />{data.draft ? "Resume workout" : completed ? "Done this cycle" : "Start workout"}</button><button className="icon-btn" aria-label="New plan" onClick={() => void navigate("/plan/new")}><Icon name="plus" /></button></div><p className="hint text-center mt-3">New plan? The current one moves to history.</p>
    {menu && <Modal title="Plan options" onClose={() => setMenu(false)}><div className="grid gap-3"><button className="btn" onClick={edit}><Icon name="edit" />Edit plan</button><button className="btn" onClick={() => void navigate("/plan/new")}><Icon name="plus" />New plan</button><button className="btn" onClick={() => void navigate("/history?view=plans")}><Icon name="folder" />Past plans</button></div></Modal>}
  </section>;
}

export function DayStrip({ count, days, selected, onSelect }: { count: number; days: { type: string }[]; selected: number; onSelect: (index: number) => void }) {
  return <div className="days" aria-label="Plan days">{days.map((d, i) => <button key={i} aria-pressed={selected === i} className={selected === i ? "selected" : ""} onClick={() => onSelect(i)}>{count === 7 ? dayLabel(count, i).slice(0, 3) : dayLabel(count, i)}<span className="opacity-40">/</span><strong>{d.type}</strong></button>)}</div>;
}

function LiftCard({ exercise: e, index, last, onEdit, disabled, onAdjust }: { exercise: PlanExercise; index: number; last: string; onEdit: () => void; disabled: boolean; onAdjust: (direction: 1 | -1) => void }) {
  const assisted = e.kind === "assistance";
  return <article className={`lift-card ${assisted ? "assisted" : ""}`}><div className="lift-top"><span className="lift-number">{index + 1}</span><div className="min-w-0 grow"><h3>{e.name}</h3><p>{e.group}</p></div><span className={`tag ${assisted ? "black" : ""}`}>{assisted ? <><Icon name="reverse" />Assisted</> : e.step < 2.5 ? "Small steps" : "Standard"}</span></div>
    {assisted ? <div className="assist-panel"><strong className="flex items-center gap-2 text-xs"><Icon name="reverse" />Less help = more work</strong><p>{e.unit === "level" ? "Lower the level for less band help." : "Lower the support weight to make it harder."}</p><div className="assist-values"><div><small>{e.unit === "level" ? "Level now" : "Support now"}</small><strong>{e.load}</strong>{e.unit !== "level" && <span> {e.unit}</span>}</div><Icon name="arrow" /><div><small>Next step</small><strong>{nextLoad(e)}</strong>{e.unit !== "level" && <span> {e.unit}</span>}</div></div><p className="text-xs">{e.sets} × {e.reps} · {e.rest}s rest · −{e.step} {e.unit}</p></div> : <div className="lift-metrics"><div><small>Sets × reps</small><strong>{e.sets} × {e.reps}</strong><span>Target</span></div><div><small>Rest</small><strong>{e.rest}s</strong><span>Between sets</span></div><div><small>Step</small><strong>+{e.step}</strong><span>{e.unit} / step</span></div></div>}
    {assisted && <div className="assist-stepper"><button className="icon-btn" disabled={disabled} onClick={() => onAdjust(-1)} aria-label="Less assistance">−</button><strong>{formatLoad(e.load, e.unit)}</strong><button className="icon-btn" disabled={disabled} onClick={() => onAdjust(1)} aria-label="More assistance">+</button><button className="icon-btn" onClick={onEdit} aria-label={`Edit ${e.name}`}><Icon name="settings" /></button></div>}
    <div className="lift-footer"><span><Icon name="history" />Last: {last}</span>{!assisted && <button className="icon-btn" onClick={onEdit} aria-label={`Edit ${e.name}`}><Icon name="settings" /></button>}</div>
  </article>;
}
