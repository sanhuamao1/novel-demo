/**
 * @format
 */

import {
  canEditSceneField,
  chooseModel,
  isEmptySceneModel,
  parseSceneModel,
  serializeSceneModel,
  type ModelConfigLite,
} from '../src/lib/sceneModel';

describe('canEditSceneField', () => {
  it('allows everything for new scenes', () => {
    expect(canEditSceneField(null, 'name')).toBe(true);
    expect(canEditSceneField(undefined, 'scene_model_json')).toBe(true);
  });

  it('allows only the system prompt, model overrides and contexts for built-in scenes', () => {
    expect(canEditSceneField({ is_builtin: 1 }, 'system_prompt')).toBe(true);
    expect(canEditSceneField({ is_builtin: 1 }, 'scene_model_json')).toBe(true);
    expect(canEditSceneField({ is_builtin: 1 }, 'context_json')).toBe(true);
    expect(canEditSceneField({ is_builtin: 1 }, 'name')).toBe(false);
    expect(canEditSceneField({ is_builtin: 1 }, 'icon')).toBe(false);
    expect(canEditSceneField({ is_builtin: 1 }, 'role')).toBe(false);
  });

  it('allows everything for custom scenes', () => {
    expect(canEditSceneField({ is_builtin: 0 }, 'name')).toBe(true);
    expect(canEditSceneField({ is_builtin: 0 }, 'role')).toBe(true);
    expect(canEditSceneField({ is_builtin: 0 }, 'scene_model_json')).toBe(true);
    expect(canEditSceneField({ is_builtin: 0 }, 'context_json')).toBe(true);
  });
});

describe('scene_model_json', () => {
  it('parses malformed or empty values as an empty override', () => {
    expect(parseSceneModel('')).toEqual({});
    expect(parseSceneModel('{}')).toEqual({});
    expect(parseSceneModel('not json')).toEqual({});
    expect(parseSceneModel('null')).toEqual({});
  });

  it('parses valid overrides and clamps values', () => {
    const model = parseSceneModel(
      JSON.stringify({
        configId: ' cfg1 ',
        temperature: 1.4,
        max_tokens: 4096.9,
        top_p: 1.5,
        thinking: { type: 'enabled' },
        reasoning_effort: 'max',
      }),
    );
    expect(model).toEqual({
      configId: 'cfg1',
      temperature: 1.4,
      max_tokens: 4096,
      top_p: 1,
      thinking: { type: 'enabled' },
      reasoning_effort: 'max',
    });
  });

  it('drops unknown thinking and reason values', () => {
    expect(
      parseSceneModel(
        JSON.stringify({ thinking: { type: 'maybe' }, reasoning_effort: 'ultra' }),
      ),
    ).toEqual({});
  });

  it('serializes empty overrides to {}', () => {
    expect(serializeSceneModel({})).toBe('{}');
    expect(isEmptySceneModel({})).toBe(true);
    expect(isEmptySceneModel({ top_p: 0.9 })).toBe(false);
  });

  it('round-trips the bound model id', () => {
    const raw = serializeSceneModel({ configId: ' cfg1 ', model: ' m1 ' });
    expect(JSON.parse(raw)).toEqual({ configId: 'cfg1', model: 'm1' });
    expect(parseSceneModel(raw)).toEqual({ configId: 'cfg1', model: 'm1' });
  });
});

describe('chooseModel', () => {
  const configs: ModelConfigLite[] = [
    { id: 'p1', model: 'a', models_json: '["a","b"]' },
    { id: 'p2', model: 'c', models_json: '["c","d"]' },
  ];

  it('prefers the session binding', () => {
    expect(
      chooseModel({
        configs,
        sceneModel: { configId: 'p1', model: 'a' },
        session: { ai_config_id: 'p2', model: 'd' },
        lastUsed: { configId: 'p1', model: 'b' },
      }),
    ).toEqual({ configId: 'p2', model: 'd' });
  });

  it('falls back to the scene binding when the session has none', () => {
    expect(
      chooseModel({
        configs,
        sceneModel: { configId: 'p1', model: 'b' },
        session: { ai_config_id: null, model: null },
        lastUsed: null,
      }),
    ).toEqual({ configId: 'p1', model: 'b' });
  });

  it('ignores a model that is not on the provider and uses the first model', () => {
    expect(
      chooseModel({
        configs,
        sceneModel: { configId: 'p1', model: 'ghost' },
        session: null,
        lastUsed: null,
      }),
    ).toEqual({ configId: 'p1', model: 'a' });
  });

  it('falls back to last used and then the first provider', () => {
    expect(
      chooseModel({
        configs,
        sceneModel: null,
        session: null,
        lastUsed: { configId: 'p2', model: 'd' },
      }),
    ).toEqual({ configId: 'p2', model: 'd' });

    expect(chooseModel({ configs, sceneModel: null, session: null, lastUsed: null })).toEqual({
      configId: 'p1',
      model: 'a',
    });
  });

  it('returns null/empty when there are no providers', () => {
    expect(chooseModel({ configs: [], sceneModel: { configId: 'p1' } })).toEqual({
      configId: null,
      model: '',
    });
  });
});
