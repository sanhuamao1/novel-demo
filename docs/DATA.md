# 数据字典（DATA.md）

> **字段的唯一事实源。** `PRODUCT.md` 讲需求与行为、`TECH.md` 讲架构与实现、`WIREFRAMES.md` 讲页面草图，**字段语义一律以本文为准**。
> 权威 DDL 见 `src/db/migrations.ts`（含历史迁移）；本文只描述**迁移后的当前形态**。

---

## 0. 通用约定

- **主键 `id`**：`TEXT`，`lib/id.ts` 生成 12 位随机串；预设行例外，用确定性 id（见 §5）。
- **时间戳**：`created_at` / `updated_at` 为毫秒 `INTEGER`。
- **排序**：`sort` 为 `REAL`；新行取当前最大值 +1，拖拽后按 0..n-1 批量重写。
- **布尔**：以 `INTEGER 0/1` 存储。
- **预设识别**：全局预设行（模板/场景）靠**确定性 id** 定位（见 §5）；书级分类用 `preset_key` 列存内置 key（取代旧 `is_preset`）；模板表的历史列已于 v7 删除。
- **开发期重置策略**：`db/presets.ts` 的 `PRESET_VERSION` 变化时，`getDb()` 清空全部业务表并重播种，**仅保留 `ai_configs`（API Key）**；不做数据回填。行结构变更应递增该版本。

---

## 1. 表总览

| 表 | 用途 | 关键外键 |
|---|---|---|
| `books` | 书籍容器 | — |
| `chapters` | 章节正文与摘要 | `book_id → books` |
| `chapter_snapshots` | 章节版本快照 | `chapter_id → chapters` |
| `md_templates` | Markdown 骨架模板（内置带 `key`） | — |
| `ai_configs` | AI 厂商与模型配置 | — |
| `presets` | 用户预设（能力 + 关联 + 片段 + 模型） | `book_id → books` |
| `prompt_snippets` | 快捷提示词片段 | `book_id → books` |
| `lore_categories` | 分类（设定/大纲/事件） | `book_id → books`、`card_template_id → md_templates`、`card_gen_preset_id → presets` |
| `lore_items` | 卡片（标题 + Markdown 正文） | `book_id → books`、`category_id → lore_categories` |
| `ai_sessions` | AI 会话 | `book_id → books`、`preset_id → presets`、`ai_config_id → ai_configs` |
| `ai_messages` | 会话消息 | `session_id → ai_sessions` |
| `app_settings` | 键值设置 | — |
| ~~`scenes`~~ | **v11 删除**：改为能力（代码）+ 预设（表） | — |
| ~~`scene_templates`~~ / ~~`scene_cards`~~ | **v11 删除** | — |

---

## 2. 字段字典

> 「可变」列：`写` = 用户/运行时写入；`只读` = 创建后不改；`派生` = 由别处计算/镜像。

### books

| 字段 | 类型 | 含义 | 可变 |
|---|---|---|---|
| `id` | TEXT PK | 书籍 id | 只读 |
| `title` | TEXT | 书名 | 写（书架重命名） |
| `status` | TEXT | `writing` / `done` / `archived` | 写 |
| `sort` | REAL | 书架顺序 | 写 |
| `created_at` / `updated_at` | INTEGER | 时间戳 | 派生 |

### chapters

| 字段 | 类型 | 含义 | 可变 |
|---|---|---|---|
| `id` | TEXT PK | 章节 id | 只读 |
| `book_id` | TEXT FK | 所属书 | 只读 |
| `title` | TEXT | 章节标题 | 写 |
| `content` | TEXT | 正文（纯文本，不解析 Markdown） | 写 |
| `status` | TEXT | `draft` / `done` / `revise` | 写 |
| `word_count` | INTEGER | 去空白字数 | 派生 |
| `summary` | TEXT? | AI 摘要（单章） | 写 |
| `summary_at` | INTEGER? | 摘要生成时间 | 写 |
| `volume_id` | TEXT? FK | 所属篇（`lore_items` 篇纲卡片 id）；空 = 未分篇，删篇置空不删章 | 写 |
| `sort` | REAL | 章节顺序 | 写 |
| `created_at` / `updated_at` | INTEGER | 时间戳 | 派生 |

### chapter_snapshots

| 字段 | 类型 | 含义 | 可变 |
|---|---|---|---|
| `id` | TEXT PK | 快照 id | 只读 |
| `chapter_id` | TEXT FK | 所属章节 | 只读 |
| `content` | TEXT | 快照正文 | 只读 |
| `word_count` | INTEGER | 快照字数 | 只读 |
| `content_hash` | TEXT | 正文哈希（去重） | 只读 |
| `trigger` | TEXT | `manual` / `rollback` / `ai_adopt` / `import` | 只读 |
| `note` | TEXT? | 备注 | 只读 |
| `locked` | INTEGER | 是否锁定 | 写 |
| `created_at` | INTEGER | 创建时间 | 只读 |

### md_templates

| 字段 | 类型 | 含义 | 可变 |
|---|---|---|---|
| `id` | TEXT PK | 预设为 `preset_tpl_<key>`，自定义为随机 | 只读 |
| `name` | TEXT | 模板名 | 写 |
| `kind` | TEXT | `skeleton`（骨架）/ `output`（输出模板） | 只读 |
| `content` | TEXT | Markdown 正文 | 写 |
| `is_preset` | INTEGER | 是否内置 | 只读 |
| `sort` | REAL | 顺序 | 写 |
| `created_at` / `updated_at` | INTEGER | 时间戳 | 派生 |

> 无 `builtin_key` 列（v7 已删除）；`kind='output'` 内置两条：`preset_tpl_output_cards`（卡片）/ `preset_tpl_output_text`（纯文本），以 id 判定。

### ai_configs

| 字段 | 类型 | 含义 | 可变 |
|---|---|---|---|
| `id` | TEXT PK | 配置 id | 只读 |
| `name` | TEXT | 厂商显示名 | 写 |
| `base_url` | TEXT | API 基址 | 写 |
| `api_key` | TEXT | 密钥（唯一在重置时保留的数据） | 写 |
| `model` | TEXT | 默认模型（= `models_json[0]`） | 写 |
| `models_json` | TEXT | 可选模型 id 数组，如 `["deepseek-flash"]`（v3 引入） | 写 |
| `temperature` | REAL | 默认温度 | 写 |
| `max_tokens` | INTEGER | 默认上限 | 写 |
| `extra_json` | TEXT | 厂商预设/差异参数（见 §4） | 写 |
| `sort` | REAL | 顺序 | 写 |
| `created_at` / `updated_at` | INTEGER | 时间戳 | 派生 |

> 无 `is_default` 列（v4 删除）；「上次使用」记在 `app_settings.aiLastModel`。

### ~~scenes~~（v11 删除）

v11 起删除 `scenes` / `scene_templates` / `scene_cards`，改为「能力（代码）+ 预设（表）」。
详见 `REFACTOR_CAPABILITIES.md`。

### presets（v11）

用户从一次对话保存的配置；只属于一本书。

| 字段 | 类型 | 含义 | 可变 |
|---|---|---|---|
| `id` | TEXT PK | 随机 id | 只读 |
| `book_id` | TEXT NOT NULL FK | 所属书（级联删除） | 只读 |
| `name` | TEXT | 预设名 | 写 |
| `icon` | TEXT | 图标键（空则回退能力图标） | 写 |
| `capability_key` | TEXT | 绑定的能力 key（见 `lib/capabilities.ts`） | 写 |
| `instruction` | TEXT | 补充指令（追加到能力 prompt 后） | 写 |
| `attachments_json` | TEXT | `ContentRef[]` 关联内容（见 §4 `ContentRef`） | 写 |
| `snippet_ids_json` | TEXT | `prompt_snippets.id[]` | 写 |
| `model_json` | TEXT | 预设级模型覆盖（见 §4） | 写 |
| `sort` | REAL | 顺序 | 写 |
| `created_at` / `updated_at` | INTEGER | 时间戳 | 派生 |

### prompt_snippets（v11）

快捷提示词片段，点击填入输入框（第一版不改写 system）。

| 字段 | 类型 | 含义 | 可变 |
|---|---|---|---|
| `id` | TEXT PK | 随机 id | 只读 |
| `book_id` | TEXT? FK | `NULL` = 全局；否则属于本书 | 只读 |
| `name` | TEXT | 片段名 | 写 |
| `content` | TEXT | 正文 | 写 |
| `sort` | REAL | 顺序 | 写 |
| `created_at` / `updated_at` | INTEGER | 时间戳 | 派生 |

### 关联内容 ContentRef（v11）

落库的关联统一为三种（不再有 document / categoryKey 变体）：

```ts
type ContentRef =
  | { kind: 'card'; id: string }                 // lore_items（含文档卡）
  | { kind: 'template'; id: string }             // md_templates
  | { kind: 'chapter'; id: string | 'current' }; // 'current' = 本章（运行时解析）
```

能力在代码里用「语义层」`CapabilitySource` 描述默认关联，建会话 / 存预设时由
`resolveSources` 解析成 `ContentRef[]` 落库：`template.key` → 模板 id；`bookDoc.key`
→ 本书该分类的文档卡 id；`chapter` → `{kind:'chapter', id:'current'}`。

### lore_categories

| 字段 | 类型 | 含义 | 可变 |
|---|---|---|---|
| `id` | TEXT PK | 分类 id | 只读 |
| `book_id` | TEXT? FK | 所属书（预设无全局行，建书时复制） | 只读 |
| `name` | TEXT | 分类名 | 写 |
| `icon` | TEXT | 图标键（空则回退 `file`；预设默认见 §4） | 写 |
| `placement` | TEXT | `lore`（设定）/ `outline`（大纲，含事件） | 只读 |
| `view` | TEXT | `card`（卡片列表）/ `document`（单文档） | 写 |
| `enable_relation` | INTEGER | 是否开启关系视图 | 写 |
| `rel_forward` | INTEGER | 关系方向：单向可用 | 写 |
| `rel_both` | INTEGER | 关系方向：双向可用 | 写 |
| `rel_desc` | INTEGER | 关系是否带描述 | 写 |
| `relations_text` | TEXT | 一行一条关系文本（见 §4） | 写 |
| `graph_layout_json` | TEXT | 关系图节点坐标（见 §4） | 写 |
| `card_template_id` | TEXT? FK | 新建卡片的预填骨架（v2 引入） | 写 |
| `card_gen_capability` | TEXT? | 本分类默认的卡片生成能力 key（如 `character`）；`NULL` = 未配置 | 写 |
| `card_gen_preset_id` | TEXT? FK | 可选的生成器预设（`presets.id`）；`NULL` = 用默认能力 | 写 |
| `key` | TEXT? | 内置分类的稳定 key（如 `outline_volume`）；自定义为 `NULL`。篇纲 / 作品 / 世界观定位靠它，与分类名无关（v11 由 `preset_key` 改名） | 只读 |
| `sort` | REAL | 顺序 | 写 |
| `created_at` / `updated_at` | INTEGER | 时间戳 | 派生 |

### lore_items

| 字段 | 类型 | 含义 | 可变 |
|---|---|---|---|
| `id` | TEXT PK | 卡片 id | 只读 |
| `book_id` | TEXT FK | 所属书 | 只读 |
| `category_id` | TEXT FK | 所属分类 | 只读 |
| `title` | TEXT | 卡片标题（唯一性由应用层处理） | 写 |
| `content_md` | TEXT | Markdown 正文（可含关联 ref） | 写 |
| `sort` | REAL | 顺序 | 写 |
| `created_at` / `updated_at` | INTEGER | 时间戳 | 派生 |

### ai_sessions

| 字段 | 类型 | 含义 | 可变 |
|---|---|---|---|
| `id` | TEXT PK | 会话 id | 只读 |
| `book_id` | TEXT? FK | 所属书 | 只读 |
| `capability_key` | TEXT | 绑定能力 key；默认 `'chat'`（v11 取代 `scene_id`） | 写（首条消息后冻结） |
| `preset_id` | TEXT? FK | 绑定的预设（`presets.id`）；`NULL` = 未用预设 | 写（首条消息后冻结） |
| `config_json` | TEXT | 本次对话装配：`{ attachments: ContentRef[], snippetIds, instruction, model }` | 写（首条后冻结） |
| `ai_config_id` | TEXT? FK | 会话级厂商覆盖 | 写 |
| `model` | TEXT? | 会话级模型覆盖（v3 引入） | 写 |
| `title` | TEXT | 会话标题 | 写 |
| `system_snapshot` | TEXT? | 首轮构建的 system 快照 | 只读（冻结后） |
| `pinned` | INTEGER | 置顶 | 写 |
| `unread` | INTEGER | 未读红点 | 写 |
| `draft` | TEXT | 输入草稿 | 写 |
| `turn_count` | INTEGER | 轮数（>0 即冻结配置） | 派生 |
| `last_message_at` | INTEGER? | 最后消息时间 | 派生 |
| `created_at` / `updated_at` | INTEGER | 时间戳 | 派生 |

### ai_messages

| 字段 | 类型 | 含义 | 可变 |
|---|---|---|---|
| `id` | TEXT PK | 消息 id | 只读 |
| `session_id` | TEXT FK | 所属会话 | 只读 |
| `role` | TEXT | `user` / `assistant` / `system` | 只读 |
| `content` | TEXT | 消息文本（卡片为原始 JSON） | 写（流式） |
| `status` | TEXT | `streaming` / `done` / `error` / `aborted` | 写 |
| `context_json` | TEXT? | 用户消息：当轮冻结信息（见 §4） | 只读 |
| `meta_json` | TEXT | assistant 消息：`{ isCards, sceneId, error }`（见 §4） | 只读 |
| `sort` | REAL | 顺序 | 只读 |
| `created_at` | INTEGER | 创建时间 | 只读 |

### app_settings

| 字段 | 类型 | 含义 |
|---|---|---|
| `key` | TEXT PK | 见下方键 |
| `value` | TEXT | 字符串值（JSON 需自行序列化） |

| key | 含义 |
|---|---|
| `currentBookId` | 当前打开的书 id |
| `aiLastModel` | 上次使用的 `{ configId, model }`（仅 AI Tab 预选） |
| `presetsVersion` | 当前数据播种时的 `PRESET_VERSION`（用于触发清库重建） |
| `loreActiveCategory:<bookId>` | 设定 Tab 上次选中的分类 id（按书隔离，冷启动/切回本书恢复） |

---

## 3. 已删除 / 废弃字段（禁止再引用）

| 字段 | 状态 | 说明 |
|---|---|---|
| `md_templates.builtin_key` | v7 删除 | 预设靠确定性 id 识别 |
| `scenes.type` | v6 删除 | 拆为 `group` + `run_mode`（v8 再合并为 `role`） |
| `ai_configs.is_default` | v4 删除 | 无「默认厂商」，改用 `app_settings.aiLastModel` |
| `scenes.group` / `scenes.run_mode` | v8 删除 | 合并为单一 `role`（见 §6.7） |
| `scenes.output_template_id` | v8 删除 | 由 `role` 推导（文本/卡片模板固定） |
| `scenes.target_category_id` | v8 删除 | 改由 `lore_categories.card_gen_scene_id`（分类拥有生成场景） |
| `scenes.output_kind` / `scenes.ai_config_id` / `scenes.switches` | v8 删除 | 历史死列，从未在读 |
| `scene_templates` / `scene_cards` 表 | 保留不读写 | 上下文改为提示词内 `@` 关联 |

---

## 4. JSON 字段结构

```ts
// lore_categories.graph_layout_json
type GraphLayout = { [itemId: string]: { x: number; y: number } };

// lore_categories.relations_text（纯文本，一行一条；解析结果）
type Relation = {
  fromName: string;
  toName: string;
  dir: 'forward' | 'both'; // -> 或 -
  desc: string;            // 可能为空
  line: number;            // 原始行号
  raw: string;
};

// lore_categories.icon 预设默认（空则回退 'file'）
// work=book / character=user / place=map / org=landmark /
// item=sword / world=globe / outline=list / event=zap

// scenes.scene_model_json（场景级覆盖，空对象 = 不覆盖）
type SceneModelJson = {
  configId?: string;                 // ai_configs.id
  model?: string;                    // 须在厂商 models_json 内
  temperature?: number;              // 0–2
  max_tokens?: number;
  top_p?: number;                    // 0–1
  thinking?: { type: 'enabled' | 'disabled' };
  reasoning_effort?: 'low' | 'high' | 'max'; // thinking=enabled 时
};

// scenes.context_json（前置环境：运行时注入系统提示词的上下文来源）
type SceneContexts = string[];       // 例如 ["chapter", "<document-category-id>"]
// 'chapter' = 当前章；其余为 view='document' 的分类 id（作品/世界观/自定义）

// ai_configs.models_json
type ModelsJson = string[];          // 例如 ["deepseek-flash","deepseek-v4-pro"]

// ai_configs.extra_json
type ExtraJson = {
  provider?: 'deepseek' | 'agnes' | 'custom'; // 厂商预设（base_url 仍可编辑）
  headers?: Record<string, string>;           // 额外请求头
  body?: {
    top_p?: number;
    thinking?: { type: 'enabled' | 'disabled' };
    reasoning_effort?: 'low' | 'high' | 'max';
  };
};

// ai_messages.meta_json（assistant 消息）
type MessageMeta = {
  isCards: boolean;                  // 绑定的输出模板是否为内置「卡片」
  sceneId: string | null;
  error: string | null;
};

// ai_messages.context_json（user 消息：当轮冻结信息）
type FrozenContext = {
  model: string;
  systemChars: number;
  sceneConfigId: string | null;
  // 可能还包含 parts / omittedTurns / temperature 等审计字段
};

// AI 返回的卡片载荷（assistant content 的 JSON 形态）
type CardItem = { categoryName: string; title: string; contentMd: string };
type CardsPayload = { items: CardItem[] };
```

---

## 5. 内置行标识（id + key，v11）

| 类别 | id | key | 说明 |
|---|---|---|---|
| 骨架模板 | `makeId()` 随机 | `character` / `place` / `org` / `item` / `world` / `work` / `outline_overall` / `outline_volume` / `outline_chapter` / `event` | `key IS NOT NULL` 即内置；seed 按 key 幂等 |
| 章节级分类 | `makeId()` 随机 | `character` / `place` / `org` / `item` / `world` / `work` / `outline_overall` / `outline_volume` / `outline_chapter` / `event` | 建书复制，`(book_id, key)` 唯一 |
| 预设 | `makeId()` 随机 | — | 用户数据 |
| 提示词片段 | `makeId()` 随机 | — | 用户数据 |

> 不再使用 `preset_tpl_*` / `preset_scene_*` 决定性 id 前缀；内置定位一律按 `key` 查。
> 能力（人物生成 / 润色 / 摘要 / 灵感起书等）是**代码常量**，不建数据库行，见 `lib/capabilities.ts`。

---

## 6. 内置与建书初始化

> 桌面清单的唯一事实源。**各项正文原文以 `src/db/presets.ts` 为准**（本文只描述用途/结构，不复制长文本）；建书逻辑见 `src/db/createBook.ts`，冷启动播种见 `src/db/seed.ts`。
>
> 两类来源区别：**冷启动播种（§6.2）**是全局、只做一次（幂等）；**建书写入（§6.1）**是每本书创建时复制本节子集。

### 6.1 建书写入清单（`createBookWithPresets`，单事务）

| 步骤 | 表 | 写入内容 |
|---|---|---|
| 1 | `books` | 1 行：书名 + 状态（默认 `writing`） |
| 2 | `lore_categories` | 复制 **10 个预设分类**（见 §6.3），各带默认图标与 `card_template_id`（= 同名骨架） |
| 3 | `lore_items` | **3 行空文档卡**：「作品」（标题=书名）、「世界观」、「总纲」（标题=分类名，正文空） |
| 4 | `lore_categories.card_gen_capability` | 把 4 个生成能力（`character` / `place` / `org` / `item`）写回对应分类 |
| 5 | `app_settings` | `currentBookId = 新书 id` |

> **不在建书时复制**：骨架模板（10 份）、能力（代码常量）、AI 配置。**不再有本书生成器场景**。

### 6.2 冷启动播种清单（`seed`，幂等）

| 类别 | 数量 | 标识 |
|---|---|---|
| 骨架模板 `kind='skeleton'` | 10 | 随机 `id` + 稳定 `key`（按 key 幂等） |

- `ai_configs` **不播种**（API Key 在清库时保留）。
- 不再播种 scenes（能力是代码常量）。
- 计数断言：`__tests__/core.test.ts` 的 `SEED_EXPECTED`（skeletons 10 / templates 10）。

### 6.3 预设分类（10 个）

| key | 名称 | 默认图标 | placement | view | 单向→ | 双向— | 描述 | 卡片预填骨架 | 生成场景 |
|---|---|---|---|---|---|---|---|---|---|
| `work` | 作品 | `book` | lore | document | 0 | 0 | 0 | 作品 | — |
| `character` | 人物 | `user` | lore | card | 1 | 1 | 1 | 人物 | 人物生成 |
| `place` | 地点 | `map` | lore | card | 0 | 1 | 0 | 地点 | 地点生成 |
| `org` | 组织 | `landmark` | lore | card | 1 | 0 | 1 | 组织 | 组织生成 |
| `item` | 物品 | `sword` | lore | card | 0 | 0 | 0 | 物品 | 物品生成 |
| `world` | 世界观 | `globe` | lore | document | 0 | 0 | 0 | 世界观 | — |
| `outline_overall` | 总纲 | `list` | outline | document | 0 | 0 | 0 | 总纲 | — |
| `outline_volume` | 篇纲 | `tree` | outline | card | 0 | 0 | 0 | 篇纲 | — |
| `outline_chapter` | 章纲 | `file` | outline | card | 0 | 0 | 0 | 章纲 | — |
| `event` | 事件 | `zap` | outline | card | 0 | 0 | 0 | 事件 | — |

- 图标键由 `components/CategoryIcon` 绘制（空则回退 `file`）；来源 `lib/categoryIcon.ts`。
- `document` 型（作品/世界观/总纲）建书时各自动创建唯一一张**空文档卡**（仅标题，正文留空）。
- 预设分类可改名称/图标/关系/卡片预填模板/生成场景，不可改 `placement`/`view`，不可删。
- 大纲 Tab 收集 `placement='outline'` 的全部分类（总纲/篇纲/章纲/事件），用一排胶囊切换。
- 篇纲分类（`preset_key='outline_volume'`）同时是章节页「篇」的来源：每个篇纲卡片 = 一个章节文件夹，章节用 `chapters.volume_id` 归属。

### 6.4 骨架模板（10 份，`kind='skeleton'`）

| key | 名称 | 用途 | 小节结构 |
|---|---|---|---|
| `character` | 人物 | 人物卡预填 + 人物生成结构参考 | 角色卡封面 / 基础信息 / 人格类型 / 角色原型 / 成长与经历（含 `□` 勾选菜单） |
| `place` | 地点 | 地点卡预填 + 地点生成结构 | 地点名称 / 地点类型（多选 7 类）/ 简要描述 |
| `org` | 组织 | 组织卡预填 + 组织生成结构 | 概览 / 结构 / 成员 / 目标 |
| `item` | 物品 | 物品卡预填 + 物品生成结构 | 概览 / 来历 / 作用 |
| `world` | 世界观 | 世界观文档卡预填 | 规则 / 历史 / 地理 |
| `work` | 作品 | 作品文档卡预填 | 一句话 / 简介 / 主题 / 基调 / 参考 |
| `outline_overall` | 总纲 | 总纲文档卡预填 | 宏观结构 / 辅线清单 / 线索交汇点 / 结局预设 / 必须闭环的承诺 |
| `outline_volume` | 篇纲 | 篇纲卡预填 | 本篇定位 / 核心目标与冲突 / 篇章结构（起承转合）/ 关键事件 / 人物与关系 / 伏笔与承诺 / 结尾钩子 |
| `outline_chapter` | 章纲 | 章纲卡预填 | 本章定位 / 本章目标 / 场景节拍（起承转合）/ 冲突与抉择 / 结尾钩子 / 伏笔与人物 |
| `event` | 事件 | 事件卡预填 | 时间 / 发生 / 影响 |

### 6.5 输出模板（2 份，`kind='output'`）

| key | 名称 | 作用 | 被哪些 role 使用 |
|---|---|---|---|
| `output_text` | 纯文本 | 只输出正文 | `polish`、`summary` |
| `output_cards` | 卡片 | 约束模型只输出 `{"items":[{categoryName,title,contentMd}]}` JSON | `card`、`idea` |

> **不再由场景手动绑定**：场景的 `role` 决定用哪一份（见 §6.7），`output_template_id` 已删除。改「纯文本」→ 所有润色/摘要场景生效；改「卡片」→ 所有卡片生成/灵感起书场景生效。模板页不再允许新建/删除输出模板（固定 2 份，仅可编辑正文）。
> 是否按卡片解析看 `role` 的 outputKind（`card`/`idea` = 卡片），不看文案。卡片正文清洗见 `lib/cards.ts`。

### 6.6 内置场景（7 个）

| 预设 key | 名称 | role | 归属 | 提示词 `@` |
|---|---|---|---|---|
| `polish` | 润色 | polish | 全局 | 无 |
| `summary` | 生成摘要 | summary | 全局 | 无 |
| `char_gen` | 人物生成 | card | 本书 | 人物骨架 |
| `place_gen` | 地点生成 | card | 本书 | 地点骨架 |
| `org_gen` | 组织生成 | card | 本书 | 组织骨架 |
| `item_gen` | 物品生成 | card | 本书 | 物品骨架 |
| `book_idea` | 灵感起书 | idea | 全局 | 10 份骨架 |

- **全局**（润色/摘要/灵感起书）：`book_id IS NULL`，冷启动播种（§6.2），建书不复制。
- **本书生成器**（人物/地点/组织/物品）：建书时复制（§6.1），随机 id，并把自身写回分类 `card_gen_scene_id`。
- 入口 / 执行 / 输出全部由 `role` 推导（§6.7）。
- **前置环境默认**（见 `scenes` 表的「前置环境」小节）：`summary` 默认 `['chapter']`（摘要读当前章）；其余场景默认 `[]`。内置场景也允许在编辑页改 `context_json`。
- 自定义场景默认 `role='polish'`；内置不可删，名称/归属/role 只读，系统提示词、模型与前置环境可改。

### 6.7 `role` 用途 → 入口 / 执行 / 输出 / 模板 对照

场景表**只有 `role` 一个用途字段**，下面四项全部由它推导（`lib/sceneRole.ts`）：

| role | 入口分组 | 执行 | 输出格式 | 输出模板 | 是否分类生成器候选 |
|---|---|---|---|---|---|
| `polish` | 菜单（章节 AI 行） | 选区润色 | text | `output_text` 纯文本 | 否 |
| `summary` | 菜单（章节 AI 行） | 整章摘要 | text | `output_text` 纯文本 | 否 |
| `card` | 卡片生成 | 产出卡片 | cards | `output_cards` 卡片 | 是 |
| `idea` | 灵感起书 | 产出卡片 | cards | `output_cards` 卡片 | 否（全局、不绑分类） |

- 自定义场景只能选 `polish`（菜单动作）/ `card`（卡片生成）；`summary`/`idea` 是内置专属。
- 「灵感起书」本质是卡片生成的一个全局特例（执行/输出与 `card` 相同），单独成组只为区分入口（书架「AI 起书」）并排除出分类生成器候选。
- **分类生成器候选 = role `card` 的场景**（内置 4 个 + 自定义卡片生成器）；分类用 `card_gen_scene_id` 指向其中之一。
- 场景由 `card` 改回 `polish` 时，自动清空引用它的分类的 `card_gen_scene_id`。
- **role 不含上下文**：章节正文等输入改由 `context_json`（前置环境）注入，`role` 仍决定入口、结果去向与输出模板（例如 `summary` 仍写回 `chapters.summary`）。`polish` 仍要求选区作为 user 输入；`summary` 等无需选区。
- **AI Tab 场景选择器**按入口分组为两列联级（`components/CascadePopover`）：左列仅「默认对话 / 生成器 / 灵感起书」——「默认对话」= `scene_id=null`，`role='card'` 收进「生成器」父级（点击在右侧列展开），`role='idea'` 单列「灵感起书」；`polish`/`summary` 不在 AI Tab 列出。




