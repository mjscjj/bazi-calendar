import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { cycleIndex, landingHtml } from '../public/us/js/landing.js';
import { legal, LEGAL_UPDATED } from '../public/us/js/legal.js';

const homeTemplate = new URL('../public/us/index.html', import.meta.url);
const htmlType = 'text/html; charset=utf-8';
const textType = 'text/plain; charset=utf-8';
const description = 'Find your BaZi day sign from your birthday, explore all 60 day pillars and their portraits, and use Flow Day for daily reflection.';
const disclaimer = 'Flow Day is for reflection and fun. Its readings are neither predictions nor professional advice.';
const questions = [
  ['What is a day sign in BaZi?', 'A day sign is the day pillar, one of four pillars in a BaZi birth chart. It pairs a Heavenly Stem with an Earthly Branch. The stem is called the Day Master and carries an element and a yin or yang quality. The branch is represented by an animal. There are 60 possible pairs.'],
  ['How do I calculate my day sign?', 'Enter your birthday in Flow Day to find where that date falls in the 60-day cycle. You can add your birth time and birthplace so Flow Day can account for local solar time. This can make a difference for births near the change of day.'],
  ['Is a day sign the same as my Chinese zodiac sign?', 'The familiar Chinese zodiac animal generally comes from the birth year. A day sign comes from the day of birth and includes a stem as well as an animal. Two people born in the same year can have different day signs.'],
  ['Are Flow Day readings accurate predictions?', 'Flow Day calculates the sign using calendar rules. Its portraits, daily readings and pairings are symbolic interpretations. They are for reflection and fun and should never be used to predict events or make important decisions.'],
  ['Can a day sign tell me who I am compatible with?', 'Flow Day uses traditional stem pairings to illustrate how two signs might work together. A pairing can start a conversation, but it cannot tell you whether a relationship will succeed.'],
  ['Do I need an account to find my day sign?', 'You can look up your sign and see your portrait without signing up. A free account lets you save plans and connect with friends.'],
];

// Practical reflections on the portrait focus in public/us/content.json, in day cycle order.
const activities = [
  'Ask a good question, interview someone about their work, or make time to learn a new skill.',
  'Give a long project a little attention every day, or keep a practice journal to notice quiet progress.',
  'Kick off a project, invite people into a new idea, or break the ice at a first meeting.',
  'Host a small gathering, welcome someone new, or make a shared space feel warmer.',
  'Sketch a long-term plan, make room for a complicated conversation, or mentor someone through a slow process.',
  'Turn a promise of help into something specific, such as a meal, a checklist or a ride.',
  'Rehearse a skill, ask for direct feedback, or take on a challenge you can get better at through repetition.',
  'Ask someone you trust for a second pair of eyes, or take a class where you can practice with support.',
  'Try a different route through a stalled project, or make a quick prototype before choosing a direction.',
  'Proofread a draft, listen closely to a friend, or look for a small change that would make something easier.',
  'Follow through on a promise, check in with someone you care about, or protect time for an important commitment.',
  'Trade ideas with a friend, introduce two people, or collaborate on something that leaves room to improvise.',
  'Start a conversation with an open question, or make time to reflect after a lively gathering.',
  'Bring a meal, keep someone company, or create a small routine that people can rely on.',
  'Give a new idea a structure to grow in, such as a shared plan, a work session or a weekly check-in.',
  'Give encouraging feedback, tend a garden, or help someone turn a tentative idea into a first draft.',
  'Repair something useful, practice a craft, or give a skill that has been overlooked a chance to develop.',
  'Revise a piece of work and decide which details make it unmistakably yours.',
  'Meet someone for a spirited exchange, then take a walk or set aside a quiet hour to let the ideas settle.',
  'Ask where help would matter most and offer one specific thing you can follow through on.',
  'Keep a goal in view while trying a different schedule, medium or way of working.',
  'Clear a distraction, prune a crowded to-do list, or choose one piece of work to give your attention to.',
  'Close out a project thoughtfully, give credit where it is due, or thank someone who helped along the way.',
  'Journal about an uncertain situation, or help someone choose a manageable next step.',
  'Talk through a change with someone, keeping one familiar routine as you try something new.',
  'Prepare materials, get some rest, or give a growing project time before expecting results.',
  'Take the first hands-on step in a difficult job, or turn a big idea into something you can test today.',
  'Make something in your own style, personalize a gift, or try a creative choice you have hesitated to make.',
  'Step back from a decision, listen to more than one perspective, and return when you have room to think.',
  'Take a short break from an intense task, then come back to it with one fresh question.',
  'Teach a skill, show your work, or share an idea you have had time to develop.',
  'Make room for a quieter voice in a group, or leave part of a plan open for someone else to shape.',
  'Bring your enthusiasm to one clear task, or rally a group around a concrete goal.',
  'Finish a detail by hand, arrange something with care, or make time for a small ritual you enjoy.',
  'Offer help you can sustain, say where your limits are, or protect time for someone important.',
  'Accept an offer of help, take turns caring for someone, or ask for what would make support feel mutual.',
  'Write down what a recent experience taught you, then use it to make a clear next decision.',
  'Set aside unrushed time for a skill, or share a quiet strength with someone who will appreciate it.',
  'Follow a question into an outing, a hands-on experiment, or a conversation about what you discover.',
  'Send a thoughtful note, remember a small detail, or make an ordinary moment easier for someone.',
  'Build a repeatable routine, organize a workspace, or put the basics in place before taking on more.',
  'Give an idea a resourceful next step by using materials, contacts or time you already have.',
  'Share something you have made, host a lively activity, or plan a break after putting yourself out there.',
  'Make a room comfortable, offer one practical kindness, or create a ritual that helps people belong.',
  'Look through what is already available and find an overlooked material, skill or idea worth using.',
  'Look after something meaningful, catch a detail worth preserving, or notice effort that has gone unrecognized.',
  'Say clearly what you can commit to, or make an exception only after deciding why it matters.',
  'Set a draft aside briefly, then return with fresh eyes to see which detail really matters.',
  'Explore several possibilities, then pick a direction that gives you room to keep discovering.',
  'Observe a situation for a little longer, or give someone time to find their own words.',
  'Start a fresh draft, try a new routine, or help a first idea find somewhere to take root.',
  'Try a creative collaboration, then make space for the part you want to do in your own way.',
  'Revisit a setback with a fresh question, or choose a small step that could make tomorrow easier.',
  'Give one person, task or cause your full attention for a manageable stretch of time.',
  'Name what matters to you clearly, or show up for someone in a way that reflects that conviction.',
  'Return to a task that benefits from steady tending, such as a shared garden, a practice or a long friendship.',
  'Fix a small obstacle with the tools at hand, or turn a promising plan into something people can use.',
  'Polish the detail that makes the biggest difference, then let the rest be good enough.',
  'Make one steady change you can keep up, or return to an effort that rewards persistence.',
  'Leave a little unplanned time to reflect, sketch possibilities, or let a decision become clearer.',
];

const esc = (value) => String(value).replace(/[&<>"']/g, (ch) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[ch]));
const jsonLd = (graph) => `<script type="application/ld+json">${JSON.stringify({
  '@context': 'https://schema.org', '@graph': graph,
}).replace(/</g, '\\u003c')}</script>`;
const cta = '<a class="btn" href="/#/home">Find my day sign</a>';

export function createUsSeo(content, publicUrl, pair, dayTz = 'America/Chicago', defaultLang = '') {
  const origin = new URL(publicUrl).origin;
  const url = (path) => origin + path;
  const signs = content.pillars.map((pillar) => {
    const stem = content.stems[pillar.stem];
    const label = `${stem.element} ${pillar.animal}`;
    return { ...pillar, stem, label, path: '/signs/' + label.toLowerCase().replaceAll(' ', '-') };
  });
  const signLinks = (list) => list.map(({ path, label }) => `<a href="${path}">${esc(label)}</a>`);
  const signList = `<ul class="public-signs">${signLinks(signs).map((link) => `<li>${link}</li>`).join('')}</ul>`;
  const siteId = url('/#website');
  const website = { '@type': 'WebSite', '@id': siteId, url: url('/'), name: 'Flow Day', inLanguage: 'en' };
  const application = {
    '@type': 'WebApplication', '@id': url('/#app'), url: url('/'), name: 'Flow Day',
    description, applicationCategory: 'LifestyleApplication', operatingSystem: 'Any', inLanguage: 'en',
    isPartOf: { '@id': siteId },
  };
  const pages = new Map();
  const sharePaths = new Map(signs.map((sign) => [sign.slug, sign.path]));
  const indexNavigation = '<p><a href="/signs">All 60 day signs</a> · <a href="/faq">Day sign FAQ</a></p>';
  function head({ path, title, summary, image = '/og.jpg', graph }) {
    const canonical = url(path);
    return `<title>${esc(title)}</title>
<meta name="description" content="${esc(summary)}">
<link rel="canonical" href="${esc(canonical)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Flow Day">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(summary)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:image" content="${esc(url(image))}">
<meta name="twitter:card" content="summary_large_image">
${jsonLd(graph)}`;
  }
  const pageEntity = (type, path, name, summary) => ({
    '@type': type, '@id': url(path), url: url(path), name, description: summary,
    inLanguage: 'en', isPartOf: { '@id': siteId },
  });
  function addPage(path, title, summary, body, entity, image) {
    pages.set(path, { type: htmlType, body: `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#F6F5F1">
<link rel="icon" href="/favicon-32.png" sizes="32x32" type="image/png">
<link rel="stylesheet" href="/us.css">
<link rel="stylesheet" href="/nature.css">
<link rel="stylesheet" href="/seo.css">
${head({ path, title, summary, image, graph: [website, entity] })}
</head>
<body class="with-foot">
<header class="top"><a class="brand" href="/"><img class="logo" src="/logo-96.png" width="24" height="24" alt=""><span class="word">flow day</span></a>
<nav class="topright" aria-label="Explore"><a class="toplink" href="/signs">Day signs</a><a class="toplink" href="/faq">FAQ</a></nav></header>
<main class="page wide public-page">${body}</main>
<footer class="foot"><p>${disclaimer}</p><p><a href="/terms">Terms of Use</a> · <a href="/privacy">Privacy Policy</a></p></footer>
</body>
</html>` });
  }

  // "/" is the real landing page, the one people use, rendered on the server so it shows (and can be crawled)
  // without waiting for the app; the app then only wires it up. Today's sign follows DAY_TZ; signed-in visitors
  // get it hidden (class "boot") because the app takes them straight to Today.
  const homeHead = head({ path: '/', title: 'BaZi Day Sign Calculator & 60 Day Signs | Flow Day', summary: description, graph: [website, application] });
  const homeTemplateHtml = readFileSync(homeTemplate, 'utf8')
    .replace(/<!-- seo-head -->[\s\S]*?<!-- \/seo-head -->/, () => homeHead)
    .replace('<!-- seo-links -->', () => indexNavigation)
    .replace('<body>', '<body class="with-foot">')
    .replace(/<html lang="en"/, (m) => (defaultLang === 'zh' ? m + ' data-default-lang="zh"' : m));
  if (!/<html lang="en"/.test(homeTemplateHtml)) throw new Error('public/us/index.html: <html lang="en" …> not found');
  const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: dayTz, year: 'numeric', month: '2-digit', day: '2-digit' });
  let homeCache = { day: '' };
  function home(signedIn) {
    const day = dayFmt.format(new Date());
    if (homeCache.day !== day) {
      const t = content.pillars[cycleIndex(day)];
      const body = homeTemplateHtml.replace('<main id="view"></main>', () => `<main id="view" data-ssr="${t.slug}">${landingHtml(content, t)}</main>`);
      homeCache = {
        day,
        guest: { type: htmlType, body: body.replace('<span class="topright" id="topRight"></span>', '<span class="topright" id="topRight"><a class="toplink" href="#/signin">Sign in</a></span>') },
        signedIn: { type: htmlType, body: body.replace('<html lang="en"', '<html lang="en" class="boot"') }, // works with or without data-default-lang
      };
    }
    return signedIn ? homeCache.signedIn : homeCache.guest;
  }

  const directorySummary = 'Explore all 60 BaZi day signs, from Wood Rat to Water Pig, and discover the character and nature portrait of each day pillar.';
  addPage('/signs', 'The 60 BaZi Day Signs | Flow Day', directorySummary,
    `<h1 class="display">The 60 BaZi day signs</h1><p class="lede">${directorySummary}</p>
<div class="public-action">${cta}</div>${signList}`,
    pageEntity('CollectionPage', '/signs', 'The 60 BaZi day signs', directorySummary));

  const faqSummary = 'Learn what a BaZi day sign is, how Flow Day calculates it, and how to read the portraits and pairings as tools for reflection.';
  addPage('/faq', 'BaZi Day Sign FAQ | Flow Day', faqSummary,
    `<h1 class="display">Day sign FAQ</h1><p class="lede">${faqSummary}</p>
${questions.map(([q, a]) => `<section class="public-section"><h2 class="h2">${esc(q)}</h2><p>${esc(a)}</p></section>`).join('')}
<div class="public-action">${cta}</div>`, {
      ...pageEntity('FAQPage', '/faq', 'Day sign FAQ', faqSummary),
      mainEntity: questions.map(([name, text]) => ({ '@type': 'Question', name, acceptedAnswer: { '@type': 'Answer', text } })),
    });

  for (const sign of signs) {
    const { path, label, name, stem, intro, focus } = sign;
    const title = `${label} Day Sign (${name}) | Flow Day`;
    const summary = `${label}, the ${name} in Flow Day. ${intro}`;
    const match = Object.values(content.stems).find((other) => pair(stem.cn, other.cn).kind === '合');
    const related = signs.filter((other) => other.stem === match);
    const painting = pair(stem.cn, match.cn).art;
    const paintingName = content.pairs[basename(painting, '.webp')].name;
    addPage(path, title, summary, `<p><a href="/signs">All 60 day signs</a></p>
<article>
<div class="public-sign-hero">
<div><h1 class="display">${esc(label)}</h1><p class="h2 public-portrait-name">${esc(name)}</p>
<p class="lede">${esc(sign.cn)} (${esc(sign.py)}) is day sign No. ${sign.no} in the 60-day cycle. It combines the ${esc(stem.polarity)} ${esc(stem.element)} Day Master with the ${esc(sign.animal)} branch.</p>
<div class="public-action">${cta}</div></div>
<figure class="art"><img src="/${esc(sign.natureArt)}" alt="${esc(name)} nature portrait" width="720" height="720"></figure>
</div>
<section class="public-section"><h2 class="h2">Personality and strengths</h2>
<p>${esc(intro)}</p><p>In Flow Day, the ${esc(stem.image)} is the image for this Day Master. The portrait draws on three qualities of that stem:</p>
<ul class="public-traits">${stem.traits.map((trait) => `<li class="chip">${esc(trait)}</li>`).join('')}</ul></section>
<section class="public-section"><h2 class="h2">Things to try</h2><p><strong>${esc(focus)}.</strong> ${esc(activities[sign.no - 1])}</p></section>
<section class="public-section"><h2 class="h2">Who might you get along with?</h2>
<p>Flow Day pairs ${esc(stem.polarity)} ${esc(stem.element)} with ${esc(match.polarity)} ${esc(match.element)}. Their painting is called <em>${esc(paintingName)}</em>. Explore the day signs that share that matching Day Master:</p>
<ul class="public-signs">${signLinks(related).map((link) => `<li>${link}</li>`).join('')}</ul>
<p>Use these pairings as conversation starters. How you get along depends on the people involved.</p></section>
</article>`, {
      ...pageEntity('WebPage', path, `${label} Day Sign`, summary),
      primaryImageOfPage: { '@type': 'ImageObject', url: url('/' + sign.natureArt) },
    }, '/' + sign.natureArt);
  }

  // Terms and Privacy as plain pages (the same text the app shows), so reviewers and search can open them by URL
  for (const [kind, [title, parts]] of Object.entries(legal((s) => s))) {
    const summary = `Flow Day ${title}.`;
    addPage('/' + kind, `${title} | Flow Day`, summary, `<h1 class="display">${esc(title)}</h1><p class="lede">Last updated ${esc(LEGAL_UPDATED)}</p>
${parts.map(([h, para]) => `<section class="public-section">${h ? `<h2 class="h2">${esc(h)}</h2>` : ''}<p>${esc(para)}</p></section>`).join('\n')}`,
    pageEntity('WebPage', '/' + kind, title, summary));
  }

  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${['/', ...pages.keys()].map((path) => `  <url><loc>${esc(url(path))}</loc></url>`).join('\n')}
</urlset>
`;
  pages.set('/sitemap.xml', { type: 'application/xml; charset=utf-8', body: sitemap });
  // The wildcard group also applies to OAI-SearchBot and PerplexityBot.
  const robots = `User-agent: *
Disallow: /admin
Disallow: /api/
Disallow: /i/

Sitemap: ${url('/sitemap.xml')}
`;
  pages.set('/robots.txt', { type: textType, body: robots });
  const llms = `# Flow Day

> ${description}

Flow Day is based on the traditional Chinese sexagenary calendar. A day sign, also called the day pillar, pairs a Heavenly Stem with an Earthly Branch. The stem is the Day Master. There are 60 combinations.

${disclaimer}

## Start here

- [Day sign calculator](${url('/')}): Find a sign using a birthday. No account is needed.
- [All 60 BaZi day signs](${url('/signs')}): Browse the element-and-animal combinations and their nature portraits.
- [Day sign FAQ](${url('/faq')}): Learn how the calculation works, how the day sign differs from the year zodiac, and what the readings can tell you.
- [Sitemap](${url('/sitemap.xml')}): All public search pages.

## Day sign portraits

${signs.map(({ label, name, path }) => `- [${label}](${url(path)}): ${name}`).join('\n')}
`;
  pages.set('/llms.txt', { type: textType, body: llms });
  return { get: (path, { signedIn = false } = {}) => (path === '/' ? home(signedIn) : pages.get(path)), sharePath: (slug) => sharePaths.get(slug) };
}
