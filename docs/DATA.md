# 数据字典（DATA.md）

> **字段的唯一事实源。** `PRODUCT.md` 讲需求与行为、`TECH.md` 讲架构与实现、`WIREFRAMES.md` 讲页面草图，**字段语义一律以本文为准**。
> 权威 DDL 见 `src/db/migrations.ts`；本文描述当前形态。

---

## 0. 通用约定

- **主键 `id`**：`TEXT`，`lib/id.ts` 生成 12 位随机串。所有表（含内置模板、预设、分类）一律使用随机 `id`。
- **稳定标识 `key`**：可空 `TEXT`。内置行用 `key` 定位；用户数据 `key` 为 `NULL`。全局表全局唯一，书级表 `(book_id, key)` 唯一。
- **时间戳**：`created_at` / `updated_at` 为毫秒 `INTEGER`。
- **排序**：`sort` 为 `REAL`；新行取当前最大值 +1。
- **布尔**：以 `INTEGER 0/1` 存储。
- **开发期重置策略**：`db/presets.ts` 的 `PRESET_VERSION` 变化时，`getDb()` 清空全部业务表并重播种，**仅保留 `ai_configs`（API Key）**。不做数据回填；行结构变更应递增该版本。

---

## 1. 表总览

| 表 | 用途 | 关键外键 |
|---|---|---|
| `books` | 书籍容器 | — |
| `chapters` | 章节正文与摘要 | `book_id → books`、`volume_id → lore_items` |
| `chapter_snapshots` | 章节版本快照 | `chapter_id → chapters` |
| `md_templates` | 骨架模板（内置带 `key`） | — |
| `ai_configs` | AI 厂商与模型配置 | — |
| `presets` | 按书保存的会话预设 | `book_id → books` |
| `lore_categories` | 分类（设定 / 大纲） | `book_id → books`、`card_template_id → md_templates`、`card_gen_preset_id → presets` |
| `lore_items` | 卡片（标题 + Markdown 正文） | `book_id → books`、`category_id → lore_categories` |
| `ai_sessions` | AI 会话 | `book_id → books`、`preset_id → presets`、`ai_config_id → ai_configs` |
| `ai_messages` | 会话消息 | `session_id → ai_sessions` |
| `app_settings` | 键值设置 | — |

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
| `volume_id` | TEXT? FK | 所属篇（`lore_items` 篇纲卡片 id）；空 = 未分篇；删篇置空不删章 | 写 |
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
| `id` | TEXT PK | 随机 id | 只读 |
| `key` | TEXT? | 内置骨架的稳定 key（如 `character`）；自定义为 `NULL` | 只读 |
| `name` | TEXT | 模板名 | 写 |
| `kind` | TEXT | 仅为 `skeleton`（骨架） | 只读 |
| `content` | TEXT | Markdown 正文 | 写 |
| `sort` | REAL | 顺序 | 写 |
| `created_at` / `updated_at` | INTEGER | 时间戳 | 派生 |

> 内置判定：`key IS NOT NULL`。内置骨架不可删除，只可改名称与正文；自定义骨架可删除。

### ai_configs

| 字段 | 类型 | 含义 | 可变 |
|---|---|---|---|
| `id` | TEXT PK | 配置 id | 只读 |
| `name` | TEXT | 厂商显示名 | 写 |
| `base_url` | TEXT | API 基址 | 写 |
| `api_key` | TEXT | 密钥（清库时唯一保留的数据） | 写 |
| `model` | TEXT | 默认模型（= `models_json[0]`） | 写 |
| `models_json` | TEXT | 可选模型 id 数组，如 `["deepseek-flash"]` | 写 |
| `temperature` | REAL | 默认温度 | 写 |
| `max_tokens` | INTEGER | 默认输出上限 | 写 |
| `extra_json` | TEXT | 厂商预设 / 差异参数（见 §4） | 写 |
| `sort` | REAL | 顺序 | 写 |
| `created_at` / `updated_at` | INTEGER | 时间戳 | 派生 |

> 无「默认厂商」概念；上次使用的模型记在 `app_settings.aiLastModel`。

### presets

按书保存的会话预设：自包含的能力提示词、关联内容与模型。

| 字段 | 类型 | 含义 | 可变 |
|---|---|---|---|
| `id` | TEXT PK | 随机 id | 只读 |
| `book_id` | TEXT NOT NULL FK | 所属书（级联删除） | 只读 |
| `name` | TEXT | 预设名 | 写 |
| `icon` | TEXT | 图标键（可空） | 写 |
| `capability_key` | TEXT | 绑定的能力 key；预设保存时固定 `'chat'` | 写 |
| `instruction` | TEXT | 保存时冻结的系统提示词（能力 prompt + 补充提示词） | 写 |
| `attachments_json` | TEXT | `ContentRef[]` 关联内容（见 §4） | 写 |
| `model_json` | TEXT | 预设级模型覆盖（见 §4 `SceneModelJson`，可含温度 / top_p / 思考） | 写 |
| `sort` | REAL | 顺序 | 写 |
| `created_at` / `updated_at` | INTEGER | 时间戳 | 派生 |

### lore_categories

| 字段 | 类型 | 含义 | 可变 |
|---|---|---|---|
| `id` | TEXT PK | 分类 id | 只读 |
| `book_id` | TEXT? FK | 所属书（建书时复制预设分类） | 只读 |
| `name` | TEXT | 分类名 | 写 |
| `icon` | TEXT | 图标键（空则回退 `file`） | 写 |
| `placement` | TEXT | `lore`（设定）/ `outline`（大纲） | 只读 |
| `view` | TEXT | `card`（卡片列表）/ `document`（单篇文档） | 写 |
| `enable_relation` | INTEGER | 是否开启关系视图 | 写 |
| `rel_forward` | INTEGER | 关系类型：单向可用 | 写 |
| `rel_both` | INTEGER | 关系类型：双向可用 | 写 |
| `rel_own` | INTEGER | 关系类型：归属（父级包含子级）可用 | 写 |
| `rel_desc` | INTEGER | 关系是否带描述（归属恒无描述） | 写 |
| `relations_text` | TEXT | 一行一条关系文本（见 §4） | 写 |
| `graph_layout_json` | TEXT | 关系图节点坐标（见 §4） | 写 |
| `card_template_id` | TEXT? FK | 新建卡片的预填骨架 | 写 |
| `card_gen_capability` | TEXT? | 本分类默认的卡片生成能力 key（如 `character`）；`NULL` = 未配置 | 写 |
| `card_gen_preset_id` | TEXT? FK | 可选的生成器预设（`presets.id`）；`NULL` = 用默认能力 | 写 |
| `key` | TEXT? | 内置分类的稳定 key（如 `outline_volume`）；自定义为 `NULL` | 只读 |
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
| `pinned` | INTEGER | 是否置顶（同分类内排前） | 写 |
| `sort` | REAL | 顺序 | 写 |
| `created_at` / `updated_at` | INTEGER | 时间戳 | 派生 |

### ai_sessions

| 字段 | 类型 | 含义 | 可变 |
|---|---|---|---|
| `id` | TEXT PK | 会话 id | 只读 |
| `book_id` | TEXT? FK | 所属书；`NULL` = 全局（灵感起书） | 只读 |
| `capability_key` | TEXT | 绑定能力 key；默认 `'chat'` | 写（首条消息后冻结配置） |
| `preset_id` | TEXT? FK | 绑定的预设；`NULL` = 未用预设 | 写（首条消息后冻结配置） |
| `config_json` | TEXT | 本次装配：`{ attachments, instruction, model? }` | 写（首条后冻结） |
| `ai_config_id` | TEXT? FK | 会话级厂商覆盖 | 写 |
| `model` | TEXT? | 会话级模型覆盖 | 写 |
| `title` | TEXT | 会话标题 | 写 |
| `system_snapshot` | TEXT? | 首轮构建并冻结的 system | 只读（冻结后） |
| `pinned` | INTEGER | 置顶 | 写 |
| `unread` | INTEGER | 未读红点 | 写 |
| `draft` | TEXT | 输入草稿 | 写 |
| `turn_count` | INTEGER | 轮数（>0 即已开始） | 派生 |
| `baseline_at` | INTEGER | 首次生成内容的时间（0 = 未生成）；用于导向阶段的上游变更检测 | 派生 |
| `last_message_at` | INTEGER? | 最后消息时间 | 派生 |
| `created_at` / `updated_at` | INTEGER | 时间戳 | 派生 |

### ai_messages

| 字段 | 类型 | 含义 | 可变 |
|---|---|---|---|
| `id` | TEXT PK | 消息 id | 只读 |
| `session_id` | TEXT FK | 所属会话 | 只读 |
| `role` | TEXT | `user` / `assistant` / `system` | 只读 |
| `content` | TEXT | 消息文本（卡片 / 问题为原始 JSON） | 写（流式） |
| `status` | TEXT | `streaming` / `done` / `error` / `aborted` | 写 |
| `context_json` | TEXT? | user 消息：当轮冻结信息（见 §4 `FrozenContext` / `TurnContext`） | 只读 |
| `meta_json` | TEXT | assistant 消息：`{ type, capabilityKey, error, adopted }`（见 §4） | 写（完成后） |
| `sort` | REAL | 顺序 | 只读 |
| `created_at` | INTEGER | 创建时间 | 只读 |

### app_settings

| key | 含义 |
|---|---|
| `currentBookId` | 当前打开的书 id |
| `aiLastModel` | 上次使用的 `{ configId, model }`（仅 AI Tab 预选） |
| `presetsVersion` | 当前数据播种时的 `PRESET_VERSION`（用于触发清库重建） |
| `loreActiveCategory:<bookId>` | 设定 Tab 上次选中的分类 id（按书隔离） |
| `capabilityOverrides` | 能力全局覆盖（设置 → 预设与能力 → 能力）：`{ [capabilityKey]: { prompt?, model? } }` |

---

## 3. JSON 字段结构

```ts
// lore_categories.graph_layout_json
type GraphLayout = { [itemId: string]: { x: number; y: number } };

// lore_categories.relations_text（纯文本，一行一条；每端写 `标题#id`，id 为 12 位 [0-9a-z]）
// 例：李长风#a1b2c3d4e5f6 -> 老刀#f6e5d4c3b2a1 | 师徒
type Relation = {
  from: string;            // 标题（显示缓存）
  to: string;
  fromId: string;          // 卡片 id（身份）
  toId: string;
  dir: 'forward' | 'both' | 'own'; // -> 或 - 或 >（归属：from 属于 to）
  desc: string;            // 可能为空（own 恒为空）
  line: number;            // 原始行号
  raw: string;
};

// 预设 / 会话中的关联内容（唯一落库格式）
type ContentRef =
  | { kind: 'card'; id: string }                 // lore_items（含文档卡）
  | { kind: 'template'; id: string }             // md_templates
  | { kind: 'chapter'; id: string | 'current' }; // 'current' = 本章（运行时解析）

// 能力在代码里描述的默认关联，建会话 / 存预设时解析为 ContentRef[]
type CapabilitySource =
  | { kind: 'template'; key: string }   // template.key → 模板 id
  | { kind: 'cards'; key: string; filter?: (contentMd: string) => boolean } // 分类 key → 该分类卡片（可过滤正文）
  | { kind: 'chapter'; current: true }; // → { kind: 'chapter', id: 'current' }

// ai_sessions.config_json / presets 装配
type SessionConfig = {
  attachments: ContentRef[];
  instruction: string;
  model?: SceneModelJson;
};

// 预设级 / 会话级 / 能力级模型覆盖（presets.model_json、config_json.model）
type SceneModelJson = {
  configId?: string;                 // ai_configs.id
  model?: string;                    // 须在厂商 models_json 内
  temperature?: number;              // 0–2
  max_tokens?: number;
  top_p?: number;                    // 0–1
  thinking?: { type: 'enabled' | 'disabled' };
  reasoning_effort?: 'low' | 'high' | 'max'; // thinking=enabled 时
};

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
  type: 'text' | 'cards' | 'question'; // 回复类型
  capabilityKey: string | null;
  error: string | null;
  adopted: boolean;                    // 兼容旧字段（审核页全量采纳）
  adoptedIndices: number[];            // 逐卡采纳的卡片索引
  adoptedEntries?: { index: number; card: { categoryName: string; title: string; contentMd: string } }[]; // 逐卡采纳快照
};

// ai_messages.context_json（user 消息：当轮冻结信息）
type FrozenContext = {
  model: string;
  systemChars: number;
  capabilityKey: string;
  presetId: string | null;
  turnRefs: ContentRef[];   // 本轮 @ 的关联内容
  turnRender: string;       // 本轮冻结的关联内容 Markdown 快照
};

// AI 返回的卡片载荷（reply.type = 'cards'）
type CardItem = {
  id?: string;              // 带合法 id = 更新已有卡；不带 = 新建
  categoryName: string;
  title: string;
  contentMd: string;
};
type CardsReply = { type: 'cards'; items: CardItem[] };

// AI 返回的问题载荷（reply.type = 'question'）
type QuestionReply = {
  type: 'question';
  topic: string;
  question: string;
  multiple: boolean;
  allowCustom: boolean;
  options: { id?: string; label: string; desc?: string; recommended?: boolean }[];
};

// AI 返回的纯文本载荷（reply.type = 'text'）
type TextReply = { type: 'text'; content: string };
```

---

## 4. 内置标识与预设数据

### 4.1 内置标识

| 类别 | id | key | 说明 |
|---|---|---|---|
| 骨架模板 | 随机 | `character` / `place` / `org` / `item` / `world` / `work` / `outline_overall` / `outline_volume` / `outline_chapter` / `event` | `key IS NOT NULL` 即内置；seed 按 key 幂等 |
| 预设分类 | 随机 | 同上 10 个 key | 建书复制，`(book_id, key)` 唯一 |
| 预设 | 随机 | — | 用户数据 |

> 能力（`chat` / `polish` / `summary` / `idea` / `character` / `place` / `org` / `item`）是**代码常量**，不建数据库行，见 `lib/capabilities.ts` 与 §5。

### 4.2 预设分类（10 个，`lore_categories`）

| key | 名称 | 默认图标 | placement | view | 单向→ | 双向— | 描述 | 卡片预填骨架 | 生成能力 |
|---|---|---|---|---|---|---|---|---|---|
| `work` | 作品 | `book` | lore | document | 0 | 0 | 0 | 作品 | — |
| `character` | 人物 | `user` | lore | card | 1 | 1 | 1 | 人物 | `character` |
| `place` | 地点 | `map` | lore | card | 0 | 1 | 0 | 地点 | `place` |
| `org` | 组织 | `landmark` | lore | card | 1 | 0 | 1 | 组织 | `org` |
| `item` | 物品 | `sword` | lore | card | 0 | 0 | 0 | 物品 | `item` |
| `world` | 世界观 | `globe` | lore | document | 0 | 0 | 0 | 世界观 | — |
| `outline_overall` | 总纲 | `list` | outline | document | 0 | 0 | 0 | 总纲 | — |
| `outline_volume` | 篇纲 | `tree` | outline | card | 0 | 0 | 0 | 篇纲 | — |
| `outline_chapter` | 章纲 | `file` | outline | card | 0 | 0 | 0 | 章纲 | — |
| `event` | 事件 | `zap` | outline | card | 0 | 0 | 0 | 事件 | — |

- 图标键由 `components/CategoryIcon` 绘制（空则回退 `file`）；来源 `lib/categoryIcon.ts`。
- `document` 型（作品 / 世界观 / 总纲）建书时各自动创建唯一一张**空文档卡**（「作品」标题=书名，其余=分类名，正文留空）。
- 预设分类可改名称 / 图标 / 关系 / 卡片预填骨架 / 生成能力 / 生成预设；不可改 `placement` / `view`，不可删。
- 大纲 Tab 收集 `placement='outline'` 的全部分类（总纲 / 篇纲 / 章纲 / 事件），用一排胶囊切换。
- 篇纲分类（`key='outline_volume'`）同时是章节页「篇」的来源：每个篇纲卡片 = 一个章节文件夹，章节用 `chapters.volume_id` 归属。

### 4.3 骨架模板（10 份，`md_templates`，`kind='skeleton'`）

每份卡片在 `src/db/prompts.ts` 的 `CARD_MODULES` 里由**一段原始文本**定义：正文模板 +（可选）生成指引，以 `CARD_GUIDE_MARKER` 分隔（`lib/cardModule.ts`）。`splitCardModule` 派生出 `SKELETON_PROMPTS`（只含模板）与 `guide`（只进提示词）；指引永写入 `md_templates`，输出时由 `sanitizeCardMarkdown` 按 `【生成指引】` 哨兵截断兜底。新增卡片只改 `CARD_MODULES` 一处。

| key | 名称 | 用途 | 小节结构 |
|---|---|---|---|
| `character` | 人物 | 人物卡预填 + 人物生成结构 | 角色卡封面 / 基础信息 / 人格类型 / 角色原型 / 成长与经历 |
| `place` | 地点 | 地点卡预填 + 地点生成结构 | 地点名称 / 地点类型（多选）/ 简要描述 |
| `org` | 组织 | 组织卡预填 + 组织生成结构 | 基本信息 / 组织详情 / 组织类型 / 外部关系 |
| `item` | 物品 | 物品卡预填 + 物品生成结构 | 概览 / 来历 / 作用 |
| `world` | 世界观 | 世界观文档卡预填 | 规则 / 历史 / 地理 |
| `work` | 作品 | 作品文档卡预填 + 阶段①正文模板 | 基础标识 / 一句话梗概 / 简介 / 读者情绪承诺 / 卖点差异化 |
| `outline_overall` | 总纲 | 总纲文档卡预填 | 核心坐标 / 主线 / 辅线 / 阶段结构 |
| `outline_volume` | 篇纲 | 篇纲卡预填 | 本篇定位 / 核心目标与冲突 / 篇章结构 / 关键事件 / 人物与关系 / 伏笔与承诺 / 结尾钩子 |
| `outline_chapter` | 章纲 | 章纲卡预填 | 本章定位 / 本章目标 / 场景节拍 / 冲突与抉择 / 结尾钩子 / 伏笔与人物 |
| `event` | 事件 | 事件卡预填 | 时间 / 发生 / 影响 |

> 正文原文以 `src/db/prompts.ts` 的 `CARD_MODULES` 为准。

### 4.4 能力清单（代码常量，`lib/capabilities.ts`）

| key | 名称 | kind | output | 默认 sources |
|---|---|---|---|---|
| `chat` | 默认对话 | chat | auto | 无 |
| `polish` | 润色 | action | text | 无（用选区） |
| `summary` | 生成摘要 | action | text | `chapter:current` |
| `idea` | 导向 | idea | auto | `template:work` + `template:character` |
| `outline_overall` | 总纲生成 | stage | auto | `template:outline_overall` + `cards:work` + `cards:character`（全部人物卡） |
| `character` | 人物生成 | generator | auto | `template:character` + `cards:work` + `cards:world` |
| `place` | 地点生成 | generator | auto | `template:place` + work + world |
| `org` | 组织生成 | generator | auto | `template:org` + work + world |
| `item` | 物品生成 | generator | auto | `template:item` |

- `kind`：`chat` 默认对话、`action` 章节内一次性动作（润色 / 摘要）、`generator` 卡片生成、`idea` 导向分阶段创作、`stage` 导向阶段专用（按阶段绑定，不进 AI Tab 能力选择器）。
- `output`：`text` 纯文本；`cards` 强制卡片 JSON；`auto` 按需在 text / question / cards 间路由。
- 生成能力带 `categoryKey`（`character` / `place` / `org` / `item`），用于分类默认生成能力。
- 内置能力的提示词 / 模型可被 `app_settings.capabilityOverrides` 全局覆盖（见 §2 `app_settings`）。

---

## 5. 建书与冷启动初始化

> 正文原文以 `src/db/prompts.ts` 为准；建书逻辑见 `src/db/createBook.ts`，冷启动播种见 `src/db/seed.ts`。

### 5.1 建书写入清单（`createBookWithPresets`，单事务）

| 步骤 | 表 | 写入内容 |
|---|---|---|
| 1 | `books` | 1 行：书名 + 状态（默认 `writing`） |
| 2 | `lore_categories` | 复制 **10 个预设分类**（见 §4.2），各带默认图标、`key`、`card_template_id`（= 同名骨架）与 `card_gen_capability` |
| 3 | `lore_items` | 每个 `document` 型分类各 1 行**空文档卡**（作品 / 世界观 / 总纲） |
| 4 | `app_settings` | `currentBookId = 新书 id` |

> **不在建书时复制**：骨架模板（全局共享）、能力（代码常量）、AI 配置、预设。

### 5.2 冷启动播种清单（`seed`，幂等）

| 类别 | 数量 | 标识 |
|---|---|---|
| 骨架模板 `kind='skeleton'` | 10 | 随机 `id` + 稳定 `key`（按 key 幂等） |

- `ai_configs` **不播种**（API Key 在清库时保留）。
- 预设、分类均不播种（分类在建书时复制）。
- 计数断言：`__tests__/core.test.ts` 的 `SEED_EXPECTED`（skeletons 10 / templates 10）。
