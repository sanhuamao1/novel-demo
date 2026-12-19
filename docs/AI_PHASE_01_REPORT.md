# 阶段 1：检索能力增强

## 本阶段目标

提升 `search_cards` 对人物、地点、组织等实体名称的定位准确度，优先命中卡片标题和别名，避免正文中偶然提及关键词的卡片挤占身份检索结果。

## 修改内容

### 1. 新增检索相关度计算

文件：`src/lib/cardSearch.ts`

- 精确标题：100 分。
- 精确别名：95 分。
- 标题前缀：85 分。
- 别名前缀：82 分。
- 标题包含：70 分。
- 别名包含：68 分。
- 正文包含：20 分。
- 相关度相同时，更新时间较新的结果优先。

评分用于排序，不作为是否存在资料的事实判断。匹配结果会标注命中来源。

### 2. 改进 `search_cards`

文件：`src/ai/tools/index.ts`

- 默认先查标题和 `aliases_json`。
- 标题/别名无命中时，才扩大到正文。
- `in=title` 表示标题与别名；`in=body` 只查正文；`in=both` 同时检索并按相关度排序。
- 返回 `matchedBy`，值为 `title`、`alias` 或 `body`；别名命中时额外返回 `matchedAlias`。
- 保留当前作品范围限制、只读工具和原有工具参数结构。

### 3. 补充测试基础

文件：
- `__tests__/cardSearch.test.ts`
- `scripts/md-jest-transformer.js`

新增测试覆盖精确标题优先、别名匹配、正文命中排除和相关度排序。另修复上传项目中 Jest 配置引用的 Markdown transformer 文件缺失问题。

## 验证情况

- `cardSearch.ts` 与 `aliases.ts` 的独立 TypeScript 严格检查通过。
- 使用 Node 执行 4 项检索逻辑 smoke test，4/4 通过。
- Markdown Jest transformer 的独立加载检查通过。
- 完整 `npm ci` 在当前执行环境中超时，依赖未能安装；因此本阶段尚未运行完整 `npm test`、`npm run typecheck` 和 `npm run lint`。

## 注意事项

- 本阶段没有新增数据库字段，复用现有 `lore_items.aliases_json`。
- 没有引入 FTS5、向量数据库或外部服务。
- 检索候选在数据库侧最多读取 500 条，再在应用侧排序，最终返回最多 20 条。若后续作品规模显著增长，需要再评估分页、FTS 索引和查询性能。
- 目前别名按已有 JSON 字段读取；不对卡片正文中临时出现的称呼自动推断为正式别名。

## 后续

在依赖可用环境完成完整检查后，进入阶段 2：提示词组装与职责边界。
