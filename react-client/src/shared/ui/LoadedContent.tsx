import type { ReactNode } from "react";

/**
 * One place on a page that is loading, empty or showing its data. The data view is a function so it is only built
 * once there is data to show (it may read values that do not exist while loading).
 */
export default function LoadedContent({ loading, empty, loadingView, emptyView, children }: Readonly<{
  loading: boolean;
  empty: boolean;
  loadingView: ReactNode;
  emptyView: ReactNode;
  children: () => ReactNode;
}>) {
  if (loading) return loadingView;
  if (empty) return emptyView;
  return children();
}

/** The same for one loaded value: the data view receives the value itself, known to be there. */
export function LoadedValue<T>({ loading, value, isEmpty, loadingView, emptyView, children }: Readonly<{
  loading: boolean;
  value: T | null | undefined;
  isEmpty?: (value: T) => boolean;
  loadingView: ReactNode;
  emptyView: ReactNode;
  children: (value: T) => ReactNode;
}>) {
  if (loading) return loadingView;
  if (value === null || value === undefined || isEmpty?.(value)) return emptyView;
  return children(value);
}
