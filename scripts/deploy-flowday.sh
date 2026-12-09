#!/usr/bin/env bash
# 发布 Flow Day 到美国服务器（flowday.mindflow.zone）。只发 GitHub 上 master 的最新提交。
# 用法：在仓库里执行 ./scripts/deploy-flowday.sh
# 需要能用密钥 ssh 到 root@flowday.mindflow.zone；密钥路径不同就设 FLOWDAY_SSH="ssh -i <私钥> root@flowday.mindflow.zone"。
set -euo pipefail
SSH=${FLOWDAY_SSH:-"ssh root@flowday.mindflow.zone"}

git fetch -q origin master
c=$(git rev-parse origin/master)
[ "$(git rev-parse HEAD)" = "$c" ] || { echo "当前提交不是 origin/master 最新（$c）。先 push 到 master 再发布。" >&2; exit 1; }
[ -z "$(git status --porcelain --untracked-files=no)" ] || { echo "有未提交的改动，先提交并 push。" >&2; exit 1; }

cur=$($SSH "readlink -f /srv/flowday/current" || true)
[ "$cur" != "/srv/flowday/releases/$c" ] || { echo "线上已经是 $c，不用再发。"; exit 0; }
echo "发布 $c"
git archive --format=tar.gz "$c" | $SSH "set -e; d=/srv/flowday/releases/$c; rm -rf \$d; mkdir -p \$d; tar -xzf - -C \$d"
$SSH "set -e; d=/srv/flowday/releases/$c; cd \$d
  PATH=/opt/node24/bin:/usr/bin:/bin npm ci --no-audit --no-fund --omit=dev >/tmp/flowday-npm.log 2>&1 || { tail -20 /tmp/flowday-npm.log; exit 1; }
  PATH=/opt/node24/bin:/usr/bin:/bin node --test test/us-seo.test.js >/tmp/flowday-test.log 2>&1 || { tail -30 /tmp/flowday-test.log; exit 1; }
  (umask 077; PATH=/opt/node24/bin:/usr/bin:/bin node --disable-warning=ExperimentalWarning scripts/backup.mjs /var/lib/flowday/app.db /var/backups/flowday/deploy)
  prev=\$(readlink -f /srv/flowday/current || true)
  ln -sfn \$d /srv/flowday/current.new && mv -T /srv/flowday/current.new /srv/flowday/current
  systemctl restart flowday
  for i in \$(seq 1 20); do curl -sf http://127.0.0.1:3201/api/health >/dev/null && break; sleep 1; done
  if ! curl -sf http://127.0.0.1:3201/api/health >/dev/null; then
    echo '健康检查失败，回滚到' \$prev; ln -sfn \$prev /srv/flowday/current.new && mv -T /srv/flowday/current.new /srv/flowday/current; systemctl restart flowday; exit 1
  fi
  ls -1dt /srv/flowday/releases/*/ | tail -n +6 | grep -v \"\$d\" | xargs -r rm -rf
  echo 已上线 \$(readlink -f /srv/flowday/current)"
curl -s -o /dev/null -w "公网首页 %{http_code}\n" https://flowday.mindflow.zone/
