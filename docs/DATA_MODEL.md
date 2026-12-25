# 数据模型

DDL 以 `src/db/migrations.ts` 和 `src/db/narrativeSchema.ts` 为准，行类型见 `src/db/types.ts`。Repository 位于 `src/db/repos/`，数据库使用 OP-SQLite，文件为 `moxia.sqlite`。

## 主要表

| 表 | 用途 |
|---|---|
| `books` | 作品 |
| `chapters`、`chapter_snapshots` | 章节正文、章纲、摘要及版本 |
| `lore_categories`、`lore_items` | 分类与卡片，含标题、Markdown、别名和置顶 |
| `lore_relations` | 稳定设定关系，含方向、描述和备注 |
| `content_mentions` | 用户确认的正文提及 |
| `event_places`、`event_participants` | 事件地点与人物 |
| `event_chapters` | 事件与章节的计划关联 |
| `event_details` | 事件确认状态、开始和完成章节 |
| `narrative_details` | 叙事线初态，独立于规划正文 |
| `narrative_subjects` | 线与追踪卡片的关联，含可空语义的角色文本 |
| `narrative_beats`、`narrative_beat_revisions` | 线内事件、计划顺序、变化说明与前后状态，以及完成确认时的结果修订记录 |
| `chapter_characters` | 章节涉及人物及出现方式 |
| `md_templates` | 骨架和规则模板 |
| `ai_configs`、`presets` | 模型服务商配置与作品级 AI 预设 |
| `ai_sessions`、`ai_messages`、`ai_traces` | 会话、消息元数据和执行轨迹 |
| `ai_book_memory` | 作品级已确认长期决策及来源 |
| `app_settings` | 应用设置 |

## 关联与操作

- 作品包含章节、分类和卡片。篇纲通过 `chapters.volume_id` 关联章节，事件列表沿 `event_chapters` 汇总，按事件去重。跨篇事件可出现在多个篇纲；未分篇章节不进入汇总。
- `event_details` 在创建事件卡时初始化为 `not_started`。章节关联只表达安排。确认开始要求已关联的同作品章节，确认完成要求已开始且完成位置不早于开始。顺序按章节 `sort, created_at, id` 判断。
- `eventDetails.ts` 提供确认与撤销操作，领域状态机位于 `src/domain/narrative/eventProgress.ts`。重复相同确认安全；变更位置需先撤销。完成确认可在同一事务修订所属节点的 `state_after`，旧值写入修订记录。
- 删除开始章节或解除其关联会撤销事件开始与完成；删除或解除完成章节关联会保留开始并撤销完成。章节重排在事务内检查起止顺序，冲突时回滚。
- `narrative_details.initial_state` 是初态唯一结构化来源。其余规划说明保存在 Markdown。`narrativeDetails.ts` 支持按对象反查线。线须属于叙事分类，追踪对象可跨分类，双方必须同作品且不能是同一卡片。
- 每条线与事件最多一个节点。节点的 `sort` 表示计划顺序，不能推断事件发生。`change_description` 保留独立说明字段，结构化状态位于 `state_before`、`state_after`。
- 删除事件或叙事卡会级联清理关联与节点修订，保留另一端卡片。删除追踪对象会清理对应关联。数据库外键、唯一索引和触发器共同保护类型、作品归属与状态位置。
- `narrativeProjection.ts` 按作品、线和章节读取确认数据，调用领域投影。默认只应用完成位置早于当前章的节点。章内可传入已确认完成事件的连续顺序前缀。状态前后须连续，章节顺序须与线内顺序一致。结果不持久化，重排、撤销和修订后重新计算。

## 初始化与维护

启动执行版本化 DDL 和幂等播种。版本记录不触发自动清库。模板仅在匹配旧默认指纹时定向更新，自定义模板保留。

本阶段按开发要求不转换旧正文或修复旧叙事数据。使用新库进行叙事开发；旧库中的卡片不会自动补建初态和进度记录。开发设置提供重建入口，确认后清除全部作品、章节、卡片、会话、模板、模型配置及应用设置。启动失败页也可确认清空重建。

新增字段须同步 DDL、类型、仓储、测试及本文档。运行 `npm test -- --runInBand` 时，SQLite 测试通过 Node 的 `node:sqlite` 执行实际迁移和仓储，覆盖新库与空业务库升级。


## 导向采纳凭据

`ai_card_adoptions` 以消息 ID 和卡片序号为主键，保存采纳后的卡片 ID。卡片删除后引用置空，避免重试重建。消息删除时清理凭据。卡片写入、凭据、消息采纳状态与会话引用在同一事务中提交。起书时创建作品、写入已采纳卡片及绑定会话也使用同一事务。
