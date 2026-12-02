# 墨匣 Moxia · 技术方案

配套文档：`docs/PRODUCT.md`（需求与交互）、`docs/WIREFRAMES.md`（页面草图）

---

## 1. 环境与现状

| 项 | 值 |
|---|---|
| 工程 | `E:\react-native-app`（RN 0.88.1 / React 19.3 / 新架构 Fabric，已能真机运行） |
| JDK | 17（`E:\Java\jdk-17.0.21+9`） |
| Android SDK | `D:\Android\Sdk`，compileSdk 37 / minSdk 24 / targetSdk 36 |
| Gradle | 9.4.1（腾讯镜像）；Maven 走阿里云 `D:\gradle-home\init.gradle` |
| 现有依赖 | 仅 `react-native-safe-area-context`（模板自带） |
| 现有代码 | 单文件 `App.tsx` 示例页，需整体替换 |

构建与调试命令见 `DEVELOPMENT.md`。每次改原生依赖后必须重新 `npx react-native run-android`。

---

## 2. 依赖选型

### 2.1 新增（已核对 npm 版本）

| 包 | 版本 | 用途 | 风险 |
|---|---|---|---|
| `@op-engineering/op-sqlite` | 15.1.6 | 本地数据库（新架构支持） | 低；M0 首先验证 |
| `@react-navigation/native` | 7.5.2 | 导航容器 | 低 |
| `@react-navigation/native-stack` | 7.21.1 | 栈导航 | 低 |
| `@react-navigation/bottom-tabs` | 7.22.0 | 4 Tab | 低 |
| `react-native-screens` | 4.30.1 | 原生屏幕管理 | 中；与保活配置相关 |
| `react-native-gesture-handler` | 3.5.0 | 手势/GH 根容器/关系图拖动缩放 | 中；**v3 大版本**，需真机验证 |
| `react-native-reanimated` | 4.8.0 | 拖拽动画 | 中；**必须配 worklets** |
| `react-native-worklets` | 0.14.0 | reanimated 4 的必需对等依赖 | 中；babel 插件入口 |
| `react-native-reorderable-list` | 0.18.3 | 章节/卡片拖拽排序 | 中；peer 要求 reanimated ≥3.12 / GH ≥2.12 |
| `react-native-svg` | 15.16.1 | 关系图自绘（节点/边/箭头） | 中；also `react-native-marked` 的对等依赖 |
| `react-native-marked` | 8.3.4 | Markdown 渲染（预览态） | 中；纯 JS，但需确认 `##`/列表的样式可定制 |
| `react-native-sse` | 1.2.1 | OpenAI 兼容流式请求 | 低；纯 JS + XHR |
| `diff` | 5.2.0 | 字符级 diff（避开 v9 的 ESM 陷阱） | 低；锁定 CJS 主入口 |
| `react-native-share` | 12.3.1 | 导出走系统分享 | 低 |
| `@react-native-documents/picker` | 12.1.0 | 导入 JSON 选文件 | 低 |
| `react-native-file-access` | 4.0.4 | 读取导入文件 / 大文件导出 | 中；M0 验证新架构 |
| `react-native-safe-area-context` | 5.11.1 | 升级现有版本，避免与 screens 冲突 | 低 |

### 2.2 明确不引入

| 不装 | 原因 |
|---|---|
| `react-native-draggable-flatlist` | 2025-05 后停更，与 GH v3 组合未验证 |
| `@gorhom/bottom-sheet` | AI 已改为 Tab，切换会话弹层用 RN Modal 自绘即可 |
| `react-native-mmkv` / `AsyncStorage` | 单存储源（SQLite），避免双写不一致 |
| `@shopify/flash-list` | 首版用 `FlatList`，数据量触发瓶颈时再换 |
| `zustand` / Redux | 用 Context + repository + 模块级会话 store，够用 |
| `@10play/tentap-editor` / `react-native-webview` | 不做富文本所见即所得，用源码 + 预览切换 |
| `d3-force` / `d3-hierarchy` | 布局算法自己写 60 行即可，避免 ESM 与体积问题 |
| `react-native-fs` | 由 `react-native-file-access` 代替 |

### 2.3 安装命令（M0 执行）

```powershell
npm i @op-engineering/op-sqlite@15.1.6 `
  @react-navigation/native@7.5.2 @react-navigation/native-stack@7.21.1 @react-navigation/bottom-tabs@7.22.0 `
  react-native-screens@4.30.1 react-native-gesture-handler@3.5.0 `
  react-native-reanimated@4.8.0 react-native-worklets@0.14.0 `
  react-native-reorderable-list@0.18.3 react-native-svg@15.16.1 react-native-marked@8.3.4 `
  react-native-sse@1.2.1 diff@5.2.0 `
  react-native-share@12.3.1 @react-native-documents/picker@12.1.0 react-native-file-access@4.0.4 `
  react-native-safe-area-context@5.11.1
```

分批装：① 导航四件套 + screens + GH；② reanimated/worklets + reorderable-list + svg；③ 存储与其余（op-sqlite、marked、sse、diff、share、picker、file-access）。每批后跑一次 `run-android` 定位问题。

> `react-native-svg` 必须早于 `react-native-marked` 安装并构建，否则 marked 的图标/线条渲染会缺原生模块。

---

## 3. 工程改造（M0）

### 3.1 改名与包名

| 文件 | 改动 |
|---|---|
| `app.json` | `{"name":"Moxia","displayName":"墨匣"}`（`name` 必须 ASCII，AppRegistry 用） |
| `android/app/build.gradle` | `namespace "com.moxia.app"`、`applicationId "com.moxia.app"` |
| `android/app/src/main/java/com/testapp/` | 目录移到 `.../com/moxia/app/`，两个 Kotlin 文件改 `package com.moxia.app` |
| `MainActivity.kt` | `getMainComponentName() = "Moxia"` |
| `android/app/src/main/res/values/strings.xml` | `app_name` → `墨匣` |
| `package.json` | `name` 改 `moxia`（不影响打包） |

### 3.2 Babel

```js
// babel.config.js
module.exports = {
  presets: ['module:@react-native/babel-preset'],
  plugins: ['react-native-worklets/plugin'], // 必须是 plugins 最后一项
};
```

> reanimated 4 不再使用 `react-native-reanimated/plugin`。写错会导致启动即报 "Reanimated 4 requires worklets plugin"。

### 3.3 入口

```tsx
// index.js 不变，仍 import App from './App'
// App.tsx
GestureHandlerRootView > SafeAreaProvider > BootGate(初始化 DB) > NavigationContainer > RootNavigator
```

- `BootGate` 负责：打开数据库 → 执行迁移 → 写入种子数据（8 个预设分类、9 份架架模板 + 2 份输出模板、全局场景）→ 决定进书架还是工作台。
- 初始化失败要渲染错误页而不是白屏（含「重试」「清空数据」）。

### 3.4 Android 清单

- `MainActivity` 加 `android:windowSoftInputMode="adjustResize"`（键盘与编辑器布局）。
- 深色固定：`styles.xml` 用 `android:forceDarkAllowed=false`，避免系统反色干扰自绘深色。

---

## 4. 目录结构

```
App.tsx
src/
  nav/
    RootNavigator.tsx        书架 / 工作台 / 新建作品
    MainTabs.tsx             4 Tab（lazy:false, freezeOnBlur:false）
    TabIcons.tsx             Tab 图标（SVG）
    types.ts                 导航参数类型
  db/
    db.ts                    open() 单例、PRAGMA、迁移、预设版本清库
    migrations.ts            user_version 版本化迁移（权威 DDL）
    presets.ts               预设分类 / 模板 / 场景定义 + PRESET_VERSION
    seed.ts                  全局预设播种（模板 + 全局场景）
    createBook.ts            建书事务（复制分类/文档卡/生成器场景）
    sql.ts types.ts
    repos/                   books chapters categories items templates
                             relations scenes aiConfigs aiSessions versions settings
  lib/
    id.ts hash.ts wordcount.ts time.ts format.ts text.ts plaintext.ts
    refs.ts                  关联语法解析/序列化/重写（[[c:id|名]] / [[t:id|名]]）
    relations.ts             关系文本解析/序列化
    graphLayout.ts           环形/BFS 布局
    mdInsert.ts mdNormalize.ts
    cards.ts                 卡片 JSON 解析 + 正文清洗
    adoptCards.ts            卡片采纳落库 + 冲突策略
    messageMeta.ts           消息 meta_json 读取
    sceneModel.ts            场景级模型覆盖 + 模型选择
    aiProviders.ts aiRequest.ts sse.ts
    diff.ts
  theme/tokens.ts
  components/                通用 UI（Button/TextField/Toast/Popover/CascadePopover/Dialog…
                             MarkdownView/RefChip/RefPicker/RelationGraph…
                             MessageBubble/CardReply/DiffView…）
  features/
    shelf/       ShelfScreen.tsx BookFormScreen.tsx
    chapters/    ChapterListScreen.tsx ChapterEditorScreen.tsx
                 EditorAiBar.tsx PolishPopover.tsx
                 VersionListScreen.tsx VersionDiffScreen.tsx
    lore/        CategoryListScreen.tsx
                 ItemEditScreen.tsx CategoryEditScreen.tsx DocumentEditor.tsx
    templates/   TemplateListScreen.tsx TemplateEditScreen.tsx
    settings/    SettingsHomeScreen.tsx SettingsIcons.tsx
                 SceneListScreen.tsx SceneEditScreen.tsx
                 AiConfigListScreen.tsx AiConfigEditScreen.tsx
    ai/          AiTabScreen.tsx SessionSwitcherSheet.tsx
  ai/
    conversationStore.ts     模块级会话运行时（流式跨 Tab 存活）
    contextBuilder.ts        场景 → system 拼接
    polishRuntime.ts polishMessages.ts   润色一次性流式（不落会话）
    summaryRuntime.ts summaryMessages.ts 摘要一次性非流式
    sessionUtils.ts
```

---

## 5. 数据模型

### 5.1 数据库结构

> **字段语义、JSON 契约、预设 id 见 `DATA.md`；权威 DDL 见 `src/db/migrations.ts`。** 本节只讲结构与演进机制。

- **迁移**：`migrations[]` 索引 i 对应 `user_version` i+1（v1 建全集，v2–v8 增量 `ALTER`）。启动时循环执行并写回 `user_version`。
- **建表顺序（受 FK 约束）**：`books → chapters → chapter_snapshots → md_templates → ai_configs → scenes → lore_categories → lore_items → scene_templates → scene_cards → ai_sessions → ai_messages → app_settings`。
- **场景用途**：`scenes.role` 单字段（`polish/summary/card/idea`），入口/执行/输出模板全由其推导（`lib/sceneRole.ts`，对照见 `DATA.md` §6.7）。上下文输入另由 `scenes.context_json`（前置环境）声明（见 `DATA.md` 的 `scenes` 表「前置环境」小节）。分类拥有生成场景：`lore_categories.card_gen_scene_id`。
- **废弃保留（不读写）**：`scene_templates` / `scene_cards` 表（历史遗留，v8 已删除 scenes 上的死列 `output_kind`/`ai_config_id`/`switches`/`output_template_id`/`target_category_id`；v9 新增 `context_json`）。
- **开发期策略**：不写数据回填迁移；行结构变更递增 `PRESET_VERSION` 触发清库重播种（保留 `ai_configs`）。

### 5.2 预设数据（`seed.ts` / `presets.ts`）

> 预设内容（架架正文、分类/场景清单）以 `src/db/presets.ts` 为准；**标识与字段见 `DATA.md` §5**，本文不复制。

- **模板**：架架 9 份 + 输出模板 2 份，id 见 `DATA.md` §5。
- **分类**：8 个预设分类随建书复制到 `lore_categories`（`work/character/place/org/item/world/outline/event`）。
- **内置场景**：润色、生成摘要（全局）+ 人物/地点/组织/物品生成（本书）+ 灵感起书（全局）。
- **建书写入与冷启动播种的完整清单见 `DATA.md` §6。**
- 计数断言见 `__tests__/core.test.ts`（`SEED_EXPECTED`）。

### 5.3 JSON 字段

> 各 JSON 列的结构（`scene_model_json`、`extra_json`、`models_json`、`graph_layout_json`、`relations_text` 解析、`context_json`、`meta_json`、卡片载荷）统一维护在 **`DATA.md` §4**。

### 5.4 迁移策略

`PRAGMA user_version` 从 0 起；`migrations: ((db) => void)[]`，索引 i 对应版本 i+1。启动时循环执行并写回 `user_version`。v1 建全表，v2–v7 增量 `ALTER`（详见 `src/db/migrations.ts`）。`SCHEMA_VERSION` 与 DB 版本分开维护，供导入/导出校验。

- **不做数据回填**：开发期行结构变化时直接递增 `PRESET_VERSION` 清库重播种（保留 `ai_configs`，见 §6.1）。

---

## 6. 数据访问与状态

### 6.1 db.ts

```ts
let dbPromise: Promise<DB> | null = null;
export function getDb() {
  dbPromise ??= (async () => {
    const db = open({ name: 'moxia.sqlite', location: 'default' });
    await db.execute('PRAGMA journal_mode = WAL');
    await db.execute('PRAGMA foreign_keys = ON');
    await migrate(db);
    await seed(db);
    return db;
  })();
  return dbPromise;
}
```

- 写入走 `db.transaction`（op-sqlite 同步事务 API），保证「采纳 + 建快照」「建书蓝图」原子性。
- SQL 集中在 `repos/*`，界面层不拼 SQL。
- 关联/关系的解析在 `lib/`，repos 只存字符串。

### 6.2 状态分层

| 层 | 方式 | 内容 |
|---|---|---|
| 持久数据 | repos + `useFocusEffect` | 列表页每次聚焦重查 |
| 编辑器 | 组件 state + 2s 防抖 | 章节正文、标题、光标 |
| 卡片编辑 | 组件 state + 手动保存 | `content_md`（Markdown 不适合每次击键落库） |
| AI 会话运行时 | 模块级 store + 订阅 | 流式增量、中止标记、未读计数 |
| 全局 | Context | `currentBookId`、settings |

> 卡片正文采用**手动保存**（顶栏「保存」+ 返回时询问），与章节的自动保存区分开：章节是连续写作，卡片是短文本编辑。

### 6.3 导航与保活

```tsx
<Tab.Navigator
  screenOptions={{
    lazy: false,
    freezeOnBlur: false,
    headerShown: false,
    tabBarHideOnKeyboard: true,
  }}
>
```

- 每个 Tab 内是独立 `createNativeStackNavigator`，切 Tab 不 reset。
- 切作品时用 `key={bookId}` 重新挂载 Tab 容器 → 「切书重置」。
- `react-native-screens` 默认保留 React 状态；若真机丢失，加 `detachInactiveScreens={false}`。
- **底部 Tab 栏按层级显隐**（M6 追加）：仅在各 Tab 的一级页显示，进入更深页面隐藏。用 `getFocusedRouteNameFromRoute(route)` 判断，命中一级页名单则保持默认样式，否则 `tabBarStyle: { display: 'none' }`。
  - 一级页：章节 `ChapterList`（页内三 Tab：章节/大纲/事件）；设定 `CategoryList`；AI `AiHome`；设置 `SettingsHome`。
  - 同 Tab 再点回到栈首由 `native-stack` 内建 `tabPress → popToTop` 提供；设定 Tab 的栈首即分类列表，从其它 Tab 切回保留栈状态。
  - 隐藏 Tab 栏的页面须自行补 `insets.bottom` 以防内容贴系统手势条。

---

## 7. 编辑器与自动保存（章节）

```
onChangeText
  → setText + 本地字数
  → debounce 2s → chaptersRepo.updateContent(id, text, wordCount)
onBlur / 返回 / AppState 退后台
  → flush 立即写库
  → 若 hash 与最近一次 session 快照不同 且 距其上份 ≥5min → 建 session 快照
```

- 字数：`text.replace(/\s/g, '').length`。
- 长文：单实例 `TextInput`；超过 5 万字提示拆章。
- 章节正文不渲染 Markdown、不解析关联，保持纯文本（避免输入法/性能问题）。

---

## 8. 快照引擎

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

async function prune(chapterId, n) {
  await db.execute(
    `DELETE FROM chapter_snapshots
      WHERE chapter_id = ?
        AND locked = 0
        AND id NOT IN (
          SELECT id FROM chapter_snapshots
           WHERE chapter_id = ? AND locked = 0
           ORDER BY created_at DESC LIMIT ?
        )`,
    [chapterId, chapterId, n],
  );
}
```

触发点：`ai_adopt` / `rollback` / `import` / `session` / `manual`，实现位置见 PRODUCT §6。

回滚：`snapshotChapter('rollback')` → 写入选中快照正文 → 若正在编辑该章则刷新编辑器。

---

## 9. 设定、Markdown 与关联

### 9.1 关联语法解析（`lib/refs.ts`）

```ts
const REF_RE = /\[\[c:([A-Za-z0-9_-]{4,32})\|([^\]\n]{0,120})\]\]/g;

export function findRefs(md: string): { id: string; name: string; start: number; end: number }[];
export function insertRef(md: string, offset: number, id: string, name: string): string;
export function removeRef(md: string, start: number, end: number): string;
export function rewriteName(md: string, id: string, newName: string): string;
export function demoteRefs(md: string, id: string, fallbackName: string): { md: string; count: number };
```

- 渲染前用 `buildRefTokenMap(md)` 一次扫描，得到 id → 名称，再从库取最新名称替换显示。
- `demoteRefs`：把 `[[c:id|名]]` 换成纯文本名，用于卡片删除。
- 序列化对名称中的 `|` `]` 做转义（`\|` `\]`），渲染时还原。

### 9.2 Markdown 渲染（`components/MarkdownView.tsx`）

- 基于 `react-native-marked`，自定义 renderer：
  - `codespan` / `text` 后处理：将 `[[c:...]]` 替换为 `<RefChip id name onPress onRemove />`
  - `heading2`/`heading3`、`list`、`blockquote`、`hr`、`strong`、`em` 的深色样式
  - 表格（GFM）在深色主题下带边框与单元格内边距，可横向滚动
- 两个导出共用一条渲染管线（`useMarkdownElements`），保证行为一致：
  - `MarkdownView`：`ScrollView` + 渲染结果（卡片/文档/模板编辑预览、引用弹层）
  - `MarkdownBlock`：`View` + 渲染结果（聊天气泡内，避免列表嵌套滚动）
- 预处理步骤（渲染前执行）：
  1. `resolveRefNames(md, itemMap)` → 用最新标题替换语法中的显示名
  2. `maskRefs(md)` → 把关联语法临时替换为占位符（如 `\u0000REF0\u0000`），避免 Markdown 解析器把 `[[...]]` 当链接
  3. 渲染时把占位符换回 chip 组件
- 不支持的语法（图片、HTML）在源码态给出黄色提示条，不影响保存。

> 为什么用占位符：`[[c:id|名]]` 里含 `|`，会被部分解析器当成表格分隔符。占位符方案比改 renderer 的 inline tokenizer 更稳。

### 9.3 关联 chip 交互

- 预览态 chip：`[李长风 ✕]`（圆角、主题蓝底）。
- 点 chip（非 ✕）→ `RefPopover`：底部/锚点 popover，读取卡片 `content_md` 用 `MarkdownView` 渲染，底部「打开编辑」。
- 点 ✕ → 确认后 `removeRef` 去掉源码段，切换回源码态可看到已删。
- 预览态是只读的（不提供输入）；所有编辑在源码态完成。

### 9.4 卡片编辑保存事务

```ts
async function saveItem(draft) {
  await db.transaction(async tx => {
    const old = await items.get(tx, draft.id);
    await items.update(tx, draft);
    if (old.title !== draft.title) {
      const cats = await categories.ofItem(tx, draft.id);
      for (const c of cats) {
        const { text, count } = rewriteRelationName(c.relations_text, old.title, draft.title);
        if (count) await categories.setRelations(tx, c.id, text);
      }
      await rewriteRefsInCategoryBodies(tx, draft.bookId, draft.id, draft.title);
      // 可选：也重写其它卡片正文中引用该卡片的显示名
    }
  });
}
```

- 关系文本按「名称」匹配，改名必须整串替换（只替换关系行中的参与方，不误伤描述）。
- 正文引用按 id 匹配，改名后渲染自动跟随；同时把源码里的显示名一并更新，保证导出可读。

### 9.5 关系解析与序列化（`lib/relations.ts`）

```ts
const LINE_RE = /^\s*([^->|\n]+?)\s*(->|-)\s*([^>|\n]+?)\s*(?:\|\s*(.*))?$/;
// 组1=from, 组2=方向, 组3=to, 组4=描述

export function parseRelations(text: string): { relations: Relation[]; errors: { line: number; raw: string; reason: string }[] };
export function serializeRelations(list: Relation[]): string;
export function rewriteRelationName(text: string, oldName: string, newName: string): { text: string; count: number };
export function relationsOfItem(list: Relation[], title: string): { dir: 'out' | 'in' | 'both'; other: string; desc: string }[];
```

- 解析失败的行原样保留并在行编辑器里标红，绝不静默丢弃。
- 卡片编辑页「只读关系区」用 `relationsOfItem` 生成（`→` 出边、`←` 入边、`—` 双向）。
- 保存关系时只做文本重写，不做结构化双写（单一数据源）。

### 9.6 关系图（`components/RelationGraph.tsx`）

- **渲染**：`react-native-svg` 的 `<Svg><G transform="translate/scale"><Rect/><Text/><Path markerEnd/></G></Svg>`。
  - 节点：圆角矩形 + 标题文本（截断 8 字，加省略号）。
  - 边：`<Path>` 二次贝塞尔或直线；单向加 `markerEnd` 箭头；双向不加；描述文本置于边中点。
  - 节点尺寸固定（约 96×40），按文字长度预留。
- **手势**：外层 `GestureDetector` 组合
  - `Gesture.Pan()` 在节点上 → 拖动该节点（更新本地坐标 → 松手写 `graph_layout_json`）
  - `Gesture.Pan()` 在空白 → 平移画布；`Gesture.Pinch()` → 缩放（0.5~2.0）
  - `Gesture.Tap()` 在节点 → 打开 `RefPopover`；双击空白 → 新建卡片
  - 手势冲突用 `.simultaneousWithExternalGesture` / `.block` 组合，参考 GH v3 的 `Gesture.Race` / `Gesture.Exclusive`
- **布局**（`lib/graphLayout.ts`）
  - `ring(nodes)`：按角度均分，半径随节点数调整。
  - `bfsLayers(nodes, edges)`：仅用 `dir='forward'` 的边构建有向图，从入度为 0 的节点出发分层，孤岛归入最后一层。
  - 预设：人物 / 地点用 `ring`，组织用 `bfsLayers`。
  - `edgePath(a, b, dir)`：计算起止点（矩形边界交点）与弯折。
- **位置持久化**：拖动结束 `graph_layout_json[itemId] = {x,y}`，整串写回分类行（防抖 300ms）。
- 节点不存在但关系文本里出现的名称：跳过渲染，顶部给一条「N 条关系指向不存在的卡片」提示，点开可一键清理。

### 9.7 Markdown 模板应用

**两类模板**

| kind | 绑定方 | 用途 | 注入方式 |
|---|---|---|---|
| `skeleton` | 分类（`lore_categories.card_template_id`，单份） | 新建卡片时预填正文 | 取模板正文作为 `content_md` 初值 |
| `skeleton` | 场景（提示词内 `[[t:id\|名]]`，可多份） | AI 生成时约束正文结构 | 拼进 system 的 `## 关联内容`（条目 `### 模板 · 名称` + 代码块） |
| `output` | 场景**按 role 推导**（不存字段）：`polish/summary`→纯文本，`card/idea`→卡片 | 决定 `## 输出要求` 段与卡片解析 | App 固定加 `## 输出要求` 标题 + 模板正文 |

> 分类预填模板与场景架架仍是**两条独立链路**：前者决定新卡片初始正文（在分类编辑页绑定），后者只服务 AI 生成（提示词 `@`）。M7.5 起**不再使用 `scene_templates` 表**。

```ts
// 新建卡片：直接取分类身上 card_template_id 指向的架架正文
function initialContentFor(category: lore_categories, template: md_templates | null): string {
  return (template?.content ?? '').trim();
}
```

- 新建卡片时取 `lore_categories.card_template_id` → `md_templates.content` 预填 `content_md`；未绑定则为空（见 `repos/items.ts#prefillTemplateForCategory`）。
- 模板管理页纯源码编辑（带 Markdown 工具栏，无 `@`），保存前只做「不支持语法」提示，不阻断。
- 模板管理页按「架架 / 提示词 / 输出要求」三个 Tab 分组；输出要求 Tab 即场景「输出类型」下拉的来源。

### 9.8 Markdown 工具栏（`lib/mdInsert.ts`）

所有 Markdown 输入区（卡片正文、模板编辑、场景系统提示词）共用一条工具栏，仅作用于当前聚焦输入框、仅源码态显示。

```ts
type Sel = { start: number; end: number };
type Result = { text: string; selection: Sel };

function lineStartOf(text: string, index: number): number;
function lineRangeOf(text: string, sel: Sel): { first: number; last: number };   // 选区覆盖的行范围

function toggleHeading(text: string, sel: Sel, level: 2 | 3): Result;
function toggleUnordered(text: string, sel: Sel): Result;
function toggleOrdered(text: string, sel: Sel): Result;      // 多行按 1..n 编号
function insertRef(text: string, sel: Sel, id: string, name: string): Result;  // [[c:id|name]]
```

**标题智能切换（`##` / `###`）**

对目标行的行首判定：
1. 无前缀 → 加 `## ` / `### `
2. 已是同级（`##` 目标为 `## `；`###` 目标为 `### `）→ 去掉
3. 现为 `### `、目标 `##` → 替换为 `## `
4. 现为 `## `、目标 `###` → 替换为 `### `

（按上面顺序判定，3/4 就是跨级替换。实现上先剥离行首已有 `#{2,3} `，再按目标写入或省略。）

**列表切换（`-` / `1.`）**

- 目标行已有同种前缀 → 去掉；已有异种列表前缀 → 先剥离再加目标前缀。
- 多行选区：逐行处理；`1.` 按行序编号 `1. 2. 3.`。

**选区与光标**

- 无选区（`start===end`）：对包含该索引的整行做行首操作。
- 有选区：对选区覆盖的所有行逐行处理，并保持选区覆盖范围。
- 光标在行中间时点行首按钮：符号插到行首，光标相对偏移不变（等价于把插入点前的字符数补回去）。

**`@` 插入关联 / 模板片段插入**

```ts
function insertRef(text, sel, id, name) {
  const token = `[[c:${id}|${escapeName(name)}]]`;
  return {
    text: text.slice(0, sel.start) + token + text.slice(sel.end),
    selection: { start: sel.start + token.length, end: sel.start + token.length },
  };
}

function insertSnippet(text, sel, snippet) {
  const next = text.slice(0, sel.start) + snippet + text.slice(sel.end);
  return { text: next, selection: { start: sel.start + snippet.length, end: sel.start + snippet.length } };
}
```

- 打开 `RefPicker` 前记录当前选区；选择器关闭后按记录的选区插入（避免键盘弹回导致选区丢失）。
- 名称中的 `|` `]` 转义（`\|` `\]`），渲染时还原。

**RN 侧接线**

- `TextInput` 受控 `selection` + `onSelectionChange` 记录光标。
- 插入后 `requestAnimationFrame` 再 `setSelection`，避免 Android 键盘抖动/光标跳回。
- 点工具栏按钮时不让 `TextInput` 失焦（`Pressable` + `keyboardShouldPersistTaps`）。
- 工具栏放在输入区下方、随键盘上浮（`KeyboardAvoidingView` / `adjustResize`）。

---

## 10. 关系与关联的性能与一致性

| 场景 | 处理 |
|---|---|
| 卡片列表加载 | 一次查 `lore_items`（按 `category_id`），不 join 关系文本 |
| 关系视图打开 | 一次查分类行 + 该分类全部卡片标题（构造 name→id 映射） |
| 关联渲染 | 卡片编辑页打开时一次性查询被引用卡片（`findRefs` 的 id 集合 → `IN (...)`），避免逐 chip 查询 |
| 引用完整性 | 无数据库外键（正文是文本），靠删除流程扫描维护 |
| 删除卡片 | `demoteRefs` 扫该书的 `lore_items.content_md` + `md_templates`（不扫章节），批量 UPDATE 在同一事务 |
| 分类删除 | 级联删卡片（FK）→ 关系文本随分类行删除 |

> 扫描范围：单本书的卡片正文通常 < 2MB，`LIKE '%[[c:<id>|%'` 先粗筛再用正则替换，足够快。

---

## 11. AI 子系统

### 11.1 SSE 客户端（`lib/sse.ts`）

```ts
export function streamChat({ config, messages, signal, onDelta, onDone, onError }) {
  const es = new EventSource(`${config.base_url.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.api_key}`,
      ...extraHeaders(config.extra_json),
    },
    body: JSON.stringify({
      // 厂商差异参数（top_p / thinking / reasoning_effort）来自 extra_json.body，
      // 先铺开，核心字段随后覆盖，保证 model/stream/messages 不被覆盖
      ...extraBody(config.extra_json),
      model: config.model, stream: true,
      temperature: config.temperature, max_tokens: config.max_tokens, messages,
    }),
    pollingInterval: 0,
    timeout: 0,
  });
  es.addEventListener('message', e => {
    if (e.data === '[DONE]') return onDone();
    try {
      const delta = JSON.parse(e.data)?.choices?.[0]?.delta?.content;
      if (delta) onDelta(delta);
    } catch { /* 忽略心跳 */ }
  });
  es.addEventListener('error', onError);
  return () => es.close();
}
```

- 首字超时 30s、空闲超时 60s（自行定时器）。
- 中止 → `close()` + assistant 消息标 `aborted`；「继续」追加 user 指令沿同一 assistant 消息续写。
- 「换一组」用同一 `context_json` 重发，原地覆盖 assistant 消息。
- 不支持流式的端点：首包非 `data:` 结构时退化为一次性读取。
- 纯函数拆到 `lib/aiRequest.ts`（`endpointFor / headersFor / bodyFor / parseModelsResponse`），SSE 运行时留在 `lib/sse.ts`，便于单测且测试不引入 `react-native-sse`。
- `listModels(config)`：`GET ${base_url}/models` → `data[].id`（或 `name`）去重，供配置页「刷新模型列表」。
- `testConnection(config)`：先 `GET /models`，非 2xx 再发一条 `ping` 的 `chatOnce`，任一成功即视为连通。

**厂商预设（`lib/aiProviders.ts`）**

| key | 名称 | Base URL（预填，可编辑） | 预设模型 | 思考参数 |
|---|---|---|---|---|
| `deepseek` | DeepSeek | `https://api.deepseek.com` | `deepseek-flash` / `deepseek-v4-pro` | `thinking` + `reasoning_effort` |
| `agnes` | Agnes | `https://api.agnes-ai.cn/v1` | `agnes-3.0-flash` | — |
| `custom` | 自定义 | 手填 | —（手填 / 拉取） | — |

- 选预设厂商 → Base URL 预填该厂商地址但**仍显示且可编辑**；「自定义」可编辑 Base URL 并填写厂商名称。编辑旧配置按 `base_url` 反推厂商，推不出→自定义。
- **一行 = 一个厂商**（一厂商一条）；厂商名：预设取预设名，自定义取用户填写的名称；模型存 `models_json` 数组，`model` 恒为 `models[0]`。
- 模型列表由用户维护（纯增删，首个即主模型），可「从接口拉取」`GET /models` 合并；不再有自定义模型候选下拉，也没有「默认/星标」。
- 思考强度三档 `low / high / max`；关闭思考时不发 `reasoning_effort`，仅发 `thinking.type='disabled'`。
- 温度 / max_tokens / top_p / 思考均**厂商级共享**，对所有模型生效。
- `extra_json` 写入采用**合并**，保留历史 `headers` 与未知 body 字段；`{}` 旧配置按无处理。

### 11.2 提示词拼接（`ai/contextBuilder.ts`）

> M7.5 起拼装模型改为「提示词正文 + `## 前置环境`（由 `context_json` 推导）+ `## 关联内容`（由 `@` 推导）+ `## 输出要求`（按 role 推导的输出模板）」。`role` / legacy `scene_templates` / `scene_cards` 均**不直接参与**拼装（role 只决定用哪份输出模板；上下文改由 `context_json` 声明）。

**默认对话（`scene_id IS NULL`）**

```
system = 无（messages 里不含 system 角色，只有 user / assistant 历史）
```

**关联语法**：见 §9.1（`[[c:..]]` 卡片 / `[[t:..]]` 架架，仅架架可被 `@`）。发给 AI 时 `[[...]]` **只留名称**，不展开正文。

**通用拼装算法**

```
assembleSystem(scene):
  scene 为空 → null

  ① 正文 = system_prompt，其中 [[c:..]] / [[t:..]] → 名称

  ② 前置环境（由 scene.context_json 经 lib/sceneContexts.resolveContextBlocks 解析；
     拿不到就跳过：无当前章 / 分类不存在 / 卡片属于别的书 / 正文为空）：
     ## 前置环境

     ### 当前章 · <章节标题>        ← key='chapter'，正文按 12000 字符截断
     ```
     <章节正文>
     ```

     ### <文档分类名>               ← key=文档分类 id（作品/世界观/自定义 document）
     ```
     <该分类唯一文档卡正文>
     ```

  ③ 收集正文中的关联（首次出现顺序、去重，卡片与模板混合排序）
     → 卡片 refs、模板 refs

  ④ 有任一关联时追加（条目按正文首次出现顺序，一条一块）：
     ## 关联内容

     ### <分类名> · <卡片标题>
     ```
     <卡片正文（refs 已转纯名）>
     ```

     ### 模板 · <模板名>
     ```
     <模板内容>
     ```

  ⑤ 输出模板内容非空时追加（模板由 role 推导）：
     ## 输出要求
     <按 role 选出的输出模板正文>

  ⑤ 段间空行分隔
```

- 每条关联只有**一个** `###` 标签：卡片为 `分类 · 标题`，模板为 `模板 · 名称`。
- 正文放在反引号代码块里（自动加长围栏，正文含 ``` 也不会破坏结构）。
- 重复 `@` 同一项只输出一次；已删除的卡片/模板跳过。
- 原有「关系文本自动附带（`selectRelations`）」**取消**——需要关系上下文就 `@` 相关卡片（关系仍可体现在卡片正文里）。
- `role` 不改变拼装算法：润色、摘要、卡片生成都是同一套算法，差异只来自各自的提示词、前置环境与（由 role 选出的）输出模板。输出模板与卡片解析见 §11.4。
- **前置环境由 `scene.context_json` 驱动**：`buildSystem(db, sceneId, runtime)` 读场景配置 → `resolveContextBlocks` 解析（`chapter` 来自运行时的当前章；文档分类 id 按当前书查唯一文档卡）→ 缺失项静默跳过。这样摘要等场景不再把章节硬塞进 user 消息；没有 runtime 的入口（如 AI Tab）会自动省略 `chapter`。

**预算与冻结**

- 首条消息时把拼好的 system 全量写入 `ai_sessions.system_snapshot`（默认对话为 NULL），之后每轮复用快照。
- 每轮把 `context_json`（含 `model`、`systemChars`）记在 user 消息上。
- 已冻结会话不受后续修改场景提示词/输出模板影响；要换只能新建会话。
### 11.3 会话运行时（`ai/conversationStore.ts`）

```ts
type Runtime = { sessionId: string; streaming: boolean; abort: (() => void) | null; draftMessageId: string | null };
const runtimes = new Map<string, Runtime>();   // 模块级，跨 Tab 存活

async function openSession(bookId: string): Promise<Session> {
  const empty = await sessions.findEmpty(bookId);   // turn_count = 0，保留其 scene_id
  if (empty) return empty;
  return sessions.create({ bookId, sceneId: null, title: '未命名会话' });
}

async function send(session, input) {
  if (session.turn_count === 0) {
    const system = session.scene_id ? buildSystem(session.scene_id) : null;
    await sessions.setSnapshot(session.id, system);        // 冻结
    await sessions.setTitle(session.id, makeTitle(session, input));  // 定名
  }
  const system = session.system_snapshot;                 // 之后永久用快照
  // ... 写 user 消息（含 context_json）、assistant streaming、启动 SSE
}
```

- 发送：写 user 消息（含 `context_json`）→ 写空 assistant 消息（`streaming`）→ 启动 SSE → 每 120ms 批量 flush 增量。
- 完成：`done` + `last_message_at` + `turn_count+1`；若当前不是 AI Tab 或不是当前会话 → `unread=1`。
- 失败：`error` + `meta_json.error`，保留部分内容。
- 进入 AI Tab 且打开该会话 → `unread=0`。
- 空会话不入会话切换列表（查询加 `turn_count > 0`）。

### 11.4 结构化输出协议

`## 输出要求` 段的内容来自**按 role 推导的输出模板**（`md_templates.kind='output'`，场景不再存字段），用户可在模板页编辑。固定 2 份：

- **卡片** `preset_tpl_output_cards`：约束模型只输出 `{"items":[{"categoryName","title","contentMd"}]}`（正文解析见 `lib/cards.ts`）。用于 role `card`/`idea`。
- **纯文本** `preset_tpl_output_text`：只输出正文。用于 role `polish`/`summary`。

> 模板正文以 `src/db/presets.ts` 为准（本文不复制，避免漂移）。拼接时 App **固定加 `## 输出要求` 标题**，内容取模板正文，为空则整段省略。**是否按卡片解析由 role 的 outputKind 决定（card/idea = 卡片），不看文案**（用户可改措辞而不影响解析）。模板页**不允许新建/删除**输出模板。

AI 返回：

```json
{
  "items": [
    { "categoryName": "人物", "title": "李长风", "contentMd": "## 基础\n- 身份：…" },
    { "categoryName": "地点", "title": "落雁城", "contentMd": "## 概览\n…" }
  ]
}
```

- 跨分类同批返回，只有 `items` 的卡片集合（含 `作品`/`世界观` 文档型卡片、`大纲`/`事件`）。
- `categoryName` 是**分类名称**（AI 拿不到真实 id）：落库时按名称查到本书分类的真实 id。
- 若解析失败用 `JSON.parse`，失败则截取首个 `{` 到最后一个 `}`，再失败退化为纯文本展示 + 「手动复制」。

**卡片渲染与归属**

- `cards` 回复渲染为卡片列表（标题 + 折叠正文），点卡片展开（`MarkdownView`）。
- **卡片头部 = 分类图标 + 标题**（不显示分类名文字）；标题由模板约束为纯名称。
- **归属解析**（`lib/adoptCards.resolveCardCategory`，仅按名称）：
  1. 卡片 `categoryName` 与本书分类 `name` 匹配（trim + 忽略大小写）——与「灵感起书」同构；
  2. 匹配不到 → 返回 `null`，UI 显示可点的「选择分类」，用户选中后**仅本次**生效。
  > 场景不再携带 `target_category_id`；生成器提示词已固定写出 `categoryName`（人物/地点/组织/物品），依赖它命中。
- 采纳：逐张或全选 → 新建 `lore_items`；卡片型分类同名提示「覆盖 / 另存为新卡片 / 跳过」。
- 文档型分类（作品/世界观）：采纳即**整张覆盖**该分类唯一卡片（标题 + 正文）。
- **作品卡与书名解耦**：改作品卡标题不再同步 `books.title`（书名只在书架重命名时改）。
### 11.5 场景与内置场景（M7.5 后）

> 内置场景清单、`role` 取值与入口/执行/输出对照见 `DATA.md` §6.7；上下文输入见 `DATA.md` 的 `scenes` 表「前置环境」小节。本节只讲机制。

- **单字段 `role`**：`polish/summary/card/idea`，入口/执行/输出模板/卡片解析全由它推导（`lib/sceneRole.ts`）。
- **全局 vs 本书**：润色/摘要/灵感起书为全局（`book_id IS NULL`），建书不复制；人物/地点/组织/物品生成为本书场景，建书时各复制一份并把自身写回分类 `card_gen_scene_id`。
- **分类拥有生成器**：分类用 `card_gen_scene_id` 指向一个 role=`card` 的场景；分类页「＋→AI 生成」按它预选场景。场景由 `card` 改回 `polish` 时清空引用它的分类绑定。
- **自定义场景可新建**：默认 role=`polish`（进章节 AI 行）；可在场景编辑页改用途为「菜单动作」或「卡片生成」。内置不可删，名称/归属/role 只读，**系统提示词、模型与前置环境（`context_json`）可编辑**。
- 上下文改为提示词内 `@` 关联 + 场景「前置环境」（`context_json`：当前章 / 文档分类），不再用 `scene_templates` / `scene_cards`。

**场景管理 UI**：`SceneListScreen`（按 role 分组宫格，无「配置」Tab）/ `SceneEditScreen`（基础信息含「用途」和「前置环境」勾选 + 系统提示词），预览复用 `buildSystem`（预览不含前置环境）；UI 细节见 WIREFRAMES §25，行为见 PRODUCT §5.12。

**首条消息 = 锁定 + 冻结**：`openSession()` 复用空会话（保留 `scene_id`）或新建；首条消息时 `buildSystem(scene_id)` 拼好 system 写入 `system_snapshot` 并定标题，此后每轮只读快照（改场景/模板不影响进行中会话）。`scene_id IS NULL` 则不发送 system。模型可中途切换（`scene_model_json.configId` 或会话级），不影响快照。

### 11.6 采纳

| 锚点 | 采纳动作 |
|---|---|
| 章节（润色） | `PolishPopover` 内点「采纳」→ `snapshotChapter('ai_adopt')` → 用生成文本替换选区 → 关闭浮层（不落会话、不走差异视图） |
| 卡片（卡片生成/灵感起书） | `cards` 回复逐张/全选 → 新建 `lore_items`；同名提示覆盖/另存/跳过；保存走 9.4 事务（含改名同步） |
| 全文章节（快照对比） | 见 §11.7，`DiffScreen` 只读对比，整章回滚 |

> `DiffScreen` v1 仅用于**快照对比**（无勾选、仅整章回滚）；AI 润色采纳不经差异视图。

### 11.7 差异视图（快照对比）

> v1 中差异视图**仅用于快照对比**：单栏内联呈现、只读、无勾选，底部只有「回滚到此版本」。AI 润色采纳不经此视图（见 §11.6 / §11.8）。下面的块结构与 `applyDiff` 先保留，供后续「逐块采纳」扩展。

**数据结构（`lib/diff.ts`）**

```ts
type Range = [number, number];               // 字符区间 [start, end)

type ChangeBlock = {
  id: string;                                // `${index}-${hash(old+new)}`
  oldLines: string[];                        // 空数组 = 纯新增
  newLines: string[];                        // 空数组 = 纯删除
  inline: { old: Range[]; new: Range[] };    // 行内红删 / 绿增区间（按行索引分组）
};

type Segment =
  | { kind: 'equal'; lines: string[] }
  | { kind: 'collapsed'; count: number; lines: string[] }   // 折叠 > 3 段的未变内容
  | { kind: 'change'; block: ChangeBlock };

buildDiff(oldText: string, newText: string): Segment[]
applyDiff(segments: Segment[], appliedIds: Set<string> | 'all'): string
```

**构建算法（四步）**

1. `diffLines(oldText, newText)` 按段落切分（**以 `\n` 切分，保留空行**，不做 trim）。
2. 相邻的 `removed` 与 `added` 片段合并为同一个 `ChangeBlock`；连续的纯 `added` 也是块（`oldLines=[]`），连续的纯 `removed` 同样是块（`newLines=[]`）。
3. 块内**按序配对**：第 i 条 `oldLines` 与第 i 条 `newLines` 用 `diffChars` 求行内区间，写入 `inline.old[i]` / `inline.new[i]`；多出的行整行标色（旧行标红、新行标绿）。
4. 连续的 `equal` 段：
   - `length <= 3` → 输出 `equal`；
   - `length > 3` → 拆成「首 1 行 `equal` + `collapsed(count = length - 2)` + 末 1 行 `equal`」，折叠行点击展开后原地替换为 `equal`（展开状态存组件 state，不重构 `Segment[]`）。

`id` 用 `index + hash(old+new)` 生成，哈希前 8 位，保证同一对文本重复构建时 id 稳定。

**应用算法**

```ts
function applyDiff(segments, applied) {
  const out: string[] = [];
  for (const seg of segments) {
    if (seg.kind === 'equal') out.push(...seg.lines);
    else if (seg.kind === 'collapsed') { /* 折叠的未变内容永远保留 */ out.push(...seg.lines); }
    else {
      const chosen = applied === 'all' || applied.has(seg.block.id) ? seg.block.newLines : seg.block.oldLines;
      out.push(...chosen);
    }
  }
  return out.join('\n');
}
```

- 只应用部分块时，未勾选的块用 `oldLines` 还原（所以重建后的文本 = 原文中被选中的块替换为新内容，其余保持原样）。
- 应用前必须把编辑器里未落库的内容 flush，并以库中正文作为 `oldText`。

**渲染（组件职责）**

| 组件 | 职责 |
|---|---|
| `components/DiffView.tsx` | 遍历 `Segment[]`：`equal` 正常色；`collapsed` 渲染「…… N 段未变更 …… ▸ 展开」；`change` 交给 `DiffBlock`。顶部可选「仅变更」开关（隐藏所有 `equal`/`collapsed`）。 |
| `components/DiffBlock.tsx` | 旧段（红底 + 删除线 + 行内深红）+ 新段（绿底 + 行内深绿）。v1 无勾选框/应用按钮（只读）。 |
| `features/chapters/VersionDiffScreen.tsx` | 版本对比：复用 `DiffView`，底部单按钮「回滚到此版本」（回滚前自动快照）。 |

**回滚写入序列（快照对比）**

```
snapshotChapter(chapterId, 'rollback')   // 先存当前正文
chapters.updateContent(chapterId, snapshot.content, snapshot.word_count)
emit('chapter:changed', { chapterId })
```

**边界**

- `oldText === newText` → 显示「没有差异」空态。
- 回滚本身不改变章节状态、不触发摘要更新。
- 折叠状态只影响视图，不影响数据。

### 11.8 润色运行时（`ai/polishRuntime.ts`）

润色是一次性操作：不进 AI Tab、不写 `ai_sessions / ai_messages`，仅在 `PolishPopover` 内完成。

```ts
type PolishState = {
  source: string;          // 选中原文（只读展示，固定不覆盖）
  result: string;          // 当前生成结果（每次覆盖）
  streaming: boolean;
  abort: (() => void) | null;
};

// 每次「发送」/「换一组」：清空 result → 用同一 system + user 重新流式，覆盖 result
```

- `system` 取 `ai/contextBuilder.buildSystem(db, sceneId, runtime)`（M7.5 起统一拼装：正文转名 + `## 前置环境` + `## 关联内容` + `## 输出要求`，与场景预览一致），**不是**只取 `scene.system_prompt`；若场景勾了「当前章」，运行时读 `getChapter` 传入 `runtime.chapter`。消息依次为 `system`（若有）→ 选区原文 `user` → 可选补充方向 `user`。
- 结果只写入 `state.result`，**不落库、不建快照**；「采纳」时才 `snapshotChapter('ai_adopt')` + 替换选区 + 关闭浮层。
- 可中止；关闭浮层即丢弃 state（无历史记录）。
- 复用 `lib/sse.ts`，不依赖 `conversationStore`。

### 11.9 摘要运行时（`ai/summaryRuntime.ts`）

- 摘要是**内置全局场景** `summary`（`role='summary'`、`book_id IS NULL`、固定 id `preset_scene_summary`、`context_json` 默认 `['chapter']`；输出模板由 role 推导为纯文本），用户可在 设置 · 场景 改提示词/模型/高级参数/前置环境。
- 与润色同构：`buildSystem(db, sceneId, { chapter })` 组装 system（含 `## 前置环境` 章节、`@` 关联与 `## 输出要求`）+ `chooseModel` + `applySceneModelOverrides`；`chatOnce` 非流式。
- user = 一句最小指令（`buildSummaryMessages(system)`，正文不再放入 user 消息）。
- **场景不感知章节**：编辑器（调用方）决定"对哪一章"，把标题+正文作为 `runtime.chapter` 传入，生成后写回 `chapters.summary/summary_at`；入口为标题下方固定 AI 行的常驻「摘要」chip（展开内联面板）。
- `SUMMARY_SYSTEM_PROMPT` 仅作为内置场景缺失时的兜底文案（来源 `presets.SUMMARY_SCENE_PROMPT`）。

### 11.10 反馈与动效（Toast / 对话框 / 生成中）

**禁止使用系统 `Alert.alert`**（白底浅色，与深色主题不符）。统一用：

| 场景 | 组件 | 说明 |
|---|---|---|
| 成功 / 信息 / 错误（单条，不需操作） | `components/Toast` + `useToast()` | **顶部**浮层，深色卡片 + 左侧色条（info=accent / success / error）；淡入下移，2.2s 自动消失，点击可关闭，不阻塞交互。一次只显示一条，新 Toast 覆盖旧的。`App.tsx` 里用 `<ToastProvider>` 包裹，`const toast = useToast(); toast.success('已删除')`。 |
| 二元确认（危险操作等） | `components/ConfirmDialog` | 固定 `取消 / 确定`，支持 `destructive` 与 `checkboxLabel`；删除类流程沿用（12 处）。 |
| 多选一（N 个动作） | `components/ChoiceDialog` | `actions: {label, variant, onPress}[]`；用于「有未保存修改时离开：取消 / 直接返回 / 保存并返回」（AI 配置、场景、模板编辑页）。 |
| 生成中 | `components/GeneratingIndicator` | 三个点依次呼吸（`Animated.loop` + 错峰，native driver）。卡片流式 `label="正在生成卡片"`、纯文本 `label="正在生成"`、摘要面板 `label="正在生成摘要"`。 |

- 长按/输入类交互里不要用系统 Alert；错误也走 Toast，必要时再补齐对话框。
- `ToastProvider` 需在 `SafeAreaProvider` 之内（使用 `useSafeAreaInsets`）。

---


## 13. 导入导出

### 13.1 导出

```ts
const text = buildBackupJson(book);      // 或 buildTxt / buildMarkdown
if (byteLength(text) > 2 * 1024 * 1024) {
  const path = `${cacheDir}/moxia-${Date.now()}.json`;
  await FileSystem.writeFile(path, base64EncodeUtf8(text), 'base64');
  await Share.open({ url: 'file://' + path, type: 'application/json', failOnCancel: false });
} else {
  await Share.open({ url: `data:application/json;base64,${base64EncodeUtf8(text)}`, filename, failOnCancel: false });
}
```

JSON 结构：

```json
{
  "app": "moxia", "schemaVersion": 1, "exportedAt": 1763900000000, "includeApiKeys": false,
  "books": [], "chapters": [], "chapterSnapshots": [],
  "mdTemplates": [], "loreCategories": [], "loreItems": [],
  "scenes": [], "sceneTemplates": [], "sceneCards": [],
  "aiConfigs": [], "aiSessions": [], "aiMessages": []
}
```

- **Markdown 导出**额外可选「附带设定集」：按分类输出 `# 分类名` + 每张卡片 `## 标题` + 正文；关联语法原样导出（可读），或替换为纯名（选项）。
- 关系文本随分类导出为 `## 分类名 · 关系` 代码块。

### 13.2 导入

1. `pick({ type: [types.json] })` → `keepLocalCopy` 到缓存；
2. `FileAccess.readFile(path, 'utf8')` → `JSON.parse`；
3. 校验 `app` 与 `schemaVersion`；
4. 冲突策略：`作为新作品导入`（重生成所有 id，书名加「(导入)」）/ `覆盖同名作品`（删原书前先为受影响章节建 `import` 快照）；
5. 单事务写入，`idMap` 重映射所有外键（含 `lore_categories.card_template_id`、`lore_categories.card_gen_scene_id`）；
6. 结果页：新建 N 部、M 章、K 张卡片、J 条关系。

> 导入时若 `mdTemplates` 与本地预设同名，按 id 匹配；新 id 的模板直接插入。

---

## 14. 性能与风险

| 项 | 措施 |
|---|---|
| 章节列表长 | `FlatList` + `getItemLayout`；超 500 章再换 FlashList |
| 正文编辑卡顿 | 单实例 TextInput；`useRef` 存文本，避免高频 setState |
| 卡片正文编辑 | 手动保存；预览切换时 `MarkdownView` 用 `useMemo` 缓存渲染结果 |
| Markdown 大文档渲染 | 超过 2 万字符提示拆分为多张卡片 |
| 关系图节点多 | 超过 80 节点提示「建议切换卡片视图」；SVG 渲染仍需保持单层 `<G>` |
| 快照膨胀 | 去重 + 5 份 + 锁定上限 |
| 流式写库频率 | 120ms 批量 flush |
| 原生库兼容 | M0 已真机验证：选中菜单（包装方案）、`reorderable-list` 拖拽、SVG 关系图、`react-native-sse` 流式**全部通过**；仍需保留降级预案（选中菜单 → 浮动条；关系图 → 纯列表；拖拽 → 长按上移/下移） |
| `react-native-marked` 解析 | 关联占位符法绕开 `[[...]]`；不支持的语法只提示不阻断 |

---

## 15. 质量校验

```powershell
npx tsc --noEmit
npx eslint .
npx jest
```

单测（纯函数，无需真机）：
- `hash.ts` / `wordcount.ts`
- `diff.ts`：
  - 相邻增删合并成同一块、连续纯增/纯删各自成块
  - 折叠阈值（3 段边界：3 不折、4 折、首尾各留 1 行）
  - 行内区间（配对行 `diffChars` 结果、多出行整行标色）
  - `applyDiff` 全选 / 部分勾选 / 空勾选（= 原文）/ 纯新增块 / 纯删除块
  - `oldText === newText` 返回空段列表
  - 块 id 稳定性（同输入重复构建 id 相同）
- `refs.ts`：解析、插入、删除、改名重写、降级（含名称里带 `|` `]` 的转义）
- `relations.ts`：三种写法解析、错误行保留、改名替换不误伤描述
- `graphLayout.ts`：环形、BFS 分层、孤岛处理
- `mdInsert.ts`：标题智能切换（无→加、同级→去、跨级→替换）、列表切换、多行编号、行中光标、`insertSnippet`
- `contextBuilder.ts`：模板段追加、卡片分组、关系行筛选、`cards` 格式约束注入、`buildSystem(null)` 返回空字符串
- `sessionRuntime`：`findEmpty` 复用（保留 scene_id）、首条消息冻结 `system_snapshot` 与定标题、已锁定会话不重算 system、改场景内容不影响旧会话、标题三态（未命名/对话·摘要/分类或场景名·摘要）
- `backup.ts`：id 重映射、版本校验
- 卡片集 JSON 容错解析（`lib/cards.ts`）、采纳落库（`lib/adoptCards.ts`）

