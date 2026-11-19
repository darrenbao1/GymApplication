"use client";

import { useMemo, useState } from "react";
import type { LoggedWorkout } from "@/lib/training-types";
import {
  chartSeries,
  exerciseRecords,
  exerciseSessions,
} from "@/lib/exercise-history";
import type {
  ExercisePoint,
  ExerciseSession,
  ExerciseTarget,
  ProgressMetric,
} from "@/lib/exercise-history";
import { addDays, localDate } from "@/lib/training-cycles";
import { dateLabel, formatLoad } from "@/lib/training-utils";
import { Modal } from "./modal";
import { Icon } from "./icon";

export function ExerciseHistory({
  exercise,
  workouts,
  now,
  onClose,
}: {
  exercise: ExerciseTarget;
  workouts: LoggedWorkout[];
  now: string;
  onClose: () => void;
}) {
  const sessions = useMemo(
    () => exerciseSessions(workouts, exercise),
    [workouts, exercise],
  );
  const [tab, setTab] = useState<"last" | "progress">("last");
  const [index, setIndex] = useState(0);
  const [range, setRange] = useState("90");
  const assisted = exercise.kind === "assistance" || exercise.unit === "level";
  const [metric, setMetric] = useState<ProgressMetric>(
    assisted ? "load" : "strength",
  );
  const [activeId, setActiveId] = useState<string | null>(null);
  const selected = sessions[Math.min(index, sessions.length - 1)];
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const today = localDate(new Date(now), zone),
    start = range === "all" ? "0000-01-01" : addDays(today, 1 - Number(range));
  const visible = sessions.filter((s) => {
    const date = localDate(new Date(s.date), zone);
    return date >= start && date <= today;
  });
  const points = chartSeries(visible, metric);
  const active = points.find((p) => p.id === activeId) || points.at(-1);
  const activeSession = sessions.find((s) => s.id === active?.id);
  const records = exerciseRecords(sessions, 0);
  const bestStrength = chartSeries(sessions, "strength").sort(
    (a, b) => b.value - a.value,
  )[0];
  const metricTitle =
    metric === "strength"
      ? "Strength estimate"
      : metric === "volume"
        ? "Total lifted"
        : assisted
          ? "Least assistance"
          : "Heaviest weight";
  const valueLabel = (value: number) =>
    formatLoad(Number(value.toFixed(1)), exercise.unit) +
    (metric === "volume" ? " · reps" : "");
  const loadTitle =
    exercise.kind === "assistance" ? "Least assistance" : "Heaviest set";
  return (
    <Modal
      title={exercise.name}
      className="exercise-history-sheet"
      onClose={onClose}
      headerContent={
        <div className="exercise-history-heading">
          <p className="hint history-unit">
            {exercise.unit === "level" ? "Band levels" : exercise.unit}
            {exercise.kind === "assistance" ? " · Assisted" : ""} · Finished
            sessions
          </p>
          <div
            className="tabs exercise-history-tabs"
            role="tablist"
            aria-label="Exercise history views"
          >
            <button
              role="tab"
              aria-selected={tab === "last"}
              className={tab === "last" ? "current" : ""}
              onClick={() => setTab("last")}
            >
              <Icon name="history" />
              Last session
            </button>
            <button
              role="tab"
              aria-selected={tab === "progress"}
              className={tab === "progress" ? "current" : ""}
              onClick={() => setTab("progress")}
            >
              <Icon name="chart" />
              Progress
            </button>
          </div>
        </div>
      }
    >
      {!sessions.length ? (
        <div className="exercise-history-empty">
          <Icon name="history" />
          <h3>No history yet</h3>
          <p>Finish this exercise in a workout to see it here.</p>
        </div>
      ) : tab === "last" ? (
        <>
          <div className="exercise-session-nav">
            <button
              className="icon-btn"
              aria-label="Older exercise session"
              disabled={index >= sessions.length - 1}
              onClick={() => setIndex((i) => i + 1)}
            >
              <Icon name="back" />
            </button>
            <div>
              <strong>{dateLabel(selected.date)}</strong>
              <small>
                {new Date(selected.date).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })}{" "}
                ·{" "}
                {index === 0
                  ? "Last session"
                  : `${index + 1} of ${sessions.length}`}
              </small>
            </div>
            <button
              className="icon-btn"
              aria-label="Newer exercise session"
              disabled={index === 0}
              onClick={() => setIndex((i) => i - 1)}
            >
              <Icon name="arrow" />
            </button>
          </div>
          <p className="hint mb-4">
            {selected.planName} · {selected.dayType}
          </p>
          <ExerciseSets session={selected} />
        </>
      ) : (
        <>
          <div className="exercise-chart-controls">
            <label className="field">
              <span>Show</span>
              <select
                aria-label="Progress metric"
                value={metric}
                onChange={(e) => setMetric(e.target.value as ProgressMetric)}
              >
                {assisted ? (
                  <option value="load">Least assistance</option>
                ) : (
                  <>
                    <option value="strength">Strength estimate</option>
                    <option value="load">Heaviest weight</option>
                    <option value="volume">Total lifted</option>
                  </>
                )}
              </select>
            </label>
            <label className="field">
              <span>Period</span>
              <select
                aria-label="Exercise history period"
                value={range}
                onChange={(e) => setRange(e.target.value)}
              >
                <option value="30">30 days</option>
                <option value="90">90 days</option>
                <option value="all">All time</option>
              </select>
            </label>
          </div>
          {active && (
            <div className="exercise-progress-value">
              <small>{metricTitle}</small>
              <strong>{valueLabel(active.value)}</strong>
              {active.set && (
                <span>
                  {metric === "strength" ? "From " : ""}
                  {formatLoad(active.set.load, exercise.unit)} ×{" "}
                  {active.set.reps}
                </span>
              )}
            </div>
          )}
          <p className="hint mt-4">
            {metric === "strength"
              ? "From weight and reps. Higher-rep sets are less precise."
              : metric === "volume"
                ? "Weight × reps across all sets. More sets also increase this total."
                : assisted
                  ? "Lowest assistance used in a set. Less help = more work."
                  : "Heaviest weight used in a set. Check its reps below."}
          </p>
          {points.length ? (
            <>
              <ProgressChart
                points={points}
                activeId={active?.id || ""}
                onSelect={setActiveId}
                integer={exercise.unit === "level"}
                label={metricTitle}
                valueLabel={valueLabel}
                unit={exercise.unit}
                bars={metric === "volume"}
                assisted={assisted}
              />
              <p className="hint">
                {points.length} {points.length === 1 ? "session" : "sessions"} ·
                Tap a point to see its sets.
              </p>
            </>
          ) : (
            <div className="exercise-history-empty compact">
              <p>
                No {metric === "strength" ? "weighted sets" : "sessions"} in
                this period.
              </p>
              <p>
                Try another{" "}
                {metric === "strength" ? "chart or period" : "period"}.
              </p>
            </div>
          )}
          {activeSession && active && (
            <div className="chart-session-detail">
              <h3>{dateLabel(activeSession.date)}</h3>
              <p className="hint mt-1">
                {activeSession.planName} · {activeSession.dayType}
              </p>
              <ExerciseSets session={activeSession} />
            </div>
          )}
          <div className="exercise-record-heading">
            <h3>Records</h3>
            <span className="hint">All time</span>
          </div>
          <div className="exercise-records">
            <div>
              <small>{loadTitle}</small>
              <strong>
                {records.top
                  ? `${formatLoad(records.top.load, exercise.unit)} × ${records.top.reps}`
                  : "—"}
              </strong>
              {records.top && <span>{dateLabel(records.top.date)}</span>}
            </div>
            {!assisted && (
              <div>
                <small>Best strength estimate</small>
                <strong>
                  {bestStrength
                    ? formatLoad(
                        Number(bestStrength.value.toFixed(1)),
                        exercise.unit,
                      )
                    : "—"}
                </strong>
                {bestStrength && <span>{dateLabel(bestStrength.date)}</span>}
              </div>
            )}
          </div>
        </>
      )}
    </Modal>
  );
}

function ExerciseSets({ session }: { session: ExerciseSession }) {
  return (
    <table className="exercise-history-table">
      <thead>
        <tr>
          <th>Set</th>
          <th>
            {session.unit === "level"
              ? "Level"
              : session.kind === "assistance"
                ? `Support · ${session.unit}`
                : `Weight · ${session.unit}`}
          </th>
          <th>Reps</th>
        </tr>
      </thead>
      <tbody>
        {session.sets.map((row, i) => (
          <tr key={i}>
            <td>{i + 1}</td>
            <td>{row.load}</td>
            <td>{row.reps}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ProgressChart({
  points,
  activeId,
  onSelect,
  integer,
  label,
  valueLabel,
  unit,
  bars,
  assisted,
}: {
  points: ExercisePoint[];
  activeId: string;
  onSelect: (id: string) => void;
  integer: boolean;
  label: string;
  valueLabel: (value: number) => string;
  unit: ExerciseTarget["unit"];
  bars: boolean;
  assisted: boolean;
}) {
  const values = points.map((p) => p.value),
    low = Math.min(...values),
    high = Math.max(...values);
  const min = bars
    ? 0
    : integer
      ? Math.max(0, Math.floor(low - 1))
      : Math.max(0, low - (high - low || 1) * 0.15);
  const max = integer ? Math.ceil(high + 1) : high + (high - low || 1) * 0.15;
  const first = Date.parse(points[0].date),
    last = Date.parse(points.at(-1)!.date);
  const x = (point: ExercisePoint, i: number) =>
    points.length === 1
      ? 190
      : bars
        ? 52 + (i / (points.length - 1)) * 274
        : 38 +
          (last === first
            ? i / (points.length - 1)
            : (Date.parse(point.date) - first) / (last - first)) *
            300;
  const y = (value: number) => 150 - ((value - min) / (max - min)) * 125;
  const ticks = [
    ...new Set(
      [min, (min + max) / 2, max].map((v) =>
        integer ? Math.round(v) : Number(v.toFixed(2)),
      ),
    ),
  ];
  return (
    <div className={`exercise-chart ${assisted ? "assistance-chart" : ""}`}>
      <svg viewBox="0 0 360 190" role="group" aria-label={`${label} over time`}>
        {ticks.map((value) => (
          <g key={value}>
            <line
              x1="38"
              x2="338"
              y1={y(value)}
              y2={y(value)}
              className="chart-grid"
            />
            <text x="30" y={y(value) + 4} textAnchor="end">
              {new Intl.NumberFormat(undefined, {
                notation: "compact",
                maximumFractionDigits: 1,
              }).format(value)}
            </text>
          </g>
        ))}
        <text x="38" y="178">
          {new Date(points[0].date).toLocaleDateString([], {
            day: "numeric",
            month: "short",
          })}
        </text>
        <text x="338" y="178" textAnchor="end">
          {new Date(points.at(-1)!.date).toLocaleDateString([], {
            day: "numeric",
            month: "short",
          })}
        </text>
        {points.map((point, i) =>
          point.id === activeId && !bars ? (
            <line
              key={point.id}
              className="chart-guide"
              x1={x(point, i)}
              x2={x(point, i)}
              y1="22"
              y2="154"
            />
          ) : null,
        )}
        {!bars && points.length > 1 && (
          <polyline
            points={points.map((p, i) => `${x(p, i)},${y(p.value)}`).join(" ")}
            fill="none"
            className="chart-line"
            strokeWidth="2"
          />
        )}
        {points.map((point, i) => (
          <g
            key={point.id}
            role="button"
            tabIndex={0}
            aria-label={`${dateLabel(point.date)}: ${label}, ${valueLabel(point.value)}${point.set ? `, ${formatLoad(point.set.load, unit)} × ${point.set.reps}` : ""}`}
            aria-pressed={activeId === point.id}
            data-testid="history-chart-point"
            onClick={() => onSelect(point.id)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSelect(point.id);
              }
            }}
          >
            <circle
              cx={x(point, i)}
              cy={y(point.value)}
              r="14"
              fill="transparent"
            />
            {bars ? (
              <rect
                className={`chart-bar ${activeId === point.id ? "selected" : ""}`}
                x={x(point, i) - Math.min(12, 100 / points.length)}
                y={y(point.value)}
                width={Math.min(24, 200 / points.length)}
                height={Math.max(2, 150 - y(point.value))}
                rx="2"
              />
            ) : (
              <>
                {activeId === point.id && (
                  <circle
                    className="chart-halo"
                    cx={x(point, i)}
                    cy={y(point.value)}
                    r="10"
                  />
                )}
                <circle
                  className={`chart-point ${activeId === point.id ? "selected" : ""}`}
                  cx={x(point, i)}
                  cy={y(point.value)}
                  r={activeId === point.id ? 4.5 : 3.5}
                  strokeWidth="2"
                  pointerEvents="none"
                />
              </>
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}
