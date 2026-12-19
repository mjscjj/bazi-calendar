// Native pieces of the iOS app (plugin FlowDayNative, from 1.0.5 build 10): the daily reminder and the iOS share sheet.
// Older app builds, Android and browsers don't have the plugin; callers fall back to the web behaviour.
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
