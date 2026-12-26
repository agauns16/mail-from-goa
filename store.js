// Mail from Goa. Made for @mail_from_goa, https://www.instagram.com/mail_from_goa/ . Free to copy for your own postcards; please keep this credit.
// Your postcards are read from my-cards/feed.json, which starts empty. Use add.html to fill it.
// Everything in that file is public. Never put names or addresses in it.
// (@mail_from_goa’s own website keeps its cards in a separate repository, so that copies of this code start empty.)
const CARDS = location.hostname === 'agauns16.github.io' && location.pathname.startsWith('/mail-from-goa/') ? 'https://raw.githubusercontent.com/agauns16/mail-from-goa-data/main/' : 'my-cards/';
let feed;
const openFeed = () => feed ||= fetch(CARDS + 'feed.json').then(r => { if (!r.ok) throw 0; return r.json(); }).then(f => ({ cards: f.cards || [], pictures: f.pictures || [] }));
async function openStore(onChange, onProblem) {
  try { onChange((await openFeed()).cards.map((c, i) => ({ ...c, id: 'c' + i }))); }
  catch { onProblem('The postcards didn’t load. Check that my-cards/feed.json is there and has no typing mistakes.'); }
  return { canEdit: false };
}
