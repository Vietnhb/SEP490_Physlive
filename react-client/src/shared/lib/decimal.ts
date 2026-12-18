/**
 * Numbers as a Vietnamese classroom writes them: a comma before the decimals and no point between thousands. Next to
 * "4,2 m/s²", "1.000 kg" could be read as one kilogram or as a thousand. Counts of people, files and money keep theirs.
 */
export const withComma = (text: string) => text.replace(".", ",").replace("-", "−");

/** A grade or an average: at most two decimals, none of them an idle zero (8 · 7,5 · 7,25). */
export const gradeText = (value: number | null | undefined) =>
  typeof value === "number" && Number.isFinite(value) ? withComma(String(Number(value.toFixed(2)))) : "—";
