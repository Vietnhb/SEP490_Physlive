import { createContext } from "react";

/** The place in the area's top bar, beside the breadcrumb, where the open page puts its main actions. */
export const PageActionsSlot = createContext<HTMLElement | null>(null);

/** Registration for headers outside the sidebar layouts (teacher and public pages). */
export const PageActionsTargetRegistration = createContext<((node: HTMLDivElement | null) => void) | null>(null);
