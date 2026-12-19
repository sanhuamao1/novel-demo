/**
 * Built-in per-model limits (authoritative, not user-editable).
 *
 * `max_tokens` is an upper bound on the reply; using the model's real ceiling
 * avoids needlessly truncating long card sets. Built-in values win over the
 * provider/scene `max_tokens` at request time for known models. Unknown /
 * custom models fall back to the configured value.
 *
 * The context window is used only by the UI to show how full the current
 * conversation is; it never changes the request.
 */
type ModelLimits = {
  /** Maximum output tokens. */
  maxOutput: number;
  /** Total context window (prompt + completion), in tokens. */
  contextWindow: number;
};

const MODEL_LIMITS: Record<string, ModelLimits> = {
  // Agnes: context 512K, max output 65,536.
  'agnes-3.0-flash': { maxOutput: 65_536, contextWindow: 512 * 1024 },
  // DeepSeek: context 1M, max output 384K (=384 × 1024).
  'deepseek-flash': { maxOutput: 393_216, contextWindow: 1024 * 1024 },
  'deepseek-v4-pro': { maxOutput: 393_216, contextWindow: 1024 * 1024 },
};

function lookup(model: string | null | undefined): ModelLimits | undefined {
  if (!model) {
    return undefined;
  }
  return MODEL_LIMITS[model.trim().toLowerCase()];
}

/** Max output tokens for a known model, else `undefined` (caller falls back). */
export function modelMaxOutputTokens(model: string | null | undefined): number | undefined {
  return lookup(model)?.maxOutput;
}

/** Total context window for a known model, else `undefined`. */
export function modelContextWindow(model: string | null | undefined): number | undefined {
  return lookup(model)?.contextWindow;
}
