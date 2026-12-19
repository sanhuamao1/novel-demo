# 墨匣 Moxia

墨匣是一款基于 React Native 的本地优先小说创作 App。它将章节写作、作品规划、设定卡片和 AI 辅助创作整合在同一个作品空间中。

## 核心功能

- **章节**：正文与章纲编辑、字数统计、润色、摘要、版本快照与对比。
- **规划**：通过作品内的规划类卡片组织整体大纲、分卷和事件。
- **设定**：管理人物、世界观、地点、组织、物品等分类与卡片；支持文档型分类、别名、正文提及识别和关系。
- **AI**：作品内对话、资料检索、结构化卡片草稿、创作导向阶段、章节润色与摘要。
- **配置**：管理模型服务商、模型、AI 预设、能力覆盖和 Markdown 模板。

## 技术概览

- React Native、TypeScript
- React Navigation
- SQLite（`@op-engineering/op-sqlite`）
- Jest、ESLint、TypeScript

## 开始开发

```bash
npm install
npm start
npm run android
```

其他命令见 [开发维护](docs/DEVELOPMENT.md)。

## 文档

完整文档索引见 [docs/README.md](docs/README.md)。

> 本仓库文档以当前源代码为准。未在代码中实现的设想、历史功能和路线图不作为现行功能说明。
