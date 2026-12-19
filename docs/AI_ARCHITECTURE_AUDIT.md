# AI 模块架构审查报告（重构前历史基线）

> 本文记录阶段 3 重构前的代码事实。当前实施后的目录与边界以 `AI_ARCHITECTURE_PROPOSAL.md` 和 `AI_PHASE_03_REPORT.md` 为准。

> 审查基线：用户上传的 `react-native-app-phase2.zip`。本报告只记录当前代码事实、结构问题和重构建议；本阶段不移动文件、不修改业务逻辑、不改变数据库结构。

## 1. 审查结论

当前项目已经具备可用的 AI 功能链路，但 AI 能力并没有形成单一、清晰的模块边界。代码分布在 `src/ai/`、`src/lib/`、`src/db/`、`src/features/`、`src/components/` 和 `src/hooks/`。

主要问题不是目录数量少，而是：

1. 会话编排文件承担过多职责。
2. 工具定义与工具执行混在同一模块。
3. AI 请求协议、SSE 传输、模型配置等基础设施分散在 `lib` 与 `ai` 两处。
4. 阶段定义、阶段提示词、阶段进度计算、草稿采纳和作品创建混在一个文件。
5. UI 层直接依赖多个 AI 内部模块，缺少稳定的功能入口/API 边界。
6. `lib/sse.ts` 反向依赖 `ai/wireLog.ts`，基础传输层依赖上层调试实现，依赖方向不理想。

因此建议先建立明确分层，再分批迁移。不要一次性把所有 AI 相关文件机械搬进 `src/ai/`。

## 2. 当前目录与职责盘点

### 2.1 `src/ai/`：运行时与会话核心

| 文件 | 当前实际职责 | 主要问题 / 备注 |
|---|---|---|
| `agentRuntime.ts` | Agent 多轮模型调用、流式处理、工具调用循环、步骤/Token 估算、Trace 生成 | 执行循环与流式协议处理耦合；后续可拆 Agent loop 与运行事件/trace，但应先保持接口稳定 |
| `conversationStore.ts` | 创建/打开会话、会话配置、消息持久化、系统提示词快照、上下文准备、调用 Agent、流状态订阅、取消与错误处理 | 921 行，是当前最大编排中心；职责过多，建议作为首要拆分对象 |
| `contextBuilder.ts` | 解析关联资料块、渲染关联卡片/章节/模板内容、拼装文本上下文 | 名称较宽泛；更准确属于上下文解析/渲染，不应与会话编排混为一谈 |
| `workspaceContext.ts` | 读取作品目录、分类/模板概览，生成工作区规则与目录提示词 | 兼有 DB 查询、工作区信息建模和提示词渲染；可拆为目录查询与 prompt renderer |
| `promptAssembler.ts` | 按顺序拼装系统提示词段落、核心协作规则 | 边界清晰；应保留为纯组装层，不承接具体工作流决策 |
| `provider.ts` | 从 DB 解析模型/服务商配置，应用场景模型和 thinking 设置 | 同时承担配置解析与请求运行时解析；可归入 provider/model-resolution 子模块 |
| `tools/index.ts` | 工具 schema、工具清单、权限筛选、终结工具识别、检索 SQL、卡片/模板/章节读取、工具分发 | 592 行且职责混合；建议拆分定义、权限、执行器与各类工具处理器 |
| `agentResult.ts` | 将终结工具调用结果转换成 Agent 结构化结果 | 边界较清晰；依赖工具协议与卡片解析类型 |
| `ideaSeedsRuntime.ts` | 灵感种子/一句话故事生成的单次模型流程 | 业务专用 runtime；调用 provider 与通用 chat transport |
| `polishRuntime.ts` | 正文润色的单次模型流 | 业务专用 runtime；与 summary runtime 有重复结构 |
| `polishMessages.ts` | 润色消息组装 | 边界清晰 |
| `summaryRuntime.ts` | 正文摘要的单次模型流 | 业务专用 runtime；与 polish runtime 有重复结构 |
| `summaryMessages.ts` | 摘要消息组装 | 边界清晰 |
| `thinkingStore.ts` | AI thinking 开关的状态订阅与 DB 持久化 | 属于设置状态/偏好，不是 Agent 核心逻辑 |
| `wireLog.ts` | AI 请求/响应调试记录、脱敏、订阅与清理 | 调试基础设施；目前被 `lib/sse.ts` 直接依赖，造成层级反向 |
| `sessionUtils.ts` | 会话标题生成 | 过小的工具文件；是否保留独立文件可在迁移时决定 |

### 2.2 `src/lib/`：AI 领域逻辑与通用逻辑混放

| 文件 | 当前实际职责 | 建议归属 |
|---|---|---|
| `aiRequest.ts` | Chat 消息、工具调用、请求配置类型；请求 endpoint/header/body 构造 | AI 基础设施：协议/请求格式 |
| `sse.ts` | SSE 流解析、流式/单次请求、错误处理、模型列表和连通性测试 | AI 基础设施：传输层；应与 wire logging 解耦 |
| `aiProviders.ts` | 服务商预设、服务商能力、模型列表解析、额外请求字段解析/序列化 | AI 基础设施：provider catalog/config |
| `capabilities.ts` | AI 能力定义、能力提示词、能力覆盖 | AI 产品领域配置；UI 设置页和 runtime 共用 |
| `stages.ts` | 创作阶段定义/提示词、阶段依赖与进度计算、采纳草稿、创建作品、会话元数据更新 | 混合模块；阶段定义与阶段业务流程/持久化操作必须拆开 |
| `categoryPrompt.ts` | 按分类/模板生成卡片生成预填文本 | AI 创作提示词/卡片生成入口；目前被 lore UI 调用 |
| `sessionConfig.ts` | 会话配置 JSON 解析/序列化 | 会话领域模型/配置 |
| `turnContext.ts` | 当前轮次关联内容上下文解析 | 上下文领域模型 |
| `tokenEstimate.ts` | 文本/请求 Token 估算 | AI context/token utility |
| `cardSearch.ts` | 卡片匹配评分与排序 | 检索领域逻辑 |
| `sceneModel.ts` | 场景模型选择/覆盖解析 | Provider/model selection |
| `modelLimits.ts` | 模型能力/输出上限信息 | Provider/model metadata |
| `contentRefs.ts` | 卡片、章节、模板等内容引用解析与读取 | 内容上下文领域；不宜简单塞入 Agent runtime |
| `cards.ts`、`cardAttributes.ts`、`aliases.ts` 等 | 卡片解析、属性、别名等通用业务能力 | 保持在领域 lib 或独立 domain，不应因 AI 调用而全部迁入 AI |

### 2.3 `src/db/`：持久化与提示词资源

- `db/repos/aiConfigs.ts`、`aiMessages.ts`、`aiSessions.ts`、`aiTraces.ts`、`capabilityOverrides.ts`：AI 数据访问层，属于 DB Repository，不应搬进 `src/ai/`。
- `db/prompts.ts` 与 `db/prompts/*.md`：灵感审核、一句话故事、摘要等静态提示词资源。
- `db/skeletons/*.md`：卡片骨架/字段规范，属于模板数据，不属于 Agent 工作流。
- `db/presets.ts` 与 `db/repos/presets.ts`：预设数据与访问逻辑。

保留 DB 层作为持久化边界。AI runtime 可以调用 Repository，但 Repository 不应反向依赖 AI runtime。

### 2.4 UI 与 Hooks 的 AI 依赖

当前 AI 入口不只在 `features/ai`：

- `features/ai/AiTabScreen.tsx` 直接依赖 conversation store、thinking store、provider、capabilities、stages、session config、turn context、token estimate。
- `features/chapters/ChapterEditorScreen.tsx` 直接调用摘要 runtime，并读取能力配置。
- `features/chapters/PolishPopover.tsx` 直接调用润色 runtime。
- `features/lore/*` 直接调用 `categoryPrompt`。
- `features/shelf/BookIdeaScreen.tsx` 直接依赖 conversation store 与 stages 的草稿采纳/作品创建能力。
- `features/debug/AiWireScreen.tsx` 直接依赖 wireLog 和 Token 估算。
- `components/MessageBubble.tsx` 直接导入 conversation store 的 `LiveStreamState` 类型。
- `hooks/useIdeaSeeds.ts` 直接调用 idea seed runtime。

这说明 UI 与 AI 内部实现存在较多直接连接。目标不是禁止 UI 调用 AI，而是提供稳定的 feature facade / use-case API，避免 UI 了解内部 runtime、存储和上下文实现细节。

## 3. 当前主要调用关系

### 3.1 Agent 会话主链路

```text
features/ai/AiTabScreen
  └─ ai/conversationStore
       ├─ db/repos/*                 会话、消息、预设、能力覆盖、Trace
       ├─ lib/capabilities           能力定义/提示词
       ├─ lib/stages                 阶段指令
       ├─ lib/sessionConfig          会话配置
       ├─ lib/turnContext            本轮关联内容
       ├─ ai/workspaceContext        作品目录与工作区规则
       ├─ ai/contextBuilder          关联内容渲染
       ├─ ai/promptAssembler         系统提示词组装
       ├─ ai/provider                模型选择与请求配置
       └─ ai/agentRuntime
            ├─ ai/tools              工具定义/执行
            ├─ ai/agentResult        终结结果转换
            ├─ lib/tokenEstimate     Token 估算
            └─ lib/sse               模型流式传输
```

### 3.2 其他 AI 用例

```text
ChapterEditorScreen ──> summaryRuntime ──> provider + contextBuilder + sse
PolishPopover       ──> polishRuntime  ──> provider + contextBuilder + sse
useIdeaSeeds        ──> ideaSeedsRuntime ──> provider + sse + db/prompts
BookIdeaScreen      ──> conversationStore + stages（草稿采纳/作品创建）
Lore screens        ──> categoryPrompt（生成预填提示）
AiWireScreen        ──> wireLog + tokenEstimate
```

### 3.3 已确认的依赖方向问题

`src/lib/sse.ts` 导入 `src/ai/wireLog.ts`。这使较底层的 HTTP/SSE 传输模块依赖上层 AI 调试模块。建议改为可选的日志适配器/回调注入：传输层只发出 request/response 观测事件，由 AI runtime 或 debug adapter 决定是否记录。迁移时必须保持当前 wire inspector 功能。

## 4. 结构问题分级

### P0：重构前必须解决的边界问题

1. **会话编排过载**：`conversationStore.ts` 把会话生命周期、上下文准备、提示词快照、模型调用、消息存储、流状态和事件通知集中在一起。任何 Agent 改动都容易影响会话持久化/UI 状态。
2. **工具模块过载**：`tools/index.ts` 同时定义 schema 和实现 SQL/读取逻辑，扩展工具时会持续膨胀。
3. **阶段模块混合职责**：`stages.ts` 不仅定义阶段与提示词，还计算进度、读写会话/消息元数据、采纳草稿和创建作品。阶段提示词变化可能与业务持久化代码发生无关冲突。
4. **传输层反向依赖调试层**：`lib/sse.ts -> ai/wireLog.ts`。

### P1：应在结构重构中一并梳理

1. **AI 基础设施分散**：`aiRequest.ts`、`sse.ts`、`aiProviders.ts`、`modelLimits.ts`、`sceneModel.ts` 分布于 `lib`，而 `provider.ts` 在 `ai`。
2. **UI 直接依赖内部模块**：页面了解 runtime/store/配置解析的具体位置。
3. **多个单次生成 Runtime 有重复模式**：摘要、润色、灵感种子都在做 provider resolve + prompt/messages + stream/chat；不应强行统一业务流程，但可以提取稳定的通用执行适配能力。
4. **上下文职责边界需要命名清晰**：workspace directory、关联资料解析、每轮 context、token budget 分散在多个文件。

### P2：可以后续按实际收益处理

1. 小型单用途文件是否合并（例如 `sessionUtils.ts`）。
2. `wireLog.ts` 的调试数据模型和 UI 展示类型是否拆开。
3. `stages.ts` 中长提示词是否独立成资源文件；只有在确实需要独立维护/测试时再做，不为了文件数量拆分。
4. `db/prompts` 与 `db/skeletons` 的资源加载位置是否需要统一封装；两者语义不同，不应简单合并。

## 5. 建议目标结构

以下是建议的逻辑结构，不要求一次性按目录全部迁移。保留 DB、领域数据模型和 UI feature 边界。

```text
src/
├── ai/
│   ├── index.ts                 # 对 UI 暴露的稳定入口（facade）
│   ├── core/
│   │   ├── transport/            # SSE、chatOnce、模型连通性
│   │   ├── protocol/             # ChatMessage、ChatTool、ToolCall、body/header
│   │   ├── providers/            # provider catalog、model resolve、scene model、limits
│   │   └── observability/        # wire log、trace 事件/适配器
│   ├── agent/
│   │   ├── runtime/              # Agent loop、步骤控制、tool-call stream
│   │   ├── session/               # 会话应用服务/生命周期编排
│   │   ├── result/                # emit_cards / ask_question 结果转换
│   │   └── tools/
│   │       ├── definitions/       # tool schemas 与描述
│   │       ├── permissions/       # 按作品/阶段筛选工具
│   │       └── executors/         # 工具执行分发与具体 handlers
│   ├── context/
│   │   ├── workspace/             # 工作区规则、目录摘要
│   │   ├── related/               # 关联卡片/章节/模板内容解析与渲染
│   │   ├── turn/                  # 当前轮次引用
│   │   └── budget/                # token 估算与上下文预算
│   ├── prompts/
│   │   ├── assembler.ts           # 系统提示词组装
│   │   ├── capabilities/          # 能力定义/覆盖（或仅 adapter）
│   │   └── stages/                # 阶段提示词定义（不包含阶段数据操作）
│   ├── useCases/
│   │   ├── ideaSeeds.ts
│   │   ├── polish.ts
│   │   └── summary.ts
│   └── state/
│       └── thinkingStore.ts
├── domain/                        # 可选：仅当跨 feature 领域逻辑增长时再引入
│   └── ...
├── db/                            # schema、SQL、repositories、prompt/template resources
├── features/                      # 页面与交互
├── hooks/                         # UI hooks
└── lib/                            # 与 AI 无关或被多个领域复用的通用纯逻辑
```

### 目标结构的边界说明

- `ai/core` 不包含具体小说创作工作流。
- `ai/agent` 负责工具型对话 Agent 的执行和会话应用服务。
- `ai/context` 负责把作品资料转成模型可用上下文，不负责决定创作方向。
- `ai/prompts` 负责提示词内容组织；骨架仍在 `db/skeletons`，不迁入这里。
- `ai/useCases` 负责灵感、润色、摘要等单一任务入口；不同任务可以共享底层 transport/provider，但保留各自 prompt 和输入输出。
- `db/repos` 继续负责数据访问；不得把 Repository 代码搬入 AI runtime。
- `lib` 保留跨业务通用、无 AI 产品语义的纯逻辑。AI 专用逻辑逐步迁出，但被非 AI 模块广泛使用的领域工具不应为了归类而搬家。
- `features` 通过 `ai/index.ts` 或明确的 use-case facade 调用 AI，不直接依赖 Agent 内部实现。

## 6. 文件迁移建议清单

| 当前文件 | 建议目标 | 处理方式 |
|---|---|---|
| `ai/agentRuntime.ts` | `ai/agent/runtime/agentRuntime.ts` | 拆分前先固定公开类型与行为测试，再迁移 |
| `ai/conversationStore.ts` | `ai/agent/session/` | 不建议整文件直接搬；按 session lifecycle、turn orchestration、live state 拆分 |
| `ai/tools/index.ts` | `ai/agent/tools/{definitions,permissions,executors}/` | 先拆 schema、权限、executor，再按工具领域拆 handlers |
| `ai/agentResult.ts` | `ai/agent/result/agentResult.ts` | 直接迁移风险较低，但需更新 imports |
| `ai/contextBuilder.ts` | `ai/context/related/renderer.ts` | 拆出内容解析与纯渲染，避免引入 UI/Agent 依赖 |
| `ai/workspaceContext.ts` | `ai/context/workspace/` | 将目录查询和 prompt render 分离 |
| `ai/promptAssembler.ts` | `ai/prompts/assembler.ts` | 纯函数模块，可低风险迁移 |
| `ai/provider.ts` | `ai/core/providers/resolveProvider.ts` | 与 provider catalog、scene model、limits 归并到同一基础设施边界 |
| `ai/wireLog.ts` | `ai/core/observability/wireLog.ts` | 同时改为由 transport 注入观测回调，避免反向依赖 |
| `ai/ideaSeedsRuntime.ts` | `ai/useCases/ideaSeeds.ts` | 保留用例入口，底层共享 provider/transport |
| `ai/polishRuntime.ts`、`polishMessages.ts` | `ai/useCases/polish/` | 保留独立业务提示词和消息构造 |
| `ai/summaryRuntime.ts`、`summaryMessages.ts` | `ai/useCases/summary/` | 保留独立业务提示词和消息构造 |
| `ai/thinkingStore.ts` | `ai/state/thinkingStore.ts` | 状态层归位 |
| `ai/sessionUtils.ts` | `ai/agent/session/` 或合并进 session utils | 视拆分结果决定 |
| `lib/aiRequest.ts` | `ai/core/protocol/` | AI 专用协议类型和 body/header 构造 |
| `lib/sse.ts` | `ai/core/transport/` | 迁移时去掉对 `ai/wireLog` 的直接依赖 |
| `lib/aiProviders.ts` | `ai/core/providers/catalog.ts` | 需检查设置 UI 和 DB repo 的引用并通过 facade 导出 |
| `lib/sceneModel.ts`、`modelLimits.ts` | `ai/core/providers/` | 与模型解析集中管理 |
| `lib/capabilities.ts` | `ai/prompts/capabilities/` 或 `ai/config/` | 能力定义既包含 prompt 又被 UI 管理；迁移时保留 UI 所需的稳定 facade |
| `lib/stages.ts` | 拆分为 `ai/prompts/stages/` + `features/creationStages/` 或 `lib/stages/` | 阶段定义/指令与进度、草稿采纳、作品创建分离；不能整体迁入 AI |
| `lib/categoryPrompt.ts` | `ai/useCases/cardGeneration/` 或 `ai/prompts/cardGeneration/` | UI 使用入口可由 facade 暴露 |
| `lib/sessionConfig.ts` | `ai/agent/session/sessionConfig.ts` | AI 会话专用配置解析 |
| `lib/turnContext.ts` | `ai/context/turn/` | 当前轮次上下文模型 |
| `lib/tokenEstimate.ts` | `ai/context/budget/` | Token 估算与预算 |
| `lib/cardSearch.ts` | 视引用范围放 `lib/cardSearch.ts` 或 `ai/retrieval/` | 先确认是否仅被 AI 工具使用；不要未经确认搬迁 |
| `lib/contentRefs.ts` | 暂留 `lib/` 或独立内容领域模块 | 这是内容引用/读取能力，不应默认视为 AI 专属 |
| `db/prompts.ts`、`db/prompts/*.md` | 暂留 `db/` | 资源位置与加载机制先不动；后续可统一资源管理，但不与 skeleton 混淆 |
| `db/skeletons/*.md` | 保留 `db/skeletons/` | 卡片结构规范，不属于 Agent prompt workflow |

## 7. 推荐迁移顺序

### 3A：建立边界与稳定入口

- 新增 AI facade，统一对 UI 暴露会话、摘要、润色、灵感生成、配置读取等必要入口。
- 先整理类型导出，避免 UI 直接引用内部文件路径。
- 不改变运行逻辑。

### 3B：拆分高耦合模块

- 拆 `tools/index.ts`：definitions、permissions、executor registry、具体 handlers。
- 拆 `conversationStore.ts`：session lifecycle、turn orchestration、message persistence adapter、live state。
- 每次只拆一个责任域，保持外部 API 兼容。

### 3C：统一 AI 基础设施

- 将 `aiRequest`、`sse`、provider catalog/resolver、model limits、scene model 收敛到 `ai/core`。
- 通过依赖注入/可选回调解耦 `sse` 与 `wireLog`。
- 保持现有 provider API 兼容。

### 3D：拆分上下文、提示词与阶段逻辑

- 明确 workspace、related content、turn context、token budget 边界。
- 将 `stages.ts` 中的阶段定义/提示词与阶段进度/草稿采纳/作品创建拆开。
- capabilities 与 category prompt 迁移到 AI 领域，但保留 UI facade。

### 3E：迁移剩余 use cases 与清理

- 整理 idea seeds、polish、summary 的用例入口。
- 更新文档和测试。
- 删除旧转发文件前，确认无外部引用。

## 8. 重构约束与验收标准

### 不允许发生

- 不改变数据库 schema、数据格式和既有用户数据。
- 不改变 Agent 工具名称、JSON Schema、终结工具语义。
- 不改变提示词具体内容，除非另开任务明确批准。
- 不改变阶段工作流、卡片产出范围和草稿采纳规则。
- 不把 `db/repos` 搬入 `ai`。
- 不把所有 `lib` 文件一股脑搬入 `ai`。
- 不让 skeleton 决定 Agent 流程。
- 不引入新的状态管理框架或向量数据库作为结构重构的一部分。

### 每个迁移批次验收

1. TypeScript 全项目检查通过。
2. Jest 测试通过。
3. ESLint 通过或记录与本次无关的既有问题。
4. 全局搜索确认旧路径引用已迁移或有意保留 facade。
5. Agent 主链路可运行：打开会话、发送消息、检索、读取资料、终结工具、取消请求。
6. 其他用例可运行：灵感生成、摘要、润色、AI 配置和调试面板。
7. 数据库 schema 与现有用户数据无变化。

## 9. 本阶段未做的事项

- 未移动或重命名任何源文件。
- 未修改任何业务逻辑、提示词内容或工具 schema。
- 未修改数据库结构。
- 未运行完整 TypeScript/Jest/ESLint（压缩包未包含 `node_modules`；需在依赖安装环境执行）。

本报告是第三阶段的架构审查产物，下一步应先确认目标结构与迁移范围，再实施 3A 至 3E。
