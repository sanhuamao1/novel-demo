/**
 * @format
 */

import {
  parseSessionConfig,
  serializeSessionConfig,
} from '../src/lib/sessionConfig';

describe('sessionConfig adoptedRefs', () => {
  it('round-trips adopted refs alongside the initial attachments', () => {
    const raw = serializeSessionConfig({
      attachments: [{ kind: 'template', id: 't1' }],
      adoptedRefs: [
        { kind: 'card', id: 'c1' },
        { kind: 'card', id: 'c1' },
        { kind: 'card', id: 'c2' },
      ],
      instruction: '补充要求',
    });
    const config = parseSessionConfig(raw);
    expect(config.attachments).toEqual([{ kind: 'template', id: 't1' }]);
    expect(config.adoptedRefs).toEqual([
      { kind: 'card', id: 'c1' },
      { kind: 'card', id: 'c2' },
    ]);
    expect(config.instruction).toBe('补充要求');
  });

  it('omits adoptedRefs when there is nothing adopted', () => {
    const raw = serializeSessionConfig({ attachments: [], instruction: '' });
    expect(JSON.parse(raw)).not.toHaveProperty('adoptedRefs');
    expect(parseSessionConfig(raw).adoptedRefs).toBeUndefined();
  });

  it('parses legacy configs without adoptedRefs', () => {
    const config = parseSessionConfig(
      JSON.stringify({ attachments: [{ kind: 'card', id: 'c1' }], instruction: '' }),
    );
    expect(config.attachments).toEqual([{ kind: 'card', id: 'c1' }]);
    expect(config.adoptedRefs).toBeUndefined();
  });
});
