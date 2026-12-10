/**
 * Build the (user-visible) prompt that gets pre-filled into the AI input box when
 * the user taps a category's 「AI 生成」. It is NOT a system prompt — it simply
 * tells the agent, in one turn, what to produce and which skeleton to read.
 *
 * The skeleton (body template + `` ```guide `` block) is read at runtime via the
 * `read_template` tool, so the guide is never duplicated here.
 */

export type TemplateRef = { kind: 'key' | 'id'; value: string };

export type CardGenerationInput = {
  categoryName: string;
  /** Which skeleton to read: a preset category uses its `key`, a custom one its
   * bound template `id`. `null` = no skeleton bound (write from scratch). */
  templateRef: TemplateRef | null;
  isDocument: boolean;
  /** `edit` = update an existing card (read it first); `create` = new card. */
  mode: 'create' | 'edit';
};

function readInstruction(ref: TemplateRef | null): string {
  if (!ref) {
    return '按「{name}」这一类卡片的常规结构撰写正文';
  }
  if (ref.kind === 'id') {
    return `先用 read_template（id 传「${ref.value}」）读取它的骨架模板，严格按其小节结构与 guide 指引撰写正文`;
  }
  return `先用 read_template 读取 key 为「${ref.value}」的骨架模板，严格按其小节结构与 guide 指引撰写正文`;
}

export function buildCardGenerationPrompt(input: CardGenerationInput): string {
  const target = input.isDocument ? '文档' : '卡片';
  const ref = input.templateRef;
  const read = readInstruction(ref).replace('{name}', input.categoryName);
  const lines = [
    `为「${input.categoryName}」生成一张${target}。`,
    `${read}。`,
  ];
  if (input.mode === 'edit') {
    lines.push(`更新已有${target}前先用 read_card 读取它的当前正文，避免覆盖未知内容。`);
  }
  lines.push(
    `用 emit_cards 提交，categoryName 填「${input.categoryName}」，正文里不要出现 ` +
      '```guide 代码块。',
  );
  return lines.join('\n');
}

/**
 * Convenience: derive the template reference for a category. Preset categories
 * read their skeleton by `key`; custom categories read their bound template by
 * `id` (falling back to "no template" when nothing is bound).
 */
export function templateRefForCategory(
  category: { key: string | null; card_template_id: string | null },
): TemplateRef | null {
  if (category.key) {
    return { kind: 'key', value: category.key };
  }
  if (category.card_template_id) {
    return { kind: 'id', value: category.card_template_id };
  }
  return null;
}

/** Pre-filled generation prompt for a category's「AI 生成」entry. */
export function buildCategoryGeneratePrefill(
  category: {
    name: string;
    key: string | null;
    card_template_id: string | null;
    view: string;
  },
  mode: 'create' | 'edit' = 'create',
): string {
  return buildCardGenerationPrompt({
    categoryName: category.name,
    templateRef: templateRefForCategory(category),
    isDocument: category.view === 'document',
    mode,
  });
}
