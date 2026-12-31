// Share images: a 1080 × 1920 story card for a sign or a pair painting.
import { full } from './artsize.js';
import { $, $$, esc, S, SITE, track, toast, openSheet, signName, fullName, elOf, shareLink, shareBase, art, t, zh, lang, IN_APP, IN_APP_NAME, aSign } from './core.js';
import { familyName } from './portraits.js';
import { canNativeShare, nativeShare, canSaveImage, saveImage } from './native.js';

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
// a relationship card sent to one friend: addressed to them ("For Ryan"), what they are to me and I to them, a short note
// from me, our best day as an invitation, how well we click, and a QR code that opens our painting (o.qr = 'i/CODE' or 's/slug')
async function drawPairCard(o) {
  await Promise.all(["800 64px 'Nunito'", "800 100px 'Nunito'", '700 44px Nunito', '600 28px Nunito', '500 30px Nunito'].map((f) => document.fonts.load(f + CJK)));
  const W = 1080, H = 1920, X = 72, IW = W - 2 * X, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d'), img = await loadImg(full(o.art)), A = S.C.elements[o.meEl], B = S.C.elements[o.themEl], INK = '#2E2822', MUTE = '#857B70';
  const bg = ctx.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, B.tint); bg.addColorStop(0.55, '#FBF7F0'); bg.addColorStop(1, A.tint);
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  const center = (txt, y) => { ctx.textAlign = 'center'; ctx.fillText(txt, W / 2, y, IW); ctx.textAlign = 'left'; };
  const fit = (txt, weight, size, min, max) => { ctx.font = `${weight} ${size}px 'Nunito'` + CJK; while (ctx.measureText(txt).width > max && size > min) { size -= 2; ctx.font = `${weight} ${size}px 'Nunito'` + CJK; } return size; };
  const card = (x, y, w, h, fill = '#FFFFFF') => { ctx.save(); ctx.shadowColor = 'rgba(40,30,20,.08)'; ctx.shadowBlur = 20; ctx.shadowOffsetY = 6; rrect(ctx, x, y, w, h, 32); ctx.fillStyle = fill; ctx.fill(); ctx.restore(); };
  // header: logo, and who the card is for
  ctx.save(); rrect(ctx, X, 76, 56, 56, 14); ctx.clip(); ctx.drawImage(await loadImg('logo-96.png'), X, 76, 56, 56); ctx.restore();
  ctx.fillStyle = INK; ctx.font = "800 50px 'Nunito'"; ctx.fillText('flow day', X + 72, 120);
  ctx.font = '700 32px Nunito' + CJK; const lw = Math.min(520, ctx.measureText(o.label).width + 56); rrect(ctx, W - X - lw, 74, lw, 60, 30); ctx.fillStyle = B.color; ctx.fill();
  ctx.fillStyle = '#FFFFFF'; ctx.textAlign = 'center'; ctx.fillText(o.label, W - X - lw / 2, 116, lw - 40); ctx.textAlign = 'left';
  // the painting, with a round stamp for the kind of pair
  const PY = 170, PH = 600;
  ctx.save(); ctx.shadowColor = 'rgba(40,30,20,.22)'; ctx.shadowBlur = 44; ctx.shadowOffsetY = 22; rrect(ctx, X, PY, IW, PH, 40); ctx.fillStyle = '#FEF4E5'; ctx.fill(); ctx.restore();
  ctx.save(); rrect(ctx, X, PY, IW, PH, 40); ctx.clip(); const ih = Math.max(PH, IW * img.height / img.width), iw = ih * img.width / img.height; ctx.drawImage(img, X + (IW - iw) / 2, PY + (PH - ih) / 2, iw, ih); ctx.restore();
  if (o.stamp) {
    const R = 100, cx = W - X - 64, cy = PY + PH - 36, ws = o.stamp.split(' '), words = zh ? [o.stamp.slice(0, 2), o.stamp.slice(2)] : ws.length > 1 ? [ws.slice(0, Math.ceil(ws.length / 2)).join(' '), ws.slice(Math.ceil(ws.length / 2)).join(' ')] : [o.stamp];
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(-0.16);
    ctx.fillStyle = 'rgba(255,250,242,.94)'; ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#C0392B'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(0, 0, R - 10, 0, Math.PI * 2); ctx.stroke(); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, R - 22, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#C0392B'; ctx.textAlign = 'center';
    let fs = zh ? 44 : 34; ctx.font = `800 ${fs}px 'Nunito'` + CJK; while (words.some((w) => ctx.measureText(w).width > (R - 30) * 1.7) && fs > 20) { fs -= 2; ctx.font = `800 ${fs}px 'Nunito'` + CJK; }
    words.forEach((w, i) => ctx.fillText(w, 0, (i - (words.length - 1) / 2) * fs * 1.15 + fs * 0.36));
    ctx.font = '700 16px Nunito'; ctx.fillText('★ FLOW DAY ★', 0, R - 34); ctx.restore(); ctx.textAlign = 'left';
  }
  // to them: what you are to me, and what I am to you. The middle block sits centred between the painting and the footer
  ctx.font = '700 48px Nunito' + CJK; const noteLines = o.note ? wrapLines(ctx, o.note, IW - 160).slice(0, 2) : [], NH = 120 + noteLines.length * 66;
  const blockH = 96 + (o.sub ? 70 : 0) + 50 + (o.note ? NH + 24 : 0) + 170 + (o.luckyNames?.length ? 70 : 0), top = PY + PH + 40, room = H - 230 - 60 - top;
  let y = top + Math.max(0, (room - blockH) / 2) + 90;
  ctx.fillStyle = INK; fit(o.title, 800, 96, 56, IW - 40); center(o.title, y);
  if (o.sub) { y += 70; ctx.fillStyle = A.color; ctx.font = '700 42px Nunito' + CJK; center(o.sub, y); }
  // a note from me, signed
  y += 50;
  if (o.note) {
    const lines = noteLines;
    card(X, y, IW, NH);
    ctx.fillStyle = B.tint; ctx.font = "800 150px 'Nunito'"; ctx.fillText('“', X + 26, y + 130);
    ctx.fillStyle = INK; ctx.font = '700 48px Nunito' + CJK; lines.forEach((l, i) => ctx.fillText(l, X + 120, y + 84 + i * 66, IW - 160));
    ctx.fillStyle = MUTE; ctx.font = '600 30px Nunito' + CJK; ctx.textAlign = 'right'; ctx.fillText(`— ${o.signer}`, W - X - 40, y + NH - 30); ctx.textAlign = 'left';
    y += NH + 24;
  }
  // our best day as an invitation, and how well we click
  const SH = 170, gap = 24, w2 = o.best ? (IW - gap) / 2 : IW;
  if (o.best) {
    card(X, y, w2, SH);
    ctx.fillStyle = (S.C.elements[o.lucky[1] || o.lucky[0]] || B).color; ctx.font = '700 28px Nunito' + CJK; ctx.fillText(o.best[0], X + 36, y + 56, w2 - 60);
    ctx.fillStyle = INK; fit(o.best[1], 800, 54, 30, w2 - 70); ctx.fillText(o.best[1], X + 36, y + 134, w2 - 60);
  }
  // how well we click, in the colours both of us are lucky with (o.lucky: one or two elements), named on the card
  const sx = o.best ? X + w2 + gap : X, L1 = S.C.elements[o.lucky[0]] || A, L2 = S.C.elements[o.lucky[1] || o.lucky[0]] || B;
  ctx.save(); ctx.shadowColor = 'rgba(40,30,20,.08)'; ctx.shadowBlur = 20; ctx.shadowOffsetY = 6; rrect(ctx, sx, y, w2, SH, 32);
  const lg = ctx.createLinearGradient(sx, y, sx + w2, y + SH); lg.addColorStop(0, L1.tint); lg.addColorStop(1, L2.tint); ctx.fillStyle = lg; ctx.fill(); ctx.restore();
  ctx.fillStyle = L1.color; ctx.font = '700 28px Nunito' + CJK; ctx.fillText(o.scoreLabel, sx + 36, y + 56);
  ctx.font = "800 80px 'Nunito'"; ctx.fillText(`${o.score}%`, sx + 34, y + 140);
  const bx = sx + 34 + ctx.measureText(`${o.score}%`).width + 24, bw = w2 - (bx - sx) - 36;
  if (bw > 50) { rrect(ctx, bx, y + 106, bw, 18, 9); ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.fill(); const g = ctx.createLinearGradient(bx, 0, bx + bw, 0); g.addColorStop(0, L1.color); g.addColorStop(1, L2.color); rrect(ctx, bx, y + 106, bw * o.score / 100, 18, 9); ctx.fillStyle = g; ctx.fill(); }
  // our lucky colours under the two cards: a dot and a name each
  if (o.luckyNames?.length) {
    const ly = y + SH + 54; ctx.font = '600 28px Nunito' + CJK;
    const parts = [[null, o.luckyLabel], ...o.luckyNames.map((n, i) => [[L1, L2][i].color, n])];
    const tw2 = parts.reduce((w, [c, n]) => w + ctx.measureText(n).width + (c ? 34 : 0) + 22, -22); let lx = (W - tw2) / 2;
    for (const [c, n] of parts) { if (c) { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(lx + 11, ly - 10, 11, 0, Math.PI * 2); ctx.fill(); lx += 34; } ctx.fillStyle = c ? INK : MUTE; ctx.fillText(n, lx, ly); lx += ctx.measureText(n).width + 22; }
  }
  // footer: a QR code that opens our painting for them
  const FY = H - 230, Q = 170;
  ctx.fillStyle = 'rgba(46,40,34,.12)'; ctx.fillRect(X, FY - 34, IW, 2);
  let qr = null; if (o.qr != null) try { qr = await loadImg(`../api/qr.svg?p=${encodeURIComponent(o.qr)}${lang !== 'en' ? '&lang=' + lang : ''}`); } catch {}
  const tw = qr ? IW - Q - 40 : IW;
  ctx.fillStyle = INK; fit(o.cta, 800, 50, 32, tw); ctx.fillText(o.cta, X, FY + 46, tw);
  ctx.fillStyle = MUTE; ctx.font = '500 30px Nunito' + CJK; wrapLines(ctx, o.ctaSub, tw).slice(0, 2).forEach((l, i) => ctx.fillText(l, X, FY + 100 + i * 42));
  ctx.fillStyle = INK; ctx.font = '700 26px Nunito'; ctx.fillText(SITE, X, FY + 186);
  if (qr) { rrect(ctx, W - X - Q, FY, Q, Q, 20); ctx.fillStyle = '#FFFFFF'; ctx.fill(); ctx.drawImage(qr, W - X - Q + 10, FY + 10, Q - 20, Q - 20); }
  return cv;
}
// an invitation for our sync day, sent to one friend: a ticket with the date, why this day, the colours we're both lucky with
// to wear that day, and a QR code back to our painting
async function drawDayCard(o) {
  await Promise.all(["800 64px 'Nunito'", "800 150px 'Nunito'", '700 44px Nunito', '600 28px Nunito', '500 30px Nunito'].map((f) => document.fonts.load(f + CJK)));
  const W = 1080, H = 1920, X = 72, IW = W - 2 * X, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d'), img = await loadImg(full(o.art)), L1 = S.C.elements[o.lucky[0]], L2 = S.C.elements[o.lucky[1] || o.lucky[0]], INK = '#2E2822', MUTE = '#857B70';
  const bg = ctx.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, L1.tint); bg.addColorStop(0.5, '#FBF7F0'); bg.addColorStop(1, L2.tint); ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  const center = (txt, y, max = IW) => { ctx.textAlign = 'center'; ctx.fillText(txt, W / 2, y, max); ctx.textAlign = 'left'; };
  const fit = (txt, weight, size, min, max) => { ctx.font = `${weight} ${size}px 'Nunito'` + CJK; while (ctx.measureText(txt).width > max && size > min) { size -= 2; ctx.font = `${weight} ${size}px 'Nunito'` + CJK; } return size; };
  // header
  ctx.save(); rrect(ctx, X, 76, 56, 56, 14); ctx.clip(); ctx.drawImage(await loadImg('logo-96.png'), X, 76, 56, 56); ctx.restore();
  ctx.fillStyle = INK; ctx.font = "800 50px 'Nunito'"; ctx.fillText('flow day', X + 72, 120);
  ctx.font = '700 32px Nunito' + CJK; const lw = Math.min(520, ctx.measureText(o.label).width + 56); rrect(ctx, W - X - lw, 74, lw, 60, 30); ctx.fillStyle = L1.color; ctx.fill();
  ctx.fillStyle = '#FFFFFF'; ctx.textAlign = 'center'; ctx.fillText(o.label, W - X - lw / 2, 116, lw - 40); ctx.textAlign = 'left';
  // the question, big; the question and the ticket sit centred between the header and the footer
  ctx.font = '500 34px Nunito' + CJK; const whyN = Math.min(2, wrapLines(ctx, o.why, IW - 140).length);
  const tH = 470 + 30 + 410 + (whyN - 1) * 48 + (o.luckyNames?.length ? 82 : 0) + 60, dy = Math.max(0, (H - 264 - 160 - 320 - tH) / 2);
  ctx.fillStyle = INK; fit(o.title, 800, 84, 50, IW); center(o.title, 260 + dy);
  // the ticket: the painting on top, a perforated line, then the date
  ctx.font = '500 34px Nunito' + CJK; const whyLines = wrapLines(ctx, o.why, IW - 140).slice(0, 2);
  const TY = 320 + dy, PH = 470, CUT = TY + PH + 30, R = 30, WY = CUT + 410 + (whyLines.length - 1) * 48 + (o.luckyNames?.length ? 82 : 0), TH = WY + 60 - TY;
  ctx.save(); ctx.shadowColor = 'rgba(40,30,20,.18)'; ctx.shadowBlur = 40; ctx.shadowOffsetY = 18;
  ctx.beginPath(); ctx.moveTo(X + 40, TY); ctx.lineTo(W - X - 40, TY); ctx.arcTo(W - X, TY, W - X, TY + 40, 40); ctx.lineTo(W - X, CUT - R); ctx.arc(W - X, CUT, R, -Math.PI / 2, Math.PI / 2, true);
  ctx.lineTo(W - X, TY + TH - 40); ctx.arcTo(W - X, TY + TH, W - X - 40, TY + TH, 40); ctx.lineTo(X + 40, TY + TH); ctx.arcTo(X, TY + TH, X, TY + TH - 40, 40); ctx.lineTo(X, CUT + R); ctx.arc(X, CUT, R, Math.PI / 2, -Math.PI / 2, true);
  ctx.lineTo(X, TY + 40); ctx.arcTo(X, TY, X + 40, TY, 40); ctx.closePath(); ctx.fillStyle = '#FFFDF9'; ctx.fill(); ctx.restore();
  ctx.save(); rrect(ctx, X + 24, TY + 24, IW - 48, PH - 24, 28); ctx.clip(); const ih = Math.max(PH, (IW - 48) * img.height / img.width), iw = ih * img.width / img.height; ctx.drawImage(img, X + 24 + (IW - 48 - iw) / 2, TY + 24 + (PH - 24 - ih) / 2, iw, ih); ctx.restore();
  ctx.strokeStyle = '#E3D9CC'; ctx.lineWidth = 3; ctx.setLineDash([14, 12]); ctx.beginPath(); ctx.moveTo(X + R + 16, CUT); ctx.lineTo(W - X - R - 16, CUT); ctx.stroke(); ctx.setLineDash([]);
  // the date
  ctx.fillStyle = L1.color; ctx.font = '700 32px Nunito' + CJK; center(o.dayLabel, CUT + 92);
  ctx.fillStyle = INK; fit(o.date, 800, 150, 90, IW - 120); center(o.date, CUT + 250);
  ctx.fillStyle = MUTE; ctx.font = '700 44px Nunito' + CJK; center(o.week, CUT + 326);
  ctx.fillStyle = INK; ctx.font = '500 34px Nunito' + CJK; whyLines.forEach((l, i) => center(l, CUT + 410 + i * 48, IW - 140));
  // what to wear that day: our lucky colours
  if (o.luckyNames?.length) {
    const ly = WY; ctx.font = '600 30px Nunito' + CJK;
    const parts = [[null, o.wearLabel], ...o.luckyNames.map((n, i) => [[L1, L2][i].color, n])];
    const tw = parts.reduce((w, [c, n]) => w + ctx.measureText(n).width + (c ? 36 : 0) + 24, -24); let lx = (W - tw) / 2;
    for (const [c, n] of parts) { if (c) { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(lx + 12, ly - 11, 12, 0, Math.PI * 2); ctx.fill(); lx += 36; } ctx.fillStyle = c ? INK : MUTE; ctx.fillText(n, lx, ly); lx += ctx.measureText(n).width + 24; }
  }
  // footer: QR
  const FY = H - 230, Q = 170;
  ctx.fillStyle = 'rgba(46,40,34,.12)'; ctx.fillRect(X, FY - 34, IW, 2);
  let qr = null; if (o.qr != null) try { qr = await loadImg(`../api/qr.svg?p=${encodeURIComponent(o.qr)}${lang !== 'en' ? '&lang=' + lang : ''}`); } catch {}
  const tw2 = qr ? IW - Q - 40 : IW;
  ctx.fillStyle = INK; fit(o.cta, 800, 50, 32, tw2); ctx.fillText(o.cta, X, FY + 46, tw2);
  ctx.fillStyle = MUTE; ctx.font = '500 30px Nunito' + CJK; wrapLines(ctx, o.ctaSub, tw2).slice(0, 2).forEach((l, i) => ctx.fillText(l, X, FY + 100 + i * 42));
  ctx.fillStyle = INK; ctx.font = '700 26px Nunito'; ctx.fillText(SITE, X, FY + 186);
  if (qr) { rrect(ctx, W - X - Q, FY, Q, Q, 20); ctx.fillStyle = '#FFFFFF'; ctx.fill(); ctx.drawImage(qr, W - X - Q + 10, FY + 10, Q - 20, Q - 20); }
  return cv;
}
export const sendDayCard = (o, share) => shareImage(() => drawDayCard(o), 'flowday-day.jpg', share?.kind || 'together', { ...share, withText: true });
// sending the card to one friend: pick (or write) a short note first, see the card change, then share it with a message to them
export async function sendPairCard(o, share) {
  const notes = [t('Thanks for always being there.'), t('Turns out we really click.'), t('Free that day? Let’s hang out.'), t('This card is for you.')];
  let note = notes[0], busy = 0;
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><p class="eyebrow">${t('Relationship card')}</p><h2 class="h1">${esc(o.sendLabel)}</h2>
    <div class="pc-prev"><img id="pcImg" alt=""></div>
    <p class="label" style="margin:12px 0 6px">${t('Add a note')}</p>
    <div class="pc-notes">${notes.map((n, i) => `<button type="button" class="chip${i ? '' : ' on'}" data-n="${i}">${esc(n)}</button>`).join('')}</div>
    <input class="input" id="pcOwn" maxlength="24" placeholder="${t('Or write your own')}" style="margin-top:8px">
    <button class="btn block" id="pcNext" style="margin-top:12px">${esc(o.sendLabel)}</button>`);
  const draw = async () => { const k = ++busy, cv = await drawPairCard({ ...o, note }); if (k === busy && $('#pcImg')) $('#pcImg').src = cv.toDataURL('image/jpeg', 0.8); };
  draw();
  $$('.pc-notes [data-n]').forEach((b) => b.addEventListener('click', () => { $$('.pc-notes .chip').forEach((c) => c.classList.toggle('on', c === b)); $('#pcOwn').value = ''; note = notes[+b.dataset.n]; draw(); }));
  let tm; $('#pcOwn').addEventListener('input', (e) => { clearTimeout(tm); tm = setTimeout(() => { const v = e.target.value.trim(); $$('.pc-notes .chip').forEach((c) => c.classList.remove('on')); note = v || ''; draw(); }, 300); });
  $('#pcNext').addEventListener('click', () => shareImage(() => drawPairCard({ ...o, note }), 'flowday-us.jpg', share?.kind || 'pair', { ...share, withText: true }));
}
// today's outfit as a page from a lookbook made for one person: who it is for, the lucky color as a paint chip as tall as the
// photo with their own three colors under it, and why. o.photo: the dyed picture, o.base: [[name, hex] × 3]
async function drawWearCard(o) {
  await Promise.all(["800 120px 'Nunito'", '700 44px Nunito', '600 28px Nunito'].map((f) => document.fonts.load(f + CJK)));
  const W = 1080, H = 1920, X = 72, IW = W - 2 * X, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d'), [img, who] = await Promise.all([loadImg(o.photo), loadImg(o.art)]), INK = '#3A2F25', MUTE = '#85786A';
  const rgb = [1, 3, 5].map((i) => parseInt(o.hex.slice(i, i + 2), 16)), mix = (k, to = [255, 251, 243]) => `rgb(${rgb.map((v, i) => Math.round(v + (to[i] - v) * k)).join()})`;
  const light = (h) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); return r * .3 + g * .59 + b * .11 > 150; };
  const fit = (txt, weight, size, min, max) => { do { ctx.font = `${weight} ${size}px 'Nunito'` + CJK; size -= 2; } while (ctx.measureText(txt).width > max && size > min); };
  const bg = ctx.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, mix(.62)); bg.addColorStop(.45, mix(.86)); bg.addColorStop(1, '#FFFBF3'); ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  // header
  ctx.save(); rrect(ctx, X, 72, 56, 56, 14); ctx.clip(); ctx.drawImage(await loadImg('logo-96.png'), X, 72, 56, 56); ctx.restore();
  ctx.fillStyle = INK; ctx.font = "800 48px 'Nunito'"; ctx.fillText('flow day', X + 72, 115);
  ctx.font = '700 32px Nunito' + CJK; ctx.textAlign = 'right'; ctx.fillText(o.date, W - X, 112); ctx.textAlign = 'left';
  // who it is made for
  const A = 92, ay = 178, k = Math.max(A / who.width, A / who.height);
  ctx.save(); ctx.beginPath(); ctx.arc(X + A / 2, ay + A / 2, A / 2, 0, Math.PI * 2); ctx.fillStyle = '#FFFBF3'; ctx.fill(); ctx.clip(); ctx.drawImage(who, X + (A - who.width * k) / 2, ay + (A - who.height * k) / 2, who.width * k, who.height * k); ctx.restore();
  ctx.fillStyle = INK; fit(o.made, 800, 42, 26, IW - A - 22); ctx.fillText(o.made, X + A + 22, ay + 42, IW - A - 22); ctx.fillStyle = MUTE; fit(o.look, 700, 31, 22, IW - A - 22); ctx.fillText(o.look, X + A + 22, ay + 84, IW - A - 22);
  // the color, big
  ctx.fillStyle = INK; fit(o.title, 800, 92, 50, IW); ctx.fillText(o.title, X - 3, 384);
  // the photo and the paint chips
  const PY = 432, PH = 1068, PW = 712, CX = X + PW + 20, CW = W - X - CX;
  ctx.save(); ctx.shadowColor = 'rgba(50,35,20,.28)'; ctx.shadowBlur = 44; ctx.shadowOffsetY = 20; rrect(ctx, X, PY, PW, PH, 40); ctx.fillStyle = '#EEE'; ctx.fill(); ctx.restore();
  ctx.save(); rrect(ctx, X, PY, PW, PH, 40); ctx.clip(); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(img, X, PY, PW, PH); ctx.restore();
  ctx.font = '800 32px Nunito' + CJK; const sw = ctx.measureText(o.style).width + 52; rrect(ctx, X + 24, PY + 24, sw, 60, 30); ctx.fillStyle = 'rgba(255,253,248,.92)'; ctx.fill(); ctx.fillStyle = INK; ctx.fillText(o.style, X + 50, PY + 66);
  const chip = (y, h, hex, name, small) => {
    ctx.save(); ctx.shadowColor = 'rgba(50,35,20,.16)'; ctx.shadowBlur = 20; ctx.shadowOffsetY = 8; rrect(ctx, CX, y, CW, h, 28); ctx.fillStyle = hex; ctx.fill(); ctx.restore();
    ctx.fillStyle = light(hex) ? INK : '#FFFBF3'; ctx.font = '700 25px Nunito' + CJK; if (small) wrapLines(ctx, small, CW - 44).forEach((l, i) => ctx.fillText(l, CX + 24, y + 50 + i * 32));
    let fs = small ? 46 : 32, ls; do { ctx.font = `800 ${fs}px Nunito` + CJK; ls = wrapLines(ctx, name, CW - 44); fs -= 2; } while (fs > 22 && (ls.length > 2 || ls.some((l) => ctx.measureText(l).width > CW - 44)));
    ls.forEach((l, i) => ctx.fillText(l, CX + 24, y + h - 26 - (ls.length - 1 - i) * (fs + 8)));
  };
  chip(PY, 510, o.hex, o.color, o.today);
  ctx.fillStyle = MUTE; ctx.font = '700 25px Nunito' + CJK; ctx.fillText(o.baseLabel, CX + 6, PY + 562, CW);
  o.base.forEach(([n, h], i) => chip(PY + 584 + i * 166, 152, h, n));
  // why it is this person's
  ctx.fillStyle = INK; let ws = 38, wl; do { ctx.font = `700 ${ws}px Nunito` + CJK; wl = wrapLines(ctx, o.why, IW); ws -= 2; } while (wl.length > 3 && ws > 26);
  const wy = 1572 + (3 - wl.length) * 14; wl.forEach((l, i) => ctx.fillText(l, X, wy + i * (ws + 18)));
  // footer: a QR code to find your own
  const FY = H - 188, Q = 148; let qr = null; try { qr = await loadImg(`../api/qr.svg?p=${encodeURIComponent(o.qr)}${lang !== 'en' ? '&lang=' + lang : ''}`); } catch {}
  ctx.fillStyle = 'rgba(58,47,37,.14)'; ctx.fillRect(X, FY - 24, IW, 2);
  ctx.fillStyle = INK; const tw = IW - Q - 36; fit(o.cta, 800, 48, 30, tw); ctx.fillText(o.cta, X, FY + 62); ctx.fillStyle = MUTE; ctx.font = '700 28px Nunito'; ctx.fillText(SITE, X, FY + 114);
  if (qr) { rrect(ctx, W - X - Q, FY, Q, Q, 18); ctx.fillStyle = '#FFFFFF'; ctx.fill(); ctx.drawImage(qr, W - X - Q + 9, FY + 9, Q - 18, Q - 18); }
  return cv;
}
export const shareWear = (make, share) => shareImage(async () => drawWearCard(await make()), 'flowday-look.jpg', 'wear', share);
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
  save: '<path d="M12 4v11m0 0 4.2-4.2M12 15l-4.2-4.2"/><path d="M4.5 16v2.2A1.8 1.8 0 0 0 6.3 20h11.4a1.8 1.8 0 0 0 1.8-1.8V16"/>',
  send: '<path d="M20.5 3.5 10 14M20.5 3.5 14 20.5l-4-6.5-6.5-4z"/>',
  whatsapp: '<path d="M12 3.2a8.8 8.8 0 0 0-7.6 13.3L3.2 20.8l4.4-1.2A8.8 8.8 0 1 0 12 3.2Z"/><path d="M8.6 8.3c.2-.4.5-.4.8-.4h.5c.2 0 .4 0 .5.4l.7 1.6c0 .2 0 .4-.1.5l-.5.6c-.1.2-.1.3 0 .5a6 6 0 0 0 2.8 2.5c.2.1.4.1.5 0l.6-.7c.2-.2.4-.2.6-.1l1.6.8c.2.1.3.2.3.4 0 .8-.6 1.8-1.6 1.9-2.8.2-6.6-2.8-6.9-5.5-.1-.8.1-1.6.6-2.1Z"/>',
  x: '<path d="M4 4l16 16M20 4 4 20"/>',
  facebook: '<path d="M14.5 8.5H16V5.6h-2.1c-2.3 0-3.4 1.4-3.4 3.4v1.6H8.5v2.9h2V21h3v-7.5h2.1l.4-2.9h-2.5V9.3c0-.5.3-.8 1-.8Z"/>',
  pinterest: '<circle cx="12" cy="12" r="8.8"/><path d="M11 20.5 12.4 14m0 0c-.4-.6-.6-1.4-.4-2.2.4-1.5 2.8-1.6 3-.1.3 2-1.4 4.2-3 3.4"/><path d="M9 15a4.3 4.3 0 1 1 7.8-2.5"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
};
const ico = (k) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICON[k]}</svg>`;
// what the page says above the picture, by what is being shared: a reason to send it, about the friend and not about us
const ASK = { sign: '60 portraits. Which one is your friend?', elements: 'What’s your friend’s mix?', today: 'Is your friend having a good day?', wear: 'What’s your friend’s color today?',
  name: 'What would your friend be called?', oracle: 'Send it to someone who needs it', pouch: 'Pass a little luck on', pair: 'Send it to them', together: 'Send it to them' };
const IOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (/mac/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
// share.title: the words above; share.peek: a friend (cut-out picture) who climbs up behind the picture and holds it, with confetti.
// Confetti: [x, y from the middle of the stage's top when the picture is 348 high, 1 paper / 0 star]
const BITS = [[-160, 18, 0], [-118, 52, 1], [-172, 96, 1], [-134, 140, 0], [-160, 196, 1], [-124, 236, 1], [-170, 284, 0], [-132, 330, 1], [-162, 378, 1], [-126, 424, 0], [-100, 8, 1], [152, 10, 1], [112, 40, 0], [170, 72, 1], [128, 122, 1], [164, 166, 0], [130, 212, 1], [172, 250, 1], [134, 300, 0], [160, 344, 1], [128, 390, 1], [166, 430, 0], [98, 86, 1]];
const PAPER = ['#e9c87d', '#e0574a', '#5b8fe0', '#ffd97a', '#f3a6b4'];
const confetti = () => `<span class="shr-bits" aria-hidden="true">${BITS.map(([x, y, paper], i) => `<i class="${paper ? '' : 's'}" style="--x:calc(var(--ph) * ${(x / 348).toFixed(3)});--y:calc(var(--ph) * ${(y / 348).toFixed(3)});--r:${(i * 47) % 360}deg;--d:${650 + (i * 37) % 260}ms;${paper ? `--c:${PAPER[i % 5]};width:${7 + (i % 3) * 2}px;height:${12 + (i % 2) * 5}px` : `font-size:${20 + (i % 3) * 6}px`}">${paper ? '' : '★'}</i>`).join('')}</span>`;
export async function shareImage(make, filename, kind, share = {}) {
  const link = share.link || shareLink('', kind), text = share.text || t("What's your nature portrait?"), x = `<button class="x" aria-label="${t('Close')}">×</button>`;
  openSheet(`<div class="shr-in">${x}<div class="shr-wait"><span class="shr-spin"></span><p>${t('Getting it ready…')}</p></div></div>`, 'shr lite');
  let cv;
  try { cv = await make(); } catch { toast(t('Could not make the image. Please try again.')); return; }
  const url = cv.toDataURL('image/jpeg', 0.9);
  const blob = await new Promise((ok) => cv.toBlob(ok, 'image/jpeg', 0.9));
  const file = new File([blob], filename, { type: 'image/jpeg' });
  const tiny = document.createElement('canvas'); tiny.width = 18; tiny.height = 32; const tx = tiny.getContext('2d', { willReadFrequently: true }); tx.drawImage(cv, 0, 0, 18, 32); // the backdrop of a dark picture: itself, far out of focus; a light one gets warm paper
  const px = tx.getImageData(0, 0, 18, 32).data; let lum = 0; for (let i = 0; i < px.length; i += 4) lum += px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11; const light = lum / (px.length / 4) > 130;
  // app browsers (Instagram, TikTok…) usually can't share files or download: there, press-and-hold to save and copy the link
  const native = canNativeShare(); // inside the iOS app: the system share sheet
  const canFiles = native || (!IN_APP && navigator.canShare && navigator.canShare({ files: [file] }));
  const touch = matchMedia('(pointer: coarse)').matches;
  // Saving. An app with saveImage puts it in Photos at once. Other iPhones only let the system menu do that ("Save Image" in it;
  // a download would land in Files). Android and computers download; Android shows downloads in the gallery.
  const save = canSaveImage() ? 'now' : native || (IOS && canFiles) ? 'menu' : IN_APP || IOS ? 'hold' : 'file';
  // the image goes out alone (adding text makes iOS drop Instagram Stories / TikTok from the list); the line and link have their own button
  const enc = encodeURIComponent, pin = share.slug ? `${shareBase()}api/us/og/pin/${share.slug}.jpg${lang !== 'en' ? '?lang=' + lang : ''}` : '';
  const go = {
    whatsapp: `https://wa.me/?text=${enc(text + ' ' + link)}`,
    x: `https://x.com/intent/post?text=${enc(text)}&url=${enc(link)}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${enc(link)}`,
    ...(pin ? { pinterest: `https://www.pinterest.com/pin/create/button/?url=${enc(link)}&media=${enc(pin)}&description=${enc(text)}` } : {}),
  };
  const NAME = { whatsapp: 'WhatsApp', x: 'X', facebook: 'Facebook', pinterest: 'Pinterest' };
  const saveIn = `${ico('save')}<span>${touch ? t('Save to Photos') : t('Download image')}</span>`;
  openSheet(`<div class="shr-in">${light ? '' : `<img class="shr-bg" src="${tiny.toDataURL()}" alt="">`}${x}
    <h2 class="shr-h">${esc(share.title || t(ASK[kind] || 'Know someone who’d like this?'))}</h2>
    <div class="shr-stage${share.peek ? ' peek' : ''}"><span class="shr-glow" aria-hidden="true"></span>${share.peek ? confetti() : ''}
      <span class="shr-pic" style="aspect-ratio:${cv.width}/${cv.height}"><img class="shot" src="${url}" alt="${t('Your Flow Day image')}"><i aria-hidden="true"></i>${share.peek ? `<span class="shr-peek" aria-hidden="true"><img src="${share.peek}" alt=""></span>` : ''}</span></div>
    ${save === 'hold' ? `<p class="shr-hold">${ico('save')}<span>${t('Press and hold the picture to save it')}</span></p>` : ''}
    <div class="shr-btns">${save === 'hold' ? '' : save === 'file' ? `<a class="btn shr-save" id="doSave" href="${url}" download="${filename}">${saveIn}</a>` : `<button type="button" class="btn shr-save" id="doSave">${saveIn}</button>`}
      ${canFiles ? `<button type="button" class="btn shr-go" id="doShare">${ico('send')}<span>${t('Send to a friend')}</span></button>` : ''}</div>
    ${save === 'menu' ? `<p class="shr-tip">${t('To save, choose “Save Image” in the menu that opens.')}</p>` : ''}
    <button type="button" class="shr-line" id="doLine"><span>${esc(text)}</span><b>${t('Copy')}</b></button>
    <div class="sharerow">${Object.entries(go).map(([k, u]) => `<a href="${u}" target="_blank" rel="noopener" data-to="${k}">${ico(k)}<span>${NAME[k]}</span></a>`).join('')}
      <button type="button" id="doLink">${ico('link')}<span>${t('Copy link')}</span></button></div>
    ${IN_APP && IN_APP_NAME ? `<p class="shr-tip">${t('Sharing works best in Safari or Chrome: use the ··· menu in {app} to open this page there.', { app: IN_APP_NAME })}</p>` : ''}</div>`, light ? 'shr lite' : 'shr', share.onClose || null);
  const log = (step) => track('us_share', { sign: kind, slug: share.slug, step }), copy = async (v, done, ask) => { try { await navigator.clipboard.writeText(v); toast(done); } catch { prompt(ask, v); } };
  log('open');
  const saved = () => { toast(t('Saved to Photos')); log('saved'); };
  $('#doShare')?.addEventListener('click', async () => {
    if (native) { const r = await nativeShare(share.withText ? { image: url, text, url: link } : { image: url }); if (/SaveToCameraRoll/.test(r?.activity)) saved(); else if (r) log('shared'); return; }
    try { await navigator.share(share.withText ? { files: [file], text: `${text} ${link}` } : { files: [file] }); log('shared'); } catch {}
  });
  $('#doSave')?.addEventListener('click', async () => {
    log('save');
    if (save === 'file') { if (touch) toast(t('Saved. Look in your gallery or downloads.')); return log('saved'); }
    if (save === 'now') { const r = await saveImage(url); if (r === true) return saved(); return toast(r === 'denied' ? t('Allow Flow Day to add photos in iPhone Settings.') : t('Could not save it. Press and hold the picture instead.')); }
    if (native) { const r = await nativeShare({ image: url }); if (/SaveToCameraRoll/.test(r?.activity)) saved(); return; }
    try { await navigator.share({ files: [file] }); } catch {}
  });
  $$('.sharerow [data-to]').forEach((a) => a.addEventListener('click', () => log(a.dataset.to)));
  $('#doLink').addEventListener('click', () => { copy(link, t('Link copied'), t('Copy this link')); log('link'); });
  $('#doLine').addEventListener('click', () => { copy(`${text} ${link}`, t('Copied. Paste it with your picture.'), t('Copy this link')); log('line'); });
}
export const shareSign = (p) => shareImage(() => drawCard({ art: art(p), el: elOf(p), kicker: t('My nature portrait'), title: signName(p), sub: familyName(p), meta: p.cn, body: p.intro }), `flowday-${p.slug}.jpg`, 'sign', { link: shareLink(`s/${p.slug}`, 'sign'), slug: p.slug, text: t("I'm {sign}. Which of the 60 are you?", { sign: zh ? signName(p) : aSign(p) }) });
export const sharePair = (o, share) => shareImage(() => drawCard(o), `flowday-pair.jpg`, share?.kind || 'pair', share);
export const drawCardPublic = drawCard;
