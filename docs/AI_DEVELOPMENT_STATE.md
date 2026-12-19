# AI 开发状态

## 当前基线

- 基线项目：用户上传的 `react-native-app.zip`（包含阶段 1、阶段 2 修改）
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


## 阶段 3：AI 模块架构重构已实施（验证受环境限制）

- 审查基线：`react-native-app-phase2.zip`。
- 新增 `docs/AI_ARCHITECTURE_AUDIT.md`：当前文件职责、调用关系、分级问题、逐文件迁移建议与验收标准。
- 新增 `docs/AI_ARCHITECTURE_PROPOSAL.md`：目标目录结构、依赖方向与 3A–3E 迁移批次。
- 已建立 `src/ai/index.ts` 公开入口，UI 页面、组件和 Hooks 的 AI 功能调用统一改为从 Facade 导入。
- Agent 代码归入 `agent/runtime`、`agent/session`、`agent/result`；工具系统拆分为 `definitions`、`permissions`、`executors`，并通过 `agent/tools/index.ts` 汇总。
- 基础设施归入 `core/protocol`、`core/transport`、`core/providers`、`core/observability`。
- 上下文归入 `context/workspace`、`context/related`、`context/turn`、`context/budget`；提示词归入 `prompts`；单次生成归入 `useCases`。
- `lib/stages.ts` 已拆分：阶段定义与阶段指令进入 `ai/prompts/stages`；阶段进度、草稿采纳和作品创建进入 `features/creation/stageService.ts`。
- `lib/sse.ts` 不再依赖 WireLog；改为可选 observer 注入，WireLog 在观测模块注册适配器。
- 原 AI 专用 `lib` 文件已迁入 AI 领域目录，旧文件已删除；DB repositories、骨架模板及内容领域工具仍保留在各自领域。
- 未清库、未修改数据库 schema、工具 schema、提示词正文或业务工作流；本次没有发现必须清库才能完成的结构问题。
- 验证：相对路径模块解析检查通过（排除 Markdown 资源与 package 元信息）；完整 `npm ci` 执行超时；全项目 `tsc` 因依赖/类型包未安装而无法进入项目诊断阶段。Jest、ESLint 同样未能运行。
- 后续需在依赖完整环境执行 `npm ci`、`npm run typecheck`、`npm test -- --runInBand`、`npm run lint`，并回归 Agent 对话、WireLog、灵感、摘要、润色及阶段采纳流程。

### 阶段 3 实施边界与未完成项

- 本次完成目录归位、公开 Facade、工具定义/权限/执行拆分、阶段提示词与创作服务拆分、传输与观测解耦。
- `conversationStore.ts` 已归入 `agent/session`，但其内部仍是较大的会话应用服务；后续可在测试覆盖后继续提取 message persistence、turn orchestration 和 live stream state，避免在缺少可运行测试环境时做高风险拆解。
- DB repositories 仍有少量对 AI 配置模型/类型的引用，暂未为追求分层纯度而复制或迁移数据模型。
- 不保留旧路径兼容层；原路径已删除，调用方已更新。


## 阶段 4：Agent 决策能力优化（方案已完成，等待实施）

- 本阶段基线为本次上传压缩包中的最新代码；不使用阶段 3 之前的旧目录作为修改依据。
- 详细审查、问题分析、目标设计、文件范围、数据策略、分批实施和验收标准见 `docs/AI_PHASE_04_PLAN.md`。
- 已确认当前实际结构：`src/ai/agent/runtime/agentRuntime.ts`、`agent/session/conversationStore.ts`、`agent/tools/{definitions,permissions,executors}`、`context/{workspace,related,turn,budget}`、`prompts`、`retrieval`、`useCases`。
- `agentRuntime.ts` 当前约 390 行，提供多步工具调用、流式输出、取消、预算和重复调用缓存；但没有独立任务状态协议。当前在同批工具调用中发现终结工具后会立即结束本轮，其他同批调用不会执行，需要在 4A 明确并修复该行为。
- `conversationStore.ts` 当前约 921 行，承担会话配置、Prompt Snapshot、消息持久化、上下文准备、Runtime 调用、流状态和 Trace；任务状态尚未独立表达。第四阶段只做任务状态相关的必要调整，不全面拆分该文件。
- 已有未绑定作品时隐藏作品检索工具、只读 Retrieval、`emit_cards` / `ask_question` 终结输出、草稿采纳后写入等保护机制，第四阶段必须保留。
- 当前 Prompt Snapshot 版本为 `3`；新增固定决策规则后需更新版本，避免旧会话继续使用过期快照。动态任务状态应按轮次注入，不应冻结进永久系统指令。
- 初步建议新增 `src/ai/agent/task/`，管理任务目标、状态、已确认决策、待解决问题和已读取资料；状态存储优先评估复用 `ai_messages.meta_json`，先验证现有读写兼容性，不预设新增数据库表。
- 当前压缩包未包含 `*.test.ts` / `*.spec.ts` 测试文件，且没有 `node_modules`；第三阶段完整 TypeScript、Jest、ESLint 验证仍待依赖环境。第四阶段需要建立 AI 测试并执行可用的完整验证。
- `AI_ARCHITECTURE_AUDIT.md` 是阶段 3 重构前的历史材料；第四阶段必须以当前代码和 `AI_PHASE_04_PLAN.md` 为准。
- 本阶段尚未修改任何业务代码；当前状态为方案待确认。
