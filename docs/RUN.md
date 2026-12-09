# 调试运行 · 命令速查

Debug 包依赖 Metro（默认 `8081`）。改 JS/TS 保存即热更新；改原生或依赖才需重新构建。
包名：`com.moxia.app`；入口：`com.moxia.app/.MainActivity`。

## 0. 启动 Metro

```powershell
cd E:\react-native-app
npx react-native start --reset-cache
```

保持终端不关；浏览器打开 `http://localhost:8081/status` 应返回 `packager-status:running`。

## A. 模拟器（MuMu）

```powershell
adb connect 127.0.0.1:16384          # 旧版 MuMu 用 7555，二选一
adb devices -l

npx react-native run-android --deviceId 127.0.0.1:16384 --extra-params "-PreactNativeArchitectures=x86_64"
adb -s 127.0.0.1:16384 reverse tcp:8081 tcp:8081
adb -s 127.0.0.1:16384 shell am start -n com.moxia.app/.MainActivity
```

## B. 真机 · USB

```powershell
adb devices -l                       # 首次需在手机上允许 USB 调试
npx react-native run-android
adb reverse tcp:8081 tcp:8081        # 插拔 / 重启后需重做
adb reverse --list
```

## C. 真机 · Wi-Fi

```powershell
# 仅首次：USB 连接后开启 TCP
adb tcpip 5555
adb shell ip -f inet addr show wlan0   # 查手机 IP

# 拔线后
adb connect <手机IP>:5555
adb devices -l

# Wi-Fi 下不能用 adb reverse：让 Metro 走电脑 IP
adb shell input keyevent 82
# Dev Menu → Settings → Debug server host
# 填 <电脑局域网IP>:8081
```

## D. 重载与调试

```powershell
adb shell input keyevent 82            # Dev Menu
adb logcat -t 400 | Select-String "ReactNativeJS|FATAL|AndroidRuntime"
adb exec-out screencap -p > shot.png
adb install -r -t android\app\build\outputs\apk\debug\app-debug.apk
```

终端里按 `r` 也可重载。

## E. 红屏 Unable to load script

```powershell
Get-NetTCPConnection -State Listen | Where-Object { $_.LocalPort -eq 8081 }
adb reverse --list
adb -s 127.0.0.1:16384 reverse tcp:8081 tcp:8081
```

- 无 Metro → 执行第 0 步。
- 有 Metro 仍红屏 → 补 `adb reverse`，再 Reload。
- Java 版本报错 → JDK 17 放到 PATH 最前：

```powershell
$env:PATH = "E:\Java\jdk-17.0.21+9\bin;$env:PATH"; java -version
```
