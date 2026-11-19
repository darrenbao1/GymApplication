"use client";

import type { TrainingProfile } from "@/lib/training-types";

export const DEFAULT_PROFILE: TrainingProfile = {
  unit: "kg",
  step: 2.5,
  goal: "muscle",
};

export function SettingsPanel({
  value,
  onChange,
  disabled,
  unitsOnly = false,
}: {
  value: TrainingProfile;
  onChange: (value: TrainingProfile) => void;
  disabled?: boolean;
  unitsOnly?: boolean;
}) {
  return (
    <div className="setup-card">
      <div className="setup-group">
        <div className="setup-label">
          <span>Weight unit</span>
          <span>{value.unit === "kg" ? "Metric" : "Imperial"}</span>
        </div>
        <div className="segmented" aria-label="Weight unit">
          {(["lb", "kg"] as const).map((unit) => (
            <button
              key={unit}
              type="button"
              disabled={disabled}
              aria-pressed={value.unit === unit}
              className={value.unit === unit ? "selected" : ""}
              onClick={() => onChange({ ...value, unit })}
            >
              {unit === "lb" ? "lbs" : unit}
            </button>
          ))}
        </div>
      </div>
      {!unitsOnly && (
        <>
          <div className="setup-group">
            <div className="setup-label">
              <span>Weight step</span>
              <span>For new lifts</span>
            </div>
            <div className="segmented" aria-label="Weight step">
              {[1.25, 2.5, 5].map((step) => (
                <button
                  key={step}
                  type="button"
                  disabled={disabled}
                  aria-pressed={value.step === step}
                  className={value.step === step ? "selected" : ""}
                  onClick={() => onChange({ ...value, step })}
                >
                  {step} {value.unit}
                </button>
              ))}
            </div>
          </div>
          <div className="setup-group">
            <div className="setup-label">
              <span>Goal</span>
              <span>Optional</span>
            </div>
            <div className="pills">
              {(
                [
                  ["muscle", "Build muscle"],
                  ["strength", "Get stronger"],
                  ["fitness", "Stay fit"],
                ] as const
              ).map(([goal, label]) => (
                <button
                  key={goal}
                  type="button"
                  disabled={disabled}
                  aria-pressed={value.goal === goal}
                  className={value.goal === goal ? "selected" : ""}
                  onClick={() => onChange({ ...value, goal })}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
