# 阶段 2：提示词组装与职责边界

## 本阶段目标

统一 Agent 系统提示词的组装入口，明确各类提示词的职责和注入顺序，避免工作区规则、能力要求、阶段/预设指令与模板规则相互越权。

## 修改内容

### 1. 新增统一组装器

文件：`src/ai/promptAssembler.ts`

- `assemblePromptParts`：按传入顺序拼接非空提示词段落。
- `assembleAgentSystem`：统一组装 Agent 系统提示词。
- Agent 提示词顺序固定为：
  1. 核心协作规则；
  2. 工作区规则与目录；
  3. 当前能力要求；
  4. 阶段/预设/会话指令。
- 明确作者已确认的事实和创作约束不得被擅自改写。
- 明确骨架模板只规定卡片结构、字段和填写规范，不决定 Agent 流程、检索策略或阶段职责。

### 2. 接入 Agent 会话

文件：`src/ai/conversationStore.ts`

- 移除原先在会话入口临时拼接 `capability.prompt` 和 `config.instruction` 的逻辑。
- 改为调用 `assembleAgentSystem`。
- 根据会话来源标记阶段指令、预设指令或普通会话指令。
- 系统提示词快照版本从 `2` 升至 `3`，旧快照会在下次发送时重建。
- 新快照仍然在会话内冻结，避免提示词配置变化导致历史会话无意漂移。

### 3. 复用通用拼接能力

文件：`src/ai/contextBuilder.ts`

- 关联资料和模板的拼接改为复用 `assemblePromptParts`。
- 保持关联内容的原有注入位置和轮次语义，没有将关联资料改成全局常驻上下文。

### 4. 新增测试

文件：`__tests__/promptAssembler.test.ts`

覆盖：
- Agent 提示词的固定组装顺序；
- 空提示词段落省略；
- 骨架模板职责边界；
- 通用段落拼接行为。

## 职责边界确认

| 模块 | 职责 |
|---|---|
| `db/skeletons/*.md` | 卡片结构、字段和填写规范 |
| `lib/capabilities.ts` | 能力定义及默认提示词 |
| `lib/stages.ts` | 阶段工作要求与阶段范围 |
| 预设/会话配置 | 当前会话附加指令 |
| `workspaceContext.ts` | 工作区目录、工具权限和资料使用规则 |
| `tools/index.ts` | 工具 schema、工具说明、执行和终结输出协议 |
| `promptAssembler.ts` | 提示词段落顺序与通用优先级，不定义具体工作流 |

## 未修改内容

- 未修改任何骨架模板正文或 guide。
- 未改变阶段工作流和阶段产出范围。
- 未改变检索工具、工具参数或终结工具协议。
- 未改变关联数据结构及 `@` 关联资料的注入方式。
- 未改变数据库 schema。

## 验证情况

- 已完成代码差异与调用链静态审查。
- 未运行 Jest、全项目 TypeScript 检查和 ESLint：上传 ZIP 不含 `node_modules`，当前环境未完成依赖安装。
- 本地验证命令：
  - `npm ci`
  - `npm test -- --runInBand`
  - `npm run typecheck`
  - `npm run lint`

## 下一阶段

阶段 3：Agent 决策与创作协作。重点检查任务理解、资料依赖判断、检索计划、工具执行、结果检查，以及重大创作决策的提问策略。
