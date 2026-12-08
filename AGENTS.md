# Flow Day 开发约定（所有 Agent 必读）

这个仓库现在只有一个产品：**Flow Day 英文版**，线上 https://flowday.mindflow.zone/ （后台 `/admin`）。中文版「流日历 / flowday」已于 2026-12-08 下线，不再部署到任何机器；`public/` 下的中文前端和 `/bazi` 相关代码只是历史，别再发布它。

## 只用 master

- 所有开发都在 `master` 上：改完提交，直接 push 到 GitHub `mjscjj/bazi-calendar` 的 `master`。
- **不要新建分支**，不要推别的远程分支；本地需要隔离就开 worktree，但提交最后进 master。以前的 `us-mvp`、`us-flowday-seo` 等分支已合并进 master 并删除。
- 提交身份用 `mjscjj <23208628+mjscjj@users.noreply.github.com>`。
- 同一时间可能有别的 Agent 在改：push 前先 `git pull --rebase origin master`，不要强推，不要改写历史。

## 只发美国服务器

- 唯一的线上机器是美国服务器（`flowday.mindflow.zone` 解析到的那台）。服务 `flowday.service`（`deploy/flowday.service`），程序在 `/srv/flowday/current`，配置 `/etc/flowday.env`，数据库 `/var/lib/flowday/app.db`，Caddy 站点 `/etc/caddy/sites/flowday.caddy`（来自 `deploy/Caddyfile.flowday`）。
- 发布只用：`./scripts/deploy-flowday.sh`。它只发 `origin/master` 的最新提交：解包到 `/srv/flowday/releases/<提交>`、`npm ci`、跑 `test/us-seo.test.js`、切换 `current`、重启、健康检查，失败自动回滚。
- **不要**在服务器上直接改代码，不要用 `git am`/补丁在服务器上另起炉灶，不要把服务部署到别的机器或别的路径。
- 腾讯云 150（`mindflow.zone/bazi`、`mindflow.zone/sixty`）已经不跑这个项目，不要往那里部署、也不要恢复那边的路由。
- 域名只用 `flowday.mindflow.zone`。

## 付款

- 现在付款是关闭的：`/etc/flowday.env` 里 `PAY_OFF=1`（下单接口返回 503）、`MEMBER_FOR_ALL=1`（人人是会员，页面不出现付款入口）。要重新开收费，先问用户。
- Gumroad 后台的 Ping 地址还是旧的 `https://mindflow.zone/bazi/api/pay/gumroad/ping`（已随中文版下线）。重新开收费前，要先在 Gumroad 设置里改成 `https://flowday.mindflow.zone/api/pay/gumroad/ping`，否则付了款也开通不了会员。

## 改之前

- 本地运行、目录结构、内容文件说明见 `README.md`。
- 改完跑 `npm test`；界面改动用 `test/e2e/us.mjs` 走查。
