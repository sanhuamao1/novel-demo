# 墨匣 Moxia · 文档索引

各文档只负责自己那一块，避免重复与漂移。**字段语义只在 `DATA.md` 维护。**

| 文档 | 职责 | 关注点 |
|---|---|---|
| `PRODUCT.md` | 需求与行为 | 产品定位、信息架构、各功能的行为规则（**不写字段字典**） |
| `WIREFRAMES.md` | 页面草图 | 界面布局、交互与状态（**不写数据结构**） |
| `TECH.md` | 架构与实现 | 工程、模块、数据流、AI 链路、迁移机制（**字段见 DATA.md**） |
| **`DATA.md`** | **数据字典（唯一事实源）** | 每张表的字段、JSON 契约、预设 id、**内置与建书初始化清单**、已删除/废弃字段 |
| `REFACTOR_CAPABILITIES.md` | 场景→能力+预设 重构设计 | 决策、数据模型、迁移 |
| `PLAN.md` | 开发计划 | 里程碑、优先级、取舍 |
| `DEVELOPMENT.md` | 环境与构建 | JDK/SDK、Gradle、真机调试、常见问题 |
| `RUN.md` | 调试运行 · 命令速查 | 模拟器 / USB 真机 / Wi-Fi 真机的启动与排查命令 |
| `M0.md` … `M8.md` | **历史实施记录（归档）** | 各里程碑的当时方案与验收；**已过时的字段/模型以 `DATA.md` 与源码为准** |

## 约定

- 字段/枚举/JSON 结构有疑问 → 查 `DATA.md`；权威 DDL → 查 `src/db/migrations.ts`。
- 开发期数据结构以最新为准：行结构变更递增 `db/presets.ts` 的 `PRESET_VERSION`，启动时清业务表重播种（保留 `ai_configs`）。
- 历史 `M*.md` 中出现的旧字段（如 `scenes.type`、`md_templates.builtin_key`）仅代表当时状态，不要据此写新代码。
