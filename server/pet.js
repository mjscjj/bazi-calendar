// 小伙伴（AI 的宠物形象）：按出生图里最弱的那个五行，给三只能补这个五行的、平常家里能养的宠物（猫狗鱼鸟兔……）。
// 免费：固定第一只，可以起名；专属会员（真付费）：三只里随便换，还能换装。
// 对话（server/chat.js）用它的名字和物种说话；页面上「问问 XX」的入口、对话框的头像都是它。

export const PETS = { 0: ['rabbit', 'budgie', 'guineapig'], 1: ['orangecat', 'corgi', 'pomeranian'], 2: ['golden', 'hamster', 'tortoise'], 3: ['whitecat', 'samoyed', 'sparrow'], 4: ['goldfish', 'turtle', 'poodle'] }; // 0木 1火 2土 3金 4水，都是平常能养的
export const OUTFITS = ['scarf', 'crown', 'cape'];
const EL = ['Wood', 'Fire', 'Earth', 'Metal', 'Water'];

// 最缺的五行：力量最小的；一样小的先挑喜用里的
export function weakest(c) {
  const f = c.force;
  return [0, 1, 2, 3, 4].sort((a, b) => (f[a] - f[b]) || ((c.xi.includes(a) ? 0 : 1) - (c.xi.includes(b) ? 0 : 1)) || a - b)[0];
}

export function petOf(u, c, paid) {
  const el = weakest(c), options = PETS[el];
  const kind = paid && options.includes(u.pet_kind) ? u.pet_kind : options[0];
  const outfit = paid && OUTFITS.includes(u.pet_outfit) ? u.pet_outfit : null;
  const sum = c.force.reduce((a, b) => a + b, 0) || 1, mix = Object.fromEntries(c.force.map((v, i) => [EL[i], Math.round((v / sum) * 100)])); // 五行各占多少，宠物页画成条
  return { el: EL[el], mix, options, kind, name: u.pet_name || null, outfit, canChange: !!paid };
}

export function registerPet({ route, db, requireUser, chartOf, paidPlus, HttpError, bad }) {
  const out = (u) => petOf(u, chartOf(u), paidPlus(u));
  route('GET', '/api/pet', async ({ req }) => { const u = requireUser(req); if (!u.birth_date) throw new HttpError(409, '请先填写出生信息', { error: 'need_birth' }); return { pet: out(u) }; });
  route('PUT', '/api/pet', async ({ req, body }) => {
    const u = requireUser(req); if (!u.birth_date) throw new HttpError(409, '请先填写出生信息', { error: 'need_birth' });
    const cur = out(u), paid = paidPlus(u);
    if (body.name !== undefined) {
      const name = String(body.name || '').replace(/\s+/g, ' ').trim();
      if ([...name].length > 12) throw bad('名字最多 12 个字');
      db.run('UPDATE users SET pet_name = ? WHERE id = ?', name || null, u.id);
    }
    if (body.kind !== undefined || body.outfit !== undefined) {
      if (!paid) throw new HttpError(402, '换宠物和换装是专属会员的功能', { error: 'need_plus' });
      if (body.kind !== undefined) { if (!cur.options.includes(body.kind)) throw bad('没有这只'); db.run('UPDATE users SET pet_kind = ? WHERE id = ?', body.kind, u.id); }
      if (body.outfit !== undefined) { if (body.outfit !== null && !OUTFITS.includes(body.outfit)) throw bad('没有这套'); db.run('UPDATE users SET pet_outfit = ? WHERE id = ?', body.outfit, u.id); }
    }
    return { pet: out(db.get('SELECT * FROM users WHERE id = ?', u.id)) };
  });
  return { petFor: out };
}
