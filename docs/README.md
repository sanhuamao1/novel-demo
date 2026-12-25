# 文档索引

本目录按职责拆分项目说明，避免产品、功能、代码和数据规则互相重复。

| 文档 | 解决的问题 |
|---|---|
| [PROJECT.md](PROJECT.md) | 墨匣是什么，核心概念与产品边界是什么 |
| [FEATURES.md](FEATURES.md) | 当前版本有哪些功能，各模块如何协作 |
| [USER_GUIDE.md](USER_GUIDE.md) | 用户如何完成常见创作操作 |
| [ARCHITECTURE.md](ARCHITECTURE.md) | 工程如何组织，页面、状态和业务层如何连接 |
| [DATA_MODEL.md](DATA_MODEL.md) | SQLite 中保存什么数据，实体如何关联 |
| [AI_SYSTEM.md](AI_SYSTEM.md) | AI 配置、上下文、记忆、Agent 和评估如何工作 |
| [AI_IMPLEMENTATION.md](AI_IMPLEMENTATION.md) | AI 业务契约、卡片格式和实现边界 |
| [AI_CREATION_AND_RETRIEVAL_REDESIGN.md](AI_CREATION_AND_RETRIEVAL_REDESIGN.md) | AI 阶段、检索、叙事事件与改名同步的设计与实现说明 |
| [DEVELOPMENT.md](DEVELOPMENT.md) | 如何安装、运行、检查、评估和维护项目 |
| [ENGINEERING_STANDARDS.md](ENGINEERING_STANDARDS.md) | 每阶段的结构、封装、健壮性与维护验收规范 |
| [NARRATIVE_HANDOFF.md](NARRATIVE_HANDOFF.md) | 叙事系统交接、已完成变更与待开发事项 |
| [NARRATIVE_DEVELOPMENT_PLAN.md](NARRATIVE_DEVELOPMENT_PLAN.md) | 叙事系统分阶段开发计划 |
| [NARRATIVE_UI_DESIGN.md](NARRATIVE_UI_DESIGN.md) | 叙事系统界面草图与交互计划 |
| [NARRATIVE_PLAN.md](NARRATIVE_PLAN.md) | 早期叙事方案讨论稿，仅供追溯 |

## 文档边界

- 产品定位与核心概念只在 `PROJECT.md` 详细说明。
- 功能行为与规则只在 `FEATURES.md` 详细说明；操作步骤放在 `USER_GUIDE.md`。
- 工程结构放在 `ARCHITECTURE.md`；数据库字段和关系放在 `DATA_MODEL.md`。
- AI 专属运行机制放在 `AI_SYSTEM.md`。
- AI 改码时必须遵守的工具、模板和卡片契约放在 `AI_IMPLEMENTATION.md`。
- 开发命令、测试与迁移规范放在 `DEVELOPMENT.md`。
- 通用工程要求放在 `ENGINEERING_STANDARDS.md`，各阶段计划引用该规范。

## 维护原则

1. 以 `src/` 当前实现为事实来源，旧文档不作为功能依据。
2. 新增或删除功能时，同步更新 `FEATURES.md`；影响用户操作时更新 `USER_GUIDE.md`。
3. 数据库变更以 `src/db/migrations.ts` 和 `src/db/types.ts` 为准。
4. AI 行为变更以 `src/ai/`、`src/lib/`、`src/db/repos/` 的实现为准。
5. 当前功能文档以实现为准。开发计划与交接文档单独标注尚未实现的内容。
