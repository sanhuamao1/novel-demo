# AI 系统

## 1. 组成

AI 相关实现分布在：

- `src/ai/`：会话编排、Agent、上下文、模型请求与调试轨迹。
- `src/lib/`：能力、模型参数、会话配置、阶段、SSE 和内容引用等规则。
- `src/db/repos/`：AI 配置、会话、消息、预设和轨迹持久化。
- `src/features/ai/`：AI 主界面、会话切换和卡片草稿详情。
- `src/features/chapters/`：章节编辑器中的润色和摘要入口。

## 2. 模型服务商配置

`ai_configs` 保存兼容接口配置：

- 名称、`base_url`、`api_key`
- 默认模型 `model`
- 可选模型列表 `models_json`
- `temperature`、`max_tokens`
- 额外请求参数 `extra_json`

请求协议与流式解析由 `src/lib/sse.ts`、`src/lib/aiRequest.ts` 等实现。API Key 保存在本地数据库配置中。

## 3. 能力系统

内置能力由 `src/lib/capabilities.ts` 代码定义，不是用户可任意新增的数据库记录。

| 能力键 | 用途 | 执行方式 |
|---|---|---|
| `chat` | 默认 AI 对话 | `agent`：可使用检索和终结工具 |
| `polish` | 章节润色 | `text`：单次文本生成 |
| `summary` | 生成章节摘要 | `text`：单次文本生成 |

高级能力覆盖保存在应用设置中，当前覆盖项包括提示词和模型参数。创作导向阶段不是独立能力，而是带 `stage_key` 的普通聊天会话。

## 4. 预设与会话配置

作品级预设保存在 `presets`，主要包括：

- `capability_key`
- 自定义 `instruction`
- 关联内容 `attachments_json`
- 模型覆盖 `model_json`

会话保存自己的能力键、阶段键、预设 ID、配置 JSON、模型选择及系统提示词快照。会话配置可独立于预设后续变化而保留。

## 5. 上下文构建

`contextBuilder.ts` 根据 `ContentRef[]` 解析关联内容，并将提示词与内容组装为系统提示词。可解析的内容由引用类型和当前作品范围决定；缺失的引用会被跳过。

工作区上下文由 `workspaceContext.ts` 等模块负责。Agent 采用按需检索方式获取作品资料，而不是把全部卡片默认塞入每次请求。

上下文可能包含：
- 用户/预设指令
- 关联卡片或章节
- Markdown 模板
- 当前章节等运行时信息
- Agent 检索后读取的资料

具体注入项由当前会话配置和调用入口决定。

## 6. Agent 对话流程

普通对话由 `conversationStore.ts` 协调，并调用 `agentRuntime.ts` 执行 Agent：

```text
用户消息
  → 会话配置与历史消息
  → 系统提示词/工作区上下文
  → 模型请求（流式优先）
  → 模型工具调用
  → 本地工具执行
  → 工具结果回填给模型
  → 后续模型步骤
  → 终结结果
  → 消息和轨迹持久化
```

- 单轮用户输入可能触发多次模型请求。
- 工具结果只存在于本轮 Agent 的工作消息列表中，不作为持久化聊天历史。
- 终结工具用于输出结构化结果，例如卡片草稿或向用户提问。
- 达到步骤数或 Token 预算限制时，运行时要求模型直接给出最终结果。
- 流式连接在尚无输出且遇到连接错误时，可回退到非流式请求。

## 7. 工具

工具定义与执行入口在 `src/ai/tools/index.ts`。工具上下文包含数据库连接和作品范围。

工具主要用于按需读取作品信息，例如：
- 搜索卡片
- 列出分类或卡片
- 读取卡片
- 读取模板
- 读取章节

终结工具用于将本轮结果转为结构化输出，例如卡片草稿或问题。可用工具名称和参数以该文件为准，不在文档中复制易过期的 JSON Schema。

## 8. 结构化卡片结果与采纳

AI 生成卡片不是直接写入正式数据：

1. Agent 通过结构化终结结果返回卡片草稿。
2. 草稿随 AI 消息元数据保存。
3. 用户打开 `CardDraftDetail` 检查内容。
4. 用户确认采纳后，由 `adoptCards` 等逻辑创建或更新卡片。
5. 更新已有卡片时可展示差异；章节相关采纳路径可创建版本快照。

因此，模型输出、草稿展示和正式数据写入是三个不同阶段。

## 9. 创作导向阶段

阶段定义在 `src/lib/stages.ts`。阶段会话通过 `ai_sessions.stage_key` 标记，并使用阶段指令和阶段依赖资料。

阶段进度根据相关分类卡片是否存在/完成等规则计算。系统记录会话生成基线时间；如果上游卡片在基线时间之后更新，可判断阶段会话可能过时。

阶段键、依赖、完成判断和顺序均以 `stages.ts` 为准，不在此固定复制易变化的阶段清单。

## 10. 润色与摘要

润色和摘要是文本型能力，不经过 Agent 工具循环：

- `polishRuntime.ts` 处理润色请求。
- `summaryRuntime.ts` 处理摘要请求。
- 对应提示词位于 `src/db/prompts.ts`。
- 编辑器入口位于 `src/features/chapters/`。

## 11. 流式状态、调试与持久化

- SSE 处理位于 `src/lib/sse.ts`。
- 会话消息保存在 `ai_messages`。
- Agent reasoning/tool 轨迹保存在 `ai_traces`，供界面展示，不作为后续模型上下文。
- 请求级收发记录由 `wireLog.ts` 管理，并由 AI 调试页面展示。
- 会话运行状态由 `conversationStore` 管理，页面通过订阅获取更新。

## 12. 修改 AI 功能时

- 改模型协议：检查 `provider.ts`、`sse.ts`、`aiRequest.ts`。
- 改上下文注入：检查 `contextBuilder.ts`、`workspaceContext.ts`、`contentRefs.ts`。
- 改工具：检查 `tools/index.ts` 和 `agentRuntime.ts`。
- 改会话持久化：检查 `conversationStore.ts` 与 `db/repos/aiSessions.ts`、`aiMessages.ts`。
- 改能力：检查 `capabilities.ts`、能力覆盖 Repository 和相关设置页面。
- 改阶段：检查 `stages.ts`、会话阶段处理和阶段测试。
