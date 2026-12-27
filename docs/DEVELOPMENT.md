# 开发维护

每个开发阶段均需遵守 [工程开发规范](ENGINEERING_STANDARDS.md)，包括职责划分、封装、健壮性、测试和交付检查。

## 环境与运行

使用 Node.js 22.11 以上、项目对应的 Android SDK 和 JDK。iOS 构建需要 macOS、Xcode 和 CocoaPods。依赖版本以 `package.json` 和锁文件为准。

```powershell
npm install
npm start
```

另开终端运行真机或模拟器。

```powershell
adb devices -l
npm run android
adb reverse tcp:8081 tcp:8081
```

修改 JS/TS 后可热更新。修改原生代码或原生依赖后重新构建。调试日志可用 `adb logcat -t 400 | Select-String "ReactNativeJS|FATAL|AndroidRuntime"`。真机连不上 Metro 时检查服务和端口转发。

### Android 独立安装包

在仓库根目录执行以下命令。Release 包内置 JS 和资源，拔掉 USB 后可以独立启动。在线 AI 功能仍需网络和模型配置。

```powershell
adb devices -l
Push-Location android
try { .\gradlew.bat :app:assembleRelease } finally { Pop-Location }
adb install -r android/app/build/outputs/apk/release/app-release.apk
```

当前默认构建 arm64-v8a，包名为 `com.moxia.app`。本机测试用 Release 与 Debug 共用调试签名，正式分发前需配置正式签名。覆盖安装使用 `-r` 保留应用数据。遇到签名冲突时先核对原签名，避免卸载导致本地作品丢失。

Android Release 使用 `npm run android:release`，签名配置见 Android 工程。iOS 使用 `npm run ios`。

## 检查与评估

```powershell
npm run typecheck
npm test -- --runInBand
npm run lint
node scripts/evaluation/smoke.cjs
```

真实模型评估需要兼容 Chat Completions 的接口，会消耗 API 额度。密钥从环境变量读取。

```powershell
$env:EVAL_BASE_URL = "https://接口地址/v1"
$env:EVAL_API_KEY = "密钥"
$env:EVAL_MODEL = "模型名称"
# 可选评审和测试组
$env:EVAL_JUDGE = "1"
$env:EVAL_JUDGE_MODEL = "评审模型"
$env:EVAL_SUITE = "cards"
npm run eval:live
npm run eval:compare -- eval-results/第一份.json eval-results/第二份.json
```

不设置 `EVAL_SUITE` 时运行全部样例，可选组为 `ideas`、`cards`、`retrieval`、`collaboration`、`context`。评估报告保存在 Git 忽略的 `eval-results/`，包含输出和评审依据。评审分数供人工比较。独立评估使用虚构资料和非流式工具循环，移动端行为由应用测试及设备验证覆盖。

## 维护约定

- 页面放在 `src/features/`，通用交互放在 `src/hooks/`，领域逻辑放在 `src/lib/`。
- SQL 访问集中在 `src/db/repos/`。追加迁移并同步类型和数据文档。
- AI 编排放在 `src/ai/`。修改工具、提示词或上下文时更新相关测试。
- 导航变更同步更新路由类型和用户指南。
- `PRESET_VERSION` 仅记录预设版本，启动不据此清库。开发设置可在确认后重建数据库。

- 更新骨架时在 `src/db/seed.ts` 登记旧默认内容指纹，验证自定义模板保留，保留自定义模板。
