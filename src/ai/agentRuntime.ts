import {
  chatOnce,
  isConnectionError,
  streamChat,
  type ChatConfig,
  type ChatMessage,
  type ChatResult,
  type ChatTool,
} from '../lib/sse';
import { estimateTokens } from '../lib/tokenEstimate';
import { executeTool, type ToolContext } from './tools';

/**
 * Agent turn engine.
 *
 * A single user turn may involve several model calls: the model searches, reads
 * cards, then finally answers. The tool results live ONLY in this loop's working
 * message list — they are never returned to the caller / persisted as chat
 * history. The caller only receives the final answer content plus optional trace
 * events (reasoning + tool steps) for display.
 */

export type AgentTrace =
  | { kind: 'reasoning'; text: string }
  | { kind: 'tool'; name: string; args: string; result: string };

export type AgentRunArgs = {
  config: ChatConfig;
  /** Tools to offer; `null`/empty ⇒ plain conversation (no tool loop). */
  tools?: ChatTool[] | null;
  /** Frozen system prompt (workspace directory + rules). */
  system: string | null;
  /** Persistent history, already ending with this turn's user message. */
  history: ChatMessage[];
  /** Tool executor context (db + book scope). */
  toolContext: ToolContext;
  maxSteps?: number;
  /** Rough prompt budget; exceeding it forces a final, tool-less answer. */
  maxTokensBudget?: number;
  onReasoningDelta?: (delta: string) => void;
  /** Phase label for live UI (e.g. "检索「主角」", "读取 人物·萧战"). */
  onPhase?: (label: string | null) => void;
  onTrace?: (trace: AgentTrace) => void;
  onFinal: (content: string) => void;
  onError: (error: Error) => void;
};

const DEFAULT_MAX_STEPS = 7;
const DEFAULT_TOKEN_BUDGET = 120_000;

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

function workingTokenEstimate(system: string | null, messages: ChatMessage[]): number {
  let total = estimateTokens(system ?? '');
  for (const message of messages) {
    total += estimateTokens(message.content ?? '') + 4;
    if (message.tool_calls) {
      for (const call of message.tool_calls) {
        total += estimateTokens(call.function.name) + estimateTokens(call.function.arguments) + 8;
      }
    }
  }
  return total;
}

/** Resolve into `ChatResult`; falls back to non-streaming on a dead connection. */
function streamStep(
  config: ChatConfig,
  messages: ChatMessage[],
  tools: ChatTool[] | null,
  onReasoningDelta: ((delta: string) => void) | undefined,
  registerAbort: (abort: () => void) => void,
): Promise<ChatResult> {
  return new Promise<ChatResult>((resolve, reject) => {
    let sawOutput = false;
    const abort = streamChat({
      config,
      messages,
      tools: tools ?? undefined,
      onDelta: () => {
        sawOutput = true;
      },
      onReasoning: delta => {
        sawOutput = true;
        onReasoningDelta?.(delta);
      },
      onDone: resolve,
      onError: error => {
        if (isConnectionError(error) && !sawOutput) {
          chatOnce(config, messages, tools ? { tools } : undefined)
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
  const maxSteps = args.maxSteps ?? DEFAULT_MAX_STEPS;
  const budget = args.maxTokensBudget ?? DEFAULT_TOKEN_BUDGET;
  const toolList = args.tools && args.tools.length > 0 ? args.tools : null;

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

    try {
      for (let step = 0; step <= maxSteps; step += 1) {
        if (cancelled) {
          return;
        }
        const forceNoTools = step >= maxSteps;
        const overBudget = workingTokenEstimate(args.system, working) > budget;
        const useTools = !forceNoTools && !overBudget ? toolList : null;

        const messages: ChatMessage[] = [];
        if (args.system) {
          messages.push({ role: 'system', content: args.system });
        }
        messages.push(...working);

        const result = await streamStep(
          args.config,
          messages,
          useTools,
          args.onReasoningDelta,
          registerAbort,
        );
        if (cancelled) {
          return;
        }

        if (result.reasoning.trim()) {
          args.onTrace?.({ kind: 'reasoning', text: result.reasoning.trim() });
        }

        // No tool calls (or tools disabled): this is the final answer.
        if (!useTools || result.toolCalls.length === 0) {
          cancelled = true;
          args.onPhase?.(null);
          args.onFinal(result.content);
          return;
        }

        // Record the assistant tool-call turn, then run each tool and feed the
        // results back into the working set (this is what the model sees next).
        working.push({
          role: 'assistant',
          content: result.content ?? '',
          tool_calls: result.toolCalls,
        });
        for (const call of result.toolCalls) {
          if (cancelled) {
            return;
          }
          args.onPhase?.(phaseLabel(call.function.name, call.function.arguments));
          const toolResult = await executeTool(
            call.function.name,
            call.function.arguments,
            args.toolContext,
          );
          args.onTrace?.({
            kind: 'tool',
            name: call.function.name,
            args: call.function.arguments,
            result: toolResult,
          });
          working.push({
            role: 'tool',
            tool_call_id: call.id,
            content: toolResult,
          });
        }
      }

      // Steps exhausted without a plain answer: force a final, tool-less reply.
      const finalMessages: ChatMessage[] = [];
      if (args.system) {
        finalMessages.push({ role: 'system', content: args.system });
      }
      finalMessages.push(...working);
      const finalResult = await streamStep(
        args.config,
        finalMessages,
        null,
        args.onReasoningDelta,
        registerAbort,
      );
      cancelled = true;
      args.onPhase?.(null);
      args.onFinal(finalResult.content);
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
