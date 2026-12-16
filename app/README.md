# Flow Day 手机 App

两个原生壳（Capacitor 9.2.0），App 里直接加载线上网站，网站改了 App 不用重打包；只有换图标、换域名、改原生行为时才重打。

| 目录 | 平台 | 两个版本 |
| --- | --- | --- |
| `android/` | Android APK | Flow Day（`zone.mindflow.flowday`，https://flowday.mindflow.zone/）、Flow Day 中文（`zone.mindflow.flowday.cn`，https://flowday-sg.mindflow.zone/） |
| `ios/` | iOS | 同上两个 Bundle ID |

- 打包步骤见各自目录的 README。Android 每次发版把 `android/app/build.gradle` 的 `versionCode` 加 1，用同一把 release 签名钥匙签，已装的手机才能覆盖升级；钥匙和密码不在仓库里，在机群知识中心 `flowday-app-signing.md`。
- 图标原图：`android/assets/flow-day-sticker.png`、`ios/shell/assets/logo.png`（同一张 1024×1024，网站 `public/us/icon-512.png` 是它的缩小版）。
- 安装包放 https://files.mindflow.zone/ 下的随机目录给人下载。
- 这个目录不随网站发布（`.gitattributes` 里 `app/ export-ignore`）。
