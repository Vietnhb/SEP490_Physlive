import type { ReactElement } from "react";
import { DropdownMenu } from "radix-ui";
import type { ExportFormat } from "../lib/spreadsheet";
import s from "./ExportMenu.module.css";

/**
 * Wraps an export button so it asks which file to save: an Excel workbook or a CSV. The button keeps its own look
 * (the menu opens from it), so the same menu fits the Radix pages and the studio alike.
 */
export default function ExportMenu({ children, onSelect }: Readonly<{ children: ReactElement; onSelect: (format: ExportFormat) => void }>) {
  return <DropdownMenu.Root>
    <DropdownMenu.Trigger asChild>{children}</DropdownMenu.Trigger>
    <DropdownMenu.Portal>
      <DropdownMenu.Content className={s.menu} align="end" sideOffset={6} collisionPadding={8}>
        <DropdownMenu.Item className={s.item} onSelect={() => onSelect("xlsx")}>Excel (.xlsx)</DropdownMenu.Item>
        <DropdownMenu.Item className={s.item} onSelect={() => onSelect("csv")}>CSV (.csv)</DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu.Portal>
  </DropdownMenu.Root>;
}
