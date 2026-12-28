import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { openDb } from '../server/db.js';
import { createServer } from '../server/app.js';

const origin = 'https://flowday.mindflow.zone';
const db = openDb(':memory:');
const server = createServer({ db, alipay: null, env: {
  BASE_PATH: '/', US_EDITION: '1', PUBLIC_URL: origin,
} });
let base;
before(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  await new Promise((resolve) => server.close(resolve));
  db.close();
});

function schema(html) {
  const match = html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s);
  assert.ok(match, 'JSON-LD is present in the raw HTML');
  const data = JSON.parse(match[1]);
  assert.equal(data['@context'], 'https://schema.org');
  return data['@graph'];
}

test('Flow Day renders every canonical page, with all 60 signs linked from the sign directory', async () => {
  const sitemap = await (await fetch(base + '/sitemap.xml')).text();
  const urls = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
  assert.equal(urls.length, 90);
  assert.equal(new Set(urls).size, 90);
  assert.deepEqual(urls.slice(0, 3), [origin + '/', origin + '/signs', origin + '/faq']);
  assert.ok(urls.slice(3, 63).every((url) => url.startsWith(origin + '/signs/')));
  // guide pages: the ten Day Masters, then the 2027 zodiac year and its twelve animals
  assert.equal(urls[63], origin + '/day-masters');
  assert.ok(urls.slice(64, 74).every((url) => url.startsWith(origin + '/day-masters/')));
  assert.equal(urls[74], origin + '/chinese-zodiac-2027');
  assert.ok(urls.slice(75, 87).every((url) => url.startsWith(origin + '/chinese-zodiac-2027/')));
  assert.deepEqual(urls.slice(87), [origin + '/terms', origin + '/privacy', origin + '/support']);
  const ox = await (await fetch(base + '/chinese-zodiac-2027/ox')).text();
  assert.match(ox, /<h1 class="display">The Ox in 2027<\/h1>/);
  assert.match(ox, /丑未相冲/);
  assert.equal([...ox.matchAll(/<li><a href="\/signs\/[a-z]+-ox">/g)].length, 5); // its five day signs
  const yinFire = await (await fetch(base + '/day-masters/yin-fire')).text();
  assert.match(yinFire, /Allies<\/strong> star \(Friend, 比肩\)/);
  assert.equal([...yinFire.matchAll(/<li><a href="\/signs\/fire-[a-z]+">/g)].length, 6);
  assert.match(await (await fetch(base + '/signs/wood-rat')).text(), /href="\/day-masters\/yang-wood"[\s\S]+href="\/chinese-zodiac-2027\/rat"/);
  // Terms and Privacy open by URL (app reviewers need a link), with the same text as the app
  const privacy = await (await fetch(base + '/privacy')).text();
  assert.match(privacy, /<h1 class="display">Privacy Policy<\/h1>/);
  assert.match(privacy, /backups roll over within 14 days/);
  assert.match(await (await fetch(base + '/terms')).text(), /<h1 class="display">Terms of Use<\/h1>/);

  const home = await (await fetch(base + '/?src=campaign')).text();
  // the raw HTML is the real landing page people use, not a separate page for crawlers
  assert.match(home, /<main id="view" data-ssr="[a-z]+">/);
  assert.match(home, /<h1 class="display">Your own guide <em>to Chinese luck\./);
  assert.match(home, /id="birthForm"/);
  // Google's brand check: the page names the app, says what it is for, and links the privacy policy at the address it has on file
  assert.match(home, /What is Flow Day\?<\/h2>/);
  assert.match(home, /<a href="\/terms"[^>]*>Terms<\/a> · <a href="\/privacy"[^>]*>Privacy<\/a>/);
  assert.doesNotMatch(home, /<h1[^>]*>Find your BaZi|How to use Flow Day/);
  assert.match(home, /<html lang="en">/);
  assert.match(home, /<body class="with-foot">/);
  assert.match(home, /id="topRight"><a class="toplink" href="#\/signin">Sign in<\/a>/);
  assert.match(home, /href="\/signs">All 60 day signs<\/a>/);
  assert.ok(schema(home).some((node) => node['@type'] === 'WebApplication'));
  // signed in: the app goes straight to Today, so the landing starts hidden and there's no "Sign in"
  const signedIn = await (await fetch(base + '/', { headers: { cookie: 'lrl_sid=x' } })).text();
  assert.match(signedIn, /<html lang="en" class="boot">/);
  assert.doesNotMatch(signedIn, />Sign in</);
  const directory = await (await fetch(base + '/signs')).text();
  const titles = new Set(), summaries = new Set();
  for (const canonical of urls) {
    const { pathname } = new URL(canonical);
    const res = await fetch(base + pathname);
    assert.equal(res.status, 200, pathname);
    assert.equal(res.headers.get('x-robots-tag'), null, pathname);
    const html = await res.text();
    assert.equal(html.match(/<link rel="canonical" href="([^"]+)"/)?.[1], canonical);
    const title = html.match(/<title>([^<]+)<\/title>/)[1];
    const summary = html.match(/<meta name="description" content="([^"]+)"/)[1];
    titles.add(title);
    summaries.add(summary);
    const graph = schema(html);
    assert.equal(graph[0]['@type'], 'WebSite');
    assert.equal(graph[0].url, origin + '/');
    if (pathname.startsWith('/signs/')) {
      assert.ok(directory.includes(`href="${pathname}"`));
      assert.equal(graph[1].url, canonical);
      assert.match(html, /Personality and strengths[\s\S]+Things to try[\s\S]+Who might you get along with\?/);
      assert.match(html, /href="\/#\/home">Find my day sign/);
    }
    if (pathname === '/faq') {
      const faq = graph.find((node) => node['@type'] === 'FAQPage');
      assert.equal(faq.url, canonical);
      assert.ok(faq.mainEntity.length >= 3);
      for (const q of faq.mainEntity) {
        assert.equal(q['@type'], 'Question');
        assert.equal(q.acceptedAnswer['@type'], 'Answer');
        assert.ok(html.includes(q.name.replaceAll('&', '&amp;')));
        assert.ok(html.includes(q.acceptedAnswer.text.replaceAll('&', '&amp;')));
      }
    }
  }
  assert.equal(titles.size, urls.length);
  assert.equal(summaries.size, urls.length);
});

test('Support is available without signing in and uses the public contact address', async () => {
  const privacy = await (await fetch(base + '/privacy')).text();
  assert.ok(privacy.includes('href="/support"'));
  const res = await fetch(base + '/support', { redirect: 'manual' });
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.ok(schema(html).some((node) => node['@type'] === 'ContactPage' && node.url === origin + '/support'));
  assert.ok(html.includes('href="mailto:support@mindflow.zone?subject=Flow%20Day%20support">support@mindflow.zone</a>'));
  assert.doesNotMatch(html, /@(gmail|outlook)\.com/i);
  for (const path of ['/privacy', '/terms']) assert.ok(html.includes(`href="${path}"`));
});

test('Crawler files exclude private routes and list only the public host', async () => {
  const robots = await (await fetch(base + '/robots.txt')).text();
  for (const path of ['/admin', '/api/', '/i/']) assert.ok(robots.includes('Disallow: ' + path));
  assert.ok(robots.includes('Sitemap: ' + origin + '/sitemap.xml'));
  const llms = await (await fetch(base + '/llms.txt')).text();
  const links = [...llms.matchAll(/\]\((https?:\/\/[^)]+)\)/g)].map((m) => new URL(m[1]));
  assert.equal(links.length, 66);
  assert.ok(links.every((link) => link.origin === origin));
  for (const path of ['/admin', '/api/health', '/i/TEST', '/s/jiazi']) {
    assert.equal((await fetch(base + path)).headers.get('x-robots-tag'), 'noindex');
  }
  const signShare = await (await fetch(base + '/s/jiazi')).text();
  assert.ok(signShare.includes(`<link rel="canonical" href="${origin}/signs/wood-rat">`));
  const redirect = await fetch(base + '/signs/wood-rat/?src=campaign', { redirect: 'manual' });
  assert.equal(redirect.status, 308);
  assert.equal(redirect.headers.get('location'), '/signs/wood-rat?src=campaign');
  assert.equal((await fetch(base + '/signs/no-such-sign')).status, 404);
  const head = await fetch(base + '/signs/wood-rat', { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
});
