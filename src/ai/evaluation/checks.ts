export type CheckSpec =
  | { kind: 'seedFormat'; count: number }
  | { kind: 'contains'; text: string }
  | { kind: 'excludes'; text: string }
  | { kind: 'tool'; name: string }
  | { kind: 'card'; category: string; title?: string; id?: string };

export type EvalCase = {
  id: string;
  suite: 'ideas' | 'cards' | 'retrieval' | 'collaboration' | 'context';
  input: string;
  system?: string;
  tools?: boolean;
  checks: CheckSpec[];
  quality?: boolean;
};

export type EvalOutput = {
  text: string;
  calls: { name: string; args: Record<string, unknown> }[];
};
export type CheckResult = { kind: CheckSpec['kind']; pass: boolean; detail: string };

export function checkOutput(output: EvalOutput, checks: CheckSpec[]): CheckResult[] {
  return checks.map(check => {
    let pass = false;
    let detail = '';
    switch (check.kind) {
      case 'seedFormat': {
        const lines = output.text.trim().split(/\r?\n/).filter(x => x.trim());
        pass = lines.length === check.count && lines.every(x => /^\s*\[[^\]\r\n]{2,6}\]\s*\S.+/.test(x)) &&
          new Set(lines.map(x => x.trim())).size === lines.length;
        detail = '检查行数、题材前缀与重复';
        break;
      }
      case 'contains':
        pass = output.text.includes(check.text);
        detail = '包含指定文本';
        break;
      case 'excludes':
        pass = !output.text.includes(check.text);
        detail = '不包含指定文本';
        break;
      case 'tool':
        pass = output.calls.some(c => c.name === check.name);
        detail = '检查工具 ' + check.name;
        break;
      case 'card': {
        const call = output.calls.find(c => c.name === 'emit_cards');
        const items = call?.args.items;
        pass = Array.isArray(items) && items.some((item: unknown) => {
          if (!item || typeof item !== 'object') return false;
          const card = item as Record<string, unknown>;
          return card.categoryName === check.category && typeof card.title === 'string' &&
            !!card.title.trim() && typeof card.contentMd === 'string' && !!card.contentMd.trim() &&
            (!check.title || card.title === check.title) && (!check.id || card.id === check.id);
        });
        detail = '检查卡片分类、标题、正文及指定 ID';
        break;
      }
    }
    return { kind: check.kind, pass, detail };
  });
}

export type QualityReview = { logic: number; causality: number; consistency: number; instruction: number; evidence: string };

export function parseReview(raw: string): QualityReview | null {
  try {
    const value = JSON.parse(raw.replace(/^\s*```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '')) as Record<string, unknown>;
    const keys = ['logic', 'causality', 'consistency', 'instruction'] as const;
    if (!value || !keys.every(k => typeof value[k] === 'number' && Number.isInteger(value[k]) &&
      (value[k] as number) >= 1 && (value[k] as number) <= 5) ||
      typeof value.evidence !== 'string' || !value.evidence.trim()) return null;
    return value as QualityReview;
  } catch { return null; }
}
