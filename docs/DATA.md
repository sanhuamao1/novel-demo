# 数据字典（DATA.md）

字段与 JSON 契约的唯一事实源；权威 DDL 见 `src/db/migrations.ts`。

## 0. 通用约定

- `id`：TEXT 主键，`lib/id.ts` 生成 12 位随机串。
- `key`：可空的稳定标识。内置行有值，用户数据为 `NULL`；全局表全局唯一，书级表 `(book_id, key)` 唯一。
- 时间：`created_at` / `updated_at` 为毫秒整数。
- 排序：`sort` 为 REAL，新行取当前最大值 +1。
- 布尔：INTEGER `0/1`。
- 开发期重置：`PRESET_VERSION` 变化时清空全部业务表并重播种，仅保留 `ai_configs`。结构变化不做回填，直接递增版本。

## 1. 表与字段

```text
books
  id PK · title · status(writing|done|archived) · sort · created_at · updated_at

chapters
  id PK · book_id FK · title · content（纯文本）· outline（章纲）
  status(pending|draft|done) · word_count · summary? · summary_at?
  volume_id? FK(lore_items 篇纲卡；NULL=未分篇) · sort · created_at · updated_at

chapter_snapshots
  id PK · chapter_id FK · content · word_count
  content_hash（去重）· trigger(manual|rollback|ai_adopt|session|import)
  note? · locked · created_at

md_templates
  id PK · key?（内置骨架的稳定 key）· name · kind('skeleton')
  content · sort · created_at · updated_at

ai_configs
  id PK · name · base_url · api_key · model（默认模型）
  models_json（string[]）· temperature · max_tokens · extra_json
  sort · created_at · updated_at

presets
  id PK · book_id FK · name · icon · capability_key（保存时固定 'chat'）
  instruction · attachments_json（ContentRef[]）· model_json（SceneModelJson）
  sort · created_at · updated_at

lore_categories
  id PK · book_id? FK · name · icon · placement(lore|outline|narrative)
  view(card|document) · enable_relation
  rel_forward · rel_both · rel_own · rel_desc
  relations_text · graph_layout_json · card_template_id? FK · key?
  sort · created_at · updated_at

lore_items
  id PK · book_id FK · category_id FK · title · content_md
  pinned · sort · created_at · updated_at

ai_sessions
  id PK · book_id? FK（NULL=全局起书会话）
  capability_key · preset_id? FK · config_json（SessionConfig）
  ai_config_id? FK · model? · title · system_snapshot?
  pinned · unread · draft · turn_count · baseline_at
  last_message_at? · created_at · updated_at

ai_messages
  id PK · session_id FK · role(user|assistant|system) · content
  status(streaming|done|error|aborted) · context_json? · meta_json
  sort · created_at

app_settings
  key PK · value
```

`app_settings` 常用键：

| key | 含义 |
|---|---|
| `currentBookId` | 当前打开的书 |
| `aiLastModel` | 上次使用的 `{ configId, model }` |
| `presetsVersion` | 播种时的 `PRESET_VERSION` |
| `aiTabMode` | `chat` / `stage` |
| `loreActiveCategory:<bookId>` | 设定 Tab 上次分类 |
| `capabilityOverrides` | `{ [capabilityKey]: { prompt?, model? } }` |

约定：

- 内置模板判定：`key IS NOT NULL`；内置模板可改名称 / 正文，不可删。
- 分类 `key` 有值即预设分类：不可删、不可改 `placement` / `view`；可改名称、图标、关系设置、模板。
- `card_template_id` 既是生成结构参考，也是「是否可 AI 生成」的依据。
- 卡片标题唯一性由应用层处理，数据库不建唯一约束。

## 2. JSON 契约

```ts
// lore_categories.graph_layout_json
type GraphLayout = { [itemId: string]: { x: number; y: number } };

// lore_categories.relations_text：一行一条；每端写「标题#id」
// 例：李长风#a1b2c3d4e5f6 -> 老刀#f6e5d4c3b2a1 | 师徒
type Relation = {
  from: string;                    // 标题缓存
  to: string;
  fromId: string;                  // 卡片 id（身份）
  toId: string;
  dir: 'forward' | 'both' | 'own'; // -> | - | >（from 属于 to）
  desc: string;                    // own 恒为空
  line: number;
  raw: string;
};

// 预设 / 会话 / 能力关联内容的统一落库格式
type ContentRef =
  | { kind: 'card'; id: string }
  | { kind: 'template'; id: string }
  | { kind: 'chapter'; id: string | 'current' }; // 'current' = 运行时本章

// 能力在代码中描述的默认关联，建会话 / 存预设时解析为 ContentRef[]
type CapabilitySource =
  | { kind: 'template'; key: string }
  | { kind: 'cards'; key: string; filter?: (contentMd: string) => boolean }
  | { kind: 'chapter'; current: true };

// ai_sessions.config_json
type SessionConfig = {
  attachments: ContentRef[]; // 会话创建时的默认关联
  adoptedRefs?: ContentRef[]; // 会话中采纳/更新过的卡片，后续轮自动附加
  instruction: string;      // 预设补充指令
  model?: SceneModelJson;   // 预设级模型覆盖
  categoryId?: string;      // 仅通用 card 能力的生成目标分类
};

// presets.model_json / config_json.model / 能力 model
type SceneModelJson = {
  configId?: string;        // ai_configs.id
  model?: string;
  temperature?: number;     // 0–2
  max_tokens?: number;
  top_p?: number;           // 0–1
  thinking?: { type: 'enabled' | 'disabled' };
  reasoning_effort?: 'low' | 'high' | 'max';
};

// ai_configs.models_json
type ModelsJson = string[];

// ai_configs.extra_json
type ExtraJson = {
  provider?: 'deepseek' | 'agnes' | 'custom';
  headers?: Record<string, string>;
  body?: {
    top_p?: number;
    thinking?: { type: 'enabled' | 'disabled' };
    reasoning_effort?: 'low' | 'high' | 'max';
  };
};

// ai_messages.meta_json（assistant）
type MessageMeta = {
  type: 'text' | 'cards' | 'question';
  capabilityKey: string | null;
  error: string | null;
  adopted?: boolean;       // 旧字段：整条回复全量采纳
  adoptedIndices?: number[];
  adoptedEntries?: {
    index: number;
    card: { categoryName: string; title: string; contentMd: string; id?: string };
  }[];
};

// ai_messages.context_json（user；本轮冻结信息）
type FrozenContext = {
  model: string;
  systemChars: number;
  capabilityKey: string;
  presetId: string | null;
  turnRefs: ContentRef[];   // 本轮 @ 的关联
  turnRender: string;       // 本轮关联内容 Markdown 快照
  turnHint: string;         // 仅模型可见的本轮提示（如阶段①人物卡 id 池）
};

// 统一回复协议
type CardItem = {
  id?: string;              // 更新已有卡；阶段①预生成 id 的新卡也带 id
  categoryName: string;
  title: string;
  contentMd: string;
};
type CardsReply = { type: 'cards'; items: CardItem[] };

type QuestionReply = {
  type: 'question';
  topic: string;
  question: string;
  multiple: boolean;
  allowCustom: boolean;
  options: { id?: string; label: string; desc?: string; recommended?: boolean }[];
};

type TextReply = { type: 'text'; content: string };
```

## 3. 内置数据

### 3.1 预设分类（15 个）

`→` 单向、`—` 双向、`⊃` 归属、`desc` 是否带描述；图标为默认值。

| key | 名称 | placement | view | 关系 | 图标 |
|---|---|---|---|---|---|
| `work` | 作品 | lore | document | — | `book` |
| `character` | 人物 | lore | card | → — ⊃ desc | `user` |
| `place` | 地点 | lore | card | — | `map` |
| `org` | 组织 | lore | card | → ⊃ desc | `landmark` |
| `item` | 物品 | lore | card | — | `sword` |
| `world` | 世界观 | lore | document | — | `globe` |
| `outline_overall` | 总纲 | outline | document | — | `list` |
| `outline_volume` | 篇纲 | outline | card | — | `tree` |
| `event` | 事件 | outline | card | — | `zap` |
| `narrative_goal` | 目标线 | narrative | document | — | `star` |
| `narrative_relation` | 关系线 | narrative | card | — | `users` |
| `narrative_growth` | 成长线 | narrative | card | — | `flame` |
| `narrative_suspense` | 悬疑线 | narrative | card | — | `key` |
| `narrative_world` | 世界线 | narrative | document | — | `globe` |
| `narrative_theme` | 主题线 | narrative | document | — | `gem` |

- 文档型（6 个）：`work` / `world` / `outline_overall` / `narrative_goal` / `narrative_world` / `narrative_theme`。建书时各建一张空文档卡。
- 规划 Tab 三区：大纲 = `placement='outline'` 去掉 `event`；叙事 = `placement='narrative'`；事件 = `key='event'`。
- 篇纲卡同时是章节页的「篇」来源。

### 3.2 骨架模板（15 份）

内置 `kind='skeleton'`，key 与分类 key 一一对应（`work` / `character` / `place` / `org` / `item` / `world` / `outline_overall` / `outline_volume` / `event` / `narrative_goal` / `narrative_relation` / `narrative_growth` / `narrative_suspense` / `narrative_world` / `narrative_theme`）。

每份来源是 `src/db/skeletons/<key>.md`：正文模板 + 末尾 `` ```guide `` 围栏内的生成指引。`prompts.ts` 的 `CARD_MODULES` 载入并派生 `SKELETON_PROMPTS`；指引只进提示词，永不写入 `md_templates`。

### 3.3 能力（代码常量）

| key | 名称 | 输出 | 默认 sources |
|---|---|---|---|
| `chat` | 默认对话 | auto | 无 |
| `polish` | 润色 | text | 无（用选区） |
| `summary` | 生成摘要 | text | `chapter:current` |
| `card` | 卡片生成 | auto | 运行时按入口 / 分类构造 |
| `map_work` | 导向·作品与人物 | auto | `template:work` + `template:character` + `cards:work` |
| `map_world` | 导向·故事基础建设 | auto | `template:world` + `template:place` + `template:org` |
| `map_character` | 导向·核心人物 | auto | 旧导向②，已并入①；仅历史会话保留 |
| `map_outline` | 总纲生成 | auto | `template:outline_overall` + `cards:work` + `cards:character` + `cards:world` |

- `card` 为单一通用能力：分类页「AI 生成」携带 `categoryId` 与 mode（`create` / `edit`）。
- 卡片列表添加：分类模板 + 作品 + 世界观；更新：作品 + 世界观，当前卡作为 `@`。
- 单文档更新：空正文带模板，非空带自身；作品 / 世界观互斥附带。
- 能力 key 定义在 `lib/keys.ts`，能力实现与提示词在 `lib/capabilities.ts` / `db/prompts.ts`。

## 4. 初始化

### 4.1 冷启动 `seed`

- 幂等写入 15 份骨架模板：随机 `id` + 稳定 `key`，已存在则跳过。
- 不播种分类、预设、AI 配置。能力是代码常量。

### 4.2 建书 `createBookWithPresets`（单事务）

1. 写 `books`。
2. 复制 15 个预设分类（默认图标、`key`、`card_template_id`）。
3. 为 6 个文档型分类各写一张空文档卡（作品标题 = 书名，其余 = 分类名）。
4. 写 `app_settings.currentBookId`。

不复制骨架模板、能力、AI 配置、预设。
