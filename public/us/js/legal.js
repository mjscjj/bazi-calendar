// Terms of Use and Privacy Policy: the one copy of the text. The app shows it at #/terms and #/privacy (me.js),
// the server also serves it as plain pages at /terms and /privacy (us-seo.js) for app reviewers and search.
// t is the translator: the app passes its t(); the server passes the identity, so those pages are in English.
export const LEGAL_UPDATED = '2026-12-15';
export const legal = (t) => ({
  terms: [t('Terms of Use'), [
    [null, t('Flow Day is a daily calendar and reflection app based on the traditional Chinese sexagenary calendar. By creating an account you agree to these terms.')],
    [t('For reflection and fun'), t('Readings, scores, best days and pairings are generated from calendar rules. They are not predictions and not medical, legal, financial or professional advice. Please make important decisions with your own judgment.')],
    [t('Your account'), t('You must be 13 or older. Keep your password private. You can delete your account at any time in Settings.')],
    [t('Fair use'), t('Don\'t misuse the service, try to break it, or scrape it. We may suspend accounts that do.')],
    [t('Flow Day Plus'), t('During the beta, every feature is free for everyone. You can choose to become a member to support Flow Day; your member time starts when you pay. Card and PayPal payments are billed by Gumroad as the merchant of record and renew automatically until you cancel from your Gumroad receipt. Alipay payments, where offered, cover a set number of days and do not renew. If something goes wrong with a payment, send us feedback in Settings.')],
    [t('Changes'), t('We may update the service and these terms. If the changes are significant we will tell you in the app.')],
    [t('Data sources'), t('Birth place locations and time zones come from GeoNames (geonames.org), licensed under CC BY 4.0.')]]],
  privacy: [t('Privacy Policy'), [
    [null, t('We keep this short and plain.')],
    [t('Without an account'), t('Your birth details stay on your phone. They are sent to our server only to calculate your readings, and we don\'t store them.')],
    [t('With an account'), t('Your email and password (stored hashed), your birth date and optionally birth time, birth place and sex at birth, the first name you choose, and what you do in the app (like which days you open it). We also record anonymous usage events to understand which features help. If you connect another calendar, we store its link (encrypted) and the events in it, only to show them in your calendar. Disconnect it any time to delete them.')],
    [t('Signing in with Google, Apple or Facebook'), t('If you sign in with one of them, we get only your account ID there and your email address — never your password, contacts or posts. Apple lets you hide your email; then we get a private address that forwards to you. Deleting your Flow Day account removes these links too, and you can also remove Flow Day in your Google, Apple or Facebook settings.')],
    [t('Visit logs'), t('Like most websites, we log the IP address and browser type of each visit, to keep Flow Day secure and to count real visitors. These logs are kept for 90 days.')],
    [t('Why'), t('Only to calculate your readings, keep what you save in Flow Day — your plans, moods, evening ratings, oracle lots, kind acts, luck pouches and connected calendars — remember your friends, and improve Flow Day. We don\'t sell your data or use it for advertising.')],
    [t('AI features'), t('Some features are written by an AI model: answers when you ask about your day, and the three lines in your monthly recap. For those we send the model only what that answer needs — for the three lines, what you logged that month, like your kind acts, lot questions, moods, calm minutes and plans — never your email or password.')],
    [t('Friends'), t('When you connect with a friend, each of you sees your sign and the painting you make together — never each other\'s birthday.')],
    [t('Deleting'), t('Delete your account any time in Settings; we remove your data from our database right away (backups roll over within 14 days).')],
    [t('Children'), t('Flow Day is not for children under 13, and we don\'t knowingly collect their information.')],
    [t('Contact'), t('Questions or requests: use the feedback option in Settings.')]]],
});
