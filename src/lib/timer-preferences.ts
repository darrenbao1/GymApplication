export type TimerPreferences = {
  autoRest: boolean;
  sound: boolean;
  vibrate: boolean;
  keepScreenOn: boolean;
};

// Keep the stored shape compatible with older clients, with autoRest as the
// single source of truth for countdowns and local cues.
export function normalizeTimerPreferences(value: unknown): TimerPreferences {
  const saved =
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  const enabled = typeof saved.autoRest === "boolean" ? saved.autoRest : true;
  return {
    autoRest: enabled,
    sound: enabled,
    vibrate: enabled,
    keepScreenOn:
      typeof saved.keepScreenOn === "boolean" ? saved.keepScreenOn : false,
  };
}
