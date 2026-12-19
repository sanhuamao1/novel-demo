/** Stable error contract shared by tool executors and the Agent Runtime. */
export type ToolErrorCode =
  | 'invalid_arguments'
  | 'permission_denied'
  | 'not_found'
  | 'unknown_tool'
  | 'transient'
  | 'execution_failed';

export type ToolErrorPayload = {
  error: string;
  errorCode: ToolErrorCode;
  retryable: boolean;
};

export type ParsedToolError = ToolErrorPayload | null;

export function toolError(
  errorCode: ToolErrorCode,
  error: string,
  retryable = false,
): string {
  return JSON.stringify({ error, errorCode, retryable } satisfies ToolErrorPayload);
}

export function parseToolError(result: string): ParsedToolError {
  try {
    const value = JSON.parse(result) as Partial<ToolErrorPayload>;
    if (
      typeof value.error === 'string' &&
      typeof value.errorCode === 'string' &&
      typeof value.retryable === 'boolean'
    ) {
      return value as ToolErrorPayload;
    }
  } catch {
    // A successful tool result is also JSON, but does not carry this contract.
  }
  return null;
}

export function classifyToolFailure(message: string): ToolErrorPayload {
  const normalized = message.toLowerCase();
  if (/busy|locked|temporar|timeout|connection|i\/o error|disk i\/o/.test(normalized)) {
    return { error: message, errorCode: 'transient', retryable: true };
  }
  if (/未找到|不存在|not found/.test(normalized)) {
    return { error: message, errorCode: 'not_found', retryable: false };
  }
  if (/尚未绑定|无权|权限|forbidden|not allowed/.test(normalized)) {
    return { error: message, errorCode: 'permission_denied', retryable: false };
  }
  if (/缺少|不是合法 json|参数|invalid argument|required/.test(normalized)) {
    return { error: message, errorCode: 'invalid_arguments', retryable: false };
  }
  return { error: message, errorCode: 'execution_failed', retryable: false };
}
