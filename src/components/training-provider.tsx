"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import type { TrainingCommand, TrainingData } from "@/lib/training-types";

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
interface Context {
  data: TrainingData;
  busy: boolean;
  error: string;
  setError: (error: string) => void;
  mutate: (command: TrainingCommand) => Promise<TrainingData>;
  navigate: (path: string) => Promise<void>;
  registerFlush: (flush: (() => Promise<void>) | null) => void;
  refreshRestTimer: () => Promise<void>;
  serverOffset: number;
  flushDraft: () => Promise<void>;
  restReturnId: string | null;
  clearRestReturn: (id: string) => void;
}
const TrainingContext = createContext<Context | null>(null);

export function TrainingProvider({
  initial,
  children,
}: {
  initial: TrainingData;
  children: React.ReactNode;
}) {
  const [data, setData] = useState(initial);
  const [serverOffset, setServerOffset] = useState(
    () => Date.parse(initial.serverNow) - Date.now(),
  );
  const [pending, setPending] = useState(0);
  const [error, setError] = useState("");
  const [restReturnId, setRestReturnId] = useState<string | null>(null);
  const clearRestReturn = useCallback(
    (id: string) =>
      setRestReturnId((current) => (current === id ? null : current)),
    [],
  );
  const router = useRouter();
  const flushRef = useRef<(() => Promise<void>) | null>(null);
  const epoch = useRef(0);
  const registerFlush = useCallback((flush: (() => Promise<void>) | null) => {
    flushRef.current = flush;
  }, []);
  const flushDraft = useCallback(async () => {
    await flushRef.current?.();
  }, []);
  const mutate = useCallback(
    async (command: TrainingCommand) => {
      epoch.current++;
      setPending((n) => n + 1);
      setError("");
      try {
        const response = await fetch("/api/training", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            ...command,
          }),
        });
        const result = await response.json();
        if (!response.ok) {
          if (response.status === 401) router.push("/sign-in");
          throw new ApiError(
            result.error || "Could not save. Please try again.",
            response.status,
          );
        }
        epoch.current++;
        setServerOffset(Date.parse(result.serverNow) - Date.now());
        setData(result);
        return result as TrainingData;
      } catch (e) {
        setError(
          e instanceof Error ? e.message : "Could not save. Please try again.",
        );
        throw e;
      } finally {
        setPending((n) => n - 1);
      }
    },
    [router],
  );
  const refreshRestTimer = useCallback(async () => {
    const started = epoch.current;
    try {
      const response = await fetch("/api/training", { cache: "no-store" });
      if (!response.ok) return;
      const result: TrainingData = await response.json();
      if (epoch.current === started) {
        setServerOffset(Date.parse(result.serverNow) - Date.now());
        setData(result);
      }
    } catch {
      /* Reopening offline must not erase an existing countdown. */
    }
  }, []);
  useEffect(() => {
    const message = (event: MessageEvent) => {
      if (
        event.data?.type !== "REST_NOTIFICATION_CLICK" ||
        typeof event.data.timerId !== "string" ||
        !/^[A-Za-z0-9_-]{1,100}$/.test(event.data.timerId)
      )
        return;
      setRestReturnId(event.data.timerId);
      event.ports?.[0]?.postMessage({ received: true });
      void refreshRestTimer();
    };
    navigator.serviceWorker?.addEventListener("message", message);
    return () =>
      navigator.serviceWorker?.removeEventListener("message", message);
  }, [refreshRestTimer]);
  useEffect(() => {
    const interval = window.setInterval(() => {
      if (!document.hidden && !data.draft) void refreshRestTimer();
    }, 60_000);
    return () => clearInterval(interval);
  }, [data.draft, refreshRestTimer]);
  const initializing = useRef(false);
  useEffect(() => {
    if (
      !data.activePlan ||
      data.cycles.some(
        (c) => c.planId === data.activePlan!.id && !c.closedAt,
      ) ||
      initializing.current
    )
      return;
    initializing.current = true;
    void mutate({
      action: "init-cycle",
      planId: data.activePlan.id,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    })
      .catch(() => {})
      .finally(() => {
        initializing.current = false;
      });
  }, [data.activePlan, data.cycles, mutate]);
  const navigate = useCallback(
    async (path: string) => {
      try {
        await flushRef.current?.();
        router.push(path);
      } catch {
        /* Keep the current page and unsaved sets visible. */
      }
    },
    [router],
  );
  return (
    <TrainingContext.Provider
      value={{
        data,
        busy: pending > 0,
        error,
        setError,
        mutate,
        navigate,
        registerFlush,
        refreshRestTimer,
        serverOffset,
        flushDraft,
        restReturnId,
        clearRestReturn,
      }}
    >
      {children}
    </TrainingContext.Provider>
  );
}

export function useTraining() {
  const context = useContext(TrainingContext);
  if (!context) throw new Error("TrainingProvider is required");
  return context;
}
