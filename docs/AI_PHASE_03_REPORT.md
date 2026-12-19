# AI 阶段 3：架构重构报告

## 交付内容

1. 新增 `src/ai/index.ts`，作为 UI / Hooks 的稳定 AI 入口。
2. Agent 归入 `agent/runtime`、`agent/session`、`agent/result`。
3. 工具系统拆分为 `definitions`、`permissions`、`executors`。
4. Core 归并请求协议、SSE 传输、Provider / Model 元数据和 WireLog。
5. Context 归并工作区、关联资料、轮次上下文与 Token 估算。
6. Prompts 归并提示词组装、能力定义和阶段指令。
7. 单次生成用例归入 `useCases`，包括灵感、润色、摘要和卡片生成预填。
8. 阶段业务逻辑迁至 `features/creation/stageService.ts`，阶段定义与指令留在 `ai/prompts/stages`。
9. 删除原 AI 专用 `src/lib` 文件和旧 `src/ai` 根级实现路径，更新所有调用方。

## 关键边界调整

- UI 不再直接导入 Agent Runtime、会话 Store、Provider、Prompt、Transport 等内部模块。
- Transport 不再导入 WireLog；WireLog 通过 `setWireObserver` 注册可选观测适配器。
- 工具 Schema 不再和数据库执行代码放在同一文件。
- 阶段提示词不再和阶段进度、草稿采纳、作品创建放在同一文件。

## 数据与行为影响

- 未清库。
- 未修改数据库 schema。
- 未修改工具 schema。
- 未修改提示词正文及阶段工作流。
- 未修改作品、卡片、章节的数据结构。
- 没有添加旧路径兼容层。

## 验证记录

- TypeScript 源文件语法转译检查：通过。
- 相对模块路径检查：通过；未解析项均为 Markdown 资源或 package 元信息，不是 TS/TSX 模块。
- `npm ci --ignore-scripts --no-audit --no-fund`：执行超时，依赖未能完整安装。
- `npm run typecheck`：无法完成；当前缺少 React Native / Jest / Node 类型包及 `@react-native/typescript-config`。
- Jest / ESLint：因依赖未安装而未运行。

## 后续必须补做

在依赖可用的开发环境执行：

```bash
npm ci
npm run typecheck
npm test -- --runInBand
npm run lint
```

并进行真机 / 模拟器回归：Agent 多轮工具调用、无作品会话工具权限、WireLog 请求检查器、灵感生成、摘要、润色、阶段进度、逐卡采纳和起书流程。

## 已知后续优化

`agent/session/conversationStore.ts` 仍承担较多会话应用服务职责。当前已完成领域归位，但没有在无法运行测试的环境下冒险做更深层的行为拆分。下一轮可在测试覆盖后提取 Message Persistence、Turn Orchestration 和 Live Stream State。
