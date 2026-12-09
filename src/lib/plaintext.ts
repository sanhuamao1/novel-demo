/**
 * Plain-text helpers for list previews (category card list). These strip the
 * Markdown/ref syntax without needing the M3 renderer.
 */

const REF_RE = /\[\[(?:c|t):[^\]|]+\|([^\]]+)\]\]/g;

/** Replace `[[c:id|name]]` / `[[t:id|name]]` refs with the display name. */
function resolveRefs(md: string): string {
  return md.replace(REF_RE, (_match, name: string) => name);
}

/** Strip the Markdown subset used in the app down to readable plain text. */
export function stripMarkdown(md: string): string {
  let text = resolveRefs(md);

  // Drop the internal ```guide block entirely (fence + body).
  text = text.replace(/```guide\b[\s\S]*?(?:```|$)/g, '');

  // Drop fenced code block fences but keep inner text.
  text = text.replace(/```[^\n]*\n?/g, '');

  return (
    text
      // Heading markers: "## Title" -> "Title"
      .replace(/^\s{0,3}#{1,6}\s+/gm, '')
      // Blockquote markers
      .replace(/^\s{0,3}>\s?/gm, '')
      // Unordered list markers
      .replace(/^\s{0,3}[-*+]\s+/gm, '')
      // Ordered list markers
      .replace(/^\s{0,3}\d+\.\s+/gm, '')
      // Horizontal rules
      .replace(/^\s{0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/gm, '')
      // Inline code backticks
      .replace(/`+/g, '')
      // Bold / italic / underscore emphasis
      .replace(/\*\*|__/g, '')
      .replace(/\*|_/g, '')
  );
}

/** Flatten to a single line for list previews. */
function toSingleLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** First `max` characters of the stripped body, ellipsized when truncated. */
export function previewText(md: string, max = 60): string {
  const line = toSingleLine(stripMarkdown(md));
  if (line.length <= max) {
    return line;
  }
  return `${line.slice(0, max)}…`;
}
