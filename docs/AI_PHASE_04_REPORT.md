# AI 阶段 4 实施报告

> 当前状态：4A 代码已实施，验证受环境阻塞；4A 未验收，4B 尚未开始。

## 1. 本轮范围

本轮只实施 4A「Runtime 与工具机制加固」，没有实施任务状态、智能检索策略或提问策略。

## 2. 4A 变更

| 文件 | 变更 |
|---|---|
| `src/ai/agent/runtime/agentRuntime.ts` | 终结工具独占调用；混合调用先执行读取并延迟终结；限制可用工具；预算耗尽保留终结工具；暂时性错误最多重试一次；取消后停止后续工具；取消流式回退请求 |
| `src/ai/agent/tools/executors/toolErrors.ts` | 新增统一工具错误协议和错误分类 |
| `src/ai/agent/tools/executors/index.ts` | 统一工具参数、权限、未知工具、未找到和执行异常的错误返回 |
| `src/ai/agent/tools/definitions/index.ts` | 明确终结工具必须单独调用 |
| `src/ai/core/transport/sse.ts` | `chatOnce` 支持可选 AbortSignal |
| `__tests__/ai/agent/agentRuntime.test.ts` | 新增 Runtime 工具循环测试 |
| `__tests__/ai/agent/toolExecution.test.ts` | 新增执行边界测试 |
| `__tests__/ai/agent/toolErrors.test.ts` | 新增错误协议分类测试 |

## 3. 已确定的运行规则

1. 只有单独出现的一个终结工具调用才会直接形成最终结构化结果。
2. 读取工具与终结工具同批出现时，读取工具照常执行；终结调用收到 `terminal_deferred`，模型需要基于读取结果重新单独提交终结结果。
3. 多个终结工具同批出现时不任意选取，要求模型重新提交单个终结调用。
4. Runtime 只执行本轮实际提供的工具；步骤或 Token 预算耗尽后不再开放作品检索，只保留终结输出能力。
5. 参数错误、权限拒绝、资料不存在、未知工具和不可恢复错误不自动重试。
6. 暂时性执行错误最多自动重试一次；空检索结果是有效的零结果，不作为异常重试。
7. 用户取消后不再开始后续工具；流式连接失败后的 `chatOnce` 回退也接收取消信号。
8. 工具结果、Trace、流式 UI 回调、预算估算和重复调用缓存仍保留。

## 4. 业务影响检查

- `conversationStore.ts` 的 `runAgent` 调用入口未改变。
- `AgentResult` 的 `emit_cards` / `ask_question` 结构未改变。
- 草稿采纳和作品资料写入路径未改变。
- 未修改数据库 schema、`ai_messages.meta_json`、卡片字段、骨架模板或作品创建流程。
- 未引入第三方 Agent 框架。

## 5. 验证结果

| 检查 | 结果 | 说明 |
|---|---|---|
| 修改文件语法转译 | 通过 | 使用当前全局 TypeScript `transpileModule` 对 8 个修改/新增 TS 文件执行语法检查 |
| 相对路径导入解析 | 通过 | 检查全部修改/新增 TypeScript 文件的相对模块目标 |
| Runtime 隔离 Smoke Test | 通过 | 使用真实 Runtime 源码转译后注入模拟 Transport / Tool，验证混合终结与读取调用、暂时性错误单次重试及后续完成 |
| `npm ci --ignore-scripts --no-audit --no-fund` | 未完成 | 两次执行均因 npm registry DNS 解析失败 `EAI_AGAIN` 超时 |
| `npm run typecheck` | 未能执行有效项目检查 | 缺少 `@react-native/typescript-config` 与多项 `@types` 依赖 |
| `npm test -- --runInBand` | 未能运行 | `jest` 未安装 |
| `npm run lint` | 未能运行 | `eslint` 未安装 |
| 真实模型回归 | 未执行 | 4A 单元测试未能运行，且本轮不进入 4E 回归阶段 |

语法转译检查不等于 TypeScript 类型检查；新增 Jest 测试目前仅完成编写，不能标记为通过。

## 6. 未完成与风险

- 需要在 npm 依赖可用环境完成完整安装、TypeScript、Jest 和 ESLint。
- 需要实际执行新增 Runtime 测试，确认 Jest mock、React Native 环境和工具链兼容性。
- `chatOnce` 的 AbortSignal 取消行为需要在目标 React Native 运行时验证。
- 尚未执行真实 Provider 对混合工具调用的回归；Runtime 有确定性处理，但模型侧可能仍会产生不规范批次。

## 7. 阶段闸门

**4A 暂不验收。不得开始 4B。**

解除闸门条件：依赖安装成功；`npm run typecheck`、`npm test -- --runInBand`、`npm run lint` 均执行并修复问题；新增 Runtime 测试全部通过；再次审查工具调用路径和取消行为。
