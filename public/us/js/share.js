// Share images: a 1080 × 1920 story card for a sign or a pair painting.
import { full } from './artsize.js';
import { $, $$, S, SITE, track, toast, openSheet, signName, fullName, elOf, shareLink, shareBase, art, t, zh, lang, IN_APP, IN_APP_NAME, aSign } from './core.js';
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
  await Promise.all(["800 64px 'Nunito'", "400 120px 'Nunito'", "400 64px 'Nunito'", '600 28px Nunito', '500 28px Nunito'].map((f) => document.fonts.load(f + CJK)));
  const W = 1080, H = 1920, X = 90, IW = 900, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d'), img = await loadImg(full(o.art)), E = S.C.elements[o.el]; // the original: a share image is 1080 wide
  ctx.fillStyle = '#F6F5F1'; ctx.fillRect(0, 0, W, H);
  ctx.save(); rrect(ctx, X, 100, 64, 64, 16); ctx.clip(); ctx.drawImage(await loadImg('logo-96.png'), X, 100, 64, 64); ctx.restore();
  ctx.fillStyle = '#16151A'; ctx.font = "800 66px 'Nunito'"; ctx.fillText('flow day', X + 84, 154);
  // a pair painting is wide: a shorter frame filled edge to edge (the two faces sit in the middle), and the words move up
  const wide = img.width > img.height * 1.2, FH = wide ? 740 : IW, up = wide ? 120 : 0;
  ctx.save(); ctx.shadowColor = 'rgba(20,18,14,.25)'; ctx.shadowBlur = 50; ctx.shadowOffsetY = 26; rrect(ctx, X, 230, IW, FH, 44); ctx.fillStyle = '#FEF4E5'; ctx.fill(); ctx.restore();
  ctx.save(); rrect(ctx, X, 230, IW, FH, 44); ctx.clip(); const ih = wide ? FH : IW * img.height / img.width, iw = ih * img.width / img.height; ctx.drawImage(img, X + (IW - iw) / 2, 230 + (FH - ih) / 2, iw, ih); ctx.restore();
  ctx.font = '600 28px Nunito' + CJK; const kt = o.kicker.toUpperCase(), kw = ctx.measureText(kt).width + 56;
  rrect(ctx, X, 1196 - up, kw, 56, 28); ctx.fillStyle = E.tint; ctx.fill();
  ctx.fillStyle = E.color; ctx.beginPath(); ctx.arc(X + 26, 1224 - up, 8, 0, Math.PI * 2); ctx.fill(); ctx.fillText(kt, X + 44, 1234 - up);
  let size = 128; ctx.font = `400 ${size}px 'Nunito'` + CJK;
  while (ctx.measureText(o.title).width > IW && size > 72) { size -= 4; ctx.font = `400 ${size}px 'Nunito'` + CJK; }
  ctx.fillStyle = '#16151A'; const ty = 1290 - up + size * 0.95; ctx.fillText(o.title, X - 4, ty, IW);
  const y2 = ty + 80;
  ctx.fillStyle = '#57545A'; ctx.font = "400 64px 'Nunito'" + CJK; ctx.fillText(o.sub, X, y2, IW);
  ctx.fillStyle = '#96928C'; ctx.font = '500 28px Nunito' + CJK; ctx.fillText(o.meta, X, y2 + 60, IW);
  const by = y2 + 140;
  // o.bars = [{ label, pct, color }]: one stacked bar (the five elements), labels under it
  if (o.bars?.length) {
    const total = o.bars.reduce((a, b) => a + b.pct, 0) || 1; let bx = X;
    ctx.save(); rrect(ctx, X, y2 + 96, IW, 40, 20); ctx.clip();
    for (const b of o.bars) { const w = IW * b.pct / total; ctx.fillStyle = b.color; ctx.fillRect(bx, y2 + 96, w + 1, 40); bx += w; }
    ctx.restore();
    // the legend shrinks until it fits on one line (five labels in English can be wider than the card)
    const items = o.bars.map((b) => `${b.label} ${b.pct}%`); let fs = 30, gap = 52;
    const rowW = () => items.reduce((w, s) => w + ctx.measureText(s).width + 24 + gap, -gap);
    ctx.font = `600 ${fs}px Nunito` + CJK; while (rowW() > IW && fs > 20) { fs -= 2; gap = Math.max(32, gap - 4); ctx.font = `600 ${fs}px Nunito` + CJK; }
    let lx = X;
    o.bars.forEach((b, i) => { ctx.fillStyle = b.color; ctx.beginPath(); ctx.arc(lx + 8, y2 + 178, 8, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#57545A'; ctx.fillText(items[i], lx + 24, y2 + 188); lx += ctx.measureText(items[i]).width + gap + 24; });
  }
  ctx.fillStyle = '#16151A'; ctx.font = `400 ${wide ? 52 : 46}px 'Nunito'` + CJK;
  if (!o.bars?.length) wrapLines(ctx, o.body, IW).slice(0, 3).forEach((l, i) => ctx.fillText(l, X, by + i * (wide ? 68 : 58))); // with bars there is no room for a body
  ctx.fillStyle = '#E9E6DF'; ctx.fillRect(X, 1784, IW, 2);
  ctx.fillStyle = '#16151A'; ctx.font = '600 28px Nunito' + CJK; const sw = ctx.measureText(SITE).width;
  ctx.font = "400 48px 'Nunito'" + CJK; ctx.fillText(o.cta || t("What's your nature portrait?"), X, 1856, IW - sw - 40);
  ctx.font = '600 28px Nunito' + CJK; ctx.textAlign = 'right'; ctx.fillText(SITE, W - X, 1850); ctx.textAlign = 'left';
  return cv;
}
// a lot from the oracle: one painting, one kind line, nothing else (never the question that was asked).
// o.seal: the person's chosen Chinese name; its red seal is pressed in the painting's lower right corner, the way a painter signs
export async function drawBlessing(o) {
  await Promise.all(["800 80px 'Nunito'", '700 44px Nunito', '600 28px Nunito'].map((f) => document.fonts.load(f + CJK)));
  const W = 1080, H = 1920, X = 90, IW = 900, BG = '#FEF0DE', cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d'), img = await loadImg(full(o.art));
  ctx.fillStyle = BG; ctx.fillRect(0, 0, W, H);
  // the painting melts into the paper on all four sides
  const P = 1040, pc = document.createElement('canvas'); pc.width = pc.height = P;
  const px = pc.getContext('2d'); px.drawImage(img, 0, 0, P, P); px.globalCompositeOperation = 'destination-in';
  for (const [x, y] of [[P, 0], [0, P]]) { const g = px.createLinearGradient(0, 0, x, y); g.addColorStop(0, '#0000'); g.addColorStop(0.07, '#000'); g.addColorStop(0.93, '#000'); g.addColorStop(1, '#0000'); px.fillStyle = g; px.fillRect(0, 0, P, P); }
  ctx.drawImage(pc, (W - P) / 2, 220);
  if (o.seal) {
    try {
      const S2 = 132, seal = await loadImg(`../api/seal/${encodeURIComponent(o.seal)}.svg?size=${S2 * 2}`);
      ctx.save(); ctx.translate(W - X - S2 / 2 - 6, 1150 - S2 / 2); ctx.rotate(-0.035); ctx.globalAlpha = 0.95; ctx.drawImage(seal, -S2 / 2, -S2 / 2, S2, S2); ctx.restore();
    } catch {} // no seal is fine: the card works without it
  }
  ctx.save(); rrect(ctx, X, 100, 64, 64, 16); ctx.clip(); ctx.drawImage(await loadImg('logo-96.png'), X, 100, 64, 64); ctx.restore();
  ctx.fillStyle = '#4E4034'; ctx.font = "800 66px 'Nunito'"; ctx.fillText('flow day', X + 84, 154);
  // one block per sentence (in Chinese, per half around the comma), each wrapped into lines of about the same length;
  // short sentences share a line
  const fits = (x) => ctx.measureText(x).width <= IW, even = (x) => {
    const n = wrapLines(ctx, x, IW).length; let w = IW;
    if (!zh) while (w > 300 && wrapLines(ctx, x, w - 20).length === n) w -= 20;
    return wrapLines(ctx, x, w);
  };
  let size = zh ? 88 : 100, lines;
  for (;; size -= 4) {
    ctx.font = `800 ${size}px 'Nunito'` + CJK;
    const seg = []; for (const x of o.line.split(zh ? /(?<=，)/ : /(?<=[.?!]) /)) { const j = seg.length && `${seg.at(-1)}${zh ? '' : ' '}${x}`; if (j && fits(j)) seg[seg.length - 1] = j; else seg.push(x); }
    lines = seg.flatMap(even);
    if (lines.length <= (zh ? 2 : 3) || size <= 60) break;
  }
  const lh = size * 1.26, top = 1290 + (1760 - 1290 - lines.length * lh) / 2;
  ctx.textAlign = 'center'; lines.forEach((l, i) => ctx.fillText(l, W / 2, top + lh * i + size * 0.92, IW)); ctx.textAlign = 'left';
  ctx.fillStyle = '#EADFCA'; ctx.fillRect(X, 1784, IW, 2);
  ctx.fillStyle = '#4E4034'; ctx.font = '700 44px Nunito' + CJK; ctx.fillText(t('Claim yours'), X, 1854);
  ctx.fillStyle = '#84796A'; ctx.font = '600 28px Nunito' + CJK; ctx.textAlign = 'right'; ctx.fillText(SITE, W - X, 1850); ctx.textAlign = 'left';
  return cv;
}
// share = { link, text, slug }: the link to send with it (made with shareLink), one line to go with it, and the sign
// slug when there is one (Pinterest needs a public image, made on the server per sign)
const ICON = {
  whatsapp: '<path d="M12 3.2a8.8 8.8 0 0 0-7.6 13.3L3.2 20.8l4.4-1.2A8.8 8.8 0 1 0 12 3.2Z"/><path d="M8.6 8.3c.2-.4.5-.4.8-.4h.5c.2 0 .4 0 .5.4l.7 1.6c0 .2 0 .4-.1.5l-.5.6c-.1.2-.1.3 0 .5a6 6 0 0 0 2.8 2.5c.2.1.4.1.5 0l.6-.7c.2-.2.4-.2.6-.1l1.6.8c.2.1.3.2.3.4 0 .8-.6 1.8-1.6 1.9-2.8.2-6.6-2.8-6.9-5.5-.1-.8.1-1.6.6-2.1Z"/>',
  x: '<path d="M4 4l16 16M20 4 4 20"/>',
  facebook: '<path d="M14.5 8.5H16V5.6h-2.1c-2.3 0-3.4 1.4-3.4 3.4v1.6H8.5v2.9h2V21h3v-7.5h2.1l.4-2.9h-2.5V9.3c0-.5.3-.8 1-.8Z"/>',
  pinterest: '<circle cx="12" cy="12" r="8.8"/><path d="M11 20.5 12.4 14m0 0c-.4-.6-.6-1.4-.4-2.2.4-1.5 2.8-1.6 3-.1.3 2-1.4 4.2-3 3.4"/><path d="M9 15a4.3 4.3 0 1 1 7.8-2.5"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
};
const ico = (k) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICON[k]}</svg>`;
export async function shareImage(make, filename, kind, share = {}) {
  const link = share.link || shareLink('', kind), text = share.text || t("What's your nature portrait?");
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><h2 class="h1">${t('Share')}</h2><p class="tip">${t('Getting it ready…')}</p>`);
  let cv;
  try { cv = await make(); } catch { toast(t('Could not make the image. Please try again.')); return; }
  const url = cv.toDataURL('image/jpeg', 0.9);
  const blob = await new Promise((ok) => cv.toBlob(ok, 'image/jpeg', 0.9));
  const file = new File([blob], filename, { type: 'image/jpeg' });
  // app browsers (Instagram, TikTok…) usually can't share files or download: there, press-and-hold to save and copy the link
  const canFiles = !IN_APP && navigator.canShare && navigator.canShare({ files: [file] });
  const touch = matchMedia('(pointer: coarse)').matches;
  // the image goes out alone (adding text makes iOS drop Instagram Stories / TikTok from the list); the line and link have their own button
  const enc = encodeURIComponent, pin = share.slug ? `${shareBase()}api/us/og/pin/${share.slug}.jpg${lang !== 'en' ? '?lang=' + lang : ''}` : '';
  const go = {
    whatsapp: `https://wa.me/?text=${enc(text + ' ' + link)}`,
    x: `https://x.com/intent/post?text=${enc(text)}&url=${enc(link)}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${enc(link)}`,
    ...(pin ? { pinterest: `https://www.pinterest.com/pin/create/button/?url=${enc(link)}&media=${enc(pin)}&description=${enc(text)}` } : {}),
  };
  const NAME = { whatsapp: 'WhatsApp', x: 'X', facebook: 'Facebook', pinterest: 'Pinterest' };
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><h2 class="h1">${t('Share')}</h2><p class="muted" style="margin:0">${t('Sized for Stories and TikTok.')}</p>
    <img class="shot" src="${url}" alt="${t('Your Flow Day image')}">
    ${IN_APP ? `<p class="tip">${t('Press and hold the image to save it, then post it from your Photos. Or copy the link below.')}${IN_APP_NAME ? ' ' + t('Sharing works best in Safari or Chrome: use the ··· menu in {app} to open this page there.', { app: IN_APP_NAME }) : ''}</p>`
      : touch ? `<p class="tip">${t('Press and hold the image to save it to Photos.')}</p>` : ''}
    <div class="btns">${canFiles ? `<button class="btn block" id="doShare">${t('Share')}</button>` : ''}
    ${!IN_APP && (!touch || !canFiles) ? `<a class="btn ${canFiles ? 'ghost ' : ''}block" id="doSave" href="${url}" download="${filename}">${t('Download image')}</a>` : ''}</div>
    <div class="sharerow">${Object.entries(go).map(([k, u]) => `<a href="${u}" target="_blank" rel="noopener" data-to="${k}">${ico(k)}<span>${NAME[k]}</span></a>`).join('')}
      <button type="button" id="doLink">${ico('link')}<span>${t('Copy link')}</span></button></div>`, '', share.onClose || null);
  track('us_share', { sign: kind, slug: share.slug, step: 'open' });
  $('#doShare')?.addEventListener('click', async () => {
    try { await navigator.share({ files: [file] }); track('us_share', { sign: kind, slug: share.slug, step: 'shared' }); } catch {}
  });
  $('#doSave')?.addEventListener('click', () => track('us_share', { sign: kind, slug: share.slug, step: 'saved' }));
  $$('.sharerow [data-to]').forEach((a) => a.addEventListener('click', () => track('us_share', { sign: kind, slug: share.slug, step: a.dataset.to })));
  $('#doLink').addEventListener('click', async () => { try { await navigator.clipboard.writeText(link); toast(t('Link copied')); } catch { prompt(t('Copy this link'), link); } track('us_share', { sign: kind, slug: share.slug, step: 'link' }); });
}
export const shareSign = (p) => shareImage(() => drawCard({ art: art(p), el: elOf(p), kicker: t('My nature portrait'), title: signName(p), sub: familyName(p), meta: p.cn, body: p.intro }), `flowday-${p.slug}.jpg`, 'sign', { link: shareLink(`s/${p.slug}`, 'sign'), slug: p.slug, text: t("I'm {sign}. Which of the 60 are you?", { sign: zh ? signName(p) : aSign(p) }) });
export const sharePair = (o, share) => shareImage(() => drawCard(o), `flowday-pair.jpg`, share?.kind || 'pair', share);
export const drawCardPublic = drawCard;
