export type Loaded = Readonly<{ data: unknown; error?: string; refreshing: boolean; refresh: () => unknown }>;

/** The parts of a page that could not be loaded and have nothing older to show. Empty when the page can be drawn. */
export const failedLoads = (...parts: readonly Loaded[]) => parts.filter(part => part.error && (part.data === undefined || part.data === null));
