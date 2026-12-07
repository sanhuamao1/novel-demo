# 墨匣 Moxia · 技术方案

配套文档：`docs/PRODUCT.md`（需求与行为）、`docs/WIREFRAMES.md`（页面草图）、`docs/DATA.md`（数据字典）。

---

## 1. 环境与依赖

| 项 | 值 |
|---|---|
| 工程 | `E:\react-native-app` |
| 框架 | React Native 0.88.1 / React 19.3（新架构 Fabric） |
| 包名 / 显示名 | `com.moxia.app` / 墨匣 |
| JDK | 17 |
| Android | compileSdk 37 / minSdk 24 / targetSdk 36 / NDK 27.1.12297006 |
| 入口 | `index.js` → `App.tsx` |
| AppRegistry name | `Moxia`（`app.json`，必须 ASCII） |

**运行时依赖**

| 包 | 用途 |
|---|---|
| `@op-engineering/op-sqlite` | 本地数据库（单存储源） |
| `@react-navigation/native` / `native-stack` / `bottom-tabs` | 导航与 5 Tab |
| `react-native-screens` | 原生屏幕管理 |
| `react-native-safe-area-context` | 安全区 |
| `react-native-gesture-handler` | 手势 / 关系图拖动缩放 |
| `react-native-reanimated` + `react-native-worklets` | 动画（babel 插件须为最后一项） |
| `react-native-reorderable-list` | 列表拖拽 |
| `react-native-svg` | 关系图自绘 |
| `react-native-marked` | Markdown 渲染（预览态） |
| `react-native-sse` | OpenAI 兼容流式请求 |
| `diff` | 字符级 diff（快照对比 / 卡片逐块接受） |
| `react-native-share` | 导出分享 |
| `@react-native-documents/picker` + `react-native-file-access` | 导入选文件 / 读写 |

> `babel.config.js` 的 `plugins` 必须包含 `react-native-worklets/plugin` 且为最后一项。

环境配置、构建与调试命令见 `DEVELOPMENT.md` 与 `docs/RUN.md`。

---

## 2. 入口与启动

```
index.js
  → App.tsx: GestureHandlerRootView > SafeAreaProvider > ToastProvider > BootGate > CurrentBookProvider > NavigationContainer > RootNavigator
```

- `BootGate`：打开数据库 → 执行迁移 → 同步预设版本（必要时清库重播种）→ 播种内置骨架；失败渲染错误页（重试 / 清空数据），不白屏。
- `RootNavigator` 等 `currentBookId` 解析完成后决定初始路由：有书进 `Main`（工作台），否则进 `Shelf`。
- 主题固定深色，色值集中在 `src/theme/tokens.ts`。

---

## 3. 目录结构

```
App.tsx
src/
  nav/
    RootNavigator.tsx    书架 / 工作台 / 新建作品 / 导向 / 卡片审核 + 设置类页面
    MainTabs.tsx         5 Tab（章节 / 大纲 / 设定 / AI / 设置）
    TabIcons.tsx         Tab 图标（SVG）
    types.ts             导航参数类型
  db/
    db.ts                open() 单例、PRAGMA、迁移、PRESET_VERSION 同步清库
    migrations.ts        user_version 版本化迁移（权威 DDL）+ SCHEMA_VERSION
    presets.ts           预设分类 / 骨架定义 + PRESET_VERSION + 分类→能力映射
    prompts.ts           内置提示词文本（骨架正文、能力提示词、回复协议文案）
    seed.ts              冷启动播种骨架模板（按 key 幂等）
    createBook.ts        建书事务（复制分类 / 文档卡）
    sql.ts types.ts
    repos/               books chapters categories items templates relations versions
                         settings aiConfigs aiSessions aiMessages
                         presets capabilityOverrides
  lib/
    id.ts hash.ts wordcount.ts time.ts format.ts text.ts plaintext.ts
    refs.ts              正文关联语法解析 / 序列化 / 改名 / 降级
    relations.ts         关系文本解析 / 序列化 / 改名
    graphLayout.ts       环形 / BFS 布局
    mdInsert.ts mdNormalize.ts
    categoryIcon.ts     分类图标键与默认图标
    cards.ts             卡片载荷解析 + 正文清洗（按 `【生成指引】` 哨兵截断）
    cardModule.ts        卡片模块：正文模板 + 生成指引（`CARD_GUIDE_MARKER` 切分）
    stagePrompts.ts      导向阶段提示词组装（`buildStagePrompt` + `STAGE1_DEF`）
    reply.ts             统一回复协议（text / cards / question）+ 思考提取
    adoptCards.ts        卡片采纳落库 + 冲突策略 + 分类解析
    messageMeta.ts       消息 meta_json 读取
    contentRefs.ts       ContentRef / CapabilitySource / 解析
    sessionConfig.ts     会话 config_json 解析
    turnContext.ts       单轮 @ 关联（context_json）
    capabilities.ts      能力注册表 + 全局覆盖 + 选择器
    sceneModel.ts        模型覆盖解析 + 模型选择（chooseModel）
    modelLimits.ts       内置模型输出上限 / 上下文窗口
    tokenEstimate.ts     粗略 token 估算（上下文环）
    aiProviders.ts       厂商预设 / extra_json
    aiRequest.ts         请求纯函数（endpoint / headers / body / 解析）
    sse.ts               流式运行时 + chatOnce / listModels / testConnection
    diff.ts
  components/            通用 UI（Button/TextField/Toast/Popover/ActionSheet/Dialog…
                         MarkdownView/RefChip/RefPicker/ContentRefPicker/RelationGraph…
                         MessageBubble/CardReply/QuestionCard/DiffView/ContextRing…）
  features/
    shelf/       ShelfScreen BookFormScreen BookIdeaScreen (导向)
    chapters/    ChapterListScreen ChapterEditorScreen EditorAiBar PolishPopover
                 VersionListScreen VersionDiffScreen
    outline/     OutlineHomeScreen
    lore/        CategoryListScreen ItemPreviewScreen ItemEditScreen CategoryEditScreen
    templates/   TemplateListScreen TemplateEditScreen
    settings/    SettingsHomeScreen AboutScreen
                 TemplateList/Edit  PresetCapability  PresetEdit  CapabilityEdit
                 AiConfigList/Edit
    ai/          AiTabScreen CardDraftDetailScreen SessionSwitcherSheet
  ai/
    conversationStore.ts     模块级会话运行时（流式跨 Tab 存活）
    contextBuilder.ts        能力 → system 拼接
    polishRuntime.ts polishMessages.ts    润色一次性流式（不落会话）
    summaryRuntime.ts summaryMessages.ts  摘要一次性非流式
    ideaSeedsRuntime.ts      导向空对话的「一句话故事」种子（一次性）
    sessionUtils.ts
  state/CurrentBookContext.tsx
  theme/tokens.ts
```

---

## 4. 数据层

> 字段语义、JSON 契约、预设清单见 `DATA.md`；权威 DDL 见 `src/db/migrations.ts`。

### 4.1 数据库与迁移

- `SCHEMA_VERSION = 13`：`migrations[]` 索引 i 对应 `user_version` i+1，启动时循环执行并写回。
- 当前表：`books / chapters / chapter_snapshots / md_templates / ai_configs / presets / lore_categories / lore_items / ai_sessions / ai_messages / app_settings`。
- **开发期策略**：不做数据回填。行结构或预设数据变化时递增 `db/presets.ts` 的 `PRESET_VERSION`；`getDb()` 检测到与实际版本不一致即清空业务表并重播种，**仅保留 `ai_configs`（API Key）**。

### 4.2 初始化与建书

- `seed()`：按 `key` 幂等写入 10 份骨架模板（随机 id + 稳定 key）。
- `createBookWithPresets()`（单事务）：写 `books` → 复制 10 个预设分类（含 `key` / `card_template_id`）→ 为每个 `document` 分类建一张空文档卡 → 写 `currentBookId`。
- 能力是代码常量，建书不写任何能力 / 预设行；预设初始为空。

### 4.3 访问约定

- 写入走 `db.transaction`（op-sqlite 同步事务），保证「采纳 + 快照」「建书」等原子性。
- SQL 集中在 `repos/*`，界面层不拼 SQL。
- 关联 / 关系解析在 `lib/`，repos 只存字符串。
- 列表页用 `useFocusEffect` 每次聚焦重查；AI 会话运行时用模块级 store + 订阅。

---

## 5. 导航与保活

```tsx
<Tab.Navigator
  screenOptions={{ lazy: false, freezeOnBlur: false, headerShown: false, tabBarHideOnKeyboard: true }}
>
```

- 每个 Tab 内是独立 `createNativeStackNavigator`，切 Tab 不 reset。
- 切作品时用 `key={bookId}` 重新挂载 Tab 容器 → 「切书重置」。
- **底部 Tab 栏按层级显隐**：仅在各 Tab 的一级页显示，进入更深页面隐藏。用 `getFocusedRouteNameFromRoute(route)` 判断。
  - 一级页（含预览页）：章节 `ChapterList`/`ItemPreview`；大纲 `OutlineHome`/`ItemPreview`；设定 `CategoryList`/`ItemPreview`；AI `Ai`；设置 `SettingsHome`。
  - 隐藏 Tab 栏的页面自行补 `insets.bottom`，避免贴系统手势条。
- AI Tab 的 `tabBarHideOnKeyboard: false`，与键盘布局配合。

---

## 6. 章节编辑器与自动保存

```
onChangeText
  → setText + 本地字数
  → debounce 2s → chaptersRepo.updateContent(id, text, wordCount)
onBlur / 返回 / AppState 退后台
  → flush 立即写库
  → 若 hash 与最近一次 session 快照不同 且 距上份 ≥5min → 建 session 快照
```

- 字数：`text.replace(/\s/g, '').length`。
- 正文纯文本：不渲染 Markdown、不解析关联，保持写作专注。
- 编辑器标题栏下方固定 `EditorAiBar`：菜单能力（`kind='action'`：润色 / 生成摘要）各占一个 chip，按 key 派发；摘要 chip 展开内联面板，润色 chip 打开浮层。

---

## 7. 快照引擎

```ts
const RETAIN = () => settings.snapshotRetain ?? 5;   // 3..50

async function snapshotChapter(chapterId, trigger, note?) {
  const ch = await chapters.get(chapterId);
  const hash = fnv1a(normalize(ch.content));
  const last = await snapshots.latestHash(chapterId);
  if (trigger !== 'manual' && last === hash) return null;
  await snapshots.insert({ chapterId, content: ch.content, wordCount: ch.wordCount, hash, trigger, note, locked: 0 });
  await snapshots.prune(chapterId, RETAIN());
}
```

- `trigger` 取值：`manual` / `rollback` / `ai_adopt` / `session` / `import`（导入功能待提供）。
- 去重：`content_hash = FNV-1a(规范化正文)`，相同不新建；非锁定按时间保留最新 N 份，锁定不计上限。
- 回滚：`snapshotChapter('rollback')` → 写入目标正文 → 编辑器聚焦时重读库刷新。

---

## 8. Markdown、关联与关系

### 8.1 关联语法（`lib/refs.ts`）

```
[[c:<卡片id>|<显示名>]]
```

- 卡片正文与模板支持；章节正文不解析。渲染时显示名替换为卡片最新标题，改名后自动跟随。
- `findRefs / insertRef / removeRef / rewriteName / demoteRefs`；名称中的 `|` `]` 转义（`\|` `\]`）。
- 删除卡片时 `demoteRefs` 扫描本书卡片正文与模板，把引用降级为纯文本名称并提示影响处数。
- 拼进 AI 上下文时只还原为名称，不展开正文。

### 8.2 Markdown 渲染（`components/MarkdownView.tsx`）

- 基于 `react-native-marked`，自定义深色样式（`##`/`###`、列表、引用、hr、粗体、斜体、GFM 表格）。
- 以占位符（`maskRefs`）临时替换 `[[c:...]]` 再渲染，最后换回 `RefChip`，避免解析器把 `|` 当表格分隔符。
- 渲染前去掉内容开头的空行，并让**第一个块级元素**（标题 / 段落 / 列表 / 代码 / 引用 / 表格）**去掉顶部外边距与内边距**，避免预览顶部出现空白带；其余元素间距不变。
- 导出 `MarkdownView`（ScrollView）与 `MarkdownBlock`（View，聊天气泡内用）。

### 8.3 Markdown 工具栏（`lib/mdInsert.ts`）

- 所有 Markdown 输入区共用，仅源码态显示，作用于当前聚焦输入框。
- `##` / `###` 行首智能切换（无→加、同级→去、跨级→替换）；`-` / `1.` 列表切换（多行逐行、有序按 1..n）；`@` 插入关联。
- 点按钮不让输入框失焦，插入后 `requestAnimationFrame` 复位光标。

### 8.4 关系（`lib/relations.ts` + `components/RelationGraph.tsx`）

- 一行一条纯文本，每端写 `标题#id`（id 为 12 位 `[0-9a-z]`）：`A#id -> B#id | 描述`（单向）、`A#id - B#id | 描述`（双向）、`A#id > B#id`（归属，A 属于父级 B；无描述）。id 是唯一身份，标题仅作显示缓存；改名时按 id 刷新标题。
- `parseRelations / serializeRelations / rewriteRelationById / relationsOfItem`（均按 id）；解析失败行原样保留并标红。
- 关系编辑全部在关系图上完成（已不再使用行编辑器）：
  - 单击节点展开：顶部两个图标（卡片详情 / 关系详情）；右侧每个启用的单向/双向类型一个 handler；左侧 `⊃＋` 归属入口。
  - 拖动右侧 handler 到目标节点/容器即建关系；`⊃＋` 打开子节点列表，选中即建 `子 > 本节点`。
  - 「关系详情」弹窗可删除关系、编辑单向/双向描述；归属在列表里删除。
  - 落库用 `addRelationText / removeRelationText / setRelationDescText`（同序对覆盖、归属防环、保留注释/异常行），仍按「右节点 + 类型」排序合并为规范文本。
- 关系图 `react-native-svg` 自绘：节点圆角矩形、单向加箭头、描述在边中点；GH 处理拖动 / 缩放 / 平移；节点坐标持久化到 `graph_layout_json`。handler/图标/拖拽虚线画在屏幕叠加层，按 `world = (screen - origin - pan) / scale` 命中节点。
- `lib/graphLayout.ts`：`ring`（人物 / 地点）/ `bfsLayers`（组织）/ `containmentLayout` + `computeContainers`（有归属时自动启用：父级画大框囊括子级，支持嵌套；拖动父框整体移动子树）。
- 只读预览：单向/双向为 `→ / ← / —`，归属为 `⊃ 包含` / `⊂ 属于`。

---

## 9. 卡片与采纳

- 卡片正文新建时由分类 `card_template_id` 指向的骨架预填；未绑定则为空。
- 卡片编辑：标题 + Markdown 正文；顶栏可切源码 / 预览；顶栏磁盘图标 = 立即保存并返回。文档型分类在分类页内联编辑唯一卡片。
- 保存卡片走事务：改名时同步各分类 `relations_text` 与全书卡片正文引用名。

### 9.1 卡片载荷解析（`lib/cards.ts`）

- 只接受 `{ items: [...] }`（统一回复协议中的 `type:'cards'`）。
- JSON 容错：去代码围栏、扫描完整顶层对象（优先最后一个含 `items` 的）、字段别名（`categoryId`/`category`、`content`）。
- `sanitizeCardMarkdown` 清洗模型照抄骨架的填写提示：丢弃 `{{...}}` 占位行、含多个 `□` 的菜单行，去掉空小节标题。

### 9.2 采纳（`lib/adoptCards.ts`）

- `resolveCardCategory`：仅按 `categoryName` 与本书分类名匹配（trim + 忽略大小写）；匹配不到返回 `null`，由 UI 让用户手选（仅本次）。
- `AdoptItem.id` 存在且属于本书 → 原地更新；否则按新建。
- 文档型分类：采纳即整张覆盖唯一卡片。
- 卡片型分类同名：`overwrite` / `copy`（另存「副本」）/ `skip`。

### 9.3 卡片详情与逐卡采纳

- 气泡内的卡片列表（`components/MessageBubble.tsx#CardList`）：头部「共 x 张 · 新建 y · 更新 z」，每条 = 分类图标 + 新建/更新标签 + 标题 + 右侧勾号采纳按钮。
- 图标按钮：未采纳为实心（accent 底 + 深色勾），已采纳为浅底 accent 勾，整行降透明度。
- 点条目 → RootStack `CardDraftDetail: { messageId, index, mode, bookId? }`：头部返回、标题、编辑/预览切换、勾号采纳；编辑态复用 `MarkdownToolbar`。
- 采纳：`adoptDraftIntoBook(db, bookId, [card])`（书内，含有效 `id` 时原地更新）+ `markCardAdopted(db, messageId, index, card)` 记录 `meta_json.adoptedEntries`（含逐卡正文与索引）。
- 起书页（无 bookId）只记 `meta_json`；「创建作品」用 `collectAdoptedCards` 汇总所有已采纳卡片建书。
- 合计 id 合法性：本会话截至该回复的 user 消息里 `@` 过的卡片的并集（`turnContext`）。

---

## 10. AI 子系统

### 10.1 能力注册表（`lib/capabilities.ts`）

```ts
type Capability = {
  key: string;
  name: string;
  icon: string;
  prompt: string;
  output: 'text' | 'cards' | 'auto';
  model?: SceneModelJson;
  sources: CapabilitySource[];
  editorAction?: boolean; // 编辑器 AI 行（润色 / 摘要）
};
```

- 6 个能力是代码常量：`chat / polish / summary / card / map_work / map_outline`（见 `DATA.md` §4.4）。
- 分类 key 单一来源：`lib/keys.ts` 的 `CATEGORY`（`lore_categories.key` / `md_templates.key`），由 `PRESET_CATEGORIES` / `CARD_MODULES` / `DEFAULT_CATEGORY_ICONS` 共同引用；能力 key 集中在 `CAPABILITY`。
- 选择器：`listMenuCapabilities()`（`editorAction`，进编辑器 AI 行）、`listChatPickerCapabilities()`（仅默认对话 `chat`，进 AI Tab 能力/预设选择器）。
- 卡片生成统一为 `card` 能力：分类「AI 生成」携带 `categoryId` + `mode`（`create` 添加 / `edit` 更新）调 `openSession`，由 `buildSetup` 的 card 分支按入口构造会话（同分类复用、不同分类新会话）：
  - 卡片列表 `create`：模板 + `work` + `world`；`edit`：`work` + `world`（当前卡经 `itemId` 作 `@`，不带模板）。
  - 单文档（恒 `edit`）：内容空 → 模板，非空 → 自身文档（互斥）；`work`/`world` 互斥（作品不带 work、世界观不带 world，其余两者都带）。
- 新建卡片不再预填骨架（正文留空）；`card_template_id` 仅用于生成参考与「是否可生成」。
- 导向能力不进常规会话：`STAGE_CAPABILITY_KEYS`（来自 `STAGES`）用于过滤常规模式的初始会话与历史列表，`SessionSwitcherSheet` 的 `excludeCapabilityKeys` 只保留常规会话。
- 全局高级覆盖：`app_settings.capabilityOverrides`，由 `applyCapabilityOverride` 合并 `prompt` / `model`；由 `db/repos/capabilityOverrides.ts` 读写。`model` 可含 `configId / model` 与高级参数 `temperature / top_p / thinking / reasoning_effort`，由共享 `components/ModelOverrideEditor`（模型选择 + 温度 / top_p 滑块 + 思考开关，各带覆盖开关）编辑；运行时经 `chooseModel` / `applySceneModelOverrides` 消费。

### 10.2 关联内容（`lib/contentRefs.ts`）

- `components/ContentRefPicker.tsx`：关联选择器，设定 / 模板 / 大纲 / 章节分页；设定、大纲按分类加小标题分组，卡片只显示标题（不重复分类）。设定分页里单文档卡片（`view='document'`，作品 / 世界观 …）合并为一个「文档」分组，卡片带所属分类名小标签。候选数据来自 `listContentRefCandidates`，`CardCandidate` 含 `view`。
- `lib/refTone.ts`：`@tag` 四色（设定=粉 / 模板=绿 / 大纲=黄 / 章节=紫，避开主题 accent 蓝以免与 `@` 按钮混淆）。`AiTabScreen` 用 `listContentRefCandidates` 建立 `refKey → RefTone` 映射（卡片取当前分类 `placement`），历史与待发送 tag 均据此实时取色；未知 tone 回退 `textMuted`。
- 落库格式 `ContentRef`（card / template / chapter）；`chapter` 的 `id='current'` 是运行时本章哨兵。
- 能力默认关联 `CapabilitySource`（template.key / cards.key / chapter）在**建会话 / 存预设时**由 `resolveSources` 解析一次为 `ContentRef[]`；`cards` 取该分类全部卡片，可按 `filter(contentMd)` 过滤（如总纲只取 `角色类型：主角` 的主角卡，见 `lib/cardFilters.ts`）。
- `resolveContentRefs` 把 refs 解析为可注入块：卡片 → `分类 · 标题`、模板 → `模板 · 名称`、章节 → `当前章 · 标题`；缺失 / 空正文静默跳过；章节正文按 `CONTEXT_MAX_CHARS = 12000` 截断。

### 10.3 system 组装（`ai/contextBuilder.ts`）

```
assembleSystem({ prompt, related, protocol }):
  1. 正文（[[c:..]] / [[t:..]] → 名称）
  2. ## 关联内容  ← cards / chapters（每条 `### 标签 [卡片ID: id]` + 围栏正文）
  3. ## 骨架模板  ← templates（每条 `### 模板 · 名称` + 围栏正文）
  4. ## 输出要求  ← 由能力 output 决定的协议文本
```

- 围栏自动加长（比正文内最长反引号串多一），避免内容破坏结构。
- 卡片块在标题后附 `[卡片ID: …]`，模型可在回复中带 `id` 更新已有卡。
- 输出协议（`protocolForOutput`）：
  - `text` → `MODE_TEXT`（只输出纯文本）。
  - `cards` → `REPLY_SCHEMA + CARD_OUTPUT_RULES + MODE_CARDS`（强制卡片 JSON）。
  - `auto` → `REPLY_SCHEMA + CARD_OUTPUT_RULES + MODE_AUTO`（按需在 text / question / cards 间路由）。
- **路由唯一事实源**：`text / question / cards` 的判定规则只写在 `## 输出要求`（`protocolForOutput`）。能力提示词只表达各自的领域倾向（如生成器「默认出卡」），不重复路由细则。
- 正文协议文案集中在 `db/prompts.ts`。

### 10.4 会话运行时（`ai/conversationStore.ts`）

- 模块级 `runtimes` / `listeners`，跨 Tab 存活；`subscribe` 推送流式增量。
- `openSession(bookId, { capabilityKey?, presetId? })`：复用本书空会话（`turn_count = 0`），若绑定不同则先更新配置；无则新建。预设优先于能力。
- `openStageSession(db, bookId, capabilityKey, { forceNew? })`：导向阶段专用。取该能力在本节的**最新会话**（`findLatestByCapability`），无则新建；`forceNew` 强制新建。每个阶段因此绑定各自能力的会话，不再共用空会话。
- `setSessionPreset`：在首轮前把能力 / 预设重新装配进会话。已开始会话中切换能力 / 预设时，UI 先确认，再用 `openSession` 新建一个绑定该选择的会话并切过去（原会话保留）。
- `buildSetup`：预设 → 冻结其 `instruction / attachments / model`；能力 → `resolveSources` 解析默认关联并写 `config_json`。
- `send(session, input, refs?)`：
  1. 首轮：`assembleSystem(能力 prompt + config.instruction)` 冻结进 `system_snapshot`，并定标题；之后永久复用快照。
  2. 本轮 `@`：用传入 refs（缺省为首轮会话 attachments）解析并渲染 `turnRender`，冻结进 user 消息 `context_json`；后续轮仅靠历史。
  3. 组装 messages：system（若有）+ 历史（跳过 broken assistant 回复、把每轮 user 的 `turnRender` 重新附回该 user 消息）。
  4. 写 user 消息（含 `context_json`）→ 写空 assistant（`streaming`）→ 启动 SSE，每 120ms 批量 flush。
  5. 完成：按 `parseReply` 记录 `meta_json.type`、`turn_count+1`；非当前会话置 `unread=1`。
  6. 连接错误且无内容 → 退化 `chatOnce` 一次性读取。
- 模型解析（`resolveModelChoice` / `chooseModel`）优先级：
  - 厂商：会话 `ai_config_id` → 预设 / 能力 `configId` → 上次使用 → 第一个厂商。
  - 模型：会话 `model` → 覆盖 `model` → 上次使用（同厂商）→ 该厂商首个模型。
- 请求参数由 `applySceneModelOverrides` 叠加：覆盖 `temperature / top_p / thinking / reasoning_effort`；`max_tokens` 优先取内置模型上限（`modelLimits`），否则用覆盖值或厂商默认。

### 10.5 预设（`db/repos/presets.ts`）

- 按书自包含：`name / instruction / attachments_json / model_json`；保存时 `capability_key = 'chat'`（不绑定能力）。
- `model_json` 可含 `configId / model` 与高级参数 `temperature / top_p / thinking / reasoning_effort`（由共享 `ModelOverrideEditor` 编辑，含滑块与覆盖开关）。
- 入口：AI Tab「保存当前为预设」（把当前能力 prompt + 会话 instruction + 弹框提示词合并冻结为 `instruction`，并记录当前实际模型）、设置「预设与能力 → 预设」列表 / 编辑。
- 分类生成不再于分类行保存能力 / 预设；「AI 生成」直接按分类进入通用 `card` 能力（携带 `categoryId`），运行时由 `buildCardInstruction` 依分类名 / 模板 / 生成指引构造提示。

### 10.6 一次性动作

- **润色**（`ai/polishRuntime.ts`）：不进会话、不落库；`buildSystem(能力 prompt, 无关联, 文本协议)` + 选区 → 流式；结果仅存浮层 state；采纳时 `snapshotChapter('ai_adopt')` + 替换选区。
- **摘要**（`ai/summaryRuntime.ts`）：`summary` 能力 + `chapter:current` 运行时章节 → `chatOnce` 非流式；结果写 `chapters.summary / summary_at`。
- **灵感种子**（`ai/ideaSeedsRuntime.ts`）：空灵感会话下用 `IDEA_SEED_PROMPT` + `chatOnce` 生成若干「一句话故事」供点选。

### 10.7 统一回复协议（`lib/reply.ts`）

- 一条 assistant 回复解析为 `text / cards / question` 三型之一；纯文本无 JSON 也视为 `text`。
- 容错：去代码围栏、去 `<think>` 块、修复字符串内未转义双引号、扫描多个完整 JSON 对象（取最后一个「像回复」的，忽略截断尾部）。
- `question` 渲染为选项卡，回答转成下一句 user 消息；`splitStreamingContent` 在流式时区分「思考文本」与「JSON 已开始」；`isBrokenReply` 用于把截断的坏 JSON 从历史中剔除。

### 10.8 模型与上下文可视化

- `lib/modelLimits.ts`：内置模型的输出上限与上下文窗口（Agnes 512K / DeepSeek 1M）。
- `lib/tokenEstimate.ts`：粗略 token 估算（CJK ≈ 1 token/字，其余 ≈ 4 字符/token），仅用于 UI 上下文占用环（`components/ContextRing.tsx`），不参与请求逻辑。

### 10.9 模型请求（`lib/sse.ts` + `lib/aiRequest.ts`）

- `streamChat`：XHR 逐段解析 SSE，`[DONE]` 结束；首字 / 空闲超时、可中止、非流式端点退化；流末可从完整响应重建内容。
- 纯函数 `aiRequest.ts`：`endpointFor / modelsEndpointFor / headersFor / bodyFor / parseModelsResponse`，便于单测。
- `chatOnce`（非流式一次读全）、`listModels`（`GET /models`）、`testConnection`（先 `/models`，再退化为最小 `chatOnce`）。
- 厂商预设（`aiProviders.ts`）：DeepSeek / Agnes / 自定义；`base_url` 预填且可编辑，编辑旧配置按 `base_url` 反推厂商。`extra_json.body` 承载 `top_p / thinking / reasoning_effort`。

---

## 11. 反馈与动效

**禁止使用系统 `Alert.alert`**（白底浅色，与深色主题不符）。统一用：

| 场景 | 组件 | 说明 |
|---|---|---|
| 成功 / 信息 / 错误（单条） | `components/Toast` + `useToast()` | 顶部深色浮层，淡入 2.2s 自动消失，点击可关闭；一次一条。 |
| 二元确认 | `components/ConfirmDialog` | 固定 `取消 / 确定`，支持 `destructive` / `checkboxLabel`。 |
| 多选一 | `components/ChoiceDialog` / `ActionSheet` | `ChoiceDialog` 用于未保存离开等；`ActionSheet` 用于上下文菜单。 |
| 生成中 | `components/GeneratingIndicator` | 三点呼吸；卡片流式 / 纯文本 / 摘要分别带对应文案。 |

- `ToastProvider` 需在 `SafeAreaProvider` 之内（使用 `useSafeAreaInsets`）。

---

## 12. 性能与风险

| 项 | 措施 |
|---|---|
| 章节列表长 | `FlatList`；数据量触发瓶颈再考虑 FlashList |
| 正文编辑卡顿 | 单实例 `TextInput`；防抖落库 |
| Markdown 大文档 | 渲染结果 `useMemo` 缓存；超长内容提示拆分 |
| 关系图节点多 | 单层 `<G>`；节点过多提示切换卡片视图 |
| 快照膨胀 | 去重 + 保留 N 份 + 锁定不计 |
| 流式写库频率 | 120ms 批量 flush |
| 原生库兼容 | 关系图 / 拖拽 / SSE / 选中均需在真机验证，保留降级预案 |

---

## 13. 质量校验

```bash
npx tsc --noEmit
npm run lint
npm test
```

单测（纯函数）：`hash` / `wordcount` / `diff` / `refs` / `relations` / `graphLayout` / `mdInsert` / `cards` / `reply` / `contentRefs` / `capabilities` / `adoptCards` / `sse` 等，见 `__tests__/`。
