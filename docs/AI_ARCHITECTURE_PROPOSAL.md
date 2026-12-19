# AI 模块目标架构与迁移方案

本文件是 `AI_ARCHITECTURE_AUDIT.md` 的实施摘要。详细的当前职责、调用关系、问题分级和逐文件迁移建议以审查报告为准。

## 目标

把 AI 能力整理成有清晰边界的领域模块，同时保留 `db`、`features` 和真正通用的 `lib`。目标不是把所有相关代码塞进 `src/ai`，而是让依赖方向稳定、UI 只依赖公开入口、Agent/上下文/工具/传输各司其职。

## 建议目录

```text
src/ai/
├── index.ts
├── core/
│   ├── protocol/
│   ├── transport/
│   ├── providers/
│   └── observability/
├── agent/
│   ├── runtime/
│   ├── session/
│   ├── result/
│   └── tools/
│       ├── definitions/
│       ├── permissions/
│       └── executors/
├── context/
│   ├── workspace/
│   ├── related/
│   ├── turn/
│   └── budget/
├── prompts/
│   ├── assembler.ts
│   ├── capabilities/
│   └── stages/
├── useCases/
│   ├── ideaSeeds.ts
│   ├── polish/
│   ├── summary/
│   └── cardGeneration/
└── state/
    └── thinkingStore.ts
```

## 依赖方向

```text
UI features / hooks
       │
       ▼
AI facade / use cases
       │
       ├── Agent session + Agent runtime
       ├── Context + Prompt assembly
       ├── Tool registry + Executors
       └── Core provider + transport + protocol
                    │
                    ▼
              DB repositories
```

约束：
- `core/transport` 不直接依赖 `wireLog` 实现；通过观测回调或 adapter 输出事件。
- `agent` 可以依赖 `context`、`prompts`、`tools`、`core`。
- `context` 可以依赖内容领域与 DB Repository，但不依赖 UI。
- `prompts` 负责提示词定义与组装，不决定 Agent 流程。
- `db/repos` 不依赖 `ai`。
- `features` 不直接导入 Agent 内部实现。

## 迁移批次

1. **3A 稳定入口**：建立 facade、公开类型与兼容导出，不改变业务行为。
2. **3B 拆分会话与工具**：优先拆 `conversationStore.ts`、`tools/index.ts`。
3. **3C 收敛基础设施**：迁移协议、SSE、provider/model 元数据，并解耦 wire log。
4. **3D 整理上下文与提示词**：迁移 context、capability、stage prompt；将 `stages.ts` 中的数据操作拆出。
5. **3E 整理单次生成用例**：统一用例入口，清理旧引用与文档。

## 必须保留的业务边界

- skeleton 只定义卡片结构、字段与填写规范。
- 阶段指令只表达对应阶段的工作要求；阶段进度与草稿采纳属于阶段业务服务。
- DB Repository 留在 `src/db/repos`。
- 内容引用、卡片解析等跨功能领域逻辑，不因 AI 调用就自动迁入 AI。
- 摘要、润色、灵感生成可以共享 provider/transport，但保留各自的业务提示词与输入输出。

## 验收

每个批次都要执行 typecheck、Jest、lint，并对 Agent 主链路及摘要/润色/灵感/调试功能做回归。数据库 schema、工具 schema、提示词内容和用户数据在结构迁移期间保持不变。
