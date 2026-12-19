import type { DB } from '@op-engineering/op-sqlite';
import { parseSceneModel, serializeSceneModel, isEmptySceneModel } from '../../ai/core/providers/sceneModel';
import type { CapabilityOverride } from '../../ai/prompts/capabilities';
import { deleteSetting, getSetting, setSetting } from './settings';

const SETTING_CAPABILITY_OVERRIDES = 'capabilityOverrides';

type StoredOverride = { prompt?: string; model?: unknown };
type StoredMap = Record<string, StoredOverride>;

function parseMap(raw: string | null): StoredMap {
  if (!raw) {
    return {};
  }
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as StoredMap;
    }
  } catch {
    // ignore malformed
  }
  return {};
}

function normalize(entry: StoredOverride | undefined): CapabilityOverride {
  if (!entry) {
    return {};
  }
  const out: CapabilityOverride = {};
  if (typeof entry.prompt === 'string' && entry.prompt.trim()) {
    out.prompt = entry.prompt;
  }
  if (entry.model !== undefined) {
    const model = parseSceneModel(JSON.stringify(entry.model));
    if (!isEmptySceneModel(model)) {
      out.model = model;
    }
  }
  return out;
}

/** All global advanced overrides, keyed by capability key. */
export async function getCapabilityOverrides(
  db: DB,
): Promise<Record<string, CapabilityOverride>> {
  const map = parseMap(await getSetting(db, SETTING_CAPABILITY_OVERRIDES));
  const out: Record<string, CapabilityOverride> = {};
  for (const [key, entry] of Object.entries(map)) {
    out[key] = normalize(entry);
  }
  return out;
}

export async function getCapabilityOverride(
  db: DB,
  key: string,
): Promise<CapabilityOverride | null> {
  const all = await getCapabilityOverrides(db);
  return all[key] ?? null;
}

async function writeMap(db: DB, map: StoredMap): Promise<void> {
  if (Object.keys(map).length === 0) {
    await deleteSetting(db, SETTING_CAPABILITY_OVERRIDES);
    return;
  }
  await setSetting(db, SETTING_CAPABILITY_OVERRIDES, JSON.stringify(map));
}

export async function setCapabilityOverride(
  db: DB,
  key: string,
  override: CapabilityOverride,
): Promise<void> {
  const map = parseMap(await getSetting(db, SETTING_CAPABILITY_OVERRIDES));
  const entry: StoredOverride = {};
  if (override.prompt?.trim()) {
    entry.prompt = override.prompt;
  }
  if (override.model && !isEmptySceneModel(override.model)) {
    entry.model = JSON.parse(serializeSceneModel(override.model));
  }
  if (!entry.prompt && entry.model === undefined) {
    delete map[key];
  } else {
    map[key] = entry;
  }
  await writeMap(db, map);
}

export async function clearCapabilityOverride(db: DB, key: string): Promise<void> {
  const map = parseMap(await getSetting(db, SETTING_CAPABILITY_OVERRIDES));
  if (map[key] === undefined) {
    return;
  }
  delete map[key];
  await writeMap(db, map);
}
