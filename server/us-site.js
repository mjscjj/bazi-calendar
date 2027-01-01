// 美国版（US_EDITION=1）专有的两件事：分享链接的预览页、邮件重设密码。
// 其他功能都和中文版共用同一组接口。
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { dayOut } from './engine.js';
import { createUsSeo, appStoreIdOf } from './us-seo.js';
import { bestHours } from '../public/js/data.js';

const YEAR_CARDS = {
  ride: ['The Ride-or-Die', '结伴年', 'Uña y Carne'], contender: ['The Contender', '竞跑年', 'Rival Digno'], foodie: ['The Foodie', '享受年', 'Buen Diente'], headliner: ['The Headliner', '发光年', 'Estrella del Show'], explorer: ['The Adventurer', '机会年', 'Alma Viajera'],
  gardener: ['The Gardener', '攒钱年', 'Mano Verde'], climber: ['The Climber', '闯关年', 'Rumbo a la Cima'], captain: ['The Captain', '立足年', 'Al Timón'], nightowl: ['The Night Owl', '灵感年', 'Ave Nocturna'], nester: ['The Nester', '充电年', 'Modo Nido'],
};

const HERE = path.dirname(new URL(import.meta.url).pathname);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const HOUR = 3600000;
export const LANG_CODES = ['en', 'es', 'zh', 'zh-Hant'];

// 发信：配了 RESEND_API_KEY 就用 Resend 发；没配时把链接写进日志，由人转发
export function makeMailer(env, log, fetch = globalThis.fetch) {
  const key = (env.RESEND_API_KEY || '').trim(), from = env.MAIL_FROM || 'Flow Day <hello@mindflow.zone>';
  return {
    live: !!key,
    async send(to, subject, html, text) {
      if (!key) { log.info(`[us-mail] 未配置发信，给 ${to} 的邮件「${subject}」：${text}`); return false; }
      const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to, subject, html, text }), signal: AbortSignal.timeout(10000) });
      if (!r.ok) throw new Error(`发信失败 ${r.status} ${(await r.text()).slice(0, 200)}`);
      return true;
    },
  };
}

export function registerUsSite({ route, db, env, log, limit, bad, HttpError, hashPassword, chartOf, publicBase, requireUser, access, pair, homePath = '/us/', mailer: sharedMailer, settle, validBirth }) {
  const C = JSON.parse(fs.readFileSync(path.join(HERE, '../public/us/content.json'), 'utf8'));
  // 中文：content.zh.json 同结构；请求语言看 X-Lang（前端每个请求都带），用户自己的东西（邮件、日历订阅、锁屏）看账号的 lang
  // 繁体（zh-Hant）的内容由简体转出（scripts/make-langs.mjs）；服务端写死的中文用同一份转换表 _s2t 转
  const readJson = (f) => { try { return JSON.parse(fs.readFileSync(path.join(HERE, '../public/us', f), 'utf8')); } catch { return null; } };
  const CZ = readJson('content.zh.json'), CLS = { zh: CZ, 'zh-Hant': readJson('content.zh-Hant.json'), es: readJson('content.es.json') };
  const S2T = readJson('i18n/zh-Hant.json')?._s2t || {};
  const CL = (lang) => CLS[lang] || C;
  const isZh = (lang) => lang === 'zh' || lang === 'zh-Hant';
  const hz = (lang, s) => (lang === 'zh-Hant' ? String(s).replace(/[\u3400-\u9fff]+/g, (run) => S2T[run] || [...run].map((c) => S2T[c] || c).join('')) : s);
  const userLang = (u) => u?.lang || (env.DEFAULT_LANG === 'zh' ? 'zh' : 'en'); // 没选过语言的账号按这份网站的默认
  const reqLang = (req) => (LANG_CODES.includes(req.headers['x-lang']) ? req.headers['x-lang'] : 'en');
  // 写死的句子：中文（繁体自动转），西语有就用，没有用英文
  const say = (lang, en, zh, es) => (isZh(lang) ? hz(lang, zh) : lang === 'es' && es ? es : en);
  const WEEK_ZH = '日一二三四五六';
  const pillar = (gz) => C.pillars.find((p) => p.cn === gz);
  const signName = (p) => p.name;
  const mailer = sharedMailer || makeMailer(env, log);
  const seo = homePath === '/' && env.PUBLIC_URL ? createUsSeo(C, env.PUBLIC_URL, pair, env.DAY_TZ || 'America/Chicago', env.DEFAULT_LANG, appStoreIdOf(env)) : null;

  // ----- 重设密码：先发一封带链接的邮件，链接里的 token 1 小时有效、只能用一次 -----
  route('POST', '/api/auth/reset-request', async ({ req, body, ip }) => {
    const lg = reqLang(req);
    if (!limit('reset:' + ip, 5, HOUR)) throw new HttpError(429, say(lg, 'Too many tries. Please wait a moment.', '尝试太频繁，请稍后再试。'));
    const email = String(body.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw bad(say(lg, 'Please enter a valid email.', '请填写有效的邮箱。'));
    const u = db.get("SELECT id, lang FROM users WHERE username = ? AND status = 'active'", email);
    // 不告诉对方这个邮箱有没有账号
    if (u) {
      const token = crypto.randomBytes(24).toString('base64url'), now = Date.now();
      db.run('INSERT INTO password_resets(token_hash, user_id, created_at, expires_at) VALUES(?,?,?,?)', sha(token), u.id, new Date(now).toISOString(), new Date(now + HOUR).toISOString());
      const link = `${publicBase(req)}${homePath}#/reset/${token}`;
      const ml = u.lang || lg; // 账号选过的语言，否则按这个人此刻页面上的语言
      if (isZh(ml)) await mailer.send(email, hz(ml, '重设你的 Flow Day 密码'),
        hz(ml, `<p>有人（希望是你）申请重设 Flow Day 的密码。</p><p><a href="${link}">设置新密码</a>——链接 1 小时内有效。</p><p>如果不是你本人操作，忽略这封邮件就好。</p>`),
        hz(ml, `重设 Flow Day 密码：${link}（1 小时内有效）`)).catch((e) => log.error(`[us-mail] ${e.message}`));
      else if (ml === 'es') await mailer.send(email, 'Restablece tu contraseña de Flow Day',
        `<p>Alguien (esperamos que tú) pidió restablecer tu contraseña de Flow Day.</p><p><a href="${link}">Elige una nueva contraseña</a>: este enlace funciona durante una hora.</p><p>Si no fuiste tú, puedes ignorar este correo.</p>`,
        `Restablece tu contraseña de Flow Day: ${link} (válido por una hora)`).catch((e) => log.error(`[us-mail] ${e.message}`));
      else await mailer.send(email, 'Reset your Flow Day password',
        `<p>Someone (hopefully you) asked to reset your Flow Day password.</p><p><a href="${link}">Choose a new password</a> — this link works for one hour.</p><p>If it wasn't you, you can ignore this email.</p>`,
        `Reset your Flow Day password: ${link} (works for one hour)`).catch((e) => log.error(`[us-mail] ${e.message}`));
    }
    // mail: whether this server can send email at all (same answer whether or not the address has an account)
    return { ok: true, mail: mailer.live };
  });
  route('POST', '/api/auth/reset', async ({ req, body }) => {
    const token = String(body.token || ''), pw = String(body.password || ''), lg = reqLang(req);
    if (pw.length < 8) throw bad(say(lg, 'Use at least 8 characters for your password.', '密码至少 8 位。'));
    if (pw.length > 72) throw bad(say(lg, 'That password is too long.', '密码太长了。'));
    const r = db.get('SELECT * FROM password_resets WHERE token_hash = ?', sha(token));
    if (!r || r.used_at || r.expires_at < new Date().toISOString()) throw bad(say(lg, 'This link has expired. Please ask for a new one.', '链接已失效，请重新申请。'));
    db.tx(() => {
      db.run('UPDATE users SET pass_hash = ? WHERE id = ?', hashPassword(pw), r.user_id);
      db.run('UPDATE password_resets SET used_at = ? WHERE user_id = ? AND used_at IS NULL', new Date().toISOString(), r.user_id); // 这个人其他没用的链接也作废
      db.run('UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ?', r.user_id);
      db.run("DELETE FROM sessions WHERE kind = 'user' AND user_id = ?", r.user_id); // 其他设备上的登录一并退出
      // 能收到这封信就证明了邮箱归属，和 Google / Apple 认领一样：Facebook 不保证邮箱验证过，可能是别人冒用这个邮箱绑的，解除
      db.run("DELETE FROM oauth_links WHERE user_id = ? AND provider = 'facebook'", r.user_id);
      // 记下这个邮箱已经证明过：之后点邮件登录链接或用 Google 登录，不会再当成「第一次认领」清掉这个新密码（见 oauth.js settle）
      const who = db.get('SELECT username FROM users WHERE id = ?', r.user_id);
      if (who) db.run('INSERT OR IGNORE INTO oauth_links(provider, sub, user_id, email, created_at) VALUES(?,?,?,?,?)', 'email', who.username, r.user_id, who.username, new Date().toISOString());
    });
    return { ok: true };
  });

  // ----- 邮件登录链接：填邮箱，收一封信，点信里的链接就登录（没账号、但测过生日的，点了就建号，不用设密码） -----
  // 信里的链接打开的是网页（#/mail/<token>），由网页再 POST 过来登录：邮箱的安全扫描会先打开信里的链接，
  // 打开网页不会用掉它。账号怎么匹配和 Google 登录一样（oauth.js settle）：点得开链接＝证明了邮箱归属
  const LINK_MIN = 30;
  function emailRequest(req, body) {
    const lg = reqLang(req);
    const email = String(body.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 120) throw bad(say(lg, 'Please enter a valid email.', '请填写有效的邮箱。', 'Escribe un correo válido.'));
    let birth = null;
    if (body.birth && body.agree) { try { birth = validBirth(body.birth); } catch { birth = null; } }
    const next = typeof body.next === 'string' && /^#\/[\w\-/?=&.%]{0,100}$/.test(body.next) ? body.next : '#/today';
    const data = { birth, next, invite: typeof body.invite === 'string' ? body.invite.slice(0, 40) : undefined, anonId: typeof body.anonId === 'string' ? body.anonId.slice(0, 64) : undefined, lang: LANG_CODES.includes(body.lang) ? body.lang : null };
    const u = db.get('SELECT lang FROM users WHERE username = ?', email);
    return { email, lg, data, ml: u?.lang || data.lang || lg };
  }

  function countMailRequest(ip, email, lg) {
    if (!limit('mlink:' + ip, 10, HOUR) || !limit('mlink:' + email, 5, HOUR)) throw new HttpError(429, say(lg, 'Too many tries. Please wait a moment.', '尝试太频繁，请稍后再试。', 'Demasiados intentos. Espera un momento.'));
  }
  // Account binding must verify the current account, even if another tab changes the session.
  function checkLinkAccount(req, email, uid) {
    const user = requireUser(req);
    if (user.id !== uid || user.username !== email)
      throw bad(say(reqLang(req), 'Account changed. Reopen Settings.', '账号已变更，请重新打开设置。', 'La cuenta cambió. Vuelve a abrir Ajustes.'));
  }

  // The browser holds a random request secret. A database dump alone cannot check six-digit guesses.
  const codeDigest = (request, code) => crypto.createHmac('sha256', request).update(code).digest();
  route('POST', '/api/auth/email-code', async ({ req, body, ip }) => {
    const { email, lg, data, ml } = emailRequest(req, body);
    if (!mailer.live) return { mail: false };
    if (body.linkUid !== undefined) {
      checkLinkAccount(req, email, body.linkUid);
      data.linkUid = body.linkUid;
    }
    const now = Date.now();
    const old = db.get('SELECT sent_at FROM email_codes WHERE email = ?', email);
    if (old && now - old.sent_at < 60000) throw new HttpError(429, say(lg, 'Wait a minute before requesting another code.', '请等待一分钟再获取验证码。', 'Espera un minuto antes de solicitar otro código.'));
    countMailRequest(ip, email, lg);
    const request = crypto.randomBytes(32).toString('base64url');
    const code = String(crypto.randomInt(1000000)).padStart(6, '0');
    db.run('DELETE FROM email_codes WHERE sent_at <= ?', now - 600000);
    db.run('INSERT OR REPLACE INTO email_codes(email, request_hash, digest, sent_at, data) VALUES(?,?,?,?,?)',
      email, sha(request), codeDigest(request, code).toString('hex'), now, JSON.stringify(data));
    const title = say(ml, 'Your Flow Day verification code', '你的 Flow Day 验证码', 'Tu código de verificación de Flow Day');
    const note = say(ml, 'This code expires in 10 minutes. Never share it. If you didn’t request it, ignore this email.',
      '验证码 10 分钟内有效。请勿告诉他人。如非本人操作，请忽略这封邮件。', 'El código vence en 10 minutos. No lo compartas. Si no lo solicitaste, ignora este correo.');
    try {
      await mailer.send(email, title, `<p>${title}</p><p style="font: bold 32px monospace;letter-spacing:5px">${code}</p><p>${note}</p>`, `${title}\n\n${code}\n\n${note}`);
    } catch {
      db.run('DELETE FROM email_codes WHERE email = ? AND request_hash = ?', email, sha(request));
      throw new HttpError(502, say(lg, "We couldn't send the email. Please try again.", '邮件没发出去，请再试一次。', 'No pudimos enviar el correo. Inténtalo de nuevo.'));
    }
    return { mail: true, request };
  });
  route('POST', '/api/auth/email-code/finish', async ({ body, ip, req, res }) => {
    if (!limit('mcode:' + ip, 30, HOUR)) throw new HttpError(429, say(reqLang(req), 'Too many tries. Please wait a moment.', '尝试太频繁，请稍后再试。', 'Demasiados intentos. Espera un momento.'));
    const { code, request } = body;
    const email = String(body.email || '').trim().toLowerCase();
    if (typeof request !== 'string' || !/^[\w-]{43}$/.test(request)) return { auth: 'expired' };
    const r = db.get('SELECT * FROM email_codes WHERE email = ? AND request_hash = ?', email, sha(request));
    if (!r || r.attempts >= 5 || Date.now() - r.sent_at >= 600000) return { auth: 'expired' };
    const data = JSON.parse(r.data);
    if (data.linkUid !== body.linkUid) return { auth: 'expired' };
    if (data.linkUid !== undefined) checkLinkAccount(req, email, data.linkUid);
    if (typeof code !== 'string' || !/^\d{6}$/.test(code) || !crypto.timingSafeEqual(codeDigest(request, code), Buffer.from(r.digest, 'hex'))) {
      db.run('UPDATE email_codes SET attempts = attempts + 1 WHERE email = ?', email);
      return { auth: r.attempts >= 4 ? 'expired' : 'incorrect' };
    }
    db.run('DELETE FROM email_codes WHERE email = ?', email);
    db.run('UPDATE email_logins SET used_at = ? WHERE email = ? AND used_at IS NULL', new Date().toISOString(), email);
    return settle('email', data.linkUid ? { next: '#/settings' } : data, { sub: email, email, email_verified: true }, res);
  });

  route('POST', '/api/auth/email-link', async ({ req, body, ip }) => {
    const { email, lg, data, ml } = emailRequest(req, body);
    if (!mailer.live) return { ok: true, mail: false };
    countMailRequest(ip, email, lg);
    const token = crypto.randomBytes(24).toString('base64url'), now = Date.now();
    db.run('DELETE FROM email_logins WHERE expires_at < ?', new Date(now - 24 * HOUR).toISOString()); // 顺手清掉一天前的
    db.run('INSERT INTO email_logins(token_hash, email, data, created_at, expires_at) VALUES(?,?,?,?,?)', sha(token), email, JSON.stringify(data), new Date(now).toISOString(), new Date(now + LINK_MIN * 60000).toISOString());
    const link = `${publicBase(req)}${homePath}#/mail/${token}`;
    const button = (label) => `<p style="margin:22px 0"><a href="${link}" style="background:#1f1d1a;color:#fff;text-decoration:none;padding:12px 22px;border-radius:10px;display:inline-block;font-weight:600">${label}</a></p>`;
    // 不管这个邮箱有没有账号都发同一封信、回同样的话：不让人试出谁注册过
    const [subject, html, text] = isZh(ml)
      ? [hz(ml, '你的 Flow Day 登录链接'), hz(ml, `<p>点下面的按钮登录 Flow Day。</p>${button('登录 Flow Day')}<p>链接 ${LINK_MIN} 分钟内有效，只能用一次。如果不是你本人操作，忽略这封邮件就好。</p>`), hz(ml, `登录 Flow Day：${link}（${LINK_MIN} 分钟内有效，只能用一次）`)]
      : ml === 'es'
        ? ['Tu enlace para entrar a Flow Day', `<p>Toca el botón para entrar a Flow Day.</p>${button('Entrar a Flow Day')}<p>Este enlace funciona una sola vez, durante ${LINK_MIN} minutos. Si no lo pediste, puedes ignorar este correo.</p>`, `Entra a Flow Day: ${link} (funciona una vez, durante ${LINK_MIN} minutos)`]
        : ['Your Flow Day sign-in link', `<p>Tap the button to sign in to Flow Day.</p>${button('Sign in to Flow Day')}<p>This link works once, for ${LINK_MIN} minutes. If you didn't ask for it, you can ignore this email.</p>`, `Sign in to Flow Day: ${link} (works once, for ${LINK_MIN} minutes)`];
    try { await mailer.send(email, subject, html, text); }
    catch (e) { log.error(`[us-mail] ${e.message}`); throw new HttpError(502, say(lg, "We couldn't send the email. Please try again.", '邮件没发出去，请再试一次。', 'No pudimos enviar el correo. Inténtalo de nuevo.')); }
    return { ok: true, mail: true };
  });
  route('POST', '/api/auth/email-link/finish', async ({ req, res, body, ip }) => {
    if (!limit('mlinkf:' + ip, 30, HOUR)) throw new HttpError(429, say(reqLang(req), 'Too many tries. Please wait a moment.', '尝试太频繁，请稍后再试。', 'Demasiados intentos. Espera un momento.'));
    const r = db.get('SELECT * FROM email_logins WHERE token_hash = ?', sha(String(body.token || '')));
    if (!r || r.used_at || r.expires_at < new Date().toISOString()) return { auth: 'expired', next: '#/signin' };
    db.run('UPDATE email_logins SET used_at = ? WHERE email = ? AND used_at IS NULL', new Date().toISOString(), r.email); // 用掉这封，同一邮箱其他没用的链接也作废
    db.run('DELETE FROM email_codes WHERE email = ?', r.email);
    let data = {}; try { data = JSON.parse(r.data); } catch {}
    return settle('email', data, { sub: r.email, email: r.email, email_verified: true }, res);
  });

  // ----- 分享链接：/s/<日柱> 和 /i/<邀请码>，给社交平台一个带画的预览，再跳进应用 -----
  const sharePage = (req, title, desc, image, to, canonical, lang = 'en') => {
    // og:url 写分享页自己（不是跳转后的应用地址）：Facebook 会按 og:url 重新抓取，写成首页就拿到首页的通用预览
    const self = req.sharePath || to;
    const base = publicBase(req);
    if (req.previewOnly) return { title, desc, image: base + image, url: base.replace(/\/$/, '') + self };
    // 有的聊天软件（微信）会跟着跳转走，标题取的是跳到的那一页的：把分享页的地址带过去（pv=），首页就用同一套标题和图（withPreview）
    to = to.replace(/^([^?#]*)(\?[^#]*)?/, (_, path, query) => `${path}${query ? query + '&' : '?'}pv=${encodeURIComponent(self.split('?')[0])}`);
    return hz(lang, `<!doctype html><html lang="${{ zh: 'zh-CN', 'zh-Hant': 'zh-TW', es: 'es' }[lang] || 'en'}"><head><meta charset="utf-8"><title>${esc(title)}</title>
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="description" content="${esc(desc)}">
${canonical ? `<link rel="canonical" href="${esc(base + canonical)}">` : ''}
<meta property="og:type" content="website"><meta property="og:site_name" content="Flow Day"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${esc(base + image)}">${/\/og\/s\//.test(image) ? '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:type" content="image/jpeg">' : ''}<meta property="og:url" content="${esc(base.replace(/\/$/, '') + self)}"><meta name="twitter:card" content="summary_large_image">
<meta http-equiv="refresh" content="0;url=${esc(base + to)}"></head><body><script>location.replace(${JSON.stringify(base + to)})</script><a href="${esc(base + to)}">${say(lang, 'Open Flow Day', '打开 Flow Day', 'Abrir Flow Day')}</a></body></html>`);
  };
  // 手机日历订阅（英文）：未来 60 天每天一条全天日程；定了时段的计划按手机本地时间（不带时区）
  const GAN = '甲乙丙丁戊己庚辛壬癸', pad = (n) => String(n).padStart(2, '0'), DAY = 86400000;
  const icsText = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  const fold = (line) => { const out = []; let cur = '', n = 0; for (const ch of line) { const b = Buffer.byteLength(ch); if (n + b > (out.length ? 74 : 75)) { out.push(cur); cur = ''; n = 0; } cur += ch; n += b; } out.push(cur); return out.join('\r\n '); };
  const hourLabel = (i) => { const a = (i * 2 + 23) % 24, f = (h) => `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`; return `${f(a)}–${f((a + 2) % 24)}`; };
  const hourZh = (i) => { const a = (i * 2 + 23) % 24; return `${a}–${(a + 2) % 24 || 24}点`; };
  function ics({ c, userId, name, today, plans, expired, url, days = 60, lang = 'en' }) {
    const zh = isZh(lang), es = lang === 'es', CC = CL(lang);
    const now = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//MindFlow//FlowDay//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
      `X-WR-CALNAME:${icsText('Flow Day' + (name ? ' · ' + name : ''))}`, 'REFRESH-INTERVAL;VALUE=DURATION:PT6H', 'X-PUBLISHED-TTL:PT6H'];
    const dv = (t) => { const d = new Date(t); return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`; };
    const allDay = (uid, t, summary, desc) => L.push('BEGIN:VEVENT', `UID:${uid}`, `DTSTAMP:${now}`, `DTSTART;VALUE=DATE:${dv(t)}`, `DTEND;VALUE=DATE:${dv(t + DAY)}`,
      `SUMMARY:${icsText(summary)}`, `DESCRIPTION:${icsText(desc)}`, 'TRANSP:TRANSPARENT', `URL:${url}`, 'END:VEVENT');
    const [ty, tm, td] = today.split('-').map(Number), t0 = Date.UTC(ty, tm - 1, td);
    if (expired) allDay(`expired-${userId}@mindflow.zone`, t0, say(lang, 'Flow Day Signature has ended', 'Flow Day 专属会员已到期', 'Flow Day Signature terminó'), `${say(lang, 'Renew to bring your daily readings back.', '续费后每天的解读会回来。', 'Renueva para recuperar tus lecturas diarias.')}\n${url}`);
    else {
      // 日历软件不带时区，today 按 DAY_TZ 算；从前一天起给，西边时区的人晚上刷新时当天的还在
      for (let k = -1; k < days; k++) {
        const t = t0 + k * DAY, d = new Date(t), x = dayOut(c, d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), true);
        const e = GAN.indexOf(x.gz[0]) >> 1, tone = c.ji.includes(e) ? 'ji' : 'xi', vs = CC.themes[x.ssG][tone], th = vs[(Math.floor(t / DAY) + 17) % 60 % vs.length], best = bestHours(x).top.map((h) => (zh ? hourZh(h.i) : hourLabel(h.i)));
        if (zh) allDay(`day-${dv(t)}-${userId}@mindflow.zone`, t, hz(lang, `${CC.levels[x.level.k].word} · ${th.title} · 好时段 ${best[0]}`),
          hz(lang, `${th.title}\n${th.line}\n宜：${th.do.join('；')}\n少做：${th.dont.join('；')}\n好时段：${best.join('、')}\n\n仅供自我观察和娱乐，不构成建议。`));
        else if (es) allDay(`day-${dv(t)}-${userId}@mindflow.zone`, t, `${CC.levels[x.level.k].word} · ${th.title} · mejor ${best[0]}`,
          `${th.title}\n${th.line}\nHaz: ${th.do.join('; ')}\nEvita: ${th.dont.join('; ')}\nMejores horas: ${best.join(', ')}\n\nPara reflexionar y divertirte, no es un consejo.`);
        else allDay(`day-${dv(t)}-${userId}@mindflow.zone`, t, `${C.levels[x.level.k].word} · ${th.title.replace(/^A Day (to|for|of) /, '').replace(/^An? /, '')} · best ${best[0]}`,
          `${th.title}\n${th.line}\nDo: ${th.do.join('; ')}\nSkip: ${th.dont.join('; ')}\nBest hours: ${best.join(', ')}\n\nFor reflection and fun — not advice.`);
      }
      for (const p of plans) {
        if (!p.date) continue;
        const [y, m, d] = p.date.split('-').map(Number), t = Date.UTC(y, m - 1, d);
        if (t < t0 - DAY) continue;
        if (p.hour == null) { allDay(`plan-${p.id}@mindflow.zone`, t, '📌 ' + p.name, p.reason || ''); continue; }
        // 第 i 个时辰从 (2i+23)%24 点开始，子时从前一天 23 点开始；不带时区，手机按自己的本地时间显示
        const st = t + ((p.hour * 2 + 23) % 24) * 3600000 - (p.hour === 0 ? DAY : 0);
        const fl = (ms) => { const z = new Date(ms); return `${z.getUTCFullYear()}${pad(z.getUTCMonth() + 1)}${pad(z.getUTCDate())}T${pad(z.getUTCHours())}0000`; };
        L.push('BEGIN:VEVENT', `UID:plan-${p.id}@mindflow.zone`, `DTSTAMP:${now}`, `DTSTART:${fl(st)}`, `DTEND:${fl(st + 7200000)}`,
          `SUMMARY:${icsText('📌 ' + p.name)}`, `DESCRIPTION:${icsText(p.reason || '')}`, `URL:${url}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(p.name)}`, 'TRIGGER:-PT30M', 'END:VALARM', 'END:VEVENT');
      }
    }
    L.push('END:VCALENDAR');
    return L.map(fold).join('\r\n') + '\r\n';
  }

  // ----- 会自己换的锁屏：iPhone 快捷指令每天早上来拿一张图设为壁纸。地址带用户的日历订阅 token 和时区 -----
  const validTz = (tz) => { if (!tz || tz.length > 64) return null; try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return tz; } catch { return null; } };
  // canvas 和字体只加载一次，锁屏图和到期图共用（中文字体也在这里注册）
  let canvasMod = null;
  const loadCanvas = async () => (canvasMod = canvasMod || await import('@napi-rs/canvas').then((m) => {
      // 斜体单独起名：同名注册正体和斜体时 skia 会挑到斜体
      for (const [f, name] of [['InstrumentSerif-400.ttf', 'Instrument Serif'], ['InstrumentSerif-400i.ttf', 'Instrument Serif Italic'], ['Inter-500.ttf', 'Inter'], ['Inter-600.ttf', 'Inter']]) m.GlobalFonts.registerFromPath(path.join(HERE, 'fonts', f), name);
      // 中文锁屏用系统里的思源黑体 / 宋体（Ubuntu: apt install fonts-noto-cjk）；没有就退回英文字体（中文会缺字）
      for (const dir of [env.CJK_FONT_DIR, '/usr/share/fonts/opentype/noto'].filter(Boolean)) { try { if (fs.existsSync(dir)) m.GlobalFonts.loadFontsFromDir(dir); } catch {} }
      return m;
    }));
  async function wallpaper(u, tz, W, H) {
    const { createCanvas, loadImage } = await loadCanvas();
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: validTz(tz) || env.DAY_TZ || 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const [y, m, d] = date.split('-').map(Number), t = Date.UTC(y, m - 1, d);
    const lg = userLang(u), zh = isZh(lg), CC = CL(lg);
    const c = chartOf(u), x = dayOut(c, y, m, d, true), p = pillar(x.gz), pz = CC.pillars.find((q) => q.cn === x.gz) || p;
    const e = GAN.indexOf(x.gz[0]) >> 1, tone = c.ji.includes(e) ? 'ji' : 'xi', vs = CC.themes[x.ssG][tone], th = vs[(Math.floor(t / DAY) + 17) % 60 % vs.length];
    const fSans = zh ? '"Noto Sans CJK SC", Inter' : 'Inter', fSerif = zh ? '"Noto Serif CJK SC", "Noto Sans CJK SC", "Instrument Serif"' : '"Instrument Serif"';
    const h12 = (h) => h % 12 || 12, ap = (h) => (lg === 'es' ? (h < 12 ? 'a. m.' : 'p. m.') : h < 12 ? 'AM' : 'PM');
    const best = zh ? bestHours(x).top.map((h) => hourZh(h.i)) : bestHours(x).top.map((h) => { const a = (h.i * 2 + 23) % 24, b = (a + 2) % 24; return ap(a) === ap(b) && b ? `${h12(a)}–${h12(b)} ${ap(b)}` : `${h12(a)} ${ap(a)}–${h12(b)} ${ap(b)}`; });
    const img = await loadImage(path.join(HERE, '../public/us', p.natureArt));
    const cv = createCanvas(W, H), ctx = cv.getContext('2d');
    // 背景：同一张画放大、虚化、压暗，铺满整屏
    ctx.filter = 'blur(48px)'; const sc = Math.max(W, H) / 720 * 1.15; ctx.drawImage(img, (W - 720 * sc) / 2, (H - 720 * sc) / 2, 720 * sc, 720 * sc); ctx.filter = 'none';
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, 'rgba(10,10,14,.30)'); g.addColorStop(0.45, 'rgba(10,10,14,.45)'); g.addColorStop(1, 'rgba(10,10,14,.78)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // 画：屏幕中下部，上面留给锁屏时钟
    // 版式按屏幕比例自适应：上面约 33% 留给锁屏时钟，底部留 9%，剩下的放画和四行字
    const k0 = W / 1179, textH = 400 * k0, top = Math.round(H * 0.33), bottom = Math.round(H * 0.09);
    const S = Math.round(Math.min(W * 0.72, H - top - bottom - textH)), X = (W - S) / 2;
    const Y = top + Math.max(0, Math.round((H - top - bottom - textH - S) / 2));
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 60; ctx.shadowOffsetY = 24; ctx.beginPath(); ctx.roundRect(X, Y, S, S, 44); ctx.fillStyle = '#222'; ctx.fill(); ctx.restore();
    ctx.save(); ctx.beginPath(); ctx.roundRect(X, Y, S, S, 44); ctx.clip(); const ih = S * img.height / img.width; ctx.fillStyle = "#fff8ed"; ctx.fillRect(X, Y, S, S); ctx.drawImage(img, X, Y + (S - ih) / 2, S, ih); ctx.restore();
    const k = W / 1179, cx = W / 2; let ty = Y + S + 96 * k;
    ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,255,255,.72)'; ctx.font = `600 ${30 * k}px ${fSans}`;
    const dateLine = zh ? hz(lg, `${m}月${d}日 周${WEEK_ZH[new Date(t).getUTCDay()]}  ·  ${pz.name}`) : `${new Date(t).toLocaleDateString(lg === 'es' ? 'es-US' : 'en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }).toUpperCase()}  ·  ${(lg === 'es' ? pz.name : signName(p)).toUpperCase()}`;
    ctx.fillText(dateLine, cx, ty);
    ty += 104 * k; ctx.fillStyle = '#fff'; ctx.font = `400 ${(zh ? 84 : 96) * k}px ${fSerif}`; ctx.fillText(`${CC.levels[x.level.k].word} · ${x.score}`, cx, ty);
    ty += 70 * k; ctx.fillStyle = 'rgba(255,255,255,.88)'; ctx.font = zh ? `400 ${48 * k}px ${fSerif}` : `400 ${54 * k}px "Instrument Serif Italic"`; ctx.fillText(th.title, cx, ty);
    ty += 74 * k; ctx.fillStyle = 'rgba(255,255,255,.78)'; ctx.font = `500 ${34 * k}px ${fSans}`; ctx.fillText(zh ? hz(lg, `好时段 ${best.join('  ·  ')}`) : `${lg === 'es' ? 'Mejor' : 'Best'} ${best.join('  ·  ')}`, cx, ty);
    return cv.encode('jpeg', 88);
  }
  // 锁屏有自己的凭证（和日历订阅分开），拿到链接的人只能看到这张图
  const wallTokenOf = (u, fresh) => {
    const row = !fresh && db.get('SELECT token FROM wall_tokens WHERE user_id = ?', u.id);
    if (row) return row.token;
    const token = crypto.randomBytes(24).toString('base64url');
    db.run('INSERT INTO wall_tokens(user_id, token, created_at) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET token = excluded.token, created_at = excluded.created_at', u.id, token, new Date().toISOString());
    return token;
  };
  route('GET', '/api/us/wallpaper-link', async ({ req }) => ({ token: wallTokenOf(requireUser(req), false) }));
  route('POST', '/api/us/wallpaper-link/reset', async ({ req }) => ({ token: wallTokenOf(requireUser(req), true) }));

  // 出图：同一人同一天同一尺寸只画一次；同时最多画 2 张，其余排队（早上 7 点大家一起来拿）
  const cache = new Map(), MAXC = 300;
  let busy = 0; const waiters = [];
  const slot = () => (busy < 2 ? (busy++, Promise.resolve()) : new Promise((r) => waiters.push(r)));
  const free = () => { const w = waiters.shift(); if (w) w(); else busy--; };
  async function endedImage(W, H, lang) {
    const { createCanvas } = await loadCanvas(), zh = isZh(lang);
    const cv = createCanvas(W, H), ctx = cv.getContext('2d'), k = W / 1179;
    ctx.fillStyle = '#16151A'; ctx.fillRect(0, 0, W, H); ctx.fillStyle = '#F2F1EE'; ctx.textAlign = 'center';
    ctx.font = zh ? `400 ${64 * k}px "Noto Serif CJK SC", "Noto Sans CJK SC"` : `400 ${72 * k}px "Instrument Serif"`; ctx.fillText(say(lang, 'Flow Day Signature has ended', 'Flow Day 专属会员已到期', 'Flow Day Signature terminó'), W / 2, H * 0.6);
    ctx.font = zh ? `500 ${32 * k}px "Noto Sans CJK SC"` : `500 ${32 * k}px Inter`; ctx.fillStyle = 'rgba(242,241,238,.7)'; ctx.fillText(say(lang, 'Renew to bring your daily lock screen back.', '续费后，每天的锁屏会回来。', 'Renueva para recuperar tu pantalla de bloqueo diaria.'), W / 2, H * 0.6 + 70 * k);
    return cv.encode('jpeg', 85);
  }
  route('GET', '/api/us/wallpaper/:token', async ({ req, params, q, ip }) => {
    if (!limit('wall:' + ip, 600, HOUR)) throw new HttpError(429, 'Too many requests.');
    const token = String(params.token).replace(/\.(jpe?g|png)$/, '');
    const u = token.length > 20 && db.get("SELECT u.* FROM wall_tokens w JOIN users u ON u.id = w.user_id WHERE w.token = ? AND u.status = 'active'", token);
    if (!u || !u.birth_date) throw new HttpError(404, 'This link has expired.');
    if (!limit('wallt:' + token, 30, HOUR)) throw new HttpError(429, 'Too many requests.');
    const headers = { 'Cache-Control': 'no-store', 'Content-Disposition': 'inline; filename="sixty-today.jpg"' };
    if (req.method === 'HEAD') return { __raw: Buffer.alloc(0), __type: 'image/jpeg', __headers: headers };
    // 尺寸：宽 600–2000；高宽比不在手机常见范围（1.5–2.4）时按 2556/1179 出
    const W = Math.min(2000, Math.max(600, parseInt(q.get('w'), 10) || 1179)); let H = parseInt(q.get('h'), 10) || 2556;
    if (!(H / W >= 1.5 && H / W <= 2.4)) H = Math.round(W * 2556 / 1179);
    const tz = validTz(String(q.get('tz') || '')) || env.DAY_TZ || 'America/Chicago';
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const blocked = access(u).mode === 'blocked', key = `${u.id}:${userLang(u)}:${day}:${W}x${H}:${blocked ? 0 : 1}:${u.birth_date}:${u.birth_time || ''}:${u.birth_lng ?? ''}:${u.gender || ''}`;
    let buf = cache.get(key);
    if (!buf) {
      await slot();
      try { buf = blocked ? await endedImage(W, H, userLang(u)) : await wallpaper(u, tz, W, H); } finally { free(); }
      cache.set(key, buf); if (cache.size > MAXC) cache.delete(cache.keys().next().value);
    }
    return { __raw: buf, __type: 'image/jpeg', __headers: headers };
  });

  // ----- 桌面小组件（iOS App 的 WidgetKit 扩展）：从今天起 8 天的数据，组件按时间线自己换着显示 -----
  // 已登录：组件拿锁屏同一个只读令牌来取（几天不开 App 也会更新）；访客：App 打开 Today 时用生日取一次推给组件。
  const cupOf = (k) => (k >= 4 ? 'full' : k === 3 ? 'half' : 'low');
  const hourText = (lg, i) => {
    if (isZh(lg)) return hz(lg, hourZh(i));
    const a = (i * 2 + 23) % 24, b = (a + 2) % 24, h12 = (h) => h % 12 || 12, ap = (h) => (lg === 'es' ? (h < 12 ? 'a. m.' : 'p. m.') : h < 12 ? 'AM' : 'PM');
    return ap(a) === ap(b) && b ? `${h12(a)}–${h12(b)} ${ap(b)}` : `${h12(a)} ${ap(a)}–${h12(b)} ${ap(b)}`;
  };
  const tzDay = (tz) => new Intl.DateTimeFormat('en-CA', { timeZone: validTz(tz) || env.DAY_TZ || 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  function widgetData(u, lg, today, n = 8) {
    const CC = CL(lg), c = chartOf(u), [y0, m0, d0] = today.split('-').map(Number), t0 = Date.UTC(y0, m0 - 1, d0);
    const me = pillar(c.pillars[2]), meL = CC.pillars.find((q) => q.cn === c.pillars[2]) || me;
    const days = [];
    for (let k = 0; k < n; k++) {
      const t = t0 + k * DAY, dt = new Date(t), x = dayOut(c, dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate(), true);
      const p = pillar(x.gz), pz = CC.pillars.find((q) => q.cn === x.gz) || p;
      const e = GAN.indexOf(x.gz[0]) >> 1, tone = c.ji.includes(e) ? 'ji' : 'xi', vs = CC.themes[x.ssG][tone], th = vs[(Math.floor(t / DAY) + 17) % 60 % vs.length];
      // 好时段 / 缓一缓和 Today 页一样，只在醒着的时辰（7 点到 21 点）里挑
      const wake = x.hours.filter((h) => h.i >= 4 && h.i <= 10), best = wake.slice().sort((a, b) => b.score - a.score)[0], easy = wake.slice().sort((a, b) => a.score - b.score)[0];
      const at = (h) => ({ start: (h.i * 2 + 23) % 24, label: hourText(lg, h.i) });
      days.push({
        date: dt.toISOString().slice(0, 10), score: x.score, level: x.level.k, cup: cupOf(x.level.k),
        word: hz(lg, CC.levels[x.level.k].word), cupName: hz(lg, CC.energyCups[cupOf(x.level.k)].name),
        title: hz(lg, th.title), line: hz(lg, th.line), do: th.do.map((v) => hz(lg, v)), dont: th.dont.map((v) => hz(lg, v)),
        best: at(best), easy: at(easy),
        // 12 段两小时，从前一天 23 点起；start 是这一段开始的整点（0–23）
        hours: x.hours.map((h) => ({ start: (h.i * 2 + 23) % 24, level: h.level.k, cup: cupOf(h.level.k) })),
        sign: { slug: p.slug, name: hz(lg, pz.name) },
      });
    }
    return {
      v: 1, lang: lg, today, you: { slug: me.slug, name: hz(lg, meL.name) }, days,
      cups: Object.fromEntries(['full', 'half', 'low'].map((k) => [k, hz(lg, CC.energyCups[k].name)])),
      words: {
        best: say(lg, 'Best', '好时段', 'Mejor'), easy: say(lg, 'Go easy', '缓一缓', 'Con calma'), now: say(lg, 'Now', '现在', 'Ahora'),
        until: say(lg, 'until {t}', '到 {t}', 'hasta {t}'), then: say(lg, 'then {c}', '之后{c}', 'luego {c}'),
        makeRoom: say(lg, 'Make room for', '适合做', 'Haz espacio para'), goGently: say(lg, 'Go gently with', '悠着点', 'Con cuidado con'),
        windDown: say(lg, 'Wind down', '该收尾了', 'A descansar'), tomorrow: say(lg, 'Tomorrow', '明天', 'Mañana'),
        today: say(lg, 'Today', '今天', 'Hoy'), focus: say(lg, "Today's focus", '今天的重点', 'Enfoque de hoy'),
      },
    };
  }
  route('GET', '/api/us/widget/:token', async ({ params, q, ip }) => {
    if (!limit('widget:' + ip, 600, HOUR)) throw new HttpError(429, 'Too many requests.');
    const token = String(params.token);
    const u = token.length > 20 && db.get("SELECT u.* FROM wall_tokens w JOIN users u ON u.id = w.user_id WHERE w.token = ? AND u.status = 'active'", token);
    if (!u || !u.birth_date) throw new HttpError(404, 'This link has expired.');
    if (!limit('widgett:' + token, 60, HOUR)) throw new HttpError(429, 'Too many requests.');
    return widgetData(u, userLang(u), tzDay(q.get('tz')));
  });
  // App 推给组件用：登录了按账号，没登录按页面上的生日（不存）
  route('POST', '/api/us/widget-data', async ({ req, body, ip }) => {
    if (!limit('widgetd:' + ip, 120, HOUR)) throw new HttpError(429, 'Too many requests.');
    let u = null;
    try { u = requireUser(req); } catch {}
    if (!u?.birth_date) {
      if (!body?.birth) throw bad('Add your birthday first.');
      const b = validBirth(body.birth, false);
      u = { birth_date: b.date, birth_time: b.time || null, gender: b.gender || null, birth_city: b.city || null, birth_lng: b.lng ?? null, birth_tz: b.tz || null, birth_zhi: b.zhi || null, lang: LANG_CODES.includes(body.lang) ? body.lang : null };
    }
    const lg = LANG_CODES.includes(body?.lang) ? body.lang : userLang(u);
    return widgetData(u, lg, tzDay(body?.tz));
  });

  // ----- 分享预览图：每幅画一张。s = 1200×630（链接卡片），pin = 1000×1500（Pinterest 竖图）；同一张只画一次 -----
  const ogCache = new Map();
  async function ogImage(kind, x, lang) {
    const { createCanvas, loadImage } = await loadCanvas(), zh = isZh(lang), z = (lang !== 'en' && CL(lang).pillars.find((y) => y.cn === x.cn)) || x;
    const [W, H] = kind === 'pin' ? [1000, 1500] : [1200, 630];
    const cv = createCanvas(W, H), ctx = cv.getContext('2d'), img = await loadImage(path.join(HERE, '../public/us', x.natureArt));
    const serif = zh ? '"Noto Serif CJK SC", "Noto Sans CJK SC"' : '"Instrument Serif"', sans = zh ? '"Noto Sans CJK SC", Inter' : 'Inter';
    ctx.fillStyle = '#FAF6EE'; ctx.fillRect(0, 0, W, H);
    const fit = (text, font, size, max, min) => { let n = size; ctx.font = font(n); while (ctx.measureText(text).width > max && n > min) { n -= 2; ctx.font = font(n); } return n; };
    const wrap = (text, max) => { const parts = zh ? [...text] : text.split(' '), out = []; let cur = ''; for (const w of parts) { const nx = cur ? cur + (zh ? '' : ' ') + w : w; if (ctx.measureText(nx).width > max && cur) { out.push(cur); cur = w; } else cur = nx; } if (cur) out.push(cur); return out; };
    // 放不下的部分截掉，最后一行加省略号
    const lines = (text, max, n) => { const all = wrap(text, max); if (all.length <= n) return all; const out = all.slice(0, n); let last = out[n - 1]; while (last && ctx.measureText(last + '…').width > max) last = last.slice(0, -1); out[n - 1] = last.replace(/[\s,，、.。;；:：]+$/, '') + '…'; return out; };
    const site = String(env.PUBLIC_URL || 'flowday.mindflow.zone').replace(/^https?:\/\//, '').replace(/\/$/, '');
    const hook = say(lang, 'Which of the 60 are you?', '60 幅自然画像，哪一幅是你？', '¿Cuál de los 60 eres tú?');
    if (kind === 'pin') {
      const iw = W, ih = Math.round(iw * img.height / img.width); ctx.fillStyle = '#FFF8ED'; ctx.fillRect(0, 0, W, ih + 40); ctx.drawImage(img, 0, 40, iw, ih);
      let y = ih + 210; ctx.fillStyle = '#514638';
      const n = fit(z.name, (k) => `normal 400 ${k}px ${serif}`, 104, W - 140, 56); ctx.fillText(z.name, 70, y + 20); y += 50;
      ctx.font = `500 44px ${sans}`; ctx.fillStyle = '#72685B'; for (const l of lines(z.intro || '', W - 140, 5)) { y += 66; ctx.fillText(l, 70, y); }
      ctx.fillStyle = '#514638'; ctx.font = `600 42px ${sans}`; ctx.fillText(hook, 70, H - 118); ctx.fillStyle = '#837666'; ctx.font = `500 34px ${sans}`; ctx.fillText(site, 70, H - 66);
      void n;
    } else {
      const bw = 640, bh = Math.round(bw * img.height / img.width), bx = W - bw - 30, by = (H - bh) / 2;
      ctx.save(); ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 28); ctx.fillStyle = '#FFF8ED'; ctx.fill(); ctx.clip(); ctx.drawImage(img, bx, by, bw, bh); ctx.restore();
      const tx = 60, tw = bx - tx - 40; ctx.fillStyle = '#837666'; ctx.font = `600 24px ${sans}`; ctx.fillText(say(lang, 'FLOW DAY · DAY SIGN', 'FLOW DAY · 你的日柱', 'FLOW DAY · SIGNO DEL DÍA'), tx, 120);
      ctx.fillStyle = '#514638'; const n = fit(z.name, (k) => `normal 400 ${k}px ${serif}`, 76, tw, 40);
      const nameLines = ctx.measureText(z.name).width > tw ? wrap(z.name, tw).slice(0, 2) : [z.name]; let y = 120; for (const l of nameLines) { y += n * 1.08; ctx.fillText(l, tx, y); }
      ctx.font = `500 26px ${sans}`; ctx.fillStyle = '#72685B'; for (const l of lines(z.intro || '', tw, 3)) { y += 40; ctx.fillText(l, tx, y + 14); }
      ctx.fillStyle = '#514638'; ctx.font = `600 28px ${sans}`; ctx.fillText(hook, tx, H - 92); ctx.fillStyle = '#837666'; ctx.font = `500 24px ${sans}`; ctx.fillText(site, tx, H - 54);
    }
    return cv.encode('jpeg', 86);
  }
  const ogPending = new Map();
  route('GET', '/api/us/og/:kind/:file', async ({ params, q, ip }) => {
    const kind = params.kind === 'pin' ? 'pin' : params.kind === 's' ? 's' : null, slug = String(params.file).replace(/\.jpe?g$/, '');
    const x = kind && C.pillars.find((y) => y.slug === slug);
    if (!x) throw new HttpError(404, 'Not found');
    const lang = LANG_CODES.includes(q.get('lang')) ? q.get('lang') : 'en', key = `${kind}:${slug}:${lang}`;
    let buf = ogCache.get(key);
    if (!buf) {
      // 同一张图同时只画一次；没缓存的按 IP 限流，和锁屏共用最多 2 个同时出图的名额
      if (!ogPending.has(key)) {
        if (!limit('og:' + ip, 120, HOUR)) throw new HttpError(429, 'Too many requests.');
        ogPending.set(key, (async () => { await slot(); try { const b = await ogImage(kind, x, lang); ogCache.set(key, b); return b; } finally { free(); ogPending.delete(key); } })());
      }
      buf = await ogPending.get(key);
    }
    return { __raw: buf, __type: 'image/jpeg', __headers: { 'Cache-Control': 'public, max-age=86400' } };
  });

  return {
    ics,
    seo,
    // 从分享链接跳来的首页（?pv=/s/…）：标题和预览换成那条分享的，其他不变
    withPreview(html, req) {
      const pv = new URL(req.url, 'http://x').searchParams.get('pv');
      if (!pv || !/^\/[si]\/[\w-]{1,60}$/.test(pv)) return html;
      const v = this.page(pv, Object.create(req, { previewOnly: { value: true } }));
      if (!v) return html;
      const meta = (h, k, x) => h.replace(new RegExp(`(<meta (?:property|name)="${k}" content=")[^"]*`), (_, a) => a + esc(x));
      return [['og:title', v.title], ['og:description', v.desc], ['description', v.desc], ['og:image', v.image], ['og:url', v.url]].reduce((h, [k, x]) => meta(h, k, x), html.replace(/<title>[^<]*/, () => '<title>' + esc(v.title)));
    },
    page(p, req) {
      // ?lang=zh：分享的人用的是中文，预览和打开后的页面都用中文
      const sp = new URL(req.url, 'http://x').searchParams, lg = LANG_CODES.includes(sp.get('lang')) ? sp.get('lang') : 'en', zh = isZh(lg);
      // 链接里的语言和来源（utm_*、src）原样带进应用，访客统计才知道这个人是被分享带来的
      const keep = new URLSearchParams([...sp].filter(([k]) => k === 'lang' || k === 'src' || k.startsWith('utm_'))).toString(), q = keep ? '?' + keep : '';
      req.sharePath = p.replace(/\/$/, '') + q; // 分享页自己的地址（去掉 BASE，只留语言和来源参数），给 og:url 用
      const og = (slug) => `/api/us/og/s/${slug}.jpg${lg !== 'en' ? '?lang=' + lg : ''}`;
      let m = p.match(/^\/s\/([a-z]{3,12})\/?$/);
      if (m) {
        const x = C.pillars.find((y) => y.slug === m[1]);
        if (!x) return null;
        if (zh) { const z = CL(lg).pillars.find((y) => y.slug === m[1]) || x; return sharePage(req, `${z.name} · Flow Day`, `${z.intro} 60 幅自然画像，看看哪一幅是你？`, og(x.slug), `${homePath}${q}#/sign/${x.slug}`, null, lg); }
        if (lg === 'es') { const z = CL('es').pillars.find((y) => y.slug === m[1]) || x; return sharePage(req, `${z.name} · Flow Day`, `${z.intro} Descubre 60 retratos de la naturaleza inspirados en BaZi. ¿Cuál es el tuyo?`, og(x.slug), `${homePath}${q}#/sign/${x.slug}`, null, lg); }
        return sharePage(req, `${signName(x)} · Flow Day`, `${x.intro} Explore 60 nature portraits inspired by BaZi. Which one is yours?`, og(x.slug), `${homePath}${q}#/sign/${x.slug}`, seo?.sharePath(x.slug));
      }
      // 我的 2027：朋友分享的那张牌。放在 /s/ 下面：美国站前面的 Caddy 只放行列出来的几种路径；/y/ 是刚上线那会儿发出去的旧链接（牌名和 public/us/js/year.js 的 CARDS 一致）
      m = p.match(/^\/(?:s\/2027-|y\/)([a-z]{3,12})\/?$/);
      if (m) {
        const y = YEAR_CARDS[m[1]]; if (!y) return null;
        const name = say(lg, y[0], y[1], y[2]);
        return sharePage(req, hz(lg, say(lg, `My 2027 card: ${name}`, `我的 2027 是「${name}」`, `Mi carta de 2027: ${name}`)), hz(lg, say(lg, 'Ten cards. One is yours. Which one are you?', '一共十张，有一张是你的。你抽到哪一张？', 'Diez cartas. Una es tuya. ¿Cuál eres tú?')), `${homePath}art/year/og-${m[1]}.jpg`, `${homePath}${q}#/year?c=${m[1]}`, null, lg);
      }
      // 送出去的福袋：预览里写是谁送的，不写祝福（打开才看得到）；打开后还是应用里的 ?gift=
      m = p.match(/^\/s\/gift-([A-Za-z0-9_-]{10,40})\/?$/);
      if (m) {
        const g = db.get('SELECT from_name FROM pouch_gifts WHERE token = ? AND sent_at IS NOT NULL', m[1]), who = g?.from_name || say(lg, 'A friend', hz(lg, '一位朋友'), 'Alguien');
        return sharePage(req, say(lg, `${who} sent you a lucky pouch`, `${who}${hz(lg, '送你一个好运福袋')}`, `${who} te envió una bolsita de la suerte`),
          hz(lg, say(lg, 'Shake it open and see which one you get.', '摇一摇，看看你开出哪一款。', 'Agítala y descubre cuál te toca.')), `${homePath}art/luck/og-gift.jpg`, `${homePath}${q ? q + '&' : '?'}gift=${m[1]}`, null, lg);
      }
      m = p.match(/^\/i\/([A-Za-z0-9]{4,12})\/?$/);
      if (m) {
        const inv = db.get("SELECT * FROM users WHERE invite_code = ? AND status = 'active'", m[1].toUpperCase());
        const x = inv && inv.birth_date ? pillar(chartOf(inv).pillars[2]) : null;
        const who = inv?.nickname && !/[一-鿿]/.test(inv.nickname) ? inv.nickname : 'A friend';
        if (zh) {
          const z = x && (CL(lg).pillars.find((y) => y.cn === x.cn) || x), whoZ = inv?.nickname || '你的朋友';
          return sharePage(req, z ? `${whoZ}的日柱是「${z.name}」，你们俩会是怎样的一幅画？` : '朋友邀请你来 Flow Day',
            '每两个日柱都会组成一幅独一无二的画。填上你的生日，看看你们的那一幅。', z ? og(x.slug) : homePath + 'og-zh.jpg', `${homePath}${q}#/i/${m[1].toUpperCase()}`, null, lg);
        }
        if (lg === 'es') {
          const z = x && (CL('es').pillars.find((y) => y.cn === x.cn) || x), whoE = inv?.nickname && !/[一-鿿]/.test(inv.nickname) ? inv.nickname : 'Alguien';
          return sharePage(req, z ? `${whoE} es «${z.name}». ¿Qué pintura crearían juntos?` : 'Te invitaron a Flow Day',
            'Cada par de signos crea su propia pintura. Agrega tu fecha de nacimiento para ver la suya.', x ? og(x.slug) : homePath + 'og.jpg', `${homePath}${q}#/i/${m[1].toUpperCase()}`, null, lg);
        }
        return sharePage(req, x ? `${who} is a${/^[AEIOU]/.test(signName(x)) ? 'n' : ''} ${signName(x)}. What do you two make?` : 'You are invited to Flow Day',
          'Every pair of signs makes a painting of its own. Add your birthday to see yours.', x ? og(x.slug) : homePath + 'og.jpg', `${homePath}${q}#/i/${m[1].toUpperCase()}`);
      }
      return null;
    },
  };
}

// 美国版注册的年龄下限（COPPA：不满 13 岁不收集个人信息）
export function ageOf(date, now = new Date()) {
  const [y, m, d] = String(date).split('-').map(Number);
  let a = now.getUTCFullYear() - y;
  if (now.getUTCMonth() + 1 < m || (now.getUTCMonth() + 1 === m && now.getUTCDate() < d)) a--;
  return a;
}
