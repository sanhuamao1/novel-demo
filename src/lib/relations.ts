import type { RelationDirection, RelationPosition } from '../db/types';

export const RELATION_DIRECTION_VALUES: RelationDirection[] = [
  'directed',
  'bidirectional',
  'undirected',
];

export const RELATION_DIRECTION_LABEL: Record<RelationDirection, string> = {
  directed: '单向',
  bidirectional: '双向',
  undirected: '无向',
};

export const RELATION_DIRECTION_SYMBOL: Record<RelationDirection, string> = {
  directed: '→',
  bidirectional: '↔',
  undirected: '—',
};

export function isRelationDirection(value: unknown): value is RelationDirection {
  return (
    value === 'directed' || value === 'bidirectional' || value === 'undirected'
  );
}

type RelationIdentity = {
  source_item_id: string;
  target_item_id: string;
  direction: RelationDirection;
  description: string;
};

/** Duplicate rule: directed compares order; bidirectional/undirected ignore it. */
export function isDuplicateRelation(a: RelationIdentity, b: RelationIdentity): boolean {
  if (a.direction !== b.direction || a.description.trim() !== b.description.trim()) {
    return false;
  }
  if (a.direction === 'directed') {
    return a.source_item_id === b.source_item_id && a.target_item_id === b.target_item_id;
  }
  return (
    (a.source_item_id === b.source_item_id && a.target_item_id === b.target_item_id) ||
    (a.source_item_id === b.target_item_id && a.target_item_id === b.source_item_id)
  );
}

/** Original source -> target orientation is always preserved for display. */
export function relationTitleLine(
  relation: Pick<
    RelationIdentity,
    'direction' | 'source_item_id' | 'target_item_id'
  > & { source_title: string; target_title: string },
): string {
  return `${relation.source_title} ${RELATION_DIRECTION_SYMBOL[relation.direction]} ${relation.target_title}`;
}

export function otherEndpoint(
  relation: Pick<RelationIdentity, 'source_item_id' | 'target_item_id'> & {
    position: RelationPosition;
  },
): string {
  return relation.position === 'source'
    ? relation.target_item_id
    : relation.source_item_id;
}

export function itemPosition(
  relation: Pick<RelationIdentity, 'source_item_id' | 'target_item_id'>,
  itemId: string,
): RelationPosition {
  return relation.source_item_id === itemId ? 'source' : 'target';
}
