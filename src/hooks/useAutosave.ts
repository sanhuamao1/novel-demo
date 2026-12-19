import { useCallback, useEffect, useMemo, useRef } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

type Options = {
  /** Called after the debounce or on an explicit flush; may no-op when clean. */
  save: () => Promise<void>;
  delay?: number;
};

/**
 * Debounced, serialized autosave. Edits call `schedule()`; a pending flush runs
 * after `delay`, and explicit flushes chain behind in-flight writes. Also
 * flushes when the app leaves the foreground.
 */
export function useAutosave({ save, delay = 1500 }: Options) {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  const saveRef = useRef(save);
  saveRef.current = save;

  const cancel = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const flush = useCallback(() => {
    cancel();
    queueRef.current = queueRef.current.then(async () => {
      try {
        await saveRef.current();
      } catch (error) {
        console.log('[Moxia] autosave failed', error);
      }
    });
    return queueRef.current;
  }, [cancel]);

  const schedule = useCallback(() => {
    cancel();
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      flush().catch(() => {});
    }, delay);
  }, [cancel, delay, flush]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (state !== 'active') {
        flush().catch(() => {});
      }
    });
    return () => sub.remove();
  }, [flush]);

  useEffect(() => cancel, [cancel]);

  return useMemo(() => ({ schedule, flush, cancel }), [schedule, flush, cancel]);
}
