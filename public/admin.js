// 流日历管理后台。
(function () {
'use strict';
var $ = function (s, r) { return (r || document).querySelector(s); };
function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function pad(n) { return String(n).padStart(2, '0'); }
function dt(iso) { if (!iso) return '—'; var d = new Date(iso); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
function day(iso) { if (!iso) return '—'; var d = new Date(iso); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
function yuan(c) { return '¥' + (c / 100).toFixed(2); }
function api(method, path, body) {
  return fetch('api/' + path, { method: method, credentials: 'same-origin', headers: body === undefined ? {} : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
    .then(function (r) { return r.text().then(function (t) { var d; try { d = t ? JSON.parse(t) : {}; } catch (e) { d = {}; } if (!r.ok) { var e2 = new Error(d.message || '出错了'); e2.status = r.status; throw e2; } return d; }); },
      function () { throw new Error('网络连接失败'); })
    .catch(function (e) { if (e.status === 401) { renderLogin(); } throw e; });
}
var toastT;
function toast(m) { var el = $('#toast'); if (!el) { el = document.createElement('div'); el.id = 'toast'; el.className = 'toast'; document.body.appendChild(el); } el.textContent = m; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(function () { el.hidden = true; }, 2600); }

// 简单对话框：fields = [{name,label,type,placeholder,value}]
function dialog(title, desc, fields, okText) {
  return new Promise(function (resolve) {
    var bg = document.createElement('div'); bg.className = 'dlg-bg';
    bg.innerHTML = '<form class="dlg"><h2>' + esc(title) + '</h2>' + (desc ? '<p>' + desc + '</p>' : '') + (fields || []).map(function (f) {
      return '<label class="field"><span>' + esc(f.label) + '</span>' + (f.options ? '<select name="' + f.name + '">' + f.options.map(function (x) { return '<option value="' + esc(x[0]) + '"' + (x[0] === f.value ? ' selected' : '') + '>' + esc(x[1]) + '</option>'; }).join('') + '</select>' : f.type === 'textarea' ? '<textarea name="' + f.name + '" placeholder="' + esc(f.placeholder || '') + '">' + esc(f.value || '') + '</textarea>' : '<input name="' + f.name + '" type="' + (f.type || 'text') + '" placeholder="' + esc(f.placeholder || '') + '" value="' + esc(f.value || '') + '">') + '</label>';
    }).join('') + '<div class="err"></div><div class="row"><button type="button" class="btn ghost" data-x>取消</button><button type="submit" class="btn primary">' + esc(okText || '确定') + '</button></div></form>';
    $('#layer').appendChild(bg);
    var f = $('form', bg), inp = $('input,textarea,select', f); if (inp) inp.focus();
    var done = function (v) { bg.remove(); resolve(v); };
    $('[data-x]', bg).onclick = function () { done(null); };
    bg.addEventListener('click', function (e) { if (e.target === bg) done(null); });
    f.onsubmit = function (e) { e.preventDefault(); var o = {}; new FormData(f).forEach(function (v, k) { o[k] = v; }); done(o); };
  });
}

var TABS = [['overview', '概览'], ['ads', '视频'], ['visitors', '访客'], ['users', '用户'], ['orders', '订单'], ['feedback', '反馈'], ['compare', '规则对比'], ['settings', '设置'], ['logs', '操作日志']];
var openFb = 0;
function tab() { var h = location.hash.replace(/^#\/?/, ''); var t = h.split('?')[0]; return TABS.some(function (x) { return x[0] === t; }) ? t : 'overview'; }
function qparam(k) { var h = location.hash; var i = h.indexOf('?'); return i < 0 ? '' : (new URLSearchParams(h.slice(i + 1)).get(k) || ''); }

function shell(content) {
  var t = tab();
  $('#app').innerHTML = '<div class="ad"><nav><div class="brand"><span class="mk">F</span><b>Flow Day</b><small>后台</small></div>'
    + TABS.map(function (x) { return '<a href="#/' + x[0] + '"' + (x[0] === t ? ' aria-current="page"' : '') + '>' + x[1] + (x[0] === 'feedback' && openFb ? '<span class="cnt">' + openFb + '</span>' : '') + '</a>'; }).join('')
    + '<div class="bottom"><a href="./" target="_blank" rel="noopener">打开前台 ↗</a><a href="#" id="adLogout">退出后台</a></div></nav><main id="main">' + content + '</main></div>';
}
function renderLogin() {
  $('#app').innerHTML = '<div class="login2"><div class="brand" style="justify-content:center"><span class="mk">F</span><b>Flow Day · 后台</b></div><section class="card"><form class="form" id="lf"><label class="field"><span>账号</span><input name="username" autocomplete="username"></label><label class="field"><span>密码</span><input name="password" type="password" autocomplete="current-password"></label><div class="err" id="lerr"></div><button class="btn primary block">登录</button></form></section></div>';
  $('#lf').onsubmit = function (e) {
    e.preventDefault(); var fd = new FormData(e.target);
    fetch('api/admin/login', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: fd.get('username'), password: fd.get('password') }) })
      .then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error(d.message); }); })
      .then(route, function (er) { $('#lerr').textContent = er.message; });
  };
}

// ---------- 概览 ----------
function barChart(title, series, key, fmt) {
  var W = 560, H = 150, padL = 34, padB = 18, n = series.length;
  var max = Math.max(1, Math.max.apply(null, series.map(function (s) { return s[key]; })));
  var nice = Math.pow(10, Math.floor(Math.log10(max))); var top = Math.ceil(max / nice) * nice; if (top < 10 && top % 2) top += 1;
  var bw = (W - padL) / n, h = '';
  [0, 0.5, 1].forEach(function (f) { var y = (H - padB) * (1 - f); h += '<line x1="' + padL + '" x2="' + W + '" y1="' + y + '" y2="' + y + '" stroke="var(--line)" stroke-width="1"/><text class="ax" x="' + (padL - 6) + '" y="' + (y + 3) + '" text-anchor="end">' + fmt(top * f) + '</text>'; });
  series.forEach(function (s, i) {
    var v = s[key], bh = (H - padB) * v / top, x = padL + i * bw + 1, w = Math.max(2, bw - 2), y = H - padB - bh;
    if (v > 0) h += '<path d="M' + x + ',' + (H - padB) + 'V' + (y + Math.min(4, bh)) + 'q0,-' + Math.min(4, bh) + ' ' + Math.min(4, w / 2) + ',-' + Math.min(4, bh) + 'H' + (x + w - Math.min(4, w / 2)) + 'q' + Math.min(4, w / 2) + ',0 ' + Math.min(4, w / 2) + ',' + Math.min(4, bh) + 'V' + (H - padB) + 'Z" fill="var(--accent)"/>';
    h += '<rect x="' + (padL + i * bw) + '" y="0" width="' + bw + '" height="' + (H - padB) + '" fill="transparent"><title>' + s.day + '：' + fmt(v) + '</title></rect>';
    if ((i % 7 === 0 && n - 1 - i >= 4) || i === n - 1) h += '<text class="ax" x="' + (x + w / 2) + '" y="' + (H - 4) + '" text-anchor="middle">' + s.day.slice(5) + '</text>';
  });
  return '<div class="chart"><h3>' + title + '</h3><svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="' + esc(title) + '">' + h + '</svg></div>';
}
function kpi(label, val, sub) { return '<div class="kpi"><span>' + label + '</span><b>' + val + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + '</div>'; }
function pageOverview() {
  shell('<h1>概览</h1><div class="sk" style="height:300px"></div>');
  api('GET', 'admin/overview').then(function (d) {
    openFb = d.totals.openFeedback;
    var t = d.today, m = d.last30, a = d.totals;
    shell('<div class="bar2"><h1>概览</h1><span class="sub2">北京时间 · 实时</span></div>'
      + '<div id="adstrip"><div class="sk" style="height:180px"></div></div>'
      + '<div class="grp">今天</div><div class="kpis">' + kpi('新注册', t.signups) + kpi('活跃用户', t.active) + kpi('新付费订单', t.paid) + kpi('收入', yuan(t.revenueCents), '海外 $' + (t.revenueUsdCents / 100).toFixed(2)) + '</div>'
      + '<div class="grp">近 30 天</div><div class="kpis">' + kpi('新注册', m.signups) + kpi('活跃用户', m.active) + kpi('付费订单', m.paid) + kpi('收入', yuan(m.revenueCents), '海外 $' + (m.revenueUsdCents / 100).toFixed(2)) + '</div>'
      + '<div class="grp">累计</div><div class="kpis">' + kpi('用户', a.users) + kpi('付费用户', a.payingUsers, '付费转化 ' + (a.conversion * 100).toFixed(1) + '%') + kpi('有效会员', a.activeMembers) + kpi('累计收入', yuan(a.revenueCents), '海外 $' + ((a.revenueUsdCents || 0) / 100).toFixed(2) + ' · 待处理反馈 ' + a.openFeedback + ' 条') + '</div>'
      + '<div class="charts">' + barChart('每日新注册', d.series, 'signups', function (v) { return Math.round(v); }) + barChart('每日活跃用户', d.series, 'active', function (v) { return Math.round(v); }) + barChart('每日收入（元）', d.series, 'revenueCents', function (v) { return (v / 100).toFixed(v % 100 ? 1 : 0); }) + barChart('每日海外收入（美元）', d.series, 'revenueUsdCents', function (v) { return (v / 100).toFixed(v % 100 ? 2 : 0); }) + '</div>'
      + '<div id="stats"><div class="sk" style="height:260px"></div></div>');
    loadAdStrip(7);
    return api('GET', 'admin/stats').then(function (st) { var el = $('#stats'); if (el) el.innerHTML = statsHtml(st); });
  });
}
// 种子期复盘用：转化漏斗、留存、北极星、功能使用、分享与邀请、自评吻合度
function pct(v) { return v == null ? '<span class="sub2">—</span>' : Math.round(v * 100) + '%'; }
function funnelHtml(title, f) {
  var top = f[0].n || 1;
  return '<div class="chart"><h3>' + title + '</h3><div class="funnel">' + f.map(function (x, i) {
    var prev = i ? f[i - 1].n : null;
    return '<div class="fr"><span>' + x.label + '</span><span class="fbar2"><i style="width:' + Math.max(2, Math.round(x.n / top * 100)) + '%"></i></span><b>' + x.n + '</b><small>' + (i && prev ? Math.round(x.n / prev * 100) + '%' : '') + '</small></div>';
  }).join('') + '</div></div>';
}
function statsHtml(st) {
  var ns = st.northStar;
  return '<div class="grp">北极星</div><div class="kpis">' + kpi('付费会员一周打开天数（中位数）', ns.median == null ? '—' : ns.median + ' 天', '目标 ≥ 4 天 · 付费会员 ' + ns.members + ' 人')
    + kpi('近 7 天生成分享图', st.share.makers + ' 人', '带来打开 ' + st.share.opens + ' 次') + kpi('近 7 天邀请注册', st.share.invitedSignups, '已生效 ' + st.share.invitesDone) + kpi('日历订阅在用', (st.features.filter(function (f) { return f.key === 'ics_fetch'; })[0] || {}).users || 0, '近 7 天同步过') + '</div>'
    + '<div class="grp">转化漏斗</div><div class="charts">' + funnelHtml('近 7 天', st.funnel7) + funnelHtml('近 30 天', st.funnel30) + '</div>'
    + (st.us ? '<div class="grp">美国版 Sixty</div><div class="charts">' + funnelHtml('近 30 天漏斗', st.us.funnel) + funnelHtml('近 30 天用过的人', st.us.features) + '</div>' : '')
    + '<p class="sub2" style="margin:0">美国版漏斗只数真正在用的设备，口径同「访客」页。「打开」「测能量卡」按设备计（「打开」从这次更新上线起记录），其余按注册账号计，所以比例可能超过 100%；「第 2 天再来」= 注册后至少用过两个不同的日子。</p>'
    + '<div class="grp">留存（按注册日）</div><div class="tbl"><table><tr><th>注册日</th><th class="num">人数</th><th class="num">第 1 天</th><th class="num">第 3 天</th><th class="num">第 7 天</th><th class="num">第 14 天</th></tr>'
    + (st.cohorts.some(function (c) { return c.size; }) ? '' : '<tr><td colspan="6" class="sub2" style="text-align:center;padding:20px">近 14 天没有新注册</td></tr>')
    + st.cohorts.slice().reverse().filter(function (c) { return c.size; }).map(function (c) { return '<tr><td>' + c.day.slice(5) + '</td><td class="num">' + c.size + '</td><td class="num">' + pct(c.d1) + '</td><td class="num">' + pct(c.d3) + '</td><td class="num">' + pct(c.d7) + '</td><td class="num">' + pct(c.d14) + '</td></tr>'; }).join('') + '</table></div>'
    + '<div class="charts"><div class="chart"><h3>近 7 天功能使用（人）</h3><div class="funnel">' + st.features.map(function (f) {
      var max = Math.max.apply(null, st.features.map(function (x) { return x.users; })) || 1;
      return '<div class="fr"><span>' + f.label + '</span><span class="fbar2"><i style="width:' + Math.max(2, Math.round(f.users / max * 100)) + '%"></i></span><b>' + f.users + '</b><small></small></div>';
    }).join('') + '</div></div>'
    + '<div class="chart"><h3>每晚自评 · 和系统判断一致的比例（按周）</h3><div class="funnel">' + st.ratings.map(function (w) {
      return '<div class="fr"><span>' + w.week.slice(5) + ' 起</span><span class="fbar2"><i style="width:' + (w.match == null ? 0 : Math.round(w.match * 100)) + '%"></i></span><b>' + pct(w.match) + '</b><small>' + w.n + ' 次</small></div>';
    }).join('') + '</div></div></div>';
}

// ---------- 用户 ----------
function pageUsers() {
  var q = qparam('q'), page = +qparam('page') || 1;
  shell('<div class="bar2"><h1>用户</h1><form id="uq"><input name="q" placeholder="搜用户名或称呼" value="' + esc(q) + '"></form></div><div class="sk" style="height:300px"></div>');
  api('GET', 'admin/users?q=' + encodeURIComponent(q) + '&page=' + page).then(function (d) {
    var now = new Date().toISOString();
    var rows = d.list.map(function (u) {
      var mem = u.member_until && u.member_until > now ? '<span class="tag2 ok">会员至 ' + day(u.member_until) + '</span>' : (u.member_until ? '<span class="tag2">已到期 ' + day(u.member_until) + '</span>' : '<span class="tag2">免费 · 用了 ' + u.uses + ' 次</span>');
      return '<tr><td><b>' + esc(u.username) + '</b>' + (u.nickname ? '<div class="sub2">' + esc(u.nickname) + '</div>' : '') + (u.bio ? '<div class="sub2" style="max-width:220px">' + esc(u.bio) + '</div>' : '') + '</td>'
        + '<td class="nw">' + (u.birth_date ? esc(u.birth_date) + ' ' + esc(u.birth_time || '时辰不详') + ' · ' + esc(u.gender) + '<div class="sub2">' + esc(u.birth_city || '未填城市') + '</div>' : '<span class="sub2">未填</span>') + '</td>'
        + '<td>' + mem + (u.status !== 'active' ? ' <span class="tag2 bad">已停用</span>' : '') + (u.locked_until && u.locked_until > now ? ' <span class="tag2 warn">登录锁定中</span>' : '') + '</td>'
        + '<td class="num">' + u.paid_orders + ' 笔<div class="sub2">' + yuan(u.paid_cents) + '</div></td>'
        + '<td class="nw">' + dt(u.created_at) + '<div class="sub2">最近 ' + dt(u.last_seen_at) + '</div></td>'
        + '<td><div class="acts"><button class="btn sm ghost" data-reset="' + u.id + '" data-name="' + esc(u.username) + '">重置密码</button><button class="btn sm ghost" data-days="' + u.id + '" data-name="' + esc(u.username) + '">调整天数</button>'
        + (u.status === 'active' ? '<button class="btn sm ghost" data-status="disabled" data-uid="' + u.id + '" data-name="' + esc(u.username) + '">停用</button>' : '<button class="btn sm ghost" data-status="active" data-uid="' + u.id + '" data-name="' + esc(u.username) + '">启用</button>') + '</div></td></tr>';
    }).join('');
    var pages = Math.max(1, Math.ceil(d.total / 50));
    shell('<div class="bar2"><h1>用户</h1><span class="sub2">共 ' + d.total + ' 人</span><form id="uq"><input name="q" placeholder="搜用户名或称呼" value="' + esc(q) + '"></form></div>'
      + '<div class="tbl"><table><tr><th>用户</th><th>出生信息</th><th>状态</th><th style="text-align:right">付费</th><th>注册 / 最近使用</th><th>操作</th></tr>' + (rows || '<tr><td colspan="6" class="sub2" style="text-align:center;padding:30px">没有找到用户</td></tr>') + '</table></div>'
      + (pages > 1 ? '<div class="pager">第 ' + page + ' / ' + pages + ' 页 ' + (page > 1 ? '<a class="btn sm ghost" href="#/users?q=' + encodeURIComponent(q) + '&page=' + (page - 1) + '">上一页</a>' : '') + (page < pages ? '<a class="btn sm ghost" href="#/users?q=' + encodeURIComponent(q) + '&page=' + (page + 1) + '">下一页</a>' : '') + '</div>' : ''));
  });
}

// ---------- 订单 ----------
var OST = { pending: ['待支付', 'info'], paid: ['已支付', 'ok'], closed: ['已关闭', ''], refunded: ['已退款', 'warn'], test: ['测试单（不计收入）', ''] };
function pageOrders() {
  var st = qparam('status'), q = qparam('q');
  var bar = '<div class="bar2"><h1>订单</h1><select id="ost"><option value="">全部状态</option>' + Object.keys(OST).map(function (k) { return '<option value="' + k + '"' + (k === st ? ' selected' : '') + '>' + OST[k][0] + '</option>'; }).join('') + '</select><form id="oq"><input name="q" placeholder="订单号 / 用户名 / 支付宝交易号" value="' + esc(q) + '"></form></div>';
  shell(bar + '<div class="sk" style="height:300px"></div>');
  api('GET', 'admin/orders?status=' + st + '&q=' + encodeURIComponent(q)).then(function (d) {
    var rows = d.list.map(function (o) {
      var s = OST[o.status] || [o.status, ''];
      return '<tr><td class="nw"><b>' + esc(o.out_trade_no) + '</b><div class="sub2">' + (o.trade_no ? (o.provider === 'gumroad' ? 'Gumroad ' : '支付宝 ') + esc(o.trade_no) : (o.provider === 'gumroad' ? 'Gumroad 待付款' : '—')) + '</div></td><td>' + esc(o.username) + (o.buyer ? '<div class="sub2">付款人 ' + esc(o.buyer) + '</div>' : '') + '</td>'
        + '<td class="num">' + (o.currency === 'USD' ? '$' + (o.amount_cents / 100).toFixed(2) : yuan(o.amount_cents)) + '<div class="sub2">' + ({ ask: '问事 ' + o.qty + ' 次', amulet: '特别款御守 ' + o.qty + ' 枚' }[o.product] || o.days + ' 天会员') + '</div></td><td><span class="tag2 ' + s[1] + '">' + s[0] + '</span></td>'
        + '<td class="nw">' + dt(o.created_at) + '<div class="sub2">' + (o.paid_at ? '付款 ' + dt(o.paid_at) : o.refunded_at ? '退款 ' + dt(o.refunded_at) : o.closed_at ? '关闭 ' + dt(o.closed_at) : '') + '</div></td>'
        + '<td><div class="acts">' + (o.status !== 'paid' && o.status !== 'refunded' && o.provider !== 'gumroad' ? '<button class="btn sm ghost" data-query="' + esc(o.out_trade_no) + '">向支付宝查单</button>' : '') + ((o.status === 'paid' || o.status === 'test') ? '<button class="btn sm ghost" data-refund="' + esc(o.out_trade_no) + '">登记退款</button>' : '') + '</div></td></tr>';
    }).join('');
    shell(bar + '<div class="tbl"><table><tr><th>订单号</th><th>用户</th><th style="text-align:right">金额</th><th>状态</th><th>时间</th><th>操作</th></tr>' + (rows || '<tr><td colspan="6" class="sub2" style="text-align:center;padding:30px">没有订单</td></tr>') + '</table></div><p class="sub2" style="margin:0">支付宝订单退款请先在支付宝商家后台操作，再在这里登记，系统会扣回对应的会员天数。Gumroad 订单在 Gumroad 后台退款，会自动扣回。</p>');
  });
}

// ---------- 反馈 ----------
var FST = { open: ['待处理', 'bad'], replied: ['已回复', 'ok'], closed: ['已关闭', ''] };
function pageFeedback() {
  var st = qparam('status'), ty = qparam('type');
  var bar = '<div class="bar2"><h1>反馈</h1><select id="fst"><option value="">全部状态</option>' + Object.keys(FST).map(function (k) { return '<option value="' + k + '"' + (k === st ? ' selected' : '') + '>' + FST[k][0] + '</option>'; }).join('') + '</select><select id="fty"><option value="">全部类型</option>' + ['问题', '建议', '付款问题', '其他', '找回密码'].map(function (k) { return '<option' + (k === ty ? ' selected' : '') + '>' + k + '</option>'; }).join('') + '</select></div>';
  shell(bar + '<div class="sk" style="height:300px"></div>');
  api('GET', 'admin/feedback?status=' + st + '&type=' + encodeURIComponent(ty)).then(function (d) {
    var meta = function (m) { try { var o = JSON.parse(m); return [o.access ? '状态 ' + o.access : '', o.screen ? '屏幕 ' + o.screen : '', o.found === false ? '用户名不存在' : ''].filter(Boolean).join(' · ') + (o.ua ? '<div class="sub2" style="word-break:break-all">' + esc(o.ua.slice(0, 160)) + '</div>' : ''); } catch (e) { return ''; } };
    var list = d.list.map(function (f) {
      var s = FST[f.status];
      return '<div class="fbc" data-id="' + f.id + '"><div><div class="meta"><span class="tag2 ' + s[1] + '">' + s[0] + '</span><span class="tag2' + (f.type === '找回密码' || f.type === '付款问题' ? ' warn' : '') + '">' + esc(f.type) + '</span><b style="color:var(--fg)">' + esc(f.username || '未登录') + '</b><span>' + dt(f.created_at) + '</span>' + (f.contact ? '<span>联系方式：<b style="color:var(--fg)">' + esc(f.contact) + '</b></span>' : '') + '</div>'
        + '<div class="body">' + esc(f.content) + '</div><div class="sub2">' + meta(f.meta) + '</div></div>'
        + '<div class="side"><textarea data-reply placeholder="' + (f.user_id ? '回复（用户在「意见反馈」里能看到）' : '这条来自未登录用户，回复请走联系方式') + '"' + (f.user_id ? '' : ' disabled') + '>' + esc(f.reply) + '</textarea>'
        + '<textarea data-note placeholder="内部备注（用户看不到）" style="min-height:48px">' + esc(f.note) + '</textarea>'
        + '<div class="acts">' + (f.user_id ? '<button class="btn sm primary" data-fbreply>回复</button>' : '') + '<button class="btn sm ghost" data-fbnote>保存备注</button>'
        + (f.type === '找回密码' ? '<a class="btn sm ghost" href="#/users?q=' + encodeURIComponent(f.username) + '">去重置密码</a>' : '')
        + (f.status !== 'closed' ? '<button class="btn sm ghost" data-fbstatus="closed">关闭</button>' : '<button class="btn sm ghost" data-fbstatus="open">重新打开</button>') + '</div></div></div>';
    }).join('');
    api('GET', 'admin/overview').then(function (o) { openFb = o.totals.openFeedback; var a = document.querySelector('nav a[href="#/feedback"]'); if (a) a.innerHTML = '反馈' + (openFb ? '<span class="cnt">' + openFb + '</span>' : ''); });
    shell(bar + '<div class="fbs">' + (list || '<div class="empty">没有反馈</div>') + '</div>');
  });
}

// ---------- 设置 ----------
function pageSettings() {
  shell('<h1>设置</h1><div class="sk" style="height:300px"></div>');
  api('GET', 'admin/settings').then(function (d) {
    var s = d.settings;
    shell('<div class="bar2"><h1>设置</h1><button class="btn primary" form="sf">保存设置</button></div><form id="sf" class="setg">'
      + '<label class="field"><span>月度会员价格（元）</span><input name="price" type="number" step="0.01" min="0.01" value="' + (s.price_cents / 100).toFixed(2) + '"><span class="hint">支付宝，30 天；只影响之后新下的订单</span></label>'
      + '<label class="field"><span>年度会员价格（元）</span><input name="year_price" type="number" step="0.01" min="0.01" value="' + (s.year_price_cents / 100).toFixed(2) + '"><span class="hint">支付宝，365 天</span></label>'
      + '<label class="field"><span>免费体验次数</span><input name="free_uses" type="number" min="0" max="30" value="' + esc(s.free_uses) + '"><span class="hint">按使用日计，同一天只算 1 次</span></label>'
      + '<label class="field"><span>特别款御守单价（元）</span><input name="amulet_price" type="number" step="0.01" min="0.01" value="' + (s.amulet_price_cents / 100).toFixed(2) + '"><span class="hint">节气款、生日款</span></label>'
      + '<label class="field"><span>中文名单价（元）</span><input name="name_price" type="number" step="0.01" min="0.01" value="' + (s.name_price_cents / 100).toFixed(2) + '"><span class="hint">支付宝单买一次（新加坡那份）；Gumroad 的价格在 Gumroad 后台和 GUMROAD_NAME_CENTS，真付费会员含一个</span></label>'
      + '<label class="field"><span>年度报告单价（元）</span><input name="report_price" type="number" step="0.01" min="0.01" value="' + (s.report_price_cents / 100).toFixed(2) + '"><span class="hint">支付宝单买一份；Gumroad 的价格在 Gumroad 后台和 GUMROAD_REPORT_CENTS，真付费年会员送一份</span></label>'
      + '<label class="field"><span>打分规则</span><select name="engine"><option value="v1"' + (s.engine === 'v1' ? ' selected' : '') + '>v1（现在线上用的）</option><option value="v2"' + (s.engine === 'v2' ? ' selected' : '') + '>v2（加大运流年、冲克分喜忌）</option></select><span class="hint">会改变所有人每天的分数。先在「规则对比」里看过、发起人点头后再切，最好在月初切</span></label>'
      + '<label class="field"><span>邀请奖励天数</span><input name="invite_days" type="number" min="0" max="60" value="' + esc(s.invite_days) + '"><span class="hint">邀请人和被邀请人各得的会员天数</span></label>'
      + '<label class="field"><span>每人每月邀请奖励上限</span><input name="invite_cap" type="number" min="0" max="100" value="' + esc(s.invite_cap) + '"><span class="hint">超过后被邀请人仍有奖励，邀请人没有</span></label>'
      + '<label class="field"><span>支付宝订单名称（月度）</span><input name="order_subject" maxlength="60" value="' + esc(s.order_subject) + '"><span class="hint">不要出现八字、算命等字样</span></label>'
      + '<label class="field"><span>支付宝订单名称（年度）</span><input name="year_order_subject" maxlength="60" value="' + esc(s.year_order_subject) + '"></label>'
      + '<label class="field full"><span>娱乐声明</span><textarea name="disclaimer" style="min-height:80px">' + esc(s.disclaimer) + '</textarea></label>'
      + '<label class="field full"><span>用户协议</span><textarea name="terms">' + esc(s.terms) + '</textarea></label>'
      + '<label class="field full"><span>隐私政策</span><textarea name="privacy">' + esc(s.privacy) + '</textarea></label>'
      + '<div class="err full" id="serr"></div></form>');
    $('#sf').onsubmit = function (e) {
      e.preventDefault(); var f = e.target;
      if (f.engine.value !== s.engine && !confirm('切换打分规则会改变所有人每天的分数和档位，确定现在切换吗？')) return;
      api('PUT', 'admin/settings', { price_cents: Math.round(parseFloat(f.price.value) * 100), year_price_cents: Math.round(parseFloat(f.year_price.value) * 100), free_uses: +f.free_uses.value, amulet_price_cents: Math.round(parseFloat(f.amulet_price.value) * 100), name_price_cents: Math.round(parseFloat(f.name_price.value) * 100), report_price_cents: Math.round(parseFloat(f.report_price.value) * 100), engine: f.engine.value, invite_days: +f.invite_days.value, invite_cap: +f.invite_cap.value, order_subject: f.order_subject.value, year_order_subject: f.year_order_subject.value, disclaimer: f.disclaimer.value, terms: f.terms.value, privacy: f.privacy.value })
        .then(function () { $('#serr').textContent = ''; toast('已保存'); }, function (er) { $('#serr').textContent = er.message; });
    };
  });
}

// ---------- 日志 ----------
// ---------- 规则对比 ----------
var LV = ['', '低调', '留神', '平稳', '顺利', '很顺'];
function pageCompare() {
  var now = new Date(), q = function (k, d) { return qparam(k) || d; };
  var form = '<form id="cf" class="cmpf"><label class="field"><span>用户名（填了就用他的出生信息）</span><input name="username" value="' + esc(q('username', '')) + '" placeholder="选填"></label>'
    + '<label class="field"><span>出生日期</span><input name="date" type="date" value="' + esc(q('date', '1990-10-19')) + '"></label>'
    + '<label class="field"><span>出生时间</span><input name="time" type="time" value="' + esc(q('time', '10:00')) + '"></label>'
    + '<label class="field"><span>性别</span><select name="gender"><option' + (q('gender', '女') === '女' ? ' selected' : '') + '>女</option><option' + (q('gender', '') === '男' ? ' selected' : '') + '>男</option></select></label>'
    + '<label class="field"><span>出生城市</span><input name="city" value="' + esc(q('city', '')) + '" placeholder="选填，如：广州"></label>'
    + '<label class="field"><span>月份</span><input name="month" type="month" value="' + esc(q('month', now.getFullYear() + '-' + pad(now.getMonth() + 1))) + '"></label>'
    + '<button class="btn primary">对比</button></form>';
  shell('<div class="bar2"><h1>规则对比</h1><span class="sub2">同一个生日、同一个月，看 v1 和 v2 每天的分数、档位和理由</span></div>' + form + '<div id="cmp"></div>');
  $('#cf').onsubmit = function (e) {
    e.preventDefault(); var f = e.target;
    location.hash = '#/compare?' + new URLSearchParams({ username: f.username.value, date: f.date.value, time: f.time.value, gender: f.gender.value, city: f.city.value, month: f.month.value }).toString();
  };
  if (!qparam('month')) return;
  var ym = qparam('month').split('-');
  $('#cmp').innerHTML = '<div class="sk" style="height:300px"></div>';
  api('GET', 'admin/compare?' + new URLSearchParams({ username: qparam('username'), date: qparam('date'), time: qparam('time'), gender: qparam('gender'), city: qparam('city'), y: ym[0], m: +ym[1] }).toString()).then(function (d) {
    var bar = function (arr) { var n = arr.reduce(function (a, b) { return a + b; }, 0) || 1; return '<span class="lvbar">' + arr.map(function (c, i) { return c ? '<i class="k' + (i + 1) + '" style="flex:' + c + '" title="' + LV[i + 1] + ' ' + c + ' 天">' + c + '</i>' : ''; }).join('') + '</span>'; };
    var pct = function (v) { return v == null ? '—' : Math.round(v * 100) + '%'; };
    var rows = d.days.map(function (x) {
      var diff = x.v2.k - x.v1.k;
      return '<tr' + (Math.abs(diff) >= 2 ? ' class="big"' : '') + '><td class="nw">' + ym[1].replace(/^0/, '') + '月' + x.d + '日<div class="sub2">' + esc(x.gz) + ' · ' + esc(x.ss) + '</div></td>'
        + '<td class="num">' + x.v1.score + '<div class="sub2">' + x.v1.p + '</div></td><td class="num">' + x.v2.score + '<div class="sub2">' + x.v2.p + '</div></td>'
        + '<td class="num">' + (diff ? (diff > 0 ? '↑' : '↓') + Math.abs(diff) + ' 档' : '<span class="sub2">—</span>') + '</td>'
        + '<td><details><summary class="sub2">v1 ' + x.v1.why.length + ' 条 · v2 ' + x.v2.why.length + ' 条</summary><div class="whycmp"><div><b>v1</b>' + x.v1.why.map(esc).join('<br>') + '</div><div><b>v2</b>' + x.v2.why.map(esc).join('<br>') + '</div></div></details></td></tr>';
    }).join('');
    $('#cmp').innerHTML = '<div class="kpis">' + kpi('对比对象', esc(d.who), d.pillars.join(' ') + (d.strong ? ' · 身强' : ' · 身弱'))
      + kpi('档位变了的天数', d.changed + ' / ' + d.days.length, '变了 2 档以上 ' + d.big + ' 天')
      + kpi('自评一致率 v1', pct(d.ratings.v1), '全部用户 ' + d.ratings.n + ' 次自评')
      + kpi('自评一致率 v2', pct(d.ratings.v2), '现在线上用 ' + d.current) + '</div>'
      + '<div class="charts"><div class="chart"><h3>本月档位分布 · v1</h3>' + bar(d.levels.v1) + '</div><div class="chart"><h3>本月档位分布 · v2</h3>' + bar(d.levels.v2) + '</div></div>'
      + '<div class="tbl"><table><tr><th>日期</th><th class="num">v1</th><th class="num">v2</th><th class="num">变化</th><th>理由</th></tr>' + rows + '</table></div>'
      + '<p class="sub2" style="margin:0">v2 的改动：大运、流年作为底色（合计约 ±10 分）；冲按被冲的本命地支是喜是忌决定加减；合、刑、害减半；贵人、文昌降到 +3 / +2；五档按分位数划分（约 10% / 20% / 35% / 25% / 10%）。自评一致率：用户打分（1–2 低、3 中、4–5 高）和系统档位（低调留神 / 平稳 / 顺利很顺）落在同一段的比例。</p>';
  }, function (er) { $('#cmp').innerHTML = '<p class="err">' + esc(er.message) + '</p>'; });
}

// 访客：按设备看谁来过。真实用户 = 不是脚本/无头浏览器、不是测试 IP、不是 @example.com 账号；12-08 之前的访问没记 IP，算旧数据
var WHY = { bot: '爬虫或脚本', scan: '伪装的扫描', emu: '模拟器', own: '自己人', ip: '测试 IP', review: '苹果审核', glance: '打开就走', old: '旧数据（当时没记 IP）' };
function bj(iso) { return new Date(iso).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }); }
function pageVisitors() {
  var days = +qparam('days') || 30, show = qparam('show') || 'real';
  shell('<h1>访客</h1><div class="sk" style="height:300px"></div>');
  api('GET', 'admin/visitors?days=' + days).then(function (d) {
    var s = d.summary, max = Math.max.apply(null, [1].concat(d.daily.map(function (x) { return x.real + x.glance + x.test + x.old; })));
    var link = function (k, v, label, cur) { return '<a class="btn sm ' + (String(cur) === String(v) ? 'primary' : 'ghost') + '" href="#/visitors?days=' + (k === 'days' ? v : days) + '&show=' + (k === 'show' ? v : show) + '">' + label + '</a>'; };
    var bars = d.daily.map(function (x) {
      var w = function (n) { return (n / max * 100).toFixed(1) + '%'; };
      return '<div class="vrow"><span>' + x.day.slice(5) + '</span><span class="vbar"><i class="r" style="width:' + w(x.real) + '"></i><i class="g" style="width:' + w(x.glance) + '"></i><i class="t" style="width:' + w(x.test) + '"></i><i class="o" style="width:' + w(x.old) + '"></i></span><b>' + x.real + '</b><small>' + (x.glance ? '打开就走 ' + x.glance + ' · ' : '') + '排除 ' + x.test + (x.old ? ' · 旧 ' + x.old : '') + '</small></div>';
    }).join('');
    var list = d.list.filter(function (v) { return show === 'all' || v.kind === show; });
    var own = function (v) { var id = d.ownIds.indexOf(v.id) >= 0 ? v.id : v.user || v.id, on = d.ownIds.indexOf(id) >= 0; if (v.why === 'own' && !on) return esc(v.user || ''); return (v.user ? esc(v.user) + '<br>' : '') + '<button class="btn sm ghost" data-own="' + esc(id) + '" data-on="' + (on ? 0 : 1) + '">' + (on ? '不是自己人' : '是自己人') + '</button>'; };
    var rows = list.map(function (v) {
      var tags = [v.reveal && '揭晓', v.today && '看今天', v.share && '分享', v.signup && '注册'].filter(Boolean).map(function (x) { return '<span class="tag2">' + x + '</span>'; }).join(' ');
      var kind = v.kind === 'real' ? '<span class="tag2 ok">在用</span>' : '<span class="tag2 ' + (v.kind === 'test' ? 'warn' : '') + '">' + WHY[v.why] + '</span>';
      var ipCell = v.ip ? esc(v.ip) + ' <button class="btn sm ghost" data-tip="' + esc(v.ip) + '" data-test="' + (d.testIps.indexOf(v.ip) < 0 ? 1 : 0) + '">' + (d.testIps.indexOf(v.ip) < 0 ? '记为测试' : '取消测试') + '</button>' : '<span class="muted">—</span>';
      var src = esc(v.channel) + (v.content ? '<br><small class="muted">' + esc(v.content) + '</small>' : '') + (v.ref && v.channel !== v.ref ? '<br><small class="muted">从 ' + esc(v.ref) + '</small>' : '');
      return '<tr><td>' + bj(v.last) + (v.first.slice(0, 10) !== v.last.slice(0, 10) ? '<br><small class="muted">首次 ' + bj(v.first) + '</small>' : '') + '</td><td>' + kind + '</td><td>' + src + '</td><td>' + esc(v.device || '—') + '</td><td>' + ipCell + '</td><td>' + own(v) + '</td><td>' + v.days + ' 天 · ' + v.events + ' 次</td><td>' + tags + '</td></tr>';
    }).join('');
    shell('<div class="bar2"><h1>访客</h1><span class="sub2">按设备算 · 近 ' + days + ' 天 · 北京时间</span></div>'
      + '<div class="kpis">' + kpi('在用的人', s.people, '共 ' + s.real + ' 台设备') + kpi('近 7 天在用', s.week) + kpi('看了自己的画像', s.reveal) + kpi('看了今天', s.today) + kpi('分享过', s.share) + kpi('注册', s.signup) + kpi('隔天又来', s.returning) + '</div>'
      + '<p class="muted" style="margin:6px 0 14px">在用 = 点过东西，或看过两个以上页面。同一个账号、同一网络里没登录的几台设备算一个人。没算进去的：打开就走 ' + s.glance + ' 台' + Object.keys(s.why).map(function (k) { return '、' + WHY[k] + ' ' + s.why[k] + ' 台'; }).join('') + (s.old ? '、旧数据 ' + s.old + ' 台（12-08 之前没记 IP，分不出来）' : '') + '。</p>'
      + '<div class="chart"><h3>每天的访客（设备数）</h3><div class="vlegend"><i class="r"></i>在用 <i class="g"></i>打开就走 <i class="t"></i>排除 <i class="o"></i>旧数据</div>' + (bars || '<p class="muted">暂无</p>') + '</div>'
      + '<div class="tbl" style="margin-top:16px"><table><thead><tr><th>来源</th><th>在用</th><th>打开就走</th><th>看了画像</th><th>看了今天</th><th>分享</th><th>注册</th><th>隔天又来</th><th>具体内容</th></tr></thead><tbody>'
      + (d.channels.map(function (c) { var ct = Object.keys(c.contents).sort(function (a, b) { return c.contents[b] - c.contents[a]; }).slice(0, 6).map(function (k) { return esc(k) + ' ' + c.contents[k]; }).join('、'); return '<tr><td><b>' + esc(c.channel) + '</b></td><td>' + c.real + '</td><td>' + c.glance + '</td><td>' + c.reveal + '</td><td>' + c.today + '</td><td>' + c.share + '</td><td>' + c.signup + '</td><td>' + c.returning + '</td><td><small>' + ct + '</small></td></tr>'; }).join('') || '<tr><td colspan="9" class="muted">还没有访客</td></tr>') + '</tbody></table></div>'
      + '<p class="muted" style="margin:6px 0 0">来源 = 链接里的 utm_source（没有就看从哪个网站点过来的，都没有算「直接打开」）；具体内容 = utm_content（比如哪张图）。</p>'
      + '<div class="btnrow" style="margin:16px 0 8px">' + link('show', 'real', '在用', show) + link('show', 'glance', '打开就走', show) + link('show', 'test', '排除的', show) + link('show', 'old', '旧数据', show) + link('show', 'all', '全部', show) + '<span style="width:12px"></span>' + link('days', 7, '7 天', days) + link('days', 30, '30 天', days) + link('days', 90, '90 天', days) + '</div>'
      + '<div class="tbl"><table><thead><tr><th>最近来访</th><th>类型</th><th>来源</th><th>设备</th><th>IP</th><th>账号</th><th>来了几天</th><th>做过</th></tr></thead><tbody>' + (rows || '<tr><td colspan="8" class="muted">暂无</td></tr>') + '</tbody></table></div>'
      + '<p class="muted" style="margin-top:10px">测试 IP：' + (d.testIps.map(esc).join('、') || '无') + '。IP 和设备信息只留 90 天。</p>');
  });
}

// ---------- 投放 ----------
var AD_PAGES = [['/', '首页'], ['/chinese-zodiac-2027', '2027 生肖'], ['/signs', '60 日柱'], ['/day-masters', '十天干']];
function usd(v) { return '$' + v.toFixed(2); }
function per(cost, n) { return n && cost ? usd(cost / n) : '—'; }
function roas(x) { return x.cost ? (x.revenue / x.cost).toFixed(2) : '—'; }
function was(now, before, f, word) { return '<span class="nw">' + word + ' ' + f(before) + '</span>'; }
function adKpis(d) {
  var t = d.total, p = d.prev, w = d.days === 1 ? '昨天' : '上期', n = function (v) { return v; };
  if (!d.hasAds && !t.cost && !p.cost) return '<div class="kpis">' + kpi('到站', t.arrivals, was(0, p.arrivals, n, w) + (t.glance ? ' · 打开就走 ' + t.glance : '')) + kpi('激活', t.activated, was(0, p.activated, n, w)) + kpi('注册', t.signups, was(0, p.signups, n, w)) + kpi('新付费', t.buyers, was(0, p.buyers, n, w) + ' · 收入 ' + usd(t.revenue)) + '</div>';
  return '<div class="kpis">' + kpi('花费', usd(t.cost), was(t.cost, p.cost, usd, w)) + kpi('到站', t.arrivals, was(0, p.arrivals, n, w) + (t.glance ? ' · 打开就走 ' + t.glance : '')) + kpi('激活', t.activated, was(0, p.activated, n, w) + ' · 每个 ' + per(t.cost, t.activated)) + kpi('注册', t.signups, was(0, p.signups, n, w))
    + kpi('单个注册成本', per(t.cost, t.signups), w + ' ' + per(p.cost, p.signups)) + kpi('新付费', t.buyers, was(0, p.buyers, n, w)) + kpi('收入', usd(t.revenue), was(0, p.revenue, usd, w)) + kpi('回报率', roas(t), '收入 ÷ 花费 · ' + w + ' ' + roas(p)) + '</div>';
}
function adDays(cur, fn) { return [[1, '今天'], [7, '7 天'], [30, '30 天']].map(function (x) { return '<a class="btn sm ' + (cur === x[0] ? 'primary' : 'ghost') + '" ' + fn(x[0]) + '>' + x[1] + '</a>'; }).join(''); }
function loadAdStrip(days) {
  api('GET', 'admin/ads?days=' + days).then(function (d) {
    var el = $('#adstrip'); if (!el) return;
    el.innerHTML = '<div class="bar2"><div class="grp" style="margin-right:auto">视频和推广带来的</div>' + adDays(days, function (n) { return 'href="#/overview" data-adstrip="' + n + '"'; }) + '<a class="btn sm ghost" href="#/ads">看明细</a></div>' + adKpis(d) + adAlerts(d);
  }, function (e) { var el = $('#adstrip'); if (el) el.innerHTML = '<p class="err">视频数据没读出来：' + esc(e.message) + '</p>'; });
}
function adAlerts(d) { return d.alerts.length ? '<ul class="adalert">' + d.alerts.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : ''; }
function adCells(x) {
  return '<td class="num">' + usd(x.cost) + '</td><td class="num">' + x.clicks + '</td><td class="num">' + x.arrivals + (x.glance ? '<div class="sub2">走了 ' + x.glance + '</div>' : '') + '</td><td class="num">' + x.activated + '</td><td class="num">' + x.signups + '</td><td class="num">' + per(x.cost, x.signups) + '</td><td class="num">' + x.buyers + '</td><td class="num">' + usd(x.revenue) + '</td><td class="num">' + roas(x) + '</td>';
}
function num0(v) { return v == null ? '<span class="sub2">—</span>' : v.toLocaleString('en-US'); }
var adVideos = [];
var TRAFFIC = { 'For You': '推荐', 'Personal Profile': '个人主页', Search: '搜索', Following: '关注', Follow: '关注', Sound: '音乐', Music: '音乐', Others: '其他', Other: '其他', 'Direct Message': '私信', Hashtag: '话题' }, GENDER = { female_vv: '女性', male_vv: '男性', other_vv: '其他' };
var regionName = (function () { var n; try { n = new Intl.DisplayNames(['zh-CN'], { type: 'region' }); } catch (e) {} return function (k) { try { return n && /^[A-Z]{2}$/.test(k) ? n.of(k) : /^others?$/i.test(k) ? '其他' : k; } catch (e) { return k; } }; })();
function p1(v) { return v == null ? '—' : v > 0 && v < 0.001 ? '<0.1%' : (v * 100).toFixed(1).replace('.0', '') + '%'; }
function shares(title, rows, name) {
  return '<div class="chart"><h3>' + title + '</h3>' + (rows && rows.length ? '<div class="funnel">' + rows.filter(function (x) { return x[1] > 0; }).sort(function (a, b) { var o = function (x) { return /^others?(_vv)?$/i.test(x[0]) ? 1 : 0; }; return title === '年龄' ? 0 : o(a) - o(b) || b[1] - a[1]; }).slice(0, 12).map(function (x) { return '<div class="fr"><span>' + esc(name ? name(x[0]) : x[0]) + '</span><span class="fbar2"><i style="width:' + Math.min(100, x[1] * 100).toFixed(1) + '%"></i></span><b>' + p1(x[1]) + '</b><small></small></div>'; }).join('') + '</div>' : '<p class="sub2">平台还没给出数据</p>') + '</div>';
}
function lineChart(title, pts, label, fmt, top) {
  if (!pts || pts.length < 2) return '<div class="chart"><h3>' + title + '</h3><p class="sub2">平台还没给出数据</p></div>';
  var W = 560, H = 150, L = 38, B = 18, max = top || Math.max.apply(null, [1].concat(pts.map(function (p) { return p[1]; }))), x = function (i) { return L + i / (pts.length - 1) * (W - L - 8); }, y = function (v) { return (H - B) * (1 - Math.min(v, max) / max) + 4; };
  var line = pts.map(function (p, i) { return (i ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(p[1]).toFixed(1); }).join(''), step = Math.max(1, Math.ceil(pts.length / 6)), h = '';
  [0, 0.5, 1].forEach(function (f) { h += '<line x1="' + L + '" x2="' + W + '" y1="' + y(max * f) + '" y2="' + y(max * f) + '" stroke="var(--line)"/><text class="ax" x="' + (L - 6) + '" y="' + (y(max * f) + 3) + '" text-anchor="end">' + fmt(max * f) + '</text>'; });
  pts.forEach(function (p, i) { if (i % step === 0) h += '<text class="ax" x="' + x(i) + '" y="' + (H + 2) + '" text-anchor="' + (i ? 'middle' : 'start') + '">' + label(p[0], i) + '</text>'; h += '<circle cx="' + x(i) + '" cy="' + y(p[1]) + '" r="' + (pts.length > 30 ? 5 : 3) + '" fill="' + (pts.length > 30 ? 'transparent' : 'var(--accent)') + '"><title>' + label(p[0], i) + '：' + fmt(p[1]) + '</title></circle>'; });
  return '<div class="chart"><h3>' + title + '</h3><svg viewBox="0 0 ' + W + ' ' + (H + 6) + '" role="img" aria-label="' + esc(title) + '"><path d="' + line + '" fill="none" stroke="var(--accent)" stroke-width="2"/>' + h + '</svg></div>';
}
function mmss(s) { s = Math.round(s); return Math.floor(s / 60) + ':' + pad(s % 60); }
function videoDetail(v) {
  var d = v.detail, link = '<a href="' + esc(v.url) + '" target="_blank" rel="noopener noreferrer">在平台上看 ↗</a>';
  if (!d) return '<p class="sub2">还没读到这条的明细。' + link + '</p>';
  var one = d.retention.filter(function (p) { return p[0] === 3; })[0], hour = d.trend.unit === 1;
  return '<p class="sub2 vdesc">' + esc(d.desc) + ' ' + link + '</p><div class="kpis">' + kpi('平均观看', d.avg == null ? '—' : d.avg.toFixed(1) + ' 秒', d.sec ? '视频长 ' + mmss(d.sec) : '') + kpi('看完整条', p1(d.finish), one ? '第 3 秒还剩 ' + p1(one[1]) : '') + kpi('观众数', num0(d.viewers), d.fresh == null ? '' : '新观众 ' + p1(d.fresh)) + kpi('新增粉丝', num0(d.fans), '收藏 ' + (d.saves || 0) + ' · 分享 ' + (v.shares || 0)) + '</div>'
    + '<div class="charts">' + lineChart(hour ? '发布后每小时播放' : '发布后每天播放', d.trend.list, function (t, i) { return hour ? i + 'h' : bj(t * 1000).slice(0, 5); }, function (n) { return Math.round(n); }) + lineChart('观众留存（还在看的比例）', d.retention, function (t) { return mmss(t); }, function (n) { return Math.round(n * 100) + '%'; }, 1)
    + shares('流量来源', d.traffic, function (k) { return TRAFFIC[k] || k; }) + shares('国家和地区', d.countries, regionName) + shares('年龄', d.age) + shares('性别', d.gender, function (k) { return GENDER[k] || k; }) + '</div>';
}
// 全部视频合起来：按播放量加权，只算平台给了这一项的视频
function audience(list) {
  var mix = function (k) { var w = 0, m = {}; list.forEach(function (v) { var r = v.detail && v.detail[k]; if (!r || !r.length || !v.views) return; w += v.views; r.forEach(function (x) { m[x[0]] = (m[x[0]] || 0) + x[1] * v.views; }); }); return Object.keys(m).map(function (x) { return [x, m[x] / w]; }); };
  if (!list.some(function (v) { return v.detail; })) return '';
  return '<div class="grp">谁在看、从哪来（' + list.filter(function (v) { return v.detail && v.detail.countries.length; }).length + ' 条有观众数据的视频，按播放量合计）</div><div class="charts">' + shares('国家和地区', mix('countries'), regionName) + shares('流量来源', mix('traffic'), function (k) { return TRAFFIC[k] || k; }) + shares('年龄', mix('age')) + shares('性别', mix('gender'), function (k) { return GENDER[k] || k; }) + '</div>';
}
function videoTable(d, plat) {
  adVideos = d.videos.filter(function (v) { return !plat || v.platform === plat; });
  return '<div class="grp">每条视频的累计效果</div><div class="tbl vids"><table><thead><tr><th>视频</th><th>发布</th><th class="num">播放</th><th class="num">点赞</th><th class="num">评论</th><th class="num">看完率</th><th class="num">到站</th><th class="num">激活</th><th class="num">注册</th><th class="num">每千次播放注册</th><th class="num">付费</th></tr></thead><tbody>'
    + (adVideos.map(function (v, i) {
      return '<tr><td><button class="adopen" data-vopen="' + i + '" aria-expanded="false"><b>' + esc(v.title) + '</b></button><div class="sub2">' + d.platforms[v.platform] + (v.stats_at ? ' · 更新于 ' + bj(v.stats_at) : ' · 还没填播放数据') + '</div></td><td class="nw">' + bj(v.posted_at) + '</td><td class="num">' + num0(v.views) + '</td><td class="num">' + num0(v.likes) + '</td><td class="num">' + num0(v.comments) + '</td><td class="num">' + p1(v.detail && v.detail.finish) + '</td><td class="num">' + v.arrivals + '</td><td class="num">' + v.activated + '</td><td class="num"><b>' + v.signups + '</b>' + (v.est ? '<div class="sub2">估算 ' + v.est + '</div>' : '') + '</td><td class="num">' + (v.views ? (v.signups / v.views * 1000).toFixed(2) : '—') + '</td><td class="num">' + v.buyers + (v.revenue ? '<div class="sub2">' + usd(v.revenue) + '</div>' : '') + '</td></tr><tr class="vdetail" data-vsub="' + i + '" hidden><td colspan="11"></td></tr>';
    }).join('') || '<tr><td colspan="11" class="sub2" style="text-align:center;padding:26px">点「加视频」，贴上视频链接就开始统计</td></tr>') + '</tbody></table></div>'
    + '<p class="sub2" style="margin:0">「专用链接」进来的注册能准确对到视频；「主页链接」进来的算给当时最新发布的一条，标为估算。老视频突然又火时，估算会偏到新视频上。点视频名字看观看、流量和观众明细；平台的数字口径不完全一致，观众数有时会比播放数大。</p>' + audience(adVideos);
}
function copyDialog(title, desc, url) { dialog(title, desc, [{ name: 'url', label: '链接', type: 'textarea', value: url }], '复制').then(function (r) { if (r) navigator.clipboard.writeText(r.url).then(function () { toast('已复制'); }, function () { toast('复制失败，请手动复制'); }); }); }
function pageAds() {
  var days = +qparam('days') || 30, plat = qparam('platform');
  shell('<h1>视频</h1><div class="sk" style="height:300px"></div>');
  api('GET', 'admin/ads?days=' + days + '&platform=' + plat).then(function (d) {
    var P = d.platforms, s = d.sync || {}, href = function (n, p) { return 'href="#/ads?days=' + n + '&platform=' + p + '"'; };
    var heads = '<th class="num">花费</th><th class="num">点击</th><th class="num">到站</th><th class="num">激活</th><th class="num">注册</th><th class="num">注册成本</th><th class="num">新付费</th><th class="num">收入</th><th class="num">回报率</th>';
    var rows = d.campaigns.map(function (c, i) {
      return '<tr><td><button class="adopen" data-adopen="' + i + '" aria-expanded="false"><b>' + esc(c.name) + '</b></button><div class="sub2">' + P[c.platform] + ' · ' + c.ads.length + ' 条素材</div></td>' + adCells(c) + '</tr>'
        + c.ads.map(function (a) { return '<tr class="adsub" data-adsub="' + i + '" hidden><td>' + esc(a.name) + '</td>' + adCells(a) + '</tr>'; }).join('');
    }).join('');
    var people = d.creators.map(function (c) { return '<tr><td><b>' + esc(c.handle) + '</b><div class="sub2">' + P[c.platform] + '</div></td><td class="nw">' + (c.sentOn || '—') + '</td>' + '<td class="num">' + usd(c.cost) + '</td><td class="num">' + c.arrivals + '</td><td class="num">' + c.activated + '</td><td class="num">' + c.signups + '</td><td class="num">' + per(c.cost, c.signups) + '</td><td class="num">' + usd(c.revenue) + '</td></tr>'; }).join('');
    var sync = s.configured ? 'TikTok 花费每 6 小时自动同步' + (s.okAt ? '，上次 ' + bj(s.okAt) : '，还没成功过') : 'TikTok 广告账户还没接上，花费先用导入';
    shell('<div class="bar2"><h1>视频</h1><span class="sub2">' + d.from + ' 到 ' + d.to + ' · ' + esc(d.tz) + '</span></div>'
      + '<div class="btnrow">' + adDays(days, function (n) { return href(n, plat); }) + '<span style="width:12px"></span>' + [['', '全部']].concat(Object.keys(P).map(function (k) { return [k, P[k]]; })).map(function (x) { return '<a class="btn sm ' + (plat === x[0] ? 'primary' : 'ghost') + '" ' + href(days, x[0]) + '>' + x[1] + '</a>'; }).join('')
      + '<span style="flex:1"></span>' + (s.configured ? '<button class="btn sm ghost" data-ad="sync">立即同步</button>' : '') + '<button class="btn sm ghost" data-ad="bio">主页链接</button><button class="btn sm primary" data-ad="video">加视频</button></div>'
      + adAlerts(d) + adKpis(d) + videoTable(d, plat)
      + (d.small ? '<p class="sub2" style="margin:0">这段时间注册不到 10 个，样本太少，先别急着下结论。</p>' : '')
      + (days > 1 ? '<div class="charts">' + (d.hasAds ? barChart('每日花费（美元）', d.daily, 'cost', function (v) { return v.toFixed(v % 1 ? 2 : 0); }) : barChart('每日到站', d.daily, 'arrivals', function (v) { return Math.round(v); })) + barChart('每日注册', d.daily, 'signups', function (v) { return Math.round(v); }) + '</div>' : '')
      + '<details class="adbox"' + (d.hasAds || d.creators.length ? ' open' : '') + '><summary>达人合作和付费广告</summary><p class="sub2">' + sync + '</p><div class="btnrow"><button class="btn sm ghost" data-ad="csv">导入 CSV</button><button class="btn sm ghost" data-ad="spend">手动记花费</button><button class="btn sm ghost" data-ad="set">设置</button><button class="btn sm ghost" data-ad="link">广告或达人链接</button></div><div class="tbl"><table><thead><tr><th>计划</th>' + heads + '</tr></thead><tbody>' + (rows || '<tr><td colspan="10" class="sub2" style="text-align:center;padding:26px">这段时间没有广告数据</td></tr>') + '</tbody></table></div>'
      + '<div class="bar2"><div class="grp" style="margin-right:auto">达人和其他内容</div><button class="btn sm ghost" data-ad="creators">加达人</button></div><div class="tbl"><table><thead><tr><th>达人或内容</th><th>发信日期</th><th class="num">合作费</th><th class="num">到站</th><th class="num">激活</th><th class="num">注册</th><th class="num">注册成本</th><th class="num">收入</th></tr></thead><tbody>' + (people || '<tr><td colspan="8" class="sub2" style="text-align:center;padding:26px">还没有达人</td></tr>') + '</tbody></table></div>'
      + '</details>'
      + '<p class="sub2" style="margin:0">到站 = 从视频点进网站的设备，不含爬虫和自己人；激活 = 揭晓了自己的日柱；注册算给之前 30 天内最后一次带来源的点击。' + (d.hasAds ? '点击是平台报的，人民币按 1 元 = $' + d.fx + ' 折算。' : '') + '从 App Store 装 App 的人追踪不到来源。</p>');
  }, function (e) { shell('<h1>视频</h1><p class="err">' + esc(e.message) + '</p>'); });
}
function adPlatField() { return { name: 'platform', label: '平台', options: [['tiktok', 'TikTok'], ['xhs', '小红书']], value: qparam('platform') || 'tiktok' }; }
var AD_CUR = { name: 'currency', label: '币种', options: [['USD', '美元'], ['CNY', '人民币']] };
function adSaved(p, msg) { return p.then(function (r) { toast(typeof msg === 'function' ? msg(r) : msg); route(); }, function (e) { toast(e.message); }); }
var adActions = {
  bio: function () {
    dialog('主页链接', '放到账号主页的网站链接里，放一次就行，不用每条视频都换。', [adPlatField(), { name: 'page', label: '打开哪一页', options: AD_PAGES }], '生成').then(function (o) { if (o) copyDialog('主页链接好了', '换上以后，从主页点进来的人会算给当时最新的视频。', location.origin + o.page + '?utm_source=' + o.platform + '&utm_medium=bio'); });
  },
  video: function (v) {
    dialog(v ? '更新数据' : '加视频', v ? '填平台上现在的累计数，空着的不改。' : '贴视频的完整链接，发布时间会自动认出来。播放数据可以以后再填。', (v ? [] : [{ name: 'url', label: '视频链接', placeholder: 'https://www.tiktok.com/@用户名/video/…' }]).concat([{ name: 'title', label: '名字', value: v ? v.title : '', placeholder: '比如：2027 属羊' }, { name: 'views', label: '播放' }, { name: 'likes', label: '点赞' }, { name: 'comments', label: '评论' }, { name: 'shares', label: '分享' }]), '保存').then(function (o) { if (!o) return; if (v) o.url = v.url; adSaved(api('POST', 'admin/ads/video', o), '已保存'); });
  },
  vlink: function (v) { copyDialog('这条视频的专用链接', '私信回复、简介里单独推这条视频时用，能准确对到它。', location.origin + '/?utm_source=' + v.platform + '&utm_medium=video&utm_content=' + v.id); },
  vdel: function (v) { dialog('移除「' + v.title + '」', '只从这个列表里拿掉，访问和注册记录都还在。', [], '移除').then(function (o) { if (o) adSaved(api('POST', 'admin/ads/video/remove', { platform: v.platform, id: v.id }), '已移除'); }); },
  sync: function () { toast('正在同步'); adSaved(api('POST', 'admin/ads/sync', {}), function (r) { return r.error ? '同步失败：' + r.error : '已同步 ' + r.rows + ' 行'; }); },
  csv: function () {
    dialog('导入花费', '在平台后台按天导出报表（CSV），要有日期和花费，最好带计划编号和广告编号。表里有的日子会整天替换。', [adPlatField(), AD_CUR, { name: 'file', label: 'CSV 文件', type: 'file' }], '导入').then(function (o) {
      if (!o) return; if (!o.file || !o.file.size) { toast('先选一个文件'); return; }
      if (o.file.size > 3e6) { toast('文件太大，请少选几天再导出'); return; }
      o.file.arrayBuffer().then(function (b) { var text; try { text = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (e) { text = new TextDecoder('gb18030').decode(b); }
        return adSaved(api('POST', 'admin/ads/csv', { platform: o.platform, currency: o.currency, text: text }), function (r) { return '已导入 ' + r.rows + ' 行，' + r.from + ' 到 ' + r.to; }); });
    });
  },
  spend: function () {
    dialog('手动记花费', '同一天、同一个计划或达人再记一次会覆盖。', [adPlatField(), { name: 'kind', label: '类型', options: [['ads', '广告'], ['creator', '达人合作费']] }, { name: 'day', label: '日期', type: 'date' }, { name: 'campaign', label: '计划名称或编号（广告必填）' }, { name: 'ad', label: '素材，或达人用户名' }, { name: 'cost', label: '花费', placeholder: '25.50' }, AD_CUR], '保存').then(function (o) { if (o) adSaved(api('POST', 'admin/ads/spend', o), '已保存'); });
  },
  creators: function () { dialog('加达人', '一行一个：用户名, 发信日期（可以不写）', [adPlatField(), { name: 'text', label: '名单', type: 'textarea', placeholder: 'linydeetarot, 2026-12-12' }], '添加').then(function (o) { if (o) adSaved(api('POST', 'admin/ads/creators', o), function (r) { return '已添加 ' + r.n + ' 个'; }); }); },
  set: function () { api('GET', 'admin/ads?days=1').then(function (d) { dialog('投放设置', '接上 TikTok 后，时区跟着广告账户走。', [{ name: 'cap', label: '一个计划花到多少美元还没人注册就提醒（0 不提醒）', value: String(d.cap) }, { name: 'fx', label: '1 元人民币折多少美元', value: d.fx }, { name: 'tz', label: '按哪个时区切天', value: d.tz }], '保存').then(function (o) { if (o) adSaved(api('POST', 'admin/ads/settings', o), '已保存'); }); }); },
  link: function () {
    dialog('生成链接', 'TikTok 广告的计划、广告组和素材编号由平台自动填，不用写。', [adPlatField(), { name: 'kind', label: '用在哪', options: [['ads', '广告'], ['creator', '达人或自然内容']] }, { name: 'page', label: '打开哪一页', options: AD_PAGES }, { name: 'campaign', label: '计划名称（小红书广告填，英文或数字）' }, { name: 'ad', label: '素材名称，或达人用户名（英文或数字）' }], '生成').then(function (o) {
      if (!o) return;
      var auto = o.platform === 'tiktok' && o.kind === 'ads', c = (o.campaign || '').trim(), a = (o.ad || '').trim().replace(/^@/, '');
      if (!auto && (!a || /[^A-Za-z0-9_.-]/.test(a + c) || Math.max(a.length, c.length) > 40)) { toast('名称只能用英文、数字、点、横线，最多 40 个字符'); return; }
      if (!auto && o.kind === 'ads' && !c) { toast('写一下计划名称'); return; }
      var q = 'utm_source=' + o.platform + (o.kind === 'ads' ? '&utm_medium=paid' : '&utm_medium=creator') + (auto ? '&utm_campaign=__CAMPAIGN_ID__&utm_term=__AID__&utm_content=__CID__' : (c ? '&utm_campaign=' + c : '') + '&utm_content=' + a);
      dialog('链接好了', auto ? '整条贴到 TikTok 广告的落地页网址里，双下划线的部分别改。' : '每个达人或素材用自己的链接。', [{ name: 'url', label: '链接', type: 'textarea', value: location.origin + o.page + '?' + q }], '复制').then(function (r) { if (r) navigator.clipboard.writeText(r.url).then(function () { toast('已复制'); }, function () { toast('复制失败，请手动复制'); }); });
    });
  },
};
document.addEventListener('click', function (e) {
  var t = e.target.closest ? e.target : null; if (!t) return;
  var b = t.closest('[data-ad]'); if (b) { adActions[b.dataset.ad](b.dataset.i == null ? undefined : adVideos[+b.dataset.i]); return; }
  b = t.closest('[data-adstrip]'); if (b) { e.preventDefault(); loadAdStrip(+b.dataset.adstrip); return; }
  b = t.closest('[data-vopen]'); if (b) { var open = b.getAttribute('aria-expanded') !== 'true', sub = $('[data-vsub="' + b.dataset.vopen + '"]'); b.setAttribute('aria-expanded', open); if (open) sub.firstChild.innerHTML = '<div class="vbox"><div class="btnrow">' + [['vlink', '专用链接'], ['video', '手动改数据'], ['vdel', '移除']].map(function (x) { return '<button class="btn sm ghost" data-ad="' + x[0] + '" data-i="' + b.dataset.vopen + '">' + x[1] + '</button>'; }).join('') + '</div>' + videoDetail(adVideos[+b.dataset.vopen]) + '</div>'; sub.hidden = !open; return; }
  b = t.closest('[data-adopen]'); if (b) { var on = b.getAttribute('aria-expanded') !== 'true'; b.setAttribute('aria-expanded', on); document.querySelectorAll('[data-adsub="' + b.dataset.adopen + '"]').forEach(function (r) { r.hidden = !on; }); }
});

function pageLogs() {
  shell('<h1>操作日志</h1><div class="sk" style="height:300px"></div>');
  api('GET', 'admin/logs').then(function (d) {
    shell('<h1>操作日志</h1><div class="tbl"><table><tr><th>时间</th><th>操作</th><th>对象</th><th>内容</th><th>原因</th></tr>' + (d.list.map(function (l) { return '<tr><td class="nw">' + dt(l.created_at) + '</td><td class="nw"><b>' + esc(l.action) + '</b></td><td>' + esc(l.target) + '</td><td>' + esc(l.detail) + '</td><td>' + esc(l.reason) + '</td></tr>'; }).join('') || '<tr><td colspan="5" class="sub2" style="text-align:center;padding:30px">还没有操作记录</td></tr>') + '</table></div>');
  });
}

function route() {
  api('GET', 'admin/me').then(function () {
    ({ overview: pageOverview, ads: pageAds, visitors: pageVisitors, users: pageUsers, orders: pageOrders, feedback: pageFeedback, compare: pageCompare, settings: pageSettings, logs: pageLogs })[tab()]();
  }, function () {});
}
window.addEventListener('hashchange', route);

document.addEventListener('click', function (e) {
  var b = e.target.closest && e.target.closest('[data-tip]'); if (!b) return;
  api('POST', 'admin/visitors/test-ip', { ip: b.dataset.tip, test: b.dataset.test === '1' }).then(route);
});
document.addEventListener('click', function (e) {
  var b = e.target.closest && e.target.closest('[data-own]'); if (!b) return;
  api('POST', 'admin/visitors/own', { id: b.dataset.own, own: b.dataset.on === '1' }).then(route);
});

document.addEventListener('submit', function (e) {
  if (e.target.id === 'uq') { e.preventDefault(); location.hash = '#/users?q=' + encodeURIComponent(e.target.q.value.trim()); }
  if (e.target.id === 'oq') { e.preventDefault(); location.hash = '#/orders?status=' + ($('#ost').value) + '&q=' + encodeURIComponent(e.target.q.value.trim()); }
});
document.addEventListener('change', function (e) {
  if (e.target.id === 'ost') location.hash = '#/orders?status=' + e.target.value;
  if (e.target.id === 'fst' || e.target.id === 'fty') location.hash = '#/feedback?status=' + $('#fst').value + '&type=' + encodeURIComponent($('#fty').value);
});
document.addEventListener('click', function (e) {
  var el;
  if ((el = e.target.closest('#adLogout'))) { e.preventDefault(); api('POST', 'admin/logout', {}).then(renderLogin); return; }
  if ((el = e.target.closest('[data-reset]'))) {
    dialog('重置「' + el.dataset.name + '」的密码', '会生成一个随机新密码，并让这个用户所有设备退出登录。', [], '重置').then(function (ok) {
      if (!ok) return;
      api('POST', 'admin/users/' + el.dataset.reset + '/reset-password', {}).then(function (d) {
        var bg = document.createElement('div'); bg.className = 'dlg-bg';
        bg.innerHTML = '<div class="dlg"><h2>新密码</h2><p>只显示这一次，请通过用户留下的联系方式告诉 TA，并提醒登录后在「我的资料」里改密码。</p><div class="pwbox">' + esc(d.password) + '</div><div class="row"><button class="btn ghost" data-copy>复制</button><button class="btn primary" data-x>完成</button></div></div>';
        $('#layer').appendChild(bg);
        $('[data-copy]', bg).onclick = function () { navigator.clipboard && navigator.clipboard.writeText(d.password).then(function () { toast('已复制'); }); };
        $('[data-x]', bg).onclick = function () { bg.remove(); };
      }, function (er) { toast(er.message); });
    });
    return;
  }
  if ((el = e.target.closest('[data-days]'))) {
    dialog('调整「' + el.dataset.name + '」的会员天数', '正数增加、负数扣减；未开通或已到期的从现在算起。', [{ name: 'days', label: '天数', type: 'number', placeholder: '如 7 或 -30' }, { name: 'reason', label: '原因（必填，记入操作日志）', placeholder: '如：付款成功但未到账，补开通' }], '确定').then(function (v) {
      if (!v) return;
      api('POST', 'admin/users/' + el.dataset.days + '/adjust-days', { days: +v.days, reason: v.reason }).then(function (d) { toast('已调整，会员至 ' + day(d.memberUntil)); route(); }, function (er) { toast(er.message); });
    });
    return;
  }
  if ((el = e.target.closest('[data-status]'))) {
    var dis = el.dataset.status === 'disabled';
    dialog((dis ? '停用' : '启用') + '「' + el.dataset.name + '」', dis ? '停用后该用户会立即退出，且无法登录。' : '', [{ name: 'reason', label: '原因', placeholder: '选填' }], dis ? '停用' : '启用').then(function (v) {
      if (!v) return;
      api('POST', 'admin/users/' + el.dataset.uid + '/status', { status: el.dataset.status, reason: v.reason }).then(function () { toast('已' + (dis ? '停用' : '启用')); route(); }, function (er) { toast(er.message); });
    });
    return;
  }
  if ((el = e.target.closest('[data-query]'))) {
    el.disabled = true;
    api('POST', 'admin/orders/' + el.dataset.query + '/query', {}).then(function (d) {
      toast(d.granted ? '支付宝显示已付款，已补开通会员' : (d.alipay.exists ? '支付宝状态：' + d.alipay.status : '支付宝没有这笔交易（用户没扫码）'));
      route();
    }, function (er) { el.disabled = false; toast(er.message); });
    return;
  }
  if ((el = e.target.closest('[data-refund]'))) {
    dialog('登记退款', '请确认已在支付宝商家后台完成退款。登记后会扣回这笔订单的会员天数。', [{ name: 'reason', label: '退款原因（必填）' }], '登记退款').then(function (v) {
      if (!v) return;
      api('POST', 'admin/orders/' + el.dataset.refund + '/refund', { reason: v.reason }).then(function () { toast('已登记'); route(); }, function (er) { toast(er.message); });
    });
    return;
  }
  var card = e.target.closest('.fbc');
  if (card) {
    var id = card.dataset.id;
    if (e.target.closest('[data-fbreply]')) { api('POST', 'admin/feedback/' + id, { reply: $('[data-reply]', card).value }).then(function () { toast('已回复'); route(); }, function (er) { toast(er.message); }); return; }
    if (e.target.closest('[data-fbnote]')) { api('POST', 'admin/feedback/' + id, { note: $('[data-note]', card).value }).then(function () { toast('备注已保存'); }, function (er) { toast(er.message); }); return; }
    if ((el = e.target.closest('[data-fbstatus]'))) { api('POST', 'admin/feedback/' + id, { status: el.dataset.fbstatus }).then(function () { route(); }, function (er) { toast(er.message); }); return; }
  }
});
route();
})();
