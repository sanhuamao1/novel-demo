import type { AiSessionRow } from '../db/types';

export function makeTitle(input: string): string {
  const firstLine = input.trim().split(/\r?\n/)[0]?.trim() ?? '';
  if (!firstLine) {
    return '未命名会话';
  }
  return firstLine.length > 20 ? firstLine.slice(0, 20) : firstLine;
}

export type ReuseMatch = {
  session: AiSessionRow;
  sceneId: string | null;
  changed: boolean;
};

/**
 * Reuse the book's single empty session when present. A preset scene fills in
 * `scene_id` only when the empty session has not picked one yet.
 */
export function pickSessionToReuse(
  empty: AiSessionRow | null,
  presetSceneId: string | null,
): ReuseMatch | null {
  if (!empty) {
    return null;
  }
  if (!empty.scene_id && presetSceneId) {
    return {
      session: { ...empty, scene_id: presetSceneId },
      sceneId: presetSceneId,
      changed: true,
    };
  }
  return { session: empty, sceneId: empty.scene_id, changed: false };
}
