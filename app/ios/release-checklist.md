# Flow Day 美国版上架检查表

针对 `zone.mindflow.flowday` 的工作草稿。商店字段以 [App Store Connect](https://appstoreconnect.apple.com/apps/6848499195/distribution/info) 保存结果为准。隐私和分级部分用于逐项复核，尚未提交。

## 英文（美国）商店文案

| 字段 | 草稿 |
| --- | --- |
| 名称 | Flow Day: Daily Luck |
| 副标题 | A Five Elements calendar |
| 类别 | Lifestyle |
| 关键词 | bazi,planner,diary,mood,journal,reflection,friendship,timing,art,checklist,zodiac |
| 支持 | https://flowday.mindflow.zone/support |
| 隐私 | https://flowday.mindflow.zone/privacy |

### Description

What did you plan for today, and how did it actually feel? Flow Day brings a traditional Chinese calendar and a personal journal together. Start with your birthday to see an illustrated reading, then add your own plans and reflections.

Plan a day
Explore the Five Elements behind your daily reading. Tap Your hours to see how the day changes by the hour, or open the monthly calendar to compare dates for a trip, a conversation or a new project.

Keep a record
Save a plan, check in with your mood and look back at the month. See how your own experience compares with the calendar.

Make a picture together
Connect with a friend to discover a shared illustration based on both of your signs. You can share the picture without sharing your birthday.

Explore at your own pace
Try the daily reading and calendar as a guest. Sign in to save entries and connect with friends. Some features require a purchase. Readings are for reflection and entertainment.

Terms of Use
https://flowday.mindflow.zone/terms

Privacy Policy
https://flowday.mindflow.zone/privacy

### Review Notes

Flow Day is a personal calendar inspired by the traditional Chinese cycle of 60 days. To explore as a guest, pick a birthday, open Today and tap Your hours to move the dial. In Calendar, select an activity to compare dates. Sign in to save plans and mood entries. Account deletion is available from the profile icon in Settings. An internet connection is required.

## 提审前逐项核对

- 展示真实功能。首图用 Today，后续依次展示小时转盘、月历、挑日子和个人五行图。在 [截图规格](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/) 中核对两种设备。仅使用虚构资料，逐张看文字裁切、遮挡、缺图和过渡画面。
- [审核指南 4.2 和 4.3](https://developer.apple.com/app-store/review/guidelines/#design) 涉及最低功能与同质化。向审核员展示可交互转盘、计划、心情记录和好友合画。保留实际签文、解读功能的说明，避免承诺预测效果。
- 在最终签名包验证首次安装、覆盖升级、无网重试、语言切换、Apple 与 Google 登录取消和成功、退出以及账号删除。独立测试账号删除后再登录应看不到旧资料。演示账号另行核验，凭据只填入专用审核字段。
- 在正式分发页面逐一检查版本号与选择的构建、截图、版权、支持与隐私链接、审核联系信息、内容版权、年龄分级、隐私标签和上架地区。测试版资料和审核状态单独核对。

## App 隐私问卷草稿

[苹果的数据类型说明](https://developer.apple.com/app-store/app-privacy-details/) 涵盖内嵌网站和第三方 SDK。这个版本会把账号和业务信息保存在服务端。下表是代码核查结果，需与最终包的 Xcode 隐私报告及线上配置交叉核验。

| 候选类型 | 数据、用途和关联情况 | 依据 |
| --- | --- | --- |
| Name、Email Address、User ID | 昵称、邮箱、账号 ID 和第三方登录标识与账号关联，用于登录、维护账号及个性化。访客统计也可能在登录后关联账号 | server/oauth.js、server/app.js、server/visitors.js |
| Contacts | 站内好友关系可组成社交关系图，关联账号，用于展示好友和合画。没有发现读手机通讯录的调用 | server/app.js 中的 friend_links |
| Other Data Types | 已保存的生日、可选时间、出生城市和性别等用于个性化解读。另核实亲友资料。区分出生地与设备实时位置 | server/app.js、server/db.js |
| Other User Content、Customer Support | 计划、外部日历事件、提问、心情备注、取名输入、对话和反馈与账号关联，分别用于功能、个性化与支持 | server/app.js、server/chat.js、server/names.js |
| Product Interaction、Device ID（待核） | 页面和操作事件、浏览器随机 ID、IP、UA 用于统计与防滥用。已登录事件包含用户 ID，后台能关联访问记录。按实际识别用途复核设备标识分类 | public/us/js/core.js、server/visitors.js |
| Purchase History | 交易与订阅状态用于提供和恢复权益。核对保留范围及账号删除后的处理 | server/app.js、server/db.js |
| Health（待核） | 对照实际心情、平静练习和健康相关内容，按是否收集健康信息判断。单凭未接入 HealthKit 无法排除 | public/us/js/me.js、server/app.js |

未发现第一方代码将数据用于跨公司定向广告。需复核第三方 SDK 与服务方实际用途后再确认跟踪选项。核对隐私页中“匿名事件”、90 天日志、备份、交易记录和姓名音频缓存的保存与删除措辞。server/visitors.js 在 90 天后清空事件的 IP 和 UA 字段，其他事件字段可能留存。

## 第三方 AI 数据共享

[审核指南 5.1.2(i)](https://developer.apple.com/app-store/review/guidelines/#data-use-and-sharing) 要求在向第三方 AI 分享个人数据前明确告知并获得许可。当前注册条款和隐私页提到 AI，尚未找到具体发送前的明确授权。以下为整改和验收清单。

| 入口 | 当前可能发送给 OpenAI 的内容 | 拒绝或撤回时应验证 |
| --- | --- | --- |
| 月度回顾 GET /api/recap/lines | 当月记录满 3 条且需要生成新摘要时，可能自动发送心情、备注、计划、签文问题等 | 默认显示已有统计或模板，打开页面和轮询不能自动发给模型 |
| 聊天 POST /api/chat | 提问、对话上下文、昵称、当天解读、签文、最多 20 个关联好友的名字 | 移除默认附带的好友名单，拒绝后保留输入，不发起模型请求 |
| 解签 POST /api/draws/reading | 问题、签文、日期、当日个性化解读 | 保留原签文与历史结果，不生成新解读 |
| 取名 POST /api/name | 用户填写的名字、风格、可选性别及五行信息 | 保留已填写的表单，不消耗次数 |
| 朗读 GET /api/name/audio | 中文名及读音，服务端还会缓存合成音频 | 保留文字结果，禁止未授权调用语音服务 |

验收时用模拟服务记录请求次数。覆盖首次拒绝、同意、撤回、换账号、旧客户端、缓存命中和直接请求。中英文、西语及繁体界面均需说明接收方、内容、用途和退出方法。线上隐私政策与实际行为同步复核。

## 年龄分级与内容

依据[苹果分级定义](https://developer.apple.com/help/app-store-connect/reference/app-information/age-ratings-values-and-definitions/)，先核对用户间实际可见的昵称、合画和分享内容，区分 AI 问答与用户间聊天。检查冥想和情绪内容、外部网页访问能力、随机福袋是否关联付费及未成年人访问限制。服务条款要求用户年满 13 岁，填写时还需核对访客路径与实际年龄校验。完成问卷后再核对各地区系统生成的评级。
