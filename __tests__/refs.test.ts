/**
 * @format
 */

import {
  demoteRefs,
  findRefs,
  makeRef,
  makeTemplateRef,
  maskRefs,
  resolveRefNames,
  rewriteName,
  insertTemplateRef,
} from '../src/lib/refs';

describe('dual card/template refs', () => {
  it('finds both kinds with their ids and names', () => {
    const md = '看 [[c:card1234|苏晚]] 和 [[t:tpl12345|人物]]。';
    const refs = findRefs(md);
    expect(refs).toHaveLength(2);
    expect(refs[0]).toMatchObject({ kind: 'card', id: 'card1234', name: '苏晚' });
    expect(refs[1]).toMatchObject({ kind: 'template', id: 'tpl12345', name: '人物' });
  });

  it('builds and inserts a template ref', () => {
    expect(makeTemplateRef('tpl12345', '人物')).toBe('[[t:tpl12345|人物]]');
    const result = insertTemplateRef('ab', { start: 1, end: 1 }, 'tpl12345', '人物');
    expect(result.text).toBe('a[[t:tpl12345|人物]]b');
    expect(result.selection).toEqual({ start: 18, end: 18 });
  });

  it('escapes the pipe and bracket in names', () => {
    expect(makeRef('card1234', 'A|B]')).toBe('[[c:card1234|A\\|B\\]]]');
    expect(findRefs(makeRef('card1234', 'A|B]'))[0].name).toBe('A|B]');
  });

  it('rewrites and demotes both kinds while preserving the kind', () => {
    const md = '[[c:same1234|旧]] / [[t:same1234|旧模板]]';
    const rewritten = rewriteName(md, 'same1234', '新');
    expect(rewritten.count).toBe(2);
    expect(rewritten.md).toBe('[[c:same1234|新]] / [[t:same1234|新]]');

    const demoted = demoteRefs(rewritten.md, 'same1234', '纯文本');
    expect(demoted.count).toBe(2);
    expect(demoted.md).toBe('纯文本 / 纯文本');
  });

  it('masks refs with their kind and resolves names', () => {
    const { masked, map } = maskRefs('[[c:card1234|旧]] [[t:tpl12345|模板]]');
    expect(masked).not.toContain('[[');
    expect(map.map(token => token.kind)).toEqual(['card', 'template']);

    const resolved = resolveRefNames('[[c:card1234|旧]]', new Map([['card1234', '新名']]));
    expect(resolved).toBe('[[c:card1234|新名]]');
  });
});
