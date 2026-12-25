/** Choose a free title without overwriting another card. */
export function nextCopyTitle(base: string, existing: Set<string>): string {
  const title = base.trim() || '未命名';
  if (!existing.has(title)) return title;
  let candidate = `${title} 副本`;
  let index = 2;
  while (existing.has(candidate)) {
    candidate = `${title} 副本 ${index}`;
    index += 1;
  }
  return candidate;
}
