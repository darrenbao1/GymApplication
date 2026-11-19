"use client";
import { Icon } from "@/components/icon";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="page-narrow py-20">
      <div className="empty">
        <Icon name="rest" />
        <h1 className="mt-5">Could not load this page</h1>
        <p>Please try again in a moment.</p>
        <button className="btn primary" onClick={reset}>
          Try again
        </button>
      </div>
    </main>
  );
}
