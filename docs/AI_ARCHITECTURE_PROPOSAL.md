# AI 模块架构（阶段 3 实施版）

## 目标与原则

阶段 3 以最终目标结构为准，不保留旧路径兼容层，不考虑正式版本数据迁移。允许在开发环境清库，但本次代码重构没有必要改变数据库 schema，因此没有清库或改表。

- UI / Hooks 通过 `src/ai/index.ts` 使用 AI 能力。
- Agent、Context、Core、Prompts、UseCases 各自维护领域职责。
- DB Repository 继续负责持久化；作品、卡片、章节等内容领域逻辑不因 AI 调用而搬迁。
- Skeleton 只定义卡片结构、字段和填写规范。
- 阶段指令与阶段进度、草稿采纳、作品创建分离。
- Transport 不依赖 WireLog 实现，通过可选 observer 发送观测事件。

## 当前目录

```text
src/ai/
├── index.ts
├── agent/
│   ├── runtime/              # Agent 多步调用循环
│   ├── session/              # 会话编排、会话配置、标题
│   ├── result/               # 终结工具结果转换
│   └── tools/
│       ├── definitions/      # 工具 Schema 与说明
│       ├── permissions/      # 按会话范围筛选工具
│       └── executors/        # 工具执行及 DB 读取
├── context/
│   ├── workspace/
│   ├── related/
│   ├── turn/
│   └── budget/
├── core/
│   ├── protocol/
│   ├── transport/
│   ├── providers/
│   └── observability/
├── prompts/
│   ├── assembler.ts
│   ├── capabilities/
│   └── stages/
├── retrieval/
├── state/
└── useCases/
    ├── cardGeneration/
    ├── ideaSeeds/
    ├── polish/
    └── summary/

src/features/creation/stageService.ts  # 阶段进度、草稿采纳、作品创建
```

## 依赖边界

```text
UI / Hooks
    │
    ▼
src/ai/index.ts
    │
    ├── Agent ── Context / Prompts / Tools
    ├── UseCases ── Core
    └── State
             │
             ▼
       DB Repositories
```

说明：图示表达运行时调用关系，不代表 DB Repository 可以反向依赖 AI Runtime。当前少量 Repository 仍引用 AI 配置解析/类型模块，后续如需彻底消除该方向，应把共享配置模型下沉到独立 domain 模块，避免复制定义。

## 阶段 3 实施情况

- 已建立 AI Facade，并将 UI / Hooks 的 AI 入口改为从 Facade 导入。
- 已将 AI 专用基础设施从 `src/lib` 迁入 `src/ai`。
- 工具定义、权限筛选、执行逻辑已拆分。
- 阶段指令与阶段业务服务已拆分。
- Transport 与 WireLog 已通过 observer 解耦。
- `conversationStore.ts` 已归入 `agent/session`，内部职责拆分仍可在后续测试环境完善后继续进行。
- 不保留旧目录的兼容转发文件。

## 明确不做

- 不为架构整理而重写作品、卡片、章节数据库。
- 不将 skeleton 移入 Agent Prompt。
- 不改变工具 schema、提示词正文、阶段工作流和用户可见行为。
- 不在本阶段优化 Agent 的自主决策策略；该工作属于阶段 4。
