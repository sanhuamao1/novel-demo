import type { ContentRef } from './contentRefs';
import { parseContentRefs, serializeContentRefs } from './contentRefs';
import { parseSceneModel, serializeSceneModel, isEmptySceneModel, type SceneModelJson } from './sceneModel';

/** Per-session assembly stored in `ai_sessions.config_json`. */
export type SessionConfig = {
  attachments: ContentRef[];
  /** Cards adopted during this conversation; re-attached on the next turn. */
  adoptedRefs?: ContentRef[];
  /** Preset's supplementary instruction (appended after the capability prompt). */
  instruction: string;
  /** Preset-level model override (merged over the capability default). */
  model?: SceneModelJson;
  /** Card-generation target category id (only for the generic `card` capability). */
  categoryId?: string;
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
  if (adoptedRefs.length > 0) {
    out.adoptedRefs = adoptedRefs;
  }
  if (typeof source.categoryId === 'string' && source.categoryId) {
    out.categoryId = source.categoryId;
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
  if (config.adoptedRefs && config.adoptedRefs.length > 0) {
    out.adoptedRefs = parseContentRefs(serializeContentRefs(config.adoptedRefs));
  }
  if (config.categoryId) {
    out.categoryId = config.categoryId;
  }
  if (config.model && !isEmptySceneModel(config.model)) {
    out.model = JSON.parse(serializeSceneModel(config.model));
  }
  return JSON.stringify(out);
}
