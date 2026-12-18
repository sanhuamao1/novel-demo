# 技术方案（TECH.md）

字段字典见 `DATA.md`，权威 DDL 见 `src/db/migrations.ts`。

## 1. 技术栈

| 项 | 值 |
|---|---|
| 框架 | React Native 0.88.1 / React 19.3 / 新架构 |
| 包名 | `com.moxia.app` |
| Android | compileSdk 37 / minSdk 24 / targetSdk 36 / JDK 17 |
| 数据库 | `@op-engineering/op-sqlite` |
| 导航 | React Navigation 7（native-stack + bottom-tabs） |
| 其他 | reanimated / worklets、gesture-handler、svg、marked、SSE、diff |

`babel.config.js` 的 `react-native-worklets/plugin` 必须是最后一项。运行命令见 `RUN.md`。

## 2. 启动与分层

```
index.js
  → App.tsx
    GestureHandlerRootView
      > SafeAreaProvider
        > ToastProvider
          > BootGate
            > CurrentBookProvider
              > NavigationContainer
                > RootNavigator
```

- `BootGate`：打开数据库 → 迁移 → 同步 `PRESET_VERSION`（必要时清业务表重播种）→ 播种骨架；失败显示可重试错误页。
- `RootNavigator`：`currentBookId` 解析完成后决定进工作台或书架。
- 主题固定深色，色值集中在 `src/theme/tokens.ts`。

分层：

```
db/repos → lib → ai → features → components
              ↑ hooks / state / theme
```

- SQL 只在 `db/`；页面不拼 SQL。
- 纯逻辑在 `lib/`，可单测。
- 运行时在 `ai/`；页面只订阅状态。
- 通用 UI 与编辑管线在 `components/` / `hooks/`。

## 3. 目录要点

```
src/
  nav/           RootNavigator / MainTabs / TabIcons / 参数类型
  db/
    db.ts        单例、PRAGMA、迁移、PRESET_VERSION 同步
    migrations.ts 权威 DDL + SCHEMA_VERSION
    presets.ts   15 个分类 + 15 份骨架 + PRESET_VERSION
    prompts.ts   骨架正文（含 ```guide）、单段提示词、追问规则
    seed.ts      冷启动播种骨架
    createBook.ts 建书事务
    sql.ts       queryAll / queryOne / run / nextSort / updateById / escapeLike
    repos/       books chapters categories items templates presets
                 settings aiConfigs aiSessions aiMessages capabilityOverrides
  lib/           id / hash / wordcount / refs / relations / graphLayout
                 looseJson / cards / cardModule / reply / contentRefs
                 capabilities / categoryPrompt / sceneModel / tokenEstimate / aiProviders
                 sse / aiRequest / stages / adoptCards
  ai/            conversationStore / provider / contextBuilder / tools
                 polishRuntime / summaryRuntime / ideaSeedsRuntime
  hooks/         useAutosave / useUnsavedChangesGuard / useMarkdownEditor / useCardActions
  features/      shelf chapters outline lore templates settings ai
  components/    通用 UI：BottomSheet / Toast / Dialog / MarkdownView
                 MessageBubble / RelationGraph / ContentRefPicker / ModelPicker
```

## 4. 数据层

### 4.1 迁移与重置

- `SCHEMA_VERSION = migrations.length`；索引 i 对应 `user_version = i+1`，启动时顺序执行并写回。
- 开发期不做数据回填。行结构或预设数据变化时递增 `PRESET_VERSION`；启动检测到不一致即清业务表并重播种，仅保留 `ai_configs`（API Key）。
- `currentBookId` 随业务表一起清空，启动回书架。

### 4.2 初始化

- `seed()`：按 `key` 幂等写入 15 份骨架模板。
- `createBookWithPresets()`（单事务）：写 `books` → 复制 15 个预设分类 → 每个文档型分类建一张空文档卡 → 写 `currentBookId`。
- 能力是代码常量，建书不写能力 / 预设行。

### 4.3 访问约定

- 原子操作走 `db.transaction`：建书、采纳卡片、批量重命名等。
- 列表页 `useFocusEffect` 聚焦重查。
- AI 会话由模块级 store + 订阅驱动，跨 Tab 存活。
- `sql.ts` 的 `Executor = Pick<DB, 'execute'>`，同时接受 DB 与 Transaction。

## 5. 导航与保活

- 工作台 5 Tab：章节 / 规划 / 设定 / AI / 设置；每个 Tab 内独立 stack。
- `lazy: false`、`freezeOnBlur: false`：切 Tab 不卸载、不重置。
- 作品切换用 `key={bookId}` 重挂载整个 Tab 容器。
- 底部 Tab 栏只在各栈一级页与 `ItemPreview` 显示；更深页面隐藏，并自行补 `insets.bottom`。
- AI Tab 的 `tabBarHideOnKeyboard: false`；单一 AI 页，模型选择器左侧是 `ViewPicker`（弹层内「常规」（对话）与「阶段」两列，阶段为竖向连线时间轴），在对话与各已启用阶段间互斥切换；阶段中时选择器右侧附重置入口。

## 6. 章节编辑与快照

### 6.1 自动保存

```
onChangeText
  → 更新本地状态与字数
  → 2s 防抖写 chapters
onBlur / 返回 / 切 Tab / 退后台
  → flush 立即写库
```

- `useAutosave`：防抖 + 串行写队列 + AppState flush + 卸载清理。
- 字数 = `text.replace(/\s/g, '').length`。
- 正文不渲染 Markdown、不解析关联，保持纯文本写作。
- 编辑器标题栏下方固定 AI 行：润色、生成摘要。

### 6.2 快照

```ts
const RETAIN = () => settings.snapshotRetain ?? 5; // 3..50

async function snapshotChapter(chapterId, trigger, note?) {
  const ch = await chapters.get(chapterId);
  const hash = fnv1a(normalize(ch.content));
  const last = await snapshots.latestHash(chapterId);
  if (trigger !== 'manual' && last === hash) return null;
  await snapshots.insert({ ...ch, hash, trigger, note, locked: 0 });
  await snapshots.prune(chapterId, RETAIN());
}
```

- `trigger`：`manual` / `rollback` / `ai_adopt` / `session` / `import`。
- 相同哈希不新建；非锁定快照按时间保留最新 N 份，锁定不计上限。
- 回滚先存当前正文，再写目标版本。

## 7. 内容语法

### 7.1 正文提及

- 正文不再插入 `[[c:…]]` / `[[t:…]]` 标记；直接写卡片标题或别名。
- `lib/aliases.ts`：`lore_items.aliases_json` 解析 / 归一化；`lib/mentions.ts` 负责别名匹配（最长优先、跳过代码、ASCII 边界、歧义候选）、占位渲染与有效提及过滤。
- `content_mentions` 保存用户确认结果；抽屉内点「识别引用」才扫描，确认时在单事务内先删后插（整批覆盖）。打开抽屉不自动扫描。
- 卡片正文预览按 `content_mentions` 渲染可点击引用（`MarkdownView` 占位符 → `RefChip`）；章节编辑页不显示行内提及，仅有抽屉与右上角入口。
- 保存正文时清理已不存在的提及（`pruneSourceMentions`）；删除卡片 / 章节清理来源记录，目标卡片删除由外键级联。
- 拼进 AI 上下文时正文按原文名称拼入，不展开卡片。

### 7.2 Markdown

- `react-native-marked` + 深色样式；支持标题、列表、粗斜体、行内代码、引用、分隔线、GFM 表格。
- 渲染前用占位符替换已确认提及，渲染后换回 `RefChip`，避免名称中的字符破坏 Markdown。
- 去掉首个块级元素的顶部间距，避免预览顶部空白。
- `MarkdownView`（滚动）与 `MarkdownBlock`（气泡内）。

### 7.3 工具栏

- 所有 Markdown 输入区共用；仅源码态显示。
- `## / ### / - / 1.` 行首智能切换；不再提供 `@` 插入。
- 点按钮不抢焦点，插入后用 `requestAnimationFrame` 复位光标。

### 7.4 关系

- 一行一条，每端 `标题#id`：`A -> B | 描述`、`A - B | 描述`、`子 > 父`。
- `id` 是身份，标题只是显示缓存；改名按 id 重写标题。
- `parseRelations / serializeRelations / rewriteRelationById / relationsOfItem`；异常行保留并标红。
- 关系图用 `react-native-svg` 自绘；GH 处理拖动 / 缩放 / 平移；坐标存 `graph_layout_json`。
- 编辑在图上完成：拖 handler 建单向 / 双向，`⊃＋` 建归属，关系详情删除或改描述；落库用 `addRelationText / removeRelationText / setRelationDescText`。
- 布局：环形（人物 / 地点）、BFS（组织）、包含框（有归属时）；拖动父框移动子树。

## 8. 卡片与采纳

### 8.1 解析

- `lib/looseJson.ts` 提供围栏剥离、宽松 JSON 解析、顶层对象扫描，`reply.ts` / `cards.ts` 共用。
- 卡片载荷只接受 `{ items: [...] }`；回复层额外容忍顶层数组（模型漏掉信封时自动包成 `items`）。容错字段别名与截断尾部。
- `sanitizeCardMarkdown` 丢弃模型照抄的 `{{...}}` 占位行、含多个 `□` 的菜单行、空小节标题与泄漏的 `` ```guide `` 围栏。

### 8.2 采纳

- 分类匹配：`categoryName` 去空白、忽略大小写；匹配不到返回 `null`，由 UI 手选（仅本次）。
- `id` 存在、属于本书且分类与 `categoryName` 一致 → 原地更新；否则新建。
- 文档型分类：整张覆盖唯一卡片。
- 卡片型同名：`overwrite` / `copy`（另存副本）/ `skip`。
- 采纳循环包在单事务中；`saveItemIn(tx, ...)` 写入，失败整体回滚。
- 逐卡采纳同时用事务化 `updateMessageMeta` 写 `adoptedEntries` / `adoptedIndices`。
- 起书页只记 meta；「创建作品」用 `collectAdoptedCards` 汇总后建书。
- `adoptCards` 返回实际写入的卡片（`AdoptResult.items`）；`adoptCardFromDraft` 统一「写库 → 记 `adoptedRefs` → 标记已采纳」，列表与详情页共用。`sendLocked` 每轮把 `config.adoptedRefs` 解析为 `category/title/id` 指针索引（`resolveAdoptedIndex` / `renderAdoptedIndex`）追加到当轮 user 消息，只给指针不给正文——采纳卡无需再次 `@` 即可被模型按 id 更新，正文仍按需 `read_card` 读取。

## 9. AI 子系统

### 9.1 能力

```ts
type Capability = {
  key: string;
  name: string;
  icon: string;
  prompt: string;
  kind: 'agent' | 'text';
  model?: SceneModelJson;
  editorAction?: boolean; // 润色 / 摘要
};
```

- 3 个能力是代码常量：`chat / polish / summary`（`lib/capabilities.ts`）。
- `listMenuCapabilities()` → 编辑器 AI 行（polish / summary）。
- 全局覆盖在 `app_settings.capabilityOverrides`，由 `applyCapabilityOverride` 合并提示词 / 模型。

### 9.1.1 导向阶段（stage_key 会话）

- `lib/stages.ts` 的 `StageDef` 含 `key / label / title / enabled / instruction / kickoff`。阶段会话 = `ai_sessions.stage_key` 标记的普通 chat 会话，`buildSetup` 把 `instruction` 写进 `config.instruction`。
- `openStageSession`：按 `stage_key` 取最新会话，无则新建；`deleteSessionsByStage` 做重置。
- 阶段会话不进常规历史：`listSessions` / `findEmpty` 过滤 `stage_key IS NULL`。
- 卡片生成：分类入口用 `lib/categoryPrompt.ts` 生成提示词，作为路由参数 `prefill` 预填进默认对话；`read_template` 支持按 `id` 读取自定义分类绑定的模板。

### 9.2 关联内容

- 能力不内置默认关联：卡片 / 模板由 agent 通过只读工具按需检索；用户可手动 `@` 指定内容。
- 关联内容渲染为注入块：卡片 → `分类 · 标题`，模板 → `模板 · 名称`，章节 → `当前章 · 标题`；空内容跳过，章节截断 `CONTEXT_MAX_CHARS = 12000`。
- `listContentRefCandidates` 提供选择器数据；单文档卡在设定页合并为「文档」分组。
- `resolveContentRefs` 渲染为注入块：卡片 → `分类 · 标题`，模板 → `模板 · 名称`，章节 → `当前章 · 标题`；空内容跳过，章节截断 `CONTEXT_MAX_CHARS = 12000`。

### 9.3 system 组装

```
send() 首轮:
  system = buildSystem([capability.prompt + config.instruction]) + workspace
```

- 能力（chat）本身 prompt 为空；导向阶段的 `instruction` 经 `config.instruction` 注入；workspace = `RULES_TOOLS` + 本书目录 JSON。
- 卡片格式 / 追问规则随 `emit_cards` / `ask_question` 工具 description 下发（见 9.7）。
- 骨架 `content` 含正文 + ```guide，`read_template` 读回；`emit_cards` 要求剥离 ```guide，`cards.ts` 再兜底。

### 9.4 会话运行时

`conversationStore` 是模块级 store，跨 Tab 存活；`subscribe` 推送流式增量。

- `openSession`：优先复用本书尚未发消息的普通空会话；`stageKey` 传入时按该阶段取/建会话。
- `openStageSession`：取该 `stage_key` 在本环节的最新会话，无则新建。
- `send`：同步占位锁（`pendingSessions`）防并发重复发送。
- 首轮：拼接「chat prompt(空) + 会话 instruction」+ workspace，冻结进 `system_snapshot`，并定标题。
- 每轮：`@` refs 解析为 `turnRender`，冻结进 user 消息 `context_json`；历史组装时重新附回该 user 消息。
- agent 循环通过 `emit_cards` / `ask_question` 终端工具拿到结构化结果；其余为文本。
- 写 user 消息 → 写空 assistant（`streaming`）→ SSE；每 120ms 批量 flush。
- 完成：解析回复类型写 `meta_json`，`turn_count+1`；非当前会话置 `unread=1`。
- 连接错误且无内容：退化 `chatOnce` 一次性请求。
- 历史中跳过 broken assistant JSON，避免模型模仿截断输出。

模型解析统一在 `ai/provider.ts`：

1. 厂商：会话 `ai_config_id` → 预设 / 能力 `configId` → 上次使用 → 第一个厂商。
2. 模型：会话 `model` → 覆盖 `model` → 上次使用（同厂商）→ 该厂商首个模型。
3. `applySceneModelOverrides` 叠加温度 / top_p / thinking / reasoning_effort；`max_tokens` 优先取内置模型上限。

### 9.5 预设

- 按书保存：`name / instruction / attachments_json / model_json`；`capability_key` 固定 `chat`。
- 保存时冻结当前提示词与实际模型；预设的查看与编辑在设置页。

### 9.6 一次性动作

- **润色**：不进会话、不落库；结果只在浮层 state；采纳时先存 `ai_adopt` 快照再替换选区。
- **摘要**：`summary` 能力 + 当前章 → `chatOnce`；写回 `chapters.summary / summary_at`。
- **灵感种子**：导向空对话用 `ONE_LINE_STORY_PROMPT` + `chatOnce` 生成若干「一句话故事」。

### 9.7 回复协议

- agent 通过终端工具输出结构化结果：`emit_cards`（卡片）/ `ask_question`（提问，一次只问一个问题），其余为纯文本。工具调用在 `agentRuntime` 拦截并结束回合，`agentResult.ts` 转成 `text / cards / question`。
- 容错：去围栏、去 `<think>`、修复未转义引号；文本形式的工具调用（部分网关）由 `parseTextToolCalls` 兜底解析。
- `question` 渲染为选项卡，回答转成下一句 user 消息。
- `splitStreamingContent` 区分思考文本与正文；`isBrokenReply` 剔除历史坏回复。

### 9.8 请求层

- `streamChat`：XHR 解析 SSE，`[DONE]` 结束；支持首字 / 空闲超时、中止、非流式退化。
- `aiRequest.ts` 为纯函数：endpoint / headers / body / 模型列表解析，便于单测。
- `chatOnce`、`listModels`、`testConnection` 复用同一套请求配置。
- 厂商预设：DeepSeek / Agnes / 自定义；`extra_json.body` 承载 top_p / thinking / reasoning_effort。

## 10. 反馈与质量

- 禁止 `Alert.alert`。单条提示用 `Toast`；二元确认用 `ConfirmDialog`；多选一用 `ChoiceDialog` / `ActionSheet`；生成中用 `GeneratingIndicator`。
- 性能：长列表 `FlatList`；Markdown 渲染 `useMemo`；关系图单层 `<G>`；快照去重 + 保留上限；流式写库批量 flush。
- 校验：

```bash
npm run typecheck
npm run lint
npm test
```

- 单测覆盖纯函数：hash / wordcount / diff / refs / relations / graphLayout / cards / reply / contentRefs / capabilities / categoryPrompt / adoptCards / stages / sse。
