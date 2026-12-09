import { makeIds } from './id';

/** Stage ① generates at most 2 protagonists + 3 core characters. */
export const STAGE_CARD_ID_POOL_SIZE = 6;

/**
 * Pre-generate ids for the character cards of one stage-① generation. The ids
 * use the normal `makeId` format; the model writes them onto the character
 * cards and references them from the work card.
 */
export function makeStageCardIds(): string[] {
  return makeIds(STAGE_CARD_ID_POOL_SIZE);
}

/**
 * Hidden per-turn instruction listing the ids available for this reply. It is
 * appended to the user message sent to the model (never shown in the chat
 * bubble). The `[[c:<卡片ID>|<姓名>]]` placeholder deliberately contains
 * non-id characters so `inlineRefToName` leaves it intact in the system prompt.
 */
export function formatCardIdHint(ids: string[]): string {
  if (ids.length === 0) {
    return '';
  }
  return [
    `【卡片ID分配】本轮可用的人物卡 id：${ids.join('、')}`,
    '- 每张人物卡都必须带 "id"，从上面按顺序取用，不得改写或另造 id；已有角色沿用历史中已分配的 id。',
    '- 作品卡中的人物相关部分（尤其【核心人物关系定位】）必须用 [[c:<卡片ID>|<姓名>]] 引用对应人物卡，不要写纯文本姓名。',
  ].join('\n');
}
