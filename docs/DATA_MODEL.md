# 数据模型

DDL 以 `src/db/migrations.ts` 为准，行类型见 `src/db/types.ts`，读写封装在 `src/db/repos/`。数据库使用 OP-SQLite，文件为 `moxia.sqlite`。

## 主要表

| 表 | 用途 |
|---|---|
| `books` | 作品 |
| `chapters`、`chapter_snapshots` | 章节正文、章纲、摘要及版本 |
| `lore_categories`、`lore_items` | 分类与卡片，卡片包含标题、Markdown、别名和置顶状态 |
| `lore_relations` | 卡片间关系，含方向、描述和备注 |
| `content_mentions` | 用户确认的正文提及，记录来源与目标卡片 |
| `event_places`、`event_participants` | 事件关联地点、人物及参与角色 |
| `event_chapters` | 事件与章节的多对多关联 |
| `narrative_beats` | 叙事线中的事件、顺序、变化和影响 |
| `chapter_characters` | 章节涉及人物及出现方式 |
| `md_templates` | 骨架和规则模板 |
| `ai_configs`、`presets` | 模型服务商配置与作品级 AI 预设 |
| `ai_sessions`、`ai_messages`、`ai_traces` | 会话、消息元数据和执行轨迹 |
| `ai_book_memory` | 按作品和键保存的已确认长期决策及来源消息 |
| `app_settings` | 应用设置 |

## 关联规则

- 作品包含章节、分类、卡片、预设和会话。规划、叙事和设定共用卡片表，通过分类用途区分。
- 章节可通过 `volume_id` 关联篇纲卡片。
- 篇纲的事件通过 `chapters.volume_id → event_chapters → lore_items` 汇总，按事件去重。跨篇事件可出现在多个篇纲中。篇纲不直接保存事件关联。
- 旧版 `event_volumes` 已移除。升级迁移删除旧直接关联，保留章节关联和卡片。无法自动推断旧关联对应的章节。
- 篇纲汇总查询位于 `src/db/repos/eventChapters.ts` 的 `listEventsByVolume`，预览组件为 `src/components/VolumeEvents.tsx`。
- 卡片关系保存在 `lore_relations`，方向为 `directed`、`bidirectional` 或 `undirected`。
- 正文提及通过标题和别名识别，确认后写入 `content_mentions`。事件参与者、地点及叙事节点使用独立关联表。
- 会话元数据保存卡片草稿、任务状态和历史压缩信息。正式卡片由用户采纳后写入。

## 初始化与维护

启动时执行增量迁移和预设播种。当前 `PRESET_VERSION` 变化会清除作品业务数据并重新播种，模型配置保留。检测到部分旧会话表结构异常时也可能重建数据库。修改版本前务必备份重要数据。

新增字段时追加迁移，更新行类型、Repository、测试及本文档。

模板正文与末尾 guide 同存于 `md_templates.content`。播种仅定向更新匹配旧默认指纹的模板，保留用户修改和自定义模板，不改已有卡片正文。叙事初态目前只保存在卡片正文，后续结构化迁移需先迁移或重新确认。
