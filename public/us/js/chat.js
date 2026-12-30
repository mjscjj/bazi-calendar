import { allowAI } from './ai-permissions.js';
// Ask Flow Day: the AI follow-up chat, one conversation a day. Opened from the lot's reading ("Ask about this lot")
// and from Today ("Ask about your day"). The numbers come from the same rules as the rest of the app (server/chat.js);
// the AI picks a skill and talks. Each skill's result is a card here: best days (save one), a day, your hours,
// a thing that suits you or a gift that suits them, you and someone, this year and your 10-year cycle, a moon-block toss, a saved plan, one small act.
// Replies stream in as they're written; each ends with three tap-to-ask suggestions.
import { $, $$, esc, S, api, t, zh, lang, track, toast, buzz, sfx, reduced, canPickPicture, fmt, localDay, hourRange, level, tenName, toneWord, toneOf, theme, byGz, art, signName, you, openSheet, closeSheet, ring, ApiError, elStyle, elOf } from './core.js';
import { needAccount, takeDraft } from './onboard.js';
import { pairEn } from './friends.js';
import { fitDoors, takePhoto, askOf, CAM, fitCard } from './fit.js';
import { paintItems } from './wear.js';
import { pet, petName, petFace, petPic, species, openPet } from './pet.js';

const BLOCKS = { sheng: 'art/luck/moon-blocks.webp', xiao: 'art/luck/jiao-both-flat.webp', yin: 'art/luck/jiao-both-round.webp' }, HELD = 'art/luck/jiao-held.webp';
const ORDER = [3, 4, 5, 6, 7, 8, 9, 10, 11, 0, 1, 2]; // the hour band runs from 5 AM
const TZ = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; } })();
let st = null; // { from, left, daily, busy, list }
let petBack = null; // the chat to reopen when the companion sheet (opened from the chat) closes

// line icons for the skills (stroke, no fill)
const ic = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = {
  pick: ic('<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M8 3v4M16 3v4M3.5 10h17M9 14.5l2 2 4-4"/>'),
  day: ic('<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>'),
  hours: ic('<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>'),
  pair: ic('<circle cx="9" cy="12" r="5.5"/><circle cx="15" cy="12" r="5.5"/>'),
  year: ic('<path d="M4 18c3-8 13-8 16 0"/><path d="M12 6v3M6.5 8.5l1.6 2M17.5 8.5l-1.6 2"/>'),
  jiao: ic('<path d="M4 14c0-4 3-7 7-7-1 4-3 7-7 7zM20 14c0-4-3-7-7-7 1 4 3 7 7 7z"/><path d="M8 19h8"/>'),
  plan: ic('<path d="M7 3.5h10a1.5 1.5 0 0 1 1.5 1.5v15.5L12 17l-6.5 3.5V5A1.5 1.5 0 0 1 7 3.5z"/>'),
  act: ic('<path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"/>'),
  tag: ic('<path d="M12.5 3.5H20V11l-8.7 8.7a1.8 1.8 0 0 1-2.6 0l-4.9-4.9a1.8 1.8 0 0 1 0-2.6z"/><path d="M16 7.6v.1M8.6 13l2 2 3.6-4"/>'),
  gift: ic('<rect x="4" y="9" width="16" height="11" rx="2"/><path d="M4 13h16M12 9v11M12 9C8 9 7 4.5 9.5 4.5S12 9 12 9zM12 9c4 0 5-4.5 2.5-4.5S12 9 12 9z"/>'),
  send: ic('<path d="M12 19V5M6 11l6-6 6 6"/>'),
  spark: ic('<path d="M12 3c.6 4.6 2.4 6.4 7 7-4.6.6-6.4 2.4-7 7-.6-4.6-2.4-6.4-7-7 4.6-.6 6.4-2.4 7-7z"/>'),
};
// the app's own tools, one small row on an empty chat: some ask right away, some start a sentence for you to finish
const SKILLS = () => [
  ['pick', t('Find a good day'), t('Find me a good day to '), false],
  ['jiao', t('Toss the moon blocks'), t('Toss the blocks for me: should I '), false],
  ['pair', t('Me and someone'), t('How do I get along with '), false],
  ['hours', t('My best hours'), t('What are my best hours today?'), true],
  ['year', t('This year for me'), t('How is this year for me, and my 10-year cycle?'), true],
  ['plan', t('Save a plan'), t('Save a plan: '), false],
];
// small choices people are making anyway; they take turns, a few a day (the picker covers "this thing" and "a gift")
const WONDER = () => [
  t('Gold or silver: which suits me?'), t('Send that message today or tomorrow?'), t('What color bag should I get?'), t('Is today good for asking for a favor?'),
  t('Which day soon is best for a date?'), t('Go out tonight or stay in?'), t('What color phone case suits me?'), t('When should I get my next haircut?'),
  t('What color should I wear to an interview?'), t('Be bold or take it slow this week?'), t('What should I treat myself to?'), t('Is today good for a big decision?'),
];
const wonder = (n, from = 0) => { const all = WONDER(), k = Math.round(Date.parse(localDay() + 'T12:00:00Z') / 864e5) * 4 + from; return Array.from({ length: n }, (_, i) => all[(k + i) % all.length]); };

// "should I…?": what people can't decide on. A tap opens the chat, the companion asks one thing back, and the answer
// (typed, or a photo for a thing) goes out together with the question.
const cam = (a, b) => (canPickPicture() ? a : b);
const SHOULD = () => ({
  buy: [t('Should I buy it?'), cam(t('What are you thinking of buying? Show me, or just tell me.'), t('What are you thinking of buying?')), t('Like: a brown leather bag'), 1],
  go: [t('Should I go?'), t('Where to, and when?'), t('Like: a friend’s party on Saturday')],
  give: [t('Should I give it?'), cam(t('What is it, and who is it for? A photo works too.'), t('What is it, and who is it for?')), t('Like: a pink scarf for my mom'), 1],
  say: [t('Should I say it?'), t('What do you want to say, and to whom?'), t('Like: asking my boss for a raise')],
  meet: [t('Should I meet them?'), t('Who is it, and when?'), t('Like: dinner with an old friend on Friday')],
});
const shouldChips = (cls) => Object.entries(SHOULD()).map(([k, [x]]) => `<button type="button" class="${cls}" data-ask="${k}">${esc(x)}</button>`).join('');

// ---------- entry: a small "ask about…" box with three starters, placed under the lot and on Today ----------
// matter: which of today's lots (members can ask about up to three matters a day), so the chat starts from that one
// a new name or look for the companion shows on the ask boxes already on the page
document.addEventListener('pet-changed', () => $$('.askbox').forEach((f) => { const lot = f.dataset.from === 'lot'; f.querySelector('.askbox-h').innerHTML = askFace(); f.q.placeholder = askHint(lot); }));
// the compact box: the companion on the left with an AI tag, the question line and one row of starters beside it
const askFace = () => `${pet() ? petFace(pet(), 'pet-av') : ICON.spark}<span class="ai-tag">AI</span>`;
const askHint = (lot) => (pet() ? (lot ? t('Ask {name} about this lot…', { name: petName() }) : t('Not sure? Ask {name}', { name: petName() })) : lot ? t('Ask anything about it…') : t('Not sure? Ask here'));
export function askBoxHtml(kind, matter) {
  const lot = kind === 'lot';
  const starters = lot ? [t('What does this lot mean for me?'), t('What should I do first?'), t('Toss the blocks for me')]
    : [];
  return `<form class="askbox" data-from="${lot ? 'lot' : 'day'}"${lot && matter ? ` data-matter="${+matter}"` : ''}>
    <span class="askbox-h" aria-hidden="true">${askFace()}</span>
    <div class="askbox-main"><div class="askbox-row"><input class="input" name="q" maxlength="300" autocomplete="off" placeholder="${esc(askHint(lot))}" aria-label="${lot ? t('Ask about this lot') : t('Ask about your day')}"><button class="askbox-go" aria-label="${t('Ask')}">${ICON.send}</button></div>
    <div class="askbox-chips">${lot ? '' : shouldChips('ab-fit')}${starters.map((x) => `<button type="button">${esc(x)}</button>`).join('')}</div></div></form>`;
}
export function bindAskBox(root) {
  const f = root?.querySelector('.askbox'); if (!f) return;
  const draft = f.dataset.from === 'day' && takeDraft('today');
  if (draft) { f.q.value = draft.question; f.scrollIntoView({ block: 'center' }); }
  const go = (text) => {
    if (!S.me) f.q.value = text;
    openChat({ from: f.dataset.from, text, matter: +f.dataset.matter || 0 });
  };
  f.addEventListener('submit', (e) => { e.preventDefault(); const v = f.q.value.trim(); go(v); if (S.me) f.q.value = ''; });
  $$('.askbox-chips button', f).forEach((b) => b.addEventListener('click', () => (b.dataset.ask ? openChat({ from: 'day', ask: b.dataset.ask }) : go(b.textContent))));
}

// ---------- the chat sheet ----------
export async function openChat({ from = '', text = '', matter = 0, ask = '' } = {}) {
  if (needAccount(t('Create a free account to ask Flow Day. Ten questions a day, free.'), 'today', text ? { question: text } : null)) return;
  track('us_chat_open', { from: from || 'app', q: !!text });
  st = { from, matter, left: null, daily: 10, busy: false, list: [] };
  const p = pet();
  openSheet(`<div class="chat-head">${p ? `<button type="button" class="chat-pet" id="chatPet" aria-label="${esc(t('Your companion'))}">${petFace(p)}</button><div><b>${esc(petName(p))}</b><small>${esc(t('Your {animal} · knows your chart and today', { animal: species(p.kind) }))}</small></div>` : `<span class="chat-av">${ICON.spark}</span><div><b>${t('Ask Flow Day')}</b><small>${t('AI that knows your chart and today')}</small></div>`}<button class="x" aria-label="${t('Close')}">×</button></div>
    <div class="chat-log" id="chatLog" aria-live="polite"><div class="chat-wait"><i></i><i></i><i></i></div></div>
    <div class="chat-quick" id="chatQuick" hidden>${shouldChips('')}</div>
    <form class="chat-in" id="chatIn"><textarea id="chatQ" rows="1" maxlength="300" placeholder="${t('Ask a question…')}" aria-label="${t('Ask a question')}"></textarea><button class="chat-send" id="chatSend" aria-label="${t('Send')}">${ICON.send}</button></form>
    <p class="chat-foot" id="chatFoot">${t('AI-generated, for reflection, not prediction.')}</p>`, 'chatpanel', () => { st = null; }).setAttribute('style', elStyle(elOf(you())));
  $('#chatPet')?.addEventListener('click', () => { const back = { from, matter, at: location.hash }; openPet(); petBack = back; });
  const q = $('#chatQ');
  const grow = () => { q.style.height = 'auto'; q.style.height = Math.min(120, q.scrollHeight) + 'px'; };
  q.addEventListener('input', grow);
  q.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('#chatIn').requestSubmit(); } });
  $('#chatIn').addEventListener('submit', (e) => { e.preventDefault(); const v = q.value.trim(); if (v) { q.value = ''; grow(); send(st?.ask ? `${SHOULD()[st.ask][0]}${zh ? '：' : ' '}${v}` : v); } });
  $$('#chatQuick button').forEach((b) => b.addEventListener('click', () => lead(b.dataset.ask)));
  let r;
  try { r = await api('GET', 'chat'); } catch (e) { if (st) $('#chatLog').innerHTML = `<p class="chat-err">${esc(e.message)}</p>`; return; }
  if (!st) return;
  Object.assign(st, { left: r.left, daily: r.daily, list: r.list });
  if (!r.on) { $('#chatLog').innerHTML = `<p class="chat-err">${t('Ask Flow Day is resting right now. Please try again later.')}</p>`; $('#chatIn').hidden = true; return; }
  drawAll();
  if (ask) lead(ask);
  else if (text) send(text);
  else if (!matchMedia('(pointer: coarse)').matches) q.focus();
}

// one photo, sent with "does this suit me?" or "would this make a good gift?" (an old app that can't take photos starts the sentence instead)
function photoAsk(kind) {
  if (!st || st.busy) return;
  if (st.left === 0) { toast(t('That’s all ten for today. Come back tomorrow.')); return; }
  track('us_chat_skill', { k: 'fit_' + kind }); buzz(4);
  if (canPickPicture()) return takePhoto((image) => { if (st) send(askOf(kind), image); });
  lead(kind);
}

// the companion asks one thing back: what, where, who
function lead(k) {
  const log = $('#chatLog'), x = SHOULD()[k]; if (!log || !x || !st || st.busy) return;
  if (st.left === 0) { toast(t('That’s all ten for today. Come back tomorrow.')); return; }
  track('us_chat_skill', { k: 'should_' + k }); buzz(4); st.ask = k;
  $('.lead', log)?.remove(); $$('.chat-hello, .chat-start', log).forEach((e) => e.remove());
  const first = !st.list.length, el = document.createElement('div'); el.className = `msg lead${first ? ' first' : ''}`;
  el.innerHTML = `${first && pet() ? petPic(pet(), 'pet-hello') : ''}<p>${esc(x[1])}</p>${x[3] && canPickPicture() ? `<button type="button" class="lead-cam">${CAM}${t('Take a photo or choose one')}</button>` : ''}`;
  log.append(el); $('#chatQuick').hidden = false;
  el.querySelector('.lead-cam')?.addEventListener('click', () => photoAsk(k));
  log.scrollTo({ top: first ? 0 : log.scrollHeight, behavior: reduced() ? 'auto' : 'smooth' });
  const q = $('#chatQ'); q.placeholder = x[2]; if (!x[3] || !matchMedia('(pointer: coarse)').matches) q.focus();
}

function drawAll() {
  const log = $('#chatLog'); if (!log) return;
  log.innerHTML = st.list.length ? st.list.map((m) => (m.role === 'user' ? userHtml(m.text, m.image, m.cards?.length) : botHtml(m))).join('') : emptyHtml();
  bindCards(log, false);
  const last = st.list[st.list.length - 1];
  if (last?.role === 'assistant') log.insertAdjacentHTML('beforeend', chipsHtml(last.chips));
  bindChips(log); paintItems(log);
  $('#chatQuick').hidden = !st.list.length;
  foot();
  log.scrollTop = log.scrollHeight;
}
function emptyHtml() {
  const me = you();
  return `<div class="chat-hello">${pet() ? `${petPic(pet(), 'pet-hello')}` : `<img src="${art(me)}" alt="" width="1536" height="1024">`}<p>${st.from === 'lot' ? t('I’ve read your lot and your day. What would you like to know?') : canPickPicture() ? t('Not sure if it’s right? Take a photo and show me.') : t('Can’t decide? Tell me what you’re buying, giving or planning.')}</p></div>
    <div class="chat-start">${st.from === 'lot' ? '' : fitDoors(S.today?.outfit?.colors?.[0]?.hex || S.today?.strip?.days?.find((d) => d.date === S.today.date)?.luck?.[0]?.hex || '#B78C5E')}
      <p class="chat-l">${t('Or ask one of these')}</p><div class="chat-ask">${(st.from === 'lot' ? [t('What does this lot mean for me?'), t('What should I do first?'), ...wonder(2)] : wonder(4)).map((x) => `<button type="button">${esc(x)}</button>`).join('')}</div>
      <div class="chat-skills">${SKILLS().map(([k, label], i) => `<button type="button" data-i="${i}" class="sk-${k}">${ICON[k]}<span>${esc(label)}</span></button>`).join('')}</div></div>`;
}
function bindChips(root) {
  $$('.chat-skills button', root).forEach((b) => b.addEventListener('click', () => {
    const [k, , say, now] = SKILLS()[+b.dataset.i]; buzz(4); track('us_chat_skill', { k });
    if (now) return send(say);
    const q = $('#chatQ'); q.value = say; q.focus(); q.setSelectionRange(say.length, say.length);
  }));
  $$('.fit-doors button', root).forEach((b) => b.addEventListener('click', () => photoAsk(b.dataset.fit)));
  $$('.chat-ask button', root).forEach((b) => b.addEventListener('click', () => { buzz(4); track('us_chat_skill', { k: 'wonder', q: WONDER().indexOf(b.textContent) }); send(b.textContent); }));
  $$('.chat-chips button', root).forEach((b) => b.addEventListener('click', () => { buzz(4); track('us_chat_chip'); send(b.textContent); }));
}
const chipsHtml = (chips) => (chips?.length ? `<div class="chat-chips">${chips.map((c) => `<button type="button">${esc(c)}</button>`).join('')}</div>` : '');
// the photo shows while the chat is open; afterwards only a small mark is left, as photos are not kept
const userHtml = (text, image, had) => `<div class="msg me${image ? ' pic' : ''}">${image ? `<img src="${image}" alt="${esc(t('Your photo'))}">` : ''}<p>${had && !image ? `<span class="me-cam" role="img" aria-label="${esc(t('Your photo'))}">${CAM}</span>` : ''}${esc(text)}</p></div>`;
// light formatting: paragraphs and **bold**
const fmtText = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').split(/\n{2,}/).map((p) => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('');
const botHtml = (m) => `<div class="msg bot">${(m.cards || []).map(cardHtml).join('')}${m.text ? `<div class="msg-text">${fmtText(m.text)}</div>` : ''}</div>`;
function foot() {
  const f = $('#chatFoot'); if (!f || st.left == null) return;
  f.innerHTML = `${t('AI-generated, for reflection, not prediction.')} · ${st.left ? t('{n} left today', { n: st.left }) : t('No questions left today')}`;
  $('#chatSend').disabled = !st.left; $('#chatQ').disabled = !st.left;
  if (!st.left) $('#chatQ').placeholder = t('Come back tomorrow for ten more');
}

// ---------- sending: stream the answer in ----------
async function send(text, image = '') {
  if (!st || st.busy) return;
  if (st.left === 0) { toast(t('That’s all ten for today. Come back tomorrow.')); return; }
  const session = st;
  st.busy = true; $('#chatSend').disabled = true;
  const allowed = await allowAI(image ? 'photo' : 'chat');
  if (st !== session) return;
  if (!allowed) {
    st.busy = false; $('#chatSend').disabled = false;
    const q = $('#chatQ');
    if (!image && !q.value) { q.value = text; q.dispatchEvent(new Event('input')); }
    return;
  }
  st.ask = ''; $('#chatQ').placeholder = t('Ask a question…');
  const log = $('#chatLog');
  $$('.chat-chips, .chat-start, .chat-hello, .chat-err, .lead', log).forEach((x) => x.remove());
  $$('.msg.bot', log).forEach((x) => { x.style.minHeight = ''; });
  log.insertAdjacentHTML('beforeend', `${userHtml(text, image)}<div class="msg bot live"><div class="msg-cards"></div><div class="msg-text"></div><div class="chat-wait"><i></i><i></i><i></i></div></div>`);
  const box = log.lastElementChild, mine = box.previousElementSibling, textEl = box.querySelector('.msg-text'), cardsEl = box.querySelector('.msg-cards');
  // the question moves to the top and the answer fills the space under it (room is kept so it can get there)
  box.style.minHeight = Math.max(0, log.clientHeight - mine.offsetHeight - 40) + 'px';
  log.scrollTo({ top: mine.offsetTop - 12, behavior: reduced() ? 'auto' : 'smooth' });
  let said = '', cards = [], done = null;
  try {
    const r = await fetch('../api/chat', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-FlowDay-User': String(S.me.user.id), 'X-TZ': TZ, 'X-Lang': lang }, body: JSON.stringify({ text, ...(image ? { image } : {}), from: st.from, ...(st.matter ? { matter: st.matter } : {}) }) });
    if (!r.ok) { const d = await r.json().catch(() => ({})); throw Object.assign(new ApiError(r.status, d), { code: d.error }); }
    const rd = r.body.getReader(), dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { value, done: end } = await rd.read();
      if (end) break;
      buf += dec.decode(value, { stream: true });
      let k;
      while ((k = buf.indexOf('\n\n')) >= 0) {
        const line = buf.slice(0, k); buf = buf.slice(k + 2);
        if (!line.startsWith('data: ')) continue;
        const ev = JSON.parse(line.slice(6));
        if (!document.contains(box)) continue;
        if (ev.t === 'text') { said += ev.d; textEl.innerHTML = fmtText(said); box.querySelector('.chat-wait')?.remove(); }
        else if (ev.t === 'card') { cards.push(ev.card); cardsEl.insertAdjacentHTML('beforeend', cardHtml(ev.card)); bindCards(cardsEl.lastElementChild, true); paintItems(cardsEl); buzz(8); }
        else if (ev.t === 'done') done = ev;
        else if (ev.t === 'error') throw new Error('failed');
      }
    }
    if (!done) throw new Error('cut');
  } catch (e) {
    if (e.code === 'ai_permission' && !image && session === st && !$('#chatQ').value) $('#chatQ').value = text;
    box.querySelector('.chat-wait')?.remove();
    const msg = e.code === 'chat_limit' ? t('That’s all ten for today. Come back tomorrow.') : e.code === 'chat_busy' ? t('Still answering your last question. One moment, please.') : e.code === 'chat_off' ? t('Ask Flow Day is resting right now. Please try again later.')
      : e instanceof ApiError ? e.message : t('Sorry, I couldn’t answer that just now. It didn’t count — please try again.');
    if (!said && !cards.length) { box.remove(); mine.insertAdjacentHTML('afterend', `<p class="chat-err">${esc(msg)}</p>`); }
    else box.insertAdjacentHTML('beforeend', `<p class="chat-err">${esc(msg)}</p>`);
    if (e.code === 'chat_limit') st.left = 0;
    track('us_chat_fail', { code: e.code || e.message });
  } finally {
    if (st) { st.busy = false; $('#chatSend') && ($('#chatSend').disabled = false); }
  }
  box.querySelector('.chat-wait')?.remove(); box.classList.remove('live');
  if (!st) return;
  if (done) {
    st.list.push({ role: 'user', text, image, cards: image ? [{ kind: 'photo' }] : [] }, { role: 'assistant', text: said, cards, chips: done.chips });
    st.left = done.left;
    box.insertAdjacentHTML('beforeend', chipsHtml(done.chips)); bindChips(box);
    track('us_chat_answer', { cards: cards.map((c) => c.kind).join(',') });
  }
  foot(); $('#chatQuick').hidden = !st.left;
}

// ---------- skill cards ----------
const lvChip = (k) => `<span class="sk-lv lv${k}"><i class="lvdot"></i>${esc(level(k).word)}</span>`;
const head = (k, title) => `<p class="sk-h">${ICON[k]}<span>${esc(title)}</span></p>`;
function cardHtml(c) {
  try {
    if (c.kind === 'fit') return fitCard(c, ICON[c.who ? 'gift' : 'tag']);
    if (c.kind === 'pick') {
      const label = S.C.pickTypes[c.type] || c.type;
      return `<div class="skc sk-pick" data-type="${esc(c.type)}">${head('pick', t('Best days for: {what}', { what: label }))}
        ${c.picks.map((p) => `<div class="pk-row lv${p.k}"><div><b>${fmt(p.date)}</b><small>${lvChip(p.k)} · ${p.score} · ${p.hours[0] != null ? hourRange(p.hours[0]) : ''}</small></div>
          <button type="button" class="pk-save" data-date="${p.date}" data-hour="${p.hours[0] ?? ''}">${t('Save')}</button></div>`).join('')}</div>`;
    }
    if (c.kind === 'day') {
      const p = byGz(c.gz), th = theme(c.ssG, toneOf(S.today?.chart, c.gz), c.date);
      return `<a class="skc sk-day lv${c.k}" href="#/today?d=${c.date}">${head('day', c.date === localDay() ? t('Today') : fmt(c.date, 'full'))}
        <div class="sd-top">${ring(c.score, 54, 5)}<div><b>${esc(level(c.k).word)} · ${esc(th.title)}</b><small>${esc(tenName(c.ssG))} · ${esc(signName(p))}</small></div><img src="${art(p)}" alt="" loading="lazy"></div>
        <div class="sd-do"><span>✓ ${esc(th.do[0])}</span><span>~ ${esc(th.dont[0])}</span></div>
        <p class="sd-hours"><span>✦ ${t('Best hours')}: <b>${hourRange(c.best)}</b></span><span>${t('Go easy')}: ${hourRange(c.worst)}</span></p></a>`;
    }
    if (c.kind === 'hours') {
      const by = Object.fromEntries(c.hours.map((h) => [h.i, h])), wake = c.hours.filter((h) => h.i >= 4 && h.i <= 10).sort((a, b) => b.score - a.score);
      return `<div class="skc sk-hours">${head('hours', c.date === localDay() ? t('Your hours today') : t('Your hours · {date}', { date: fmt(c.date, 'md') }))}
        <div class="band sk-band"><div class="segs">${ORDER.map((i) => `<i class="lv${by[i].level?.k || by[i].k}${by[i].night ? ' night' : ''}"></i>`).join('')}</div>
        <div class="ticks"><span>${t('5 AM')}</span><span>${t('11 AM')}</span><span>${t('5 PM')}</span><span>${t('11 PM')}</span></div></div>
        <p class="sd-hours"><span>✦ ${t('Best')}: <b>${wake.slice(0, 2).map((h) => hourRange(h.i)).join(zh ? '、' : ', ')}</b></span><span>${t('Go easy')}: ${hourRange(wake[wake.length - 1].i)}</span></p></div>`;
    }
    if (c.kind === 'pair') {
      const e = pairEn(c.pair, you().stem, c.name);
      return `<div class="skc sk-pair">${head('pair', c.name ? t('You and {name}', { name: c.name }) : t('You and them'))}
        <img class="pr-art" src="${e.art}" alt="" loading="lazy"><p class="pr-role"><b>${esc(e.mutual ? e.role : e.role + ' · ' + e.backRole)}</b></p><p class="pr-try">${esc(e.tryIt)}</p>
        ${c.best ? `<p class="sd-hours"><span>✦ ${t('A good day together')}: <b>${fmt(c.best.date)}</b></span></p>` : ''}</div>`;
    }
    if (c.kind === 'year') {
      const tile = (gz, top, ten, tone) => { const p = byGz(gz); return `<div class="yr-tile"><img src="${art(p)}" alt="" loading="lazy"><small>${esc(top)}</small><b>${esc(signName(p))}</b><span>${esc(tenName(ten))} · ${esc(toneWord(tone))}</span></div>`; };
      return `<div class="skc sk-year">${head('year', t('Your year and decade'))}<div class="yr-row">${tile(c.gz, String(c.year), c.ten, c.tone)}${c.decade ? tile(c.decade.gz, `${c.decade.startYear}–${c.decade.endYear}`, c.decade.ten, c.decade.tone) : ''}</div></div>`;
    }
    if (c.kind === 'jiao') {
      const J = S.C.oracle.jiao[c.toss];
      return `<div class="skc sk-jiao" data-toss="${c.toss}">${head('jiao', t('Moon blocks'))}${c.question ? `<p class="jo-q">“${esc(c.question)}”</p>` : ''}
        <div class="jo-stage"><img src="${BLOCKS[c.toss]}" alt=""></div><p class="jo-res"><b>${esc(J.name)}</b></p></div>`;
    }
    if (c.kind === 'plan') {
      return `<div class="skc sk-plan" data-id="${c.id}">${head('plan', t('Saved to your plans'))}<p class="pl-what"><b>${esc((!c.custom && c.type && S.C.pickTypes[c.type]) || c.name)}</b></p>
        <p class="sd-hours"><span>${fmt(c.date)} · ${c.hour != null ? hourRange(c.hour) : t('All day')}</span>${c.k ? lvChip(c.k) : ''}</p>
        <div class="pl-btns"><a href="#/calendar">${t('Open Calendar')}</a><button type="button" class="pl-undo">${t('Undo')}</button></div></div>`;
    }
    if (c.kind === 'act') {
      const label = { deed: t('A kind act'), breathe: t('Breathe with me'), release: t('Let it go') }[c.act];
      return `<div class="skc sk-act sk-act-${c.act}">${head('act', label)}${c.text ? `<p class="act-t">${esc(c.text)}</p>` : ''}
        ${c.act === 'breathe' ? `<button type="button" class="breath"><i></i><span>${t('Tap to breathe')}</span></button>` : ''}
        <a class="act-go" href="#/oracle?tab=grow">${c.act === 'deed' ? t('Log it in Grow your luck') : t('More in Grow your luck')} ›</a></div>`;
    }
  } catch {}
  return '';
}
function bindCards(root, live) {
  if (!root) return;
  const all = root.matches?.('.skc') ? [root] : $$('.skc', root);
  for (const el of all) {
    $$('.pk-save', el).forEach((b) => b.addEventListener('click', async () => {
      const type = el.dataset.type, h = b.dataset.hour === '' ? null : +b.dataset.hour;
      b.disabled = true;
      try { await api('POST', 'plans', { name: (S.C.pickTypes[type] || type).slice(0, 60), type, date: b.dataset.date, hour: h }); b.textContent = t('Saved ✓'); buzz(10); track('us_chat_save'); toast(t('Saved · {what}', { what: `${S.C.pickTypes[type] || type} · ${fmt(b.dataset.date, 'md')}` })); }
      catch (e) { b.disabled = false; toast(e.message); }
    }));
    el.querySelector('.pl-undo')?.addEventListener('click', async (e) => {
      const b = e.currentTarget; b.disabled = true;
      try { await api('DELETE', `plans/${el.dataset.id}`); el.classList.add('undone'); el.querySelector('.sk-h span').textContent = t('Removed from your plans'); b.remove(); }
      catch (x) { b.disabled = false; toast(x.message); }
    });
    el.querySelector('.breath')?.addEventListener('click', (e) => breathe(e.currentTarget));
    $$('a', el).forEach((a) => a.addEventListener('click', () => closeSheet()));
    if (el.matches('a')) el.addEventListener('click', () => closeSheet());
    if (live && el.classList.contains('sk-jiao')) tossAnim(el);
  }
}
// the blocks fly up and land; the answer shows when they land
function tossAnim(el) {
  if (reduced()) { sfx('clack'); return; }
  const img = el.querySelector('img'), res = el.querySelector('.jo-res'), stage = el.querySelector('.jo-stage');
  img.src = HELD; res.style.visibility = 'hidden'; stage.classList.add('fly');
  setTimeout(() => { if (!document.contains(img)) return; stage.classList.remove('fly'); img.src = BLOCKS[el.dataset.toss]; res.style.visibility = ''; sfx('clack'); buzz(el.dataset.toss === 'sheng' ? [20, 60, 20] : 25); }, 950);
}
// three slow breaths: 4 in, 4 out
function breathe(b) {
  if (b.classList.contains('on')) return;
  const span = b.querySelector('span'); let n = 0;
  b.classList.add('on'); track('us_chat_breathe');
  const step = () => {
    if (!document.contains(b)) return;
    if (n >= 6) { b.classList.remove('on', 'in'); span.textContent = t('Nicely done'); sfx('chime'); return; }
    const inhale = n % 2 === 0; b.classList.toggle('in', inhale); span.textContent = inhale ? t('Breathe in') : t('Breathe out'); n++;
    setTimeout(step, 4000);
  };
  step();
}

// back from the companion sheet to the chat it was opened from
document.addEventListener('pet-closed', () => { if (petBack) { const b = petBack; petBack = null; if (b.at === location.hash) openChat(b); } });
