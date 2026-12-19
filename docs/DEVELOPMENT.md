# 开发维护

## 1. 环境

项目为 React Native TypeScript 应用。请先安装与当前 React Native 版本匹配的 Node.js、Android Studio/Android SDK；iOS 构建需要 macOS、Xcode 和 CocoaPods。

依赖版本以 `package.json` 与锁文件为准。

## 2. 安装与运行

```bash
npm install
npm start
npm run android
```

iOS（macOS）：

```bash
npm run ios
```

## 3. 常用检查

```bash
npm run typecheck
npm run lint
npm test
```

单独运行测试：

```bash
npx jest __tests__/某个测试文件.test.ts
```

## 4. 构建

Android Release：

```bash
npm run android:release
```

脚本定义在 `package.json`。签名、环境变量和原生工程配置以 Android/iOS 工程文件为准。

## 5. 数据库维护

- 数据库初始化入口：`src/db/db.ts`。
- DDL 与迁移：`src/db/migrations.ts`。
- 行类型：`src/db/types.ts`。
- 数据访问：`src/db/repos/`。
- 内置分类、骨架模板：`src/db/presets.ts`、`src/db/seed.ts`。

新增数据库字段时：
1. 在 `migrations.ts` 末尾增加迁移，不改写已使用的旧迁移。
2. 更新 `db/types.ts`。
3. 更新对应 Repository 和调用代码。
4. 增加或更新测试。
5. 更新 `docs/DATA_MODEL.md`。

**重要：** 当前 `PRESET_VERSION` 变化会触发作品业务数据清理并重新播种。开发时不要在已有真实数据的数据库上随意提升该版本。调整前检查 `src/db/db.ts` 的 `syncPresetData()`。

## 6. AI 调试

- 模型配置页面用于检查服务商地址、API Key 和模型。
- AI 调试页面用于查看请求/响应记录。
- Agent 执行轨迹由 `ai_traces` 保存。
- 相关实现：`src/ai/wireLog.ts`、`src/ai/agentRuntime.ts`、`src/ai/conversationStore.ts`。

## 7. 测试范围

`__tests__/` 当前覆盖 AI 请求与会话、Agent、能力、卡片、引用、提及、关系、阶段、SSE、Markdown、版本差异等纯逻辑和业务模块。

修改业务规则时，应优先补充对应单元测试。

## 8. 代码维护约定

- 页面放在 `src/features/<业务>/`。
- 可复用 UI 放在 `src/components/`。
- 可复用交互放在 `src/hooks/`。
- 可独立测试的业务规则放在 `src/lib/`。
- SQL 访问集中在 `src/db/repos/`。
- AI 编排放在 `src/ai/`。
- 导航参数同步维护 `src/nav/types.ts`。
- 删除功能时同步清理页面入口、导航、Repository、测试和文档，避免只删 UI 留下过期说明。
