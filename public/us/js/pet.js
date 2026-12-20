// Your companion: the little animal that is Flow Day's AI. Picked from your birthday: the element you have least of,
// and an animal that brings it (server/pet.js). Everyone can name it; Signature members can switch between the three
// picked for them and dress it up. It answers in the chat, and the "Ask …" boxes carry its face and name.
import { $, $$, esc, S, api, t, toast, buzz, track, openSheet, closeSheet, plusHidden } from './core.js';

const EL = ['Wood', 'Fire', 'Earth', 'Metal', 'Water']; // the generating cycle: each one feeds the next

const SPECIES = { rabbit: 'Bunny', budgie: 'Budgie', guineapig: 'Guinea pig', orangecat: 'Orange kitten', corgi: 'Corgi', pomeranian: 'Pomeranian', golden: 'Golden pup', hamster: 'Hamster', tortoise: 'Tortoise', whitecat: 'White kitten', samoyed: 'Samoyed', sparrow: 'Java sparrow', goldfish: 'Goldfish', turtle: 'Little turtle', poodle: 'Poodle' };
const OUTFIT = { scarf: 'Cozy scarf', crown: 'Flower crown', cape: 'Star cape' };

export const pet = () => S.me?.pet || null;
export const species = (kind) => t(SPECIES[kind] || 'Companion');
export const petName = (p = pet()) => (p ? p.name || species(p.kind) : 'Flow Day');
export const petSrc = (p = pet(), kind = p?.kind, outfit = p?.outfit) => `art/pets/${kind}${outfit ? '-' + outfit : ''}.webp`;
export const petFace = (p = pet(), cls = 'pet-av') => (p ? `<img class="${cls}" src="${petSrc(p)}" alt="" width="320" height="320">` : '');

// why this companion: your five elements, the one you have least of, and how the animal brings it back into the cycle
const WHY = { Wood: 'Bunnies, budgies and guinea pigs live on fresh greens: they carry Wood, the energy of growth and stretching out.',
  Fire: 'Orange kittens, corgis and pomeranians are warm-coated and lively: they carry Fire, the energy of warmth and getting going.',
  Earth: 'Golden pups, hamsters and tortoises wear the colours of the earth and keep a steady pace: they carry Earth, the energy of feeling settled.',
  Metal: 'White kittens, samoyeds and java sparrows are clean and bright: they carry Metal, the energy of clarity and deciding.',
  Water: 'Goldfish and turtles live in water and the poodle is the deep dark of it: they carry Water, the energy of flow and quiet wisdom.' };
function whyHtml(q) {
  const i = EL.indexOf(q.el), mother = EL[(i + 4) % 5], child = EL[(i + 1) % 5], col = (e) => S.C.elements[e].color;
  return `<div class="pet-whybox">
    <p class="label">${t('Why this one')}</p>
    <div class="pet-mix">${EL.map((e) => `<div class="${e === q.el ? 'low' : ''}"><span>${t(e)}</span><i><b style="width:${Math.max(3, q.mix?.[e] || 0)}%;background:${col(e)}"></b></i><em>${q.mix?.[e] ?? '–'}%</em></div>`).join('')}</div>
    <p>${t('Your five elements are uneven, and {el} is the one you have least of. The elements work like a circle, each one feeding the next: {mother} feeds {el}, and {el} feeds {child}. When {el} runs low, the circle stalls there: {mother} has nowhere to go and {child} goes without.', { el: `<b>${t(q.el)}</b>`, mother: t(mother), child: t(child) })}</p>
    <p>${t(WHY[q.el])} ${t('Keeping one close brings {el} back, so the circle can turn again.', { el: t(q.el) })}</p>
  </div>`;
}
// the card on You: its face, its name, and the way into its sheet
export function petCardHtml(p = pet()) {
  if (!p) return '';
  return `<button type="button" class="card pet-card" id="petCard"><img src="${petSrc(p)}" alt="" width="320" height="320"><span><small class="label">${t('Your companion')}</small><b>${esc(petName(p))}</b></span><em>${t('Brings your {el}', { el: t(p.el) })}</em><span class="go">›</span></button>`;
}
export function bindPetCard(root = document) {
  const c = $('#petCard', root); if (!c) return;
  c.addEventListener('click', () => { track('us_pet_open', { from: 'me' }); openPet(); });
}
document.addEventListener('pet-changed', () => { const c = $('#petCard'); if (c) { c.outerHTML = petCardHtml(); bindPetCard(); } });
// the sheet: big picture, its name, why this one; members switch and dress up, everyone else sees what membership adds
export function openPet(onChange) {
  const p = pet(); if (!p) return;
  const draw = () => {
    const q = pet(), lock = !q.canChange, hide = lock && plusHidden(); // the iOS app with nothing for sale: no locks, no membership offer, just the one companion
    return `<div class="pet-sheet">
      <button class="x" aria-label="${t('Close')}">×</button>
      <div class="pet-big"><img src="${petSrc(q)}" alt="" width="320" height="320"></div>
      <form class="pet-name" id="petName"><input class="input" name="n" maxlength="12" autocomplete="off" value="${esc(q.name || '')}" placeholder="${esc(species(q.kind))}" aria-label="${t('Give it a name')}"><button class="btn sm">${t('Save')}</button></form>
      <p class="pet-why">${t('From your birthday, you have the least {el}. A {animal} brings it to you.', { el: t(q.el), animal: species(q.kind) })}</p>
      ${whyHtml(q)}
      ${hide ? '' : `<p class="label">${t('Your three companions')}${lock ? ` <span class="pet-lock">✦ ${t('Signature')}</span>` : ''}</p>
      <div class="pet-pick">${q.options.map((k) => `<button type="button" data-kind="${k}" class="${k === q.kind ? 'on' : ''}${lock && k !== q.kind ? ' locked' : ''}"><img src="${petSrc(q, k, null)}" alt="" width="320" height="320"><span>${esc(species(k))}</span></button>`).join('')}</div>
      <p class="label">${t('Outfits')}${lock ? ` <span class="pet-lock">✦ ${t('Signature')}</span>` : ''}</p>
      <div class="pet-pick pet-wear">${[null, ...Object.keys(OUTFIT)].map((o) => `<button type="button" data-outfit="${o || ''}" class="${(q.outfit || null) === o ? 'on' : ''}${lock && o ? ' locked' : ''}"><img src="${petSrc(q, q.kind, o)}" alt="" width="320" height="320"><span>${o ? t(OUTFIT[o]) : t('Just me')}</span></button>`).join('')}</div>
      ${lock ? `<a class="btn block" href="#/plus" id="petPlus">${t('Switch and dress up with Signature')}</a>` : ''}`}
    </div>`;
  };
  const sheet = openSheet(draw(), 'petpanel', () => document.dispatchEvent(new Event('pet-closed')));
  const save = async (body) => {
    try { const r = await api('PUT', 'pet', body); S.me.pet = r.pet; sheet.innerHTML = draw(); bind(); onChange?.(); document.dispatchEvent(new Event('pet-changed')); buzz(6); }
    catch (e) { toast(e.message); }
  };
  const bind = () => {
    $('.x', sheet).addEventListener('click', () => closeSheet());
    $('#petName', sheet).addEventListener('submit', (e) => { e.preventDefault(); track('us_pet_name'); save({ name: e.target.n.value }).then(() => toast(t('Saved'))); });
    $$('[data-kind]', sheet).forEach((b) => b.addEventListener('click', () => { if (!pet().canChange) return locked(); if (b.dataset.kind !== pet().kind) { track('us_pet_kind', { k: b.dataset.kind }); save({ kind: b.dataset.kind }); } }));
    $$('[data-outfit]', sheet).forEach((b) => b.addEventListener('click', () => { const o = b.dataset.outfit || null; if (!pet().canChange) return o ? locked() : null; track('us_pet_outfit', { o: o || 'none' }); save({ outfit: o }); }));
    $('#petPlus', sheet)?.addEventListener('click', () => closeSheet());
  };
  const locked = () => { buzz(4); toast(t('Signature members can switch companions and dress them up.')); };
  bind();
}
