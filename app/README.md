# Flow Day 手机 App

两个原生壳（Capacitor 9.2.0），App 里直接加载线上网站，网站改了 App 不用重打包；只有换图标、换域名、改原生行为时才重打。

| 目录 | 平台 | 两个版本 |
| --- | --- | --- |
| `android/` | Android APK | Flow Day（`zone.mindflow.flowday`，https://flowday.mindflow.zone/）、Flow Day 中文（`zone.mindflow.flowday.cn`，https://flowday-sg.mindflow.zone/） |
| `ios/` | iOS | 同上两个 Bundle ID |

## 发行范围（2026-12-19 用户定）

- iOS 只上架美国版 `zone.mindflow.flowday`（App Store 名「Flow Day: Daily Luck」）。中文版 `zone.mindflow.flowday.cn` 不上 App Store，任何地区都不上。
- Android 先不上 Google Play，继续发 APK（files.mindflow.zone）。
- 网页（两个站）提供 Apple 登录：Services ID `zone.mindflow.flowday.web`，主 App ID `zone.mindflow.flowday`，所以和 iOS App 里登录是同一个 Apple 身份。Android App 里不显示 Apple 按钮。

- 打包步骤见各自目录的 README。Android 每次发版把 `android/app/build.gradle` 的 `versionCode` 加 1，用同一把 release 签名钥匙签，已装的手机才能覆盖升级；钥匙和密码不在仓库里，在机群知识中心 `flowday-app-signing.md`。
- 图标原图：`android/assets/flow-day-sticker.png`、`ios/shell/assets/logo.png`（同一张 1024×1024，网站 `public/us/icon-512.png` 是它的缩小版）。
- 安装包放 https://files.mindflow.zone/ 下的随机目录给人下载。
- 这个目录不随网站发布（`.gitattributes` 里 `app/ export-ignore`）。

## Google 登录

浏览器沿用 Google 网页授权和服务端回调。1.0.3 起，两个 App 在页面加载时注册 Capacitor 插件 `FlowDayGoogle`，同一个按钮调用 Android Credential Manager 或 iOS Google Sign-In。旧版壳没有插件，只提供可用的其他登录方式。首次启用时要同时更新站点和安装包。

原生流程由 WebView 向 `/api/auth/google/start` 发送 `native: true`，获取单次 nonce。SDK 把 nonce 带给 Google，页面将返回的 ID token 通过 POST 交给同一站点的 `/api/auth/google/native`。服务端通过 HttpOnly cookie 找到本次请求，校验 Google 签名、签发者、Web 客户端受众、有效期和 nonce，再复用网页登录的账号匹配、生日、邀请和会话逻辑。不要把 token 写进 URL、日志或本地存储。两站各自有独立的账号库。

本地启动带 GOOGLE_CLIENT_ID 和 GOOGLE_CLIENT_SECRET 的测试服务（可用占位值），运行 `node --test test/oauth.test.js` 和 `node test/e2e/google.mjs http://127.0.0.1:端口/`（同 us.mjs 配置 PLAYWRIGHT_MODULE、CHROME）。后者模拟系统选择器。发布前还要在签名包点按 Google，检查取消、重试、同站点老账号登录以及退出换号。
