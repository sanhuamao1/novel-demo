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

- `BootGate` 负责：打开数据库 → 执行迁移 → 写入种子数据（8 个预设分类、9 份骨架模板 + 4 份提示词片段、全局场景）→ 决定进书架还是工作台。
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
    types.ts                 RootStackParamList / TabParamList
  db/
    db.ts                    open() 单例、PRAGMA、迁移
    migrations.ts            user_version 版本化迁移
    seed.ts                  预设分类 / 9 骨架 + 4 提示词片段 / 内置场景
    repos/
      books.ts chapters.ts snapshots.ts
      categories.ts items.ts templates.ts relations.ts
      scenes.ts aiConfigs.ts aiSessions.ts settings.ts
    types.ts
  lib/
    id.ts                    12 位随机 id
    hash.ts                  FNV-1a 32 位
    wordcount.ts             去空白字符计数
    diff.ts                  段落切块 + 行内配对 + 勾选重建（diffLines + diffChars）
    markdown.ts              md 子集校验（提示不支持语法）
    mdInsert.ts              Markdown 工具栏插入逻辑（标题/列表智能切换、插入关联）
    refs.ts                  关联语法解析/序列化/重写（[[c:id|名]]）
    relations.ts             关系文本解析/序列化（A -> B | 描述）
    graphLayout.ts           环形布局 / BFS 分层 / 边路径计算
    prompt.ts                场景提示词拼接（system 构建）与设定卡片/关系收集
    sse.ts                   OpenAI 兼容 SSE 客户端
    blueprint.ts             卡片集（含灵感起书）解析与建书事务
    share.ts                 导出文本 → 分享
    backup.ts                JSON 导出结构、导入校验与 id 重映射
  theme/tokens.ts
  components/
    Screen.tsx Button.tsx TextField.tsx Card.tsx EmptyState.tsx
    ConfirmDialog.tsx Toast.tsx Tag.tsx SectionHeader.tsx
    DiffView.tsx             单栏内联差异：红删旧段 + 绿增新段 + 折叠未变段
    DiffBlock.tsx            单个变更块：勾选框 + 逐块「应用」+ 已应用置灰
    MessageBubble.tsx PillTabs.tsx DraggableList.tsx
    MarkdownView.tsx         react-native-marked 封装 + 关联 chip 渲染
    RefChip.tsx              预览态 chip（点开 popover，✕ 删除）
    RefPicker.tsx            插入关联的卡片选择器（分类分页 + 搜索）
    RefPopover.tsx           chip / 关系图节点共用的 md 预览浮层
    RelationRow.tsx          关系行编辑器
    RelationGraph.tsx        SVG 关系图（拖动/缩放/边/箭头）
    IconGrid.tsx             设定首页宫格
    MarkdownToolbar.tsx      Markdown 工具栏（## ### - 1. @；场景/模板无 @）
    PolishPopover.tsx        章节内润色浮层（上原文 / 下结果 / 输入框）
  features/
    shelf/       ShelfScreen.tsx BookFormScreen.tsx
    chapters/    ChapterListScreen.tsx ChapterEditorScreen.tsx
                 SnapshotListScreen.tsx SnapshotDiffScreen.tsx（只读差异视图）
    lore/        LoreHomeScreen.tsx CategoryListScreen.tsx
                 ItemEditScreen.tsx CategoryEditScreen.tsx
    relations/   RelationViewScreen.tsx（或作为 CategoryListScreen 的视图）
    templates/   TemplateListScreen.tsx TemplateEditScreen.tsx
    ai/          AiTabScreen.tsx SessionSwitcherSheet.tsx NewSessionMenu.tsx
                 AiConfigListScreen.tsx AiConfigEditScreen.tsx
                 SceneListScreen.tsx SceneEditScreen.tsx
                 BlueprintPreviewScreen.tsx（分类分组卡片勾选）
                 DiffScreen.tsx（快照对比；无勾选应用）
    settings/    SettingsScreen.tsx（宫格）
  ai/
    conversationStore.ts     模块级会话运行时（流式跨 Tab 存活）
    contextBuilder.ts        场景 → 请求体（提示词拼接）
    polishRuntime.ts         润色一次性流式（不落 ai_sessions）
    summaryRuntime.ts        摘要一次性非流式（内置场景 summary）
  native/                    已清空：系统选中菜单模块在 M8 收尾删除
```

---

## 5. 数据模型

### 5.1 完整 DDL（v1）

```sql
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

-- 作品：书架只需要书名与状态；其余信息在「作品」分类的正文里
CREATE TABLE books (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'writing',      -- writing|done|archived
  sort REAL NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE chapters (
  id TEXT PRIMARY KEY,
  book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',            -- 纯文本，不解析 md/关联
  status TEXT NOT NULL DEFAULT 'draft',        -- draft|done|revise
  word_count INTEGER NOT NULL DEFAULT 0,
  summary TEXT,
  summary_at INTEGER,
  sort REAL NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_chapters_book ON chapters(book_id, sort);

CREATE TABLE chapter_snapshots (
  id TEXT PRIMARY KEY,
  chapter_id TEXT NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  word_count INTEGER NOT NULL,
  content_hash TEXT NOT NULL,
  trigger TEXT NOT NULL,                       -- ai_adopt|rollback|import|session|manual
  note TEXT,
  locked INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_snap_chapter ON chapter_snapshots(chapter_id, created_at DESC);
CREATE INDEX idx_snap_hash ON chapter_snapshots(chapter_id, content_hash);

-- Markdown 模板：三类（M7.5 起）
-- kind='skeleton' 正文骨架（场景提示词里用 [[t:id|名]] @ 引用，拼进「## 关联内容」的 `### 模板 · 名称` 块）
-- kind='prompt'   提示词片段（在提示词编辑器插入，纯文本）
-- kind='output'   输出要求（场景 output_template_id 绑定，拼进「## 输出要求」段）
CREATE TABLE md_templates (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'skeleton',       -- skeleton|prompt
  content TEXT NOT NULL DEFAULT '',
  is_preset INTEGER NOT NULL DEFAULT 0,        -- 预设行 id 形如 preset_tpl_<key> / preset_prompt_<key>（不再有 builtin_key 列，迁移 v7 已删）
  sort REAL NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE ai_configs (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,                          -- 厂商显示名（DeepSeek/Agnes/自定义），不可编辑
  base_url TEXT NOT NULL,
  api_key TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL,                         -- = models_json[0]（主模型）
  models_json TEXT NOT NULL DEFAULT '[]',      -- 该厂商可选模型 id 数组（v3 新增）
  temperature REAL NOT NULL DEFAULT 0.8,
  max_tokens INTEGER NOT NULL DEFAULT 2048,
  extra_json TEXT NOT NULL DEFAULT '{}',
  -- is_default 于 v4 删除：不再有「默认厂商」，改用 app_settings.aiLastModel
  sort REAL NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE scenes (
  id TEXT PRIMARY KEY,
  book_id TEXT REFERENCES books(id) ON DELETE CASCADE,   -- NULL = 全局场景
  name TEXT NOT NULL,
  icon TEXT NOT NULL DEFAULT '',
  "group" TEXT NOT NULL DEFAULT 'menu',        -- v6：归属分组 menu|card|idea（可改，决定入口/分组）
  run_mode TEXT NOT NULL DEFAULT 'polish',     -- v6：执行器 polish|summary|cards（固定，决定怎么跑）
  output_kind TEXT NOT NULL DEFAULT 'text',    -- 旧字段，保留不读（M7.5 起用 output_template_id）
  system_prompt TEXT NOT NULL DEFAULT '',      -- Markdown 指令；内含 [[c:id|名]] / [[t:id|名]] 关联
  switches TEXT NOT NULL DEFAULT '{}',         -- JSON 预留（v1 不实现）
  ai_config_id TEXT REFERENCES ai_configs(id) ON DELETE SET NULL,  -- 旧字段，保留不读
  output_template_id TEXT REFERENCES md_templates(id) ON DELETE SET NULL,  -- M7.5：绑 kind='output' 模板
  scene_model_json TEXT NOT NULL DEFAULT '{}', -- M7.5：{ configId, model, temperature, max_tokens, top_p, thinking, reasoning_effort }
  is_builtin INTEGER NOT NULL DEFAULT 0,
  target_category_id TEXT REFERENCES lore_categories(id) ON DELETE SET NULL,  -- 卡片生成场景的输出分类（归属优先用它）
  sort REAL NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
-- 注：`group` / `run_mode` 由迁移 v6 引入（ADD COLUMN + DROP COLUMN type）；
-- 初始 DDL 仍含旧 `type`，v6 后统一为新模型。

-- 分类：book_id IS NULL 的行是全局预设模板，建书时复制
-- 必须在 scenes / md_templates 之后创建（引用两者）
CREATE TABLE lore_categories (
  id TEXT PRIMARY KEY,
  book_id TEXT REFERENCES books(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  icon TEXT NOT NULL DEFAULT '',
  placement TEXT NOT NULL DEFAULT 'lore',      -- lore（设定宫格）|outline（大纲）|event（事件）
  view TEXT NOT NULL DEFAULT 'card',           -- card|document
  enable_relation INTEGER NOT NULL DEFAULT 0,
  rel_forward INTEGER NOT NULL DEFAULT 0,      -- 允许 A -> B
  rel_both INTEGER NOT NULL DEFAULT 0,         -- 允许 A - B
  rel_desc INTEGER NOT NULL DEFAULT 0,         -- 允许 | 描述
  relations_text TEXT NOT NULL DEFAULT '',     -- 一行一条
  graph_layout_json TEXT NOT NULL DEFAULT '{}',-- { itemId: {x,y} }
  is_preset INTEGER NOT NULL DEFAULT 0,
  sort REAL NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_categories_book ON lore_categories(book_id, placement, sort);

-- 卡片：所有分类共用（含人物、作品、大纲、事件），统一「标题 + 正文」两字段
CREATE TABLE lore_items (
  id TEXT PRIMARY KEY,
  book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  category_id TEXT NOT NULL REFERENCES lore_categories(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  content_md TEXT NOT NULL DEFAULT '',
  sort REAL NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_items_book_cat ON lore_items(book_id, category_id, sort);
CREATE INDEX idx_items_title ON lore_items(book_id, title);

-- 场景绑定的骨架模板（仅 kind='skeleton'）
CREATE TABLE scene_templates (
  scene_id TEXT NOT NULL REFERENCES scenes(id) ON DELETE CASCADE,
  template_id TEXT NOT NULL REFERENCES md_templates(id) ON DELETE CASCADE,
  sort REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (scene_id, template_id)
);

-- 场景绑定的上下文素材卡片
CREATE TABLE scene_cards (
  scene_id TEXT NOT NULL REFERENCES scenes(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES lore_items(id) ON DELETE CASCADE,
  sort REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (scene_id, item_id)
);

CREATE TABLE ai_sessions (
  id TEXT PRIMARY KEY,
  book_id TEXT REFERENCES books(id) ON DELETE CASCADE,   -- NULL = 书架全局会话
  scene_id TEXT REFERENCES scenes(id) ON DELETE SET NULL, -- NULL = 默认对话（不配置）
  ai_config_id TEXT REFERENCES ai_configs(id) ON DELETE SET NULL,  -- 会话级厂商覆盖，可中途切换
  model TEXT,                                   -- 会话选中的模型；NULL = 用厂商默认（v3 新增）
  anchor_type TEXT NOT NULL DEFAULT 'book',    -- chapter|category|item|book|global
  anchor_id TEXT,
  title TEXT NOT NULL,                          -- 未命名会话 → 首条消息后自动定名
  system_snapshot TEXT,                         -- 首条消息时冻结拼好的 system；NULL = 默认对话或未发送
  pinned INTEGER NOT NULL DEFAULT 0,
  unread INTEGER NOT NULL DEFAULT 0,
  draft TEXT NOT NULL DEFAULT '',
  turn_count INTEGER NOT NULL DEFAULT 0,        -- >0 即已锁定场景
  last_message_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_sessions_book ON ai_sessions(book_id, pinned DESC, last_message_at DESC);
CREATE INDEX idx_sessions_empty ON ai_sessions(book_id, turn_count);  -- 复用空会话查询

CREATE TABLE ai_messages (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES ai_sessions(id) ON DELETE CASCADE,
  role TEXT NOT NULL,                          -- system|user|assistant
  content TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'done',         -- streaming|done|aborted|error
  context_json TEXT,
  meta_json TEXT NOT NULL DEFAULT '{}',       -- assistant: { outputTemplateKey, sceneId, error? }
  sort REAL NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_messages_session ON ai_messages(session_id, sort);

CREATE TABLE app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
-- 键约定：currentBookId、aiLastModel（{configId, model}，记住上次使用的模型）
```

> 建表顺序（受 FK 约束）：`books → chapters → chapter_snapshots → md_templates → ai_configs → scenes → lore_categories → lore_items → scene_templates → scene_cards → ai_sessions → ai_messages → app_settings`。上方 DDL 已按此顺序排列。

### 5.2 预设数据（`seed.ts`）

**骨架模板（`kind='skeleton'`，9 份）**

| 名称 | 内容要点 |
|---|---|
| 人物 | `## 基础`（身份 / 年龄 / 别名）、`## 外貌`、`## 性格`、`## 背景`、`## 目标`、`## 故事` |
| 地点 | `## 概览`、`## 风物`、`## 势力` |
| 组织 | `## 概览`、`## 结构`、`## 成员`、`## 目标` |
| 物品 | `## 概览`、`## 来历`、`## 作用` |
| 世界观 | `## 规则`、`## 历史`、`## 地理` |
| 作品 | `## 一句话`、`## 简介`、`## 主题`、`## 基调`、`## 参考` |
| 大纲 | `## 所属`、`## 梗概`、`## 关键节点` |
| 事件 | `## 时间`、`## 发生`、`## 影响` |
| 通用 | `## 概述`、`- 要点` |

> 人物故事并入人物正文的 `## 故事` 小节，不再单独存储。

**提示词片段（`kind='prompt'`，4 份，纯文本，可在系统提示词编辑器里插入）**

| 名称 | 内容示例 |
|---|---|
| 按模板生成卡片 | `请严格按照「## 关联内容」中给出的结构生成卡片正文，不增删小节。` |
| 只输出正文 | `只输出最终结果，不要任何解释、前言或后记。` |
| 与既有设定一致 | `保持与下方已提供设定卡片的名称、关系、口吻一致，不得自相矛盾。` |
| 一次多张 | `根据用户方向判断需要生成几张卡片，可以一次返回多张。` |

**8 个预设分类**（`lore_categories`，`book_id IS NULL`）

| key | name | placement | view | 单向 | 双向 | 描述 | scene_id |
|---|---|---|---|---|---|---|---|
| `work` | 作品 | lore | document | 0 | 0 | 0 | NULL |
| `character` | 人物 | lore | card | 1 | 1 | 1 | 人物生成 |
| `place` | 地点 | lore | card | 0 | 1 | 0 | 地点生成 |
| `org` | 组织 | lore | card | 1 | 0 | 1 | 组织生成 |
| `item` | 物品 | lore | card | 0 | 0 | 0 | 物品生成 |
| `world` | 世界观 | lore | document | 0 | 0 | 0 | NULL |
| `outline` | 大纲 | outline | card | 0 | 0 | 0 | NULL |
| `event` | 事件 | event | card | 0 | 0 | 0 | NULL |

**6 个内置场景**见 §11.5。

### 5.3 JSON 字段结构

```ts
// lore_categories.graph_layout_json
type GraphLayout = { [itemId: string]: { x: number; y: number } };

// lore_categories.icon
// 存「图标键」而非 emoji/字符；由 components/CategoryIcon 用 react-native-svg 绘制。
// 初始化（seed / 建书）时按预设 key 写入默认图标，运行时只读 icon，空则回退 'file'。
// 预设默认：work=book / character=user / place=map / org=landmark /
//           item=sword / world=globe / outline=list / event=zap

// lore_categories.relations_text 的解析结果
type Relation = {
  fromName: string;
  toName: string;
  dir: 'forward' | 'both';   // -> 或 -
  desc: string;              // 可能为空
  line: number;              // 原始行号，便于回写
  raw: string;
};

// scenes.switches —— 预留（v1 不实现、不显示）
type SceneSwitches = {
  includeChapter: boolean;     // 关联本章
  includeChapterSummary: boolean; // 关联前 N 章摘要
  prevSummaryCount: number;
  includeOutline: boolean;     // 关联大纲
};

// scenes.output_kind —— M7.5 起已废弃（保留列不读），改为 output_template_id
// scenes.output_template_id → md_templates.kind='output'（'output_cards' / 'output_text'）
// scenes.scene_model_json { configId, model, temperature, max_tokens, top_p, thinking, reasoning_effort }

// ai_configs.models_json —— 一行 = 一个厂商，模型是可选的数组
// type ModelsJson = string[];  // 例如 ["deepseek-flash","deepseek-v4-pro"]
// ai_configs.model = models_json[0]；会话 ai_sessions.model 覆盖它
// 无「默认厂商/默认模型」：上次使用记在 app_settings.aiLastModel = { configId, model }

// app_settings.aiLastModel（仅 AI Tab 用于预选，设置页不涉及）
type LastUsedModel = { configId: string; model: string };

// ai_configs.extra_json（厂商预设与厂商差异参数；缺省 '{}' 按无处理）
type ExtraJson = {
  provider?: 'deepseek' | 'agnes' | 'custom';  // 厂商预设（base_url 仍可见可编辑，仅用于预填/推断）
  headers?: Record<string, string>;            // 额外请求头（合并进鉴权头之外）
  body?: {
    top_p?: number;                            // 通用，0–1，缺省不发送
    thinking?: { type: 'enabled' | 'disabled' }; // 仅 DeepSeek（OpenAI 格式）
    reasoning_effort?: 'low' | 'high' | 'max';   // 仅 DeepSeek，thinking=enabled 时
  };
};

// AI 返回的卡片载荷
type CardItem = { categoryId: string; title: string; contentMd: string };
type CardsPayload = { items: CardItem[] };

// ai_messages.context_json（用户消息记录当轮冻结信息）
type FrozenContext = {
  sceneId: string | null;
  sceneName: string;
  systemChars: number;                   // 最终 system 提示词字符数
  parts: { key: string; chars: number; truncated: boolean }[];
  omittedTurns: number;
  model: string;
  temperature: number;
};
```

### 5.4 迁移策略

`PRAGMA user_version` 从 0 起；`migrations: ((db) => void)[]`，索引 i 对应版本 i+1。启动时循环执行并写回 `user_version`。v1 一次建好全部表。

`SCHEMA_VERSION = 1` 与 DB 版本分开维护，用于导入校验：
- `data.schemaVersion > SCHEMA_VERSION` → 拒绝并提示升级；
- 更低 → `backup.upgrade()` 逐版本补默认值（如旧数据里的 `characters` 表转换为 `lore_items`）。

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
  - 一级页：章节 `ChapterList`（页内三 Tab：章节/大纲/事件）；设定 `LoreHome` + `CategoryList`；AI `AiHome`；设置 `SettingsHome`。
  - 同 Tab 再点回到栈首由 `native-stack` 内建 `tabPress → popToTop` 提供（如设定停在分类列表再点设定 → 回宫格）；从其它 Tab 切回保留栈状态。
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
- 预处理步骤（渲染前执行）：
  1. `resolveRefNames(md, itemMap)` → 用最新标题替换语法中的显示名
  2. `maskRefs(md)` → 把关联语法临时替换为占位符（如 `\u0000REF0\u0000`），避免 Markdown 解析器把 `[[...]]` 当链接
  3. 渲染时把占位符换回 chip 组件
- 不支持的语法（表格、图片、HTML）在源码态给出黄色提示条，不影响保存。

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

**三类模板**

| kind | 绑定方 | 用途 | 注入方式 |
|---|---|---|---|
| `skeleton` | 分类（`lore_categories.card_template_id`，单份） | 新建卡片时预填正文 | 取模板正文作为 `content_md` 初值 |
| `skeleton` | 场景（提示词内 `[[t:id\|名]]`，可多份） | AI 生成时约束正文结构 | 拼进 system 的 `## 关联内容`（条目 `### 模板 · 名称` + 代码块） |
| `prompt` | 无（用户手动插入） | 提示词片段，如「请按模板生成卡片」 | 在提示词编辑器插入到光标处 |
| `output` | 场景（`scenes.output_template_id`，单枚） | 决定 `## 输出要求` 段与卡片解析 | App 固定加 `## 输出要求` 标题 + 模板正文 |

> 分类预填模板与场景骨架仍是**两条独立链路**：前者决定新卡片初始正文（在分类编辑页绑定），后者只服务 AI 生成（提示词 `@`）。M7.5 起**不再使用 `scene_templates` 表**。

```ts
// 新建卡片：直接取分类身上 card_template_id 指向的骨架正文
function initialContentFor(category: lore_categories, template: md_templates | null): string {
  return (template?.content ?? '').trim();
}
```

- 新建卡片时取 `lore_categories.card_template_id` → `md_templates.content` 预填 `content_md`；未绑定则为空（见 `repos/items.ts#prefillTemplateForCategory`）。
- 模板管理页纯源码编辑（带 Markdown 工具栏，无 `@`），保存前只做「不支持语法」提示，不阻断。
- 模板管理页按「骨架 / 提示词 / 输出要求」三个 Tab 分组；输出要求 Tab 即场景「输出类型」下拉的来源。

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
- 场景系统提示词编辑器的工具栏多一个 **`模板`** 按钮：点击弹出 `kind='prompt'` 片段列表，选中后 `insertSnippet` 插入光标处（可多次插入）。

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

> M7.5 起拼装模型改为「提示词正文 + `## 关联内容`（由 `@` 推导）+ `## 输出要求`（绑定的输出模板）」。`type` / `output_kind` / `scene_templates` / `scene_cards` 均**不参与**拼装。

**默认对话（`scene_id IS NULL`）**

```
system = 无（messages 里不含 system 角色，只有 user / assistant 历史）
```

**关联语法**

| 类型 | 语法 | 说明 |
|---|---|---|
| 卡片 | `[[c:<id>\|<名称>]]` | 沿用 `lib/refs.ts` |
| 模板（骨架） | `[[t:<id>\|<名称>]]` | 仅 `md_templates.kind='skeleton'` 可被 `@` |

- 编辑/预览态显示为 chip；发给 AI 时 `[[...]]` **只留名称**。
- 卡片正文内的 `[[c:]]` 同样转纯名（不展开被引正文）。

**通用拼装算法**

```
assembleSystem(scene):
  scene 为空 → null

  ① 正文 = system_prompt，其中 [[c:..]] / [[t:..]] → 名称

  ② 收集正文中的关联（首次出现顺序、去重，卡片与模板混合排序）
     → 卡片 refs、模板 refs

  ③ 有任一关联时追加（条目按正文首次出现顺序，一条一块）：
     ## 关联内容

     ### <分类名> · <卡片标题>
     ```
     <卡片正文（refs 已转纯名）>
     ```

     ### 模板 · <模板名>
     ```
     <模板内容>
     ```

  ④ 输出模板内容非空时追加：
     ## 输出要求
     <output_template_id 对应模板正文>

  ⑤ 段间空行分隔
```

- 每条关联只有**一个** `###` 标签：卡片为 `分类 · 标题`，模板为 `模板 · 名称`。
- 正文放在反引号代码块里（自动加长围栏，正文含 ``` 也不会破坏结构）。
- 重复 `@` 同一项只输出一次；已删除的卡片/模板跳过。
- 原有「关系文本自动附带（`selectRelations`）」**取消**——需要关系上下文就 `@` 相关卡片（关系仍可体现在卡片正文里）。
- `type` 不再影响拼装：润色、卡片生成、灵感起书都是同一套算法，差异只来自各自的提示词与输出模板。

**输出要求（替代旧 `output_kind`）**

- 场景通过 `output_template_id` 绑定 `md_templates.kind='output'` 的模板；拼接时固定加 `## 输出要求` 标题，内容取模板正文；模板为空则整段省略。
- 卡片回复解析（M8）看绑定的输出模板 id 是否为内置「卡片」模板（`preset_tpl_output_cards`），**不看文案**。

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

`## 输出要求` 段的内容来自场景绑定的**输出模板**（`scenes.output_template_id` → `md_templates.kind='output'`），用户可在模板页编辑。内置两条：

- **`output_cards`（名称「卡片」）**：
  ```
  ## 输出要求
  只输出一个 JSON 对象，不要任何解释、Markdown 代码块标记或额外文字。结构：
  {"items":[{"categoryName":"<分类名称>","title":"<标题>","contentMd":"<Markdown 正文>"}]}
  可返回一张或多张卡片。规则：
  - categoryName 必须填分类名称本身（如 人物、地点、作品、世界观、大纲、事件），不要填英文 key 或数据库 id。
  - title 只写名称本身（如 《破局》、现代金融都市），不要带「作品卡片：」「人物卡片：」等分类前缀，也不要加句末句号。
  - 每张卡片的正文严格遵循「## 关联内容」中给出的结构。
  正文格式：列表项之间不要空行，列表项紧挨着写；小节标题与正文之间保留一个空行。
  ```
- **`output_text`（名称「纯文本」）**：
  ```
  只输出正文，不要任何解释或前后缀。
  ```

> 拼接时 App **固定加 `## 输出要求` 标题**，内容取模板正文；模板为空则整段省略。是否按卡片解析回复看绑定的输出模板 id 是否为 `preset_tpl_output_cards`（**不看文案**，用户可改文案而不影响解析）。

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
- **归属解析**（`lib/adoptCards.resolveCardCategory`）：
  1. 生成场景绑定的 `scenes.target_category_id`（最确定）；
  2. 卡片 `categoryName` 与本书分类 `name` 匹配（trim + 忽略大小写）；
  3. 都没有 → 返回 `null`，UI 显示可点的「选择分类」，用户选中后**仅本次**生效。
- 采纳：逐张或全选 → 新建 `lore_items`；卡片型分类同名提示「覆盖 / 另存为新卡片 / 跳过」。
- 文档型分类（作品/世界观）：采纳即**整张覆盖**该分类唯一卡片（标题 + 正文）。
- **作品卡与书名解耦**：改作品卡标题不再同步 `books.title`（书名只在书架重命名时改）。
### 11.5 场景与内置场景（M7.5 后）

| 预设 key | 名称 | group | run_mode | 归属 | 输出模板 | 提示词 `@` 关联 |
|---|---|---|---|---|---|---|
| `polish` | 润色 | menu | polish | **全局** | 纯文本 | 无（示例可 `@` 作品） |
| `summary` | 生成摘要 | menu | summary | 全局 | 纯文本 | 无 |
| `char_gen` | 人物生成 | card | cards | 本书 | 卡片 | `@` 人物骨架 |
| `place_gen` | 地点生成 | card | cards | 本书 | 卡片 | `@` 地点骨架 |
| `org_gen` | 组织生成 | card | cards | 本书 | 卡片 | `@` 组织骨架 |
| `item_gen` | 物品生成 | card | cards | 本书 | 卡片 | `@` 物品骨架 |
| `book_idea` | 灵感起书 | idea | cards | 全局 | 卡片 | `@` 9 份骨架 |

- **润色/摘要为全局场景**（`book_id IS NULL`），所有书共用；建书时**不再复制**。
- 建书时复制 4 个本书生成场景；全局场景（润色、摘要、灵感起书）各一份。
- `group` 表示归属/入口（可改）；`run_mode` 表示执行器（固定）。`group='menu'` 即出现在章节 AI 行，按 `run_mode` 派发 polish / summary。
- 全局内置场景靠固定 id（`preset_scene_<key>`）识别，未引入 `builtin_key` 列。
- 「自定义场景」M7.5 起**可新建**（默认 `group='menu', run_mode='polish'`，即出现在章节 AI 行）；内置不可删。
- 内置场景：名称/归属/输出类型/模型只读，**仅系统提示词可编辑**。
- 骨架/卡片不再通过 `scene_templates/scene_cards` 绑定，改为提示词内 `@` 关联。

**场景管理（M7.5）**：设置 →「场景」→ `SceneListScreen`（Tab 场景：全部场景卡片，内置锁图标、用量>0 才显示；Tab 配置：菜单/卡片/灵感起书用途分配）→ `SceneEditScreen`（Tab 基础信息：名称/归属/输出类型/模型+高级参数；Tab 系统提示词：上方只读关联 chip、下方编辑/预览）。预览直接复用 `ai/contextBuilder.buildSystem`。场景级模型经 `scene_model_json` 覆盖厂商级（`ai_config_id` 旧列不再使用）。改提示词/输出模板后，AI Tab 用该场景**新建**会话才生效；已冻结会话读 `system_snapshot` 不受影响。

**润色的触发**

- 选中文字后点章节标题栏下方**固定 AI 行**的「润色」→ 打开章节内 `PolishPopover`（不切 Tab、不建会话）→ 选区作为第一条 user 消息 → 立即流式。

**卡片生成的触发（会话先建、场景后配）**

1. 入口：分类列表页「＋ → AI 生成」，或 AI Tab「＋」。
2. 会话管理器 `openSession()`：找本书 `turn_count = 0` 的空会话，有则复用（保留其 `scene_id`），无则新建（`scene_id = NULL`、`title = '未命名会话'`、`system_snapshot = NULL`）。
3. 从分类页进入时预置 `scene_id` 为该分类的生成场景；用户可在输入行上方的场景 chip 改（未锁定前）。
4. 输入方向文本 → 发送；发送时如首条消息则冻结 `system_snapshot` 并定标题。
5. 采集冻结 system（提示词正文 + `## 关联内容`（由 `@` 推导）+ `## 输出要求`）→ 生成回复。

**场景锁定与内容冻结**

- 锁定条件：`turn_count > 0`。首条消息发送后，输入行上方的场景 chip 变为只读，点击无任何提示（需更换请新建会话）。
- 内容冻结：首条消息时把拼好的 system 全量写入 `ai_sessions.system_snapshot`；后续每轮**只读快照**，不再重新采集。因此之后修改场景提示词或输出模板，**不影响进行中的会话**。
- `scene_id IS NULL`（默认对话）：`system_snapshot` 为 NULL，请求 messages 中**不含 system**，只有 user/assistant 历史。
- 模型可中途切换（场景级 `scene_model_json.configId` 或会话级覆盖），不影响 system 快照，每轮 `context_json.model` 记录实际值。

### 11.6 采纳

| 锚点 | 采纳动作 |
|---|---|
| 章节（润色） | `PolishPopover` 内点「采纳」→ `snapshotChapter('ai_adopt')` → 用生成文本替换选区 → 关闭浮层（不落会话、不走差异视图） |
| 卡片（卡片生成/灵感起书） | `cards` 回复逐张/全选 → 新建 `lore_items`；同名提示覆盖/另存/跳过；保存走 9.4 事务（含改名同步） |
| 全文章节（快照对比） | 见 §8/§11.7，`DiffScreen` 只读对比，整章回滚 |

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
| `features/chapters/SnapshotDiffScreen.tsx` | 快照对比：复用 `DiffView`，底部单按钮「回滚到此版本」（回滚前自动兼错）。 |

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

---

## 12. 原生选中菜单（已弃用 → 标题栏下方固定 AI 行）

> **最终形态（M8，2026-11-27）：不使用系统选中菜单。** 原生模块 `SelectionActionModule.kt` / `SelectionActionPackage.kt` / `src/native/selectionMenu.ts` **已删除**。
> 改为章节编辑器**标题栏下方固定一行 AI 动作条** `features/chapters/EditorAiBar`：每个 `group='menu'` 场景一个 chip，按 `run_mode` 派发——`polish` 打开 `PolishPopover`，`summary` 展开摘要面板。选区由 `<TextInput onSelectionChange>` 缓存到 `selectionRef`。
>
> **为何放弃系统菜单（据 Android 31 `FloatingToolbar.java` / `MenuBuilder.java` / `Editor.java` 源码核实）**
> - `FloatingToolbar` 的排序比较器把 `android.R.id.textAssist`（问小爱/智能助手）**恒置第一**，任何自定义项都无法排在它前面。
> - 比较器按 `showAsAction` 分档：`SHOW_AS_ACTION_ALWAYS` → 普通项 → `SHOW_AS_ACTION_NEVER`（默认）；且 `layoutMainPanelItems` 遇到 `requiresOverflow()`（= NEVER）的项就 `break`，全进「⋮」溢出。默认 `menu.add` 不设 `showAsAction`，故自定义项默认被塞进 ⋮。
> - `MenuBuilder.getOrdering` 对 order 高 16 位做「分类」校验；**负 order → `IllegalArgumentException` 崩溃**（MIUI 实测）。
> - 系统剪切/复制/粘贴/全选与第三方 `ACTION_PROCESS_TEXT`（词典/翻译）无法移除。
> - 结论：系统菜单能满足「可用」，但无法保证「自定义项在最前 / 干净可控」，故整体放弃，改用应用内常驻入口。
>
> **JS/选区注意**：RN 的 `TextInput` 无读取原生选区的 API，只能靠 `onSelectionChange` 缓存；`start===end`（光标）时**不要清空**缓存，否则用户点按钮时选区被收起会丢失目标。`handleChangeText`（编辑）与采纳后才清空。
>
> 以下 §12.1–§12.4 为历史设计/踩坑记录，**不再实现**。

> 历史（M0/M8 前）注意三处缺陷：
> 1. `findReactEditText` 只返回**第一个** `ReactEditText`（正文不生效）——需遍历全部输入框；
> 2. `install()` 每次都包一层 `customSelectionActionModeCallback`，重复调用会**重复添加菜单项**——需幂等；
> 3. 无法卸载——离开页面需能还原 callback。
> 另外菜单场景查询必须包含**全局场景**（`book_id = ? OR book_id IS NULL`），否则全局「润色」查不到。

目标（历史）：长按/选中文字后，系统菜单里直接出现场景名（现为 `scenes.group='menu'`）。

### 12.1 Kotlin（约 60 行）

```kotlin
// android/app/src/main/java/com/moxia/app/SelectionActionModule.kt
class SelectionActionModule(ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
  override fun getName() = "SelectionAction"

  @ReactMethod
  fun install(actionsJson: String) {
    val actions = JSONArray(actionsJson)
    val activity = currentActivity ?: return
    activity.runOnUiThread {
      val editText = findReactEditText(activity.window.decorView) ?: return@runOnUiThread
      val original = editText.customSelectionActionModeCallback
      editText.customSelectionActionModeCallback = object : ActionMode.Callback {
        override fun onCreateActionMode(mode: ActionMode, menu: Menu): Boolean {
          original?.onCreateActionMode(mode, menu) ?: run { }
          actions.forEachIndexed { i, a ->
            menu.add(Menu.NONE, MENU_ID_BASE + i, Menu.NONE, a.getString("label"))
              .setShowAsAction(MenuItem.SHOW_AS_ACTION_IF_ROOM)
          }
          return true
        }
        override fun onPrepareActionMode(mode: ActionMode, menu: Menu) =
          original?.onPrepareActionMode(mode, menu) ?: false
        override fun onActionItemClicked(mode: ActionMode, item: MenuItem): Boolean {
          val idx = item.itemId - MENU_ID_BASE
          if (idx < 0 || idx >= actions.length()) return original?.onActionItemClicked(mode, item) ?: false
          val action = actions.optJSONObject(idx) ?: return false
          emit("MoxiaSelection", Arguments.createMap().apply {
            putString("actionId", action.getString("id"))
            putString("text", editText.text.substring(editText.selectionStart, editText.selectionEnd))
            putInt("start", editText.selectionStart)
            putInt("end", editText.selectionEnd)
          })
          mode.finish()
          return true
        }
        override fun onDestroyActionMode(mode: ActionMode) { original?.onDestroyActionMode(mode) }
      }
    }
  }
  // findReactEditText: 递归 decorView，命中 com.facebook.react.views.textinput.ReactEditText
}
```

- 注册 `SelectionActionPackage` 并在 `MainApplication.kt` 里 `add(SelectionActionPackage())`。
- JS 侧 `src/native/selectionMenu.ts`：`NativeModules.SelectionAction.install(JSON.stringify(scenes))` + `DeviceEventEmitter.addListener('MoxiaSelection', …)`；场景变化时重新 `install`。

### 12.2 已知不确定性

`ReactEditText` 自身也会设置 `customSelectionActionModeCallback`（粘贴/分享等），直接覆盖有冲突风险。

M0 PoC 顺序：
1. **包装**（首选）：保存原 callback，先调原实现再 `menu.add`，`onActionItemClicked` 未命中时回落原实现（见上面代码）。
2. 直接覆盖：测剪切/复制/粘贴是否仍正常。
3. 降级：编辑器键盘上方浮动工具条（`KeyboardAvoidingView` + 选中状态监听），仅丢失「在系统菜单内」的形态。

**M0 结论（真机已验证）**：采用①包装方案**通过**。长按选中出现「润色」自定义项；系统项（剪切/复制/粘贴/翻译/搜索/分享/朗读等）保留且正常，属预期；「润色」回调携带选中原文与选区。无需降级。

### 12.3 菜单内容

由当前书 `scenes` 中 `group='menu'` 的全部场景生成（润色、生成摘要等），按 `run_mode` 派发：`polish` 打开章节内 `PolishPopover`（不切 Tab、不建会话），`summary` 展开摘要面板。

### 12.4 M8 实现结论（已整体弃用，仅作踩坑记录）

> **实测结论**：`order=0` 虽不崩溃，但默认 `menu.add` 不带 `showAsAction`（= `SHOW_AS_ACTION_NEVER`）会被 `FloatingToolbar` 归入「⋮」溢出，**排不到前面**；改用 `SHOW_AS_ACTION_ALWAYS` 又依赖 ROM 是否尊重（MIUI 不可靠）。加上 `textAssist`（问小爱）恒占首位、`ACTION_PROCESS_TEXT`（翻译等）不可移，最终**放弃系统菜单**，改应用内固定 AI 行。以下为放弃前的技术记录：

- **自定义项顺序**：`menu.add(Menu.NONE, itemId, CUSTOM_ORDER, label)`，`CUSTOM_ORDER = 0`（**非负**）。⚠️ **禁止负 order**——高 16 位变 0xFFFF 会 `IllegalArgumentException`（MIUI 实测崩溃）。但 order 仅在同档内生效，无法越过 `textAssist` 与溢出分档。
- **清理智能项**：对每个 `ReactEditText` 调用 `setTextClassifier(TextClassifier.NO_OP)`（API 26+，记录原值并在 `uninstall()` 还原，`onCreateActionMode` 再防御性设置一次），去掉「搜索 / 翻译 / 分享 / 智能选择」等分类项。
- **保留项**：剪切 / 复制 / 粘贴 / 全选（系统核心项）与第三方 `ACTION_PROCESS_TEXT` 动作（词典/翻译 App）无法移除，属 Android 限制。
- **幂等与还原**：每个 `ReactEditText` 仅包一层（`WeakHashMap`），刷新时清旧项（`ownedItemIds`）再按当前 actions 重建；`uninstall()` 还原 callback 与 classifier。
- **保存回调**：点击后携带 `{ actionId, text, start, end }`，JS 侧对照编辑器当前文本重新定位选区（见 M8 §L.1）。
- **JS 桥**：原生 `@ReactMethod` 为 void，`install/uninstall` 返回值不可 `.catch`（用 `ignoreError` 仅在真 Promise 时处理）。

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

- `system` 取 `ai/contextBuilder.buildSystem(db, sceneId)`（M7.5 起统一拼装：正文转名 + `## 关联内容` + `## 输出要求`，与场景预览一致），**不是**只取 `scene.system_prompt`；消息依次为 `system`（若有）→ 选区原文 `user` → 可选补充方向 `user`。
- 结果只写入 `state.result`，**不落库、不建快照**；「采纳」时才 `snapshotChapter('ai_adopt')` + 替换选区 + 关闭浮层。
- 可中止；关闭浮层即丢弃 state（无历史记录）。
- 复用 `lib/sse.ts`，不依赖 `conversationStore`。

### 11.9 摘要运行时（`ai/summaryRuntime.ts`）

- 摘要是**内置全局场景** `summary`（`group='menu'`、`run_mode='summary'`、`book_id IS NULL`、绑 `output_text`，固定 id `preset_scene_summary`），用户可在 设置 · 场景 改提示词/模型/高级参数。
- 与润色同构：`buildSystem(db, sceneId)` 组装 system（含 `@` 关联与 `## 输出要求`）+ `chooseModel` + `applySceneModelOverrides`；`chatOnce` 非流式。
- user = `章节标题 + 正文`（`buildSummaryMessages`，超 12k 静默截断）。
- **场景不感知章节**：编辑器（调用方）决定"对哪一章"，传入标题+正文，生成后写回 `chapters.summary/summary_at`；入口为标题下方固定 AI 行的常驻「摘要」chip（展开内联面板）。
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
5. 单事务写入，`idMap` 重映射所有外键（含 `scenes.target_category_id`、`scene_templates`、`scene_cards`）；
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

---

## 16. M0 任务清单（可直接执行，✅ 已完成真机验证）

1. ✅ 改名改包名（§3.1），`MainActivity` 组件名 `Moxia`。
2. ✅ 装依赖分三批（§2.3），每批后 `run-android`。
3. ✅ `App.tsx` 换成 `GestureHandlerRootView > SafeAreaProvider > BootGate > 4 Tab 骨架`，验证保活（切 Tab 后 TextInput 内容仍在）。
4. ✅ `src/db` 建库 + `migrations[0]` 全量 DDL + `seed`，启动打印 `user_version` 与预设数量（实测 分类 8/8 · 模板 13/13 · 场景 1/1）。
5. ✅ PoC ①：原生选中菜单（包装方案，通过）。
6. ✅ PoC ②：`reorderable-list` 拖拽静态列表（通过；改动后需 `--reset-cache` 整包重载）。
7. ✅ `react-native-marked` 渲染 `##`/列表 Markdown（注意其浅色模式硬编码白底，需覆盖 FlatList 背景）。
8. ✅ PoC ③：`react-native-svg` + GH 画 3 节点 2 边，拖动与缩放（通过）。
9. ✅ SSE：真端点跑通流式（DeepSeek，通过；输入需 `trim`）。
10. PoC 页保留在「设置 → PoC 实验台」，进入 M1 后可按需删除。
