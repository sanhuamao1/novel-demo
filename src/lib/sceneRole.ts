import type { SceneRole } from '../db/types';

/**
 * Scene `role` is a single enum that fully determines:
 *   - where the scene appears (entry group)
 *   - how it executes
 *   - which shared output template it uses
 *   - whether its reply is parsed as cards
 *
 * There is intentionally no separate `group` / `run_mode` / `output_template_id`
 * on the scene: one role, everything derived. Editing the shared output template
 * in the templates page affects every scene of the matching kind.
 */

export type SceneEntryGroup = 'menu' | 'card' | 'idea';

/** Roles a custom (user-created) scene may take. */
export const CUSTOM_SCENE_ROLES: SceneRole[] = ['polish', 'card'];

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

/** Output format produced by the role. */
export function outputKindOf(role: SceneRole): 'text' | 'cards' {
  return role === 'card' || role === 'idea' ? 'cards' : 'text';
}

/** Preset key of the shared output template bound to the role. */
export function outputTemplateKeyOf(role: SceneRole): 'output_text' | 'output_cards' {
  return outputKindOf(role) === 'cards' ? 'output_cards' : 'output_text';
}

/** True when a reply from this role should be parsed as JSON cards. */
export function isCardsRole(role: SceneRole): boolean {
  return outputKindOf(role) === 'cards';
}

/** Menu-group actions (shown in the chapter AI bar). */
export function isMenuAction(role: SceneRole): boolean {
  return entryGroupOf(role) === 'menu';
}
