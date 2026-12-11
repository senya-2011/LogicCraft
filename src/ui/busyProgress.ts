import { useSyncExternalStore } from 'react';

export interface BusyProgress {
  label: string;
  /** 0..1 */
  fraction: number;
}

let current: BusyProgress | null = null;
const listeners = new Set<() => void>();

/** the progress bar under the busy animation; null removes it */
export function setBusyProgress(p: BusyProgress | null): void {
  current = p;
  listeners.forEach((l) => l());
}

export const useBusyProgress = (): BusyProgress | null =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
