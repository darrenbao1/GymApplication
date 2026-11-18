import Link from "next/link";
import { Brand } from "@/components/brand";
import { Icon } from "@/components/icon";

export default function Home() {
  return <><header className="landing-header"><Brand /><Link className="btn quiet" href="/sign-in">Log in <Icon name="arrow" /></Link></header>
    <main className="landing"><section className="hero"><div><p className="eyeline">Simple lift tracking</p><h1>Your lifts.<br />One place.</h1><p className="hero-copy">Build your split. Log your sets.<br />Pick up where you left off.</p><Link className="btn primary" href="/sign-in">Get started <Icon name="arrow" /></Link><p className="hint mt-4">With your Google account</p></div>
      <div className="ledger" aria-label="Example workout"><div className="flex items-center justify-between"><span className="muted text-sm">Monday / Upper</span><span className="tag black"><Icon name="train" /> Workout</span></div><h2 className="mt-5">Barbell bench press</h2><p className="muted text-xs mt-2">Example · 55 kg × 8</p><div className="ledger-row labels mt-5"><span>Set</span><span>kg</span><span>Reps</span><span /></div>{[1, 2, 3].map(n => <div className="ledger-row" key={n}><span className="muted mono text-xs">{n}</span><strong>{n === 3 ? "57.5" : "55"}</strong><strong>{n === 3 ? "6" : "8"}</strong><span className="done-mark"><Icon name="check" /></span></div>)}</div>
    </section><section className="feature-strip">{([["plan", "One active plan", "Your split, at your pace."], ["train", "Every set counts", "Weight, reps, done."], ["history", "Keep your history", "Past plans and workouts."]] as const).map(([icon, title, text]) => <div className="flex gap-3 items-center" key={title}><Icon name={icon} /><div><h3>{title}</h3><p className="muted text-xs mt-1">{text}</p></div></div>)}</section></main>
  </>;
}
