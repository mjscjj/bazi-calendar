// The twelve life phases (十二长生): how much push the day stem has in each pillar's branch.
const ZHI = '子丑寅卯辰巳午未申酉戌亥';
const GAN = '甲乙丙丁戊己庚辛壬癸';

// 十二长生: where each day stem is "born", then it walks forward (yang) or backward (yin).
const BORN = { 甲: '亥', 丙: '寅', 戊: '寅', 庚: '巳', 壬: '申', 乙: '午', 丁: '酉', 己: '酉', 辛: '子', 癸: '卯' };
export const PHASES = ['长生', '沐浴', '冠带', '临官', '帝旺', '衰', '病', '死', '墓', '绝', '胎', '养'];
export const PHASE_LEVEL = [4, 3, 4, 5, 5, 3, 2, 1, 2, 1, 1, 2]; // how much push the day stem has there, 1–5
export function phaseOf(dm, z) {
  const b = ZHI.indexOf(BORN[dm]), i = ZHI.indexOf(z), yang = GAN.indexOf(dm) % 2 === 0;
  return ((yang ? i - b : b - i) % 12 + 12) % 12;
}
