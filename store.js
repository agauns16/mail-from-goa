// Mail from Goa. Made for @mail_from_goa, https://www.instagram.com/mail_from_goa/ . Please ask there before copying.
// This is the visitors' version: it only shows. The postcards are not in this code. They are fetched from the
// owner's separate feed, and only on the owner's own site, so a copy of this code starts with an empty map.
// The feed never holds names, addresses or messages.
const HOME = 'agauns16.github.io', FEED = 'https://raw.githubusercontent.com/agauns16/mail-from-goa-data/main/';
let feed;
const openFeed = () => feed ||= location.hostname === HOME ? fetch(FEED + 'feed.json').then(r => { if (!r.ok) throw 0; return r.json(); }) : Promise.resolve({ cards: [], pictures: [] });
async function openStore(onChange, onProblem) {
  try { onChange((await openFeed()).cards.map((c, i) => ({ ...c, id: 'c' + i }))); }
  catch { onProblem('The postcards didn’t load. Check your connection and open the page again.'); }
  return { canEdit: false };
}
