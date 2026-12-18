export type Sel = { start: number; end: number };
export type Result = { text: string; selection: Sel };

export type UnsupportedSyntax = { images: boolean; html: boolean };

export function hasUnsupportedSyntax(md: string): UnsupportedSyntax | null {
  const images = /!\[[^\]]*\]\([^)]*\)/.test(md) || /<img\b/i.test(md);
  const html = /<\/?[a-zA-Z][^>]*>/.test(md);
  if (!images && !html) {
    return null;
  }
  return { images, html };
}
