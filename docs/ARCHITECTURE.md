# 技术架构

## 工程结构

| 目录 | 职责 |
|---|---|
| `src/features/` | 章节、规划、设定、AI、设置等页面 |
| `src/components/`、`src/hooks/` | 复用 UI、编辑与自动保存 |
| `src/lib/` | 卡片、引用、关系、文本等领域逻辑 |
| `src/db/` | SQLite 初始化、迁移、类型、预设和 Repository |
| `src/ai/` | 模型请求、Agent、提示词、上下文和评估 |
| `src/nav/`、`src/state/` | 导航和当前作品状态 |

应用使用 React Native、TypeScript、React Navigation 和 OP-SQLite。依赖版本以 `package.json` 为准。

## 启动和数据流

`App.tsx` 经启动门控初始化数据库，执行迁移、预设同步和播种。当前作品状态决定进入书架或作品工作区。

页面通过 Hook、领域逻辑和 Repository 读写 SQLite。AI 页面通过 `src/ai/index.ts` 进入会话编排，准备上下文后调用模型传输层。Agent 按权限执行读取工具，结果由会话层持久化并通知界面。

## 导航

根导航位于 `src/nav/RootNavigator.tsx`，主入口位于 `src/nav/MainTabs.tsx`。工作区包含章节、规划、设定、AI 和设置。卡片草稿由详情页检查并采纳。

## 数据边界

作品是主要数据隔离边界。章节、卡片、预设和会话以 SQLite 为持久化来源。AI 运行状态通过会话订阅更新界面，编辑器通过自动保存协调本地输入与持久化。表关系见 [数据模型](DATA_MODEL.md)，AI 细节见 [AI 系统](AI_SYSTEM.md)。
