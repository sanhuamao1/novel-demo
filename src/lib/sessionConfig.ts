import type { ContentRef } from './contentRefs';
import { parseContentRefs, serializeContentRefs } from './contentRefs';
import { parseSceneModel, serializeSceneModel, isEmptySceneModel, type SceneModelJson } from './sceneModel';

/** Per-session assembly stored in `ai_sessions.config_json`. */
export type SessionConfig = {
  attachments: ContentRef[];
  snippetIds: string[];
  /** Preset's supplementary instruction (appended after the capability prompt). */
  instruction: string;
  /** Preset-level model override (merged over the capability default). */
  model?: SceneModelJson;
};

export const EMPTY_SESSION_CONFIG: SessionConfig = {
  attachments: [],
  snippetIds: [],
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
  const snippetIds = Array.isArray(source.snippetIds)
    ? source.snippetIds.filter((id): id is string => typeof id === 'string' && !!id.trim())
    : [];
  const instruction = typeof source.instruction === 'string' ? source.instruction : '';
  const out: SessionConfig = { attachments, snippetIds, instruction };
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
    snippetIds: config.snippetIds,
    instruction: config.instruction,
  };
  if (config.model && !isEmptySceneModel(config.model)) {
    out.model = JSON.parse(serializeSceneModel(config.model));
  }
  return JSON.stringify(out);
}
