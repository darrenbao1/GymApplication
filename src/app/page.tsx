import Link from "next/link";
import { Brand } from "@/components/brand";
import { Icon } from "@/components/icon";
import { LandingProgress } from "@/components/landing-progress";

export default function Home() {
  return (
    <>
      <header className="landing-header">
        <Brand />
        <Link className="btn quiet" href="/sign-in">
          Log in <Icon name="arrow" />
        </Link>
      </header>
      <main className="landing">
        <section className="hero">
          <div className="landing-intro">
            <h1>
              Track your lifts.
              <br />
              See your progress.
            </h1>
            <p className="hero-copy">
              Plan your days. Log each set.
              <br />
              See what changed.
            </p>
            <Link className="btn primary" href="/sign-in">
              Start tracking <Icon name="arrow" />
            </Link>
          </div>
          <section className="ledger" aria-label="Sample workout preview">
            <div className="landing-preview-meta">
              <span>Monday / Upper</span>
              <span>Sample</span>
            </div>
            <h2>Barbell bench press</h2>
            <table className="landing-set-table">
              <thead>
                <tr>
                  <th scope="col">Set</th>
                  <th scope="col">Weight · kg</th>
                  <th scope="col">Reps</th>
                  <th scope="col">
                    <span className="sr-only">Status</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {[1, 2, 3].map((n) => (
                  <tr className={n === 3 ? "is-next" : ""} key={n}>
                    <td>{n}</td>
                    <td>{n === 3 ? "57.5" : "55"}</td>
                    <td>8</td>
                    <td>
                      <span
                        className={n === 3 ? "preview-next" : "preview-done"}
                        role="img"
                        aria-label={n === 3 ? "Next set" : "Completed"}
                      >
                        {n !== 3 && <Icon name="check" />}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="landing-preview-footer">
              <span>2 of 3 sets logged</span>
              <span>Next: set 3</span>
            </div>
          </section>
        </section>
        <section className="feature-strip">
          {(
            [
              ["plan", "One active plan", "Your split, at your pace"],
              ["train", "Every set counts", "Weight, reps, done"],
              ["history", "Keep your history", "Past plans and workouts"],
            ] as const
          ).map(([icon, title, text]) => (
            <div className="flex gap-3 items-center" key={title}>
              <Icon name={icon} />
              <div>
                <h3>{title}</h3>
                <p className="muted text-xs mt-1">{text}</p>
              </div>
            </div>
          ))}
        </section>
        <LandingProgress />
      </main>
    </>
  );
}
