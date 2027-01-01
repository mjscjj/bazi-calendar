// SQLite 存储（Node 自带 node:sqlite）。一个文件，启动时建表。
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  pass_hash TEXT NOT NULL,
  nickname TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  birth_date TEXT,
  birth_time TEXT,
  gender TEXT,
  xi_override TEXT,
  pro_mode INTEGER NOT NULL DEFAULT 0,
  member_until TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  failed_logins INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  created_at TEXT NOT NULL,
  last_seen_at TEXT
);
CREATE TABLE IF NOT EXISTS iap_accounts (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS iap_transactions (
  env TEXT NOT NULL, id TEXT NOT NULL, original TEXT NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan TEXT NOT NULL, purchased INTEGER NOT NULL, expires INTEGER, revoked INTEGER NOT NULL,
  signed INTEGER NOT NULL, price INTEGER, currency TEXT, name_claimed INTEGER DEFAULT 0, PRIMARY KEY(env,id)
);
CREATE INDEX IF NOT EXISTS iap_owner ON iap_transactions(user_id,purchased);
CREATE INDEX IF NOT EXISTS iap_chain ON iap_transactions(env,original);
CREATE TABLE IF NOT EXISTS iap_renewal (
  env TEXT NOT NULL, original TEXT NOT NULL, auto INTEGER NOT NULL, grace INTEGER NOT NULL,
  signed INTEGER NOT NULL, next_plan TEXT, retry INTEGER, renewal_price INTEGER, renewal_currency TEXT, PRIMARY KEY(env,original)
);
CREATE TABLE IF NOT EXISTS ai_permissions (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  feature TEXT NOT NULL,
  granted_at TEXT NOT NULL,
  PRIMARY KEY (user_id, feature)
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  kind TEXT NOT NULL DEFAULT 'user',
  user_id INTEGER,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
-- 每天打开记一行（收画用，和会员、免费次数无关）
CREATE TABLE IF NOT EXISTS open_days (
  user_id INTEGER NOT NULL,
  day TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, day)
);
-- 美国版的邮件重设密码：链接里的 token 只存哈希，1 小时有效、用一次作废
CREATE TABLE IF NOT EXISTS password_resets (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT
);
-- 验证码请求只保存随机凭证的哈希、验证码摘要和登录上下文。
CREATE TABLE IF NOT EXISTS email_codes (
  email TEXT PRIMARY KEY,
  request_hash TEXT NOT NULL,
  digest TEXT NOT NULL,
  sent_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  data TEXT NOT NULL
);
-- 美国版的邮件登录链接：token 只存哈希，30 分钟有效、用一次作废；data 是发起时带来的生日、邀请等（没账号时点链接就用它建号）
CREATE TABLE IF NOT EXISTS email_logins (
  token_hash TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  data TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT
);
-- 用于注销时撤销 Apple 授权的加密 refresh token。
CREATE TABLE IF NOT EXISTS apple_grants (
  sub TEXT PRIMARY KEY, user_id INTEGER NOT NULL, client TEXT NOT NULL, sealed TEXT NOT NULL
);
-- 第三方登录（Google / Apple / Facebook）和邮件登录链接（provider = 'email'）：哪个平台的哪个人对应哪个账号
CREATE TABLE IF NOT EXISTS oauth_links (
  provider TEXT NOT NULL,
  sub TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  PRIMARY KEY (provider, sub)
);
-- 美国版会自己换的锁屏：每人一个独立的图片凭证（和日历订阅分开，可以单独重置）
CREATE TABLE IF NOT EXISTS wall_tokens (
  user_id INTEGER PRIMARY KEY,
  token TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);
-- 外部日历（只读）：订阅链接（kind = url，定时重取）或上传的 .ics 文件（kind = file）。断开就连日程一起删
CREATE TABLE IF NOT EXISTS ext_cals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  url TEXT,
  host TEXT,
  tz TEXT,
  color TEXT,
  synced_at TEXT,
  error TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ext_cals_user ON ext_cals(user_id);
-- 外部日历里的日程：全天的 start / end 是日期（end 不含），带时间的是 UTC 时间
CREATE TABLE IF NOT EXISTS ext_events (
  cal_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  all_day INTEGER NOT NULL DEFAULT 0,
  start TEXT NOT NULL,
  end TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ext_events_user ON ext_events(user_id, start);
-- 朋友：已经注册的人点开对方的链接互相配（a < b，邀请关系在 invites 里）
CREATE TABLE IF NOT EXISTS friend_links (
  a INTEGER NOT NULL,
  b INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (a, b)
);
-- 我给朋友起的备注名：只有我自己看得到
CREATE TABLE IF NOT EXISTS friend_names (
  user_id INTEGER NOT NULL,
  friend_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  PRIMARY KEY (user_id, friend_id)
);
-- 打开了邀请链接、填生日看了两人的画、但还没注册的朋友：只记对方的日干（不存生日），注册后删掉
CREATE TABLE IF NOT EXISTS invite_views (
  inviter_id INTEGER NOT NULL,
  anon_id TEXT NOT NULL,
  dm TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (inviter_id, anon_id)
);
-- 合拍档案：会员不用邀请，按生日直接录入的人。只在录入者自己的账号里，对方不知道、也不是用户
CREATE TABLE IF NOT EXISTS kin (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  birth_date TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS kin_user ON kin(user_id);
-- 家居风水：每人一张户型（JSON：房间、家具、门窗、北在哪）
CREATE TABLE IF NOT EXISTS home_plans (
  user_id INTEGER PRIMARY KEY,
  plan TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS usage_days (
  user_id INTEGER NOT NULL,
  day TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, day)
);
CREATE TABLE IF NOT EXISTS plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  date TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS plans_user ON plans(user_id);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  out_trade_no TEXT NOT NULL UNIQUE,
  user_id INTEGER NOT NULL,
  amount_cents INTEGER NOT NULL,
  days INTEGER NOT NULL,
  subject TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  qr_code TEXT,
  trade_no TEXT,
  buyer TEXT,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  paid_at TEXT,
  closed_at TEXT,
  refunded_at TEXT,
  last_query_at TEXT,
  notify_raw TEXT
);
CREATE INDEX IF NOT EXISTS orders_user ON orders(user_id);
-- 单买一次的功能（中文名，以后的朋友深读、多问的签、节气画）：一行一次解锁。source：member（真付费会员含的）/ order（单买，order_no 是订单号）；解锁后一直有效，退款不收回
CREATE TABLE IF NOT EXISTS unlocks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  source TEXT NOT NULL,
  order_no TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS unlocks_user ON unlocks(user_id, kind);
-- 中文名：每人一行。输入的名字和感觉、生成时的语言、完整结果（JSON：姓、三个名字和说明、喜用五行）、选中的第几个、
-- 第一次解锁的时刻、读音文件（名字 → 文件名）、今天生成了几次（gens_day 那天 gens_n 次）
CREATE TABLE IF NOT EXISTS names (
  user_id INTEGER PRIMARY KEY,
  given TEXT NOT NULL,
  family TEXT NOT NULL,
  vibe TEXT NOT NULL,
  lang TEXT NOT NULL,
  result TEXT NOT NULL,
  chosen INTEGER,
  chosen_at TEXT,
  surname_pick TEXT,
  unlocked_at TEXT,
  audio TEXT NOT NULL DEFAULT '{}',
  model TEXT,
  gens_day TEXT,
  gens_n INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
-- 年运报告：每人每年一份。birth 是写的时候的出生信息，page 是排版用的历法数据；steps 存写到一半的各步结果；
-- open 是开头（没付钱只给看其中一点），result 是全文；gen：写过几次。status 见 server/report.js
CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  year INTEGER NOT NULL,
  birth TEXT NOT NULL,
  lang TEXT NOT NULL,
  page TEXT NOT NULL,
  status TEXT NOT NULL,
  steps TEXT NOT NULL DEFAULT '{}',
  open TEXT,
  result TEXT,
  error TEXT,
  gen INTEGER NOT NULL DEFAULT 1,
  model TEXT,
  started_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(user_id, year)
);
CREATE TABLE IF NOT EXISTS feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  username TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL,
  content TEXT NOT NULL,
  contact TEXT NOT NULL DEFAULT '',
  meta TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'open',
  reply TEXT NOT NULL DEFAULT '',
  replied_at TEXT,
  note TEXT NOT NULL DEFAULT '',
  user_seen INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS draws (
  user_id INTEGER NOT NULL,
  day TEXT NOT NULL,
  matter INTEGER NOT NULL DEFAULT 1, -- 当天第几件事：免费一天一件；真付费会员一天最多三件，每件各求一支签
  lot_no INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, day, matter)
);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  anon_id TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  props TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS events_name_time ON events(name, created_at);
CREATE INDEX IF NOT EXISTS events_anon ON events(anon_id);
-- 投放花费：一条广告一天一行。kind：ads（广告）/ creator（达人合作费，ad_id 是达人用户名）；source：api / csv / manual（server/ads.js）
CREATE TABLE IF NOT EXISTS ad_spend (
  platform TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'ads', day TEXT NOT NULL,
  campaign_id TEXT NOT NULL DEFAULT '', campaign TEXT NOT NULL DEFAULT '', group_id TEXT NOT NULL DEFAULT '', group_name TEXT NOT NULL DEFAULT '', ad_id TEXT NOT NULL DEFAULT '', ad TEXT NOT NULL DEFAULT '',
  cost_micros INTEGER NOT NULL, currency TEXT NOT NULL, impressions INTEGER NOT NULL DEFAULT 0, clicks INTEGER NOT NULL DEFAULT 0,
  source TEXT NOT NULL, updated_at TEXT NOT NULL,
  PRIMARY KEY (platform, kind, day, campaign_id, group_id, ad_id)
);
-- 自己发的视频（或小红书笔记）：id 是平台的编号，播放等数字是手动填的累计值
CREATE TABLE IF NOT EXISTS ad_videos (
  platform TEXT NOT NULL, id TEXT NOT NULL, title TEXT NOT NULL, url TEXT NOT NULL, posted_at TEXT NOT NULL,
  views INTEGER, likes INTEGER, comments INTEGER, shares INTEGER, stats_at TEXT, created_at TEXT NOT NULL,
  PRIMARY KEY (platform, id)
);
CREATE TABLE IF NOT EXISTS ad_creators (
  platform TEXT NOT NULL, handle TEXT NOT NULL, sent_on TEXT, created_at TEXT NOT NULL,
  PRIMARY KEY (platform, handle)
);
CREATE TABLE IF NOT EXISTS ratings (
  user_id INTEGER NOT NULL,
  day TEXT NOT NULL,
  score INTEGER NOT NULL,
  sys_score INTEGER NOT NULL,
  sys_level INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, day)
);
CREATE TABLE IF NOT EXISTS moods (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  day TEXT NOT NULL,
  mood TEXT NOT NULL,
  color TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS moods_user_day ON moods(user_id, day);
CREATE TABLE IF NOT EXISTS deeds (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  day TEXT NOT NULL,
  text TEXT NOT NULL,
  amulet_id INTEGER,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS deeds_user ON deeds(user_id, amulet_id);
CREATE TABLE IF NOT EXISTS practices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  minutes INTEGER NOT NULL DEFAULT 0,
  detail TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS practices_user ON practices(user_id, created_at);
CREATE TABLE IF NOT EXISTS invites (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  inviter_id INTEGER NOT NULL,
  invitee_id INTEGER NOT NULL UNIQUE,
  anon_id TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL,
  done_at TEXT,
  inviter_seen INTEGER NOT NULL DEFAULT 1,
  invitee_seen INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS invites_inviter ON invites(inviter_id);
CREATE TABLE IF NOT EXISTS asks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  question TEXT NOT NULL,
  qkey TEXT NOT NULL,
  category TEXT NOT NULL,
  gua TEXT NOT NULL,
  days TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'pending',
  reading TEXT,
  model TEXT,
  ms INTEGER,
  attempts INTEGER NOT NULL DEFAULT 0,
  charge TEXT NOT NULL,
  error TEXT,
  created_at TEXT NOT NULL,
  tried_at TEXT,
  done_at TEXT
);
CREATE INDEX IF NOT EXISTS asks_user ON asks(user_id, created_at);
CREATE TABLE IF NOT EXISTS recap_lines (
  user_id INTEGER NOT NULL,
  month TEXT NOT NULL,
  lang TEXT NOT NULL,
  basis TEXT NOT NULL,
  lines TEXT NOT NULL DEFAULT '[]',
  ai INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, month, lang)
);
CREATE TABLE IF NOT EXISTS ask_follows (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ask_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  question TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  reading TEXT,
  model TEXT,
  ms INTEGER,
  attempts INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  created_at TEXT NOT NULL,
  tried_at TEXT,
  done_at TEXT
);
CREATE INDEX IF NOT EXISTS ask_follows_ask ON ask_follows(ask_id);
CREATE TABLE IF NOT EXISTS amulets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  month TEXT NOT NULL,
  wish TEXT NOT NULL,
  way TEXT NOT NULL,
  minutes INTEGER NOT NULL,
  style TEXT NOT NULL,
  look TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS amulets_user ON amulets(user_id, month);
-- 得到的盲盒福袋。每周一个（week 是周一的日期，way 是 deed / energy；早先烧签得的也记在这里）；烧掉一支下签另送一个（week 记成 burn:哪天#第几件事，way 是 burn）。打开后 amulet_id 指向开出来的那个
CREATE TABLE IF NOT EXISTS pouch_grants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  week TEXT NOT NULL,
  way TEXT NOT NULL,
  amulet_id INTEGER,
  created_at TEXT NOT NULL,
  UNIQUE(user_id, week)
);
-- 宠物信箱：一行一封信，出门时就定好（server/petmail.js）。kind city / friend / mood，ref 是哪座城市、哪位朋友（日柱）、第几封心情信；low：和这个人不太合的城市；
-- gift：朋友送的礼物；clover：吃掉了一棵四叶草（第一张明信片和生日帽是送的，不算）；wear_h / wear_b：出门那天戴着什么；back_at 之前是在外面
CREATE TABLE IF NOT EXISTS pet_mail (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  ref TEXT NOT NULL,
  low INTEGER NOT NULL DEFAULT 0,
  gift TEXT,
  clover INTEGER NOT NULL DEFAULT 0,
  first INTEGER NOT NULL DEFAULT 0,
  wear_h TEXT,
  wear_b TEXT,
  left_at TEXT NOT NULL,
  back_at TEXT NOT NULL,
  read_at TEXT
);
CREATE INDEX IF NOT EXISTS pet_mail_user ON pet_mail(user_id, back_at);
-- 每日故事（server/story.js）：一天一集。beats 是每个来回，plan 是当天的素材，remember 是以后要记得的事；画和角色图是 story/ 下的文件
CREATE TABLE IF NOT EXISTS pet_story (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, n INTEGER NOT NULL, day TEXT NOT NULL,
  beats TEXT NOT NULL DEFAULT '[]', plan TEXT NOT NULL DEFAULT '{}', title TEXT, hook TEXT, remember TEXT NOT NULL DEFAULT '[]', picture TEXT, done_at TEXT, created_at TEXT NOT NULL,
  UNIQUE (user_id, n)
);
-- 用户自己编的朋友（friend）和给它穿戴的东西（wear），画一次，一直是他的
CREATE TABLE IF NOT EXISTS pet_story_cast (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, kind TEXT NOT NULL, name TEXT NOT NULL, look TEXT NOT NULL, first_n INTEGER NOT NULL, last_n INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS pet_story_cast_user ON pet_story_cast(user_id);
CREATE TABLE IF NOT EXISTS pet_story_art (k TEXT PRIMARY KEY, tries INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS pet_story_use (day TEXT NOT NULL, kind TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, kind));
-- 送好运锦囊：专属会员每周多一个，只能送人。week 是周一的日期；送出去时记 to_id（直接送给朋友）或者只有 token（发链接，谁先领算谁的）。
-- from_name 是送出时写的署名（注销后清空，显示成「一位朋友」）；对方打开后 amulet_id 指向开出来的那个福袋
CREATE TABLE IF NOT EXISTS pouch_gifts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  from_id INTEGER NOT NULL,
  week TEXT NOT NULL,
  from_name TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  token TEXT UNIQUE,
  to_id INTEGER,
  sent_at TEXT,
  claimed_at TEXT,
  amulet_id INTEGER,
  created_at TEXT NOT NULL,
  UNIQUE(from_id, week)
);
CREATE INDEX IF NOT EXISTS pouch_gifts_to ON pouch_gifts(to_id);
CREATE TABLE IF NOT EXISTS chat_msgs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  day TEXT NOT NULL,
  role TEXT NOT NULL,
  text TEXT NOT NULL DEFAULT '',
  cards TEXT NOT NULL DEFAULT '[]',
  chips TEXT NOT NULL DEFAULT '[]',
  facts TEXT NOT NULL DEFAULT '',
  model TEXT,
  tok_in INTEGER, tok_cached INTEGER, tok_out INTEGER, ms INTEGER,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS chat_user_day ON chat_msgs(user_id, day);
CREATE TABLE IF NOT EXISTS admin_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  action TEXT NOT NULL,
  target TEXT NOT NULL DEFAULT '',
  detail TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
`;

// 老库补字段：表已存在时 CREATE TABLE 不会加新列，这里逐个补上
const COLUMNS = [
  ['names', 'surname_pick', 'TEXT'], ['names', 'chosen_at', 'TEXT'], // 中文名：他选的姓（''：不要姓；空：还没选，用推荐的第一个）、选定名字的时刻（留 30 天）
  ['sessions', 'iap_test', 'INTEGER NOT NULL DEFAULT 0'],
  ['users', 'birth_cal', "TEXT NOT NULL DEFAULT 'solar'"],
  ['users', 'birth_city', 'TEXT'],
  ['users', 'birth_lng', 'REAL'],
  ['users', 'birth_tz', 'TEXT'],
  ['users', 'birth_zhi', 'TEXT'],
  ['users', 'invite_code', 'TEXT'],
  ['users', 'cal_token', 'TEXT'],
  ['users', 'cal_fetched_at', 'TEXT'],
  ['plans', 'hour', 'INTEGER'],
  ['users', 'ask_credits', 'INTEGER NOT NULL DEFAULT 0'],
  ['ratings', 'note', "TEXT NOT NULL DEFAULT ''"],
  ['draws', 'question', "TEXT NOT NULL DEFAULT ''"],
  ['draws', 'status', "TEXT NOT NULL DEFAULT 'done'"],
  ['draws', 'tosses', "TEXT NOT NULL DEFAULT '[]'"],
  ['draws', 'rounds', 'INTEGER NOT NULL DEFAULT 1'],
  ['draws', 'burned_at', 'TEXT'],
  ['draws', 'reading', 'TEXT'], // 会员的解签（lot master's reading）：{ 语言: {...} }，每支签每种语言只生成一次
  ['moods', 'extra', "TEXT NOT NULL DEFAULT '[]'"],
  ['moods', 'tags', "TEXT NOT NULL DEFAULT '[]'"],
  ['amulets', 'design', 'TEXT'],
  ['amulets', 'carry_until', 'TEXT'], // 以前的「带在身上」，已停用
  ['amulets', 'hung_at', 'TEXT'], // 挂到今天的时刻和到期时刻（UTC）；每个福袋只挂一次，过期就算用过
  ['amulets', 'expires_at', 'TEXT'],
  ['amulets', 'down_at', 'TEXT'], // 节日福袋被用户提前收回收纳架的时刻；当天结束前还能再挂上
  ['amulets', 'box', 'TEXT'], // holiday：节日当天自动得到的，box_key 是那天的日期；lucky / turn / season 是以前的特殊盲盒（2026-12 停用），只留旧记录
  ['amulets', 'box_key', 'TEXT'],
  ['amulets', 'words', "TEXT NOT NULL DEFAULT ''"], // 用户写在福袋上的一句祝福，随时能改
  ['users', 'amulet_credits', 'INTEGER NOT NULL DEFAULT 0'],
  ['orders', 'product', "TEXT NOT NULL DEFAULT 'member'"],
  ['orders', 'qty', 'INTEGER NOT NULL DEFAULT 1'],
  ['plans', 'reason', "TEXT NOT NULL DEFAULT ''"],
  ['plans', 'custom', 'INTEGER NOT NULL DEFAULT 0'],
  ['plans', 'done_at', 'TEXT'], // 待办（没定日子的计划）做完的时刻 // 1：名字是用户自己写的（type 只是挑日子时参照的那类事）
  ['asks', 'outcome', 'TEXT'],
  ['asks', 'outcome_note', "TEXT NOT NULL DEFAULT ''"],
  ['asks', 'reviewed_at', 'TEXT'],
  ['ratings', 'src', "TEXT NOT NULL DEFAULT 'score'"],
  ['users', 'jiazi_done', 'TEXT'],
  ['orders', 'provider', "TEXT NOT NULL DEFAULT 'alipay'"],
  ['orders', 'currency', "TEXT NOT NULL DEFAULT 'CNY'"],
  ['orders', 'sub_id', 'TEXT'],
  ['users', 'lang', 'TEXT'], // 界面语言 en / zh，跟账号走
  ['events', 'ip', 'TEXT'], // 访问来源 IP 和浏览器 UA：后台分真实用户和测试；90 天后清空
  ['events', 'ua', 'TEXT'],
  ['ad_videos', 'detail', 'TEXT'], // 平台分析页的明细（JSON，server/ads.js 的 cleanDetail）：观看、留存、流量来源、观众
  ['users', 'first_src', 'TEXT'], ['users', 'last_src', 'TEXT'], // 注册前 30 天内第一次、最后一次带来源的访问（JSON，server/ads.js），后台「投放」用
  ['users', 'wear_place', 'INTEGER'], // 今天穿什么用的城市：出门在外时和常住的（home_place）不一样；空的就用常住的
  ['users', 'wear_tz', 'TEXT'], // 选那座城市时手机的时区；时区变了，多半是人到了别处，再问一次
  ['users', 'home_place', 'INTEGER'], // 旺运地图的出发城市（server/places.json 里的编号）；没选过是空的，按时区猜
  ['users', 'pet_kind', 'TEXT'], // 小伙伴（AI 的宠物形象）：会员挑的那只；没挑过、不是会员时用最缺五行的第一只
  ['users', 'pet_name', 'TEXT'], // 给它起的名字，谁都能起
  ['users', 'pet_outfit', 'TEXT'], // 会员给它换的装
  ['users', 'pet_head', 'TEXT'], ['users', 'pet_body', 'TEXT'], // 朋友送的穿戴，谁都能戴：头上一件、身上一件（server/petmail.js WEAR）
  ['pet_story', 'pet', "TEXT NOT NULL DEFAULT 'goldfish'"], ['pet_story_cast', 'pet', "TEXT NOT NULL DEFAULT 'goldfish'"], // 那天是哪种宠物（最早只有金鱼）
  ['pet_mail', 'reply', 'INTEGER'], // 给这封信回了哪一句（0–2，词在 public/us/js/petmail.js REPLY）；没回是空的
  ['users', 'map_cities', 'TEXT'], // 旺运地图里自己加的、想看合不合的城市：编号的 JSON 数组，新加的在前，最多 12 个
];

export function openDb(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;');
  db.exec(SCHEMA);
  for (const [table, col, def] of COLUMNS) {
    const has = db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === col);
    if (!has) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
  }
  // 一天能求几件事（2026-12）：老库的签表主键是 (user_id, day)，换成 (user_id, day, matter) 要重建表；老记录都算当天第 1 件
  if (!db.prepare('PRAGMA table_info(draws)').all().some((c) => c.name === 'matter')) {
    const cols = db.prepare('PRAGMA table_info(draws)').all().map((c) => c.name).join(', ');
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(`CREATE TABLE draws_v2 (user_id INTEGER NOT NULL, day TEXT NOT NULL, matter INTEGER NOT NULL DEFAULT 1, lot_no INTEGER NOT NULL, created_at TEXT NOT NULL,
        question TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'done', tosses TEXT NOT NULL DEFAULT '[]', rounds INTEGER NOT NULL DEFAULT 1, burned_at TEXT, reading TEXT,
        PRIMARY KEY (user_id, day, matter));
        INSERT INTO draws_v2(${cols}) SELECT ${cols} FROM draws;
        DROP TABLE draws;
        ALTER TABLE draws_v2 RENAME TO draws;`);
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
  }
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_invite ON users(invite_code); CREATE UNIQUE INDEX IF NOT EXISTS users_cal ON users(cal_token);');
  // 收画改成按「每天打开」算：以前的打开记录（usage_days）补进来，重复执行不会重复
  db.exec('INSERT OR IGNORE INTO open_days(user_id, day, created_at) SELECT user_id, day, created_at FROM usage_days;');
  return wrap(db);
}

function wrap(db) {
  const cache = new Map();
  const st = (sql) => {
    let s = cache.get(sql);
    if (!s) { s = db.prepare(sql); cache.set(sql, s); }
    return s;
  };
  const plain = (row) => (row ? { ...row } : row);
  return {
    raw: db,
    get: (sql, ...a) => plain(st(sql).get(...a)),
    all: (sql, ...a) => st(sql).all(...a).map(plain),
    run: (sql, ...a) => st(sql).run(...a),
    tx(fn) {
      db.exec('BEGIN IMMEDIATE');
      try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
    close: () => db.close(),
  };
}
