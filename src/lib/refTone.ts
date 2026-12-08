/**
 * Visual tone of an association (`@tag`), so the four picker tabs are
 * distinguishable at a glance:
 *   设定 (lore) / 模板 (template) / 大纲 (outline) / 章节 (chapter).
 *
 * A stored `ContentRef` only knows `card | template | chapter`; the 设定 vs 大纲
 * split is derived from the card's current category placement (resolved live,
 * see `AiTabScreen`). This module only maps a tone to its fixed color.
 */
export type RefTone = 'lore' | 'template' | 'outline' | 'narrative' | 'chapter';

// Colors deliberately avoid the theme accent blue (#38bdf8) so tags stay
// distinct from the「@」button.
export const REF_TONE_COLOR: Record<RefTone, string> = {
  lore: '#f472b6', // 粉 · 设定
  template: '#34d399', // 绿 · 模板
  outline: '#fbbf24', // 黄 · 大纲
  narrative: '#fb923c', // 橙 · 叙事
  chapter: '#a78bfa', // 紫 · 章节
};

export function refToneColor(tone: RefTone): string {
  return REF_TONE_COLOR[tone];
}
