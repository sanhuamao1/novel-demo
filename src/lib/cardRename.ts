import type { ParsedCard } from './cards';

/** Repair legacy character drafts that put a requested rename in the body. */
export function repairCharacterRename(
  card: ParsedCard, originalTitle: string, userText: string,
): ParsedCard {
  if (!/改名|重命名|改成|改为|(?:姓名|名字|名称|命名|起名|取名)[^：\n]{0,12}：/.test(userText)) return card;
  const field = /^([ \t]*[-*][ \t]*(?:\*\*)?(?:姓名|人物姓名)(?:\*\*)?[：:][ \t]*)([^\r\n]+)(\r?\n|$)/m;
  const match = field.exec(card.contentMd);
  const name = match?.[2].trim().replace(/^\*\*|\*\*$/g, '').trim();
  if (!match || !name || name.length > 30 || /[，。；、\s]/.test(name)) return card;
  // An explicit title from the model wins if it already changed.
  const title = card.title === originalTitle ? name : card.title;
  if (name !== title && !(title !== originalTitle && name === originalTitle)) return card;
  return { ...card, title, contentMd: card.contentMd.replace(field, '').trim() };
}
