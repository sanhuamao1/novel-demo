# 墨匣 Moxia · 开发计划

配套文档：`docs/PRODUCT.md`（需求）、`docs/TECH.md`（技术方案）、`docs/WIREFRAMES.md`（页面草图）、`docs/DATA.md`（数据字典 / 字段唯一源）、`DEVELOPMENT.md`（环境与构建）；索引见 `docs/README.md`。

---

## 0. 现状基线

| 项 | 状态 |
|---|---|
| 工程 | `E:\react-native-app`，RN 0.  .1 / React 1 .3 / 新架构，已在真机跑通 |
| 依赖 | 仅 `react-native-safe-area-context@5.5.2`，其余全部待装 |
| 代码 | 单文件 `App.tsx` 示例页，无 `src/` 目录 |
| 数据 | 无数据库、无迁移、无种子数据 |
| 文档 | `docs/` 三份文档已定稿（v3 模型） |

**结论**：从零搭骨架，M0 的工作量最大也最关键，必须先做通再往下推。

---

## 1. 总体策略

**纵向切片优先，横向铺开在后。**

1. 先打通「一条最短的可用链路」：能建书 → 能写章 → 能存 → 重启还在。
2. 再补「知识库」：分类 → 卡片 → 模板 → 关联 → 关系。
3. 最后接 AI：配置 → 拼接 → 流式 → 采纳。
4. 每一步都保持 `tsc --noEmit` + `eslint` 全绿、真机可跑，不留「跑不起来的中途状态」。

**不做的取舍**（v1 边界，见 PRODUCT §10）：自定义场景新建入口、续写/补写故事场景、章节上下文开关、大纲卷层级/时间线、富文本、Agent。

**数据结构以最新为准（开发阶段强约束）**：不做数据回填/兼容。预设分类、模板、场景或其行结构变化时，递增 `db/presets.ts` 的 `PRESET_VERSION`；`getDb()` 在迁移后检测到版本不一致即清空除 `ai_configs`（保留 API Key）外的业务表并重新 `seed()`。迁移只做 DDL，旧数据不迁移。必要时也可用 BootGate「清空数据」强制重建。

---

## 2. 阶段划分

| 阶段 | 目标 | 依赖 | 预估 |
|---|---|---|---|
| M0 | 骨架打底：改名、装依赖、DB、导航、三个 PoC | — | 2~3 天 |
| M1 | 书架 + 作品 + 章节（能写完一章并持久化） | M0 | 3~4 天 |
| M2 | 设定：分类 + 卡片 + 宫格 + 文档型 | M1 | 3~4 天 |
| M3 | Markdown：渲染、工具栏、模板、关联 chip | M2 | 3~4 天 |
| M4 | 关系：文本解析、行编辑器、SVG 关系图 | M2 | 4~5 天 |
| M5 | 大纲 Tab（最简两胶囊） | M2 | 1 天 |
| M6 | 快照引擎 + 差异视图（只读对比） | M1 | 3 天 |
| M7 | AI 基座：配置、SSE、提示词拼接、会话生命周期 | M3 | 4~5 天 |
| M7.5 | 场景管理：列表/编辑（提示词）、最终提示词预览（M  前置） | M7 | 1~2 天 |
| M  | AI 动作：润色浮层、卡片生成、摘要 | M7、M7.5 | 4~5 天 |
| M  | 灵感起书 + 蓝图预览 + 全局弹层 | M7、M  | 3~4 天 |
| M10 | 导出导入 | M  之后任意 | 2~3 天 |
| M11 | 打磨：空态、错误、性能、视觉 | 全部 | 3~5 天 |

M4/M5/M6 之间无强依赖，若想并行可调整顺序；M7 强依赖 M3（需要 Markdown 渲染卡片正文）。**M  强依赖 M7.5**（场景管理须先在 AI Tab 实测通过：改提示词 → 新建会话 → 请求 system 符合预期）。

---

## 3. M0 · 骨架打底

**目标**：真机上跑起一个带 5 Tab、能读写数据库的空壳，三个高风险 PoC 出结论。

### 3.1 改名与包名

- [ ] `app.json` → `{"name":"Moxia","displayName":"墨匣"}`
- [ ] `android/app/build.gradle`：`namespace` / `applicationId` → `com.moxia.app`
- [ ] Kotlin 目录 `java/com/testapp/` → `java/com/moxia/app/`，两个文件改 `package`
- [ ] `MainActivity.getMainComponentName() = "Moxia"`
- [ ] `strings.xml` → `app_name` = `墨匣`
- [ ] `package.json` name → `moxia`，version → `0.1.0`
- [ ] `npx react-native run-android` 验证启动

### 3.2 依赖（分三批，每批后 run-android）

```powershell
# 批 1：导航
npm i @react-navigation/native@7.5.2 @react-navigation/native-stack@7.21.1 `
      @react-navigation/bottom-tabs@7.22.0 react-native-screens@4.30.1 `
      react-native-gesture-handler@3.5.0 react-native-safe-area-context@5.11.1

# 批 2：动画与列表
npm i react-native-reanimated@4. .0 react-native-worklets@0.14.0 `
      react-native-reorderable-list@0.1 .3 react-native-svg@15.16.1

# 批 3：存储与其它
npm i @op-engineering/op-sqlite@15.1.6 react-native-marked@ .3.4 `
      react-native-sse@1.2.1 diff@5.2.0 react-native-share@12.3.1 `
      @react-native-documents/picker@12.1.0 react-native-file-access@4.0.4
```

- [ ] `babel.config.js` 加 `plugins: ['react-native-worklets/plugin']`（必须是最后一项）
- [ ] 每批装完 `npx react-native start --reset-cache` + `run-android`
- [ ] 批 2 失败 → 退回 reanimated 3.x 并记录
- [ ] 批 3 装完后验证 `openDatabase`、`Markdown` 渲染、`Share.open` 均不崩

### 3.3 入口与导航

- [ ] `App.tsx` → `GestureHandlerRootView > SafeAreaProvider > BootGate > NavigationContainer > RootNavigator`
- [ ] `src/nav/RootNavigator.tsx`：Shelf / Main / BookForm 三态
- [ ] `src/nav/MainTabs.tsx`：5 Tab，`lazy:false, freezeOnBlur:false`
- [ ] 每个 Tab 内独立 `createNativeStackNavigator`
- [ ] `src/nav/types.ts`：`RootStackParamList` / `TabParamList`
- [ ] **保活验证**：Tab1 放 TextInput 输入文字 → 切 Tab2 → 切回，内容仍在

### 3.4 数据库

- [ ] `src/db/db.ts`：`open()` 单例 + `PRAGMA journal_mode/WAL, foreign_keys`
- [ ] `src/db/migrations.ts`：`user_version` 驱动，`migrations[0]` = 全量 DDL（见 `src/db/migrations.ts`）
- [ ] `src/db/seed.ts`：  预设分类 +   骨架模板 + 4 提示词片段 + 1 全局场景
- [ ] `BootGate` 在启动时执行 migrate + seed，失败渲染错误页（重试 / 清空数据）
- [ ] 启动打印 `user_version` 与各表条数，核对种子数量

### 3.5 三个 PoC（结论必须写进 `docs/TECH.md` 的风险表）

| PoC | 验证内容 | 失败兜底 |
|---|---|---|
| ① 原生选中菜单 | 包装 `customSelectionActionModeCallback`，菜单出现自定义项，且剪切/复制/粘贴仍正常 | 键盘上方浮动工具条 |
| ② 拖拽排序 | `reorderable-list` 在真机拖动 5 项静态列表 | 长按菜单上移/下移 |
| ③ SVG 关系图 | 3 节点 2 边，拖动单节点、双指缩放、点节点回调 | 降级为纯列表视图 |

- [ ] PoC ① 通过 / 降级
- [ ] PoC ② 通过 / 降级
- [ ] PoC ③ 通过 / 降级
- [ ] SSE 冒烟：设置页临时按钮，用一套真端点跑通流式并打印增量

### 3.6 验收

```powershell
npx tsc --noEmit
npx eslint .
npx jest
npx react-native run-android
```

- [ ] 真机启动进书架（空态）不崩
- [ ] 5 Tab 可切、保活生效
- [ ] DB 建库成功、种子数量正确
- [ ] 三个 PoC 有明确结论

---

## 4. M1 · 书架 + 章节

**目标**：能建书、写章、自动保存、重启后内容还在。

### 4.1 数据访问层

- [ ] `src/db/repos/books.ts`：`create/list/get/rename/delete/updateStatus`
- [ ] `src/db/repos/chapters.ts`：`create/list/get/updateContent/updateTitle/updateStatus/reorder/delete`
- [ ] `src/db/repos/settings.ts`：`get/set`（`currentBookId` 等）
- [ ] `src/lib/id.ts`（12 位随机）、`src/lib/wordcount.ts`、`src/lib/hash.ts`

### 4.2 书架

- [ ] `ShelfScreen`：网格卡片（书名首字 + 名称 + 状态 + 字数 + 相对时间）
- [ ] 有作品时：右上角两个图标按钮（AI 起书 / 新建作品），**不再放网格尾占位卡**
- [ ] 空态：两张紧凑卡片（手动新建 / AI 起书，图标 + 标题 + 一行灰字），无大标题与按钮
- [ ] 长按：重命名 / 导出（占位）/ 删除（二次确认）
- [ ] `BookFormScreen`：书名必填 + 状态
- [ ] **建书事务**：复制   分类 → 为作品/世界观各建一张空卡片 → 复制 5 个本书场景 → 绑定分类 `scene_id`、场景骨架模板、「作品」上下文卡片
- [ ] 选中写入 `currentBookId`，启动时读取并直达工作台

### 4.3 章节

- [ ] `ChapterListScreen`：序号 / 标题 / 状态点 / 字数 / 摘要首行
- [ ] 状态筛选（全部/草稿/完成/待改）+ 搜索（标题 + 正文 LIKE）
- [ ] 拖拽排序（PoC ② 方案），`sort` 浮点批量写回
- [ ] `ChapterEditorScreen`：标题可点改、状态切换、字数实时
- [ ] 自动保存：2s 防抖 + blur/切 Tab/退后台 flush
- [ ] 长按菜单：重命名 / 复制为新章 / 删除 / 标记状态

### 4.4 验收

- [ ] 断网全程可用
- [ ] 输入 3000 字 → 杀进程 → 重启，内容不丢
- [ ] 拖拽 10 章后重启，顺序保持
- [ ] `tsc` / `eslint` 全绿

---

## 5. M2 · 设定（分类 + 卡片）

### 5.1 数据层

- [ ] `repos/categories.ts`：`listByPlacement/update/delete/countCards`
- [ ] `repos/items.ts`：`listByCategory/get/create/update/delete/copy`
- [ ] `repos/relations.ts`：`getText/setText`（分类级）
- [ ] `repos/templates.ts`：`listByKind/get/update`

### 5.2 宫格首页

- [ ] `LoreHomeScreen`：4 列宫格，只显示 `placement='lore'`
- [ ] 块 = 图标 + 名称 + 卡片数（0 不显示）
- [ ] 每块显示分类名称；点击任意分类进入统一分类页
- [ ] 「＋ 新建分类」块

### 5.3 分类列表与卡片

- [ ] `CategoryListScreen`（统一分类页）：顶部分类切换器（点开 4 列宫格选分类）；卡片列表（标题 + 正文前 60 字，剥 Markdown 符号）
- [ ] 头部右侧操作区：[卡片/关系] 图标切换（开启关系时才显示）+ 搜索 + [＋]
- [ ] `＋` 小菜单：新建卡片 / AI 生成（M  前先置灰）
- [ ] 长按卡片：重命名 / 复制 / 删除
- [ ] `ItemEditScreen`：名称 + 正文（纯 TextInput，M3 再接 Markdown）+ 只读关系区（M4 接数据）
- [ ] 文档型分类：在同页内联编辑（无标题），「源码/预览」在头部右侧
- [ ] `CategoryEditScreen`：名称、图标、视图、关系开关与方向、绑定生成场景；预设只读项按 PRODUCT §3.1

### 5.4 验收

- [ ]   个分类正确显示在对应位置（6 设定 + 大纲/事件不进宫格）
- [ ] 新建/编辑/删除卡片正常，删除分类级联删卡片
- [ ] 作品改名同步到书架

---

## 6. M3 · Markdown 与模板

### 6.1 渲染

- [x] `components/MarkdownView.tsx`：封装 `react-native-marked`，深色样式覆盖 `##`/`###`/列表/引用/hr
- [x] 预处理：`resolveRefNames` → `maskRefs`（占位符）→ 渲染 → 还原 chip
- [x] 不支持的语法（图片/HTML）顶部黄色提示条（表格已支持渲染）

### 6.2 工具栏

- [x] `lib/mdInsert.ts`：`toggleHeading/toggleUnordered/toggleOrdered/insertRef/insertSnippet` + `lineStartOf`
- [x] 单测覆盖：无选区 / 单行 / 多行 / 同级去 / 跨级换 / 行中光标
- [x] `components/MarkdownToolbar.tsx`：`##` `###` `-` `1.` `@` + 场景页额外 `模板`
- [x] RN 接线：受控 `selection` + `onSelectionChange`，插入后 `requestAnimationFrame` 复位，按钮不失焦
- [x] 卡片编辑页接入源码/预览切换；工具栏仅源码态

### 6.3 模板

- [x] `TemplateListScreen`：「骨架 / 提示词」Tab + 两列网格 + 用量胶囊（图标 + 数量）
- [x] `TemplateEditScreen`：纯源码 + 工具栏（无 `@`/`模板`）
- [x] 新建卡片时按分类 `card_template_id` → `md_templates` 预填正文（分类编辑页绑定，与场景解耦）

### 6.4 关联

- [x] `lib/refs.ts`：`findRefs/insertRef/removeRef/rewriteName/demoteRefs`（含 `\|` `\]` 转义）
- [x] `RefPicker`：分类分页 + 搜索，选中插入
- [x] `RefChip` + `RefPopover`：点 chip 渲染被引用卡片正文，`✕` 删源码段
- [x] 删除卡片时 `demoteRefs` 扫全书卡片正文 + 模板，提示影响 N 处
- [x] 改名时同步 `relations_text` 与正文显示名，提示 N 处

### 6.5 验收

- [x] 工具栏智能切换全部行为符合 PRODUCT §5.  表格
- [x] 插入关联 → 预览成 chip → 点开 popover → `✕` 删除 → 源码正确
- [x] 删被引用卡片后引用变纯文本且提示数量

---

## 7. M4 · 关系 ✅（已完成，见 `docs/M4.md`）

> 详细实施：`docs/M4.md`（最终交互见其 §K）。

- [x] `lib/relations.ts`：`parseRelations/serializeRelations/rewriteRelationName/relationsOfItem`
- [x] 单测：三种写法、错误行保留、改名不误伤描述
- [x] `RelationRow`：方向选择 + A/B 选择 + 描述 + 更多菜单，按分类配置显隐
- [x] 关系区默认**收起**，点标题展开；收起时图占满
- [x] `lib/graphLayout.ts`：`ring` / `bfsLayers` / `edgePath`
- [x] `components/RelationGraph.tsx`：SVG 节点/边/箭头，GH 拖拽 + 缩放 + 平移（画布锁定模式）
- [x] 位置持久化 `graph_layout_json`（防抖 300ms）+ 「重新布局」
- [x] 只读关系区接入 `ItemEditScreen`

**验收**：人物可 `→/—` 选向并带描述；地点只能 `—`；组织只能 `→` 带描述；不存在的名称标红且图中跳过。

---

##  . M5 · 大纲 Tab ✅（已完成，见 `docs/M5.md`）

> 详细实施：`docs/M5.md`（最终形态见其 §J）。

- [x] `OutlineHomeScreen`：顶部胶囊由 `placement='outline'` 生成（事件已并入 outline）
- [x] 每个胶囊 = 该分类卡片列表（独立精简页，编辑复用 `ItemEditScreen`）
- [x] 新建 / 搜索 / 编辑 / 删除
- [x] 不做卷层级、时间线、章节关联

---

##  . M6 · 版本历史 + 差异视图（只读对比）✅（已完成，见 `docs/M6.md`）

> 详细实施：`docs/M6.md`。

- [x] `repos/versions.ts`：`createFromChapter/list/get/setNote/delete`
- [x] 触发点：`manual`（编辑器菜单「存为版本」）、`rollback`（回滚前勾选存版本）、`ai_adopt`/`import`（M /M10 调用）
- [x] `VersionListScreen`：当前正文 + 版本列表（备注/字数为首行，时间次行）；点按=对比当前、长按=菜单（与另一版本对比/修改备注/删除）
- [x] `lib/diff.ts`：`buildDiff/applyDiff`（段落切块 + 行内配对 + 折叠阈值 3）+ `src/types/diff.d.ts`
- [x] 单测：切块、折叠边界、行内区间、`applyDiff` 各分支、id 稳定
- [x] `DiffView` + `DiffBlock`：单栏内联（红删在上/绿增在下）
- [x] `VersionDiffScreen`：只读、无勾选、底部「回滚到此版本」+ 确认框「先存当前」勾选
- [x] 编辑器头部菜单（存为版本 / 版本历史 / AI 待开发）+ 聚焦重载刷新
- [x] 底部 Tab 栏按层级显隐：仅一级页显示，更深页隐藏（含本章版本页）

**验收**：手动存为版本进入列表；对比（对当前/版本间）正确；回滚（勾选则先存）正确。

---

## 10. M7 · AI 基座 ✅（已完成，见 `docs/M7.md`）

> 详细实施：`docs/M7.md`（含追加实现 §L：厂商预设 / 高级参数 / 上次使用）。

### 10.1 配置

- [x] `AiConfigListScreen` / `AiConfigEditScreen`：一行=一个厂商（DeepSeek / Agnes / 自定义），厂商名下挂模型数组；Key/温度/max_tokens + 头部测试/保存图标
- [x] 厂商预设预填 BaseURL（始终显示可编辑）；「自定义」可填厂商名称；模型数组纯增删（首个即主模型）+ 「从接口拉取 /models」
- [x] 无「默认」概念：AI Tab 记住上次使用的模型（`app_settings.aiLastModel`）用于预选
- [x] 高级参数：`top_p`（通用）；DeepSeek 思考模式与强度（low/high/max）
- [x] `lib/sse.ts`：EventSource 封装，首字 30s / 空闲 60s 超时、可中止、`[DONE]` 处理、非流式退化；纯函数拆到 `lib/aiRequest.ts`

### 10.2 提示词拼接

- [x] `ai/contextBuilder.ts`：按 TECH §11.2 拼装（默认对话 → 无 system）
- [x] 单测：模板段、卡片分组、关系行筛选、`cards` 格式注入、`buildSystem(null)` 为空

### 10.3 会话生命周期

- [x] `repos/scenes.ts`：`listByType/get/updatePrompt/setTemplates/setCards`
- [x] `repos/aiSessions.ts`：`findEmpty/create/list/hasMessages/setSnapshot/setTitle/setModel/delete/pin`
- [x] `ai/conversationStore.ts`：`openSession`（复用空会话）/ `send`（首条消息冻结 + 定标题）/ 中止 / 增量 flush 120ms
- [x] 单测：复用空会话、冻结后改场景不影响、标题三态

### 10.4 UI

- [x] `AiTabScreen`：气泡列表；头部标题 + 搜索 + [＋]；场景/模型 chip 位于输入行上方（两态、锁定后静默）
- [x] `SessionSwitcherSheet`：单列、只列 `turn_count > 0`、搜索/置顶/重命名/删除
- [x] 场景/模型 Popover（锚定 chip，向上展开）：场景为联级两列 `CascadePopover`（默认对话 / 生成器→卡片场景 / 灵感起书）；模型按厂商分组
- [x] 未读红点（`unread`）+ 进入清除

**验收**：点＋ → 空会话 → 选场景 → 输入 → 流式返回文本；再点＋ 复用同一空会话；发过消息后 chip 只读（点击无提示）。

---

## 10.5. M7.5 · 场景管理（M  前置）✅（已完成，见 `docs/M7.5.md`）

> 详细实施：`docs/M7.5.md`。M  几乎全部基于场景，故先单独把「场景」做成一等对象；**验收全部在 AI Tab 面板实测**，通过后再进 M 。

### 10.5.1 提示词拼接改造

- [x] `lib/refs.ts` 扩展：双类型 `[[c:id|名]]`（卡片）/ `[[t:id|名]]`（骨架模板）解析/mask/改名/降级
- [x] `ai/contextBuilder.ts` 重写：正文（refs→名称）+ `## 关联内容`（每条 `### 分类 · 标题` / `### 模板 · 名称` + 代码块，按正文首次出现）+ `## 输出要求`（绑输出模板）
- [x] 取消 `scene_templates`/`scene_cards` 与关系文本自动拼接（改为 `@` 关联）
- [x] 单测：关联去重与顺序（正文首次出现、卡片与模板混合）、围栏自动加长、输出要求拼接

### 10.5.2 数据层

- [x] 迁移 v5：`scenes +output_template_id`（→`md_templates.kind='output'`）、`+scene_model_json`
- [x] `md_templates.kind` 增 `'output'`；种子新增「卡片」「纯文本」两条（模板总数 15）
- [x] 润色转**全局**（删本书 polish、`GLOBAL_SCENES` 增 polish）；生成场景提示词内置 `@` 骨架；建书不再写 `scene_templates/scene_cards`、不复制 polish
- [x] `db/repos/scenes.ts`：`listAllScenes` / `listUsageCounts` / `createScene` / `updateScene`（内置只写 prompt 与场景级模型）/ `deleteScene` / 用途写入（菜单/卡片/灵感起书）
- [x] 纯函数 `canEditSceneField`（内置只读）+ 单测；分类页删除「生成场景」
- [x] `PRESET_VERSION` + `syncPresetData`：版本变化时清空业务数据（保留 `ai_configs`）并重建，不做回填

### 10.5.3 UI

- [x] `SceneListScreen` 双 Tab：**场景**（卡片列表，内置锁图标、用量>0 才显示、可新建自定义）/ **配置**（菜单多选 + 分类→场景 + 灵感起书单选）
- [x] `SceneEditScreen` 双 Tab：**基础信息**（名称/归属/输出类型/模型+高级参数；仅名称/输出类型对内置只读；高级参数默认收起）/ **系统提示词**（上方只读关联 chip、下方编辑；预览仅显示拼装后的最终 system）
- [x] 模板页第三个 Tab「输出要求」（`kind='output'`，名字「卡片」「纯文本」）
- [x] 场景级模型 `scene_model_json` 接入运行时（绑定具体模型 `configId` + `model`，参数有值覆盖厂商级；未绑定保留会话模型）
- [x] 设置宫格「场景」跳转 `SceneList`；导航注册两屏

### 10.5.4 决策

- `type` 只表示用途，不参与拼装；同一场景本期只归一个用途（配菜单会移除其分类绑定）。
- 内置场景名称/归属/输出类型只读；系统提示词与场景级模型（含高级参数）可编辑；不可删。自定义可编辑可删。
- 卡片解析（M ）看输出模板 `builtin_key`（`output_cards`），不看文案。
- 开发阶段清库重建（不做数据回填）：`PRESET_VERSION` 变化时自动清空业务数据（保留 `ai_configs`）并重新 seed。

**验收（AI Tab 实测）✅ 已通过**：改「润色」提示词（含 `@`）→ 新会话请求 system 与预览一致（关联转名 + `## 关联内容` + `## 输出要求`）；改输出模板「卡片」→ 生成场景 `## 输出要求` 随之变；场景级绑定模型与 `top_p` 覆盖厂商默认；已冻结会话不受影响。可进入 M 。

---

## 11. M  · AI 动作

> 详细实施：`docs/M .md`（前置：M7.5 场景管理已完成）。**代码已实现（2026-11-27），真机验收项见 M  §K。**

- [x] `PolishPopover` + `ai/polishRuntime.ts`：上原文/下结果/输入框，覆盖式生成，中止，采纳 = 快照 + 替换选区 + 关闭，不落库
- [x] 标题栏下方固定 AI 行（`EditorAiBar`）：每个菜单场景一个 chip + 常驻「摘要」chip + 选区捕获；系统选中菜单不参与（见 原系统菜单方案（已废弃））
- [x] `cards` 解析（`lib/cards.ts`）：只认 `{items:[...]}`，JSON 容错 + 字段别名
- [x] 卡片回复渲染（展示部分）：`MessageBubble` 读 `meta_json.outputTemplateKey='output_cards'` → `CardReply`（标题可折叠、默认全展开、正文 Markdown/chip）；流式期间显示「正在生成卡片…」；非卡片助手气泡带复制图标
- [x] 卡片回复采纳：逐张/全选 + 同名冲突（覆盖/另存/跳过 + 全部应用）+ 归属「场景绑定分类 → 卡片分类名称匹配 → 手选」（`lib/adoptCards.ts`）
- [x] 「作品」卡片采纳时同步 `books.title`（正文 `status` 无来源则保持不变）
- [x] 章节摘要 = 内置全局场景 `summary`：用户可改提示词/模型/`@` 关联；入口为头部 AI 行常驻「摘要」chip（展开内联面板），写 `chapters.summary`
- [x] 反馈与动效：顶部深色 `Toast`（替代系统 `Alert`）、`ChoiceDialog`（未保存离开三选一）、`GeneratingIndicator`（三点呼吸）、`EmptyState` 收敛为单行灰字；AI Tab 发送改为纸飞机图标

**验收**：五个动作可用（润色、卡片生成、摘要、自由对话、模型切换）；润色采纳后快照正确生成。

---

## 12. M  · 灵感起书

- [ ] 书架「AI 帮我起书」→ 全局会话弹层（只列全局场景）
- [ ] `book_idea` 场景：多轮问答，system = 提示词 +   份骨架 + cards 格式约束
- [ ] `BlueprintPreviewScreen`：按分类分组的卡片勾选列表 + 关系行块 + 全选 + 创建
- [ ] `lib/blueprint.ts`：卡片集解析 + `categoryName` → 分类名称匹配 + 建书事务（book /   分类 / 卡片 / 关系文本 / 5 场景）
- [ ] 未勾选不落库；继续对话覆盖当前蓝图消息

**验收**：一段对话跑完整本书，包含作品/世界观文档、人物/地点/组织/物品卡片、大纲/事件卡片、关系文本。

---

## 13. M10 · 导出导入

- [ ] `lib/backup.ts`：`buildBackupJson`（含 sceneTemplates/sceneCards，Key 可选）
- [ ] `lib/share.ts`：<2MB 走 base64 data-url；≥2MB 走临时文件
- [ ] TXT / Markdown 导出（可附带设定集、关联替换为纯名）
- [ ] 导入：pick → 读文件 → 校验 `app`/`schemaVersion` → 冲突策略 → `import` 快照 → 事务写入 + `idMap`
- [ ] 导入结果页：分类数 / 卡片数 / 关系行数 / 未匹配项

**验收**：导出一部含 1  章 + 25 卡片的书，清空数据后导入，内容与关系完整还原。

---

## 14. M11 · 打磨

- [ ] 全局空态与骨架屏统一
- [ ] 错误重试与耗时提示；AI 断流保留 + 继续
- [ ] 长文性能：5 万字章节提示拆章；卡片正文 >2 万字提示拆分
- [ ] 关系图 > 0 节点提示切卡片视图
- [ ] 深色视觉统一（tokens 收口，无散落色值）
- [ ] 真机连续写作 1 小时不卡、不闪退

---

## 15. 关键技术决策速查

| 决策 | 结论 | 出处 |
|---|---|---|
| 存储 | op-sqlite 单库，无 MMKV/AsyncStorage | TECH §2 |
| 导航 | React Navigation 7，每 Tab 独立栈 + 全保活 | TECH §6.3 |
| 动画 | reanimated 4 + worklets 0.14（babel 插件最后一项） | TECH §3.2 |
| 拖拽 | reorderable-list（失败降级长按上移下移） | TECH §2.1 |
| Markdown | react-native-marked + 占位符法处理关联语法 | TECH § .2 |
| 关系图 | react-native-svg 自绘 + GH 手势 | TECH § .6 |
| diff | diff@5.2.0（CJS） | TECH §2.1 |
| 润色 | 一次性浮层，不落会话、不落库；入口＝标题栏下方固定 AI 行 | TECH §11.  |
| 摘要 | 内置全局场景 `summary`（可改提示词/模型）；入口＝AI 行「摘要」chip 内联面板 | TECH §11.  |
| 反馈 | 顶部深色 `Toast`（替代系统 `Alert`）+ `ConfirmDialog`（二元）+ `ChoiceDialog`（N 选一） | TECH §11.10 |
| 会话 | 空会话可复用；首条消息冻结 system 并锁场景 | TECH §11.3 |
| 模板 | 骨架（分类预填 `card_template_id` + 场景绑定 `scene_templates` 两条独立链路）/ 提示词片段（手插） | TECH § .7 |

---

## 16. 风险与回退

| 风险 | 触发概率 | 回退方案 |
|---|---|---|
| reanimated 4 + worklets 版本冲突 | 中 | 退 reanimated 3.x，重新装 reorderable-list 兼容版本 |
| 系统选中菜单不可控（`textAssist` 恒第一 / 默认项进「⋮」/ 负 order 崩溃 / 核心项不可移） | **已发生** | **已落地**：放弃系统菜单，改标题栏下方固定 AI 行（`EditorAiBar`），见 原系统菜单方案（已废弃） |
| `react-native-marked` 深色样式定制受限 | 中 | 自写极简 Markdown 渲染器（仅 `##`/`###`/列表/hr） |
| op-sqlite 新架构问题 | 低 | 退 AsyncStorage + 文件分片（失去关系图查询便利） |
| 大 base64 导出内存 | 中 | 强制走临时文件；再不行分卷导出 |
| 长章 TextInput 卡顿 | 中 | 提示拆章；必要时分块渲染 |

---

## 17. 提交节奏建议

每个里程碑至少 3 次提交，保持粒度可回滚：

```
feat(M0): 改名改包名并接入导航骨架
feat(M0): 建库、迁移与种子数据
chore(M0): 三个 PoC 结论记录
feat(M1): 书架与作品创建事务
feat(M1): 章节 CRUD 与自动保存
...
```

约束：
- 每次提交前 `npx tsc --noEmit && npx eslint .` 必须全绿
- 原生依赖变更单独一次提交，并在 `DEVELOPMENT.md` 记一行
- PoC 结论写回 `docs/TECH.md` 风险表，不留口头结论

---

## 1 . 第一天可执行清单（M0 上半）

```powershell
# 1. 改名改包名（API 见 §3.1），然后：
npx react-native start --reset-cache   # 终端 1
npx react-native run-android           # 终端 2

# 2. 装导航批
npm i @react-navigation/native@7.5.2 @react-navigation/native-stack@7.21.1 `
      @react-navigation/bottom-tabs@7.22.0 react-native-screens@4.30.1 `
      react-native-gesture-handler@3.5.0 react-native-safe-area-context@5.11.1
npx react-native run-android

# 3. 写 5 Tab 空骨架 + 保活验证
# 4. 装批 2、改 babel、验证拖拽 PoC
```

完成标志：真机出现 5 个空 Tab，切 Tab 后 TextInput 内容保留，`tsc`/`eslint` 全绿。


