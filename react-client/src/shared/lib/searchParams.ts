/** Adds only the filters that have a value; an empty string means "no filter". */
export function setFilled(params: URLSearchParams, filters: Record<string, string>) {
  for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
}

/** A select's "ALL" choice is no filter at all. */
export const unlessAll = (value: string) => (value === "ALL" ? "" : value);
