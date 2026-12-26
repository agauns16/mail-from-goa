// Mail from Goa. Made for @mail_from_goa, https://www.instagram.com/mail_from_goa/ . Free to copy for your own postcards; please keep this credit.
// The animated map. Two canvases: `base` (sea, land, finished routes and pins)
// is redrawn only when something changes; `over` (planes, clouds, boats) every frame.
const GOA = [SITE.home.lon, SITE.home.lat];            // where the postcards start from, see config.js
// One colour per continent. A country goes from pale to this full colour as more cards reach it.
const CONT = { Asia: '#b35f00', Europe: '#1f5fb8', Africa: '#2f7a35', 'North America': '#7a3fa0', 'South America': '#bf2467', Oceania: '#00798a' };
const strength = n => n ? Math.min(1, .52 + Math.log2(n) * .12) : .22;
const calm = matchMedia('(prefers-reduced-motion: reduce)');

function createMap(world, india, stage, base, over, on) {
  const B = base.getContext('2d'), O = over.getContext('2d');
  const TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ease = t => t < .5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;
  const fc = topojson.feature(world, world.objects.countries);
  const borders = topojson.mesh(world, world.objects.countries, (a, b) => a !== b);
  const byId = new Map(fc.features.map(f => [f.properties.id, f]));

  // Flat map: everything is projected once into a sheet 1000 units wide.
  const proj = d3.geoNaturalEarth1().rotate([-11, 0]).fitWidth(1000, fc);
  const H0 = d3.geoPath(proj).bounds(fc)[1][1];
  const toPath = (g, p) => { const q = new Path2D(); d3.geoPath(p, q)(g); return q; };
  const flatPaths = new Map(fc.features.map(f => [f, toPath(f, proj)]));
  const flatBorders = toPath(borders, proj), flatGrid = toPath(d3.geoGraticule().step([20, 20])(), proj);
  let fine = null;                                    // finer coastlines, for when one country fills the map
  const flatGoa = proj(GOA);
  const states = topojson.feature(india, india.objects.states).features, stateLines = topojson.mesh(india, india.objects.states, (a, b) => a !== b);
  const flatStates = new Map(states.map(f => [f, toPath(f, proj)])), flatStateLines = toPath(stateLines, proj);
  const globe = d3.geoOrthographic().clipAngle(90).precision(.6);
  const grid = d3.geoGraticule().step([20, 20])();

  let W = 0, H = 0, dpr = 1, dirty = true, C = {};
  let mode = 'flat', swap = null;                    // swap: the change between flat map and globe
  const v = { x: 500, y: 200, k: 1 };                // flat camera: centre in sheet units, px per unit
  const g = { lon: 60, lat: 18, r: 1 };              // globe camera
  let tween = null, idleAt = 0, speed = 1, paused = false, follow = null, placing = false, picked = null;
  // The map shows groups, each with one line and one number. What a group is depends on what is open:
  // the world (one per country, all of Europe as one), Europe (one per country) or a country (one per city).
  let focus = null, groups = [], focusK = 0;
  let cards = [], fills = new Map(), flights = [], bursts = [], open = 0;
  let onScreen = true, last = 0, clock = 0;

  const colours = () => {
    const s = getComputedStyle(document.documentElement), probe = document.createElement('i');
    stage.append(probe);
    for (const n of ['sea', 'deep', 'land', 'edge', 'one', 'red']) { probe.style.color = `var(--${n})`; C[n] = getComputedStyle(probe).color; }
    probe.remove(); C.font = s.getPropertyValue('--b'); C.head = s.getPropertyValue('--h'); dirty = true;
  };

  // ---- cameras
  const fit = () => W / 1000;
  const homeK = () => clamp(H * .96 / H0, fit(), fit() * 1.8);
  const home = () => { const k = homeK(); return { x: k > fit() * 1.05 ? proj([48, 0])[0] : 500, y: H0 / 2, k }; };
  function hold() {
    v.k = clamp(v.k, Math.min(fit(), H * .96 / H0), fit() * (focus ? 60 : 14));
    const hx = W / 2 / v.k, hy = H / 2 / v.k;
    v.x = hx * 2 >= 1000 && !focus ? 500 : focus ? clamp(v.x, 0, 1000) : clamp(v.x, hx, 1000 - hx);
    v.y = hy * 2 >= H0 && !focus ? H0 / 2 : clamp(v.y, hy - H * (focus ? .75 : .42) / v.k, H0 - hy + 60 / v.k);
    g.lat = clamp(g.lat, -75, 80); g.r = clamp(g.r, .8, focus ? 16 : 7);
    over.style.touchAction = placing || (mode === 'flat' ? v.k > homeK() * 1.15 : g.r > 1.15) ? 'none' : 'pan-y';
    dirty = true;
  }
  const move = (obj, to, ms = 900) => { tween = { obj, from: { ...obj }, to, t: 0, ms: calm.matches ? 1 : ms }; };
  function resize() {
    if (!stage.clientWidth) return;                    // hidden while the photo page is open
    const first = !W, k = v.k / homeK();
    W = stage.clientWidth; H = stage.clientHeight; dpr = Math.min(devicePixelRatio || 1, 2);
    for (const c of [base, over]) { c.width = W * dpr; c.height = H * dpr; }
    if (first) Object.assign(v, home()); else if (isFinite(k)) v.k = homeK() * k;
    hold();
  }

  // ---- positions
  const R = () => Math.min(W, H) * .44 * g.r;
  function onGlobe(lon, lat, lift = 1) {
    const a = (lon - g.lon) * TAU / 360, b = lat * TAU / 360, p = g.lat * TAU / 360, r = R() * lift;
    const x = Math.cos(b) * Math.sin(a), y = Math.cos(p) * Math.sin(b) - Math.sin(p) * Math.cos(b) * Math.cos(a);
    const z = Math.sin(p) * Math.sin(b) + Math.cos(p) * Math.cos(b) * Math.cos(a);
    return [W / 2 + x * r, H / 2 - y * r, z > 0 || Math.hypot(x, y) * lift > 1];
  }
  const sheet = (x, y) => [(x - v.x) * v.k + W / 2, (y - v.y) * v.k + H / 2, true];
  const spot = (lon, lat) => mode === 'flat' ? sheet(...proj([lon, lat])) : onGlobe(lon, lat);
  let inward = false;                                 // the Incoming page: everything travels from the country to Goa
  function along(c, t) {                              // a point on a postcard's route
    if (inward) t = 1 - t;
    if (mode === 'globe') { const [a, b] = c.way(t); return onGlobe(a, b, 1 + Math.sin(Math.PI * t) * .28 * c.arc / Math.PI); }
    const u = 1 - t, [ax, ay] = flatGoa, [bx, by] = c.to, [mx, my] = c.mid;
    return sheet(u * u * ax + 2 * u * t * mx + t * t * bx, u * u * ay + 2 * u * t * my + t * t * by);
  }
  function route(ctx, c, t0, t1) {
    const n = Math.max(2, Math.ceil(44 * (t1 - t0))); let pen = false; ctx.beginPath();
    for (let i = 0; i <= n; i++) { const [x, y, ok] = along(c, t0 + (t1 - t0) * i / n); if (ok) pen ? ctx.lineTo(x, y) : ctx.moveTo(x, y); pen = ok; }
  }

  // ---- things drawn
  // Real picture sides from the gallery, kept small so many can fly at once.
  let pictures = { own: new Map(), pool: [] };
  function pictureOf(c) {
    const l = c.cards || [c]; for (const x of l) if (pictures.own.has(x.id)) return pictures.own.get(x.id);
    const s = String(c.key || c.id); let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return pictures.pool[h % pictures.pool.length];
  }
  function setPictures(list) {
    const next = { own: new Map(), pool: [] }; pictures = next;
    for (const p of list.slice(0, 80)) { const img = new Image(); img.onload = () => { const w = 144, h = 96, c = document.createElement('canvas'); c.width = w; c.height = h; const k = Math.max(w / img.width, h / img.height), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, (w - img.width * k) / 2, (h - img.height * k) / 2, img.width * k, img.height * k); next.pool.push(c); if (p.card) next.own.set(p.card, c); }; img.src = p.url; }
  }
  // A little postcard in the air: it flutters, showing its picture side and its written side.
  function plane(ctx, c, t, size) {
    const [x, y, ok] = along(c, t); if (!ok) return;
    const [x2, y2] = along(c, Math.min(1, t + .012)), [x1, y1] = along(c, Math.max(0, t - .012));
    const up = Math.sin(Math.PI * t), s = size * (1 + .6 * up), turn = calm.matches ? 1 : Math.cos(t * Math.PI * 6), dir = Math.atan2(y2 - y1, x2 - x1);
    const tilt = (Math.cos(dir) < 0 ? Math.PI + dir : dir) * .55 + Math.sin(t * 21) * .13;
    for (const shadow of [1, 0]) {
      ctx.save(); ctx.translate(x + shadow * 5 * up, y + shadow * (4 + 16 * up)); ctx.rotate(tilt); ctx.scale(s, s * Math.max(.14, Math.abs(turn)));
      if (shadow) { ctx.fillStyle = 'rgba(40,8,0,.28)'; ctx.fillRect(-14, -10, 28, 20); }
      else {
        ctx.fillStyle = '#fffdf6'; ctx.strokeStyle = '#32130c'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.roundRect(-14, -10, 28, 20, 1.5); ctx.fill(); ctx.stroke();
        if (turn > 0) {                               // written side: address lines, stamp
          ctx.fillStyle = c.hue; ctx.fillRect(6, -7.5, 5.5, 6.5); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(0, 8); for (const l of [-5, -2, 1, 4]) { ctx.moveTo(-11.5, l); ctx.lineTo(-3, l); } for (const l of [2, 5]) { ctx.moveTo(3, l); ctx.lineTo(11.5, l); } ctx.stroke();
        } else if (pictureOf(c)) { ctx.drawImage(pictureOf(c), -12, -8, 24, 16);
        } else {                                      // picture side: sun, sea, palm
          ctx.fillStyle = c.hue; ctx.fillRect(-12, -8, 24, 16); ctx.fillStyle = C.one; ctx.beginPath(); ctx.arc(-4, 1, 4.5, Math.PI, 0); ctx.fill(); ctx.fillStyle = '#fffdf6'; ctx.fillRect(-12, 1, 24, 1.4); ctx.fillRect(-9, 4.4, 9, 1.2);
          ctx.strokeStyle = '#fffdf6'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(6, 8); ctx.quadraticCurveTo(5, 0, 8, -4); ctx.moveTo(3, -3); ctx.quadraticCurveTo(5, -7, 8, -4); ctx.quadraticCurveTo(10, -8, 12, -4); ctx.stroke();
        }
      }
      ctx.restore();
    }
  }
  function trail(ctx, w = 1) { ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(255,248,234,.75)'; ctx.lineWidth = 3.4 * w; ctx.stroke(); ctx.strokeStyle = '#32130c'; ctx.lineWidth = 1.3 * w; ctx.stroke(); }
  function arrow(ctx, p) {                            // one route with a head that stops just short of the number
    const [ex, ey, ok] = along(p, 1), room = 19 + Math.min(7, Math.log2(p.cards.length) * 1.5); let t = 1; if (ok) while (t > .5) { const [x, y] = along(p, t); if (Math.hypot(x - ex, y - ey) >= room) break; t -= .004; }
    route(ctx, p, 0, t - .012); trail(ctx, 1.15); const [x, y, seen] = along(p, t), [bx, by] = along(p, t - .03); if (!seen) return;
    ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(y - by, x - bx)); ctx.beginPath(); ctx.moveTo(1, 0); ctx.lineTo(-12, -6.5); ctx.lineTo(-9, 0); ctx.lineTo(-12, 6.5); ctx.closePath(); ctx.lineJoin = 'round'; ctx.strokeStyle = '#fff8ea'; ctx.lineWidth = 3.4; ctx.stroke(); ctx.fillStyle = '#32130c'; ctx.fill(); ctx.restore();
  }
  function medal(ctx, x, y, n, hue, hot) {            // how many cards a country has, in a Kaavi flower
    const r = 9.5 + Math.min(7, Math.log2(n) * 1.5), k = 12; ctx.fillStyle = hot ? C.one : '#fffdf6'; ctx.strokeStyle = hue; ctx.lineWidth = 1.6;
    ctx.beginPath(); for (let i = 0; i < k; i++) { const a = i / k * TAU, b = (i + 1) / k * TAU, h = (a + b) / 2, R2 = r + 5; if (!i) ctx.moveTo(x + r * Math.cos(a), y + r * Math.sin(a)); ctx.quadraticCurveTo(x + R2 * Math.cos(h), y + R2 * Math.sin(h), x + r * Math.cos(b), y + r * Math.sin(b)); } ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#32130c'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `700 ${n > 99 ? 11 : 13}px ${C.font}`; ctx.fillText(n, x, y + 1);
  }
  function pin(ctx, x, y, s, n, hot) {
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(-3, -6, -8, -9, -8, -15); ctx.arc(0, -15, 8, Math.PI, 0); ctx.bezierCurveTo(8, -9, 3, -6, 0, 0);
    ctx.fillStyle = hot ? '#32130c' : C.red; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.8; ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (n > 1) { ctx.font = `700 11px ${C.font}`; ctx.fillText(n, 0, -14.2); }
    else { ctx.fillRect(-4, -18, 8, 5.6); ctx.strokeStyle = ctx.fillStyle === '#ffffff' && !hot ? C.red : '#32130c'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-4, -18); ctx.lineTo(0, -14.8); ctx.lineTo(4, -18); ctx.stroke(); }
    ctx.restore();
  }
  function label(ctx, txt, x, y, font) {
    ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.lineJoin = 'round';
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(255,255,255,.92)'; ctx.strokeText(txt, x, y); ctx.fillStyle = '#32130c'; ctx.fillText(txt, x, y);
  }
  const hueOf = f => CONT[f?.properties.cont] || '#8a6a5a', tones = new Map();
  function shade(f, n, s = strength(n)) { const k = hueOf(f) + s + C.land; if (!tones.has(k)) tones.set(k, d3.interpolateRgb(C.land, hueOf(f))(s)); return tones.get(k); }

  function drawBase() {
    B.setTransform(dpr, 0, 0, dpr, 0, 0); B.clearRect(0, 0, W, H); B.save(); veil(B);
    let q, lw, edge;
    if (mode === 'flat') {
      const s = v.k * dpr; lw = 1 / v.k; q = f => (focus && fine?.paths.get(f.properties.id)) || flatPaths.get(f);
      if (open < 1) { const [x, y] = sheet(...flatGoa); B.beginPath(); B.arc(x, y, ease(open) * Math.hypot(W, H) * 1.1, 0, TAU); B.clip(); }
      B.save(); B.transform(v.k, 0, 0, v.k, W / 2 - v.x * v.k, H / 2 - v.y * v.k);
      B.strokeStyle = 'rgba(255,255,255,.13)'; B.lineWidth = lw; B.stroke(flatGrid); edge = focus && fine ? fine.borders : flatBorders;
    } else {
      const r = R(); globe.scale(r).translate([W / 2, H / 2]).rotate([-g.lon, -g.lat]); lw = 1;
      // A light sky, a soft shadow below and a bright rim, so the globe is what you look at.
      const glow = B.createRadialGradient(W / 2, H / 2, r * .9, W / 2, H / 2, r * 1.42);
      glow.addColorStop(0, 'rgba(255,255,255,1)'); glow.addColorStop(.35, 'rgba(255,255,255,.75)'); glow.addColorStop(1, 'rgba(255,255,255,0)');
      B.fillStyle = glow; B.beginPath(); B.arc(W / 2, H / 2, r * 1.42, 0, TAU); B.fill();
      const low = B.createRadialGradient(W / 2, H / 2 + r * .07, r * .93, W / 2, H / 2 + r * .07, r * 1.1); low.addColorStop(0, 'rgba(80,25,8,.6)'); low.addColorStop(1, 'rgba(80,25,8,0)'); B.fillStyle = low; B.beginPath(); B.arc(W / 2, H / 2 + r * .07, r * 1.1, 0, TAU); B.fill();
      B.fillStyle = '#fffaf0'; B.beginPath(); B.arc(W / 2, H / 2, r + 5, 0, TAU); B.fill();
      B.fillStyle = C.sea; B.beginPath(); B.arc(W / 2, H / 2, r, 0, TAU); B.fill();
      B.strokeStyle = 'rgba(255,255,255,.14)'; B.lineWidth = 1; B.stroke(toPath(grid, globe));
      const made = new Map(); q = f => made.get(f) || (made.set(f, toPath(f, globe)), made.get(f));
      edge = toPath(borders, globe); B.save();
    }
    if (mode === 'globe') for (const hue of new Set(fc.features.map(hueOf))) {
      const l = fc.features.filter(f => !fills.has(f.properties.id) && hueOf(f) === hue); if (!l.length) continue;
      B.fillStyle = shade(l[0], 0); B.fill(toPath({ type: 'FeatureCollection', features: l }, globe));
    } else for (const f of fc.features) { B.fillStyle = inside(f.properties.id) ? shade(f, 0) : shade(f, 0, .08); B.fill(q(f)); }
    for (const [id, a] of fills) {
      const f = byId.get(id); if (!f) continue; if (!inside(id)) { B.fillStyle = shade(f, 0, .08); B.fill(q(f)); continue; }
      B.fillStyle = shade(f, a.was || 0);
      if (a.p < 1) {                                  // colour spreads out from where the card landed
        B.fill(q(f)); B.save(); B.clip(q(f)); B.beginPath();
        const [x, y] = mode === 'flat' ? proj(a.at) : onGlobe(...a.at), far = mode === 'flat' ? 260 : R() * 1.4;
        B.arc(x, y, a.p ** 2 * far, 0, TAU); B.fillStyle = shade(f, a.n); B.fill(); B.restore();
      } else { B.fillStyle = shade(f, a.n); B.fill(q(f)); }
    }
    if (focus === 'IND') {                            // states, coloured by how many cards each has had
      const n = d3.rollup(cards.filter(c => c.state === 'done' && c.region), l => l.length, c => c.region), f = byId.get('IND'), flat = mode === 'flat';
      B.save(); B.clip(q(f)); B.fillStyle = shade(f, 0, .36); B.fill(q(f));
      for (const s of states) if (n.has(s.properties.name)) { B.fillStyle = shade(f, 0, Math.min(1, .72 + Math.log2(n.get(s.properties.name)) * .1)); B.fill(flat ? flatStates.get(s) : toPath(s, globe)); }
      B.strokeStyle = 'rgba(255,248,234,.85)'; B.lineWidth = lw * 1.1; B.stroke(flat ? flatStateLines : toPath(stateLines, globe)); B.restore();
    }
    B.strokeStyle = C.edge; B.lineWidth = lw * .8; B.stroke(edge);
    for (const id of new Set([focus, named?.id])) if (byId.has(id)) { B.strokeStyle = '#32130c'; B.lineWidth = lw * 1.5; B.stroke(q(byId.get(id))); }
    B.restore();
    if (mode === 'globe') { const r = R(), s = B.createRadialGradient(W / 2 - r * .4, H / 2 - r * .4, r * .2, W / 2, H / 2, r); s.addColorStop(0, 'rgba(255,255,255,.12)'); s.addColorStop(.6, 'rgba(40,8,0,0)'); s.addColorStop(1, 'rgba(40,8,0,.4)'); B.fillStyle = s; B.beginPath(); B.arc(W / 2, H / 2, r, 0, TAU); B.fill(); }
    B.globalAlpha *= .7;
    if (lined()) for (const p of lines) if (count(p) && p.arc > .004) focus ? (route(B, p, 0, 1), trail(B, .9)) : arrow(B, p);
    B.restore();
  }
  function veil(ctx) {                                // shrink and fade while switching flat <-> globe
    if (!swap) return; const p = swap.t < .5 ? 1 - swap.t * 2 : swap.t * 2 - 1, s = .55 + .45 * ease(p);
    ctx.globalAlpha = p; ctx.translate(W / 2 * (1 - s), H / 2 * (1 - s)); ctx.scale(s, s);
  }

  // Sea life: boats sail back and forth, waves bob, clouds drift.
  const boats = [[[62, 12], [50, -8], 34], [[-30, 5], [-22, 38], 42], [[-150, 30], [-128, 8], 38], [[88, -8], [100, -34], 46], [[-15, -20], [5, -40], 40], [[-100, -15], [-85, -45], 44], [[150, 22], [168, 40], 40]];
  const waves = [[66, 6], [80, -14], [70, -32], [92, -42], [-25, -12], [-40, 28], [-20, -46], [-52, 44], [-120, -22], [-140, 14], [-110, 2], [-150, -42], [-135, 42], [160, 10], [155, 34], [-160, 52], [2, -24], [36, -46], [125, -46], [-95, -52], [-35, -30], [-5, 62], [-160, 18], [58, -18]];
  // Kaavi rosettes, slowly turning on the open sea.
  const rosette = document.createElement('canvas'); rosette.width = rosette.height = 320;
  const art = new Image(); art.onload = () => { const c = rosette.getContext('2d'); c.drawImage(art, 0, 0, 320, 320); c.globalCompositeOperation = 'source-in'; c.fillStyle = '#fff4e2'; c.fillRect(0, 0, 320, 320); }; art.src = 'art/rosette.svg';
  const roses = [[82, -33, 105], [-25, 32, 66], [-128, -20, 120], [-14, -28, 74], [172, 28, 80]];
  const stars = Array.from({ length: 90 }, (_, i) => [(i * .618) % 1, (i * .377 + (i % 7) * .09) % 1, .6 + (i % 5) * .3]);

  function scenery() {
    const T = clock / 1000;
    if (mode === 'globe') {
      O.fillStyle = '#c9822f'; const r = R() * 1.1;
      for (const [a, b, s] of stars) { const x = a * W, y = b * H; if (Math.hypot(x - W / 2, y - H / 2) < r) continue; O.globalAlpha = .35 + .5 * Math.abs(Math.sin(T * s + a * 20)); O.beginPath(); O.arc(x, y, s * .8, 0, TAU); O.fill(); }
      O.globalAlpha = 1;
    }
    if (mode === 'flat') for (const [a, b, d] of roses) { const [x, y] = spot(a, b), s = d * v.k * .8; O.save(); O.globalAlpha *= .5; O.translate(x, y); O.rotate(T * .05); O.drawImage(rosette, -s / 2, -s / 2, s, s); O.restore(); }
    O.strokeStyle = 'rgba(255,244,226,.8)'; O.lineWidth = 1.7; O.lineCap = 'round';
    waves.forEach(([a, b], i) => { const [x, y, ok] = spot(a, b); if (!ok) return; const s = Math.sin(T * 1.3 + i), yy = y + s * 2.5; O.globalAlpha = .4 + .35 * s; O.beginPath(); O.moveTo(x - 9, yy); O.quadraticCurveTo(x - 4.5, yy - 5, x, yy); O.quadraticCurveTo(x + 4.5, yy - 5, x + 9, yy); O.stroke(); });
    O.globalAlpha = 1;
    boats.forEach(([a, b, secs], i) => {
      const ph = (T / secs + i * .31) % 2, back = ph > 1, t = back ? 2 - ph : ph, [x, y, ok] = spot(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t); if (!ok) return;
      const [x0] = spot(...a), [x1] = spot(...b), dir = (x1 > x0) !== back ? 1 : -1;
      O.save(); O.translate(x, y); O.scale(dir * .9, .9); O.rotate(Math.sin(T * 1.7 + i) * .09);
      O.fillStyle = C.one; O.beginPath(); O.moveTo(-9, 2); O.lineTo(10, 2); O.quadraticCurveTo(7, 8, 3, 8); O.lineTo(-5, 8); O.fill();
      O.fillStyle = '#fff'; O.beginPath(); O.moveTo(0, -13); O.quadraticCurveTo(9, -6, 8, 0); O.lineTo(0, 0); O.moveTo(-1.5, -10); O.lineTo(-1.5, 0); O.lineTo(-8, 0); O.fill(); O.restore();
    });
  }
  const euro = id => id !== 'RUS' && byId.get(id)?.properties.cont === 'Europe';   // Russia is so large that it has a number of its own
  const inside = id => !focus || (focus === 'Europe' ? euro(id) : id === focus);
  // India opens with one number per state. Its cities and their names come once you zoom in.
  let close = false, named = null;                    // named: the country or state that was tapped, written on the map
  const zoomed = () => focus === 'IND' && (mode === 'flat' ? v.k : g.r) > focusK * 1.6;
  const lined = () => !focus || focus === 'IND';        // opened maps stay clear of lines, except India around Goa
  const count = p => p.cards.reduce((n, c) => n + (c.state === 'done'), 0);
  // Every group gets its number, nudged apart where places are close together, with a short stalk back to the place.
  function marks() {
    const l = [], block = [], [gx, gy, gok] = spot(...GOA); if (gok) block.push([gx, gy, 9], [gx, gy + 18, 15]);
    for (const p of groups) { p.pos = null; const n = count(p); if (!n) continue; const [x, y, ok] = spot(...p.at); if (ok) l.push({ p, n, x, y, ax: x, ay: y, r: 13 + Math.min(7, Math.log2(n) * 1.5) }); }
    const push = (a, x, y, d, half) => { let dx = a.x - x, dy = a.y - y, h = Math.hypot(dx, dy); if (h >= d) return 0; if (h < .01) { dx = -1; dy = -.6; h = 1.17; } const m = (d - h) * half; a.x += dx / h * m; a.y += dy / h * m; return [dx / h * m, dy / h * m]; };
    for (let i = 0; i < 14; i++) {
      for (let a = 0; a < l.length; a++) { for (let b = a + 1; b < l.length; b++) { const o = push(l[a], l[b].x, l[b].y, l[a].r + l[b].r + 2, .5); if (o) { l[b].x -= o[0]; l[b].y -= o[1]; } } for (const [x, y, r] of block) push(l[a], x, y, l[a].r + r + 2, 1); }
    }
    for (const o of l) if (Math.hypot(o.x - o.ax, o.y - o.ay) > 7) { O.strokeStyle = '#32130c'; O.lineWidth = 1.4; O.beginPath(); O.moveTo(o.ax, o.ay); O.lineTo(o.x, o.y); O.stroke(); O.fillStyle = '#32130c'; O.beginPath(); O.arc(o.ax, o.ay, 2.6, 0, TAU); O.fill(); }
    for (const o of l) { o.p.pos = [o.x, o.y, o.r]; medal(O, o.x, o.y, o.n, o.p.hue, o.p.cards.some(c => c.id === picked)); }
    const boxes = l.map(o => [o.x - o.r, o.y - o.r, o.x + o.r, o.y + o.r]); O.font = `700 13px ${C.font}`;
    if (named) {
      const [x, y, ok] = spot(...named.at); O.font = `400 21px ${C.head}`; const w = O.measureText(named.text).width / 2 + 4, on = l.find(o => Math.hypot(o.ax - x, o.ay - y) < 3), [cx, cy, r] = on ? [on.x, on.y, on.r] : [x, y, -8];
      if (ok) { const spots = [[cx, cy + r + 3], [cx, cy - r - 25], [cx + Math.max(r, 0) + w + 4, cy - 10], [cx - Math.max(r, 0) - w - 4, cy - 10]], box = ([x, y]) => [x - w, y, x + w, y + 21], free = s => { const b = box(s); return b[0] > 2 && b[2] < W - 2 && !boxes.some(c => c[0] < b[2] && c[2] > b[0] && c[1] < b[3] && c[3] > b[1]); }, s = spots.find(free) || spots[0]; s[0] = clamp(s[0], w + 4, W - w - 4); boxes.push(box(s)); label(O, named.text, ...s, O.font); }
      O.font = `700 13px ${C.font}`;
    }
    for (const o of l.sort((a, b) => b.n - a.n)) {      // names, wherever there is room for them
      if ((!focus && o.p.kind !== 'region') || named?.text === o.p.name || (o.p.kind === 'state' && o.p.name === SITE.home.name)) continue; const w = O.measureText(o.p.name).width / 2 + 2;
      for (const [x, y] of [[o.x, o.y + o.r + 1], [o.x, o.y - o.r - 16], [o.x + o.r + w + 2, o.y - 7], [o.x - o.r - w - 2, o.y - 7]]) { const b = [x - w, y, x + w, y + 14]; if (b[0] < 2 || b[2] > W - 2 || boxes.some(c => c[0] < b[2] && c[2] > b[0] && c[1] < b[3] - 1 && c[3] > b[1] + 1)) continue; boxes.push(b); label(O, o.p.name, x, y, O.font); break; }
    }
  }
  function drawOver() {
    O.setTransform(dpr, 0, 0, dpr, 0, 0); O.clearRect(0, 0, W, H); O.save(); veil(O); if (open < 1) O.globalAlpha = open;
    const T = clock / 1000; scenery();
    if (focus && byId.has(focus)) { const p = byId.get(focus).properties, [x, y, ok] = spot(p.lon, p.lat); O.font = `400 ${W < 700 ? 34 : 46}px ${C.head}`; if (ok) { O.save(); O.globalAlpha = .5; O.fillStyle = '#fff'; O.textAlign = 'center'; O.textBaseline = 'middle'; O.fillText(p.name, x, y); O.restore(); } }
    // Goa
    const [gx, gy, gok] = spot(...GOA);
    if (gok) {
      for (const o of [0, .5]) { const p = (T / 2.4 + o) % 1; O.strokeStyle = C.one; O.globalAlpha = 1 - p; O.lineWidth = 2.5; O.beginPath(); O.arc(gx, gy, 5 + p * 22, 0, TAU); O.stroke(); }
      O.globalAlpha = 1; O.fillStyle = C.red; O.strokeStyle = '#fff'; O.lineWidth = 2; O.beginPath(); O.arc(gx, gy, 6, 0, TAU); O.fill(); O.stroke(); label(O, SITE.home.name, gx, gy + 9, `400 17px ${C.head}`);
    }
    for (const f of flights) if (f.t > 0) {
      const e = ease(Math.min(1, f.t));
      if (f.t < 1) { const w = f.c.grp || f.c; route(O, w, 0, e); trail(O, 1.3); O.strokeStyle = C.one; O.lineWidth = 3; route(O, w, Math.max(0, e - .12), e); O.stroke(); }
    }
    // A few postcards are in the air at a time, taking turns between the lines that still have cards travelling.
    if (lined() && !flights.length && !calm.matches) { const l = lines.filter(p => p.arc > .02 && p.cards.some(c => c.state === 'done' && (inward || !c.arrived))), gap = 2.4, all = Math.max(8, l.length * gap); l.forEach((p, i) => { const t = (T + i * gap) % all / 7; if (t < 1) plane(O, p, ease(t), W < 700 ? .6 : .85); }); }
    O.save(); O.globalAlpha = .6; O.fillStyle = mode === 'globe' ? '#5a1d10' : '#fff8ea'; O.textAlign = 'left'; O.textBaseline = 'alphabetic'; O.font = `700 14px ${C.font}`; O.fillText('@mail_from_goa', Math.max(W * .05, 16), H - (focus ? 66 : 14)); O.restore();   // part of the map, so it shows in screenshots and recordings
    marks();                                          // numbers stay on top, so a passing postcard never hides one
    for (const f of flights) if (f.t > 0 && f.t < 1) plane(O, f.c.grp || f.c, ease(f.t), f.quick ? .85 : 1.35);
    for (const b of bursts) {
      const [x, y, ok] = spot(...b.at); if (!ok) continue; const t = b.t;
      if (b.big) {
        for (let i = 0; i < 18; i++) { const a = i * 2.4, d = (30 + i * 4) * (1 - (1 - t) ** 3); O.save(); O.globalAlpha = 1 - t; O.translate(x + Math.cos(a) * d, y + Math.sin(a) * d + 50 * t * t); O.rotate(a + t * 7); O.fillStyle = [C.red, C.one, '#fff', C.sea][i % 4]; O.fillRect(-4, -3, 8, 6); O.restore(); }
        const s = 1 + 2.2 * (1 - Math.min(1, t * 5)) ** 2; O.save(); O.globalAlpha = Math.min(1, t * 8) * Math.min(1, (1 - t) * 2.5); O.translate(x + 34, y - 40); O.rotate(-.25); O.scale(s, s); O.strokeStyle = O.fillStyle = '#32130c'; O.lineWidth = 2;
        O.beginPath(); O.arc(0, 0, 25, 0, TAU); O.fillStyle = 'rgba(255,255,255,.88)'; O.fill(); O.stroke(); O.beginPath(); O.arc(0, 0, 20, 0, TAU); O.lineWidth = 1; O.stroke(); O.fillStyle = '#32130c'; O.textAlign = 'center'; O.textBaseline = 'middle'; O.font = `400 14px ${C.head}`; O.fillText(SITE.home.name.length < 7 ? SITE.home.name.toUpperCase() : '', 0, 1); O.restore();
      }
      O.globalAlpha = 1 - t; O.strokeStyle = C.one; O.lineWidth = 3; O.beginPath(); O.arc(x, y, 6 + 40 * t, 0, TAU); O.stroke(); O.globalAlpha = 1;
      if (b.t < .45) { const p = b.t / .45, h = (1 - p) ** 2 * 46 * Math.abs(Math.cos(p * 7)); pin(O, x, y - h, 1.15, 1); }
    }
    O.restore();
  }

  // ---- clock
  function land(f) {
    f.c.state = 'done'; recount(f.c); bursts.push({ at: inward ? GOA : (f.c.grp || f.c).at, t: 0, big: !f.quick }); dirty = true; f.done?.(true);
  }
  function recount(just) {
    const n = new Map(); for (const c of cards) if (c.state === 'done') { const o = n.get(c.country); n.set(c.country, { n: (o?.n || 0) + 1, at: c.at }); }
    for (const [id, a] of n) { const o = fills.get(id); const fresh = just?.country === id && !calm.matches; a.p = fresh ? 0 : o ? o.p : 1; a.was = fresh ? o?.n || 0 : o?.was || 0; a.at = fresh ? just.at : o?.at || a.at; }
    fills = n; dirty = true;
  }
  function tick(now) {
    requestAnimationFrame(tick); const dt = Math.min(50, now - last); last = now;
    if (!onScreen || document.hidden || !W) return;
    if (!calm.matches) clock += dt;
    if (open < 1) { open = calm.matches ? 1 : Math.min(1, open + dt / 1500); dirty = true; }
    if (swap) { const was = swap.t; swap.t += dt / (calm.matches ? 1 : 1000); if (was < .5 && swap.t >= .5) { mode = swap.to; stage.classList.toggle('globe', mode === 'globe'); hold(); } if (mode === 'globe') g.lon -= dt * .16 * Math.max(0, 1 - swap.t); if (swap.t >= 1) swap = null; dirty = true; }
    if (tween) { tween.t = Math.min(1, tween.t + dt / tween.ms); const e = ease(tween.t); for (const k in tween.to) tween.obj[k] = tween.from[k] + (tween.to[k] - tween.from[k]) * e; if (tween.t === 1) tween = null; hold(); }
    if (!paused) for (const f of [...flights]) {
      f.t += dt * (f.quick ? 1 : speed) / f.ms;
      if (f.t >= 1) { flights = flights.filter(x => x !== f); land(f); }
    }
    for (const b of bursts) b.t += dt / (b.big ? 1500 : 800); bursts = bursts.filter(b => b.t < 1);
    for (const a of fills.values()) if (a.p < 1) { a.p = Math.min(1, a.p + dt / 900); dirty = true; }
    const f = follow && flights.find(x => x.c === follow && x.t > 0);
    if (f && !calm.matches && !paused) {
      const e = ease(Math.min(1, f.t)), s = 1 - Math.exp(-dt * .005);
      if (mode === 'globe') { const [a, b] = (f.c.grp || f.c).way(inward ? 1 - e : e); g.lon += (((a - g.lon) % 360 + 540) % 360 - 180) * s; g.lat += (b * .8 - g.lat) * s; }
      else { const [x, y] = along(f.c.grp || f.c, e), k = homeK() * 1.7; v.x += (x - W / 2) / v.k * s; v.y += (y - H / 2) / v.k * s; v.k += (k - v.k) * s * .5; }
      hold();
    } else if (mode === 'globe' && !swap && !tween && !calm.matches && !placing && !picked && !focus && now - idleAt > 3000) { g.lon += dt * .006; dirty = true; }
    if (zoomed() !== close) regroup();
    if (dirty) { dirty = false; drawBase(); }
    drawOver();
  }

  // ---- fingers and mouse
  const pts = new Map(); let moved = 0, span = 0;
  const at = e => { const b = over.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  function zoomAt(f, x = W / 2, y = H / 2) {
    if (mode === 'globe') g.r *= f;
    else { const wx = v.x + (x - W / 2) / v.k, wy = v.y + (y - H / 2) / v.k; v.k *= f; hold(); v.x = wx - (x - W / 2) / v.k; v.y = wy - (y - H / 2) / v.k; }
    hold(); tooFar();
  }
  // Zooming a long way out of an open country goes back to the world.
  const tooFar = () => { if (focus && (mode === 'flat' ? v.k : g.r) < focusK * .5) on.leave(); };
  over.addEventListener('pointerdown', e => { over.setPointerCapture(e.pointerId); pts.set(e.pointerId, at(e)); if (pts.size === 1) moved = 0; span = 0; tween = null; });
  over.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) { if (e.pointerType === 'mouse') over.style.cursor = placing ? 'crosshair' : hit(...at(e)) ? 'pointer' : 'grab'; return; }
    const p = at(e), o = pts.get(e.pointerId), dx = p[0] - o[0], dy = p[1] - o[1]; pts.set(e.pointerId, p); moved += Math.hypot(dx, dy); idleAt = performance.now();
    if (moved < 6 && pts.size === 1) return; follow = null;
    const n = pts.size;
    if (mode === 'flat') { v.x -= dx / v.k / n; v.y -= dy / v.k / n; } else { const s = 57 / R() / n; g.lon -= dx * s; g.lat += dy * s; }
    if (n === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (span) zoomAt(d / span, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); span = d; }
    hold();
  });
  const lift = e => { const p = pts.get(e.pointerId); pts.delete(e.pointerId); span = 0; if (e.type === 'pointerup' && p && moved < 6 && !pts.size) tap(...p); };
  over.addEventListener('pointerup', lift); over.addEventListener('pointercancel', lift);
  over.addEventListener('wheel', e => { if (!(e.ctrlKey || e.metaKey) && mode === 'flat' && v.k <= homeK() * 1.01 && e.deltaY > 0) return; e.preventDefault(); tween = null; idleAt = performance.now(); zoomAt(Math.exp(-e.deltaY * .0016), ...at(e)); }, { passive: false });
  function hit(x, y) {
    let best = null, d0 = 1e9; for (const p of groups) if (p.pos) { const d = Math.hypot(p.pos[0] - x, p.pos[1] - y); if (d < Math.max(22, p.pos[2] + 4) && d < d0) { d0 = d; best = p; } } return best;
  }
  function whereIs(x, y) {
    if (mode === 'flat') return proj.invert([v.x + (x - W / 2) / v.k, v.y + (y - H / 2) / v.k]);
    if (Math.hypot(x - W / 2, y - H / 2) > R()) return null;
    globe.scale(R()).translate([W / 2, H / 2]).rotate([-g.lon, -g.lat]); return globe.invert([x, y]);
  }
  function tap(x, y) {
    const ll = whereIs(x, y);
    if (placing) { if (ll) on.place(ll, fc.features.find(f => d3.geoContains(f, ll))?.properties.id); return; }
    const p = hit(x, y); if (p) return on.group(p.kind, p.key, p.cards.filter(c => c.state === 'done').map(c => c.id));
    const f = ll && fc.features.find(f => d3.geoContains(f, ll)); on.land(f?.properties || null, focus === 'IND' && ll ? stateAt(ll) : '');
  }

  const seen = new Map();
  function stateAt([lon, lat]) {                      // the Indian state at a place; looks a little around it, as coasts are simplified
    const k = lon + ',' + lat; if (seen.has(k)) return seen.get(k); let s = '';
    for (const d of [0, .06, .15]) for (const [i, j] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) s ||= states.find(f => d3.geoContains(f, [lon + i * d, lat + j * d]))?.properties.name || '';
    seen.set(k, s); return s;
  }
  const track = at => { const to = proj(at), d = Math.hypot(to[0] - flatGoa[0], to[1] - flatGoa[1]); return { at, to, mid: [(to[0] + flatGoa[0]) / 2, (to[1] + flatGoa[1]) / 2 - d * .22], way: d3.geoInterpolate(GOA, at), arc: d3.geoDistance(GOA, at) }; };
  const middle = l => [d3.mean(l, c => c.lon), d3.mean(l, c => c.lat)];
  let lines = [];
  function regroup() {
    for (const c of cards) c.grp = null; groups = []; const add = (kind, key, name, l, at) => { const p = { kind, key, name, cards: l, hue: l[0].hue, ...track(at) }; groups.push(p); for (const c of l) c.grp = p; };
    const shown = cards.filter(c => inside(c.country)), eu = c => euro(c.country); close = zoomed();
    if (!focus || focus === 'Europe') {
      const label = id => { const p = byId.get(id)?.properties; return [p?.name || id, p]; };
      if (!focus && shown.some(eu)) add('region', 'Europe', 'Europe', shown.filter(eu), [14, 50]);
      for (const [id, l] of d3.group(focus ? shown : shown.filter(c => !eu(c)), c => c.country)) { const [name, p] = label(id); add('country', id, name, l, p ? [p.lon, p.lat] : middle(l)); }
    } else {
      const states1 = focus === 'IND' && !close; if (states1) for (const [s, l] of d3.group(shown.filter(c => c.region), c => c.region)) add('state', s, s, l, d3.geoCentroid(states.find(f => f.properties.name === s)));
      const spots = []; for (const c of states1 ? shown.filter(c => !c.region) : shown) { const s = spots.find(s => Math.hypot(s[0].lon - c.lon, s[0].lat - c.lat) < .12); s ? s.push(c) : spots.push([c]); }
      for (const l of spots) add('city', l[0].at.join(), l[0].name, l, l[0].at);
    }
    groups.sort((a, b) => a.cards.length - b.cards.length); dirty = true; lines = groups;
    if (!focus) {                                       // the world stays clean: one arrow for each of these, however many countries have cards
      const of = f => groups.filter(p => p.kind === 'country' && f(p)).sort((a, b) => a.cards.length - b.cards.length || (a.key > b.key ? 1 : -1)).slice(-1), cont = k => p => byId.get(p.key)?.properties.cont === k;
      lines = [...groups.filter(p => p.kind === 'region'), ...['North America', 'South America', 'Oceania'].flatMap(k => of(cont(k))), ...['IDN', 'CHN', 'RUS'].flatMap(id => of(p => p.key === id))];
      // Those going south-east bow over the open sea, clear of the numbers in South-East Asia.
      const bow = (p, k) => { const [ax, ay] = flatGoa, [bx, by] = p.to; return { ...p, mid: [(ax + bx) / 2, (ay + by) / 2 + Math.hypot(bx - ax, by - ay) * k] }; };
      lines = lines.map(p => p.key === 'IDN' ? bow(p, .24) : ['AUS', 'NZL'].includes(p.key) ? bow(p, .1) : p);
    }
  }
  function frame(ms = 1000) {                         // move the camera so that what is open fills the map
    follow = null; idleAt = performance.now(); let shape;
    if (focus === 'Europe') shape = { type: 'MultiPoint', coordinates: [[-10, 36], [-10, 58], [5, 70], [20, 71], [41, 66], [41, 41], [15, 35.5]] };
    else {
      const G = byId.get(focus).geometry, polys = G.type === 'Polygon' ? [G.coordinates] : G.coordinates, big = d3.greatest(polys, p => d3.geoArea({ type: 'Polygon', coordinates: p }));
      shape = { type: 'GeometryCollection', geometries: [{ type: 'Polygon', coordinates: big }, { type: 'MultiPoint', coordinates: cards.filter(c => c.country === focus).map(c => c.at) }] };
    }
    const top = W < 700 ? 165 : 112, foot = 56, w = W - 84, h = H - top - foot;
    if (mode === 'flat') {
      const [[x0, y0], [x1, y1]] = d3.geoPath(proj).bounds(shape), k = Math.min(w / (x1 - x0), h / (y1 - y0), fit() * 40); focusK = k;
      move(v, { x: (x0 + x1) / 2 + 18 / k, y: (y0 + y1) / 2 - (top - foot) / 2 / k, k }, ms);
    } else {
      const c = focus === 'Europe' ? [16, 53] : d3.geoCentroid(shape.geometries[0]), pts = focus === 'Europe' ? shape.coordinates : shape.geometries[0].coordinates[0].concat(shape.geometries[1].coordinates);
      const far = Math.min(1.4, d3.max(pts, p => d3.geoDistance(c, p))), r = clamp(Math.min(w, h) / 2 / Math.sin(far) / (Math.min(W, H) * .44), .9, 14); focusK = r;
      move(g, { lon: g.lon + ((c[0] - g.lon) % 360 + 540) % 360 - 180, lat: clamp(c[1] + 28 / R() * g.r / r * 57, -75, 80), r }, ms);
    }
  }

  // ---- used by the page
  const api = {
    set inward(on) { inward = on; for (const f of flights) f.done?.(false); flights = []; bursts = []; cards = []; fills = new Map(); regroup(); },
    features: fc.features, byId,
    // list: {id, country, name, lon, lat, arrived}. hold: ids that wait for their own flight.
    setPictures,
    setCards(list, wait = new Set()) {
      const old = new Map(cards.map(c => [c.id, c]));
      cards = list.map(c => {
        const at = [c.lon, c.lat];
        return { ...c, ...track(at), hue: hueOf(byId.get(c.country)), region: c.country === 'IND' ? stateAt(at) : '', state: wait.has(c.id) ? 'wait' : old.get(c.id)?.state === 'wait' ? 'wait' : 'done' };
      });
      for (const f of flights) f.done?.(false); flights = []; regroup();
      recount();
    },
    // Show only these postcards (a Set of ids).
    only(ids) { for (const f of flights) f.done?.(false); flights = []; for (const c of cards) c.state = ids.has(c.id) ? 'done' : 'wait'; recount(); },
    fly(id, { quick = false, delay = 0, chase = false } = {}) {
      const c = cards.find(c => c.id === id); if (!c) return Promise.resolve(false);
      c.state = 'wait'; recount(); const ms = quick ? 1100 : 1500 + c.arc * 900; if (chase) { follow = c; tween = null; }
      return new Promise(done => flights.push({ c, t: -delay / ms, ms, quick, done }));
    },
    // Open Europe or one country (or null for the world).
    open(id) { const was = focus; focus = id; picked = named = null; focusK = Infinity; regroup(); stage.classList.toggle('open', !!id); resize(); if (id) frame(); else if (was) api.reset(); },
    get focus() { return focus; },
    // Write a country's (or Indian state's) name on the map and outline it; nothing clears it.
    name(id, state) { const p = byId.get(id)?.properties, s = state && states.find(f => f.properties.name === state); named = s ? { id: null, text: state, at: d3.geoCentroid(s) } : p && id !== focus ? { id, text: p.name, at: [p.lon, p.lat] } : null; dirty = true; },
    openState(name) {
      const s = states.find(f => f.properties.name === name); if (!s) return; follow = null; idleAt = performance.now(); const shape = { type: 'GeometryCollection', geometries: [s.geometry, { type: 'MultiPoint', coordinates: cards.filter(c => c.region === name).map(c => c.at) }] };
      if (mode === 'flat') { const [[x0, y0], [x1, y1]] = d3.geoPath(proj).bounds(shape), k = clamp(Math.min(W * .7 / (x1 - x0), H * .42 / (y1 - y0)), focusK * 1.9, focusK * 9); move(v, { x: (x0 + x1) / 2, y: (y0 + y1) / 2 - H * .16 / k, k }, 900); }
      else { const [lon, lat] = d3.geoCentroid(s), r = focusK * 2.4; move(g, { lon: g.lon + ((lon - g.lon) % 360 + 540) % 360 - 180, lat: clamp(lat + 8 / r, -75, 80), r }, 900); }
    },
    refine(topo) { const o = topo.objects.countries; fine = { paths: new Map(topojson.feature(topo, o).features.map(f => [f.properties.id, toPath(f, proj)])), borders: toPath(topojson.mesh(topo, o, (a, b) => a !== b), proj) }; dirty = true; },
    groups: () => groups.map(p => ({ kind: p.kind, key: p.key, name: p.name, n: p.cards.length })),
    stateOf: c => c.country === 'IND' ? stateAt([c.lon, c.lat]) : '',
    stateSpot(name) { const f = states.find(f => f.properties.name.toLowerCase() === name); return f && d3.geoCentroid(f); },
    reset() { follow = null; idleAt = 0; mode === 'flat' ? move(v, home()) : move(g, { r: 1, lat: 18 }); },
    goTo(lon, lat) { follow = null; idleAt = performance.now(); if (mode === 'flat') { const [x, y] = proj([lon, lat]), k = Math.max(v.k, homeK() * 1.6); move(v, { x, y: y - H * .24 / k, k }); } else move(g, { lon: g.lon + ((lon - g.lon) % 360 + 540) % 360 - 180, lat: clamp(lat + 28, -60, 78) }); },
    zoom(f) { mode === 'flat' ? move(v, { k: clamp(v.k * f, Math.min(fit(), H * .96 / H0), fit() * (focus ? 60 : 14)) }, 300) : move(g, { r: clamp(g.r * f, .8, focus ? 16 : 7) }, 300); idleAt = performance.now(); if (focus && tween.to[mode === 'flat' ? 'k' : 'r'] < focusK * .5) on.leave(); },
    setMode(m) { if ((swap?.to || mode) !== m) { tween = null; swap = { to: m, t: 0 }; } },
    set speed(s) { speed = s; }, set paused(p) { paused = p; },
    set picked(id) { picked = id; dirty = true; }, set placing(p) { placing = p; hold(); },
    home() { const b = over.getBoundingClientRect(), [x, y] = spot(...GOA); return [b.left + x, b.top + y]; },
  };
  const sizer = new ResizeObserver(resize); sizer.observe(stage);
  const watcher = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; }); watcher.observe(stage);
  const themer = new MutationObserver(colours); themer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', colours);
  colours(); document.fonts?.ready.then(() => { dirty = true; });
  resize(); requestAnimationFrame(tick);
  return api;
}
