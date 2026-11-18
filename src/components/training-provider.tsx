"use client";

import { createContext, useCallback, useContext, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { TrainingCommand, TrainingData } from "@/lib/training-types";

export class ApiError extends Error { constructor(message: string, public status: number) { super(message); } }
interface Context {
  data: TrainingData; busy: boolean; error: string; setError: (error: string) => void;
  mutate: (command: TrainingCommand) => Promise<TrainingData>;
  navigate: (path: string) => Promise<void>;
  registerFlush: (flush: (() => Promise<void>) | null) => void;
}
const TrainingContext = createContext<Context | null>(null);

export function TrainingProvider({ initial, children }: { initial: TrainingData; children: React.ReactNode }) {
  const [data, setData] = useState(initial);
  const [pending, setPending] = useState(0);
  const [error, setError] = useState("");
  const router = useRouter();
  const flushRef = useRef<(() => Promise<void>) | null>(null);
  const registerFlush = useCallback((flush: (() => Promise<void>) | null) => { flushRef.current = flush; }, []);
  const mutate = useCallback(async (command: TrainingCommand) => {
    setPending(n => n + 1); setError("");
    try {
      const response = await fetch("/api/training", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(command) });
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 401) router.push("/sign-in");
        throw new ApiError(result.error || "Could not save. Please try again.", response.status);
      }
      setData(result); return result as TrainingData;
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save. Please try again."); throw e; }
    finally { setPending(n => n - 1); }
  }, [router]);
  const navigate = useCallback(async (path: string) => {
    try { await flushRef.current?.(); router.push(path); }
    catch { /* Keep the current page and unsaved sets visible. */ }
  }, [router]);
  return <TrainingContext.Provider value={{ data, busy: pending > 0, error, setError, mutate, navigate, registerFlush }}>{children}</TrainingContext.Provider>;
}

export function useTraining() {
  const context = useContext(TrainingContext);
  if (!context) throw new Error("TrainingProvider is required");
  return context;
}
