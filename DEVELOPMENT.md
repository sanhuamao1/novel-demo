# React Native 开发指南（Windows）

项目：TestApp（RN 0.88.1 / React 19.3 / 新架构 Fabric）
包名：`com.testapp`

## 1. 本机环境（已配置，均为用户级环境变量）

| 项 | 值 |
|---|---|
| JDK | `E:\Java\jdk-17.0.21+9`（`JAVA_HOME`） |
| Android SDK | `D:\Android\Sdk`（`ANDROID_HOME` / `ANDROID_SDK_ROOT`） |
| Gradle 缓存 | `D:\gradle-home`（`GRADLE_USER_HOME`，不占 C 盘） |
| SDK 组件 | platforms `android-37.0`、build-tools `37.0.0`/`36.0.0`、NDK `27.1.12297006`、CMake `3.22.1`、cmdline-tools latest |
| 镜像 | Gradle 下载走腾讯镜像；Maven 依赖走阿里云（`D:\gradle-home\init.gradle`） |

> 前提：Node >= 22.11 与 JDK 17。Win+R 输入 `sysdm.cpl` → 环境变量可查看。
> 新开终端若 `java -version` 不是 17，就把 `%JAVA_HOME%\bin` 移到 PATH 最前面。

## 2. 新项目初始化

```powershell
# 关键：从父目录用相对目录名初始化，不要用 --directory "."（CLI 有 bug 会报 mkdir ''）
cd E:\
npx @react-native-community/cli@latest init 项目名 --directory 目标目录名 --pm npm
```

初始化后必做（首次构建会缺 SDK 组件时自动补装）：

```powershell
# 若 Gradle 下载慢，改 wrapper 为腾讯镜像
# android\gradle\wrapper\gradle-wrapper.properties:
# distributionUrl=https\://mirrors.cloud.tencent.com/gradle/gradle-9.4.1-bin.zip
```

无 sdkmanager 时，下载 cmdline-tools 解压到 `D:\Android\Sdk\cmdline-tools\latest`，再用
`$env:JAVA_HOME\bin;$env:ANDROID_HOME\cmdline-tools\latest\bin` 调 `sdkmanager`。

## 3. 日常开发

```powershell
cd E:\react-native-app

# 终端 1：Metro 打包服务（保持运行）
npx react-native start

# 终端 2：构建并安装到真机（首次约 10 分钟，之后增量很快）
npx react-native run-android
```

- 改了 `App.tsx` 等 JS/TS：保存即热重载，**无需重装**。
- 改了原生代码 / 加新原生依赖：重新 `run-android`。
- 只装已构建好的 APK：
  ```powershell
  adb install -r -t android\app\build\outputs\apk\debug\app-debug.apk
  ```
- 手机与电脑同一 Wi-Fi 时可无线调试（先用 USB 执行一次 `adb tcpip 5555`，再 `adb connect 手机IP:5555`）。

## 4. 调试

```powershell
# 设备列表
adb devices -l

# 端口转发（真机连本机 Metro，必须）
adb reverse tcp:8081 tcp:8081

# 看 JS 日志 / 崩溃
adb logcat -t 400 | Select-String "ReactNativeJS|FATAL|AndroidRuntime"

# 截图到本机
adb exec-out screencap -p > shot.png
```

- 摇一摇手机（或 `adb shell input keyevent 82`）→ Dev Menu：Reload / Debugger / DevTools。
- DevTools：浏览器打开 `http://localhost:8081` 的调试入口。
- 校验代码：`npx tsc --noEmit` 和 `npx eslint .`

## 5. 常见问题

| 现象 | 处理 |
|---|---|
| `INSTALL_FAILED_USER_RESTRICTED`（小米/红米） | 设置 → 更多设置 → 开发者选项 → 打开「USB 安装」；安装时手机弹框点「允许」。需登录小米帐号且插 SIM |
| 构建卡在 `Downloading gradle-x.x.zip` | wrapper 换成 `https://mirrors.cloud.tencent.com/gradle/...` |
| 依赖下载慢 / 超时 | 确认 `D:\gradle-home\init.gradle` 存在（阿里云 Maven 镜像） |
| `javax.xml.bind...ClassNotFound` 跑 sdkmanager | 用 JDK 17，不用 JDK 8/11 老工具 |
| App 白屏 / 连不上 Metro | 执行 `adb reverse tcp:8081 tcp:8081`，并确认 Metro 在跑；再 Reload |
| CLI init 报 `mkdir ''` | 不要用 `--directory .`，改为从父目录传相对目录名 |
| 打包体积大（debug ~120MB） | 正常；用 `assembleRelease` 出正式包并开启 Hermes 混淆 |
| Gradle 报 Java 版本不符 | `$env:JAVA_HOME` 必须指向 JDK 17（RN 0.88 要求） |

## 6. 目录速查

```
App.tsx                     界面入口
index.js                    注册入口
android/app/build.gradle    applicationId / 版本号 / SDK 级别
android/build.gradle        compileSdk 37 / minSdk 24 / targetSdk 36 / NDK
android/gradle/wrapper/     Gradle 版本与下载源
D:\gradle-home\init.gradle  Maven 镜像配置
```
