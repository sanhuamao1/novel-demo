# AI 开发状态

## 当前基线

- 基线项目：用户上传的 `react-native-app-phase1(1).zip`（包含阶段 1 修改）
- 技术栈：React Native、TypeScript、SQLite、Jest
- 当前进度：阶段 0 审查完成；阶段 1、阶段 2 已完成代码修改，完整环境验证待执行

## 已确认的现有能力

- Agent 多步工具调用与终结工具：`src/ai/agentRuntime.ts`
- 会话编排、消息持久化和系统提示词快照：`src/ai/conversationStore.ts`
- 工作区目录与检索规则：`src/ai/workspaceContext.ts`
- 按需读取卡片、模板和章节：`src/ai/tools/index.ts`
- 卡片关联与章节/模板上下文：`src/lib/contentRefs.ts`、`src/ai/contextBuilder.ts`
- 卡片别名已存储在 `lore_items.aliases_json`，并由卡片 Repository 读写

## 本轮已实施

- 新增 `src/lib/cardSearch.ts`：提供标题、别名、正文匹配评分和稳定排序。
- 修改 `src/ai/tools/index.ts`：`search_cards` 默认先匹配标题和别名；无命中时再回退正文；支持显式 `title`、`body`、`both` 范围；返回 `matchedBy` 和可选的 `matchedAlias`。
- 新增 `__tests__/cardSearch.test.ts`：覆盖标题相关度、别名匹配、正文排除和相关度排序。
- 补齐 `scripts/md-jest-transformer.js`：当前 Jest 配置引用了该文件，但上传项目中原本缺失。
- 新增 `docs/AI_DEVELOPMENT_PLAN.md`：记录分阶段范围与职责边界。

## 验证状态

- 完整 TypeScript、Jest、ESLint 检查尚未完成；独立纯逻辑 TypeScript 检查和 Node smoke test 已通过。
- 尝试执行 `npm ci --ignore-scripts --no-audit --no-fund`，在当前执行环境中超时，未能安装依赖。
- 需要在依赖可用的环境中执行：
  - `npm run typecheck`
  - `npm test -- --runInBand`
  - `npm run lint`

## 当前待办

- 在依赖可用环境执行完整 TypeScript、Jest、ESLint 检查。
- 在目标 SQLite 运行时验证阶段 1 的别名 JSON LIKE 候选查询。
- 阶段 2 的组装器纯逻辑严格 TypeScript 检查与 smoke test 已通过；完整项目检查仍待执行。
- 完成回归验证后进入阶段 3：Agent 决策与创作协作。

## 阶段 2 已实施：提示词组装与职责边界

- 新增 `src/ai/promptAssembler.ts`：统一 Agent 系统提示词组装，提供通用分段拼接能力。
- 修改 `src/ai/conversationStore.ts`：Agent 会话系统提示词改由统一入口组装，顺序为核心协作规则、工作区规则与目录、能力提示词、阶段/预设/会话指令。
- 系统提示词快照版本由 `2` 升至 `3`，使旧版本快照在下一次发送时重建；同一会话的新快照仍保持冻结。
- 修改 `src/ai/contextBuilder.ts`：关联内容和模板的拼接复用统一的分段拼接函数；关联资料仍按原有轮次机制注入。
- 新增 `__tests__/promptAssembler.test.ts`：覆盖组装顺序、空段省略、骨架模板职责边界和通用拼接。
- 没有修改骨架模板内容、数据库结构、工具 schema、阶段工作流或关联数据结构。

### 阶段 2 验证状态

- 已进行静态代码检查与差异审查。
- Jest、TypeScript 全项目检查和 ESLint 尚未运行：压缩包不包含 `node_modules`，当前执行环境未安装项目依赖。
- 需在本地执行 `npm ci` 后运行 `npm test -- --runInBand`、`npm run typecheck`、`npm run lint`。


## 阶段 3：架构审查完成，重构待确认

- 审查基线：`react-native-app-phase2.zip`。
- 新增 `docs/AI_ARCHITECTURE_AUDIT.md`：当前文件职责、调用关系、分级问题、逐文件迁移建议与验收标准。
- 新增 `docs/AI_ARCHITECTURE_PROPOSAL.md`：目标目录结构、依赖方向与 3A–3E 迁移批次。
- 当前确认的高优先级问题：`conversationStore.ts` 职责过载；`tools/index.ts` 混合工具 schema/权限/执行；`stages.ts` 混合阶段提示词/进度/草稿采纳/作品创建；`lib/sse.ts` 反向依赖 `ai/wireLog.ts`；UI 直接依赖多个 AI 内部模块。
- 本次只新增架构文档并更新开发计划/状态；未移动文件、未改业务逻辑、未改提示词、未改工具 schema、未改数据库。
- 下一步：确认目标结构后，从 3A 稳定入口开始实施，再拆分会话与工具模块。
