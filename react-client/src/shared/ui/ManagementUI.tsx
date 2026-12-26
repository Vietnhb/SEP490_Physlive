import { type ReactNode } from "react";
import { Button as ThemeButton, Callout, Text } from "@radix-ui/themes";
import { CardLoadingSkeleton, TableLoadingSkeleton, type TableShape } from "./LoadingSkeleton";

export function Loading({ text = "Đang tải dữ liệu…", headers, rows = 6, shape }: Readonly<{ text?: string; headers?: readonly string[]; rows?: number; shape?: TableShape }>) {
  return headers
    ? <TableLoadingSkeleton headers={headers} rows={rows} label={text} {...shape} />
    : <CardLoadingSkeleton cards={3} label={text} />;
}

export function ErrorNotice({ error, onRetry }: Readonly<{ error: string; onRetry?: () => void }>) { return <Callout.Root color="red" className="admin-error-banner" role="alert"><Callout.Text>{error}</Callout.Text>{onRetry && <ThemeButton type="button" variant="ghost" color="red" onClick={onRetry}>Thử lại</ThemeButton>}</Callout.Root>; }

export function Button({ children, onClick, primary = false, disabled = false, type = "button" }: Readonly<{ children: ReactNode; onClick?: () => void; primary?: boolean; disabled?: boolean; type?: "button" | "submit" }>) { return <ThemeButton type={type} variant={primary ? "solid" : "surface"} size="2" onClick={onClick} disabled={disabled}>{children}</ThemeButton>; }

export function FormField({ label, htmlFor, wide = false, children }: Readonly<{ label: string; htmlFor: string; wide?: boolean; children: ReactNode }>) { return <div style={{ display: "grid", gap: 8, alignContent: "start", gridColumn: wide ? "1 / -1" : undefined }}><Text as="label" size="2" weight="medium" htmlFor={htmlFor}>{label}</Text>{children}</div>; }
