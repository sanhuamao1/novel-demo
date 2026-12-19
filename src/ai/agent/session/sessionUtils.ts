export function makeTitle(input: string): string {
  const firstLine = input.trim().split(/\r?\n/)[0]?.trim() ?? '';
  if (!firstLine) {
    return '未命名会话';
  }
  return firstLine.length > 20 ? firstLine.slice(0, 20) : firstLine;
}
