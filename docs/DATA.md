# 数据字典（DATA.md）

> **字段的唯一事实源。** `PRODUCT.md` 讲需求与行为、`TECH.md` 讲架构与实现、`WIREFRAMES.md` 讲页面草图，**字段语义一律以本文为准**。
> 权威 DDL 见 `src/db/migrations.ts`（含历史迁移）；本文只描述**迁移后的当前形态**。

---

## 0. 通用约定

- **主键 `id`**：`TEXT`，`lib/id.ts` 生成 12 位随机串；预设行例外，用确定性 id（见 §5）。
- **时间戳**：`created_at` / `updated_at` 为毫秒 `INTEGER`。
- **排序**：`sort` 为 `REAL`；新行取当前最大值 +1，拖拽后按 0..n-1 批量重写。
- **布尔**：以 `INTEGER 0/1` 存储。
- **预设识别**：预设行 `is_preset=1`，并靠**确定性 id** 定位（见 §5）；**没有 `builtin_key` 列**（模板表的历史列已于 v7 删除）。
- **开发期重置策略**：`db/presets.ts` 的 `PRESET_VERSION` 变化时，`getDb()` 清空全部业务表并重播种，**仅保留 `ai_configs`（API Key）**；不做数据回填。行结构变更应递增该版本。

---

## 1. 表总览

| 表 | 用途 | 关键外键 |
|---|---|---|
| `books` | 书籍容器 | — |
| `chapters` | 章节正文与摘要 | `book_id → books` |
| `chapter_snapshots` | 章节版本快照 | `chapter_id → chapters` |
| `md_templates` | Markdown 模板（骨架/提示词片段/输出要求） | — |
| `ai_configs` | AI 厂商与模型配置 | — |
| `scenes` | AI 场景（提示词 + 输出模板 + 场景级模型） | `book_id → books`、`output_template_id → md_templates`、`target_category_id → lore_categories` |
| `lore_categories` | 分类（设定/大纲/事件） | `book_id → books`、`card_template_id → md_templates` |
| `lore_items` | 卡片（标题 + Markdown 正文） | `book_id → books`、`category_id → lore_categories` |
| `ai_sessions` | AI 会话 | `book_id → books`、`scene_id → scenes`、`ai_config_id → ai_configs` |
| `ai_messages` | 会话消息 | `session_id → ai_sessions` |
| `app_settings` | 键值设置 | — |
| ~~`scene_templates`~~ | **废弃**：场景↔模板绑定，已不读写 | — |
| ~~`scene_cards`~~ | **废弃**：场景↔卡片绑定，已不读写 | — |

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
| `id` | TEXT PK | 预设为 `preset_tpl_<key>` / `preset_prompt_<key>`，自定义为随机 | 只读 |
| `name` | TEXT | 模板名 | 写 |
| `kind` | TEXT | `skeleton`（骨架）/ `prompt`（提示词片段）/ `output`（输出要求） | 只读 |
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

### scenes

| 字段 | 类型 | 含义 | 可变 |
|---|---|---|---|
| `id` | TEXT PK | 全局预设为 `preset_scene_<key>`；本书生成器与自定义为随机 | 只读 |
| `book_id` | TEXT? FK | `NULL` = 全局场景；否则属于本书 | 只读 |
| `name` | TEXT | 场景名 | 写（内置只读） |
| `icon` | TEXT | 图标键 | 写 |
| `"group"` | TEXT | **归属**：`menu`（章节 AI 行）/ `card`（卡片生成）/ `idea`（灵感起书）；**可改** | 写 |
| `run_mode` | TEXT | **执行器**：`polish`（选区润色）/ `summary`（整章摘要）/ `cards`（产出卡片）；**创建即定，不可改** | 只读 |
| `system_prompt` | TEXT | 系统提示词（可含 `[[c:..]]` / `[[t:..]]`） | 写 |
| `output_template_id` | TEXT? FK | 绑定的 `kind='output'` 模板（决定 `## 输出要求` 段） | 写 |
| `scene_model_json` | TEXT | 场景级模型覆盖（见 §4） | 写 |
| `is_builtin` | INTEGER | 是否内置（不可删） | 只读 |
| `target_category_id` | TEXT? FK | 卡片生成场景的输出分类（归属优先用它） | 写 |
| `sort` | REAL | 顺序 | 写 |
| `created_at` / `updated_at` | INTEGER | 时间戳 | 派生 |

> **废弃列（保留不读）**：`output_kind`（v5 起用 `output_template_id`）、`ai_config_id`（用 `scene_model_json.configId`）、`switches`（v1 未实现）。
> **已删除列**：`type`（v6 拆成 `group` + `run_mode`）。
> **group 与 run_mode 的约束**：绑分类 → `card` + `cards`；设灵感起书 → `idea` + `cards`；菜单默认 → `menu` + `polish`。详见 §5。

### lore_categories

| 字段 | 类型 | 含义 | 可变 |
|---|---|---|---|
| `id` | TEXT PK | 分类 id | 只读 |
| `book_id` | TEXT? FK | 所属书（预设无全局行，建书时复制） | 只读 |
| `name` | TEXT | 分类名 | 写 |
| `icon` | TEXT | 图标键（空则回退 `file`；预设默认见 §4） | 写 |
| `placement` | TEXT | `lore`（设定）/ `outline`（大纲）/ `event`（事件） | 只读 |
| `view` | TEXT | `card`（卡片列表）/ `document`（单文档） | 写 |
| `enable_relation` | INTEGER | 是否开启关系视图 | 写 |
| `rel_forward` | INTEGER | 关系方向：单向可用 | 写 |
| `rel_both` | INTEGER | 关系方向：双向可用 | 写 |
| `rel_desc` | INTEGER | 关系是否带描述 | 写 |
| `relations_text` | TEXT | 一行一条关系文本（见 §4） | 写 |
| `graph_layout_json` | TEXT | 关系图节点坐标（见 §4） | 写 |
| `card_template_id` | TEXT? FK | 新建卡片的预填骨架（v2 引入） | 写 |
| `is_preset` | INTEGER | 是否内置 | 只读 |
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
| `scene_id` | TEXT? FK | 绑定的场景；`NULL` = 默认对话 | 写（首条消息后锁定） |
| `ai_config_id` | TEXT? FK | 会话级厂商覆盖 | 写 |
| `model` | TEXT? | 会话级模型覆盖（v3 引入） | 写 |
| `anchor_type` | TEXT | 锚点：`chapter` / `category` / `card` / `book` / `global` | 只读 |
| `anchor_id` | TEXT? | 锚点 id | 只读 |
| `title` | TEXT | 会话标题 | 写 |
| `system_snapshot` | TEXT? | 首条消息时冻结的 system；`NULL` 表示默认对话 | 只读（冻结后） |
| `pinned` | INTEGER | 置顶 | 写 |
| `unread` | INTEGER | 未读红点 | 写 |
| `draft` | TEXT | 输入草稿 | 写 |
| `turn_count` | INTEGER | 轮数（>0 即锁定场景） | 派生 |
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

---

## 3. 已删除 / 废弃字段（禁止再引用）

| 字段 | 状态 | 说明 |
|---|---|---|
| `md_templates.builtin_key` | v7 删除 | 预设靠确定性 id 识别 |
| `scenes.type` | v6 删除 | 拆为 `group` + `run_mode` |
| `ai_configs.is_default` | v4 删除 | 无「默认厂商」，改用 `app_settings.aiLastModel` |
| `scenes.output_kind` | 保留不读 | 用 `output_template_id` 判定输出形态 |
| `scenes.ai_config_id` | 保留不读 | 用 `scene_model_json.configId` |
| `scenes.switches` | 保留不读 | v1 未实现 |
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

## 5. 预设行标识（确定性 id）

| 类别 | id 规则 | 示例 |
|---|---|---|
| 骨架/输出模板 | `preset_tpl_<key>` | `preset_tpl_character`、`preset_tpl_output_cards` |
| 提示词片段 | `preset_prompt_<key>` | `preset_prompt_body_only` |
| 全局场景 | `preset_scene_<key>` | `preset_scene_polish`、`preset_scene_summary`、`preset_scene_book_idea` |

> 本书生成器场景（人物/地点/组织/物品生成）为 `makeId()` 随机 id，不靠 id 识别，改用 `target_category_id` 绑定分类。

> 内置场景清单、建书与冷启动播种的完整内容见 **§6**。

---

## 6. 内置与建书初始化

> 桌面清单的唯一事实源。**各项正文原文以 `src/db/presets.ts` 为准**（本文只描述用途/结构，不复制长文本）；建书逻辑见 `src/db/createBook.ts`，冷启动播种见 `src/db/seed.ts`。
>
> 两类来源区别：**冷启动播种（§6.2）**是全局、只做一次（幂等）；**建书写入（§6.1）**是每本书创建时复制本节子集。

### 6.1 建书写入清单（`createBookWithPresets`，单事务）

| 步骤 | 表 | 写入内容 |
|---|---|---|
| 1 | `books` | 1 行：书名 + 状态（默认 `writing`） |
| 2 | `lore_categories` | 复制 **8 个预设分类**（见 §6.3），各带默认图标与 `card_template_id`（= 同名骨架） |
| 3 | `lore_items` | **2 行文档卡**：「作品」（标题=书名，作品骨架预填）、「世界观」（世界观骨架预填） |
| 4 | `scenes` | 复制 **4 个本书生成器**（见 §6.7），`group='card'`、`run_mode='cards'`，并绑定 `target_category_id` |
| 5 | `app_settings` | `currentBookId = 新书 id` |

> **不在建书时复制**：全局模板（15 份）、全局场景（润色/摘要/灵感起书）、AI 配置。

### 6.2 冷启动播种清单（`seed`，幂等）

| 类别 | 数量 | id 规则 |
|---|---|---|
| 骨架模板 `kind='skeleton'` | 9 | `preset_tpl_<key>` |
| 提示词片段 `kind='prompt'` | 4 | `preset_prompt_<key>` |
| 输出要求 `kind='output'` | 2 | `preset_tpl_<key>` |
| 全局场景 `book_id IS NULL` | 3 | `preset_scene_<key>` |
| **合计模板** | **15** | |

- `ai_configs` **不播种**（API Key 在清库时保留）。
- 计数断言：`__tests__/core.test.ts` 的 `SEED_EXPECTED`（skeletons 9 / prompts 4 / outputs 2 / templates 15 / scenes 3）。

### 6.3 预设分类（8 个）

| key | 名称 | 默认图标 | placement | view | 单向→ | 双向— | 描述 | 卡片预填骨架 | 生成场景 |
|---|---|---|---|---|---|---|---|---|---|
| `work` | 作品 | `book` | lore | document | 0 | 0 | 0 | 作品 | — |
| `character` | 人物 | `user` | lore | card | 1 | 1 | 1 | 人物 | 人物生成 |
| `place` | 地点 | `map` | lore | card | 0 | 1 | 0 | 地点 | 地点生成 |
| `org` | 组织 | `landmark` | lore | card | 1 | 0 | 1 | 组织 | 组织生成 |
| `item` | 物品 | `sword` | lore | card | 0 | 0 | 0 | 物品 | 物品生成 |
| `world` | 世界观 | `globe` | lore | document | 0 | 0 | 0 | 世界观 | — |
| `outline` | 大纲 | `list` | outline | card | 0 | 0 | 0 | 大纲 | — |
| `event` | 事件 | `zap` | event | card | 0 | 0 | 0 | 事件 | — |

- 图标键由 `components/CategoryIcon` 绘制（空则回退 `file`）；来源 `lib/categoryIcon.ts`。
- `document` 型（作品/世界观）建书时各自动创建唯一一张卡。
- 预设分类可改名称/图标/关系/预填模板/绑定场景，不可改 `placement`/`view`，不可删。

### 6.4 骨架模板（9 份，`kind='skeleton'`）

| key | 名称 | 用途 | 小节结构 |
|---|---|---|---|
| `character` | 人物 | 人物卡预填 + 人物生成结构参考 | 角色卡封面 / 基础信息 / 人格类型 / 角色原型 / 成长与经历（含 `□` 勾选菜单） |
| `place` | 地点 | 地点卡预填 + 地点生成结构 | 地点名称 / 地点类型（多选 7 类）/ 简要描述 |
| `org` | 组织 | 组织卡预填 + 组织生成结构 | 概览 / 结构 / 成员 / 目标 |
| `item` | 物品 | 物品卡预填 + 物品生成结构 | 概览 / 来历 / 作用 |
| `world` | 世界观 | 世界观文档卡预填 | 规则 / 历史 / 地理 |
| `work` | 作品 | 作品文档卡预填 | 一句话 / 简介 / 主题 / 基调 / 参考 |
| `outline` | 大纲 | 大纲卡预填 | 所属 / 梗概 / 关键节点 |
| `event` | 事件 | 事件卡预填 | 时间 / 发生 / 影响 |
| `generic` | 通用 | 自定义分类的通用预填 | 概述 / 要点 |

### 6.5 提示词片段（4 份，`kind='prompt'`）

| key | 名称 | 用途 |
|---|---|---|
| `prompt_by_template` | 按模板生成卡片 | 约束严格按关联结构生成正文 |
| `prompt_body_only` | 只输出正文 | 去除解释/前言/后记 |
| `prompt_consistent` | 与既有设定一致 | 名称/关系/口吻保持一致 |
| `prompt_multi` | 一次多张 | 允许一次返回多张卡片 |

> 片段不绑定任何对象，由用户在系统提示词编辑器里手动插入。

### 6.6 输出要求模板（2 份，`kind='output'`）

| key | 名称 | 用途 |
|---|---|---|
| `output_cards` | 卡片 | 约束模型只输出 `{"items":[{categoryName,title,contentMd}]}` JSON；供卡片生成/灵感起书绑定 |
| `output_text` | 纯文本 | 只输出正文；供润色/摘要绑定 |

> 是否按卡片解析看绑定模板 id 是否为 `preset_tpl_output_cards`（不看文案）。卡片正文的清洗见 `lib/cards.ts`。

### 6.7 内置场景（7 个）

| 预设 key | 名称 | group | run_mode | 归属 | 输出模板 | 提示词 `@` |
|---|---|---|---|---|---|---|
| `polish` | 润色 | menu | polish | 全局 | 纯文本 | 无 |
| `summary` | 生成摘要 | menu | summary | 全局 | 纯文本 | 无 |
| `char_gen` | 人物生成 | card | cards | 本书 | 卡片 | 人物骨架 |
| `place_gen` | 地点生成 | card | cards | 本书 | 卡片 | 地点骨架 |
| `org_gen` | 组织生成 | card | cards | 本书 | 卡片 | 组织骨架 |
| `item_gen` | 物品生成 | card | cards | 本书 | 卡片 | 物品骨架 |
| `book_idea` | 灵感起书 | idea | cards | 全局 | 卡片 | 9 份骨架 |

- **全局**（润色/摘要/灵感起书）：`book_id IS NULL`，冷启动播种（§6.2），建书不复制。
- **本书生成器**（人物/地点/组织/物品）：建书时复制（§6.1），随机 id，绑 `target_category_id`。
- `group` 决定入口（`menu` 进章节 AI 行，按 `run_mode` 派发）；`run_mode` 固定执行方式。
- 自定义场景默认 `group='menu', run_mode='polish'`；内置不可删，名称/归属/输出类型只读，仅系统提示词与模型可改。


