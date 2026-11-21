export function seconds(value: string | null): number | undefined {
  if (value === null || value.trim() === "") return undefined;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number * 1000 : undefined;
}

export function retryAfter(value: string | null): number | undefined {
  const numeric = seconds(value);
  if (numeric !== undefined) return numeric;
  if (!value) return undefined;
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : undefined;
}
