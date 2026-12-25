import { validDraftReferences } from '../../../domain/narrative/connectionPlan';
import { loadReadView } from '../../context/scope/readView';
import {
  chatOnce,
  isConnectionError,
  streamChat,
  type ChatConfig,
  type ChatMessage,
  type ChatResult,
  type ChatTool,
  type ToolCall,
} from '../../core/transport/sse';
import { contextBudget, estimateMessages, trimToolResults } from '../../context/budget/contextBudget';
import { executeTool, isTerminalTool, type ToolContext } from '../tools';
import { parseToolError } from '../tools/executors/toolErrors';
import { agentResultFromTerminal, type AgentResult } from '../result/agentResult';
import { parseTaskState, type TaskState } from '../task/taskState';
import { resolvedQuestionTopic } from '../task/collaboration';
import { queryOne } from '../../../db/sql';
import { repairCharacterRename } from '../../../lib/cardRename';
import type { TurnSource } from '../../context/turn/turnContext';

/**
 * Agent turn engine.
 *
 * A single user turn may involve several model calls: the model searches, reads
 * cards, then finally answers. The tool results live ONLY in this loop's working
 * message list — they are never returned to the caller / persisted as chat
 * history. The turn ends with an `AgentResult`: structured output arrives through
 * the terminal tools (`emit_cards` / `ask_question`), everything else is text.
 */

export type AgentTrace =
  | { kind: 'reasoning'; text: string }
  | { kind: 'tool'; name: string; args: string; result: string; sources?: TurnSource[] };

export type AgentRunArgs = {
  onTaskState?: (state: TaskState) => void;
  taskUserText?: string;
  taskState?: TaskState | null;
  config: ChatConfig;
  /** Tools to offer; `null`/empty ⇒ plain conversation (no tool loop). */
  tools?: ChatTool[] | null;
  /** Frozen system prompt (workspace directory + rules). */
  system: string | null;
  /** Persistent history, already ending with this turn's user message. */
  history: ChatMessage[];
  /** Tool executor context (db + book scope). */
  toolContext: ToolContext;
  /** Optional wire-capture scope (developer inspector); omitted = not logged. */
  wire?: { sessionId: string };
  maxSteps?: number;
  /** Rough prompt budget; exceeding it forces a final, tool-less answer. */
  maxTokensBudget?: number;
  onReasoningDelta?: (delta: string) => void;
  /** Live assistant text as it streams (shown in place of a "generating" spinner). */
  onTextDelta?: (delta: string) => void;
  /** A new model step is starting (its streamed text belongs to a fresh answer). */
  onStepStart?: () => void;
  /** Partial function-name fragment as a tool call streams in (prefix-match it). */
  onToolCallName?: (nameFragment: string) => void;
  /** Phase label for live UI (e.g. "检索「主角」", "读取 人物·萧战"). */
  onPhase?: (label: string | null) => void;
  onTrace?: (trace: AgentTrace) => void;
  onFinal: (result: AgentResult) => void;
  onError: (error: Error) => void;
};

const DEFAULT_MAX_STEPS = 12;
const DEFAULT_TOKEN_BUDGET = 120_000;
const MAX_TRANSIENT_TOOL_RETRIES = 1;

/**
 * Appended to the system prompt on the final turn, which carries no tools
 * (step budget exhausted or over the token budget). The model must produce the
 * final result now instead of trying to search again.
 */
const FORCE_FINAL_INSTRUCTION =
  '本轮没有检索工具，请直接产出最终结果：要出卡就调用 emit_cards，明确改名且已确认卡片 ID 时调用 propose_rename，要提问就调用 ask_question，否则直接文本回答。';

/**
 * Parse tool calls a model emitted as plain text instead of native `tool_calls`.
 * Qwen-style gateways without a tool-call parser leave the model's native XML in
 * `content`, so this normalizes it back into `ToolCall`s to be executed. Supports
 * `<tool_call>{"name":…,"arguments":…}</tool_call>` and
 * `<function=NAME>…<parameter=KEY>value</parameter>…</function>`.
 */
export function parseTextToolCalls(content: string): ToolCall[] {
  if (!content || !/tool_call|function\s*=/i.test(content)) {
    return [];
  }
  const calls: ToolCall[] = [];

  const jsonRe = /<tool_call>\s*(\{[\s\S]*?\})\s*<\/tool_call>/gi;
  let match: RegExpExecArray | null;
  while ((match = jsonRe.exec(content)) !== null) {
    try {
      const obj = JSON.parse(match[1]) as { name?: unknown; arguments?: unknown };
      const name = typeof obj.name === 'string' ? obj.name : '';
      if (!name) {
        continue;
      }
      const args =
        typeof obj.arguments === 'string' ? obj.arguments : JSON.stringify(obj.arguments ?? {});
      calls.push({
        id: `text_${calls.length}`,
        type: 'function',
        function: { name, arguments: args },
      });
    } catch {
      // not JSON — ignore
    }
  }
  if (calls.length > 0) {
    return calls;
  }

  const fnRe = /<function\s*=\s*([\w.-]+)\s*>([\s\S]*?)(?:<\/function>|$)/gi;
  while ((match = fnRe.exec(content)) !== null) {
    const name = match[1];
    const body = match[2] ?? '';
    const args: Record<string, string> = {};
    const paramRe = /<parameter\s*=\s*([\w.-]+)\s*>([\s\S]*?)(?:<\/parameter>|(?=<parameter\s*=)|$)/gi;
    let param: RegExpExecArray | null;
    while ((param = paramRe.exec(body)) !== null) {
      args[param[1]] = param[2].trim();
    }
    calls.push({
      id: `text_${calls.length}`,
      type: 'function',
      function: { name, arguments: JSON.stringify(args) },
    });
  }
  return calls;
}

/**
 * Strip any tool-call markup from a final answer so raw `<tool_call>` / `<function=…>`
 * text is never shown or persisted. Removes complete blocks, then any residual
 * tags, then truncates an unclosed opener left by a dropped stream tail.
 */
export function stripToolCallMarkup(content: string): string {
  if (!content || !/tool_call|function\s*=/i.test(content)) {
    return content;
  }
  let out = content;
  out = out.replace(/<tool_call>[\s\S]*?<\/tool_call>/gi, '');
  out = out.replace(/<function\s*=[\s\S]*?<\/function>/gi, '');
  out = out.replace(/<\/?(?:tool_call|function|parameter)(?:\s*=[^>]*)?>/gi, '');
  const openIdx = out.search(/<(?:tool_call|function\s*=)/i);
  if (openIdx !== -1) {
    out = out.slice(0, openIdx);
  }
  return out.trim();
}

/** Translate a tool call into a short human phase label for the UI. */
function phaseLabel(name: string, rawArgs: string): string {
  let args: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(rawArgs || '{}');
    if (parsed && typeof parsed === 'object') {
      args = parsed as Record<string, unknown>;
    }
  } catch {
    // ignore
  }
  const str = (key: string) => (typeof args[key] === 'string' ? (args[key] as string) : '');
  switch (name) {
    case 'search_cards':
      return str('query') ? `检索「${str('query')}」` : '检索卡片';
    case 'list_cards':
      return `列出「${str('category') || '分类'}」`;
    case 'list_categories':
      return '查看分类';
    case 'read_card':
      return '读取卡片';
    case 'read_template':
      return `读取模板「${str('key')}」`;
    case 'read_chapter':
      return '读取章节';
    default:
      return name;
  }
}

/** Resolve into `ChatResult`; falls back to non-streaming on a dead connection. */
function streamStep(
  config: ChatConfig,
  messages: ChatMessage[],
  tools: ChatTool[] | null,
  handlers: {
    onReasoningDelta?: (delta: string) => void;
    onTextDelta?: (delta: string) => void;
    onToolCallName?: (nameFragment: string) => void;
  },
  registerAbort: (abort: () => void) => void,
  wire?: { sessionId: string },
): Promise<ChatResult> {
  return new Promise<ChatResult>((resolve, reject) => {
    let sawOutput = false;
    const abort = streamChat({
      config,
      messages,
      tools: tools ?? undefined,
      wire,
      onDelta: delta => {
        sawOutput = true;
        handlers.onTextDelta?.(delta);
      },
      onReasoning: delta => {
        sawOutput = true;
        handlers.onReasoningDelta?.(delta);
      },
      onToolCallName: handlers.onToolCallName,
      onDone: resolve,
      onError: error => {
        if (isConnectionError(error) && !sawOutput) {
          const controller = new AbortController();
          registerAbort(() => controller.abort());
          chatOnce(
            config,
            messages,
            tools ? { tools, wire, signal: controller.signal } : { wire, signal: controller.signal },
          )
            .then(resolve)
            .catch(reject);
          return;
        }
        reject(error);
      },
    });
    registerAbort(abort);
  });
}

/**
 * Run one agent turn. Returns an abort function. The final answer is delivered
 * through `onFinal`; traces (reasoning + tool steps) through `onTrace`.
 */
export function runAgent(args: AgentRunArgs): () => void {
  let cancelled = false;
  let currentAbort: (() => void) | null = null;
  const requestedMaxSteps = args.maxSteps ?? DEFAULT_MAX_STEPS;
  const maxSteps = Number.isFinite(requestedMaxSteps)
    ? Math.max(0, Math.floor(requestedMaxSteps))
    : DEFAULT_MAX_STEPS;
  const requestedBudget = args.maxTokensBudget ?? DEFAULT_TOKEN_BUDGET;
  const limits = contextBudget(args.config.model, args.config.max_tokens,
    Number.isFinite(requestedBudget) ? Math.max(0, requestedBudget) : DEFAULT_TOKEN_BUDGET);
  const budget = limits.input;
  const requestConfig = { ...args.config, max_tokens: limits.output };
  const toolList = args.tools && args.tools.length > 0 ? args.tools : null;
  let taskState = args.taskState ?? null;

  const registerAbort = (abort: () => void) => {
    currentAbort = abort;
    if (cancelled) {
      abort();
    }
  };

  const fail = (error: unknown) => {
    if (cancelled) {
      return;
    }
    cancelled = true;
    args.onPhase?.(null);
    args.onError(error instanceof Error ? error : new Error(String(error)));
  };

  (async () => {
    const working: ChatMessage[] = [...args.history];
    // Repeated identical tool calls within one turn are served from cache, so a
    // model that re-searches the same term doesn't burn steps re-querying.
    const toolCache = new Map<string, string>();
    let emptyRetries = 0;

    try {
      for (let step = 0; step <= maxSteps; step += 1) {
        if (cancelled) {
          return;
        }
        const systemMessage: ChatMessage[] = args.system ? [{ role: 'system', content: args.system }] : [];
        const overBudget = estimateMessages([...systemMessage, ...working], toolList) > budget;
        if (overBudget) {
          const trimmed = trimToolResults([...systemMessage, ...working], budget, toolList);
          working.splice(0, working.length, ...trimmed.slice(systemMessage.length));
        }
        const forcedFinal = step >= maxSteps || overBudget;
        // When retrieval is disabled by the step/token budget, retain terminal
        // output tools so structured drafts and author questions still work.
        const terminalTools = toolList?.filter(item => isTerminalTool(item.function.name)) ?? [];
        const finalTools = terminalTools.length > 0 ? terminalTools : null;
        const useTools = step < maxSteps && !overBudget ? toolList : finalTools;

        const messages: ChatMessage[] = [];
        const systemText = forcedFinal
          ? [args.system, FORCE_FINAL_INSTRUCTION].filter(Boolean).join('\n\n')
          : args.system;
        if (systemText) {
          messages.push({ role: 'system', content: systemText });
        }
        messages.push(...working);
        if (estimateMessages(messages, useTools) > budget) {
          throw new Error('当前请求超出上下文预算，请缩短输入或开启新会话。');
        }

        args.onStepStart?.();
        const result = await streamStep(
          requestConfig,
          messages,
          useTools,
          {
            onReasoningDelta: args.onReasoningDelta,
            onTextDelta: args.onTextDelta,
            onToolCallName: args.onToolCallName,
          },
          registerAbort,
          args.wire,
        );
        if (cancelled) {
          return;
        }

        if (result.reasoning.trim()) {
          args.onTrace?.({ kind: 'reasoning', text: result.reasoning.trim() });
        }

        // Prefer native tool calls; otherwise normalize ones the model emitted
        // as text (Qwen-style gateways that skip the tool-call parser).
        const usedNative = result.toolCalls.length > 0;
        const toolCalls = usedNative
          ? result.toolCalls
          : parseTextToolCalls(result.content ?? '');

        const allowedToolNames = new Set((useTools ?? []).map(item => item.function.name));
        const terminalCalls = toolCalls.filter(call => isTerminalTool(call.function.name));
        const readCalls = toolCalls.filter(call => !isTerminalTool(call.function.name));

        // A terminal result is authoritative only when it is the sole call in
        // the model response. Mixed batches are resolved below: execute every
        // read call, return an explicit deferred result for terminal calls, and
        // let the model submit its final result on the next step with the data.
        const paired = terminalCalls.length === 2 && terminalCalls.some(c => c.function.name === 'emit_cards') &&
          terminalCalls.some(c => c.function.name === 'emit_connections');
        const terminalCall = terminalCalls.length === 1 ? terminalCalls[0] : null;
        const proposedTerminal = terminalCall
          ? agentResultFromTerminal(terminalCall.function.name, terminalCall.function.arguments)
          : null;
        const cardsCall = paired ? terminalCalls.find(c => c.function.name === 'emit_cards') : null;
        const planCall = paired ? terminalCalls.find(c => c.function.name === 'emit_connections') : null;
        const cardResult = cardsCall ? agentResultFromTerminal('emit_cards', cardsCall.function.arguments) : null;
        const planResult = planCall ? agentResultFromTerminal('emit_connections', planCall.function.arguments) : null;
        const pairedResult: AgentResult | null = cardResult?.kind === 'cards' && planResult?.kind === 'connections'
          ? { ...planResult, items: cardResult.items } : null;
        const repeatedQuestion = proposedTerminal?.kind === 'question' &&
          resolvedQuestionTopic(taskState, proposedTerminal.question.topic);
        const isValidTerminalBatch =
          terminalCall !== null &&
          proposedTerminal !== null &&
          readCalls.length === 0 &&
          !repeatedQuestion &&
          allowedToolNames.has(terminalCall.function.name);
        const validPair = !!pairedResult && readCalls.length === 0 &&
          terminalCalls.every(c => allowedToolNames.has(c.function.name));
        if ((isValidTerminalBatch && terminalCall) || validPair) {
          const agentResult = validPair ? pairedResult : proposedTerminal;
          if (agentResult?.kind === 'connections') {
            const scope = args.toolContext.scope;
            const view = scope ? await loadReadView(args.toolContext.db, scope) : null;
            const validRefs = view && agentResult.plan.suggestions.every(s =>
              (s.line.kind === 'draft' || view.cards.some(c => c.id === (s.line.kind === 'card' ? s.line.id : '') && c.placement === 'narrative')) &&
              (s.event.kind === 'draft' || view.cards.some(c => c.id === (s.event.kind === 'card' ? s.event.id : '') && c.category_key === 'event')));
            if (!validDraftReferences(agentResult.plan, agentResult.items) || !validRefs) {
              if (forcedFinal) throw new Error('关联建议包含不可用的引用，请重新生成。');
              working.push({ role: 'user', content: '关联建议包含不可用的卡片引用。请使用当前范围内真实 ID 或同轮草稿键重新提交。' });
              continue;
            }
            if (cancelled) return;
          }
          if (agentResult?.kind === 'rename') {
            const card = await queryOne<{ id: string }>(args.toolContext.db,
              'SELECT id FROM lore_items WHERE id = ? AND book_id = ?',
              [agentResult.cardId, args.toolContext.bookId ?? '']);
            if (!card) {
              if (forcedFinal) throw new Error('改名目标不属于当前作品。');
              working.push({ role: 'user', content: '改名目标卡片无效。请重新检索当前作品中的卡片 ID。' });
              continue;
            }
          }
          const preamble = stripToolCallMarkup(result.content ?? '').trim();
          let finalResult: AgentResult;
          if (!agentResult) {
            finalResult = { kind: 'text', text: stripToolCallMarkup(result.content) };
          } else if (!preamble || agentResult.kind === 'text') {
            finalResult = agentResult;
          } else if (agentResult.kind === 'connections') {
            finalResult = { ...agentResult, preamble };
          } else if (agentResult.kind === 'cards') {
            finalResult = { kind: 'cards', items: agentResult.items, preamble };
          } else if (agentResult.kind === 'rename') {
            finalResult = { ...agentResult, preamble };
          } else {
            finalResult = { kind: 'question', question: agentResult.question, preamble };
          }
          if (finalResult.kind === 'cards' && args.toolContext.bookId && args.taskUserText) {
            const items = await Promise.all(finalResult.items.map(async card => {
              if (!card.id) return card;
              const existing = await queryOne<{ title: string }>(args.toolContext.db,
                `SELECT i.title FROM lore_items i JOIN lore_categories c ON c.id = i.category_id
                 WHERE i.id = ? AND i.book_id = ? AND c.key = 'character'`,
                [card.id, args.toolContext.bookId]);
              const selectedName = taskState?.questions.some(q => q.status === 'answered') &&
                /起名|取名|名字|命名|姓名/.test(taskState.goal) && /：/.test(args.taskUserText ?? '');
              return existing ? repairCharacterRename(card, existing.title,
                (selectedName ? '改名 ' : '') + (args.taskUserText ?? '')) : card;
            }));
            if (cancelled) return;
            finalResult = { ...finalResult, items };
          }
          cancelled = true;
          args.onPhase?.(null);
          args.onFinal(finalResult);
          return;
        }

        // No (usable) tool call: the model answered directly. If tools were
        // disabled by step/token budget, never execute calls from this response.
        if (
          toolCalls.length === 0 ||
          !useTools ||
          (forcedFinal && !isValidTerminalBatch)
        ) {
          const visible = stripToolCallMarkup(result.content ?? '').trim();
          if (!visible && toolCalls.length === 0) {
            if (emptyRetries < 2 && step < maxSteps) {
              emptyRetries++;
              working.push({ role: 'user', content: '上一响应没有可见内容。请根据已有检索结果继续，直接给出回答或调用合适的终结工具。' });
              continue;
            }
            throw new Error('模型未返回有效内容，请重试。');
          }
          cancelled = true;
          args.onPhase?.(null);
          args.onFinal({ kind: 'text', text: stripToolCallMarkup(result.content) || '本次请求未能生成有效结果，请重试。' });
          return;
        }

        // Record the assistant tool-call turn, then run each retrieval tool and
        // feed the results back into the working set (what the model sees next).
        // Text-recovered calls are stripped from the visible content.
        working.push({
          role: 'assistant',
          content: usedNative ? result.content ?? '' : '',
          tool_calls: toolCalls,
        });
        for (const call of toolCalls) {
          if (cancelled) {
            return;
          }
          args.onPhase?.(phaseLabel(call.function.name, call.function.arguments));
          let toolResult: string;

          if (!allowedToolNames.has(call.function.name)) {
            toolResult = JSON.stringify({
              error: `当前执行阶段不允许调用工具 ${call.function.name}。请使用当前可用工具，或直接完成本轮。`,
              errorCode: 'tool_not_available',
              retryable: false,
            });
          } else if (isTerminalTool(call.function.name) && repeatedQuestion && call === terminalCall) {
            toolResult = JSON.stringify({
              error: '该主题的问题已经回答或跳过。请继续任务；确需重新询问时先更新任务状态。',
              errorCode: 'question_resolved',
              retryable: false,
            });
          } else if (isTerminalTool(call.function.name)) {
            toolResult = JSON.stringify({
              error: call.function.name === 'emit_cards'
                ? '卡片 title 必须是具体名称，不能留空或写「未命名」。叙事线的线名只写在 title，正文不要填写线名或线类型字段。请重新提交完整卡片列表。'
                : '终结工具必须单独调用且参数有效。请检查卡片内容或问题选项后重新提交。',
              errorCode: 'terminal_deferred',
              retryable: false,
            });
          } else if (call.function.name === 'update_task_state' && args.onTaskState) {
            let state: TaskState | null = null;
            try {
              state = parseTaskState(JSON.parse(call.function.arguments), args.taskUserText ?? '', taskState);
            } catch { /* Invalid JSON is reported to the model. */ }
            if (state) {
              taskState = state;
              args.onTaskState(state);
              toolResult = JSON.stringify({ saved: true });
            } else {
              let receivedKeys: string[] = [];
              try {
                const parsed = JSON.parse(call.function.arguments);
                if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                  receivedKeys = Object.keys(parsed as Record<string, unknown>).slice(0, 20);
                }
              } catch { /* Keep the diagnostic limited to the argument shape. */ }
              toolResult = JSON.stringify({
                error: '任务状态格式无效。请按 update_task_state 的参数结构重新提交完整状态。',
                errorCode: 'invalid_task_state',
                expected: ['version', 'goal', 'status', 'decisions', 'questions'],
                receivedKeys,
                retryable: true,
              });
            }
          } else {
            const cacheKey = `${call.function.name}\n${call.function.arguments}`;
            const cached = toolCache.get(cacheKey);
            if (cached !== undefined) {
              toolResult = cached;
            } else {
              toolResult = await executeTool(
                call.function.name,
                call.function.arguments,
                args.toolContext,
              );
              let parsedError = parseToolError(toolResult);
              let retries = 0;
              while (
                parsedError?.retryable &&
                retries < MAX_TRANSIENT_TOOL_RETRIES &&
                !cancelled
              ) {
                retries += 1;
                toolResult = await executeTool(
                  call.function.name,
                  call.function.arguments,
                  args.toolContext,
                );
                parsedError = parseToolError(toolResult);
              }
              // Do not cache a transient failure after its local retry budget is
              // exhausted; a later model step may retry with the same arguments.
              if (!parsedError?.retryable) {
                toolCache.set(cacheKey, toolResult);
              }
            }
          }

          if (cancelled) {
            return;
          }
          args.onTrace?.({
            kind: 'tool',
            name: call.function.name,
            args: call.function.arguments,
            result: toolResult,
            sources: (() => {
              if (!['read_card', 'read_chapter', 'read_template'].includes(call.function.name)) return [];
              try {
                const value = JSON.parse(toolResult);
                if (!value || value.error) return [];
                if (call.function.name === 'read_template') return [{
                  label: `模板 · ${value.name}`,
                  source: { kind: 'template', id: value.name, layer: 'template' },
                }] as TurnSource[];
                if (typeof value.id !== 'string' || !value.source) return [];
                return [{ label: `${call.function.name === 'read_card' ? value.category : '章节'} · ${value.title}`,
                  source: value.source }] as TurnSource[];
              } catch { return []; }
            })(),
          });
          working.push({
            role: 'tool',
            tool_call_id: call.id,
            content: toolResult,
          });
        }
      }
    } catch (error) {
      fail(error);
    }
  })();

  return () => {
    cancelled = true;
    currentAbort?.();
    currentAbort = null;
  };
}
