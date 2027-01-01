// Each opt-in only covers one feature. Keep the underlying sheet and drafts intact.
import { $, S, api, t, toast, esc } from './core.js';
import { pet, STORY_KINDS } from './pet.js';

function details() {
  return {
    chat: [t('Ask Flow Day'), t('To answer you, Flow Day sends OpenAI your question, recent chat, nickname, chart summary, daily reading and relevant results such as a plan or friend you ask about. If you start from a lot, this includes today’s lot questions and readings.')],
    lot: [t('Lot readings'), t('To interpret your lot, Flow Day sends OpenAI your question, the verse, the date and your personal reading for that day.')],
    recap: [t('Monthly letters'), t('When you open a monthly recap, Flow Day may send OpenAI your moods, notes, plans, kind acts, lot questions, practice details and activity counts to write your letter. You can still read a basic letter without AI.')],
    name: [t('Name suggestions'), t('To suggest Chinese names, Flow Day sends OpenAI the name and style you enter, your chart elements and sex at birth if provided.')],
    home: [t('Floor plan reading'), t('To read your floor plan, Flow Day sends OpenAI the picture you upload. It is used once to find the rooms and furniture and is not kept.')],
    photo: [t('Photo questions'), t('To tell you if something suits you, Flow Day sends OpenAI the photo you take or choose, with your question, recent chat, nickname, chart summary and daily reading. If you ask about a gift, it also sends what suits that person. Flow Day does not keep the photo.')],
    story: [t('Stories with your companion'), t('To write your story and paint its pictures, Flow Day sends OpenAI what you say in it, your earlier stories, the name you gave your companion, and today’s reading, lucky color and best hours. The stories and pictures are kept with your account.')],
    report: [t('Deep Reading'), t('To write your report, Flow Day sends OpenAI your birth date, and your birth time, city and sex at birth if you added them, with the chart worked out from them. Your name and email are not sent.')],
    audio: [t('Name pronunciation'), t('To read your Chinese name aloud, Flow Day sends OpenAI the Chinese characters and their pronunciation.')],
  };
}

function ask(feature) {
  const [label, info] = details()[feature];
  const dialog = document.createElement('dialog');
  dialog.className = 'ai-choice';
  dialog.setAttribute('aria-labelledby', 'aiTitle');
  dialog.setAttribute('aria-describedby', 'aiInfo');
  dialog.innerHTML = `<p class="eyebrow">${esc(label)}</p>
    <h2 class="h2" id="aiTitle">${t('Share with OpenAI?')}</h2>
    <div id="aiInfo"><p>${esc(info)}</p>
    <p class="small">${t('This applies to this feature on your account until you turn it off in Settings. Other features stay available.')}</p></div>
    <form method="dialog"><button class="btn ghost" value="no" autofocus>${t('Not now')}</button>
    <button class="btn" value="yes">${t('Allow sharing')}</button></form>`;
  document.body.append(dialog);
  if (!dialog.showModal) { dialog.remove(); toast(t('Please update your browser to use this feature.')); return false; }
  return new Promise(resolve => {
    const cancel = () => dialog.close('no');
    for (const event of ['hashchange', 'sixty:auth', 'pagehide']) window.addEventListener(event, cancel);
    dialog.addEventListener('keydown', e => e.stopPropagation());
    dialog.onclose = () => {
      for (const event of ['hashchange', 'sixty:auth', 'pagehide']) window.removeEventListener(event, cancel);
      dialog.remove();
      resolve(dialog.returnValue === 'yes');
    };
    dialog.showModal();
  });
}

async function change(feature, allow) {
  const user = S.me?.user;
  if (!user || $('.ai-choice')) return false;
  const page = location.href;
  if (allow && !await ask(feature)) return false;
  if (user !== S.me?.user || page !== location.href) return false;
  try {
    const result = await api('PUT', 'me/ai', { feature, allow, userId: user.id });
    if (user !== S.me?.user) return false;
    user.aiPermissions = result.aiPermissions;
    return page === location.href && user.aiPermissions[feature] === allow;
  } catch {
    toast(t('Could not save your choice. Check your connection and try again.'));
    return false;
  }
}

export function allowAI(feature) {
  const permissions = S.me?.user.aiPermissions;
  if (!permissions || permissions[feature]) return true;
  return change(feature, true);
}

export function aiSettings() {
  const permissions = S.me?.user.aiPermissions;
  if (!permissions) return '';
  const labels = details();
  return `<section class="sec"><div class="sec-h"><h2 class="h3">${t('Sharing with OpenAI')}</h2></div>
    <div class="card linklist">${Object.entries(permissions).filter(([key, on]) => key !== 'story' || on || STORY_KINDS.includes(pet()?.kind)).map(([key, on]) => `
      <button data-ai="${key}" role="switch" aria-checked="${on}"><span>${esc(labels[key][0])}</span>
      <small>${on ? t('On') : t('Off')}</small></button>`).join('')}</div>
    <p class="hint">${t('Turn off a feature to stop future sharing. This does not erase past results.')}</p></section>`;
}

export async function toggleAI(button) {
  const feature = button.dataset.ai;
  const allow = button.getAttribute('aria-checked') !== 'true';
  button.disabled = true;
  if (await change(feature, allow)) {
    button.setAttribute('aria-checked', String(allow));
    $('small', button).textContent = allow ? t('On') : t('Off');
  }
  button.disabled = false;
}
