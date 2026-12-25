import type { ContentRef } from '../../../lib/contentRefs';
import { parseContentRefs, serializeContentRefs } from '../../../lib/contentRefs';
import { parseSceneModel, serializeSceneModel, isEmptySceneModel, type SceneModelJson } from '../../core/providers/sceneModel';
import type { ReadMode } from '../../context/scope/readScope';

export type SessionReadScope = {
  mode: ReadMode;
  chapterId?: string;
  targetLineId?: string;
  completedEventIds?: string[];
  planEventIds?: string[];
  excludedEventIds?: string[];
  viewpoint?: string;
};

/** Per-session assembly stored in `ai_sessions.config_json`. */
export type SessionConfig = {
  readScope?: SessionReadScope;
  attachments: ContentRef[];
  /** Cards adopted during this conversation; re-attached on the next turn. */
  adoptedRefs?: ContentRef[];
  /** Preset's supplementary instruction (appended after the capability prompt). */
  instruction: string;
  /** Preset-level model override (merged over the capability default). */
  model?: SceneModelJson;
};

export const EMPTY_SESSION_CONFIG: SessionConfig = {
  attachments: [],
  instruction: '',
};

export function parseSessionConfig(raw: string | null | undefined): SessionConfig {
  if (!raw) {
    return { ...EMPTY_SESSION_CONFIG };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ...EMPTY_SESSION_CONFIG };
  }
  if (!parsed || typeof parsed !== 'object') {
    return { ...EMPTY_SESSION_CONFIG };
  }
  const source = parsed as Record<string, unknown>;
  const attachments = Array.isArray(source.attachments)
    ? parseContentRefs(JSON.stringify(source.attachments))
    : [];
  const adoptedRefs = Array.isArray(source.adoptedRefs)
    ? parseContentRefs(JSON.stringify(source.adoptedRefs))
    : [];
  const instruction = typeof source.instruction === 'string' ? source.instruction : '';
  const out: SessionConfig = { attachments, instruction };
  const scope = source.readScope as Partial<SessionReadScope> | undefined;
  if (scope && ['planning', 'writing', 'global'].includes(scope.mode ?? '')) {
    out.readScope = {
      mode: scope.mode as ReadMode,
      ...(typeof scope.chapterId === 'string' && scope.chapterId ? { chapterId: scope.chapterId } : {}),
      ...(typeof scope.targetLineId === 'string' && scope.targetLineId ? { targetLineId: scope.targetLineId } : {}),
      ...(Array.isArray(scope.completedEventIds) && scope.completedEventIds.every(id => typeof id === 'string')
        ? { completedEventIds: scope.completedEventIds } : {}),
      ...(Array.isArray(scope.planEventIds) && scope.planEventIds.every(id => typeof id === 'string')
        ? { planEventIds: scope.planEventIds } : {}),
      ...(Array.isArray(scope.excludedEventIds) && scope.excludedEventIds.every(id => typeof id === 'string')
        ? { excludedEventIds: scope.excludedEventIds } : {}),
      ...(typeof scope.viewpoint === 'string' && scope.viewpoint ? { viewpoint: scope.viewpoint } : {}),
    };
  }
  if (adoptedRefs.length > 0) {
    out.adoptedRefs = adoptedRefs;
  }
  if (source.model && typeof source.model === 'object') {
    const model = parseSceneModel(JSON.stringify(source.model));
    if (!isEmptySceneModel(model)) {
      out.model = model;
    }
  }
  return out;
}

export function serializeSessionConfig(config: SessionConfig): string {
  const out: Record<string, unknown> = {
    attachments: parseContentRefs(serializeContentRefs(config.attachments)),
    instruction: config.instruction,
  };
  if (config.readScope) out.readScope = config.readScope;
  if (config.adoptedRefs && config.adoptedRefs.length > 0) {
    out.adoptedRefs = parseContentRefs(serializeContentRefs(config.adoptedRefs));
  }
  if (config.model && !isEmptySceneModel(config.model)) {
    out.model = JSON.parse(serializeSceneModel(config.model));
  }
  return JSON.stringify(out);
}
