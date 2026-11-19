import {
  chartSeries,
  type ExerciseSession,
  type ProgressMetric,
} from "@/lib/exercise-history";

const sampleWorkouts = [
  ["2026-04-06", 60, 8],
  ["2026-04-13", 62.5, 7],
  ["2026-04-20", 62.5, 9],
  ["2026-04-27", 65, 8],
] as const;

const sessions: ExerciseSession[] = [...sampleWorkouts]
  .reverse()
  .map(([date, load, reps]) => ({
    id: date,
    date,
    planName: "Sample routine",
    dayType: "Upper",
    dayLabel: "Monday",
    unit: "kg",
    kind: "resistance",
    sets: [
      { load, reps },
      { load: load - 5, reps: 8 },
    ],
  }));

const metrics = [
  {
    id: "strength",
    title: "Strength estimate",
    detail:
      "See how your estimated one-rep max changes based on the weight and reps you log.",
    unit: "kg",
    min: 70,
    max: 90,
  },
  {
    id: "load",
    title: "Heaviest weight",
    detail: "See the heaviest weight you lifted in a single set each session.",
    unit: "kg",
    min: 55,
    max: 70,
  },
  {
    id: "volume",
    title: "Total lifted",
    detail:
      "See how much work you did each session. Multiply weight by reps for each set, then add them up.",
    unit: "kg · reps",
    min: 0,
    max: 1200,
  },
] as const satisfies ReadonlyArray<{
  id: ProgressMetric;
  title: string;
  detail: string;
  unit: string;
  min: number;
  max: number;
}>;

const formatValue = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });

function MetricPreview({ metric }: { metric: (typeof metrics)[number] }) {
  const points = chartSeries(sessions, metric.id);
  const bars = metric.id === "volume";
  const y = (value: number) =>
    100 - ((value - metric.min) / (metric.max - metric.min)) * 86;
  const positions = points.map((point, index) => ({
    ...point,
    x: 56 + index * 62,
    y: y(point.value),
  }));
  const latest = points[points.length - 1];
  const values = points
    .map(({ value }) => `${formatValue.format(value)} ${metric.unit}`)
    .join(", ");

  return (
    <article className="landing-metric">
      <h3>{metric.title}</h3>
      <p className="landing-metric-detail">{metric.detail}</p>
      <figure className="landing-chart-preview">
        <figcaption>
          <span>Latest session</span>
          <strong>
            {formatValue.format(latest.value)} <small>{metric.unit}</small>
          </strong>
        </figcaption>
        <svg
          viewBox="0 0 284 128"
          role="img"
          aria-label={`${metric.title} across four April sessions: ${values}.`}
        >
          {[metric.max, (metric.max + metric.min) / 2, metric.min].map(
            (tick) => (
              <g key={tick}>
                <text x="34" y={y(tick) + 4} textAnchor="end">
                  {formatValue.format(tick)}
                </text>
                <line x1="42" x2="269" y1={y(tick)} y2={y(tick)} />
              </g>
            ),
          )}
          {bars ? (
            positions.map((point) => (
              <rect
                key={point.id}
                x={point.x - 10}
                y={point.y}
                width="20"
                height={100 - point.y}
                rx="2"
                className={point.id === latest.id ? "is-latest" : undefined}
              />
            ))
          ) : (
            <>
              <polyline
                points={positions
                  .map((point) => `${point.x},${point.y}`)
                  .join(" ")}
              />
              {positions.map((point) => (
                <circle
                  key={point.id}
                  cx={point.x}
                  cy={point.y}
                  r="3.5"
                  className={point.id === latest.id ? "is-latest" : undefined}
                />
              ))}
            </>
          )}
          <text x="42" y="120">
            Apr 6
          </text>
          <text x="269" y="120" textAnchor="end">
            Apr 27
          </text>
        </svg>
      </figure>
    </article>
  );
}

export function LandingProgress() {
  return (
    <section
      className="landing-progress"
      aria-labelledby="landing-progress-title"
    >
      <h2 id="landing-progress-title">See how your lifts change</h2>
      <p className="landing-progress-intro">
        Three ways to follow the same lift. Here’s an example using four bench
        press sessions.
      </p>
      <div className="landing-progress-grid">
        {metrics.map((metric) => (
          <MetricPreview key={metric.id} metric={metric} />
        ))}
      </div>
    </section>
  );
}
