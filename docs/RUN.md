# 调试运行 · 命令速查

> debug 包依赖 Metro（默认 `8081`）。改 JS/TS 保存即热更新；改原生/依赖才需重新 `run-android`。
> 包名：`com.moxia.app`　入口 Activity：`com.moxia.app/.MainActivity`

## 0. 通用：先起 Metro（每种方式都要）

```powershell
cd E:\react-native-app
npx react-native start --reset-cache
```
- 保持此终端不关，看到 `Port: 8081` 即就绪。
- 校验：浏览器开 `http://localhost:8081/status` → `packager-status:running`。
- 看到 `Use port 8082 instead` = 已有第二个 Metro，只保留 8081 那一个。

---

## A. 模拟器（MuMu）

```powershell
# 连接（MuMu Nx 用 16384；旧版用 7555，二选一，别同时连）
adb connect 127.0.0.1:16384
adb devices -l                       # 应只有一台 device

# 构建安装（MuMu 是 x86_64，走原生最快）
npx react-native run-android --deviceId 127.0.0.1:16384 --extra-params "-PreactNativeArchitectures=x86_64"

# 端口映射 + 启动
adb -s 127.0.0.1:16384 reverse tcp:8081 tcp:8081
adb -s 127.0.0.1:16384 shell am start -n com.moxia.app/.MainActivity
```

---

## B. 真机 · USB

```powershell
adb devices -l                       # 看到你的设备 = device
# 首次未授权时：手机上点「允许 USB 调试」

npx react-native run-android         # 单设备可省略 --deviceId

# 映射（每次插拔/重启都要重做）
adb reverse tcp:8081 tcp:8081
adb reverse --list                   # 确认 tcp:8081 → tcp:8081
```

---

## C. 真机 · Wi-Fi（与电脑同一局域网）

```powershell
# 1) 先用 USB 连一次，开启 TCP 模式（只需一次；之后可拔线）
adb devices -l
adb tcpip 5555

# 2) 查手机 IP（设置→WLAN→当前网络，或：）
adb shell ip -f inet addr show wlan0

# 3) 无线连接（拔线后）
adb connect <手机IP>:5555
adb devices -l

# 4) 无线无法 adb reverse，改用「Metro 走电脑 IP」方式：
adb shell input keyevent 82          # Dev Menu → Settings → Debug server host
# 填：<电脑局域网IP>:8081   （查电脑IP：ipconfig）
```

---

## D. 重新加载 / 常用调试

```powershell
# Dev Menu（Reload / DevTools）——终端1按 r 也可重载
adb shell input keyevent 82

# JS 日志 / 崩溃
adb logcat -t 400 | Select-String "ReactNativeJS|FATAL|AndroidRuntime"

# 截图
adb exec-out screencap -p > shot.png

# 只装已构建的 APK（不重编）
adb install -r -t android\app\build\outputs\apk\debug\app-debug.apk
```

---

## E. 排查（红屏 Unable to load script）

```powershell
# 1) Metro 是否在跑（无输出=没跑）
Get-NetTCPConnection -State Listen | Where-Object { $_.LocalPort -eq 8081 }

# 2) 映射是否存在
adb reverse --list

# 3) 多设备歧义时
adb -s 127.0.0.1:16384 reverse tcp:8081 tcp:8081
```

- 无 Metro → 起第 0 步。
- 有 Metro 仍红屏 → 补 `adb reverse`，再 Dev Menu → Reload。
- Java 版本报错 → JDK 17 放 PATH 最前：
  ```powershell
  $env:PATH = "E:\Java\jdk-17.0.21+9\bin;$env:PATH"; java -version
  ```
