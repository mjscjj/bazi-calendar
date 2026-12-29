// Where this visit came from: the link's utm_source (or src=), utm_medium / campaign / term / content, and the referring site.
// Ad links fill campaign, term and content with the ad platform's own ids (admin → 投放 makes such links). TikTok adds ttclid to
// ad clicks: only the fact that it was there is kept, never the click id itself.
const tag = (v, n = 40) => (v || '').replace(/[^a-z0-9_.-]/gi, '').slice(0, n);
export function originOf() {
  const q = new URLSearchParams(location.search), tt = q.has('ttclid');
  let ref; try { const h = document.referrer && new URL(document.referrer).hostname.replace(/^www\./, ''); ref = h && !/(^|\.)mindflow\.zone$/.test(h) ? h.slice(0, 60) : undefined; } catch {}
  return { src: tag(q.get('utm_source') || q.get('src'), 32) || (tt ? 'tiktok' : undefined), medium: tag(q.get('utm_medium'), 20) || undefined, campaign: tag(q.get('utm_campaign')) || undefined,
    term: tag(q.get('utm_term')) || undefined, content: tag(q.get('utm_content')) || undefined, tt: tt ? 1 : undefined, ref };
}
