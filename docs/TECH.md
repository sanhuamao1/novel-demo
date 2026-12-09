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
    prompts.ts   骨架正文、能力提示词、回复协议
    seed.ts      冷启动播种骨架
    createBook.ts 建书事务
    sql.ts       queryAll / queryOne / run / nextSort / updateById / escapeLike
    repos/       books chapters categories items templates presets
                 settings aiConfigs aiSessions aiMessages capabilityOverrides
  lib/           id / hash / wordcount / refs / relations / graphLayout
                 looseJson / cards / cardModule / reply / contentRefs
                 capabilities / sceneModel / tokenEstimate / aiProviders
                 sse / aiRequest / stages / adoptCards
  ai/            conversationStore / provider / contextBuilder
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
- AI Tab 的 `tabBarHideOnKeyboard: false`；再次点击 AI 图标在常规 / 导向间切换。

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

### 7.1 关联

```
[[c:<卡片id>|<显示名>]]
[[t:<模板id>|<显示名>]]
```

- `lib/refs.ts`：`findRefs / insertRef / removeRef / rewriteName / demoteRefs`；名称中的 `|` `]` 转义。
- 仅卡片正文与模板支持；章节正文不解析。
- 删除卡片时扫描全书卡片正文与模板，把引用降级为纯文本并提示处数。
- 拼进 AI 上下文时只还原为名称，不展开正文。

### 7.2 Markdown

- `react-native-marked` + 深色样式；支持标题、列表、粗斜体、行内代码、引用、分隔线、GFM 表格。
- 渲染前用占位符替换关联，渲染后换回 `RefChip`，避免 `|` 被当成表格分隔符。
- 去掉首个块级元素的顶部间距，避免预览顶部空白。
- `MarkdownView`（滚动）与 `MarkdownBlock`（气泡内）。

### 7.3 工具栏

- 所有 Markdown 输入区共用；仅源码态显示。
- `## / ### / - / 1.` 行首智能切换；`@` 插入关联。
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
- `adoptCards` 返回实际写入的卡片（`AdoptResult.items`）；`adoptCardFromDraft` 统一「写库 → 记 `adoptedRefs` → 标记已采纳」，列表与详情页共用。`sendLocked` 每轮把 `config.adoptedRefs` 与显式 `@` refs 合并为 `turnRefs`，采纳卡无需再次 `@` 即可被模型更新。

## 9. AI 子系统

### 9.1 能力

```ts
type Capability = {
  key: string;
  name: string;
  icon: string;
  prompt: string;
  output: 'text' | 'cards' | 'cards_question' | 'auto';
  model?: SceneModelJson;
  sources: CapabilitySource[];
  editorAction?: boolean; // 润色 / 摘要
};
```

- 7 个能力是代码常量：`chat / polish / summary / card / map_work / map_character / map_outline`。`map_character` 为旧阶段②，已并入阶段①，仅保留给历史会话。
- `listMenuCapabilities()` → 编辑器 AI 行；`listChatPickerCapabilities()` → AI Tab 只列默认对话。
- 分类生成统一走 `card`：`categoryId` + `mode` 决定会话装配；无模板不显示入口。
- 全局覆盖在 `app_settings.capabilityOverrides`，由 `applyCapabilityOverride` 合并提示词 / 模型。
- 导向能力不进常规历史；`STAGE_CAPABILITY_KEYS` 用于过滤。

### 9.1.1 阶段①预生成人物卡 id

- 阶段①（`map_work`）发送前由 `lib/cardIdPool.ts` 预生成 6 个普通 `makeId` 格式 id。
- `formatCardIdHint(ids)` 生成【卡片ID分配】提示，经 `send(..., hint)` 冻结进 user 消息 `context_json.turnHint`；聊天气泡不显示。
- 提示要求人物卡带预生成 id，作品卡用 `[[c:<卡片ID>|<姓名>]]` 引用；因此作品卡与人物卡一轮生成，采纳顺序无关。
- `adoptCards` 对未知且未占用的 id 按新建写入（`createItem` 支持指定 id）；已存在且同书同分类才更新，跨书/跨分类退回随机 id。

### 9.2 关联内容

- `CapabilitySource` 在建会话 / 存预设时解析为 `ContentRef[]`。
- `listContentRefCandidates` 提供选择器数据；单文档卡在设定页合并为「文档」分组。
- `resolveContentRefs` 渲染为注入块：卡片 → `分类 · 标题`，模板 → `模板 · 名称`，章节 → `当前章 · 标题`；空内容跳过，章节截断 `CONTEXT_MAX_CHARS = 12000`。

### 9.3 system 组装

```
assembleSystem({ prompt, related, protocol }):
  1. 能力 / 预设正文
  2. ## 关联内容   ← cards / chapters
  3. ## 骨架模板   ← templates
  4. ## 输出要求   ← protocolForOutput(output)
```

- 围栏自动比正文内最长反引号串多一，避免内容破坏结构。
- 卡片块标题附 `[卡片ID: id]`，模型可据此更新已有卡。
- `text` → 纯文本；`cards` → 强制卡片 JSON；`cards_question` → 默认出卡、方向缺失时才追问；`auto` → 按需路由。
- **路由规则唯一写在「输出要求」**；能力提示词只表达领域倾向。

### 9.4 会话运行时

`conversationStore` 是模块级 store，跨 Tab 存活；`subscribe` 推送流式增量。

- `openSession`：优先复用本书尚未发消息的空会话；无分类绑定的空会话可原地重绑，卡片会话分类不同则新建。
- `openStageSession`：取该能力在本环节的最新会话，无则新建。
- `send`：同步占位锁（`pendingSessions`）防并发重复发送。
- 首轮：拼接「能力 prompt + 预设 instruction」+ 输出要求，冻结进 `system_snapshot`，并定标题。
- 每轮：`@` refs 解析为 `turnRender`，冻结进 user 消息 `context_json`；阶段①另有 `turnHint`（人物卡 id 池）；历史组装时重新附回该 user 消息。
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
- 保存时冻结「能力提示词 + 会话补充指令 + 弹框提示词」与实际模型。
- AI Tab 可「保存当前为预设」；设置页可列表、新建、编辑、删除。

### 9.6 一次性动作

- **润色**：不进会话、不落库；结果只在浮层 state；采纳时先存 `ai_adopt` 快照再替换选区。
- **摘要**：`summary` 能力 + 当前章 → `chatOnce`；写回 `chapters.summary / summary_at`。
- **灵感种子**：导向空对话用 `ONE_LINE_STORY_PROMPT` + `chatOnce` 生成若干「一句话故事」。

### 9.7 回复协议

- assistant 回复解析为 `text / cards / question`；无 JSON 的纯文本视为 `text`。
- 容错：去围栏、去 `<think>`、修复未转义引号、扫描多个完整 JSON 对象、顶层数组视作 cards、忽略截断尾部。
- `question` 渲染为选项卡，回答转成下一句 user 消息。
- `splitStreamingContent` 区分思考文本与 JSON 开始；`isBrokenReply` 剔除历史坏回复。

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

- 单测覆盖纯函数：hash / wordcount / diff / refs / relations / graphLayout / cards / reply / contentRefs / capabilities / adoptCards / stages / sse。
