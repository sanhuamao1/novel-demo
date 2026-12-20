import { parseAliases } from '../../lib/aliases';
import { splitCardModule } from '../../lib/cardModule';

export type SearchableCard = {
  title: string;
  content_md: string;
  aliases_json?: string | null;
  updated_at?: number;
};

export type CardMatch = {
  score: number;
  matchedBy: 'title' | 'alias' | 'body' | 'recent';
  matchedAlias?: string;
};

function normalize(value: string): string {
  return value.trim().toLocaleLowerCase();
}

/** Show the passage that caused a body match, even when it is outside the preview. */
export function matchExcerpt(content: string, query: string): string | undefined {
  const body = splitCardModule(content).template;
  const needle = normalize(query);
  if (!needle) return undefined;
  const index = body.toLocaleLowerCase().indexOf(needle);
  if (index < 0) return undefined;
  return body.slice(Math.max(0, index - 60), index + needle.length + 100).replace(/\s+/g, ' ').trim();
}

/**
 * Rank a card against a query. Exact identity matches always outrank partial
 * matches; aliases are treated as identity fields, not ordinary body text.
 */
export function scoreCardMatch(
  card: SearchableCard,
  query: string,
  includeBody = true,
): CardMatch | null {
  const needle = normalize(query);
  if (!needle) {
    return { score: 0, matchedBy: 'recent' };
  }

  const candidates: CardMatch[] = [];
  const title = normalize(card.title);
  if (title === needle) candidates.push({ score: 100, matchedBy: 'title' });
  else if (title.startsWith(needle)) candidates.push({ score: 85, matchedBy: 'title' });
  else if (title.includes(needle)) candidates.push({ score: 70, matchedBy: 'title' });

  for (const alias of parseAliases(card.aliases_json)) {
    const normalizedAlias = normalize(alias);
    if (normalizedAlias === needle) {
      candidates.push({ score: 95, matchedBy: 'alias', matchedAlias: alias });
    } else if (normalizedAlias.startsWith(needle)) {
      candidates.push({ score: 82, matchedBy: 'alias', matchedAlias: alias });
    } else if (normalizedAlias.includes(needle)) {
      candidates.push({ score: 68, matchedBy: 'alias', matchedAlias: alias });
    }
  }

  if (includeBody && normalize(card.content_md).includes(needle)) {
    candidates.push({ score: 20, matchedBy: 'body' });
  }

  return candidates.sort((a, b) => b.score - a.score)[0] ?? null;
}

/** Stable relevance ordering with recency used only as a tie-breaker. */
export function rankCardMatches<T extends SearchableCard>(
  cards: T[],
  query: string,
  includeBody = true,
): Array<T & { match: CardMatch }> {
  return cards
    .map(card => {
      const match = scoreCardMatch(card, query, includeBody);
      return match ? { ...card, match } : null;
    })
    .filter((card): card is T & { match: CardMatch } => card !== null)
    .sort((a, b) => {
      if (b.match.score !== a.match.score) return b.match.score - a.match.score;
      return (b.updated_at ?? 0) - (a.updated_at ?? 0);
    });
}
