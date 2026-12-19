# 数据模型

## 1. 存储概况

数据库文件为 `moxia.sqlite`，由 `@op-engineering/op-sqlite` 管理。DDL 与迁移以 `src/db/migrations.ts` 为准；TypeScript 行类型见 `src/db/types.ts`。

数据库通过外键维护主要实体关系，并在作品删除时级联删除所属数据。

## 2. 核心实体

| 表 | 用途 | 关键字段 |
|---|---|---|
| `books` | 作品 | `id`、`title`、`status`、排序与时间 |
| `chapters` | 章节 | `book_id`、`title`、`content`、`outline`、`status`、`volume_id`、字数、摘要 |
| `chapter_snapshots` | 正文快照 | `chapter_id`、正文、哈希、触发来源、备注、锁定状态 |
| `lore_categories` | 分类 | `book_id`、`placement`、`view`、关系配置、卡片模板、预设键 |
| `lore_items` | 卡片/文档内容 | `book_id`、`category_id`、标题、Markdown 正文、别名、置顶 |
| `content_mentions` | 已确认的正文提及 | 来源类型/ID、目标卡片、匹配文本、次数 |
| `md_templates` | Markdown 模板 | `key`、名称、类型、内容 |
| `ai_configs` | 模型服务商配置 | Base URL、API Key、默认模型、模型列表、参数 |
| `presets` | 作品级 AI 预设 | 能力键、指令、关联内容 JSON、模型 JSON |
| `ai_sessions` | AI 会话 | 作品、能力键、阶段键、预设、会话配置、模型、快照、状态 |
| `ai_messages` | 会话消息 | 角色、内容、状态、上下文和元数据 |
| `ai_traces` | Agent 执行轨迹 | 会话/消息、步骤、类型、工具、参数摘要和状态 |
| `app_settings` | 应用设置 | `key` / `value` |

> 以上为主要业务表概览，不替代迁移文件中的完整 DDL。若表名或字段有差异，以当前 `migrations.ts` 为准。

## 3. 主要关系

```text
books
 ├── chapters
 │    ├── chapter_snapshots
 │    └── volume_id ───────────────┐
 ├── lore_categories               │
 │    └── lore_items ◀─────────────┘
 │         └── content_mentions → lore_items
 ├── presets
 └── ai_sessions
      ├── ai_messages
      └── ai_traces

ai_configs ← ai_sessions
md_templates ← lore_categories.card_template_id
```

- 一个作品包含多章、多分类、多张卡片、多个预设和多个 AI 会话。
- 一个分类包含多张卡片；文档型分类在业务逻辑上维持一条承载内容的卡片。
- 章节可选关联一张分卷卡片；卡片删除后章节关联置空。
- 正文提及由来源内容指向目标卡片，目标卡片删除时提及记录级联删除。
- 会话包含多条消息和多条执行轨迹。

## 4. 关键字段与枚举

### 作品与章节

- 作品状态：`writing`、`done`、`archived`。
- 章节状态：`pending`、`draft`、`done`。
- `chapters.outline` 保存章纲；正文保存在 `content`。
- `summary` 与 `summary_at` 保存摘要及生成时间。

### 分类与卡片

- `placement`：`lore`、`outline`、`narrative`。
- `view`：`card`、`document`。
- `lore_items.content_md` 为 Markdown 内容。
- `aliases_json` 为别名 JSON 数组。
- `pinned` 控制卡片置顶排序。
- `preset_key` 用于识别内置分类，不依赖分类显示名称。

### 模板

- `kind`：`skeleton`、`rule`。
- `key` 用于识别内置骨架；用户模板可没有内置 key。
- 分类通过 `card_template_id` 关联卡片模板。

### AI

- `ai_configs.models_json` 保存服务商可选模型列表。
- `presets.attachments_json` 保存 `ContentRef[]`。
- `presets.model_json` 和 `ai_sessions.config_json` 保存模型及会话配置 JSON。
- `ai_sessions.stage_key` 非空表示创作导向阶段会话；普通会话为空。
- `ai_messages.context_json` 保存消息对应上下文；`meta_json` 保存消息元数据。
- `ai_traces` 保存展示用执行轨迹，不作为对话历史重放。

## 5. 卡片关系与内容提及

二者不可混为一谈：

- **卡片关系**：关系文本保存在分类的 `lore_categories.relations_text` 字段中；`src/lib/relations.ts` 负责解析和序列化关系行。
- **内容提及**：系统从正文中识别标题或别名，经用户确认后由 `content_mentions` 保存。

正文中的普通卡片名称/别名识别不依赖特殊 `[[c:...]]` 标记。

## 6. 数据库版本与初始化

- `SCHEMA_VERSION` 等于迁移数组长度。
- `migrate()` 根据 SQLite `user_version` 依次执行迁移。
- 启动时执行预设版本同步和幂等模板播种。
- 当前开发策略下，`PRESET_VERSION` 变化会清空作品相关业务数据并重新播种；模型服务商配置保留。
- 清库入口由 `resetDb()` 提供。

## 7. 维护约定

1. 新增字段必须添加迁移，不直接修改已发布版本的历史迁移。
2. 同步更新 `src/db/types.ts`、对应 Repository 和测试。
3. 更新本文件的实体字段与关系说明。
4. 涉及预设结构时检查 `PRESET_VERSION` 及启动清理行为。
