import { agentResultFromTerminal } from '../../src/ai/agent/result/agentResult';
import { getAgentToolNames } from '../../src/ai/agent/tools/permissions';

test('rename proposal requires an identified card and concrete new title', () => {
  expect(agentResultFromTerminal('propose_rename', JSON.stringify({ cardId: 'person-1', newTitle: '陆昭' })))
    .toEqual({ kind: 'rename', cardId: 'person-1', newTitle: '陆昭', keepOldAlias: true });
  expect(agentResultFromTerminal('propose_rename', JSON.stringify({ cardId: '', newTitle: '陆昭' })))
    .toBeNull();
  expect(agentResultFromTerminal('propose_rename', JSON.stringify({ cardId: 'person-1', newTitle: '未命名' })))
    .toBeNull();
});

test('rename is only available when a book is bound', () => {
  expect(getAgentToolNames({ bookId: 'book' })).toContain('propose_rename');
  expect(getAgentToolNames({ bookId: null })).not.toContain('propose_rename');
});
