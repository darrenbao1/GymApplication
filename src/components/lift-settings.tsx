"use client";

import { useState } from "react";
import type { PlanExercise, Unit } from "@/lib/training-types";
import {
  DECIMAL_PATTERN,
  WHOLE_PATTERN,
  parseLiftFields,
} from "@/lib/lift-form";
import type { LiftNumericFields } from "@/lib/lift-form";
import { Modal } from "./modal";

export type LiftIdentity = Pick<
  PlanExercise,
  "key" | "exerciseId" | "name" | "group" | "unit" | "kind"
>;
export function LiftSettings({
  exercise,
  onClose,
  onSave,
}: {
  exercise: LiftIdentity | PlanExercise;
  onClose: () => void;
  onSave: (value: PlanExercise) => void;
}) {
  const adding = !("sets" in exercise);
  const [unit, setUnit] = useState(exercise.unit);
  const [kind, setKind] = useState(exercise.kind);
  const [fields, setFields] = useState<LiftNumericFields>(() =>
    adding
      ? { step: "", sets: "", reps: "", load: "", rest: "120" }
      : {
          step: String(exercise.step),
          sets: String(exercise.sets),
          reps: String(exercise.reps),
          load: String(exercise.load),
          rest: String(exercise.rest),
        },
  );
  const levels = unit === "level";
  const parsed = parseLiftFields(fields, levels);
  const valid = parsed !== null && (!levels || kind === "assistance");
  function number(
    key: keyof LiftNumericFields,
    label: string,
    whole: boolean,
    placeholder: string,
  ) {
    return (
      <div className="field">
        <label htmlFor={`lift-${key}`}>{label}</label>
        <input
          id={`lift-${key}`}
          type="text"
          inputMode={whole ? "numeric" : "decimal"}
          pattern={whole ? WHOLE_PATTERN : DECIMAL_PATTERN}
          maxLength={12}
          required
          value={fields[key]}
          onChange={(e) =>
            setFields((previous) => ({ ...previous, [key]: e.target.value }))
          }
          placeholder={placeholder}
          autoComplete="off"
        />
      </div>
    );
  }
  return (
    <Modal
      title={exercise.name}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn primary"
            type="submit"
            form="lift-settings"
            disabled={!valid}
          >
            {adding ? "Add" : "Save"}
          </button>
        </>
      }
    >
      <form
        id="lift-settings"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid && parsed) onSave({ ...exercise, unit, kind, ...parsed });
        }}
        className="grid gap-4"
      >
        <div className="grid grid-cols-2 gap-3">
          <div className="field">
            <label htmlFor="lift-unit">Unit</label>
            <select
              id="lift-unit"
              value={unit}
              onChange={(e) => {
                const next = e.target.value as Unit;
                if ((next === "level") !== levels)
                  setFields((previous) => ({
                    ...previous,
                    step: "",
                    load: "",
                  }));
                setUnit(next);
              }}
            >
              <option>kg</option>
              <option>lb</option>
              {kind === "assistance" && <option value="level">Level</option>}
            </select>
          </div>
          {number(
            "step",
            levels ? "Level step" : "Weight step",
            levels,
            levels ? "e.g. 1" : "e.g. 2.5",
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          {number("sets", "Sets", true, "e.g. 3")}
          {number("reps", "Reps", true, "e.g. 8")}
        </div>
        <div className="grid grid-cols-2 gap-3">
          {number(
            "load",
            levels ? "Start level" : "Start weight",
            levels,
            "e.g. 0",
          )}
          {number("rest", "Rest, seconds", true, "Seconds")}
        </div>
        <div className="field">
          <label htmlFor="lift-kind">Weight type</label>
          <select
            id="lift-kind"
            value={kind}
            onChange={(e) => {
              const next = e.target.value as PlanExercise["kind"];
              if (next === "resistance" && levels) {
                setUnit("kg");
                setFields((previous) => ({ ...previous, step: "", load: "" }));
              }
              setKind(next);
            }}
          >
            <option value="resistance">Resistance</option>
            <option value="assistance">Assisted</option>
          </select>
        </div>
      </form>
    </Modal>
  );
}
