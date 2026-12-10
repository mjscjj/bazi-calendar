#!/usr/bin/env bash
# 发布 Flow Day 到两台服务器：美国（flowday.mindflow.zone）和新加坡 150（flowday-sg.mindflow.zone）。两边是独立的两份，各有各的数据库。
# 只发 GitHub 上 master 的最新提交，两台都发同一个提交。
# 用法：在仓库里执行 ./scripts/deploy-flowday.sh            （两台都发）
#       FLOWDAY_HOSTS=flowday-sg.mindflow.zone ./scripts/deploy-flowday.sh   （只发一台）
# 需要能用密钥 ssh 到 root@<主机>；密钥不是默认的就设 FLOWDAY_KEY=<私钥路径>。
set -euo pipefail
HOSTS=${FLOWDAY_HOSTS:-"flowday.mindflow.zone flowday-sg.mindflow.zone"}
[ -z "${FLOWDAY_SSH:-}" ] || { echo "FLOWDAY_SSH 已经不用了：改用 FLOWDAY_KEY=<私钥路径>（主机由 FLOWDAY_HOSTS 指定）。" >&2; exit 2; }

git fetch -q origin master
c=$(git rev-parse origin/master)
[ "$(git rev-parse HEAD)" = "$c" ] || { echo "当前提交不是 origin/master 最新（$c）。先 push 到 master 再发布。" >&2; exit 1; }
[ -z "$(git status --porcelain --untracked-files=no)" ] || { echo "有未提交的改动，先提交并 push。" >&2; exit 1; }

# 一台出错不影响另一台；最后列出每台的结果，有失败就退出 1。
# 注意：在 if 里调用的函数不受 set -e 管，所以每一步都显式 || return 1
declare -A RESULT
deploy_one() {
  local h=$1 SSH
  SSH=(ssh); [ -z "${FLOWDAY_KEY:-}" ] || SSH+=(-i "$FLOWDAY_KEY" -o IdentitiesOnly=yes); SSH+=("root@$h")
  cur=$("${SSH[@]}" "readlink -f /srv/flowday/current" || true)
  [ "$cur" != "/srv/flowday/releases/$c" ] || { echo "$h 已经是 $c，不用再发。"; return 0; }
  echo "发布 $c → $h"
  git archive --format=tar.gz "$c" | "${SSH[@]}" "set -e; d=/srv/flowday/releases/$c; rm -rf \$d; mkdir -p \$d; tar -xzf - -C \$d" || return 1
  "${SSH[@]}" "set -e; d=/srv/flowday/releases/$c; cd \$d
    PATH=/opt/node24/bin:/usr/bin:/bin npm ci --no-audit --no-fund --omit=dev >/tmp/flowday-npm.log 2>&1 || { tail -20 /tmp/flowday-npm.log; exit 1; }
    PATH=/opt/node24/bin:/usr/bin:/bin node --test test/us-seo.test.js >/tmp/flowday-test.log 2>&1 || { tail -30 /tmp/flowday-test.log; exit 1; }
    (umask 077; PATH=/opt/node24/bin:/usr/bin:/bin node --disable-warning=ExperimentalWarning scripts/backup.mjs /var/lib/flowday/app.db /var/backups/flowday/deploy --allow-missing)
    prev=\$(readlink -f /srv/flowday/current || true)
    ln -sfn \$d /srv/flowday/current.new && mv -T /srv/flowday/current.new /srv/flowday/current
    systemctl restart flowday
    for i in \$(seq 1 20); do curl -sf http://127.0.0.1:3201/api/health >/dev/null && break; sleep 1; done
    if ! curl -sf http://127.0.0.1:3201/api/health >/dev/null; then
      if [ -d \"\$prev\" ] && [ \"\$prev\" != \"\$d\" ]; then echo '健康检查失败，回滚到' \$prev; ln -sfn \$prev /srv/flowday/current.new && mv -T /srv/flowday/current.new /srv/flowday/current; systemctl restart flowday
      else echo '健康检查失败，这台没有上一版可回滚，已停掉服务'; systemctl stop flowday; fi
      exit 1
    fi
    ls -1dt /srv/flowday/releases/*/ | tail -n +6 | grep -v \"\$d\" | xargs -r rm -rf
    echo 已上线 \$(readlink -f /srv/flowday/current)" || return 1
  local code; code=$(curl -s -o /dev/null -m 30 -w "%{http_code}" "https://$h/"); echo "$h 公网首页 $code"; [ "$code" = 200 ]
}
for h in $HOSTS; do
  if deploy_one "$h"; then RESULT[$h]=ok; else RESULT[$h]=失败; fi
done
echo "—— 结果（提交 ${c:0:7}）"; fail=0
for h in $HOSTS; do echo "  $h：${RESULT[$h]}"; [ "${RESULT[$h]}" = ok ] || fail=1; done
[ $fail = 0 ] || { echo "有服务器没发成功，两台现在可能不是同一个版本，处理后再发一次。" >&2; exit 1; }
