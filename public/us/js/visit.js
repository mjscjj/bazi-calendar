// The search landing pages (server/us-seo.js) don't load the app. This counts the visit the same way core.js does, under the
// same browser identifier, so the link or ad that brought someone is still known when they go on to the app and sign up.
import { originOf } from './origin.js';

let anon; try { anon = JSON.parse(localStorage.getItem('sixty.anon')); } catch {}
if (!anon) { anon = Math.random().toString(36).slice(2) + Date.now().toString(36); try { localStorage.setItem('sixty.anon', JSON.stringify(anon)); } catch {} }
const body = JSON.stringify({ anonId: anon, events: [{ name: 'us_visit', props: { page: location.pathname.slice(1, 80), guest: true, ...originOf() } }] });
if (!navigator.sendBeacon?.('/api/events', new Blob([body], { type: 'application/json' }))) fetch('/api/events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
