# Flow Day 开发约定（所有 Agent 必读）

这个仓库现在只有一个产品：**Flow Day**（English / Español / 简体中文 / 繁體中文，右上角地球按钮或设置里切换），线上两份：美国 https://flowday.mindflow.zone/ 和新加坡 https://flowday-sg.mindflow.zone/ （后台都是 `/admin`）。中文版「流日历 / flowday」已于 2026-12-08 下线，不再部署到任何机器；`public/` 下的中文前端和 `/bazi` 相关代码只是历史，别再发布它。

## 链接

- 美国：https://flowday.mindflow.zone/ ，后台 `/admin`
- 新加坡（腾讯云 150）：https://flowday-sg.mindflow.zone/ ，后台 `/admin`，默认中文
- 后台账号密码在各自服务器 `/etc/flowday.env` 的 `ADMIN_USER`、`ADMIN_PASSWORD`（两边一样）
- 代码：https://github.com/mjscjj/bazi-calendar （只有 `master`）

## 在腾讯云 150 上开发

- 150 上的开发目录是 `/root/apps/flowday`（GitHub 仓库的 clone，只用来改代码；150 上线上那份在 `/srv/flowday`，由发布脚本管，别在开发目录里起常驻服务）。推送钥匙已配好，在目录里直接 `git pull --rebase origin master`、`git push origin master`。
- 150 已经能免密登录两台线上机器（`~/.ssh/config` 里配了 `flowday.mindflow.zone` 和 `flowday-sg.mindflow.zone`），所以在这个目录里直接 `./scripts/deploy-flowday.sh` 就能发布。
- 本地试运行：`npm ci`，再用美国版配置起一个临时服务，例如 `US_EDITION=1 BASE_PATH=/ PUBLIC_URL=http://127.0.0.1:3299 MEMBER_FOR_ALL=1 PAY_OFF=1 ASK_AI=fake COOKIE_SECURE=0 DB_PATH=/tmp/flowday-dev.db PORT=3299 HOST=127.0.0.1 ADMIN_PASSWORD=dev node server/index.js`，试完关掉，别做成常驻服务。

## 只用 master

- 所有开发都在 `master` 上：改完提交，直接 push 到 GitHub `mjscjj/bazi-calendar` 的 `master`。
- **不要新建分支**，不要推别的远程分支；本地需要隔离就开 worktree，但提交最后进 master。以前的 `us-mvp`、`us-flowday-seo` 等分支已合并进 master 并删除。
- 提交身份用 `mjscjj <23208628+mjscjj@users.noreply.github.com>`。
- 同一时间可能有别的 Agent 在改：push 前先 `git pull --rebase origin master`，不要强推，不要改写历史。
- 不要拿旧副本整文件覆盖（复制别处的文件、补丁包、旧 worktree）：提交前看 `git diff --cached`，里面只能有你自己这次的改动；看到你没动过的删改，说明你的副本旧了，先 `git pull --rebase` 再改。2026-12-09 就有一次提交用旧文件冲掉了刚上线的分享功能。

## 线上两份：美国 + 新加坡

| | 美国 | 新加坡 |
|---|---|---|
| 域名 | `flowday.mindflow.zone` | `flowday-sg.mindflow.zone` |
| 机器 | 阿里云美国 43.110.57.132 | 腾讯云 150（150.109.21.115） |
| 默认语言 | 跟手机系统 | 中文（`/etc/flowday.env` 里 `DEFAULT_LANG=zh`） |
| 入口 | Caddy 站点 `/etc/caddy/sites/flowday.caddy`（来自 `deploy/Caddyfile.flowday`） | Docker 里的 Caddy，`/root/hapi-caddy/Caddyfile` 的 `flowday-sg.mindflow.zone` 段（单文件挂载，改时原地写）；加了 `noindex`，搜索引擎只收美国那份 |

- **两份是独立的**：各有各的数据库，账号不互通。程序布局两边一样：服务 `flowday.service`（`deploy/flowday.service`，127.0.0.1:3201），程序 `/srv/flowday/current`，配置 `/etc/flowday.env`，数据库 `/var/lib/flowday/app.db`。
- 数据库备份：每天 09:30 UTC 由 `flowday-backup.timer`（`deploy/flowday-backup.*`）备份到 `/var/backups/flowday/daily`，每次发布前再备份到 `/var/backups/flowday/deploy`，各留最近 14 份（`scripts/backup.mjs`）。恢复：停服务，把备份拷回 `/var/lib/flowday/app.db`（属主 flowday），删掉同名的 `-wal`、`-shm`，再启动。
- 发布只用：`./scripts/deploy-flowday.sh`，**两台一起发同一个提交**（只发一台用 `FLOWDAY_HOSTS=<域名>`）。它只发 `origin/master` 的最新提交：解包到 `/srv/flowday/releases/<提交>`、`npm ci`、跑 `test/us-seo.test.js`、发布前备份、切换 `current`、重启、健康检查，失败自动回滚。
- **不要**在服务器上直接改代码，不要用 `git am`/补丁在服务器上另起炉灶，不要再加第三处部署。
- 美国那份的 Caddy 只转发列出来的路径，其余一律 404：加新的公开页面（搜索页、静态文件），要同时改 `deploy/Caddyfile.flowday` 的 `@flowday`，并拷到服务器 `/etc/caddy/sites/flowday.caddy`、`caddy validate` 后 `systemctl reload caddy`（发布脚本不管 Caddy）。
- 旧地址 `mindflow.zone/bazi`、`mindflow.zone/sixty` 只做跳转（到美国那份），别恢复成服务。

## 付款

- 付款从 2026-12-15 起是开着的（提交 `52f1d91`）：两份的 `/etc/flowday.env` 都没设 `PAY_OFF`，`MEMBER_FOR_ALL=1` 仍开着（它只管老的「免费用几天后全站锁住」，别关）。会员只有一种，叫 Flow Day Signature / 专属会员（代码和页面里不再写 Flow Day Plus），规矩是「每个功能都有免费的部分，会员看全部」，只认真实付款（`paidPlus`，不看 `MEMBER_FOR_ALL`）：Soul Guide 免费一天 1 支、会员 3 支加每支的解签；Match Profiles 免费按生日录 1 人、会员 50 人；Soul Music 免费一直是注册那个月的第一首、会员每月一首；Lucky Cities 免费看方位、最合的一座城市、自己的城市和地图上一个例子，会员看全部城市和出行日子；Home Harmony 免费每个账号读一张户型图、看总分和加分最多的一处改法（其余由服务端裁掉，不发给页面）；Career Compass 免费看天赋和最适合的一个方向。中文名单卖，年付会员含一个（`yearlyPlus`），月付和邀请送的天数不含。没有试用期。非会员页面上只有一种入口：`core.js` 的 `upsell()`。美国：Gumroad（$4.99/月、$29.99/年）；苹果内购代码已就绪，但 iOS 首版（1.0.5，2026-12-20 送审）不带内购，美国站暂设 `APPLE_IAP_ENABLED=0`，要卖时改回 1 并把内购随新版本提交。内购关着时，iOS App 里的非会员照样用这些功能的免费部分，但看不到会员入口、锁和「会员」字样，会员页和中文名页也打不开；1.0.6 (13) 以前的包没声明相机，旺宅设计在那里也先不出现（`core.js` 的 `plusHidden()`、`PLUS_PAGES`，`test/e2e/native.mjs`、`membership.mjs` 会查），网页上买过会员的人在 App 里照常能用；新加坡：支付宝 + Gumroad。要关掉付款，在 `/etc/flowday.env` 加 `PAY_OFF=1` 并重启 `flowday`，先问用户。
- Gumroad 只有一个 Ping 地址，打到美国站 `https://flowday.mindflow.zone/api/pay/gumroad/ping`；新加坡的单（订单号前缀 `SXS`）由美国站按 `GUMROAD_FORWARD_URL` 转给新加坡站。旧地址 `mindflow.zone/bazi/api/pay/gumroad/ping` 会 308 跳到美国站。2026-12-17 一笔真实月付走通了：美国站转发、新加坡站开通了会员。

## 视频和投放（后台「视频」页）

- 口径和对账都在 `server/ads.js`：来源由 `public/us/js/origin.js` 从链接的 `utm_*` 读，跟着每个事件上报；搜索落地页不加载应用，用 `public/us/js/visit.js` 记。注册时把 30 天内最后一次来源存进 `users.last_src`。
- 视频的专用链接是 `utm_medium=video&utm_content=<视频编号>`（准确）；主页链接是 `utm_medium=bio`，算给当时最新的一条视频（页面标「估算」）。广告链接用 `utm_medium=paid`。
- 视频的播放、流量来源、观众等明细没有官方接口，是从 TikTok 创作者后台读出来，再用 `scripts/import-videos.mjs` 在美国站服务器上写入（走后台接口）；存在 `ad_videos.detail`，字段见 `server/ads.js` 的 `cleanDetail`。
- TikTok 的点击编号（ttclid）只记有没有，不存内容；隐私政策写了来源不交给广告平台，要回传给平台得先改隐私政策。
- 广告花费自动同步（`server/tiktok-ads.js`）要在 `/etc/flowday.env` 配 `TIKTOK_ADS_TOKEN`、`TIKTOK_ADVERTISER_ID`，没配就不跑；还没用真实广告账户验证过。

## 中英文

- 界面支持 English / Español / 简体中文 / 繁體中文（代码 `en` `es` `zh` `zh-Hant`），每页右上角的地球按钮和「设置 → Language」打开同一个语言列表（`public/us/js/langs.js`）。用哪种语言按这个顺序定：链接里的 `?lang=`（用一次就从地址栏去掉）→ 浏览器里存的选择（`localStorage` 的 `fd.lang`）→ 登录后账号上的（`users.lang`，换设备跟着走）→ 这份网站的默认（`DEFAULT_LANG`，新加坡那份是 zh）→ 手机系统语言（zh-TW/HK 算繁体，es-* 算西语）。账号没选过语言时，日历订阅、锁屏按这份网站的默认出；邮件登录链接和重设密码的信按账号语言，没有就按发起时页面的语言。
- 新增或删掉前端脚本文件（`public/us/js/*.js` 的 import）后跑 `node scripts/modulepreload.mjs`：首页一次列出启动要用的全部脚本，浏览器并行下载，不用一层层等（`test/modulepreload.test.js` 会检查列表是否过期）。首页先发的落地页里，60 张画的横条用 `data-src`，只有真的显示落地页时才加载。
- 日柱画（`art/nature`）和两人合画（`art/nature-pairs`）页面上显示的是同名 1024 宽副本（同目录 `m/` 下，`js/artsize.js` 的 `mid()`；分享图、og 图、锁屏用原图）。加了新画或换了画后跑 `node scripts/art-sizes.mjs`（按 `m/sources.json` 里原图内容的哈希判断副本是否过期，`test/art-sizes.test.js` 会检查）。带版本号的画（`-v1`）浏览器缓存 7 天：原地重画沿用原名，看过的人最多 7 天后才看到新画；要马上生效就改成 `-v2` 并更新 `content.json` 的 `natureArt`。
- 代码里的界面文字写英文并用 `t('…')` 包起来（`public/us/js/i18n.js`）；中文写在 `public/us/i18n/zh/<文件名>.json`，发布前用 `node scripts/i18n-check.mjs --merge` 检查缺漏并合并成 `public/us/i18n/zh.json`。新增或改了英文文字，记得同时补中文，再补西语、重新生成繁体（见下两条）。
- 内容（日柱名字、主题、签文等）的译文是 `public/us/content.<语言>.json`，结构和 `content.json` 一样。改了 `content.json` 的文字，用 `node scripts/i18n-content.mjs extract <目录>` 抽出要翻译的条目，翻成 `<目录>/zh-NN.json`、`es-NN.json` 后 `build <目录> zh`、`build <目录> es` 生成。
- 西语界面文字直接写在 `public/us/i18n/es.json`（英文键 → 西语，没有分片），要覆盖 `zh.json` 的全部键，占位符一致（`test/us-i18n.test.js` 会查）。西语用拉美通用西语、用 tú，元素、生肖等用词和现有 `es.json` 保持一致。
- 繁体不手翻：简体改完跑 `node scripts/make-langs.mjs`，用 OpenCC 从 `zh.json`、`content.zh.json` 生成 `i18n/zh-Hant.json`、`content.zh-Hant.json`。代码和服务端里直接写的中文（引擎原话的白话、报错提示）也由它生成转换表 `_s2t`，前端 `hz()`、服务端 `us-site.js` 的 `hz` 用它转。
- 服务端：请求带 `X-Lang`；邮件、日历订阅、锁屏按账号语言出（中文、繁体、西语；服务端写死的句子用 `say(lang, 英文, 中文, 西语)`，没写西语就出英文）。分享预览页和预览图只有中英文。中文分享预览图是 `public/us/og-zh.jpg`。锁屏的中文字体用服务器上的 `fonts-noto-cjk`。

## 改之前

- 本地运行、目录结构、内容文件说明见 `README.md`。
- 改完跑 `npm test`；界面改动用 `test/e2e/us.mjs` 走查。动到会员或哪些免费的，再跑 `LANGS=en,zh node test/e2e/membership.mjs`（非会员、会员、App 三种身份）。
