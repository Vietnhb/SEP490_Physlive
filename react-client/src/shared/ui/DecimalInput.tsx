import { useEffect, useRef, type ChangeEvent, type ComponentProps } from "react";
import { TextField } from "@radix-ui/themes";
import { withComma } from "../lib/decimal";

type Decimal = {
  /** A number written with a point ("2.5"), or what has been typed of it so far. */
  value: string;
  onValueChange: (value: string) => void;
  min?: number;
  max?: number;
};

/** What the form says when the number cannot be sent, as a browser's own number field would. */
function problem(value: string, min: number | undefined, max: number | undefined) {
  if (!value.trim()) return "";
  const number = Number(value);
  if (!Number.isFinite(number)) return "Hãy nhập một số, ví dụ 2,5.";
  if (min !== undefined && number < min) return `Giá trị nhỏ nhất là ${withComma(String(min))}.`;
  if (max !== undefined && number > max) return `Giá trị lớn nhất là ${withComma(String(max))}.`;
  return "";
}

/**
 * A decimal number typed and shown the Vietnamese way: "2,5" and "2.5" are both two and a half. A browser's own number
 * field drops the comma without a word, so a measured 158,6 was handed in as 1586 and a grade of 0,5 became 5.
 */
function useDecimal({ value, onValueChange, min, max }: Decimal) {
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => { field.current?.setCustomValidity(problem(value, min, max)); }, [value, min, max]);
  return {
    ref: field, type: "text" as const, autoComplete: "off", value: value.replace(".", ","),
    // the decimal keypad of a phone has no minus sign, so it is only asked for where none can be needed
    inputMode: min !== undefined && min >= 0 ? "decimal" as const : undefined,
    onChange: (event: ChangeEvent<HTMLInputElement>) => onValueChange(event.target.value.replace(",", ".").replace(/[−–]/g, "-")),
  };
}

type Rest<Props> = Omit<Props, keyof Decimal | "type" | "onChange" | "ref" | "inputMode">;

export function DecimalInput({ value, onValueChange, min, max, ...input }: Decimal & Rest<ComponentProps<"input">>) {
  return <input {...input} {...useDecimal({ value, onValueChange, min, max })} />;
}

/** The same field in the Radix look of the student and simulation screens. */
export function DecimalField({ value, onValueChange, min, max, ...input }: Decimal & Rest<ComponentProps<typeof TextField.Root>>) {
  return <TextField.Root {...input} {...useDecimal({ value, onValueChange, min, max })} />;
}
