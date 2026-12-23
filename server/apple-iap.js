// StoreKit 2. Apple signs each transaction independently. A notification may arrive
// before the device, after a later renewal, or several times.
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Environment, SignedDataVerifier, Type, VerificationStatus } from '@apple/app-store-server-library';

const bundle = 'zone.mindflow.flowday';
const plans = new Map([
  [bundle + '.plus.monthly', 'monthly'],
  [bundle + '.plus.yearly', 'yearly'],
  [bundle + '.name', 'name'],
]);
const prod = Environment.PRODUCTION,
  sandbox = Environment.SANDBOX;
const roots = [readFileSync(new URL('./AppleRootCA-G3.pem', import.meta.url))];
const verifiers = new Map([prod, sandbox].map(e => [e, new SignedDataVerifier(roots, true, e, bundle, 6848499195)]));

async function verify(method, jws) {
  // An untrusted hint selects one of two strict verifiers. Never allow the
  // library's unsigned Xcode/LocalTesting modes on the server.
  const hint = JSON.parse(Buffer.from(jws.split('.')[1], 'base64url'));
  const env = method === 'verifyAndDecodeNotification' ? (hint.data?.environment ?? hint.summary?.environment) : hint.environment;
  if (!verifiers.has(env)) throw new Error('Unexpected App Store environment');
  return verifiers.get(env)[method](jws);
}

export function appleIAP({ db, HttpError, verifyApple = verify }) {
  const reject = () => {
    throw new HttpError(400, 'Invalid App Store transaction.', { error: 'invalid_apple' });
  };
  const conflict = () => {
    throw new HttpError(409, 'Purchase belongs to another account.', { error: 'apple_account' });
  };
  async function decode(method, jws) {
    if (typeof jws !== 'string' || !jws || jws.length > 60000) reject();
    try {
      return await verifyApple(method, jws);
    } catch (e) {
      if (e?.status === VerificationStatus.RETRYABLE_VERIFICATION_FAILURE) throw new HttpError(503, 'Try again later.');
      reject();
    }
  }

  function account(uid) {
    db.run('INSERT OR IGNORE INTO iap_accounts(user_id,token) VALUES(?,?)', uid, randomUUID());
    return db.get('SELECT token FROM iap_accounts WHERE user_id=?', uid).token;
  }

  const holder = token => token && db.get('SELECT user_id FROM iap_accounts WHERE token=?', token.toLowerCase())?.user_id;
  // Whose subscription it is now: the one who bought last.
  const chainOwner = (env, original) =>
    db.get('SELECT user_id FROM iap_transactions WHERE env=? AND original=? ORDER BY purchased DESC LIMIT 1', env, original)?.user_id;

  function record(tx, renewal, uid) {
    const env = tx.environment,
      plan = plans.get(tx.productId),
      sub = plan !== 'name';
    const id = tx.transactionId,
      original = tx.originalTransactionId;
    if (
      !plan ||
      ![prod, sandbox].includes(env) ||
      tx.bundleId !== bundle ||
      !id ||
      !original ||
      tx.type !== (sub ? Type.AUTO_RENEWABLE_SUBSCRIPTION : Type.NON_CONSUMABLE) ||
      !Number.isSafeInteger(tx.signedDate) ||
      !Number.isSafeInteger(tx.purchaseDate) ||
      (sub && !Number.isSafeInteger(tx.expiresDate))
    )
      reject();
    const previous = db.get('SELECT original,user_id FROM iap_transactions WHERE env=? AND id=?', env, id);
    if (previous && previous.original !== original) reject();
    // Apple keeps one original ID per Apple Account, so a lapsed subscription bought again from another Flow Day
    // account continues the same chain: the signed token of each purchase says whose it is.
    // A token nobody has any more belonged to a deleted account; the signed-in person whose device holds the purchase
    // may take it over. Without a token a transaction can never be claimed by the first person to replay it.
    const mapped = holder(tx.appAccountToken);
    const user = previous?.user_id || mapped || chainOwner(env, original) || (tx.appAccountToken && uid);
    if (!user || (mapped && mapped !== user) || (uid && user !== uid)) conflict();
    db.run(
      `INSERT INTO iap_transactions(env,id,original,user_id,plan,purchased,expires,revoked,signed,price,currency)
       VALUES(?,?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT(env,id) DO UPDATE SET expires=excluded.expires, revoked=excluded.revoked, signed=excluded.signed
       WHERE excluded.signed>iap_transactions.signed OR (excluded.signed=iap_transactions.signed AND excluded.revoked=1)`,
      env,
      id,
      original,
      user,
      plan,
      tx.purchaseDate,
      tx.expiresDate ?? null,
      Number(!!(tx.revocationDate || tx.isUpgraded)),
      tx.signedDate,
      tx.price ?? null,
      tx.currency ?? null,
    );
    if (renewal) {
      if (!sub || renewal.originalTransactionId !== original || renewal.environment !== env) reject();
      saveRenewal(renewal);
    }
  }

  function saveRenewal(r, uid) {
    if (!r.originalTransactionId || !Number.isSafeInteger(r.signedDate) || ![0, 1].includes(r.autoRenewStatus)) reject();
    // sent by a device on its own: only for the account that holds the subscription now
    if (uid && (chainOwner(r.environment, r.originalTransactionId) !== uid || (holder(r.appAccountToken) || uid) !== uid)) conflict();
    db.run(
      `INSERT INTO iap_renewal(env,original,auto,grace,signed,next_plan,retry,renewal_price,renewal_currency) VALUES(?,?,?,?,?,?,?,?,?)
      ON CONFLICT(env,original) DO UPDATE SET auto=excluded.auto,grace=excluded.grace,signed=excluded.signed,next_plan=excluded.next_plan,
      retry=excluded.retry,renewal_price=excluded.renewal_price,renewal_currency=excluded.renewal_currency
      WHERE excluded.signed>iap_renewal.signed`,
      r.environment,
      r.originalTransactionId,
      r.autoRenewStatus,
      r.gracePeriodExpiresDate ?? 0,
      r.signedDate,
      plans.get(r.autoRenewProductId) ?? null,
      Number(!!r.isInBillingRetryPeriod),
      r.renewalPrice ?? null,
      r.currency ?? null,
    );
  }

  function status(uid, testSession, u) {
    const rows = db.all(
      `SELECT t.*,r.auto,r.next_plan,r.retry,r.renewal_price,r.renewal_currency,coalesce(r.grace,0) AS grace FROM iap_transactions t
      LEFT JOIN iap_renewal r USING(env,original)
      WHERE user_id=? AND (env='Production' OR ?) ORDER BY purchased DESC`,
      uid,
      Number(testSession),
    );
    const now = Date.now();
    // A grace period belongs only to the latest period of its original transaction.
    // In particular a refund must not revive an earlier expired payment.
    const seen = new Set();
    for (const row of rows) {
      const key = row.env + ':' + row.original;
      if (seen.has(key)) row.grace = 0;
      seen.add(key);
    }
    const active = rows.filter(x => !x.revoked && x.plan !== 'name' && Math.max(x.expires, x.grace) > now);
    const current = active.find(x => x.env === prod) || active[0];
    // The yearly plan includes one Chinese name; it is claimed on that purchase, so a refund takes it back.
    const year = active.find(x => x.plan === 'yearly' && x.env === prod) || active.find(x => x.plan === 'yearly');
    if (year) {
      u.claimAppleName = () =>
        db.run('UPDATE iap_transactions SET name_claimed=1 WHERE env=? AND id=? AND revoked=0', year.env, year.id);
    }
    const sub = current || rows.find(x => x.plan !== 'name' && !x.revoked);
    return {
      plan: sub?.plan,
      active: !!current,
      test: sub?.env === sandbox,
      retry: !!sub?.retry,
      renewalPrice: sub?.renewal_price,
      renewalCurrency: sub?.renewal_currency,
      auto: sub?.auto == null ? null : !!sub.auto,
      nextPlan: sub?.next_plan,
      until: sub ? new Date(Math.max(sub.expires, sub.grace)).toISOString() : null,
      name: rows.some(x => (x.plan === 'name' || x.name_claimed) && !x.revoked),
      history: rows
        .slice(0, 30)
        .map(x => ({
          plan: x.plan,
          date: x.purchased,
          revoked: !!x.revoked,
          test: x.env === sandbox,
          price: x.price,
          currency: x.currency,
        })),
    };
  }
  function attach(u, session) {
    const a = status(u.id, session?.iap_test === 1, u);
    u.iap = a;
    if (a.active && (!u.member_until || a.until > u.member_until)) {
      u.member_until = a.until;
    }
    return u;
  }

  function register({ route, requireUser, sessionOf, limit, enabled }) {
    route('GET', '/api/pay/apple/account', async ({ req }) => {
      const u = requireUser(req);
      return { appAccountToken: account(u.id), enabled: enabled(req), userId: u.id };
    });
    route('POST', '/api/pay/apple/sync', async ({ req, body }) => {
      const u = requireUser(req);
      if (!limit('iap:' + u.id, 180, 60000)) throw new HttpError(429, 'Try again later.');
      const tx = body.jws ? await decode('verifyAndDecodeTransaction', body.jws) : null;
      const r = body.renewal ? await decode('verifyAndDecodeRenewalInfo', body.renewal) : null;
      if (!tx && !r) reject();
      db.tx(() => {
        if (tx) {
          record(tx, r, u.id);
          if (tx.environment === sandbox)
            db.run('UPDATE sessions SET iap_test=1 WHERE token_hash=? AND user_id=?', sessionOf(req, 'user')?.token_hash ?? '', u.id);
        } else saveRenewal(r, u.id);
      });
      return { transactionId: tx?.transactionId };
    });
    route('POST', '/api/pay/apple/notifications', async ({ body }) => {
      const note = await decode('verifyAndDecodeNotification', body.signedPayload);
      const d = note.data;
      if (!d?.signedTransactionInfo) return { ok: true };
      const tx = await decode('verifyAndDecodeTransaction', d.signedTransactionInfo);
      if (d.environment !== tx.environment) reject();
      const r = d.signedRenewalInfo ? await decode('verifyAndDecodeRenewalInfo', d.signedRenewalInfo) : null;
      db.tx(() => record(tx, r));
      return { ok: true };
    });
  }
  return { attach, register };
}
