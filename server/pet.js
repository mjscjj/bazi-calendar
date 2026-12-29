// 小伙伴（AI 的宠物形象）：30 只平常家里能养的宠物（猫狗鱼鸟兔……），每只有五行（看毛色、习性）和性子。
// 挑三只：一猫一狗一只别的（鱼鸟兔鼠龟），每类先补最缺的五行，再看合不合日柱的性子（日干给一样、日支给一样，
// 日支那样是「想要什么样的伙伴」，分量重）。第一只一定补得上最缺的五行（只有缺木时猫里没有木的，那只猫就排后面）。
// 免费：固定第一只，可以起名；专属会员（真付费）：三只里随便换，还能换装。
// 对话（server/chat.js）用它的名字和物种说话；页面上「找 XX 聊聊」的入口、对话框的头像都是它。

// 0木 1火 2土 3金 4水；性子：gentle 温柔 quiet 安静 cuddly 粘人 cheerful 开朗 lively 活泼 smart 聪明 regal 有气场 steady 稳重 free 独立 loyal 忠诚
export const PET = {
  rabbit: [0, 'gentle quiet'], budgie: [0, 'lively cheerful smart'], guineapig: [0, 'gentle cuddly'], cockatiel: [0, 'cuddly cheerful'], bordercollie: [0, 'smart lively loyal'],
  orangecat: [1, 'cuddly cheerful'], corgi: [1, 'cheerful lively loyal'], pomeranian: [1, 'lively regal'], shiba: [1, 'free regal loyal'], gecko: [1, 'quiet free'],
  golden: [2, 'gentle cuddly cheerful loyal'], hamster: [2, 'quiet gentle'], tortoise: [2, 'steady quiet'], pug: [2, 'steady gentle cuddly loyal'], ragdoll: [2, 'cuddly gentle quiet'],
  whitecat: [3, 'regal quiet'], samoyed: [3, 'cheerful regal'], sparrow: [3, 'gentle quiet'], bichon: [3, 'cheerful cuddly'], siamese: [3, 'smart lively'], chinchilla: [3, 'quiet free'], russianblue: [3, 'regal quiet free'],
  goldfish: [4, 'quiet steady'], turtle: [4, 'steady free'], poodle: [4, 'smart regal loyal'], koi: [4, 'steady regal'], betta: [4, 'regal free'], blackcat: [4, 'free smart'], bluecat: [4, 'quiet steady gentle'], husky: [4, 'lively free'],
};
const STEM_WANTS = { 甲: 'regal', 乙: 'gentle', 丙: 'cheerful', 丁: 'cuddly', 戊: 'steady', 己: 'gentle', 庚: 'free', 辛: 'regal', 壬: 'free', 癸: 'quiet' };
const BRANCH_WANTS = { 子: 'smart', 丑: 'quiet', 寅: 'lively', 卯: 'gentle', 辰: 'regal', 巳: 'smart', 午: 'cheerful', 未: 'cuddly', 申: 'lively', 酉: 'regal', 戌: 'loyal', 亥: 'steady' };
export const OUTFITS = ['scarf', 'crown', 'cape'];
const EL = ['Wood', 'Fire', 'Earth', 'Metal', 'Water'];

// 最缺的五行：力量最小的；一样小的先挑喜用里的
export function weakest(c) {
  const f = c.force;
  return [0, 1, 2, 3, 4].sort((a, b) => (f[a] - f[b]) || ((c.xi.includes(a) ? 0 : 1) - (c.xi.includes(b) ? 0 : 1)) || a - b)[0];
}
// 这个日柱的性子要什么样的伙伴，哪只多合（日支 2 分、日干 1 分）
export function fitOf(gz, kind) { const tags = PET[kind][1].split(' '); return (tags.includes(BRANCH_WANTS[gz[1]]) ? 2 : 0) + (tags.includes(STEM_WANTS[gz[0]]) ? 1 : 0); }
// 分数一样时按日柱和宠物算个固定的顺序，别让排在名单前面的那几只总被挑中
const tie = (gz, k) => { let h = 7; for (const ch of gz + k) h = (h * 31 + ch.codePointAt(0)) % 1000003; return h / 1000003; };
// 三只一定是三类：一只猫、一只狗、一只别的（鱼、鸟、兔鼠、龟蜥）。每类里先挑补得上最缺五行的，再看性子合不合、是不是喜用。
// 三只按这个分排，第一只（免费固定的那只）就是补得上最缺五行、性子又最合的
export const KIND_OF = (k) => (CATS.includes(k) ? 'cat' : DOGS.includes(k) ? 'dog' : 'other');
const CATS = ['orangecat', 'ragdoll', 'whitecat', 'siamese', 'russianblue', 'blackcat', 'bluecat'];
const DOGS = ['bordercollie', 'corgi', 'pomeranian', 'shiba', 'golden', 'pug', 'samoyed', 'bichon', 'poodle', 'husky'];
const OTHER_FIRST = 2;
export function pick3(c) {
  const gz = c.pillars[2], low = weakest(c), by = (f) => (a, b) => (f(b) - f(a)) || (tie(gz, a) - tie(gz, b));
  const score = (k) => (PET[k][0] === low ? 10 : 0) + fitOf(gz, k) + (c.xi.includes(PET[k][0]) ? 0.5 : 0);
  const best = (group) => Object.keys(PET).filter((k) => KIND_OF(k) === group).sort(by(score))[0];
  // 排第一的（免费那只）让「别的」那类更容易上：鱼鸟兔龟比猫狗少见，也更像「为你挑的」
  return ['cat', 'dog', 'other'].map(best).sort(by((k) => score(k) + (KIND_OF(k) === 'other' ? OTHER_FIRST : 0)));
}

export function petOf(u, c, paid) {
  const el = weakest(c), options = pick3(c);
  const kind = paid && options.includes(u.pet_kind) ? u.pet_kind : options[0];
  const outfit = paid && OUTFITS.includes(u.pet_outfit) ? u.pet_outfit : null;
  const sum = c.force.reduce((a, b) => a + b, 0) || 1, mix = Object.fromEntries(c.force.map((v, i) => [EL[i], Math.round((v / sum) * 100)])); // 五行各占多少，宠物页画成条
  return { el: EL[el], gz: c.pillars[2], xi: c.xi.map((i) => EL[i]), mix, options, els: Object.fromEntries(options.map((k) => [k, EL[PET[k][0]]])), kind, name: u.pet_name || null, outfit, wear: { h: u.pet_head || null, b: u.pet_body || null }, canChange: !!paid };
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
