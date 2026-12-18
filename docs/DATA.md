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
  id PK · key?（内置骨架的稳定 key）· name · kind('skeleton'|'rule')
  content（正文模板 + 末尾 ```guide 生成指引）· sort · created_at · updated_at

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
  aliases_json（string[]，正文识别用的别名）· pinned · sort · created_at · updated_at

content_mentions（正文提及：已确认的识别结果，按来源整批覆盖）
  id PK · book_id FK · source_type(lore_item|chapter) · source_id
  target_item_id FK(lore_items ON DELETE CASCADE) · mention_text
  occurrence_count · created_at · updated_at
  唯一: (source_type, source_id, target_item_id, mention_text)

ai_sessions
  id PK · book_id? FK（NULL=全局起书会话）
  capability_key（恒 'chat'）· stage_key?（'setup'|'world'|…；NULL=默认对话）
  preset_id? FK · config_json（SessionConfig）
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
| `aiTabStage` | AI Tab 上次视图：`''`=默认对话 / 某阶段 key |
| `loreActiveCategory:<bookId>` | 设定 Tab 上次分类 |
| `capabilityOverrides` | `{ [capabilityKey]: { prompt?, model? } }` |

约定：

- 内置模板判定：`key IS NOT NULL`；内置模板可改名称 / 正文，不可删。
- 分类 `key` 有值即预设分类：不可删、不可改 `placement` / `view`；可改名称、图标、关系设置、模板。
- `card_template_id` 仅决定「生成时读哪个骨架」：预设分类用自身 `key`，自定义分类用绑定的模板 `id`（透传给 `read_template`）。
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

// 预设 / 会话关联内容的统一落库格式
type ContentRef =
  | { kind: 'card'; id: string }
  | { kind: 'template'; id: string }
  | { kind: 'chapter'; id: string | 'current' }; // 'current' = 运行时本章

// ai_sessions.config_json
type SessionConfig = {
  attachments: ContentRef[]; // 会话创建时的默认关联
  adoptedRefs?: ContentRef[]; // 会话中采纳/更新过的卡片；后续轮以其 category/title/id 指针索引附加到 user 消息（不含正文）
  instruction: string;      // 补充指令（导向阶段在此注入阶段 instruction）
  model?: SceneModelJson;   // 预设级模型覆盖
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

每份来源是 `src/db/skeletons/<key>.md`：正文模板 + 末尾 `` ```guide `` 围栏内的生成指引。`prompts.ts` 的 `CARD_MODULES` 载入并派生 `SKELETON_PROMPTS`，**正文与 guide 一起入库** `md_templates.content`——`read_template` 读回即含 guide；`emit_cards` 要求正文剥离 ```guide，`lib/cards.ts` 再兜底剥离。

### 3.3 能力（代码常量）与导向阶段

能力共三项（`lib/capabilities.ts`）：

| key | 名称 | kind |
|---|---|---|
| `chat` | 默认对话 | agent（检索 + 工具） |
| `polish` | 润色 | text |
| `summary` | 生成摘要 | text |

导向阶段是 `ai_sessions.stage_key` 标记的普通会话（`lib/stages.ts` 的 `StageDef`）：每个阶段有一条简单 `instruction`（产出什么 + 读哪个骨架），会话行为等同 `chat`（全部工具），阶段之间靠不同 `stage_key` 会话「重置上下文」。

| stage_key | 名称 | enabled | instruction |
|---|---|---|---|
| `setup` | 作品·人物 | ✓ | 先读 `work` 骨架出作品卡，再读 `character` 出主角/核心角色 |
| `world` | 世界 | ✓ | 读 `world`（按需 `place`/`org`）建基础设定 |
| `event` / `overall` / `volume` | 素材/总纲/篇纲 | ✗ | 未接通 |

- 卡片生成入口（分类页/预览/编辑「AI 生成」）打开默认对话并把 `lib/categoryPrompt.ts` 生成的提示词预填进输入框（预设分类传 `category.key`、自定义传 `card_template_id`，`read_template` 支持 `id` 参数）。
- 阶段会话不进常规历史列表（`listSessions` 过滤 `stage_key IS NULL`）；重置 = 删该 `stage_key` 会话 + 原地新建。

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
