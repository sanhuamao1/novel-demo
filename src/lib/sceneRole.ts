import type { SceneRole } from '../db/types';

/**
 * A scene's `role` only decides where its entry lives. The reply format is no
 * longer derived from the role — it comes from the unified reply protocol
 * (`lib/reply.ts`), so every scene (and the default chat) can emit text, cards
 * or a question.
 */

export type SceneEntryGroup = 'menu' | 'card' | 'idea';

/** Where the scene is grouped / which entry point it belongs to. */
export function entryGroupOf(role: SceneRole): SceneEntryGroup {
  switch (role) {
    case 'card':
      return 'card';
    case 'idea':
      return 'idea';
    default:
      return 'menu';
  }
}
