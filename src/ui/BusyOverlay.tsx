import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { LOGO_ANIM_HTML, LOGO_CYCLE_MS } from './logoAnimation.generated';

const SHOW_AFTER_MS = 300; // quick operations never show the overlay

type Run = <T>(job: () => Promise<T>) => Promise<T>;
const BusyContext = createContext<Run>((job) => job());

/** Wrap a slow operation: `await withBusy(() => openFile())`. */
export const useWithBusy = (): Run => useContext(BusyContext);

/**
 * Shows the animated logo while something takes long (opening or exporting files, loading libraries).
 * The animation always plays to the end of a cycle before the overlay fades out.
 */
export function BusyProvider({ children }: { children: ReactNode }) {
  const count = useRef(0);
  const [visible, setVisible] = useState(false);
  const [fading, setFading] = useState(false);
  const shownAt = useRef(0);
  const showTimer = useRef<number | undefined>(undefined);
  const hideTimer = useRef<number | undefined>(undefined);

  const begin = useCallback(() => {
    count.current++;
    window.clearTimeout(hideTimer.current);
    if (visible) {
      setFading(false);
      return;
    }
    if (count.current === 1) {
      window.clearTimeout(showTimer.current);
      showTimer.current = window.setTimeout(() => {
        shownAt.current = performance.now();
        setFading(false);
        setVisible(true);
      }, SHOW_AFTER_MS);
    }
  }, [visible]);

  const end = useCallback(() => {
    count.current = Math.max(0, count.current - 1);
    if (count.current > 0) return;
    window.clearTimeout(showTimer.current);
    if (!shownAt.current) return;
    const played = performance.now() - shownAt.current;
    const rest = LOGO_CYCLE_MS - (played % LOGO_CYCLE_MS); // finish the current cycle
    hideTimer.current = window.setTimeout(() => {
      setFading(true);
      hideTimer.current = window.setTimeout(() => {
        setVisible(false);
        setFading(false);
        shownAt.current = 0;
      }, 450);
    }, rest);
  }, []);

  const run: Run = useCallback(
    async (job) => {
      begin();
      try {
        return await job();
      } finally {
        end();
      }
    },
    [begin, end],
  );

  useEffect(() => () => { window.clearTimeout(showTimer.current); window.clearTimeout(hideTimer.current); }, []);

  return (
    <BusyContext.Provider value={run}>
      {children}
      {visible && <div className={`busy-overlay${fading ? ' hide' : ''}`} dangerouslySetInnerHTML={{ __html: LOGO_ANIM_HTML }} />}
    </BusyContext.Provider>
  );
}
