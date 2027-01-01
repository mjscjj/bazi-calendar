# Flow Day

按出生信息给出每天适合做什么、几点做的个人行动日历（英文版）。中文版「流日历」已下线，下面关于中文版的说明只作历史参考。

- 线上两份：美国 https://flowday.mindflow.zone/ 、新加坡 https://flowday-sg.mindflow.zone/ （默认中文，数据独立），后台都在 `/admin`。开发和发布规则见 `AGENTS.md`（只用 master、`./scripts/deploy-flowday.sh` 两台一起发）。
- 起源：`ref/original.html` 是最初的单页版本，打分引擎从这里原样搬到 `server/engine.js`，`test/engine.test.js` 逐日对拍保证一致。

## 一起改

```bash
git clone https://github.com/mjscjj/bazi-calendar.git
cd bazi-calendar
npm install
ALIPAY_FAKE=1 ASK_AI=fake JIAO_FAKE=xiao,sheng COOKIE_SECURE=0 DB_PATH=./data/dev.db PORT=3210 ADMIN_PASSWORD=dev npm start
# 浏览器打开 http://127.0.0.1:3210/bazi/
```

- **改文案、签文、能量卡、幸运色、挑日子规则**：只改 `content/` 里的 JSON，保存后重启服务就能看到。服务启动时会检查字段，少了会直接报错并指出是哪一条。
- **改页面**：在 `public/js/` 和 `public/app.css` 里改，不需要构建，刷新浏览器即可。界面有白色和深色两套主题（顶栏的太阳 / 月亮按钮或「我的 · 外观」切换），颜色都在 `public/app.css` 顶部的变量里；唯一的强调色是朱砂红，层级靠留白和字重，不加边框。
- 本地付款是模拟的，不会真扣钱：下单后打开 `POST /bazi/api/dev/pay/<订单号>` 就算付款成功。
- 改完跑一下 `npm test`，然后提交、推送；发布到线上见下面「线上」一节。

## 结构

| 路径 | 内容 |
|---|---|
| `content/` | **文案和内容，产品发起人可以直接改**：能量卡（`energy-cards.json`）、日柱图鉴（`day-pillars.json`：60 个日柱的称号、介绍和身强身弱各一句，插画在 `public/art/pillars/`，用 Codex 生成的水墨图，换图时文件名对上即可）、二十四节气（`terms.json`：每个节气一句话和当令的五行，插画在 `public/art/terms/`）、两个人的画（`pairs.json`：55 种日干组合的相处主题和六种关系的说法；美国版页面按十神讲两个人的关系，文案在 `public/us/content.json`、`content.zh.json` 的 `pairRoles`（每个十神一组，`toYou` 是对方对你、`toThem` 是你对对方），画名在 `pairs`，插画在 `public/us/art/nature-pairs/`，两个角色一起做一件事，`left` 记着谁站左边）、今日一句（`daily-line.json`：按档位的行动话 + 为什么）、幸运色（`outfit.json`：五行各 6 个中国传统色，每天取第 n 和第 n+2 个，6 天一轮）、观音灵签 100 签（`lots.json`，含每签的解曰四句和 15 项仙机断语）、解签逐项运势的分类、星数规则、每类 1–5 星的说明和建议（`lot-topics.json`）、挑日子的事项与黄历宜忌对照（`pick.json`）、问事的八卦和 64 卦、拒答词（`ask.json`）和给 AI 的提示词（`ask-prompt.md`）、追问的提示词（`ask-follow-prompt.md`）、追问次数和回看选项（`ask.json` 的 `follow`）、御守的心愿、颜色、节气图案和冥想时长（`amulets.json`）、转运御守的善行件数和例子、冥想换御守的分钟数、释放练习每一步的话（`luck.json`）、心情便签的心情词、对应分数和纸色（`moods.json`）。服务启动时检查字段，缺了直接启动失败 |
| `server/engine.js` | 排盘与流日、时辰打分（规则为假设，可调）、通用黄历 |
| `server/content.js` | 读取 `content/`，算能量卡、今日一句、幸运色、每日一签 |
| `server/solar.js`、`server/cities.json` | 出生城市（392 个，含海外）和真太阳时换算（夏令时、经度时差、均时差），时辰交界判断 |
| `server/pick.js` | 挑日子：排除黄历忌、月破岁破、本命冲，排序取前 3 天和 7–21 点里的好时段 |
| `server/ics.js` | 订阅到手机日历（iCalendar）：未来 60 天每天一条，定了时段的计划带提醒 |
| `server/meihua.js` | 问事的梅花易数起卦：时间或三个数起卦，本卦、互卦、变卦，体用生克和月令旺衰得出倾向（顺 / 先阻后顺 / 宜缓 / 有阻）；推算过程（取了哪几个数、怎么相加、除几余几）存在 `cast.calc` 里，页面的推演照着演 |
| `server/ai.js` | 问事的白话解读和追问回答：调用 150 上的 Codex（关掉所有工具、空目录只读、不继承服务环境变量），最多同时 2 个，输出检查长度和禁用词；`ASK_AI=fake` 时用固定文字 |
| `server/chat.js` | 美国版 AI 追问（Ask Flow Day）：一天一段对话，从签和今天页进入；挑日子、看某天、时辰、两个人、今年和大运、掷筊、记计划、一件小事 8 个技能由规则算、在页面上是卡片，AI（OpenAI Responses API，流式）只挑技能和说话；每个账号每天 `CHAT_DAILY` 条。前端 `public/us/js/chat.js` |
| `public/js/ask.js`、`public/js/luck.js`、`public/js/wish.js`、`public/js/lots.js` | 问事（写问题、按住起卦、全屏推演真实的算式和八卦环、结果页的走势和依据、卦签分享、解读、追问、回看、问事记录）；转运御守（两个分页：做好事——记善行、攒 5 件换一枚；提能量——冥想、释放练习，攒 20 分钟换一枚；也可以直接买一枚）；御守 SVG、全屏冥想（点香或颂钵、倒计时、呼吸引导、切出去暂停）、我的御守；签谱（抽过的签和当时所问） |
| `server/stats.js` | 后台数据看板：漏斗、留存、北极星、功能使用、分享邀请、自评吻合度 |
| `server/app.js` | 全部接口：账号、资料、今天、日历、签、计划与挑日子、邀请、每晚自评、日历订阅、注销、免费次数、会员与支付、反馈、埋点、后台 |
| `server/alipay.js` | 支付宝当面付：预下单、查单、撤销、通知验签 |
| `server/gumroad.js` | Gumroad 海外付款：结账链接、Ping 验签、回查订单 |
| `server/db.js` | SQLite（Node 自带 `node:sqlite`）建表 |
| `server/settings.js` | 后台可改的价格、免费次数、订单名称、协议文本默认值 |
| `public/js/` | 前台模块（无构建）：`mood.js` 心情便签（今天页心情板、月历小纸片、当日详情），`main.js` 路由和页签，`today.js` 今天页（本周、跟手滑动的每日卡片、明天寄语），`rite.js` 每日一签的全屏仪式（默念、摇签、星盘起签、掷筊、解签），`calendar.js` 日历，`me.js` 我的和能量档案，`onboard.js` 出生信息表单（日期、时间用 `wheel.js` 的滚轮一次选完，公历农历可切）、能量卡揭晓、引导和加到主屏，`account.js` 登录注册与资料等页面，`pay.js` 支付，`share.js` 分享图（跟随白色 / 深色），`growth.js` 邀请好友和日历订阅，`day.js` 当日详情，`data.js` 展示用常量，`core.js` 公共工具 |
| `public/sw.js`、`manifest.webmanifest`、`icons/` | 可安装到主屏、离线时显示上一次的今天 |
| `public/admin.*` | 管理后台 |
| `public/us/` | **美国版「Flow Day」**：流日历的英文版，不是另一个产品。现在是仓库唯一上线的产品，在 master；线上 https://flowday.mindflow.zone/ （`BASE_PATH=/`），Caddy 只转发 `deploy/Caddyfile.flowday` 列的路径，发布用 `scripts/deploy-flowday.sh`（见 `AGENTS.md`）。**后端和中文版共用**（账号、今天、本周、月历、挑日子、收画、邀请和朋友、会员），美国版服务的开关：`US_EDITION=1`（访客接口 `/api/us/guest/{today,week,calendar,pick}`：不注册按生日当场算、不保存；分享链接预览页 `/s/<日柱>`、`/i/<邀请码>`，邮件重设密码，不满 13 岁不能注册，都在 `server/us-site.js` 和 `app.js` 里 `US_EDITION` 那段；邮件登录链接（登录页和注册弹窗的「Email me a sign-in link」，信里链接打开 `#/mail/<token>`，网页再 POST `/api/auth/email-link/finish`，30 分钟、用一次；没账号但测过生日的点了就建号，账号匹配和 Google 登录共用 `oauth.js` 的 `settle`），发信配 `RESEND_API_KEY`（Resend，发件域名 mindflow.zone 已验证）、`MAIL_FROM`（默认 `Flow Day <hello@mindflow.zone>`），没配时重设链接写进日志、不显示邮件登录按钮）、`DAY_TZ`（按美国时区切天；浏览器每次请求带 `X-TZ`，按用户自己的时区算「今天」）、`MEMBER_FOR_ALL`（测试期人人是会员）、`GENDER_OPTIONAL`（性别可不填）；用户名可以是邮箱；`server/cities.json` 并进了英文城市。**前端**（`public/us/`）：页签 Today / Calendar / Luck / Friends，右上角头像进 You 和 Settings；**不注册也能用**（生日存在这台手机上，`S.guest`），收画、心情、自评、计划、签、邀请、锁屏这些要保存的动作才弹注册（`onboard.js` 的 `needAccount`）。`us.js` 路由；`js/` 下：core（接口、访客和登录共用的取数 `data`、日期和文案工具）、pickers（生日和出生时间的滚轮、出生地搜索，滚轮和中文版同一套）、onboard（落地页、约 4 秒的排盘动画、一屏揭晓加「今天对你」和补出生时间、注册登录、邀请落地）、today（一周条、可滑的日卡片：今天的日柱遇上你的日柱、档位和本周排名、Why、最好和要缓的时段、幸运色、24 小时色带和表盘、宜忌；撕掉昨天是顶上一张可以不理的纸；一张 Check in 卡（随时记心情：12 个分 Feeling good / heavy、一次最多选 3 个、可选原因标签和一句话，记完收起只留当天记录、可再加；晚上 6 点后上面多一行当天打分；自己打的分优先，心情推算的分不覆盖它，`content/moods.json` 的 tags、picks_max）、你的朋友今天、每天最多一条提示）、calendar（整月总览：每天按三只茶杯分三档底色并带分数，点一天直接打开 Today 的那一天；下面并排 Shine days / Cozy days 各 3 天，再是 Plan：选一件事列出最好的 3 天和时段、存成计划，也可给选中的某天直接安排；`#/calendar?t=面试` 直接打开 Plan）、oracle（Luck 页：顶上 Ask the Oracle / Grow your luck 两个分区；进度条（好事 x/5、冥想分钟 x/20、福袋数）只在 Grow your luck 里，路由 `#/oracle`（`?tab=grow` 直接开 Grow，`#/luck` 同页）。Ask the Oracle 是 Daily Oracle 三步：① 写问题点 Begin，不选话题，服务端从问题里认是哪类事（`content/lot-topics.json` 的中英文关键词，英文按整词）；② 全屏仪式：按住摇水彩签筒跳出一支签，再点筊杯确认；③ 签文卡：签诗、先答你问的那类事、每类事的星级；摇到一半离开，回来接着掷筊。下面 My lots 横排列出抽过的每支签，点开重看；下签可以烧（签文卡上的 Burn it 或 My lots 里打开后烧），`POST /api/draws/burn` 只在 `draws.burned_at` 记时间不删记录，烧掉的签不再出现在 My lots 和月度回顾，烧完显示「Bad luck, sent away!」；**一签问一事（再求一签）**：免费和公测期（MEMBER_FOR_ALL）一天一件事，真付费会员（`paidPlus`）一天最多三件，每件是一次完整的求签（`draws.matter` 1–3，主键 `(user_id, day, matter)`，老库启动时重建表、老记录都是第 1 件），签号按「用户+日期+第几件」定且当天不重号，和今天问过的一模一样的问题不收；`/api/today` 的 `draw` 是最后一件、`draws` 是全部、`oracle` 是 `{ max, plus, seal }`，签页打开最后一件，顶上一排切换今天的几件事；非会员求完签下面是一行「Ask about another matter」，点开讲这个规矩并介绍 Plus（价格从 `/api/membership` 来），不卖重抽也不卖福袋；会员的**解签**（`POST /api/draws/reading`，`server/lot-reading.js` + `content/lot-reading-prompt.md`，模型同 `CHAT_AI`，`LOT_MODEL`/`LOT_EFFORT` 可单独设）逐句讲签诗、落到所问和当天命盘，每支签每种语言只生成一次存在 `draws.reading`；接着问交给 Ask Flow Day（对话背景带上这份解签和今天的其他签）；选定并解锁了中文名的，签卡和分享图右下角盖名章；烧签按件烧，福袋规则不变；走查 `test/e2e/oracle-more.mjs`）、luck（Grow your luck：Kind acts 记好事，每件长出一片四叶草叶子，一天最多 3 件；Calm energy 有 Breathe（3/5/10 分钟，做完才记）和 Let it go（约 3 分钟，前后打分）；福袋每周（周一到周日）一个盲盒：4 件好事、20 分钟静心、烧掉一支下签，哪个先到就得，记在 `pouch_grants`（一人一周一条），得到后照常记录、不再触发，没打开的不过期；没拿到福袋的进度带到下一周，拿到了下一周从零攒。点三下摇开，服务器按 `content/amulets.json` 的 pouches 抽：先抽类（普通 73、当前节气 25、转运 2），普通款 6 种颜色对应 6 个心愿，节气 24 款（英文版叫 24 个 micro-season，名字和描述在 `content.json` 的 `designs`、`seasons`）、节日 12 款不进盲盒：节日当天打开 App 自动挂上（`hangHoliday`），到当天结束，用户可以先收回收纳架（`POST /api/amulets/:id/down`），当天还能再挂；自己挂的福袋优先显示（每年变的日期是一张表，排到 2035 年；本地用 `HOLIDAY_FAKE=christmas` 把今天当成节日），概率在「What's inside?」公开；「Hang it on Today」（`POST /api/amulets/:id/hang`）挂在 Today 的日卡片上 24 小时，一个只能用一次、同时只挂一个，到期在收纳架上变灰，不改分数；My pouches 放还能用的，Open the shelf 看全部款式的数量和使用情况。只能攒不能买。接口是和中文版共用的 `/api/luck`、`/api/deeds`、`/api/practices`、`/api/pouches/open`，次数在 `content/luck.json`；英文文案和心愿颜色在 `content.json` 的 `luck`）、friends（朋友和今天找谁、两人的画、邀请）、me（You：四柱、五行图、十年大运时间轴和这十年的意思；收藏墙、60 张图鉴、日柱页、月度回顾、锁屏、How it works、条款隐私）、settings（出生信息都用选择器改、名字、外观、声音、手机日历订阅、反馈、账号）、share。**会自己换的锁屏**：`/api/us/wallpaper/<token>.jpg?tz=` 用 `@napi-rs/canvas` 在服务端出图（字体 `server/fonts/`），iPhone 快捷指令每天 7 点来拿并设为壁纸；**朋友的今天**：美国版 `/api/friends` 多给两人今天的档位；**活的画**：好时段画面变暖发光、差时段偏冷；音效在浏览器里合成。中文版接口返回的干支、十神、档位、时辰在前端翻成英文，英文文案在 `content.json`（含签文、十年大运一句话、常见问题），可以直接改；走查 `test/e2e/us.mjs`（第 5 个参数 `wide` 走电脑尺寸）；后台看板「美国版 Flow Day」看漏斗（含「不注册看了今天」）和功能使用 |
| `server/report.js`、`server/report-facts.js`、`server/report-prompts.js`、`server/report-write.js`、`public/us/js/report.js` | **年度报告**（`#/report`，入口在 `#/year` 的 12 个月柱图下面；写过报告的人 You 页有「My report」）。`report-facts.js` 用日历引擎排盘，算出底稿（命盘、每月、每天的分数和可挑的日子），AI 只负责写，不改数字和日期；`report-write.js` 分步写：先定调，再分头写，审稿、分头改、校对，写法要求都在 `report-prompts.js`。免费看开头（总览第一段、全年每天的好坏、你是谁的第一条、过去的第一条），约两分钟写好；其余付款到账后在后台写，约 5 分钟，没付款不写、接口也不返回，每一步存在 `reports` 表，重启接着写。解锁：真付费年会员送一份，或单买一次（`unlocks.kind=report2027`，Gumroad 单独的一次性商品、支付宝 `product=report`）。换年份时改 `report.js` 的 `YEAR` |
| `server/names.js`、`server/seal.js`、`content/names.json`、`content/name-prompt.md`、`public/us/js/name.js` | **中文名**（美国版 `#/name`，只在英文、西语界面出现；入口在 You 和会员页）：填名字和想要的感觉，服务端按喜用五行一次起好一个姓、三个名字，没解锁前只给姓和名字会带的五行。字只能从 `content/names.json` 的字库里挑（姓 207 个、名用字 594 个，带拼音、五行、性别感、英西释义，字库外的字带原因重试），音义谐音等判断在提示词里。解锁：真付费会员（`member_until` 在未来，不看 `MEMBER_FOR_ALL`）含一个，或单买一次（Gumroad 单独的一次性商品、支付宝 `product=name`，记在 `unlocks` 表，退款收回；以后的付费功能也用 `paidPlus`、`unlocks`）。揭晓用 hanzi-writer 一笔一画写（`public/us/js/vendor/`，笔画数据 `hanzi-writer-data` 由 `/api/name/strokes/<字>` 提供），名章 `/api/seal/<字>.svg` 和 `drawSeal` 以后壁纸、签卡也能盖，名帖 `/api/name/card.jpg` 在服务端出图，读音 `/api/name/audio` 走 OpenAI TTS、每个名字只生成一次。走查 `test/e2e/name.mjs` |
| `scripts/backup.mjs` | SQLite 一致性备份，保留 14 份 |
| `deploy/` | systemd 服务与每日备份定时器 |

日历由服务端算好再返回，没有免费次数也没有会员时接口返回 402（今天页仍带着“大家的今天”），页面拿不到个人数据。

页面结构：底部三个页签「今天 / 日历 / 我的」。今天页从上往下：本周 7 天（能量趋势线、你记的心情、大家的这一天）→ 每天的卡片（左右滑看前后一天，滑出本周取 `/api/week`；主题下面一行是这一天的幸运色，卡片的光晕和能量环也用这两个颜色，点开看为什么和配饰）→ 每日一签（全屏深色仪式，点缀色是今天的幸运色：按住三秒默念 → 摇手机摇签 → 星盘的天干地支停在今天、最外一圈停在这一支 → 按住筊杯往上抛 → 签名和签诗逐字浮现；签号和掷筊结果都由服务端定，`jiao.json`；解签先回答问的那一类，其余几类收成小格点开看，每类星数 + 说明 + 建议，`lot-topics.json`）、问一件事、转运御守 → 记录此刻 → 明天寄语（`daily-line.json` 的 `tomorrow`）。访客先看示例的今天，点“测测我的”填出生信息就能看到能量卡（不用注册），点“保存并看我的今天”才注册。

## 本地开发

```bash
npm install
ALIPAY_FAKE=1 COOKIE_SECURE=0 DB_PATH=/tmp/lrl/dev.db PORT=3210 ADMIN_PASSWORD=dev npm start
# 想用另一份内容试文案：CONTENT_DIR=/path/to/content
# 打开 http://127.0.0.1:3210/bazi/ ；模拟付款：POST /bazi/api/dev/pay/<订单号>
npm test                      # 引擎对拍 + 接口端到端
# 浏览器走查（需要 Playwright 和 Chromium）
PLAYWRIGHT_MODULE=... CHROME=... node test/e2e/flow.mjs http://127.0.0.1:3210/bazi /tmp/lrl/dev.db /tmp/lrl/shots
PLAYWRIGHT_MODULE=... CHROME=... node test/e2e/admin.mjs http://127.0.0.1:3210/bazi /tmp/lrl/shots dev
PLAYWRIGHT_MODULE=... CHROME=... node test/e2e/ask.mjs http://127.0.0.1:3210/bazi /tmp/lrl/dev.db /tmp/lrl/shots dev   # 服务端加 ASK_AI=fake
PLAYWRIGHT_MODULE=... CHROME=... node test/e2e/wish.mjs http://127.0.0.1:3210/bazi /tmp/lrl/dev.db /tmp/lrl/shots
PLAYWRIGHT_MODULE=... CHROME=... node test/e2e/lot.mjs http://127.0.0.1:3210/bazi /tmp/lrl/dev.db /tmp/lrl/shots   # 每日一签：按住默念、摇签、起签、往上抛筊、解签（服务端要 JIAO_FAKE=xiao,sheng）
PLAYWRIGHT_MODULE=... CHROME=... node test/e2e/today.mjs http://127.0.0.1:3210/bazi /tmp/lrl/shots                  # 今天页：本周、滑动卡片、小卡、记录此刻、明天寄语
PLAYWRIGHT_MODULE=... CHROME=... node test/e2e/mood.mjs http://127.0.0.1:3210/bazi /tmp/lrl/dev.db /tmp/lrl/shots     # 心情便签
PLAYWRIGHT_MODULE=... CHROME=... node test/e2e/follow.mjs http://127.0.0.1:3210/bazi /tmp/lrl/dev.db /tmp/lrl/shots   # 追问和回看，服务端加 ASK_AI=fake
PLAYWRIGHT_MODULE=... CHROME=... node test/e2e/batch2.mjs http://127.0.0.1:3210/bazi /tmp/lrl/dev.db /tmp/lrl/shots dev
```

## 线上

两份，代码相同、数据库各自独立：美国 https://flowday.mindflow.zone/ （阿里云美国）和新加坡 https://flowday-sg.mindflow.zone/ （腾讯云 150，`DEFAULT_LANG=zh` 默认中文）。中文版「流日历」（原 `mindflow.zone/bazi`）和 150 上的 `mindflow.zone/sixty` 已于 2026-12-08 下线，旧地址跳到美国那份。开发只用 `master`、发布只用 `./scripts/deploy-flowday.sh`（两台一起发），规则和服务器布局见 `AGENTS.md`。付款 2026-12-15 起开着（没设 `PAY_OFF`；`MEMBER_FOR_ALL=1` 仍开，功能全开、付费只是支持），详见 `AGENTS.md`「付款」。

**登录方式**。配好 `RESEND_API_KEY` 后，App 和网页都可以用 6 位邮箱验证码登录。验证码有效期 10 分钟，单次请求最多错 5 次，重发至少间隔 60 秒。同一邮箱每小时最多请求 5 次（与网页备用登录链接共用额度）。验证码在发起请求的页面填写。网页保留邮件链接，旧版 App 也可用验证码。新老账号统一由 `server/oauth.js` 的 `settle` 匹配。首次认领未验证邮箱的老账号时，旧密码会失效，可通过邮件重设。

**美国版 iOS 原生 Apple 登录**。配置 `APPLE_BUNDLE_ID=zone.mindflow.flowday`、`APPLE_TEAM_ID`、`APPLE_KEY_ID`、`APPLE_PRIVATE_KEY`（.p8，换行写成 `\n`）和独立随机的 `APPLE_GRANT_KEY`（32 字节，64 位十六进制，需持久保管，注销账号时用于解密并撤销 Apple 授权）。只在服务器配置完毕且当前包提供 `FlowDayApple` 插件时显示。网页的 Services ID 单独配置，原生登录不依赖它。已有账号要用隐藏邮箱时先登录原账号，从「设置 → 登录方式」绑定，已关联其他账号的 Apple 身份不会转移。原生工程和测试说明见 [iOS README](app/ios/README.md)。接口测试在 `test/email-link.test.js`、`test/oauth.test.js`，浏览器走查用 `test/e2e/login.mjs`（模拟邮件和 Capacitor 插件）。

配置项：`GOOGLE_CLIENT_ID` `GOOGLE_CLIENT_SECRET`（Google 登录，两项都填才显示按钮）`APPLE_SERVICES_ID` `APPLE_TEAM_ID` `APPLE_KEY_ID` `APPLE_PRIVATE_KEY`（Apple 网页登录，.p8 原文、换行写成 `\n`，四项都填才显示按钮）`FACEBOOK_APP_ID` `FACEBOOK_APP_SECRET`（Facebook 登录，两项都填才显示按钮；Facebook 的邮箱不算验证过，只建新号、不进同邮箱的老账号；回调 `/api/auth/<google|apple|facebook>/callback`，见 `server/oauth.js`）`DEFAULT_LANG`（设 zh 时没选过语言的人先看中文）`PAY_OFF`（设 1 时下单接口返回 503，付款关闭；Flow Day 的会员页 `#/plus`（`public/us/js/plus.js`，入口在设置和 You 页）随之显示「付款还没开放」。公测期 `MEMBER_FOR_ALL=1` 时功能照样全开，付费只是支持，`users.member_until` 照常累加并在会员页显示）`PORT` `HOST` `BASE_PATH`（默认 `/bazi`）`DB_PATH` `COOKIE_SECURE`（本地 http 设 0）`ADMIN_USER` `ADMIN_PASSWORD` `ALIPAY_APPID` `ALIPAY_PRIVATE_KEY` `ALIPAY_PUBLIC_KEY` `ALIPAY_NOTIFY_URL` `ALIPAY_FAKE` `GUMROAD_PRODUCT_ID` `GUMROAD_PRODUCT_URL` `GUMROAD_PING_SECRET`（三项都填才显示海外付款）`GUMROAD_ACCESS_TOKEN`（回查订单用）`GUMROAD_ORDER_PREFIX`（这份网站 Gumroad 订单号的前缀，默认 Flow Day 是 SXT；新加坡那份设 SXS）`GUMROAD_FORWARD_URL`（Gumroad 只有一个 Ping 地址，指向美国站；订单号不是自己前缀、或续费/退款在这里查不到的 Ping 原样转给这个地址，美国站设成新加坡站的 `/api/pay/gumroad/ping`，不设就不转）`GUMROAD_MONTH_CENTS` `GUMROAD_YEAR_CENTS`（页面显示的美元价格，默认 499 / 2999，要和 Gumroad 后台一致）`GUMROAD_NAME_PRODUCT_ID` `GUMROAD_NAME_PRODUCT_URL`（中文名的一次性 Gumroad 商品，两项都填才显示单买；没填时只能开会员解锁）`GUMROAD_NAME_CENTS`（页面显示的价格，默认 999）`GUMROAD_REPORT_PRODUCT_ID` `GUMROAD_REPORT_PRODUCT_URL`（年度报告的一次性 Gumroad 商品，两项都填才显示单买）`GUMROAD_REPORT_CENTS`（页面显示的价格，默认 1999）`REPORT_MODEL`（写报告的模型，默认 gpt-6.3-astra，也要 `CHAT_AI=openai`）`REPORT_EFFORT`（默认 high）`REPORT_GENS`（每人最多写几次，改了生日可以重写，默认 3）`REPORT_DAILY`（没付钱的人全站每天最多写几份开头，默认 50）`REPORT_CONCURRENCY`（同时写几份，默认 3）`REPORT_TIMEOUT_MS` `REPORT_OFF`（设 1 关掉）`NAME_MODEL` `NAME_EFFORT`（起中文名的模型和思考强度，默认跟 `CHAT_MODEL`、`CHAT_EFFORT`，也要 `CHAT_AI=openai`）`NAME_TIMEOUT_MS`（默认 150000）`NAME_DAILY`（每人每天起几次，默认 3）`NAME_TTS_MODEL`（读音，默认 gpt-4o-mini-tts，失败退回 tts-1；`NAME_TTS=0` 关掉，页面改用浏览器自带的中文语音）`NAME_TTS_VOICE`（默认 coral）`NAME_AUDIO_DIR`（读音文件，默认数据库旁边的 `name-audio/`）`CONTENT_DIR`（默认仓库里的 `content/`）`PUBLIC_URL`（日历订阅链接用的对外地址，默认按请求头推出来）`ASK_AI`（问事解读：`codex` / `fake` / 不填为关闭）`ASK_MODEL`（默认 gpt-6.2-sol）`ASK_EFFORT`（默认 xhigh）`ASK_CONCURRENCY`（默认 2）`ASK_TIMEOUT_MS`（默认 120000）`ASK_WORKDIR`、`CHAT_AI`（AI 追问：`openai` / `fake` / 不填为关闭）`OPENAI_API_KEY` `CHAT_MODEL`（默认 gpt-6.2-sol，走 Responses API）`CHAT_EFFORT`（默认 high）`CHAT_DAILY`（每个账号每天几条，默认 10）`CHAT_GLOBAL_DAILY`（全站 24 小时最多几条，默认 2000）`CHAT_TIMEOUT_MS`（默认 90000）`OPENAI_BASE_URL`、`JIAO_FAKE`（只在本地和走查用：掷筊按这个顺序出结果，比如 `xiao,sheng` 第 1 次笑杯、第 2 次圣杯；线上不要设，线上按真实概率圣杯 1/2、笑杯和阴杯各 1/4）。


## US nature portraits

The US edition uses 60 standalone 1536 × 1024 watercolor portraits. `public/us/content.json` owns each portrait’s name, focus, description and `natureArt` path, and each stem’s yin/yang family copy. Family membership follows the existing day stem; birth-chart and daily calculations are unchanged.

`public/us/js/portraits.js` renders the family path and six-member comparison on the birthday reveal and public portrait pages. `public/us/nature.css` styles the reveal, Today and the filterable 60-portrait atlas. Full-resolution WebP assets live in `public/us/art/nature/`; shared Chinese art is unchanged. See `design/nature-portraits.md` for the mapping and checks.

## Flow Day iOS 内购

美国站 `zone.mindflow.flowday` 使用 StoreKit 2。App Store Connect 的 Flow Day Plus 组用同一等级的 `zone.mindflow.flowday.plus.monthly` 和 `zone.mindflow.flowday.plus.yearly`，单独取名用非消耗型 `zone.mindflow.flowday.name`。页面只显示 StoreKit 的当地价格。iOS 旧包和未配置商品时均不提供网页收银台，网页和 Android 保留原有渠道。

* 付费协议生效、商品和价格就绪后，在美国站 /etc/flowday.env 设 `APPLE_IAP_ENABLED=1` 并重启 flowday。此开关控制新购，关闭后仍能恢复和同步权益。全站 `PAY_OFF=1` 时不提供新购。新加坡站不接受美国包的交易。
* 在 App Store Connect 为生产和沙盒分别配置 App Store Server Notifications **V2**，均指向 `https://flowday.mindflow.zone/api/pay/apple/notifications`。检查测试通知和沙盒交易。首次提交将订阅组和单买商品与新 App 版本一同送审。
* 客户端使用登录账号的随机 UUID 购买。服务端通过 Apple 官方库验证 JWS、环境、应用和交易归属，使用 Apple PKI 的 [Apple Root CA G3](https://www.apple.com/certificateauthority/AppleRootCA-G3.cer) 证书。服务端确认后再 finish。前台恢复、启动、管理订阅返回和交易监听会同步。测试订单按环境分开，仅在同步过沙盒签名交易的登录会话可见，生产订单供同站点账号共享。网页到期日和 Apple 交易分开记录，按有效期合并。会员取名解锁保留至对应交易被撤销。
* `node --test test/apple-iap.test.js` 检查签名拒绝和权益状态。设置 PLAYWRIGHT_MODULE、CHROME 后运行 `node test/e2e/storekit.mjs`，使用内存库和模拟 StoreKit。Xcode 本地测试交易不能发给线上服务器。TestFlight 要使用 Apple 签名的沙盒交易。
