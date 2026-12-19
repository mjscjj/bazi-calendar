// 用 Google / Apple / Facebook 登录（OAuth 授权码流程），以及邮件里的登录链接（us-site.js 发信，账号匹配走这里的 settle）。哪家配齐了环境变量就开哪家，前端只显示开着的按钮（/api/me 的 oauth）。
//   Google：GOOGLE_CLIENT_ID、GOOGLE_CLIENT_SECRET
//   Apple：APPLE_SERVICES_ID（Services ID，就是 client_id）、APPLE_TEAM_ID、APPLE_KEY_ID、APPLE_PRIVATE_KEY（.p8 原文，换行可写成 \n）
//   Facebook：FACEBOOK_APP_ID、FACEBOOK_APP_SECRET
// Google 和 Apple 的邮箱是验证过的，能认领同邮箱的老账号；Facebook 不保证邮箱验证过，只用来建新号，同邮箱已有账号时请他用原来的方式登录
// 1. 前端 POST /api/auth/<家>/start，带上访客的生日、邀请码等（新用户靠它建号），拿到授权地址跳过去
// 2. 跳回 /api/auth/<家>/callback（Google 是 GET；Apple 是表单 POST），用授权码换身份，
//    按「绑过的这个账号 → 同邮箱的老账号 → 新建」登录
// 3. 跳回首页，地址里的 ?auth= 告诉前端结果（ok / new / young / disabled / fail / cancel / exists / noemail）
import crypto from 'node:crypto';
import { createRemoteJWKSet, customFetch, jwtVerify } from 'jose';
import { LANG_CODES } from './us-site.js';

const TTL = 10 * 60000;
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
// 能证明邮箱归属的几种：账号第一次被它们认领时，清掉之前可能是别人抢注留下的密码和 Facebook 绑定。
// email＝点了发到这个邮箱的登录链接、或用重设密码邮件设过密码（us-site.js）
const VERIFIED = ['google', 'apple', 'email'];
const claims = (jwt) => JSON.parse(Buffer.from(String(jwt).split('.')[1] || '', 'base64url').toString('utf8'));

function providers(env) {
  const list = {};
  if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) list.google = {
    method: 'GET', issuers: ['accounts.google.com', 'https://accounts.google.com'], clientId: env.GOOGLE_CLIENT_ID, tokenUrl: 'https://oauth2.googleapis.com/token',
    // no prompt=select_account: someone signed in to one Google account who has said yes before comes straight back,
    // without an account-picker page; with several accounts Google asks which one anyway. After signing out of Flow Day
    // in this browser the start asks for the picker once (pick), so switching accounts stays possible
    authUrl: (q, lang) => 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({ ...q, response_type: 'code', scope: 'openid email profile', hl: { zh: 'zh-CN', 'zh-Hant': 'zh-TW', es: 'es-419' }[lang] || 'en' }),
    secret: () => env.GOOGLE_CLIENT_SECRET,
  };
  if ((env.APPLE_SERVICES_ID || env.APPLE_BUNDLE_ID) && env.APPLE_TEAM_ID && env.APPLE_KEY_ID && env.APPLE_PRIVATE_KEY) {
    const key = crypto.createPrivateKey(env.APPLE_PRIVATE_KEY.replace(/\\n/g, '\n'));
    list.apple = {
      method: 'POST', issuers: ['https://appleid.apple.com'], clientId: env.APPLE_SERVICES_ID, tokenUrl: 'https://appleid.apple.com/auth/token',
      // 要姓名或邮箱时 Apple 只肯用表单 POST 跳回来
      authUrl: (q, lang) => 'https://appleid.apple.com/auth/authorize?' + new URLSearchParams({ ...q, response_type: 'code', response_mode: 'form_post', scope: 'email', locale: { zh: 'zh_CN', 'zh-Hant': 'zh_TW', es: 'es_US' }[lang] || 'en_US' }),
      // client_secret 是我们用 Apple 给的私钥签的短期 JWT（ES256）
      secret: (client = env.APPLE_SERVICES_ID) => {
        const now = Math.floor(Date.now() / 1000), head = b64({ alg: 'ES256', kid: env.APPLE_KEY_ID });
        const body = b64({ iss: env.APPLE_TEAM_ID, iat: now, exp: now + 300, aud: 'https://appleid.apple.com', sub: client });
        return `${head}.${body}.${crypto.sign('sha256', Buffer.from(`${head}.${body}`), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
      },
    };
  }
  if (env.FACEBOOK_APP_ID && env.FACEBOOK_APP_SECRET) list.facebook = {
    method: 'GET', clientId: env.FACEBOOK_APP_ID, unverifiedEmail: true,
    // 不带版本号：用应用后台设的默认 Graph 版本，省得版本过期。rerequest：上次没给邮箱的人再点时，Facebook 会重新问一次邮箱权限
    authUrl: (q) => 'https://www.facebook.com/dialog/oauth?' + new URLSearchParams({ ...q, response_type: 'code', scope: 'email,public_profile', auth_type: 'rerequest' }),
    // Facebook 网页登录不给 id_token：授权码换访问令牌（HTTPS、带密钥），再用它查本人的 id 和邮箱
    identity: async (get, code, redirectUri) => {
      const tk = await get('https://graph.facebook.com/oauth/access_token?' + new URLSearchParams({ client_id: env.FACEBOOK_APP_ID, client_secret: env.FACEBOOK_APP_SECRET, redirect_uri: redirectUri, code }), { signal: AbortSignal.timeout(10000) });
      const t = await tk.json().catch(() => ({}));
      if (!tk.ok || !t.access_token) throw new Error(`换令牌失败 ${tk.status} ${t.error?.message || ''}`);
      const proof = crypto.createHmac('sha256', env.FACEBOOK_APP_SECRET).update(t.access_token).digest('hex');
      const r = await get('https://graph.facebook.com/me?' + new URLSearchParams({ fields: 'id,email', access_token: t.access_token, appsecret_proof: proof }), { signal: AbortSignal.timeout(10000) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.id) throw new Error(`查身份失败 ${r.status} ${d.error?.message || ''}`);
      return { sub: String(d.id), email: d.email };
    },
  };
  return list;
}

export function registerOAuth({ route, requireUser, db, env, log, limit, HttpError, publicBase, home, cookies, setCookie, signIn, createUser, connectFriend, validBirth, ageOf, nowIso, fetch: get = globalThis.fetch }) {
  const P = providers(env);
  const appleNative = !!(P.apple && env.APPLE_BUNDLE_ID && /^[a-f0-9]{64}$/i.test(env.APPLE_GRANT_KEY || ''));
  const linked = (uid) => db.all('SELECT DISTINCT provider FROM oauth_links WHERE user_id = ?', uid).map(r => r.provider);
  const pending = new Map(); // state → 发起时带来的资料，10 分钟内用一次
  const callbackUrl = (req, name) => `${publicBase(req)}/api/auth/${name}/callback`;
  const token = () => crypto.randomBytes(24).toString('base64url');
  const cookieOf = (name) => `lrl_${name[0]}`; // lrl_g / lrl_a / lrl_f
  // Apple 是从 appleid.apple.com 表单 POST 回来的，跨站 POST 只带 SameSite=None 的 cookie
  const sameSite = (p) => (p.method === 'POST' ? 'None' : 'Lax');

  route('POST', '/api/auth/:provider/start', async ({ req, res, body, ip, params }) => {
    const name = params.provider, p = P[name];
    const native = body.native === true && (name === 'google' || name === 'apple');
    const available = native && name === 'apple' ? appleNative : p?.clientId;
    if (!available) throw new HttpError(404, '没有开这种登录');
    if (!limit('oauth:' + ip, 30, 15 * 60000)) throw new HttpError(429, '尝试太频繁，请稍后再试');
    let birth = null;
    if (body.birth && body.agree) { try { birth = validBirth(body.birth); } catch { birth = null; } }
    const next = typeof body.next === 'string' && /^#\/[\w\-/?=&.%]{0,100}$/.test(body.next) ? body.next : '#/today';
    const lang = LANG_CODES.includes(body.lang) ? body.lang : null;
    const state = token(), nonce = token(), now = Date.now();
    for (const [k, v] of pending) if (now - v.at > TTL) pending.delete(k);
    const linkUid = native && name === 'apple' && body.link === true ? requireUser(req).id : null;
    if (body.linkUid !== undefined && body.linkUid !== linkUid) throw new HttpError(409, '账号已变更，请重新打开设置。');
    pending.set(state, { name, native, linkUid, nonce, at: now, birth, next, invite: body.invite, anonId: body.anonId, lang });
    if (native) {
      // The app gets a challenge for the native SDK. Only the initiating WebView holds the lookup key.
      setCookie(res, cookieOf(name) + '_native', state, TTL / 1000);
      return { nonce };
    }
    setCookie(res, cookieOf(name), nonce, TTL / 1000, sameSite(p)); // 跳回来时核对是同一个浏览器发起的
    // pick: this browser signed out before (often to switch accounts): Google shows its account picker this once
    const pick = name === 'google' && body.pick === true ? { prompt: 'select_account' } : {};
    return { url: p.authUrl({ client_id: p.clientId, redirect_uri: callbackUrl(req, name), state, ...pick }, lang || req.headers['x-lang']) };
  });

  // Require a signed credential bound to this WebView's single-use request.
  const keys = {
    google: createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'), { [customFetch]: get }),
    apple: createRemoteJWKSet(new URL('https://appleid.apple.com/auth/keys'), { [customFetch]: get }),
  };
  for (const name of ['google', 'apple']) {
    route('POST', '/api/auth/' + name + '/native', async ({ req, res, body }) => {
      const cookie = cookieOf(name) + '_native';
      const state = cookies(req)[cookie], st = pending.get(state);
      if (!st?.native || st.name !== name || Date.now() - st.at > TTL) return { auth: 'fail' };
      pending.delete(state);
      setCookie(res, cookie, '', 0);
      const apple = name === 'apple', client = apple ? env.APPLE_BUNDLE_ID : P.google.clientId;
      let payload, grant;
      try {
        ({ payload } = await jwtVerify(body.idToken, keys[name], {
          algorithms: ['RS256'], issuer: P[name].issuers, audience: client,
          requiredClaims: ['exp', 'sub', 'iat', 'nonce'],
        }));
        if (payload.nonce !== st.nonce || typeof payload.sub !== 'string' || !payload.sub) return { auth: 'fail' };
        if (apple) {
          if (!body.authorizationCode) return { auth: 'fail' };
          const tokens = await applePost('token', client, { code: body.authorizationCode, grant_type: 'authorization_code' });
          const proof = claims(tokens.id_token);
          if (proof.sub !== payload.sub || proof.aud !== client || proof.iss !== payload.iss ||
              !(proof.exp * 1000 > Date.now()) || !tokens.refresh_token) return { auth: 'fail' };
          grant = seal(payload.sub, tokens.refresh_token);
        }
      } catch (e) {
        log.error(`[oauth:${name}-native] ${e.code || 'verification failed'}`);
        return { auth: 'fail' };
      }
      if (!apple) return settle(name, st, payload, res);
      const sub = payload.sub;
      let result;
      if (st.linkUid) {
        const u = requireUser(req);
        if (u.id !== st.linkUid) return { auth: 'fail' };
        const providers = linked(u.id);
        if (!providers.some(k => VERIFIED.includes(k))) return { auth: 'verify' };
        if (providers.includes('apple') || db.get("SELECT 1 FROM oauth_links WHERE provider='apple' AND sub=?", sub))
          return { auth: 'conflict' };
        const email = String(payload.email || '').trim().toLowerCase();
        if (email && db.get('SELECT 1 FROM users WHERE username=? AND id<>?', email, u.id)) return { auth: 'conflict' };
        db.run("INSERT INTO oauth_links(provider,sub,user_id,email,created_at) VALUES('apple',?,?,?,?)", sub, u.id, email, nowIso());
        result = { auth: 'linked' };
      } else {
        result = settle(name, st, payload, res);
      }
      if (['ok', 'new', 'linked'].includes(result.auth)) {
        db.run(`INSERT OR REPLACE INTO apple_grants(sub,user_id,client,sealed)
          SELECT sub,user_id,?,? FROM oauth_links WHERE provider='apple' AND sub=?`, client, grant, sub);
      }
      return result;
    });
  }

  async function applePost(action, client, params) {
    const r = await get('https://appleid.apple.com/auth/' + action, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: client, client_secret: P.apple.secret(client), ...params }).toString(),
      signal: AbortSignal.timeout(10000),
    });
    if (!r.ok) throw new Error('Apple ' + action + ' failed');
    if (action === 'token') return r.json();
  }
  // Separate key so rotating Apple's signing key doesn't invalidate existing grants.
  function seal(sub, token) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', Buffer.from(env.APPLE_GRANT_KEY, 'hex'), iv);
    cipher.setAAD(Buffer.from(sub));
    return Buffer.concat([iv, cipher.update(token), cipher.final(), cipher.getAuthTag()]).toString('base64');
  }
  async function revoke({ sub, client, sealed }) {
    try {
      const buf = Buffer.from(sealed, 'base64');
      const cipher = crypto.createDecipheriv('aes-256-gcm', Buffer.from(env.APPLE_GRANT_KEY, 'hex'), buf.subarray(0, 12));
      cipher.setAAD(Buffer.from(sub));
      cipher.setAuthTag(buf.subarray(-16));
      const token = Buffer.concat([cipher.update(buf.subarray(12, -16)), cipher.final()]).toString();
      await applePost('revoke', client, { token, token_type_hint: 'refresh_token' });
    } catch { log.error('[oauth:apple] Could not revoke grant on account deletion'); }
  }

  // 授权码直接向对方换 id_token（HTTPS、带密钥），按 OpenID 规范不用再验签，只核对签给谁、谁签的、过没过期
  async function identity(p, code, redirectUri) {
    if (!code) throw new Error('没有授权码');
    if (p.identity) return { c: await p.identity(get, code, redirectUri) };
    const r = await get(p.tokenUrl, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({ code, client_id: p.clientId, client_secret: p.secret(), redirect_uri: redirectUri, grant_type: 'authorization_code' }).toString(),
      signal: AbortSignal.timeout(10000),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.id_token) throw new Error(`换身份失败 ${r.status} ${d.error || ''} ${d.error_description || ''}`);
    const c = claims(d.id_token);
    if (c.aud !== p.clientId || !p.issuers.includes(c.iss) || !c.sub || !(c.exp * 1000 > Date.now())) throw new Error('身份信息对不上');
    return { c, refresh: d.refresh_token };
  }

  async function callback(name, req, res, q) {
    const go = (auth, hash = '#/signin') => ({ __redirect: `${home}?auth=${auth}&via=${name}${hash}` });
    const p = P[name];
    if (!p?.clientId) throw new HttpError(404, '没有开这种登录');
    const state = q.get('state') || '', st = pending.get(state);
    pending.delete(state);
    const sameBrowser = st && !st.native && st.name === name && cookies(req)[cookieOf(name)] === st.nonce;
    setCookie(res, cookieOf(name), '', 0, sameSite(p));
    if (q.get('error')) return go('cancel', sameBrowser && (st.birth || st.next === '#/plus') ? st.next : '#/signin'); // 在对方页面上点了取消
    if (!st || Date.now() - st.at > TTL || !sameBrowser) return go('fail');
    let c, refresh;
    try { ({ c, refresh } = await identity(p, q.get('code'), callbackUrl(req, name))); } catch (e) { log.error(`[oauth:${name}] ${e.message}`); return go('fail'); }
    const r = settle(name, st, c, res);
    // 网页上用 Apple 登录也留下加密的授权令牌，注销时和 App 里一样向 Apple 撤销；App 里已经留过的不覆盖
    if (name === 'apple' && refresh && /^[a-f0-9]{64}$/i.test(env.APPLE_GRANT_KEY || '') && ['ok', 'new'].includes(r.auth)) {
      db.run(`INSERT OR IGNORE INTO apple_grants(sub,user_id,client,sealed)
        SELECT sub,user_id,?,? FROM oauth_links WHERE provider='apple' AND sub=?`, p.clientId, seal(c.sub, refresh), c.sub);
    }
    return go(r.auth, r.next);
  }

  // 第三方或邮件链接证明了身份 c（sub、email、email_verified）之后：按「绑过的这个账号 → 同邮箱的老账号 → 新建」登录。
  // st 是发起时带来的资料（birth、next、invite、anonId、lang）。返回 auth（ok / new / young / disabled / exists / noemail / fail）、
  // 跳去哪（next），cleared＝这次认领清掉了账号原来的密码
  function settle(name, st, c, res) {
    const p = P[name] || {}, out = (auth, next = '#/signin', cleared = false) => ({ auth, next, cleared });
    const verified = c.email_verified === true || c.email_verified === 'true';
    const email = verified || p.unverifiedEmail ? String(c.email || '').trim().toLowerCase() : '';
    let uid = db.get('SELECT user_id FROM oauth_links WHERE provider = ? AND sub = ?', name, c.sub)?.user_id, isNew = false, cleared = false;
    if (!uid && email) {
      const old = db.get('SELECT id, status FROM users WHERE username = ?', email);
      // 邮箱没验证过（Facebook）：不认领同邮箱的老账号，请他用原来的方式登录
      if (old && !verified) return out('exists');
      if (old && old.status !== 'active') return out('disabled'); // 停用的账号不认领，也不动它的密码和绑定
      if (old) {
        // 用这个邮箱注册过：进那个账号。邮箱注册不验证邮箱、Facebook 也不保证，可能是别人抢先用这个邮箱建的；所以这个账号
        // 第一次被已验证邮箱认领时（还没绑过 Google / Apple），清掉密码和 Facebook 绑定、让别处的登录全部失效，只认能证明邮箱归属的人。
        // 原主人可以用「忘记密码」再设密码
        uid = old.id;
        if (!db.get(`SELECT 1 x FROM oauth_links WHERE user_id = ? AND provider IN (${VERIFIED.map(() => '?').join(',')})`, uid, ...VERIFIED)) {
          cleared = !!db.get("SELECT 1 x FROM users WHERE id = ? AND pass_hash != ''", uid);
          db.run("UPDATE users SET pass_hash = '' WHERE id = ?", uid);
          db.run("DELETE FROM sessions WHERE kind = 'user' AND user_id = ?", uid);
          db.run('DELETE FROM password_resets WHERE user_id = ?', uid);
          db.run('DELETE FROM oauth_links WHERE user_id = ?', uid);
        }
      }
    }
    if (!uid) {
      if (!email) return out(p.unverifiedEmail ? 'noemail' : 'fail'); // Facebook 用手机号注册、或不肯给邮箱：建不了号
      if (st.birth && env.US_EDITION === '1' && ageOf(st.birth.date) < 13) return out('young', '#/');
      // 没有密码；想要可以用「忘记密码」设一个。还没测过生日（直接点了「登录」）也建号：登录后前端进「补生日」页（needbirth），不让人白走一趟再来一次
      uid = createUser({ username: email, passHash: '', birth: st.birth, lang: st.lang, invite: st.invite, anonId: st.anonId });
      isNew = true;
    }
    const u = db.get('SELECT * FROM users WHERE id = ?', uid);
    if (!u) return out('fail');
    if (u.status !== 'active') return out('disabled');
    db.run('INSERT OR IGNORE INTO oauth_links(provider, sub, user_id, email, created_at) VALUES(?,?,?,?,?)', name, c.sub, uid, email, nowIso());
    db.run('UPDATE users SET failed_logins = 0, locked_until = NULL, last_seen_at = ? WHERE id = ?', nowIso(), uid);
    if (!isNew && st.invite) connectFriend(uid, st.invite, st.anonId); // 老账号从朋友的邀请链接进来：连上（新账号建号时已经连了）
    signIn(res, uid);
    return out(isNew ? 'new' : 'ok', st.next, cleared);
  }
  route('GET', '/api/auth/:provider/callback', async ({ req, res, q, params }) => callback(params.provider, req, res, q));
  route('POST', '/api/auth/:provider/callback', async ({ req, res, rawBody, params }) => callback(params.provider, req, res, new URLSearchParams(rawBody)));

  return { list: Object.keys(P).filter(k => P[k].clientId), settle, appleNative, linked, revoke };
}
