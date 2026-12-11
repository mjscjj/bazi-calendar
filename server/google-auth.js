// 用 Google 登录（OAuth 授权码流程）。配了 GOOGLE_CLIENT_ID 和 GOOGLE_CLIENT_SECRET 才开，否则前端不显示按钮。
// 1. 前端 POST /api/auth/google/start，带上访客的生日、邀请码等（新用户靠它建号），拿到 Google 的授权地址跳过去
// 2. Google 跳回 /api/auth/google/callback：用授权码换身份，按「绑过的 Google 账号 → 同邮箱的老账号 → 新建」登录
// 3. 跳回首页，地址里的 ?auth= 告诉前端结果（ok / new / noaccount / young / disabled / fail / cancel）
import crypto from 'node:crypto';

const TTL = 10 * 60000;
const ISSUERS = ['accounts.google.com', 'https://accounts.google.com'];

export function registerGoogleAuth({ route, db, env, log, limit, HttpError, publicBase, home, cookies, setCookie, signIn, createUser, validBirth, ageOf, nowIso, fetch: get = globalThis.fetch }) {
  const id = env.GOOGLE_CLIENT_ID, secret = env.GOOGLE_CLIENT_SECRET, on = !!(id && secret);
  const pending = new Map(); // state → 发起时带来的资料，10 分钟内用一次
  const callbackUrl = (req) => publicBase(req) + '/api/auth/google/callback';
  const token = () => crypto.randomBytes(24).toString('base64url');

  route('POST', '/api/auth/google/start', async ({ req, res, body, ip }) => {
    if (!on) throw new HttpError(404, '没有开 Google 登录');
    if (!limit('google:' + ip, 30, 15 * 60000)) throw new HttpError(429, '尝试太频繁，请稍后再试');
    let birth = null;
    if (body.birth && body.agree) { try { birth = validBirth(body.birth); } catch { birth = null; } }
    const next = typeof body.next === 'string' && /^#\/[\w\-/?=&.%]{0,100}$/.test(body.next) ? body.next : '#/today';
    const state = token(), nonce = token(), now = Date.now();
    for (const [k, v] of pending) if (now - v.at > TTL) pending.delete(k);
    pending.set(state, { nonce, at: now, birth, next, invite: body.invite, anonId: body.anonId, lang: ['en', 'es', 'zh', 'zh-Hant'].includes(body.lang) ? body.lang : null });
    setCookie(res, 'lrl_g', nonce, TTL / 1000); // 跳回来时核对是同一个浏览器发起的
    const q = new URLSearchParams({ client_id: id, redirect_uri: callbackUrl(req), response_type: 'code', scope: 'openid email profile', state, prompt: 'select_account', hl: { zh: 'zh-CN', 'zh-Hant': 'zh-TW', es: 'es-419' }[body.lang || req.headers['x-lang']] || 'en' });
    return { url: 'https://accounts.google.com/o/oauth2/v2/auth?' + q };
  });

  // 授权码直接向 Google 换 id_token（HTTPS、带密钥），按 OpenID 规范不用再验签，只核对签给谁、谁签的、过没过期
  async function identity(code, redirectUri) {
    if (!code) throw new Error('没有授权码');
    const r = await get('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code, client_id: id, client_secret: secret, redirect_uri: redirectUri, grant_type: 'authorization_code' }).toString(),
      signal: AbortSignal.timeout(10000),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.id_token) throw new Error(`换身份失败 ${r.status} ${d.error || ''} ${d.error_description || ''}`);
    const c = JSON.parse(Buffer.from(String(d.id_token).split('.')[1] || '', 'base64url').toString('utf8'));
    if (c.aud !== id || !ISSUERS.includes(c.iss) || !c.sub || !(c.exp * 1000 > Date.now())) throw new Error('身份信息对不上');
    return c;
  }

  route('GET', '/api/auth/google/callback', async ({ req, res, q }) => {
    const go = (auth, hash = '#/signin') => ({ __redirect: `${home}?auth=${auth}${hash}` });
    const state = q.get('state') || '', st = pending.get(state);
    pending.delete(state);
    const sameBrowser = st && cookies(req).lrl_g === st.nonce;
    setCookie(res, 'lrl_g', '', 0);
    if (q.get('error')) return go('cancel'); // 在 Google 页面上点了取消
    if (!st || Date.now() - st.at > TTL || !sameBrowser) return go('fail');
    let c;
    try { c = await identity(q.get('code'), callbackUrl(req)); } catch (e) { log.error('[google] ' + e.message); return go('fail'); }
    const email = c.email_verified ? String(c.email || '').trim().toLowerCase() : '';
    let uid = db.get("SELECT user_id FROM oauth_links WHERE provider = 'google' AND sub = ?", c.sub)?.user_id, isNew = false;
    if (!uid && email) uid = db.get('SELECT id FROM users WHERE username = ?', email)?.id; // 用这个邮箱注册过：直接进那个账号
    if (!uid) {
      if (!email) return go('fail');
      if (!st.birth) return go('noaccount', '#/'); // 没有账号、也还没测过生日：先去首页测
      if (env.US_EDITION === '1' && ageOf(st.birth.date) < 13) return go('young', '#/');
      uid = createUser({ username: email, passHash: '', birth: st.birth, lang: st.lang, invite: st.invite, anonId: st.anonId }); // 没有密码；想要可以用「忘记密码」设一个
      isNew = true;
    }
    const u = db.get('SELECT * FROM users WHERE id = ?', uid);
    if (!u) return go('fail');
    if (u.status !== 'active') return go('disabled');
    db.run("INSERT OR IGNORE INTO oauth_links(provider, sub, user_id, email, created_at) VALUES('google',?,?,?,?)", c.sub, uid, email, nowIso());
    db.run('UPDATE users SET failed_logins = 0, locked_until = NULL, last_seen_at = ? WHERE id = ?', nowIso(), uid);
    signIn(res, uid);
    return go(isNew ? 'new' : 'ok', st.next);
  });

  return { on };
}
