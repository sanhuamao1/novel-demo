import { useSyncExternalStore } from 'react';
import { getDb } from '../db/db';
import { getAiTabMode, setAiTabMode, type AiTabMode } from '../db/repos/settings';

/**
 * Which AI Tab view is showing: `chat` (常规) or `stage` (导向). Kept in a
 * module-level store so the bottom tab button (which toggles it) and the AI
 * screen (which reloads on change) stay in sync. Persisted in app_settings.
 */
let currentMode: AiTabMode = 'chat';
let hydrated = false;
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) {
    try {
      listener();
    } catch (error) {
      console.log('[Moxia] AI tab mode listener failed', error);
    }
  }
}

export function getMode(): AiTabMode {
  return currentMode;
}

/** Load the persisted mode once (idempotent). */
export async function hydrateMode(): Promise<AiTabMode> {
  if (hydrated) {
    return currentMode;
  }
  try {
    const db = await getDb();
    currentMode = await getAiTabMode(db);
  } catch (error) {
    console.log('[Moxia] hydrate AI tab mode failed', error);
  }
  hydrated = true;
  notify();
  return currentMode;
}

export async function setMode(mode: AiTabMode): Promise<void> {
  if (mode === currentMode) {
    return;
  }
  currentMode = mode;
  notify();
  try {
    const db = await getDb();
    await setAiTabMode(db, mode);
  } catch (error) {
    console.log('[Moxia] persist AI tab mode failed', error);
  }
}

export async function toggleMode(): Promise<AiTabMode> {
  const next: AiTabMode = currentMode === 'chat' ? 'stage' : 'chat';
  await setMode(next);
  return next;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useAiTabMode(): AiTabMode {
  return useSyncExternalStore(subscribe, getMode, getMode);
}
