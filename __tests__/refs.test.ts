/**
 * @format
 */

import {
  demoteRefs,
  findRefs,
  insertAnyRef,
  makeRef,
  makeTemplateRef,
  maskRefs,
  rewriteName,
  uniqueRefs,
} from '../src/lib/refs';

describe('dual card/template refs', () => {
  it('finds both kinds with their ids and names', () => {
    const md = '看 [[c:card1234|苏晚]] 和 [[t:tpl12345|人物]]。';
    const refs = findRefs(md);
    expect(refs).toHaveLength(2);
    expect(refs[0]).toMatchObject({ kind: 'card', id: 'card1234', name: '苏晚' });
    expect(refs[1]).toMatchObject({ kind: 'template', id: 'tpl12345', name: '人物' });
  });

  it('builds a template ref token', () => {
    expect(makeTemplateRef('tpl12345', '人物')).toBe('[[t:tpl12345|人物]]');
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

  it('masks refs while preserving their kind', () => {
    const { masked, map } = maskRefs('[[c:card1234|旧]] [[t:tpl12345|模板]]');
    expect(masked).not.toContain('[[');
    expect(map.map(token => token.kind)).toEqual(['card', 'template']);
  });
});

describe('uniqueRefs', () => {
  it('de-duplicates by kind:id in first-appearance order', () => {
    const md =
      '[[c:aaaa1111|甲]] [[t:bbbb2222|模板]] [[c:aaaa1111|甲]] [[c:cccc3333|乙]]';
    expect(uniqueRefs(md)).toEqual([
      { kind: 'card', id: 'aaaa1111', name: '甲' },
      { kind: 'template', id: 'bbbb2222', name: '模板' },
      { kind: 'card', id: 'cccc3333', name: '乙' },
    ]);
  });

  it('treats the same id in different kinds as distinct and returns none for empty', () => {
    expect(uniqueRefs('[[c:same1234|甲]] [[t:same1234|甲]]')).toHaveLength(2);
    expect(uniqueRefs('没有引用')).toEqual([]);
  });
});

describe('insertAnyRef', () => {
  it('inserts a card ref at the caret and returns the caret after the token', () => {
    const md = '前后';
    const result = insertAnyRef(md, { start: 1, end: 1 }, 'card', 'card1234', '苏晚');
    expect(result.text).toBe('前[[c:card1234|苏晚]]后');
    expect(result.selection.start).toBe(1 + '[[c:card1234|苏晚]]'.length);
  });

  it('preserves the template kind', () => {
    const result = insertAnyRef('', { start: 0, end: 0 }, 'template', 'tpl12345', '人物');
    expect(result.text).toBe('[[t:tpl12345|人物]]');
  });
});
