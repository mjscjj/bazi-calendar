// Native pieces of the iOS app (plugin FlowDayNative, from 1.0.5 build 10): the daily reminder and the iOS share sheet.
// Older app builds, Android and browsers don't have the plugin; callers fall back to the web behaviour.
import { S, api, store, lang } from './core.js';
const kit = () => window.Capacitor?.Plugins?.FlowDayNative;
export const canNativeShare = () => typeof kit()?.share === 'function';
export const canReminder = () => typeof kit()?.setReminder === 'function';

// { image?: data URL, text?, url? } → true when the sheet opened (whether or not they picked an app)
export async function nativeShare(o) {
  try { await kit().share(o); return true; } catch { return false; }
}

export const reminderStatus = () => kit().reminderStatus();
export const setReminder = (o) => kit().setReminder(o);
export const cancelReminder = () => kit().cancelReminder();

// Home screen widgets (from build 11): send the next 8 days to the widget when Today opens, at most once a day
// per person, language and time zone. Signed in, the widget also gets the read-only lock screen token so it can refresh itself.
export const canWidget = () => typeof kit()?.setWidgetData === 'function';
export async function pushWidget() {
  if (!canWidget()) return;
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const birth = S.me ? null : S.guest?.birth;
  const who = S.me?.user ? 'u' + S.me.user.id + (S.me.user.birth?.date || '') + (S.me.user.birth?.time || '') : birth ? 'g' + JSON.stringify(birth) : '';
  const key = [new Date().toDateString(), lang, tz, who].join('|');
  if (store.get('widgetKey') === key) return;
  try {
    if (!who) { await kit().setWidgetData({}); store.set('widgetKey', key); return; }
    const data = await api('POST', 'us/widget-data', { birth: birth || undefined, tz, lang });
    const token = S.me ? (await api('GET', 'us/wallpaper-link')).token : undefined;
    await kit().setWidgetData({ data: JSON.stringify(data), token, tz });
    store.set('widgetKey', key);
  } catch {}
}
// Signing out or deleting the account: the widget forgets the person at once (the read-only token outlives the session)
export async function clearWidget() {
  store.del('widgetKey');
  if (canWidget()) { try { await kit().setWidgetData({}); } catch {} }
}
