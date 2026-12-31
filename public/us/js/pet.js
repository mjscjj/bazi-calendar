// Your companion: the little animal that is Flow Day's AI. Picked from your birthday (server/pet.js): three common pets
// whose nature fits your day sign, the first of them carrying the element you have least of. Everyone can name it; Signature members can switch between the three
// picked for them and dress it up. It answers in the chat, and the "Ask …" boxes carry its face and name.
import { $, $$, esc, S, api, t, toast, buzz, track, openSheet, closeSheet, plusHidden } from './core.js';
import { wearHtml, bodySrc } from './petwear.js';

const EL = ['Wood', 'Fire', 'Earth', 'Metal', 'Water']; // the generating cycle: each one feeds the next

const SPECIES = { rabbit: "Bunny", budgie: "Budgie", guineapig: "Guinea pig", cockatiel: "Cockatiel", bordercollie: "Border collie", orangecat: "Orange kitten", corgi: "Corgi", pomeranian: "Pomeranian", shiba: "Shiba", gecko: "Leopard gecko", golden: "Golden pup", hamster: "Hamster", tortoise: "Tortoise", pug: "Pug", ragdoll: "Ragdoll", whitecat: "White kitten", samoyed: "Samoyed", sparrow: "Java sparrow", bichon: "Bichon", siamese: "Siamese", chinchilla: "Chinchilla", russianblue: "Russian blue", goldfish: "Goldfish", turtle: "Little turtle", poodle: "Poodle", koi: "Koi", betta: "Betta", blackcat: "Black kitten", bluecat: "British blue", husky: "Husky" };
const OUTFIT = { scarf: 'Cozy scarf', crown: 'Flower crown', cape: 'Star cape' };

export const pet = () => S.me?.pet || null;
export const species = (kind) => t(SPECIES[kind] || 'Companion');
export const petName = (p = pet()) => (p ? p.name || species(p.kind) : 'Flow Day');
// a picture of one animal in one member outfit (or none)
export const petSrc = (p, kind = p?.kind, outfit = p?.outfit) => `art/pets/${kind}${outfit ? '-' + outfit : ''}.webp`;
// your companion as it looks now. What friends gave it (p.wear: h on its head, b around its body) goes over a member's outfit, and a hat replaces the flower crown
export function petPic(p = pet(), cls = '', w = p?.wear) {
  const { h, b } = w || {}, src = b ? bodySrc(p.kind, b) : petSrc(p, p.kind, h && p.outfit === 'crown' ? null : p.outfit), img = (c) => `<img class="${c}" src="${src}" alt="" width="320" height="320">`;
  return h ? `<span class="pw-box ${cls}">${img('')}${wearHtml(p.kind, h)}</span>` : img(cls);
}
// where each one's story a day happens (js/story.js): under the sea, by the pond or on the rooftops; the same as in server/story.js. The three in STORY_FACES have a face for every mood
const SEA = 'goldfish koi betta', ROOF = 'russianblue orangecat ragdoll whitecat siamese blackcat bluecat budgie cockatiel sparrow';
export const STORY_KINDS = Object.keys(SPECIES);
export const STORY_WORLD = Object.fromEntries(STORY_KINDS.map((k) => [k, SEA.split(' ').includes(k) ? '' : ROOF.split(' ').includes(k) ? 'roof-' : 'pond-'])), STORY_FACES = ['goldfish', 'turtle', 'russianblue'];
export const petFace = (p = pet(), cls = 'pet-av') => (p ? petPic(p, cls) : '');

// why this companion. Two parts: its nature fits your day sign (what the day stem is like, and what the day branch
// wants in a companion), and its element: the one you have least of, closing the gap in the circle, or one that helps you
const TRAIT = { rabbit: "Soft and gentle, happy just to sit by you.", budgie: "Chatty and bright, it even learns your words.", guineapig: "Squeaks hello when you come home and loves a cuddle.", cockatiel: "Sits on your shoulder and whistles along with you.", bordercollie: "The cleverest dog around, it loves learning with you.", orangecat: "Easygoing and warm, the little sun of your home.", corgi: "All wiggles and smiles, it gets you moving.", pomeranian: "A small fluffball with a big presence.", shiba: "Independent and proud, loyal in its own way.", gecko: "Quiet and one of a kind, a little companion unlike any other.", golden: "Warm, loyal and always by your side.", hamster: "Small, round and easy to love.", tortoise: "Slow and steady, it helps you slow down too.", pug: "Honest and calm, a buddy you can rely on.", ragdoll: "Floppy and sweet, it melts in your arms.", whitecat: "Clean, calm and a little aloof.", samoyed: "Pure white, with a smile that lights you up.", sparrow: "A tiny, tidy friend that sings softly.", bichon: "A cotton cloud that loves everyone it meets.", siamese: "Smart, talkative and full of opinions.", chinchilla: "Silky, shy and quietly curious.", russianblue: "Rare and calm, with an air of quiet royalty.", goldfish: "Drifts calmly and slows your day down.", turtle: "Unhurried and long-lived, an easy friend.", poodle: "Elegant, and quick to learn anything.", koi: "Graceful and lucky, it glides through life with ease.", betta: "Small but proud, with fins like a gown.", blackcat: "Mysterious and clever, and yours alone.", bluecat: "Quiet, patient and endlessly huggable.", husky: "Full of energy, made for snow and cold." };
const REASON = { rabbit: "lives on fresh greens", budgie: "is leaf-green", guineapig: "lives on fresh greens", cockatiel: "lives among leaves and branches", bordercollie: "is happiest out on green fields", orangecat: "wears a warm orange coat", corgi: "wears a warm red-orange coat", pomeranian: "wears a warm orange coat", shiba: "wears a fiery red coat", gecko: "lives for warmth", golden: "wears the gold of the earth", hamster: "burrows into the earth", tortoise: "walks the earth slowly for years", pug: "wears a sandy fawn coat", ragdoll: "wears warm cream and brown", whitecat: "is pure white", samoyed: "is pure white", sparrow: "is crisp white and grey", bichon: "is snowy white", siamese: "wears pale silver with dark points", chinchilla: "wears silver-grey fur", russianblue: "has a silver-blue sheen", goldfish: "lives in water", turtle: "lives in water", poodle: "is the deep dark of water", koi: "lives in water", betta: "lives in water", blackcat: "is the deep dark of water", bluecat: "wears blue-grey like deep water", husky: "is born of snow and ice" }; // why it carries its element
const STEM = { 甲: "You stand tall and like to lead", 乙: "You are gentle and quick to adapt", 丙: "You shine and warm up every room", 丁: "You are warm in a quiet, thoughtful way", 戊: "You are steady and protect your people", 己: "You are caring and mind the details", 庚: "You are bold and decide fast", 辛: "You are refined and carry a quiet pride", 壬: "You are free-spirited and think big", 癸: "You are sensitive and read people well" };
const BRANCH = { 子: "you want a clever companion who keeps up with you", 丑: "after a long day you want quiet company that asks for nothing", 寅: "you want a lively one to run and play with", 卯: "you want a soft, gentle one to look after", 辰: "you want a companion with presence, one worthy of you", 巳: "you want a smart one you can build a real understanding with", 午: "you want a sunny one that matches your spark", 未: "you want a cuddly one that stays close and soothes you", 申: "you want a quick, playful one to keep life fun", 酉: "you want a graceful one with an air of its own", 戌: "you want a loyal, steady one you can count on", 亥: "you want an easygoing one to share slow, cozy days" };
function whyHtml(q) {
  const i = EL.indexOf(q.el), mother = EL[(i + 4) % 5], child = EL[(i + 1) % 5], col = (e) => S.C.elements[e].color;
  const el = q.els?.[q.kind], animal = species(q.kind);
  const elLine = el === q.el ? t('{animal} {reason}, so it carries {el}. Keeping it close brings {el} back, so the circle can turn again.', { animal, reason: t(REASON[q.kind]), el: `<b>${t(el)}</b>` })
    : q.xi?.includes(el) ? t('{animal} {reason}, so it carries {el}, an element that helps you.', { animal, reason: t(REASON[q.kind]), el: `<b>${t(el)}</b>` }) : '';
  return `<div class="pet-whybox">
    <p class="label">${t('Your nature')}</p>
    ${q.gz && STEM[q.gz[0]] ? `<p>${t('{stem}; {branch}.', { stem: t(STEM[q.gz[0]]), branch: t(BRANCH[q.gz[1]]) })}</p>` : ''}
    <p><b>${esc(animal)}</b> · ${t(TRAIT[q.kind])}</p>
    <p class="label">${t('Your five elements')}</p>
    <div class="pet-mix">${EL.map((e) => `<div class="${e === q.el ? 'low' : ''}"><span>${t(e)}</span><i><b style="width:${Math.max(3, q.mix?.[e] || 0)}%;background:${col(e)}"></b></i><em>${q.mix?.[e] ?? '–'}%</em></div>`).join('')}</div>
    <p>${t('Your five elements are uneven, and {el} is the one you have least of. The elements work like a circle, each one feeding the next: {mother} feeds {el}, and {el} feeds {child}. When {el} runs low, the circle stalls there: {mother} has nowhere to go and {child} goes without.', { el: `<b>${t(q.el)}</b>`, mother: t(mother), child: t(child) })}</p>
    ${elLine ? `<p>${elLine}</p>` : ''}
  </div>`;
}
// the card on You: its face, its name, and the way into its sheet
// the sheet: big picture, its name, why this one; members switch and dress up, everyone else sees what membership adds
export function openPet(onChange) {
  const p = pet(); if (!p) return;
  const draw = () => {
    const q = pet(), lock = !q.canChange, hide = lock && plusHidden(); // the iOS app with nothing for sale: no locks, no membership offer, just the one companion
    return `<div class="pet-sheet">
      <button class="x" aria-label="${t('Close')}">×</button>
      <div class="pet-big">${petPic(q)}</div>
      <button type="button" class="btn block pet-talk" id="petTalk">${t('Chat with {name}', { name: esc(petName(q)) })}</button>
      <form class="pet-name" id="petName"><input class="input" name="n" maxlength="12" autocomplete="off" value="${esc(q.name || '')}" placeholder="${esc(species(q.kind))}" aria-label="${t('Give it a name')}"><button class="btn sm">${t('Save')}</button></form>
      <p class="pet-why">${t('Picked from your birthday: one that suits your nature, and brings the {el} you have least of.', { el: t(q.el) })}</p>
      ${whyHtml(q)}
      ${hide ? '' : lock ? `<div class="pet-more">
        <div class="pet-veil" aria-hidden="true">
          <p class="label">${t('Your three companions')}</p>
          <div class="pet-pick">${q.options.map((k) => `<span class="${k === q.kind ? 'on' : ''}"><img src="${petSrc(q, k, null)}" alt="" width="320" height="320"><span>${esc(species(k))}</span></span>`).join('')}</div>
          <p class="label">${t('Outfits')}</p>
          <div class="pet-pick pet-wear">${Object.keys(OUTFIT).map((o) => `<span><img src="${petSrc(q, q.kind, o)}" alt="" width="320" height="320"><span>${t(OUTFIT[o])}</span></span>`).join('')}</div>
        </div>
        <div class="pet-unlock"><b>✦ ${t('Unlock more companions')}</b><p>${t('Two more picked for your nature, three outfits, and every Signature feature.')}</p><a class="btn" href="#/plus" id="petPlus">${t('Become a member')}</a></div>
      </div>` : `<p class="label">${t('Your three companions')}</p>
      <div class="pet-pick">${q.options.map((k) => `<button type="button" data-kind="${k}" class="${k === q.kind ? 'on' : ''}"><img src="${petSrc(q, k, null)}" alt="" width="320" height="320"><span>${esc(species(k))}</span></button>`).join('')}</div>
      <p class="label">${t('Outfits')}</p>
      <div class="pet-pick pet-wear">${[null, ...Object.keys(OUTFIT)].map((o) => `<button type="button" data-outfit="${o || ''}" class="${(q.outfit || null) === o ? 'on' : ''}"><img src="${petSrc(q, q.kind, o)}" alt="" width="320" height="320"><span>${o ? t(OUTFIT[o]) : t('Just me')}</span></button>`).join('')}</div>`}
    </div>`;
  };
  const sheet = openSheet(draw(), 'petpanel', () => document.dispatchEvent(new Event('pet-closed')));
  const save = async (body) => {
    try { const r = await api('PUT', 'pet', body); S.me.pet = r.pet; sheet.innerHTML = draw(); bind(); onChange?.(); document.dispatchEvent(new Event('pet-changed')); buzz(6); }
    catch (e) { toast(e.message); }
  };
  const bind = () => {
    $('.x', sheet).addEventListener('click', () => closeSheet());
    $('#petTalk', sheet).addEventListener('click', async () => { track('us_pet_talk'); const { openChat } = await import('./chat.js'); openChat({ from: 'pet' }); });
    $('#petName', sheet).addEventListener('submit', (e) => { e.preventDefault(); track('us_pet_name'); save({ name: e.target.n.value }).then(() => toast(t('Saved'))); });
    $$('[data-kind]', sheet).forEach((b) => b.addEventListener('click', () => { if (!pet().canChange) return locked(); if (b.dataset.kind !== pet().kind) { track('us_pet_kind', { k: b.dataset.kind }); save({ kind: b.dataset.kind }); } }));
    $$('[data-outfit]', sheet).forEach((b) => b.addEventListener('click', () => { const o = b.dataset.outfit || null; if (!pet().canChange) return o ? locked() : null; track('us_pet_outfit', { o: o || 'none' }); save({ outfit: o }); }));
    $('#petPlus', sheet)?.addEventListener('click', () => closeSheet());
  };
  const locked = () => { buzz(4); toast(t('Signature members can switch companions and dress them up.')); };
  bind();
}
