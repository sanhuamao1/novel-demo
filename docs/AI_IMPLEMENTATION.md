# AI 实现约束

本文档面向后续开发和 AI 改码。实现以 `src/` 为准，修改前先确认下列业务契约。不得在契约之外自行发明数据结构或输出格式。

## 卡片业务

卡片是作品范围内的资料单元。人物、地点、组织、事件和叙事线共用 `lore_items`，通过分类区分用途。AI 只提交卡片草稿，用户采纳后才写入正式卡片。

### 卡片输出契约

`emit_cards` 的参数必须是：

```json
{"items":[{"categoryName":"人物","title":"角色名","contentMd":"完整正文"}]}
```

- 新建卡片不带 `id`。
- 更新卡片必须带检索结果中的真实 `id`，并提交完整正文。
- 人物姓名只放在 `title`，正文不设姓名字段。
- `categoryName` 使用分类名称，不使用分类 key 或数据库 id。
- `contentMd` 只能包含模板正文，不能包含 ` ```guide ` 及其内容。

### 正文格式

- 正文必须保留模板的小节和顺序。
- 字段使用单独一行的 `- 字段：值` 格式。
- 不使用嵌套无序列表，不把机器需要读取的字段改成 Markdown 表格。
- 模板中的括号是填写提示，输出时删除。
- 空字段整行删除。
- 单选只写选中项，多选使用顿号连接。

`src/lib/cardModule.ts` 将模板按 ` ```guide ` 分为正文和指引。`src/lib/cards.ts` 会清理泄漏的 guide、占位符和空标题。`src/lib/cardAttributes.ts` 只从 `字段：值` 行提取索引属性，因此表格字段不会进入搜索、列表和卡片预览的属性索引。

### 模板来源

- 内置模板位于 `src/db/skeletons/*.md`。
- `src/db/prompts.ts` 组装模板和 guide。
- `src/db/presets.ts` 负责预设分类、模板播种和 `PRESET_VERSION`。
- 修改内置模板时在 `seed.ts` 登记旧默认指纹，按内容定向更新。预设版本记录不会触发清库。

## AI 运行链路

### 资料读取边界

所有 Agent 资料读取应经过 `src/ai/context/scope/` 的范围投影。工具参数不得扩大范围，附加卡片和指定章节也须经过同一投影。`NarrativeStateReader` 使用章节状态投影，缺少确认数据时返回未知，冲突时停止推断。指定章节时，显式目标线与选中的叙事线提供事实状态，计划仍按范围单独标注。历史恢复必须检查范围；写作与章节规划不复用旧消息。自由文本仍可能包含剧透，视角秘密由作者选择提供。

1. `src/ai/index.ts` 创建或恢复会话。
2. `src/ai/context/` 组装作品目录、关联资料、历史和预算。
3. `src/ai/agent/runtime/agentRuntime.ts` 执行模型和工具循环。
4. `src/ai/agent/tools/definitions/` 定义工具契约，`executors/` 执行工具。
5. `emit_cards` 和 `ask_question` 是终结工具，不能与读取工具混在同一批调用中。
6. 卡片草稿保存在消息元数据中，用户采纳逻辑位于 `src/lib/adoptCards.ts`。

### 叙事编排

- `emit_connections` 提交独立建议，`emit_cards` 继续提交卡片草稿。需要引用新卡时允许两者同批调用。新卡以本轮唯一 `draftKey` 引用，已有卡以真实 ID 引用。建议数组表示线内顺序，每项有独立 key、变化前后与影响。
- 解析契约位于 `src/domain/narrative/connectionPlan.ts`。运行时检查引用是否属于当前范围及对应分类。写作和未绑定作品的会话不提供编排工具。
- `read_connections` 仅筛选当前范围内两端均可见的关系。规划与全局范围可读取节点和追踪对象，写作范围只返回稳定关系，章节状态继续使用状态投影。工具参数不能改变范围。
- 整理页通过 `src/db/repos/connectionReviews.ts` 在事务内验证并采纳。草稿和节点的持久化凭据绑定消息与临时键，删除后保留空引用以阻止重复创建。确认不改变事件章节或发生状态。
- 新叙事线的 `initialState` 单独写入 `narrative_details`，其余正文沿用卡片模板。

模板读取使用 `read_template`。工作阶段的 work 模板会预加载到会话系统上下文，同一会话不要重复读取。

## 任务状态

`update_task_state` 只接受完整快照：

```text
version / goal / status / decisions / questions
```

`status` 只能是 `active`、`waiting_user` 或 `completed`。任务状态用于协作，不写入作品卡片。解析和校验位于 `src/ai/agent/task/taskState.ts`。

## 修改边界

- 先查找现有工具定义、解析器、Repository 和测试，再修改业务逻辑。
- 新字段必须同步模板、解析器、索引字段、工具说明和测试。
- 不要用新的 Markdown 结构替代已有结构，除非同时更新所有消费方。
- 不确定格式时，以工具定义和解析代码为准，不以单个模板文件的展示效果推断契约。
- 完成后至少运行 `npm test -- --runInBand` 和 `npm run typecheck`。

章节资料面板可选择目标线及本章已完成事件的连续前缀。单章事件计划默认包含，作者可排除。跨章事件计划须主动选择。会话范围保存这些选择，卡片读取与搜索共用同一投影。


## 创作导向

作品阶段允许同时提交少量叙事线种子，初态通过 initialState 保存。总纲与叙事阶段可读取对方资料，事件阶段优先复用已有事件，关联通过 emit_connections 逐项确认。篇纲和章节阶段沿用规划范围。章节写作使用独立章节范围，不注入导向指令。普通卡片采纳按消息与序号记录事务凭据，删除后不重建。历史恢复继续校验范围，章节规划和写作不恢复旧消息。
