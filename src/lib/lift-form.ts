export const WHOLE_PATTERN = "[0-9]+";
export const DECIMAL_PATTERN = "(?:[0-9]+(?:[.,][0-9]{0,2})?|[.,][0-9]{1,2})";
export type LiftNumericFields = {
  step: string;
  sets: string;
  reps: string;
  load: string;
  rest: string;
};

export function parseLiftFields(fields: LiftNumericFields, levels: boolean) {
  const parsed = {} as Record<keyof LiftNumericFields, number>;
  const limits = {
    step: [levels ? 1 : 0.01, 1000, levels],
    sets: [1, 20, true],
    reps: [1, 999, true],
    load: [0, 100000, levels],
    rest: [0, 3600, true],
  } as const;
  for (const key of Object.keys(limits) as (keyof LiftNumericFields)[]) {
    const [min, max, whole] = limits[key],
      value = fields[key].trim();
    if (!new RegExp(`^${whole ? WHOLE_PATTERN : DECIMAL_PATTERN}$`).test(value))
      return null;
    const number = Number(value.replace(",", "."));
    if (
      !Number.isFinite(number) ||
      number < min ||
      number > max ||
      (whole && !Number.isInteger(number))
    )
      return null;
    parsed[key] = number;
  }
  return parsed;
}
