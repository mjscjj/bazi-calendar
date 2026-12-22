# Flow Day iOS

在 mac1 上打开对应的 Xcode 工程，选择 App scheme。两个配置共用 shell/ios 的 Swift 源码，中文工程由 shell/variants.py 生成。在美国工程做代码修改，重新生成会覆盖中文工程中的修改。

| App | Bundle ID | Xcode 工程 | server.url |
| --- | --- | --- | --- |
| Flow Day | zone.mindflow.flowday | shell/ios/App/App.xcodeproj | https://flowday.mindflow.zone/ |
| Flow Day 中文 | zone.mindflow.flowday.cn | shell/ios-cn/App/App.xcodeproj | https://flowday-sg.mindflow.zone/ |

Capacitor 9.2.0 直接访问线上站，依赖网络。美国站首次启动通过站点支持的 ?lang=en 保存英文，后续使用站内选择。中文站由服务器指定默认语言。原生层保留状态栏安全区，左侧 28 pt 内起滑并向右超过 48 pt 时尝试返回上一条 WebView 历史。1.0.2（build 2）使用 [四叶草日历原图](https://files.mindflow.zone/icons-7a345c4704db/6-sticker.png)，保存在 shell/assets/logo.png。运行 assets.sh 会以此图重新生成 AppIcon 和启动图标。已验证的输入为 1024×1024 不透明方形 PNG。启动背景由原生界面绘制，中心图标宽高各 128 pt。

## 启动

启动图（`Splash`，128 pt，圆角 29）→ 网页自己的加载图（`public/us/index.html` 的 `#boot`，同一位置，会动）→ 首屏。`CapacitorView.swift` 看到网页里有 `#langBtn` 和 `#view` 的内容就撤掉启动图，加载图画出来时会放一个占位的 `#langBtn`。1.0.6 起：第一次请求失败（没网，或国行 iPhone 首次打开还没点「允许联网」）时每两秒左右自动重新加载，直到成功；满 2 秒显示「正在打开」，满 12 秒显示重试按钮；启动用时和失败次数由网页记成事件 `us_app_start`（`shell` 里是原生部分：`ms`、`reloads`、`taps`、`lost` 上几次没打开就退出的次数）。换启动图后跑 `shell/assets.sh`，圆角由 `round-splash.mjs` 切。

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

美国版从 1.0.5 (9) 起只支持 iPhone（`TARGETED_DEVICE_FAMILY = 1`，2026-12-19 用户定）：iPad 上是电脑宽度的版面，内容只占上半屏。iPad 用户仍能以 iPhone 兼容模式安装，商店只交 iPhone 截图。

付费团队 `8342344NJF`。美国版在 App Store Connect 叫「Flow Day: Daily Luck」（「Flow Day」已被占用），Apple ID 6848499195，内部测试组 `Internal`（自动分发）。每次上传先把 `CURRENT_PROJECT_VERSION` 加 1，再在 mac1 上用 Release 归档，以 `method=app-store-connect`、`destination=upload` 导出，同时关掉符号上传，因为符号里会带本机路径。内部测试不用审核，测试员在 TestFlight 里接受邀请后安装。

网页里的选图框总会带「拍照」，App 没在 Info.plist 写 `NSCameraUsageDescription` 时点它会直接闪退。1.0.6 (13) 起写了，并在 `capacitor.config.json` 用 `appendUserAgent: FlowDayCamera` 告诉网页；更早的包里网页不放旺宅设计的上传（`core.js` 的 `canPickPicture`）。

## 真机

用数据线将解锁的 iPhone 连接到 mac1，在手机确认信任电脑，等待 Xcode 配对。已配对的设备可以在同一 Wi-Fi 下无线连接。在「设置 → 隐私与安全性 → 开发者模式」打开开关，重启后确认。美国工程的 App target 选择个人团队和自动签名，选对应 iPhone 后运行。如提示不受信任，去「设置 → 通用 → VPN 与设备管理」信任开发者。免费描述文件从签发起 7 天过期，届时重新构建安装。

参见 Apple [开发者模式](https://developer.apple.com/documentation/xcode/enabling-developer-mode-on-a-device)和[个人团队限制](https://developer.apple.com/support/compare-memberships/)。

## Google 登录

1.0.3 (5) 起由 GoogleSignIn-iOS 通过 Swift Package Manager 接入。App.swift 将登录回调交给 Google，其他 URL 保留 Capacitor 的处理。美国版的 Info.plist 提供对应 Bundle ID 的 GIDClientID、反向 URL scheme 和两站共用的 GIDServerClientID（Web 客户端 ID）。中文版由 variants.py 换成独立 iOS 客户端 ID 并重新生成 scheme。改完记得在 shell 下跑 python3 variants.py。

测试时在登录页点 Google，先取消再重试。正式签名的包还要验证选中账号后回到原页面、旧账号资料不变。Google 授权需要系统界面，不能在 WebView 内打开网页登录。

## Apple 登录

美国版 1.0.4 (6) 起注册 Capacitor 插件 `FlowDayApple`。网页调用 `Capacitor.Plugins.FlowDayApple.signIn({nonce})`，nonce 使用服务端给出的原样字符串，原生端不再哈希。插件通过 ASAuthorizationAppleIDProvider 请求 email，返回 `{idToken, authorizationCode}` 或取消时的 `{canceled:true}`；失败会 reject，完成后可重试。只允许美国 App 内的 `https://flowday.mindflow.zone` 调用，返回凭据前再次检查站点，不记录凭据或系统错误详情。

美国 App target 使用 `App/App.entitlements` 的 Sign in with Apple entitlement 和团队 `8342344NJF` 自动签名。开发者后台只为 `zone.mindflow.flowday` 开通 primary App ID，添加能力后需重新生成签名描述文件。后端专用 .p8 密钥只保存在私有目录，不进入工程或仓库。中文版由 variants.py 生成时移除 Apple entitlement，保留 Google 登录，不为中文版开通 Apple 后台能力。

## Apple 内购

美国版 1.0.5 (7) 添加 StoreKit 2 插件 `Capacitor.Plugins.FlowDayPurchase`，仅注册于 `zone.mindflow.flowday`、美国 HTTPS 站点。中文版生成时移除插件，保持原版本及已有登录功能。

- `products()` 返回 `{products:[{id,displayPrice}]}`；使用 StoreKit 的本地价格。
- `purchase({productId,appAccountToken})` 的 token 必须为服务端提供的 UUID。返回 `{status:"success",jws,transactionId}`、`{status:"canceled"}` 或 `{status:"pending"}`。
- 成功购买、`transactions({restore:false})` 和 `transaction` 事件只返回 verified 交易；**网页将 JWS 交给服务端确认后，才调用 `finish({transactionId})`**。重复 finish 可重试。
- `transactions({restore:true})` 才调用 `AppStore.sync()`；未完成交易与当前权益按 ID 去重，冷启动可用该接口补领未完成交易。
- `manage()` 关闭系统订阅管理后 resolve；随后调用 `renewal()` 刷新已验证的当期 `renewalInfo.jwsRepresentation`。有订阅时返回 `{jws}`，没有时返回 `{}`；网络或验证不可用时可能 reject，网页应保留上次状态并提供重试。

本地测试工程在 `tests/storekit/StoreKitHarness.xcodeproj`，复用生产插件源码，不包含 Google、网页或服务端。`FlowDay.storekit` 配置美国月费 $4.99、年费 $29.99（同组同级），取名为非消耗品 $9.99，无试用。Xcode 打开共享 scheme `StoreKitHarness` 可运行测试；命令行使用 `SIM=<专用模拟器 UDID> tests/storekit/run.sh`。先在 shell 下 `npm ci` 安装 Capacitor 依赖。测试会话关闭付款弹窗，实际调用本地 StoreKit 购买 API，测试 JWS、账号 token、未完成交易、finish、当前权益去重、续费签名及取消自动续费、Transaction.updates、取消、pending、未验证交易和站点隔离。`restore:true` 与系统订阅管理关闭需要另行验收。StoreKitTest 的续费状态变化可能异步传播，网页刷新应允许重试。测试配置只打包进 harness，不进入 Release App。

Xcode 本地交易不能交给生产服务开通权益；上线还需 Apple sandbox/真机与服务端签名验证联调。本地测试不需要 Apple 账号，不修改 App Store Connect 商品或审核状态。

## 每日提醒和系统分享

1.0.5 (10) 起注册插件 `Capacitor.Plugins.FlowDayNative`（`shell/ios/App/App/FlowDayNative.swift`），两个版本都有，只认 App 自己的站点。

- `reminderStatus()` → `{permission: granted|denied|prompt, on, hour?, minute?}`；`setReminder({hour, minute, title, body})` 第一次会弹系统通知授权，之后每天这个时间发本地通知（不经过服务器），返回 `{on, permission}`；`cancelReminder()`。点通知打开 Today。
- `share({image?: data URL, text?, url?})` 打开 iOS 分享面板。选「存储图像」要 Info.plist 的 `NSPhotoLibraryAddUsageDescription`，已加。
- 网页端在 `public/us/js/native.js`：设置 → App 里有「每日提醒」（只在有插件时显示）；分享图片和邀请朋友有插件时走它，没有就按原来的网页方式。走查 `node test/e2e/native.mjs`（同 us.mjs 配置 PLAYWRIGHT_MODULE、CHROME）。

## 桌面小组件

1.0.5 (11) 起美国版带 Widget Extension `FlowDayWidget`（`shell/ios/App/FlowDayWidget/`，Bundle ID `zone.mindflow.flowday.widget`，iOS 17 起，只支持 iPhone），方案和效果图见 `design/widget-plan.md`。

- 四个组件：今天这一页（小）、你的时段（小 + 锁屏圆形）、撕页日历（中）、现在（锁屏长条 + 一行）。
- 数据：App 打开 Today 时网页调 `FlowDayNative.setWidgetData({data, token, tz})`（`public/us/js/native.js` 的 `pushWidget`，数据来自 `POST /api/us/widget-data`），写进 App Group `group.zone.mindflow.flowday`；登录用户另存锁屏的只读令牌，组件每 6 小时自己取 `GET /api/us/widget/<token>?tz=`。令牌重置或删号后接口回 404，组件清掉缓存。
- 离线：60 张画的 640 宽小图、3 个杯子、四种语言的日柱名（`pillars.json`）和 Nunito 字体打在扩展里；没数据时按 60 天轮回（1970-01-01 是第 17 个）显示当天的公共画。
- 时间线：每个奇数整点（时段边界）和 0 点一条，21 点后小号组件变「该收尾了 + 明天」。

## 正式分发准备

[美国版上架检查表](release-checklist.md) 包含英文商店文案、隐私问卷草稿、AI 数据流和分级核查项。

启动时保留原生背景，直到网页完成首次渲染。正常情况下淡出 0.25 秒，开启“减弱动态效果”时直接切换。首次加载 12 秒仍未就绪会显示本地重试按钮，按设备语言显示英文、西语、简体或繁体中文。重试沿用原控制器和插件。网页调整 `#topRight #langBtn` 或 `#view` 时需同步验证新老 App 启动兼容性。

App 自有的首次打开标记 `hasOpenedUS` 使用 UserDefaults。两版的 `PrivacyInfo.xcprivacy` 在 App target 的 Resources 中声明 [CA92.1](https://developer.apple.com/documentation/bundleresources/app-privacy-configuration/nsprivacyaccessedapitypes/nsprivacyaccessedapitype)。构建检查会校验包内包含该声明。

在本地美国版服务器上运行 `node app/ios/tests/startup.mjs http://127.0.0.1:3299/`，环境变量 `PLAYWRIGHT_MODULE` 和 `CHROME` 与 `test/e2e/us.mjs` 相同。该测试覆盖四种语言下入口脚本失败、重试后的首屏和登录页。另在模拟器检查首次启动、超时按钮和恢复网络后重试。
