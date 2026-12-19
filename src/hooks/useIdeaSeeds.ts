import { useCallback, useEffect, useRef, useState } from 'react';
import { generateIdeaSeeds } from '../ai/ideaSeedsRuntime';

export type IdeaSeedModel = { configId: string; model: string } | null;

/**
 * Shared loader for one-line story ideas. Keeps the latest request only and
 * exposes refresh / clear so screens can regenerate on model change or reset.
 */
export function useIdeaSeeds(model: IdeaSeedModel) {
  const [seeds, setSeeds] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const modelRef = useRef(model);
  modelRef.current = model;
  const runIdRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refresh = useCallback(async (override?: IdeaSeedModel) => {
    const runId = runIdRef.current + 1;
    runIdRef.current = runId;
    setLoading(true);
    try {
      const next = await generateIdeaSeeds(4, override ?? modelRef.current);
      if (mountedRef.current && runIdRef.current === runId) {
        setSeeds(next);
      }
    } catch (error) {
      console.log('[Moxia] idea seeds failed', error);
    } finally {
      if (mountedRef.current && runIdRef.current === runId) {
        setLoading(false);
      }
    }
  }, []);

  const clear = useCallback(() => {
    runIdRef.current += 1;
    setSeeds([]);
    setLoading(false);
  }, []);

  return { seeds, loading, refresh, clear };
}
