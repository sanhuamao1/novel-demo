# 技术架构

## 1. 技术栈

| 技术 | 用途 |
|---|---|
| React Native | 移动端 UI 与运行时 |
| TypeScript | 类型系统 |
| React Navigation | 原生栈与底部 Tab 导航 |
| `@op-engineering/op-sqlite` | 本地 SQLite |
| Jest | 单元测试 |
| ESLint / TypeScript | 静态检查 |

实际依赖版本以 `package.json` 和锁文件为准。

## 2. 目录职责

```text
src/
  ai/          AI 会话编排、Agent、上下文、请求日志和工具
  components/  跨页面复用的 UI 组件
  db/          数据库初始化、迁移、预设、类型和 Repository
    repos/     按实体划分的数据读写
    prompts/   内置提示词文本
    skeletons/ 内置 Markdown 骨架
  features/    按业务页面组织的功能模块
  hooks/       可复用交互逻辑
  lib/         纯逻辑、解析、格式化和业务规则
  nav/         导航定义与路由类型
  state/       应用级状态
  theme/       主题 Token
  types/       第三方类型补充
```

## 3. 启动与数据库初始化

1. `App.tsx` 初始化应用 Provider 和导航容器。
2. `BootGate` 等待数据库准备并处理启动阶段状态。
3. `getDb()` 单例打开 `moxia.sqlite`。
4. 设置 WAL 模式，执行 `migrations.ts` 中尚未运行的迁移。
5. 同步内置预设版本；版本变化时按当前开发策略清理作品相关数据并重新播种。
6. 执行幂等 `seed()`，写入缺失的内置 Markdown 骨架。
7. `CurrentBookContext` 解析已选作品，导航据此进入书架或作品主界面。

注意：`syncPresetData()` 的预设版本变化会清除作品、章节、卡片、会话等业务数据；模型服务商配置会保留。这是当前代码的开发阶段策略，升级预设版本前必须谨慎。

## 4. 导航结构

根栈位于 `src/nav/RootNavigator.tsx`，主 Tab 位于 `src/nav/MainTabs.tsx`。

```text
RootStack
├── Shelf
├── Main
│   ├── Chapters Stack
│   │   ├── ChapterList
│   │   ├── ChapterEditor
│   │   ├── VersionList / VersionDiff
│   │   └── ItemPreview / ItemEdit
│   ├── Outline Stack
│   │   ├── OutlineHome
│   │   └── ItemPreview / ItemEdit
│   ├── Lore Stack
│   │   ├── CategoryList
│   │   ├── CategoryEdit
│   │   └── ItemPreview / ItemEdit
│   ├── AI
│   └── Settings Stack
│       ├── SettingsHome / About
│       ├── AI Config / Preset / Capability
│       ├── Template
│       └── AI Wire Debug
├── BookForm / BookIdea
└── CardDraftDetail
```

## 5. 分层与数据流

- **features**：页面级 UI，负责组合组件、调用 Hooks 和 Repository。
- **hooks**：封装自动保存、编辑器状态、未保存变更保护和卡片动作。
- **lib**：承载可测试的纯逻辑与领域规则，不直接负责页面布局。
- **db/repos**：封装 SQL 查询和写入，页面不应散落重复 SQL。
- **ai**：组织模型请求、会话状态、上下文、Agent 工具循环和结果处理。

常见数据流：

```text
Screen
  → Hook / lib
  → Repository
  → SQLite

AI Screen
  → conversationStore
  → contextBuilder / workspaceContext
  → provider / SSE
  → agentRuntime + tools
  → conversationStore
  → Repository
```

## 6. 状态管理

- 当前作品由 `CurrentBookContext` 提供。
- 数据实体以 SQLite 为持久化来源。
- AI 会话运行态由 `conversationStore` 管理，并通过订阅向界面推送更新。
- 编辑器本地输入状态与数据库持久化分离，由自动保存 Hook 协调。

## 7. 关键文件

| 文件 | 职责 |
|---|---|
| `App.tsx` | 应用入口 |
| `src/nav/RootNavigator.tsx` | 根导航 |
| `src/nav/MainTabs.tsx` | 五个主 Tab 与子栈 |
| `src/state/CurrentBookContext.tsx` | 当前作品状态 |
| `src/db/db.ts` | 数据库单例、启动初始化 |
| `src/db/migrations.ts` | 数据库迁移 |
| `src/db/presets.ts` | 内置分类和模板定义 |
| `src/ai/conversationStore.ts` | AI 会话发送、状态与持久化协调 |
| `src/ai/agentRuntime.ts` | Agent 工具循环 |
| `src/ai/contextBuilder.ts` | 关联内容解析与系统提示词组装 |
| `src/ai/tools/index.ts` | Agent 工具定义与执行入口 |
| `src/lib/stages.ts` | 创作导向阶段定义和进度规则 |
