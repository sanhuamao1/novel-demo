# AI 开发状态

## 当前基线

- 基线项目：用户上传的 `react-native-app (2).zip`
- 技术栈：React Native、TypeScript、SQLite、Jest
- 当前进度：阶段 0 审查完成；阶段 1 检索能力增强已完成代码修改，等待完整环境验证

## 已确认的现有能力

- Agent 多步工具调用与终结工具：`src/ai/agentRuntime.ts`
- 会话编排、消息持久化和系统提示词快照：`src/ai/conversationStore.ts`
- 工作区目录与检索规则：`src/ai/workspaceContext.ts`
- 按需读取卡片、模板和章节：`src/ai/tools/index.ts`
- 卡片关联与章节/模板上下文：`src/lib/contentRefs.ts`、`src/ai/contextBuilder.ts`
- 卡片别名已存储在 `lore_items.aliases_json`，并由卡片 Repository 读写

## 本轮已实施

- 新增 `src/lib/cardSearch.ts`：提供标题、别名、正文匹配评分和稳定排序。
- 修改 `src/ai/tools/index.ts`：`search_cards` 默认先匹配标题和别名；无命中时再回退正文；支持显式 `title`、`body`、`both` 范围；返回 `matchedBy` 和可选的 `matchedAlias`。
- 新增 `__tests__/cardSearch.test.ts`：覆盖标题相关度、别名匹配、正文排除和相关度排序。
- 补齐 `scripts/md-jest-transformer.js`：当前 Jest 配置引用了该文件，但上传项目中原本缺失。
- 新增 `docs/AI_DEVELOPMENT_PLAN.md`：记录分阶段范围与职责边界。

## 验证状态

- 完整 TypeScript、Jest、ESLint 检查尚未完成；独立纯逻辑 TypeScript 检查和 Node smoke test 已通过。
- 尝试执行 `npm ci --ignore-scripts --no-audit --no-fund`，在当前执行环境中超时，未能安装依赖。
- 需要在依赖可用的环境中执行：
  - `npm run typecheck`
  - `npm test -- --runInBand`
  - `npm run lint`

## 下一步

- 在依赖可用环境执行完整 TypeScript、Jest、ESLint 检查。
- 在目标 SQLite 运行时验证别名 JSON 的 LIKE 候选查询。
- 验证通过后进入阶段 2：提示词组装与职责边界。
