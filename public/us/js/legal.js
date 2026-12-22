// Terms of Use and Privacy Policy: the one copy of the text. The app shows it at #/terms and #/privacy (me.js),
// the server also serves it as plain pages at /terms and /privacy (us-seo.js) for app reviewers and search.
// t is the translator: the app passes its t(); the server passes the identity, so those pages are in English.
export const LEGAL_UPDATED = '2026-12-22';
export const legal = (t) => ({
  terms: [t('Terms of Use'), [
    [null, t('Flow Day is a daily calendar and reflection app based on the traditional Chinese sexagenary calendar. By creating an account you agree to these terms.')],
    [t('For reflection and fun'), t('Readings, scores, best days and pairings are generated from calendar rules. They are not predictions and not medical, legal, financial or professional advice. Please make important decisions with your own judgment.')],
    [t('Your account'), t('You must be 13 or older. Keep your password private. You can delete your account at any time in Settings.')],
    [t('Fair use'), t('Don\'t misuse the service, try to break it, or scrape it. We may suspend accounts that do.')],
    [t('Flow Day Signature'), t('Every feature of Flow Day has a free part. A paid membership, Flow Day Signature, opens the rest while it lasts; what you get is listed on the membership page. A Chinese name can be bought once, and one is included with a yearly membership, not with a monthly one or with free member days. Your member time starts when you pay. Card and PayPal payments are billed by Gumroad as the merchant of record: memberships renew automatically until you cancel from your Gumroad receipt, and one-time purchases don\'t renew. Alipay payments, where offered, cover a set number of days or one purchase and do not renew. If something goes wrong with a payment, send us feedback in Settings.')],
    [t('App Store purchases'), t('Apple subscriptions renew automatically until canceled. Manage or cancel them in Membership or your Apple account settings. Deleting your Flow Day account does not cancel your subscription. One-time purchases do not renew.')],
    [t('Changes'), t('We may update the service and these terms. If the changes are significant we will tell you in the app.')],
    [t('Data sources'), t('Birth place locations and time zones come from GeoNames (geonames.org), licensed under CC BY 4.0.')],
    [t('Brush strokes'), t('Chinese characters are written with Hanzi Writer (MIT License) and its stroke data, hanzi-writer-data, which is derived from the Arphic PL KaitiM fonts and used under the Arphic Public License.')]]],
  privacy: [t('Privacy Policy'), [
    [null, t('We keep this short and plain.')],
    [t('Without an account'), t('Your birth details stay on your phone. They are sent to our server only to calculate your readings, and we don\'t store them.')],
    [t('With an account'), t('Your email and password (stored hashed), your birth date and optionally birth time, birth place and sex at birth, the first name you choose, and what you do in the app (like which days you open it). We record usage events with a browser identifier to understand which features help. When you sign in these events can be linked to your account. If you connect another calendar, we store its link (encrypted) and the events in it, only to show them in your calendar. Disconnect it any time to delete them.')],
    [t('Signing in with Google, Apple or Facebook'), t('If you sign in with one of them, we get only your account ID there and your email address — never your password, contacts or posts. Apple lets you hide your email; then we get a private address that forwards to you. Deleting your Flow Day account removes these links too, and you can also remove Flow Day in your Google, Apple or Facebook settings.')],
    [t('App Store purchases'), t('We share a random account identifier with Apple and store transaction identifiers, purchase details and subscription status to provide and restore your purchases. We do not receive your card details.')],
    [t('Visit logs'), t('Like most websites, we log the IP address and browser type of each visit, to keep Flow Day secure and to count real visitors. These logs are kept for 90 days.')],
    [t('Why'), t('Only to calculate your readings, keep what you save in Flow Day — your plans, moods, evening ratings, oracle lots, kind acts, luck pouches and connected calendars — remember your friends, and improve Flow Day. We don\'t sell your data or use it for advertising.')],
    [t('AI features'), t('We ask separately before sharing data with OpenAI for each feature. Chat uses your messages, nickname, chart summary and relevant results, including a plan or friend you ask about and, for follow-ups on lots, today’s questions and readings. Lot readings use your question, verse and daily reading. When you open a recap, monthly letters can use moods, notes, plans, kind acts, lot questions, practice details and activity counts. Turn off any permission in Settings to stop future sharing. Existing results are kept.')],
    [t('Your Chinese name'), t('With your permission, OpenAI receives the name and style you enter, your chart elements and optional sex at birth to suggest Chinese names. Pronunciation has a separate permission for sharing the characters and their sounds with OpenAI. We store your name and suggestions with your account and cache generated audio.')],
    [t('Friends'), t('When you connect with a friend, each of you sees your sign and the painting you make together — never each other\'s birthday.')],
    [t('Deleting'), t('Delete your account any time in Settings; we remove your data from our database right away (backups roll over within 14 days).')],
    [t('Children'), t('Flow Day is not for children under 13, and we don\'t knowingly collect their information.')],
    [t('Contact'), t('Questions or requests: use the feedback option in Settings.')]]],
});
