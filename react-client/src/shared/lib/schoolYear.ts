/** The school year running today, "2026-2027"; a new one starts in August. */
export function currentSchoolYear(today = new Date()): string {
  const first = today.getMonth() >= 7 ? today.getFullYear() : today.getFullYear() - 1;
  return `${first}-${first + 1}`;
}

/** The years a class can be given: last, this and next year, and the one it already has. */
export function schoolYearChoices(kept?: string, today = new Date()): string[] {
  const first = Number(currentSchoolYear(today).slice(0, 4));
  const near = [first - 1, first, first + 1].map(year => `${year}-${year + 1}`);
  return [...new Set(kept ? [kept, ...near] : near)].sort((a, b) => a.localeCompare(b));
}
