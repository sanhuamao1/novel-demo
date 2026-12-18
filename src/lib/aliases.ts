/** Parse / normalize the JSON alias list stored on a card. */
export function parseAliases(raw: string | null | undefined): string[] {
  if (!raw) {
    return [];
  }
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? normalizeAliases(parsed) : [];
  } catch {
    return [];
  }
}

export function normalizeAliases(input: unknown): string[] {
  if (!Array.isArray(input)) {
    return [];
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of input) {
    if (typeof entry !== 'string') {
      continue;
    }
    const value = entry.trim();
    if (!value || seen.has(value)) {
      continue;
    }
    seen.add(value);
    out.push(value);
  }
  return out;
}

export function serializeAliases(list: string[]): string {
  return JSON.stringify(normalizeAliases(list));
}
