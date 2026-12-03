# 修复：Agnes SSE 用 `\r\n\r\n` 分帧导致误报「AI 响应超时」

## 根因（已确认）
- `src/lib/sse.ts` 的 `drain()` 只按 `'\n\n'` 切事件、按 `'\n'` 拆行。
- Agnes（FastAPI + sse-starlette）默认 `DEFAULT_SEPARATOR="\r\n"`，事件以 `\r\n\r\n` 结束，且每 15s 发 `: ping\r\n\r\n` 心跳。
- 纯 `\r\n\r\n` 中不存在 `\n\n` → 一个事件都切不出 → `emitDelta` 从不调用 → `firstTimer`（30s）触发 → 「AI 响应超时」。
- RN 网络层无原生超时（OkHttpClientProvider 全部 0），`xhr.timeout=0`，所以错误只能来自 JS 计时器，符合「时间没超但报超时」。
- 复现：旧解析器对 CRLF 帧 `emitted=""`；兼容后 `emitted="你好，世界"`。

## 改动 1：`src/lib/sse.ts`
### 1.1 新增 `touch()`，`emitDelta` 复用
```ts
const touch = () => {
  if (firstTimer) {
    clearTimeout(firstTimer);
    firstTimer = null;
  }
  resetIdle();
};

const emitDelta = (delta: string) => {
  if (delta.length === 0) return;
  touch();
  emitted += delta;
  onDelta(delta);
};
```

### 1.2 `drain()` 兼容 `\r\n\r\n` / `\n\n` / `\r\r`，且任何完整块都 `touch()`
新增模块级工具：
```ts
const EVENT_SEPARATORS = ['\r\n\r\n', '\n\n', '\r\r'] as const;
const LINE_SEPARATOR = /\r\n|\r|\n/;

function findEventSeparator(text: string): { index: number; length: number } | null {
  let best: { index: number; length: number } | null = null;
  for (const sep of EVENT_SEPARATORS) {
    const i = text.indexOf(sep);
    if (i !== -1 && (best === null || i < best.index)) {
      best = { index: i, length: sep.length };
    }
  }
  return best;
}
```
替换 `drain()`：
```ts
const consumeBlock = (block: string) => {
  // 任何完整事件（含 `: ping` 心跳 / role-only / usage）都代表连接存活。
  touch();
  const dataLines: string[] = [];
  for (const line of block.split(LINE_SEPARATOR)) {
    const trimmed = line.trim();
    if (trimmed.startsWith('data:')) {
      dataLines.push(trimmed.slice(5).trimStart());
    }
  }
  if (dataLines.length > 0) {
    handleData(dataLines.join('\n'));
  }
};

const drain = () => {
  let match = findEventSeparator(pending);
  while (match !== null && !sawDone) {
    const block = pending.slice(0, match.index);
    pending = pending.slice(match.index + match.length);
    consumeBlock(block);
    match = findEventSeparator(pending);
  }
};
```

### 1.3 `finishTail()` 拆行兼容 CRLF
把 `trailing.split('\n')` 改为 `trailing.split(LINE_SEPARATOR)`；`handleData` 保持不变。

### 1.4（可选）`handleData` 里 reasoning/role-only 不产出正文
保持现状即可（只收 `delta.content`）。心跳块没有 `data:` 行，不会进正文。

## 改动 2：`__tests__/sse.test.ts` 回归用例
在 `describe('streamChat SSE parsing', ...)` 内新增：

```ts
it('parses CRLF-delimited SSE frames (sse-starlette style)', () => {
  const deltas: string[] = [];
  let done = false;
  run(d => deltas.push(d), () => { done = true; }, e => { throw e; });
  const xhr = MockXHR.last!;
  const frame = (c: string) =>
    `data: ${JSON.stringify({ choices: [{ delta: { content: c } }] })}\r\n\r\n`;
  xhr.emit(4, ': ping\r\n\r\n' + frame('AB') + frame('CD') + 'data: [DONE]\r\n\r\n');
  expect(deltas.join('')).toBe('ABCD');
  expect(done).toBe(true);
});

it('treats heartbeat/comment frames as liveness (no false timeout)', () => {
  jest.useFakeTimers();
  try {
    let error: Error | null = null;
    const deltas: string[] = [];
    run(d => deltas.push(d), () => {}, e => { error = e; });
    const xhr = MockXHR.last!;
    let body = '';
    const push = (chunk: string) => { body += chunk; xhr.emit(3, body); };

    push(': ping\r\n\r\n');
    jest.advanceTimersByTime(20_000);          // t=20s
    push(': ping\r\n\r\n');                    // touch：清 firstTimer、重置 idle
    jest.advanceTimersByTime(20_000);          // t=40s（若未重置会在 30s 报超时）
    push(`data: ${JSON.stringify({ choices: [{ delta: { content: 'OK' } }] })}\r\n\r\n`);
    push('data: [DONE]\r\n\r\n');

    expect(error).toBeNull();
    expect(deltas.join('')).toBe('OK');
  } finally {
    jest.useRealTimers();
  }
});
```

> 注意：既有 LF 用例（progressive / dropped tail / HTTP error / 429 / empty）必须继续通过。

## 改动 3：校验
```
npx tsc --noEmit
npx eslint src/lib/sse.ts __tests__/sse.test.ts
npx jest __tests__/sse.test.ts
npx jest        # 全量
```

## 影响面
- 仅 `src/lib/sse.ts`（所有流式场景共用：AI Tab / 灵感起书 / 润色）。
- 对 DeepSeek（LF）无回归；对 Agnes（CRLF + 心跳）修复超时。
