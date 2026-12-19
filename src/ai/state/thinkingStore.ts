import { useSyncExternalStore } from 'react';
import { getDb } from '../../db/db';
import { getAiThinking, setAiThinking } from '../../db/repos/settings';

/**
 * The AI Tab's single global "thinking" toggle. Kept in a module-level store so
 * the header switch and every send() stay in sync. Persisted in app_settings;
 * there is deliberately no per-provider / per-preset thinking config anymore.
 */
let current = false;
let hydrated = false;
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) {
    try {
      listener();
    } catch (error) {
      console.log('[Moxia] thinking listener failed', error);
    }
  }
}

export function getThinking(): boolean {
  return current;
}

/** Load the persisted toggle once (idempotent). */
export async function hydrateThinking(): Promise<boolean> {
  if (hydrated) {
    return current;
  }
  try {
    const db = await getDb();
    current = await getAiThinking(db);
  } catch (error) {
    console.log('[Moxia] hydrate thinking failed', error);
  }
  hydrated = true;
  notify();
  return current;
}

export async function setThinking(enabled: boolean): Promise<void> {
  if (enabled === current) {
    return;
  }
  current = enabled;
  notify();
  try {
    const db = await getDb();
    await setAiThinking(db, enabled);
  } catch (error) {
    console.log('[Moxia] persist thinking failed', error);
  }
}

export function toggleThinking(): boolean {
  setThinking(!current).catch(error => console.log('[Moxia] toggle thinking failed', error));
  return current;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useAiThinking(): boolean {
  return useSyncExternalStore(subscribe, getThinking, getThinking);
}
