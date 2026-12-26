// Mail from Goa. Made for @mail_from_goa, https://www.instagram.com/mail_from_goa/ . Free to copy for your own postcards; please keep this credit.
// The gallery: picture sides of postcards that visitors can look through.
async function startGallery(app) {
  const $ = id => document.getElementById(id), { esc } = app;
  const url = p => CARDS + 'pictures/' + encodeURIComponent(p.file);
  let every = [], pics = [], open = null;

  // ---- what visitors see
  const when = p => { const c = app.card(p.card); return c ? `${c.dir === 'in' ? 'Came from' : 'Sent to'} ${app.place(c)}` : ''; };
  // The pictures slide slowly from left to right, round and round. Visitors can also swipe the row, and it waits while they do.
  const belt = $('gBelt'); let at = 0, lap = 0, held = 0, still = false, was = 0, near = false;
  const tile = (p, copy) => `<li${copy ? ' aria-hidden="true"' : ''}><button class="shotcard" data-id="${esc(p.id)}"${copy ? ' tabindex="-1"' : ''} aria-label="${esc(p.title || 'Postcard')}. Open"><img src="${esc(url(p))}" style="aspect-ratio:${+p.w || 3}/${+p.h || 2}" alt=""><span class="cap"><b>${esc(p.title || 'Postcard')}</b></span></button></li>`;
  const split = () => { pics = every.filter(p => app.wayOf(p) === app.way()); };      // each page has its own gallery
  function grid() {
    $('gallery').hidden = !pics.length; $('gIntro').hidden = belt.hidden = !pics.length; $('gStop').hidden = !pics.length || calm.matches;
    const one = pics.map(p => tile(p)).join(''), was = lap ? at / lap : null; $('gList').innerHTML = one; if (!pics.length || $('gallery').offsetParent === null) return;
    lap = $('gList').scrollWidth; if (calm.matches) { lap = 0; return; }
    const more = Math.ceil(belt.clientWidth / lap) + 1; $('gList').innerHTML = one + pics.map(p => tile(p, true)).join('').repeat(more); at = was === null ? lap : was * lap; belt.scrollLeft = at;
  }
  const hold = ms => { held = Math.max(held, performance.now() + ms); };
  for (const ev of ['pointerdown', 'touchmove', 'wheel', 'keydown']) belt.addEventListener(ev, () => hold(2500), { passive: true });
  $('gStop').onclick = () => { still = !still; $('gStop').textContent = still ? 'Play' : 'Pause'; $('gStop').setAttribute('aria-pressed', still); };
  new IntersectionObserver(e => { near = e[e.length - 1].isIntersecting; }).observe(belt); let wide = 0; new ResizeObserver(() => { if (belt.clientWidth !== wide) { wide = belt.clientWidth; lap = 0; grid(); } }).observe(belt);
  function slide(t) {
    const dt = Math.min(60, t - was); was = t; requestAnimationFrame(slide); if (!lap || !near) return;
    const rest = still || t < held || $('view').open || belt.matches(':focus-within:has(:focus-visible)') || (matchMedia('(hover:hover)').matches && belt.matches(':hover'));
    if (rest) { at = belt.scrollLeft; return; }
    at -= dt * .028; if (at <= 0) at += lap; else if (at > lap * 1.5) at -= lap; belt.scrollLeft = at;
  }
  if (!calm.matches) requestAnimationFrame(slide);
  function view(id) {
    const p = pics.find(p => p.id === id); if (!p) return close(); const fresh = open !== id; open = id;
    const img = $('vImg'); if (fresh) { img.removeAttribute('src'); img.width = +p.w || 3; img.height = +p.h || 2; img.src = url(p); img.alt = p.title || 'Postcard'; if (!calm.matches) img.animate([{ transform: 'perspective(900px) rotateY(80deg)', opacity: .2 }, { transform: 'none', opacity: 1 }], { duration: 380, easing: 'cubic-bezier(.2,.9,.3,1)' }); }
    $('vTitle').textContent = p.title || 'Postcard'; $('vWhere').textContent = when(p);
    $('vPrev').hidden = $('vNext').hidden = pics.length < 2; if (!$('view').open) $('view').showModal(); if (fresh) $('view').scrollTop = 0;
  }
  const close = () => { if ($('view').open) $('view').close(); };
  $('view').addEventListener('close', () => { open = null; });
  const step = d => { const i = pics.findIndex(p => p.id === open); view(pics[(i + d + pics.length) % pics.length].id); };
  $('vPrev').onclick = () => step(-1); $('vNext').onclick = () => step(1); $('vClose').onclick = close;
  $('view').onclick = e => { if (e.target === $('view')) close(); };
  $('view').onkeydown = e => { if (/INPUT|TEXTAREA/.test(e.target.tagName) || pics.length < 2) return; if (e.key === 'ArrowLeft') step(-1); if (e.key === 'ArrowRight') step(1); };
  $('gList').onclick = e => { const b = e.target.closest('.shotcard'); if (b) view(b.dataset.id); };

  every = (await openFeed()).pictures.map((p, i) => ({ ...p, id: 'g' + i })).filter(p => p.file).sort((a, b) => b.at - a.at);
  split(); app.pictures(every.map(p => ({ ...p, url: url(p) }))); grid();
  app.redrawGallery = () => { const was = pics; split(); if (was.length !== pics.length || was.some((p, i) => p !== pics[i])) { close(); lap = 0; } grid(); };
  app.openPicture = id => view(id);
}
