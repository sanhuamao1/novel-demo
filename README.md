# 墨匣 Moxia

在手机上写完一本书——章节、设定、大纲全存在本机，AI 只在你主动调用时，用你自己配置的模型接口参与写作。

- **数据本地**：SQLite 单库，无账号、无云同步、断网可写。
- **一切皆卡片**：人物、地点、物品、组织、世界观、作品、大纲、事件都是「分类 → 卡片」，正文支持 Markdown 与卡片 / 模板关联，同类卡片间的关系可可视化成关系图。
- **AI 可控**：OpenAI 兼容端点，多套厂商配置；用「能力」定义 AI 动作，用「预设」保存一次对话的完整装配。
- **改稿不慌**：快照引擎覆盖润色采纳、回滚等关键节点，随时对比回滚。

技术栈：React Native 0.88.1 / React 19.3（新架构）/ TypeScript，Android 优先。

## 文档

| 文档 | 内容 |
|---|---|
| [docs/PRODUCT.md](docs/PRODUCT.md) | 产品定位、核心模型与流程 |
| [docs/WIREFRAMES.md](docs/WIREFRAMES.md) | 页面地图与关键交互 |
| [docs/TECH.md](docs/TECH.md) | 架构、模块、AI 链路 |
| [docs/DATA.md](docs/DATA.md) | 数据字典（字段唯一事实源） |
| [docs/RUN.md](docs/RUN.md) | 调试运行命令速查 |
| [DEVELOPMENT.md](DEVELOPMENT.md) | 环境、构建与常见问题 |

## 快速开始

```bash
npm install

# 终端 1：Metro
npm start

# 终端 2：构建并安装到真机
npm run android
```

环境配置见 [DEVELOPMENT.md](DEVELOPMENT.md)。

## 质量校验

```bash
npm run typecheck
npm run lint
npm test
```
