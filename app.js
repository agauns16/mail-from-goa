// Mail from Goa. Made for @mail_from_goa, https://www.instagram.com/mail_from_goa/ . Free to copy for your own postcards; please keep this credit.
{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const day = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d); };
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const nice = s => day(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const gap = (a, b) => Math.round((day(b) - day(a)) / 864e5);
const num = n => Math.round(n).toLocaleString('en-IN');
const plural = (n, w) => `${num(n)} ${w}${n === 1 ? '' : 's'}`;
const CARD = '<svg viewBox="0 0 28 20"><rect x="1" y="1" width="26" height="18" rx="1.5" fill="#fffdf6" stroke="#32130c" stroke-width="1.6"/><path d="M14 4v12M4 6h7M4 9h7M4 12h7M17 13h7M17 16h7" stroke="#32130c"/><path d="M19 4h5v6h-5z" fill="#8c2b1c"/></svg>';

let map, store = { canEdit: false }, way = 'out', every = [], all = [], cities = [], info = new Map(), shown = null, playing = false, run = 0;
let pics = []; const show = {}, picOf = id => pics.find(p => p.card === id);   // gallery pictures, some linked to a sent card
let editing = null, chosen = null, launch = null, started = false, popIds = [], book = new Map(), openAddr = new Set(), factAt = Math.floor(Math.random() * GOA_FACTS.length);

const can = () => store.canEdit && !show.guest;        // false while the owner looks at the site as a visitor
const km = c => d3.geoDistance(GOA, [c.lon, c.lat]) * 6371;
const isEuro = id => id !== 'RUS' && info.get(id)?.cont === 'Europe';   // Russia is counted on its own
const land = c => info.get(c.country)?.name || c.country;
const fact = () => `<p class="fact">${GOA_FACTS[factAt++ % GOA_FACTS.length]}</p>`;
const place = c => { const s = map.stateOf(c); return [c.city, s !== c.city && s, land(c)].filter(Boolean).join(', '); };
// Every card is on one of two pages: Outgoing (sent from Goa) or Incoming (received in Goa, `dir: 'in'`).
// `every` holds all cards, `all` only those of the page that is open. Incoming cards go by the day they came.
const WAY = {
  out: { hash: '#outgoing', line: SITE.line, none: 'No postcards sent here yet.', state: 'No postcard sent to this state yet.', here: 'sent here', home: `Home. Every postcard starts here, in ${esc(SITE.home.name)}.`, far: 'furthest, to', month: 'Month sent', first: 'first sent', last: 'latest sent', one: 'sent', days: 'on average to arrive', rec: 'Furthest postcard, to' },
  in: { hash: '#incoming', line: SITE.lineIn, none: 'No postcards received from here yet.', state: 'No postcard received from this state yet.', here: 'received from here', home: `Home. Every postcard ends its trip here, in ${esc(SITE.home.name)}.`, far: 'furthest, from', month: 'Month received', first: 'first received', last: 'latest received', one: 'received', days: `on average to reach ${esc(SITE.home.name)}`, rec: 'Furthest postcard, from' },
};
const came = c => c.dir === 'in', wayOf = c => came(c) ? 'in' : 'out', when = c => came(c) ? c.arrived || c.sent : c.sent;
const took = c => c.sent && c.arrived ? gap(c.sent, c.arrived) : null;
const dates = c => came(c) ? `Reached ${esc(SITE.home.name)} ${nice(when(c))}${c.sent && c.arrived ? `, sent ${nice(c.sent)}` : ''}` : `Sent ${nice(c.sent)}${c.arrived ? `, arrived ${nice(c.arrived)}` : ''}`;
const order = () => all.slice().sort((a, b) => when(a) < when(b) ? -1 : when(a) > when(b) ? 1 : a.id < b.id ? -1 : 1);
const good = c => c && typeof when(c) === 'string' && /^\d{4}-\d\d-\d\d$/.test(when(c)) && isFinite(c.lon) && isFinite(c.lat) && c.lon !== null && c.lat !== null;

// ---- postcards
const outlines = new Map();
function outline(id) {                                 // the country's own shape, for its stamp
  if (outlines.has(id)) return outlines.get(id);
  const f = map.byId.get(id); let d = '';
  if (f) {
    const g = f.geometry, polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
    const size = p => d3.geoArea({ type: 'Polygon', coordinates: p }), big = Math.max(...polys.map(size)), mid = d3.geoCentroid({ type: 'Polygon', coordinates: polys.find(p => size(p) === big) });
    const keep = { type: 'MultiPolygon', coordinates: polys.filter(p => size(p) > big * .02 && d3.geoDistance(mid, d3.geoCentroid({ type: 'Polygon', coordinates: p })) < .45) };
    d = d3.geoPath(d3.geoAzimuthalEqualArea().rotate([-mid[0], -mid[1]]).fitExtent([[8, 10], [70, 66]], keep).precision(.5)).digits(1)(keep) || '';
  }
  outlines.set(id, d); return d;
}
function cardHTML(c) {
  const today = iso(new Date()), days = came(c) ? took(c) : gap(c.sent, c.arrived || today), hue = CONT[info.get(c.country)?.cont] || '#8a6a5a';
  const pct = c.arrived ? 100 : Math.min(88, 8 + days * 2.2);
  const link = /^[A-Z]{2}-\d+$/.test(c.code || '') ? `<a href="https://www.postcrossing.com/postcards/${c.code}" target="_blank" rel="noopener">${c.code}</a>` : esc(c.code);
  return `<div class="top"><div><h3>${esc(land(c))}</h3>
    <p class="meta">${[c.city && esc(c.city), c.to && (came(c) ? 'from ' : 'to ') + esc(c.to), link].filter(Boolean).join('<br>')}</p>
    ${c.sample ? '<span class="tag">Sample</span>' : ''}</div>
    <div class="stamp"><i></i><svg viewBox="0 0 78 94"><rect width="78" height="94" fill="${hue}"/><path d="${outline(c.country)}" fill="#fff"/><text x="39" y="85" text-anchor="middle">${num(km(c))} km</text></svg></div></div>
    <svg class="mark" viewBox="0 0 84 84"><g fill="none" stroke="currentColor" stroke-width="2"><circle cx="42" cy="42" r="32"/><circle cx="42" cy="42" r="21" stroke-width="1"/></g><text x="42" y="40">${esc(day(when(c)).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }))}</text><text x="42" y="52">${day(when(c)).getFullYear()}</text><text style="font-size:9px" x="42" y="19.5">GOA</text></svg>
    ${c.note ? `<p class="note">${esc(c.note)}</p>` : ''}
    <div class="trip"><s style="width:${pct}%"></s>${CARD.replace('<svg', `<svg style="left:${Math.min(97, Math.max(3, pct))}%"`)}</div>
    <p class="meta">${came(c) ? `Reached ${esc(SITE.home.name)} ${nice(when(c))}${days === null ? '' : `, after ${plural(days, 'day')}`}.` : `Sent ${nice(c.sent)}. ${c.arrived ? `Arrived ${nice(c.arrived)}, after ${plural(days, 'day')}.` : `Still travelling, day ${num(Math.max(1, days))}.`}`}</p>`;
}
// ---- the summary of whatever is chosen on the map: the world, Europe, or one country
let chosenAt = 'world', sumOpen = false;
function choose(k) { if (k !== chosenAt) { chosenAt = k; summary(); } }
function summary() {
  const k = chosenAt, w = WAY[way], one = k !== 'world' && k !== 'Europe', l = order().reverse().filter(c => k === 'world' || (one ? c.country === k : isEuro(c.country))), name = one ? info.get(k)?.name : k === 'Europe' ? 'Europe without Russia' : 'All countries';
  $('sTitle').textContent = name; $('sAll').hidden = k === 'world'; $('sHint').hidden = k !== 'world'; $('sOpen').textContent = sumOpen ? 'Hide the summary' : 'Show the summary'; $('sOpen').setAttribute('aria-expanded', sumOpen); $('sBody').hidden = !sumOpen;
  if (!sumOpen) return;
  if (!l.length) { $('sBody').innerHTML = `<p>${one || all.length ? w.none : way === 'in' ? 'No postcards received yet.' : 'No postcards yet.'}</p>`; return; }
  const inn = l.filter(c => c.arrived), far = l.reduce((a, b) => km(b) > km(a) ? b : a), first = l[l.length - 1], last = l[0], times = inn.map(took).filter(n => n !== null), share = Math.round(l.length / all.length * 100);
  const tally = (f, label = x => x) => d3.rollups(l, x => x.length, f).filter(x => x[0]).map(([key, n]) => [key, label(key), n]).sort((a, b) => b[2] - a[2] || (a[1] < b[1] ? -1 : 1));
  const bars = (title, rows, press) => { const top = Math.max(1, ...rows.map(r => r[2])); return rows.length ? `<div><h3>${title}</h3><ul class="bars">${rows.map(([key, t, n]) => { const x = `<span>${esc(t)}</span><i style="width:${n / top * 100}%"></i><b>${n}</b>`; return `<li>${press ? `<button data-land="${esc(key)}">${x}</button>` : `<div>${x}</div>`}</li>`; }).join('')}</ul></div>` : ''; };
  const facts = [[num(l.length), l.length === 1 ? 'postcard' : 'postcards'], ...(k === 'world' ? [[num(new Set(l.map(c => c.country)).size), 'countries']] : [[`${share || '<1'}%`, 'of all your postcards'.replace('your', can() ? 'your' : 'the')]]), [`${num(l.reduce((s, c) => s + km(c), 0))} km`, 'flown in all'], [`${num(km(far))} km`, `${w.far} ${far.city || land(far)}`], [nice(when(first)), l.length > 1 ? w.first : w.one], ...(l.length > 1 ? [[nice(when(last)), w.last]] : []), ...(way === 'in' ? [] : [[`${num(inn.length)} of ${num(l.length)}`, 'marked as arrived']]), ...(times.length ? [[plural(Math.round(times.reduce((a, b) => a + b, 0) / times.length), 'day'), w.days]] : [])];
  const row = c => { const p = picOf(c.id); return `<li data-id="${esc(c.id)}">${p ? `<button class="mini" data-do="pic" aria-label="See the picture side"><img src="${p.url}" alt="${esc(p.title)}"></button>` : ''}<div><b>${esc([c.city, k === 'IND' && map.stateOf(c) !== c.city && map.stateOf(c)].filter(Boolean).join(', ') || land(c))}</b> <span>${nice(when(c))}${came(c) ? (took(c) === null ? '' : `, after ${plural(took(c), 'day')}`) : c.arrived ? `, arrived after ${plural(took(c), 'day')}` : ', still travelling'}${c.code ? `, ${esc(c.code)}` : ''}</span>${c.note ? `<p>${esc(c.note)}</p>` : ''}${can() && book.has(c.id) && openAddr.has(c.id) ? `<p class="addr">${esc(book.get(c.id))}</p>` : ''}<div class="acts"><button data-do="fly">Watch it fly</button>${can() ? `<button data-do="edit">Edit</button>${c.arrived || came(c) ? '' : '<button data-do="arrive">It arrived today</button>'}` : ''}${can() && book.has(c.id) ? `<button data-do="addr">${openAddr.has(c.id) ? 'Hide' : 'Show'} address</button>` : ''}</div></div></li>`; };
  $('sBody').innerHTML = `<dl class="sums">${facts.map(([v, t]) => `<div><dd>${esc(v)}</dd><dt>${esc(t)}</dt></div>`).join('')}</dl><div class="cols">${!one ? bars('Countries', tally(c => c.country, id => info.get(id)?.name || id), true) : (k === 'IND' ? bars('States', tally(c => map.stateOf(c))) : '') + bars('Cities and towns', tally(c => c.city))}${bars(w.month, d3.rollups(l, x => x.length, c => when(c).slice(0, 7)).sort((a, b) => a[0] < b[0] ? -1 : 1).map(([m, n]) => [m, day(m + '-01').toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }), n]))}</div>${one ? `<h3>${plural(l.length, 'postcard')}, newest first</h3><ul id="cards">${l.map(row).join('')}</ul>` : ''}`;
}
$('sOpen').onclick = () => { sumOpen = !sumOpen; summary(); };
$('sAll').onclick = () => { closePop(); leave(); choose('world'); };
$('focusS').onclick = () => { sumOpen = true; summary(); $('sum').scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth' }); };
function facts() {
  const rows = [], done = all.filter(c => took(c) !== null), t = took, home = way === 'in' ? 'from' : 'to';
  if (all.length) { const c = all.reduce((a, b) => km(b) > km(a) ? b : a); rows.push([`${num(km(c))} km`, `${WAY[way].rec} ${place(c)}`]); rows.push([`${(all.reduce((s, c) => s + km(c), 0) / 40075).toFixed(1)} times`, 'Around the Earth, adding every trip together']); }
  if (done.length) { const c = done.reduce((a, b) => t(b) < t(a) ? b : a); rows.push([plural(t(c), 'day'), `Fastest arrival, ${home} ${place(c)}`]); rows.push([plural(Math.round(done.reduce((s, c) => s + t(c), 0) / done.length), 'day'), `Average time to arrive, counting ${plural(done.length, 'postcard')}`]); }
  $('rec').innerHTML = rows.map(([a, b]) => `<p><b>${esc(a)}</b>${esc(b)}</p>`).join('') || '<p>Records appear here after the first postcard.</p>';
  const n = Object.keys(CONT).map(k => [k, all.filter(c => info.get(c.country)?.cont === k).length]), top = Math.max(1, ...n.map(x => x[1]));
  $('key').innerHTML = n.map(([k, v]) => `<button data-c="${k}"><i style="background:linear-gradient(90deg,${[1, 4, 16].map(x => d3.interpolateRgb('#fff8ea', CONT[k])(strength(x))).join()})"></i>${k} <b>${v}</b></button>`).join('');
  $('conts').innerHTML = n.map(([k, v]) => `<div><span>${k}</span><span><i style="display:block;width:${v / top * 100}%;background:${CONT[k]}"></i></span><b>${v}</b></div>`).join('');
}
const now = { nCards: 0, nLands: 0, nKm: 0 }, going = {};
function count(id, to) {
  cancelAnimationFrame(going[id]); const from = now[id], t0 = performance.now(), ms = calm.matches ? 1 : 900;
  const step = t => { const p = Math.min(1, Math.max(0, (t - t0) / ms)); now[id] = from + (to - from) * (1 - (1 - p) ** 3); $(id).textContent = num(now[id]); if (p < 1) going[id] = requestAnimationFrame(step); };
  going[id] = requestAnimationFrame(step);
}
function totals(list) { const n = new Set(list.map(c => c.country)).size; $('tCards').textContent = list.length === 1 ? 'postcard' : 'postcards'; $('tLands').textContent = n === 1 ? 'country' : 'countries'; count('nCards', list.length); count('nLands', n); count('nKm', list.reduce((s, c) => s + km(c), 0)); }
function scrubTo(n, text) { $('scrub').max = all.length; $('scrub').value = n; $('when').textContent = text || (n >= all.length ? 'All postcards' : n ? `Up to ${nice(when(order()[n - 1]))}` : 'Before the first postcard'); }

function changed(list) { every = list.filter(good); refresh(); }
// Open the other page. Its postcards fly in, just as when the site opens.
function setWay(w) {
  if (w === way) return; stop(); closePop(); leave(); way = w; started = false; map.inward = w === 'in'; map.reset(); refresh();
}
const goWay = w => { if (location.hash !== WAY[w].hash) location.hash = WAY[w].hash; readWay(); };
function wayText() {
  homeText(); $('wayLine').textContent = atHome() ? 'Postcards sent and received by' : WAY[way].line; document.body.dataset.way = way;
  for (const e of document.querySelectorAll('#ways a')) { const on = e.dataset.way === way; on ? e.setAttribute('aria-current', 'page') : e.removeAttribute('aria-current'); e.querySelector('b').textContent = num(every.filter(c => wayOf(c) === e.dataset.way).length); }
}
// The site opens on Home, which leads to the two pages. The map waits, so its postcards fly in when a page is opened.
const atHome = () => !location.hash || location.hash === '#home';
let waiting = true;
function readWay() {
  const home = atHome(), w = Object.keys(WAY).find(w => WAY[w].hash === location.hash); document.body.classList.toggle('home', home);
  if (home) { waiting = true; stop(); closePop(); leave(); wayText(); scrollTo(0, 0); return; }
  if (!w) return; const first = waiting; waiting = false;
  if (w !== way) setWay(w); else if (first) { started = false; map.reset(); refresh(); }
  if (first) { scrollTo(0, 0); requestAnimationFrame(() => requestAnimationFrame(() => { if (!launch && !atHome()) map.reset(); })); }   // the map had no size while Home was open
}
function homeText() {
  for (const d of document.querySelectorAll('.door')) {
    const w = d.dataset.door, l = every.filter(c => wayOf(c) === w), at = l.reduce((a, c) => !a || when(c) >= when(a) ? c : a, null), n = new Set(l.map(c => c.country)).size, in_ = w === 'in';
    if (l.length) d.querySelector('.many').textContent = `${plural(l.length, 'postcard')} ${in_ ? 'from' : 'to'} ${n === 1 ? '1 country' : `${num(n)} countries`}`;
    d.querySelector('.last').textContent = at ? `Latest: ${place(at)}, ${nice(when(at))}` : every.length ? (in_ ? 'No postcards received yet' : 'No postcards sent yet') : '';
    const f = pics.filter(p => wayOf(p) === w).slice(0, 3).reverse(), key = f.map(p => p.id).join(), fan = d.querySelector('.fan'); if (fan.dataset.key !== key) { fan.dataset.key = key; fan.innerHTML = f.map(p => `<img src="${esc(p.url)}" alt="">`).join(''); }
  }
}
for (const i of document.querySelectorAll('.trip2 i')) i.innerHTML = CARD;
document.body.classList.toggle('home', atHome());
addEventListener('hashchange', () => { if (map) readWay(); });
function refresh() {
  all = every.filter(c => wayOf(c) === way); wayText(); map.setPictures(pics.filter(p => wayOf(p) === way)); stop(); closePop();
  const wait = new Set(launch ? [launch] : []);
  map.setCards(all.map(c => ({ id: c.id, country: c.country, name: c.city || land(c), lon: c.lon, lat: c.lat, arrived: !!c.arrived, sent: when(c) })), wait);
  map.only(new Set(all.map(c => c.id).filter(id => id !== launch)));
  if (map.focus) { const f = map.focus; if (all.some(c => c.country === f || (f === 'Europe' && isEuro(c.country))) && !launch) focusBar(); else leave(); }
  $('status').textContent = way === 'in' ? 'No postcards received yet.' : ''; $('status').hidden = way !== 'in' || all.length > 0; summary(); show.redrawGallery?.(); show.onChange?.(); facts(); totals(all); scrubTo(all.length);
  if (!started) {
    started = true;
    if (!calm.matches) order().forEach((c, i, a) => map.fly(c.id, { quick: true, delay: 1300 + i * Math.min(220, 3500 / a.length) }));
  }
}

// ---- playing the journey
function label() { $('play').textContent = playing === 'on' ? 'Pause' : playing ? 'Carry on' : 'Play the journey'; }
function stop() { run++; playing = false; map.paused = false; label(); }
async function play() {
  leave();
  const me = ++run, l = order(); if (!l.length) return; playing = 'on'; label(); closePop();
  let i = +$('scrub').value; if (i >= l.length) i = 0;
  for (; i < l.length; i++) {
    map.only(new Set(l.slice(0, i).map(c => c.id))); totals(l.slice(0, i));
    scrubTo(i, `${nice(when(l[i]))}: ${place(l[i])}`);
    if (!await map.fly(l[i].id, { chase: true }) || me !== run) return;
    totals(l.slice(0, i + 1)); scrubTo(i + 1, `${nice(when(l[i]))}: ${place(l[i])}`);
    await new Promise(r => setTimeout(r, 650 / $('speed').value)); while (playing === 'held' && me === run) await new Promise(r => setTimeout(r, 100)); if (me !== run) return;
  }
  stop(); map.reset(); scrubTo(l.length);
}
$('play').onclick = () => { if (playing === 'on') { playing = 'held'; map.paused = true; label(); } else if (playing) { playing = 'on'; map.paused = false; label(); } else play(); };
$('speed').onchange = e => { map.speed = +e.target.value; };
$('scrub').oninput = e => { const n = +e.target.value, l = order().slice(0, n); stop(); closePop(); leave(); map.only(new Set(l.map(c => c.id))); totals(l); scrubTo(n); };
$('zin').onclick = () => map.zoom(1.6); $('zout').onclick = () => map.zoom(1 / 1.6); $('zall').onclick = () => { closePop(); map.focus ? leave() : map.reset(); };
$('mode').onclick = e => { closePop(); leave(); const on = e.currentTarget.getAttribute('aria-pressed') !== 'true'; e.currentTarget.setAttribute('aria-pressed', on); e.currentTarget.textContent = on ? 'Show flat map' : 'Show globe'; map.setMode(on ? 'globe' : 'flat'); };

function showStage() { $('stage').scrollIntoView({ block: 'center', behavior: calm.matches ? 'auto' : 'smooth' }); }
async function watch(id) {
  stop(); closePop(); leave(); showStage(); map.only(new Set(all.map(c => c.id))); totals(all); scrubTo(all.length);
  const me = run; if (await map.fly(id, { chase: true }) && me === run) pick([id]);
}
// ---- opening Europe or a country
const inFocus = f => all.filter(c => f === 'Europe' ? isEuro(c.country) : c.country === f);
const up = () => isEuro(map.focus) ? 'Europe' : null;
function openPlace(id) { stop(); closePop(); map.only(new Set(all.map(c => c.id))); totals(all); scrubTo(all.length); map.open(id); focusFact = GOA_FACTS[factAt++ % GOA_FACTS.length]; focusBar(); }
function leave() { choose('world'); if (map.focus) map.open(null); $('focus').hidden = $('chips').hidden = true; }
let focusFact = '';
function focusBar() {
  choose(map.focus); const f = map.focus, l = inFocus(f), tally = f === 'IND' ? d3.rollups(l, x => x.length, c => map.stateOf(c)).filter(x => x[0]).map(([k, n]) => [k, k, n]) : map.groups().map(p => [p.key, p.name, p.n]);
  const what = f === 'IND' ? plural(tally.length, 'state') : f === 'Europe' ? (tally.length === 1 ? '1 country' : `${tally.length} countries`) : tally.length === 1 ? '1 place' : `${tally.length} places`;
  $('focusT').textContent = f === 'Europe' ? 'Europe' : info.get(f).name; $('focusN').textContent = `${plural(l.length, 'postcard')}, ${what}${f === 'Europe' ? ', without Russia' : ''}`; $('focusF').textContent = focusFact;
  $('back').textContent = up() ? 'Back to Europe' : 'Back to the world'; $('focus').hidden = false;
  $('chips').hidden = f !== 'IND' && f !== 'Europe'; $('chips').innerHTML = tally.sort((a, b) => b[2] - a[2]).map(([k, name, n]) => `<button data-k="${esc(k)}">${esc(name)} <b>${n}</b></button>`).join('');
}
$('back').onclick = () => { closePop(); const u = up(); u ? openPlace(u) : leave(); };
$('chips').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (map.focus === 'IND') toState(b.dataset.k); else events.group('country', b.dataset.k, inFocus(b.dataset.k).map(c => c.id)); };

// ---- tapping the map
function closePop() { popIds = []; $('pop').hidden = true; map.picked = null; map.name(null); }
function pick(ids, i = 0) {
  const c = all.find(c => c.id === ids[i]); if (!c) return closePop(); popIds = ids; map.picked = c.id; if (!map.focus) choose(c.country); map.name(c.country); map.goTo(c.lon, c.lat);
  $('pop').innerHTML = `<b>${esc(place(c))}</b><p>${c.sample ? 'Sample. ' : ''}${came(c) ? `Reached ${esc(SITE.home.name)} ${nice(when(c))}, ${num(km(c))} km.${took(c) === null ? '' : ` It took ${plural(took(c), 'day')}.`}` : `Sent ${nice(c.sent)}, ${num(km(c))} km. ${c.arrived ? `Arrived in ${plural(took(c), 'day')}.` : 'Still travelling.'}`}</p><div>${ids.length > 1 ? `<button data-next="${(i + 1) % ids.length}">Next (${i + 1} of ${ids.length})</button>` : ''}${can() ? `<button data-edit="${esc(c.id)}">Edit</button>` : ''}<button data-shut>Close</button></div>${picOf(c.id) ? `<button class="thumb" data-pic="${esc(picOf(c.id).id)}" aria-label="See the picture side"><img src="${picOf(c.id).url}" alt="${esc(picOf(c.id).title)}"></button>` : ''}${fact()}`;
  $('pop').hidden = false;
}
$('pop').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.open) { const id = b.dataset.open; events.group('country', id, inFocus(id).map(c => c.id)); } else if (b.dataset.pic) show.openPicture?.(b.dataset.pic); else if (b.dataset.next) pick(popIds, +b.dataset.next); else closePop(); };
const MID = { Asia: [90, 35], Europe: [15, 52], Africa: [20, 3], 'North America': [-100, 45], 'South America': [-60, -18], Oceania: [140, -25] };
$('key').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.c === 'Europe' && inFocus('Europe').length) return openPlace('Europe'); closePop(); leave(); map.goTo(...MID[b.dataset.c]); };
// A box about a whole country or state. Its name is written on the map at the same time.
function tellPlace(id, state) {
  const p = info.get(id), l = inFocus(id).filter(c => !state || map.stateOf(c) === state), n = l.length, towns = d3.rollups(l, x => x.length, c => c.city).filter(x => x[0]).sort((a, b) => b[1] - a[1]).map(([t, k]) => k > 1 ? `${t} (${k})` : t);
  closePop(); map.name(id, state);
  $('pop').innerHTML = `<b>${esc(state || p.name)}</b><p>${n ? `${plural(n, 'postcard')} ${WAY[way].here}${towns.length ? ': ' + esc(towns.slice(0, 6).join(', ')) + (towns.length > 6 ? ' and more' : '') : ''}.` : state ? WAY[way].state : id === SITE.home.country ? WAY[way].home : WAY[way].none}</p><div>${n && !state && map.focus !== id ? `<button data-open="${esc(id)}">Open ${esc(p.name)}</button>` : ''}<button data-shut>Close</button></div>${fact()}`; $('pop').hidden = false;
}
function toState(s) { map.openState(s); tellPlace('IND', s); }
const events = {
  leave: () => { closePop(); leave(); },
  // Europe, India, and any country with several cards open their own map. A single card opens straight away.
  group(kind, key, ids) { if (kind === 'state') toState(key); else if (kind === 'region' || (kind === 'country' && (key === 'IND' || ids.length > 1))) openPlace(key); else pick(ids); },
  land(p, state) {
    if (!p || p.hide) return closePop(); const n = inFocus(p.id).length;
    if (!map.focus && isEuro(p.id) && inFocus('Europe').length) { openPlace('Europe'); return tellPlace(p.id); }
    if (n && map.focus !== p.id) return events.group('country', p.id, inFocus(p.id).map(c => c.id));
    if (state) return inFocus('IND').some(c => map.stateOf(c) === state) ? toState(state) : tellPlace('IND', state);
    tellPlace(p.id); if (!n) map.goTo(p.lon, p.lat);
  },
};

let hush;
function toast(text, undo) { clearTimeout(hush); $('toast').replaceChildren(text); if (undo) { const b = document.createElement('button'); b.textContent = 'Undo'; b.onclick = () => { $('toast').hidden = true; undo(); }; $('toast').append(b); } $('toast').hidden = false; hush = setTimeout(() => { $('toast').hidden = true; }, undo ? 10000 : 3500); }
$('sBody').onclick = async e => {
  const b = e.target.closest('button'); if (!b) return; if (b.dataset.land) { events.group('country', b.dataset.land, all.filter(c => c.country === b.dataset.land).map(c => c.id)); $('sum').scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' }); return; }
  const c = all.find(c => c.id === b.closest('[data-id]')?.dataset.id); if (!c) return;
  if (b.dataset.do === 'pic') show.openPicture?.(picOf(c.id).id); if (b.dataset.do === 'fly') watch(c.id);
};

// ---- start
document.title = $('siteTitle').textContent = SITE.title; for (const e of document.querySelectorAll('.siteHome')) e.textContent = SITE.home.name;
for (const l of document.querySelectorAll('.siteInsta')) { l.textContent = '@' + SITE.instagram; l.href = `https://www.instagram.com/${encodeURIComponent(SITE.instagram)}/`; }
(async () => {
  let world, india;
  try { [world, india] = await Promise.all(['data/world.json', 'data/india.json'].map(u => fetch(u).then(r => { if (!r.ok) throw 0; return r.json(); }))); }
  catch { $('status').textContent = $('homeSay').textContent = 'The map didn’t load. Check your connection and open the page again.'; return; }
  map = createMap(world, india, $('stage'), $('base'), $('over'), events);
  for (const f of map.features) if (!f.properties.hide) info.set(f.properties.id, f.properties);
  $('status').textContent = 'Fetching the postcards…';
  if (location.hash === '#incoming') { way = 'in'; map.inward = true; } if (Object.values(WAY).some(w => w.hash === location.hash)) waiting = false; wayText();
  store = await openStore(changed, msg => { $('status').textContent = $('homeSay').textContent = msg; $('status').hidden = false; }, m => { book = m; if (started) summary(); show.onChange?.(); });
  startGallery(Object.assign(show, { esc, plural, nice, toast, place, dates, when, wayOf, way: () => way, home: goWay, all: () => every, card: id => every.find(c => c.id === id), pictures: l => { pics = l; homeText(); map.setPictures(l.filter(p => wayOf(p) === way)); if (started) summary(); } })).catch(() => {});
  fetch('data/detail.json').then(r => r.json()).then(t => map.refine(t)).catch(() => {});  // nicer coastlines; the map works without them
})();
}
