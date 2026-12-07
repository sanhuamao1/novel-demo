/**
 * @format
 */

import { isProtagonist, parseCharacterRole, readField } from '../src/lib/cardFilters';

describe('readField', () => {
  it('reads a filled field line', () => {
    expect(readField('- 角色类型：主角\n- 性别：男', '角色类型')).toBe('主角');
    expect(readField('角色类型：配角', '角色类型')).toBe('配角');
  });

  it('tolerates whitespace and a leading bullet', () => {
    expect(readField('  -  角色类型  :  主角  ', '角色类型')).toBe('主角');
  });

  it('reads an arbitrary label', () => {
    expect(readField('- 地点类型：资源产地、信息中心', '地点类型')).toBe('资源产地、信息中心');
  });

  it('returns null for a blank template or missing field', () => {
    expect(readField('- 角色类型：□ 主角　□ 配角　□ 反派', '角色类型')).toBeNull();
    expect(readField('- 身份：医生', '角色类型')).toBeNull();
    expect(readField('', '角色类型')).toBeNull();
  });
});

describe('parseCharacterRole', () => {
  it('reads the role', () => {
    expect(parseCharacterRole('- 角色类型：主角')).toBe('主角');
    expect(parseCharacterRole('## 一、角色卡封面\n- 角色类型：反派')).toBe('反派');
  });

  it('returns null for the unchecked template', () => {
    expect(parseCharacterRole('- 角色类型：□ 主角　□ 配角　□ 反派')).toBeNull();
  });
});

describe('isProtagonist', () => {
  it('is true only for 主角', () => {
    expect(isProtagonist('- 角色类型：主角')).toBe(true);
    expect(isProtagonist('- 角色类型：配角')).toBe(false);
    expect(isProtagonist('- 角色类型：□ 主角　□ 配角　□ 反派')).toBe(false);
  });
});
