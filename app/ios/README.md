# Flow Day iOS

在 mac1 上打开对应的 Xcode 工程，选择 App scheme。两个配置共用 shell/ios 的 Swift 源码，中文工程由 shell/variants.py 生成。在美国工程做代码修改，重新生成会覆盖中文工程中的修改。

| App | Bundle ID | Xcode 工程 | server.url |
| --- | --- | --- | --- |
| Flow Day | zone.mindflow.flowday | shell/ios/App/App.xcodeproj | https://flowday.mindflow.zone/ |
| Flow Day 中文 | zone.mindflow.flowday.cn | shell/ios-cn/App/App.xcodeproj | https://flowday-sg.mindflow.zone/ |

Capacitor 9.2.0 直接访问线上站，依赖网络。美国站首次启动通过站点支持的 ?lang=en 保存英文，后续使用站内选择。中文站由服务器指定默认语言。原生层保留状态栏安全区，左侧 28 pt 内起滑并向右超过 48 pt 时尝试返回上一条 WebView 历史。1.0.2（build 2）使用 [四叶草日历原图](https://files.mindflow.zone/icons-7a345c4704db/6-sticker.png)，保存在 shell/assets/logo.png。运行 assets.sh 会以此图重新生成 AppIcon 和启动图标。已验证的输入为 1024×1024 不透明方形 PNG。启动背景由原生界面绘制，中心图标宽高各 128 pt。

## 从当前目录构建

本机已放好项目专用 Node 24，运行以下命令不会改全局 Xcode 或 npm 配置。需要运行中的模拟器，tests/env 指向这次用的 iPhone 18 Pro。首次安装依赖或更新图标才需要重新运行 npm ci、cap sync 和 assets.sh。

```sh
source tests/env
mkdir -p build logs
(cd shell && npm ci --registry=https://registry.npmjs.org && mkdir -p www && node_modules/.bin/cap sync ios && ./assets.sh)
shell/build.sh
```

脚本校验每份 Release 模拟器包的标识、名称、本地 public 内容、内部路径及名称，再安装。产物在 build/us 和 build/cn 的 Build/Products/Release-iphonesimulator/App.app 中。不要用模拟器包安装真机。

## TestFlight

付费团队 `8342344NJF`。美国版在 App Store Connect 叫「Flow Day: Daily Luck」（「Flow Day」已被占用），Apple ID 6848499195，内部测试组 `Internal`（自动分发）。每次上传先把 `CURRENT_PROJECT_VERSION` 加 1，再在 mac1 上用 Release 归档，以 `method=app-store-connect`、`destination=upload` 导出，同时关掉符号上传，因为符号里会带本机路径。内部测试不用审核，测试员在 TestFlight 里接受邀请后安装。

## 真机

用数据线将解锁的 iPhone 连接到 mac1，在手机确认信任电脑，等待 Xcode 配对。已配对的设备可以在同一 Wi-Fi 下无线连接。在「设置 → 隐私与安全性 → 开发者模式」打开开关，重启后确认。美国工程的 App target 选择个人团队和自动签名，选对应 iPhone 后运行。如提示不受信任，去「设置 → 通用 → VPN 与设备管理」信任开发者。免费描述文件从签发起 7 天过期，届时重新构建安装。

参见 Apple [开发者模式](https://developer.apple.com/documentation/xcode/enabling-developer-mode-on-a-device)和[个人团队限制](https://developer.apple.com/support/compare-memberships/)。

## Google 登录

1.0.3 (5) 起由 GoogleSignIn-iOS 通过 Swift Package Manager 接入。App.swift 将登录回调交给 Google，其他 URL 保留 Capacitor 的处理。美国版的 Info.plist 提供对应 Bundle ID 的 GIDClientID、反向 URL scheme 和两站共用的 GIDServerClientID（Web 客户端 ID）。中文版由 variants.py 换成独立 iOS 客户端 ID 并重新生成 scheme。改完记得在 shell 下跑 python3 variants.py。

测试时在登录页点 Google，先取消再重试。正式签名的包还要验证选中账号后回到原页面、旧账号资料不变。Google 授权需要系统界面，不能在 WebView 内打开网页登录。
