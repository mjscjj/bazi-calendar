// Share images: a 1080 × 1920 story card for a sign or a pair painting.
import { $, S, SITE, track, toast, openSheet, signName, fullName, elOf, shareLink, art, t } from './core.js';
import { familyName } from './portraits.js';

// Nunito and Fraunces have no Chinese glyphs: every canvas font falls back to a CJK face
export const CJK = ", 'PingFang SC', 'Hiragino Sans GB', 'Noto Sans CJK SC', 'Noto Sans SC', sans-serif";

const loadImg = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
// wraps on spaces for English; Chinese has none, so each CJK character is its own piece (spaces kept as written,
// closing punctuation stays on its line)
const CLOSE = /^[，。、；：？！）》」』”’…—]/;
function wrapLines(ctx, text, max) {
  const parts = text.match(/\s*(?:[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF\u3000-\u303F]|[^\s\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF\u3000-\u303F]+)/g) || [], lines = []; let cur = '';
  for (const w of parts) {
    const next = cur ? cur + w : w.trimStart();
    if (ctx.measureText(next).width > max && cur && !CLOSE.test(w)) { lines.push(cur); cur = w.trimStart(); } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines;
}
function rrect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
async function drawCard(o) {
  await Promise.all(["500 64px 'Fraunces'", "400 120px 'Nunito'", "400 64px 'Nunito'", '600 28px Nunito', '500 28px Nunito'].map((f) => document.fonts.load(f + CJK)));
  const W = 1080, H = 1920, X = 90, IW = 900, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d'), img = await loadImg(o.art), E = S.C.elements[o.el];
  ctx.fillStyle = '#F6F5F1'; ctx.fillRect(0, 0, W, H);
  ctx.save(); rrect(ctx, X, 100, 64, 64, 16); ctx.clip(); ctx.drawImage(await loadImg('logo-96.png'), X, 100, 64, 64); ctx.restore();
  ctx.fillStyle = '#16151A'; ctx.font = "500 66px 'Fraunces'"; ctx.fillText('flow day', X + 84, 154);
  ctx.save(); ctx.shadowColor = 'rgba(20,18,14,.25)'; ctx.shadowBlur = 50; ctx.shadowOffsetY = 26; rrect(ctx, X, 230, IW, IW, 44); ctx.fillStyle = '#EFEDE7'; ctx.fill(); ctx.restore();
  ctx.save(); rrect(ctx, X, 230, IW, IW, 44); ctx.clip(); const ih = IW * img.height / img.width; ctx.drawImage(img, X, 230 + (IW - ih) / 2, IW, ih); ctx.restore();
  ctx.font = '600 28px Nunito' + CJK; const kt = o.kicker.toUpperCase(), kw = ctx.measureText(kt).width + 56;
  rrect(ctx, X, 1196, kw, 56, 28); ctx.fillStyle = E.tint; ctx.fill();
  ctx.fillStyle = E.color; ctx.beginPath(); ctx.arc(X + 26, 1224, 8, 0, Math.PI * 2); ctx.fill(); ctx.fillText(kt, X + 44, 1234);
  let size = 128; ctx.font = `400 ${size}px 'Nunito'` + CJK;
  while (ctx.measureText(o.title).width > IW && size > 72) { size -= 4; ctx.font = `400 ${size}px 'Nunito'` + CJK; }
  ctx.fillStyle = '#16151A'; ctx.fillText(o.title, X - 4, 1290 + size * 0.95, IW);
  const y2 = 1290 + size * 0.95 + 80;
  ctx.fillStyle = '#57545A'; ctx.font = "400 64px 'Nunito'" + CJK; ctx.fillText(o.sub, X, y2, IW);
  ctx.fillStyle = '#96928C'; ctx.font = '500 28px Nunito' + CJK; ctx.fillText(o.meta, X, y2 + 60, IW);
  ctx.fillStyle = '#16151A'; ctx.font = "400 46px 'Nunito'" + CJK;
  wrapLines(ctx, o.body, IW).slice(0, 3).forEach((l, i) => ctx.fillText(l, X, y2 + 140 + i * 58));
  ctx.fillStyle = '#E9E6DF'; ctx.fillRect(X, 1784, IW, 2);
  ctx.fillStyle = '#16151A'; ctx.font = '600 28px Nunito' + CJK; const sw = ctx.measureText(SITE).width;
  ctx.font = "400 48px 'Nunito'" + CJK; ctx.fillText(t("What's your nature portrait?"), X, 1856, IW - sw - 40);
  ctx.font = '600 28px Nunito' + CJK; ctx.textAlign = 'right'; ctx.fillText(SITE, W - X, 1850); ctx.textAlign = 'left';
  return cv;
}
export async function shareImage(make, filename, sign, link) {
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><h2 class="h1">${t('Share')}</h2><p class="tip">${t('Getting it ready…')}</p>`);
  let cv;
  try { cv = await make(); } catch { toast(t('Could not make the image. Please try again.')); return; }
  const url = cv.toDataURL('image/jpeg', 0.9);
  const blob = await new Promise((ok) => cv.toBlob(ok, 'image/jpeg', 0.9));
  const file = new File([blob], filename, { type: 'image/jpeg' });
  const canFiles = navigator.canShare && navigator.canShare({ files: [file] });
  const touch = matchMedia('(pointer: coarse)').matches;
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><h2 class="h1">${t('Share')}</h2><p class="muted" style="margin:0">${t('Sized for Stories and TikTok.')}</p>
    <img class="shot" src="${url}" alt="${t('Your Flow Day image')}">
    ${touch ? `<p class="tip">${t('Press and hold the image to save it to Photos.')}</p>` : ''}
    <div class="btns">${canFiles ? `<button class="btn block" id="doShare">${t('Share image')}</button>` : ''}
    ${!touch || !canFiles ? `<a class="btn ${canFiles ? 'ghost ' : ''}block" id="doSave" href="${url}" download="${filename}">${t('Download image')}</a>` : ''}
    ${link ? `<button class="btn ghost block" id="doLink">${t('Copy link')}</button>` : ''}</div>`);
  track('us_share', { sign, step: 'open' });
  $('#doShare')?.addEventListener('click', async () => { try { await navigator.share({ files: [file] }); track('us_share', { sign, step: 'shared' }); } catch {} });
  $('#doSave')?.addEventListener('click', () => track('us_share', { sign, step: 'saved' }));
  $('#doLink')?.addEventListener('click', async () => { try { await navigator.clipboard.writeText(link); toast(t('Link copied')); } catch { prompt(t('Copy this link'), link); } track('us_share', { sign, step: 'link' }); });
}
export const shareSign = (p) => shareImage(() => drawCard({ art: art(p), el: elOf(p), kicker: t('My nature portrait'), title: signName(p), sub: familyName(p), meta: `${fullName(p)} · ${t('No. {n} of 60', { n: p.no })}`, body: p.intro }), `flowday-${p.slug}.jpg`, p.slug, shareLink(`s/${p.slug}`));
export const sharePair = (o) => shareImage(() => drawCard(o), `flowday-pair.jpg`, 'pair');
export const drawCardPublic = drawCard;
