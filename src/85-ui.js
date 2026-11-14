/* ================= UI: one HUD per view, menus, game state =================
   HUD rule: updateHud runs once per view per frame, so it never reads layout and only writes the DOM when a value changed.
   Sizes are in em: SD.layout sets each .hud font-size from the view size. uiFit() reacts when a view changes shape. */
const fmt = t => { if (!(t > 0)) return '-:--.--'; const cs = Math.round(t * 100); return Math.floor(cs / 6000) + ':' + (cs % 6000 / 100).toFixed(2).padStart(5, '0'); };
const uiFmt1 = t => { const ds = Math.floor(Math.max(0, t) * 10); return Math.floor(ds / 600) + ':' + (ds % 600 / 10).toFixed(1).padStart(4, '0'); }; // running clock, tenths
const txt = (e, s) => { if (e._t !== s) { e._t = s; e.textContent = s; } };
const uiCls = (e, name, on) => { const k = '_c' + name; if (e[k] !== on) { e[k] = on; e.classList.toggle(name, on); } };
const UI_ORD = ['', '1ST', '2ND', '3RD', '4TH', '5TH', '6TH', '7TH', '8TH'];
const uiEsc = s => ('' + s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

/* ---------- item glyphs: any id renders; known kinds get their own mark ---------- */
const UI_GLYPH = {
  missile: '<path d="M21 3 9.5 7.5l7 7z"/><path fill="none" d="M10.5 13.5 4 20M6.5 11.5 3 15M12.5 17.5 9 21"/>',
  mine: '<circle cx="12" cy="12" r="4.5"/><path fill="none" d="M12 2v4M12 18v4M2 12h4M18 12h4M5 5l2.5 2.5M16.5 16.5 19 19M19 5l-2.5 2.5M7.5 16.5 5 19"/>',
  shock: '<path stroke="none" d="M14 1 4 13.5h6L8.5 23 20 9.5h-6.5z"/>',
  shield: '<path fill="none" d="M12 2.5 20 5.5v6c0 4.8-3.2 8.3-8 10-4.8-1.7-8-5.2-8-10v-6z"/>',
  surge: '<path fill="none" stroke-width="3" d="M4 5.5l7 6.5-7 6.5M12.5 5.5l7 6.5-7 6.5"/>',
  any: '<path fill="none" d="M12 3l9 9-9 9-9-9z"/><circle cx="12" cy="12" r="2"/>' };
const uiSvg = inner => `<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true">${inner}</svg>`;
function uiGlyph(id) {
  const it = SD.items[id]; if (it && it.glyph) return uiSvg(it.glyph);
  const kind = it && { homing: 'missile', surge: 'surge', shield: 'shield', mine: 'mine', shock: 'shock' }[it.kind]; if (kind) return uiSvg(UI_GLYPH[kind]);
  const s = (id + ' ' + (it && it.name || '')).toLowerCase();
  return uiSvg(UI_GLYPH[/missile|rocket|torpedo|dart|seeker/.test(s) ? 'missile' : /mine|bomb|charge|barrel/.test(s) ? 'mine' : /shock|emp|arc|bolt|zap|volt|pulse/.test(s) ? 'shock' : /shield|guard|armou?r/.test(s) ? 'shield' : /surge|boost|nitro|turbo|jet/.test(s) ? 'surge' : 'any']);
}

/* ---------- HUD ---------- */
const uiP = V(), uiHuds = []; let uiW = 0, uiH = 0, uiGen = 0, uiMap = null;
function uiMeasure() { uiW = app.clientWidth || innerWidth; uiH = app.clientHeight || innerHeight; uiGen++; }
uiMeasure(); addEventListener('resize', uiMeasure);
function makeHud() {
  const d = document.createElement('div'); d.className = 'hud';
  d.innerHTML = `<div class="h-place"><span class="h-pn" data-f="pn"></span><b class="pos" data-f="pos">1</b><span class="of" data-f="of"></span><span class="h-lapn"><span class="k">Lap</span><b data-f="lap"></b></span></div>
    <div class="h-cam"><span class="k">Leader cam</span><b data-f="camn"></b></div>
    <div class="h-time" data-f="time"></div>
    <div class="h-last" data-f="last"><em data-f="lastf">Final lap</em><span class="k" data-f="lastk"></span><b data-f="lastt"></b><i data-f="lastd"></i></div>
    <div class="h-tag" data-f="tag"></div><div class="h-alert" data-f="alert"></div>
    <div class="h-big" data-f="big"><b data-f="bigm"></b><span data-f="bigs"></span></div>
    <div class="h-sect" data-f="sect"><b data-f="sn"></b><span data-f="sk"></span></div>
    <div class="h-kit"><div class="h-chip shield" data-f="shield">${uiSvg(UI_GLYPH.shield)}<span>Shield</span><kbd data-f="shieldt"></kbd></div><div class="h-chip slowc" data-f="slowc"><span>Slow-mo</span><kbd data-f="slowt"></kbd></div></div>
    <div class="h-pow"><div class="h-slot" data-f="s1"><i>1</i><span class="g" data-f="s1g"></span><span class="nm"><b data-f="s1n"></b><small data-f="s1t"></small></span><kbd data-f="itemk"></kbd></div><div class="h-slot" data-f="s2"><i>2</i><span class="g" data-f="s2g"></span><span class="nm"><b data-f="s2n"></b><small data-f="s2t"></small></span></div></div>
    <div class="h-lock" data-f="lock"><b data-f="lockn"></b></div>
    <div class="h-speed" data-f="spd"><b data-f="kmh">0</b><span class="k">km/h</span><div class="h-boost"><i data-f="boost"></i></div></div>
    <canvas class="h-map" data-f="map" aria-hidden="true"></canvas>
    <ol class="h-board" data-f="board">${'<li hidden><span></span><i></i><b></b><em></em></li>'.repeat(8)}</ol>`;
  $('#huds').appendChild(d); const el = {}; d.querySelectorAll('[data-f]').forEach(e => { el[e.dataset.f] = e; });
  const rows = [...el.board.children].map(li => ({ li, pos: li.children[0], chip: li.children[1], name: li.children[2], gap: li.children[3], car: null, vis: false }));
  const h = { root: d, el, rows, tag: null, sect: -1, sectT: 0, map: null, mapT: 0, boardT: 0, spT: 0, lastT: 0, wrong: 0, alert: null, bigm: null, pop: 0, boost: -1, item: undefined, fireKey: null, camCar: null, fs: '' };
  h.slots = [1, 2].map(k => ({ root: el['s' + k], n: el['s' + k + 'n'], t: el['s' + k + 't'], g: el['s' + k + 'g'] }));
  uiHuds.push(h); return h;
}
function uiHudReset(h) { // forget everything transient so a new race starts from a clean plate
  h.tag = null; h.alert = null; h.bigm = null; h.item = h.item2 = undefined; h.fireKey = null; h.wrong = 0; h.lastT = 0; h.sectT = 0; h.boardT = 0; h.mapT = 0; h.spT = 0; h.camCar = null; for (const r of h.rows) r.car = null;
  h.el.last.classList.remove('on'); h.el.sect.classList.remove('on'); h.el.tag.className = 'h-tag'; h.el.alert.className = 'h-alert'; h.el.big.className = 'h-big';
}
SD.on('raceSetup', () => { for (const h of uiHuds) uiHudReset(h); for (const c of SD.pool) c.uiPB = 0; });

/* minimap: the centreline seen from above (x right, z down). Outline is cached per HUD, dots are redrawn about 20 times a second. */
SD.on('track', tr => {
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of tr.P.concat(...(tr.spurs || []).map(sp => sp.P))) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
  const dx = Math.max(1, x1 - x0), dz = Math.max(1, z1 - z0), asp = clamp(dx / dz, .6, 2), area = 76; // area in em squared
  uiMap = { x0, z0, dx, dz, w: Math.sqrt(area * asp), h: Math.sqrt(area / asp) }; uiGen++;
  uiInfo();
});
function uiMapBuild(h, px) {
  const el = h.el.map, M = uiMap, dpr = Math.min(2, devicePixelRatio || 1), u = px * dpr, W = Math.round(M.w * u), H = Math.round(M.h * u), pad = .7 * u;
  el.style.width = M.w.toFixed(2) + 'em'; el.style.height = M.h.toFixed(2) + 'em'; el.width = W; el.height = H; h.root.style.setProperty('--mh', M.h.toFixed(2) + 'em');
  const s = Math.min((W - 2 * pad) / M.dx, (H - 2 * pad) / M.dz), ox = (W - M.dx * s) / 2 - M.x0 * s, oz = (H - M.dz * s) / 2 - M.z0 * s;
  const bg = h.map && h.map.bg || document.createElement('canvas'); bg.width = W; bg.height = H;
  const g = bg.getContext('2d'), P = track.P, A = track.A, n = track.n, st = n > 400 ? 2 : 1;
  g.lineCap = g.lineJoin = 'round';
  const run = (open, style, lw) => { g.strokeStyle = style; g.lineWidth = lw; g.beginPath();
    for (let i = 0; i < n; i += st) { if (open !== null && (A[i] < 3) !== open) continue; const j = (i + st) % n; g.moveTo(P[i].x * s + ox, P[i].z * s + oz); g.lineTo(P[j].x * s + ox, P[j].z * s + oz); } g.stroke(); };
  run(null, 'rgba(4,7,9,.62)', Math.max(4, .46 * u));                  // dark bed so the line reads over a bright scene
  run(false, 'rgba(213,226,228,.5)', Math.max(1.5, .13 * u));          // closed pipe: thin
  run(true, 'rgba(213,226,228,.95)', Math.max(2, .2 * u));             // open channel: heavy
  for (const sp of track.spurs || []) { g.strokeStyle = 'rgba(255,154,46,.95)'; g.lineWidth = Math.max(1.5, .13 * u); g.setLineDash([.3 * u, .28 * u]); g.beginPath(); // alternate routes: dashed amber
    for (let i = 0; i <= sp.n; i++) if (sp.A[i] > .01) g.lineTo(sp.P[i].x * s + ox, sp.P[i].z * s + oz); else g.moveTo(sp.P[i].x * s + ox, sp.P[i].z * s + oz); g.stroke(); g.setLineDash([]); }
  const tx = track.T[0].x, tz = track.T[0].z, tl = Math.hypot(tx, tz) || 1, k = .42 * u / tl; // start line tick, square to the track
  g.strokeStyle = '#ff9a2e'; g.lineWidth = Math.max(2, .2 * u); g.lineCap = 'butt'; g.beginPath(); g.moveTo(P[0].x * s + ox - tz * k, P[0].z * s + oz + tx * k); g.lineTo(P[0].x * s + ox + tz * k, P[0].z * s + oz - tx * k); g.stroke();
  h.map = { bg, g: el.getContext('2d'), W, H, s, ox, oz, u };
}
function uiMapDraw(h, me) {
  const m = h.map, g = m.g, u = m.u; g.clearRect(0, 0, m.W, m.H); g.drawImage(m.bg, 0, 0);
  for (const c of SD.cars) { if (c === me) continue; g.fillStyle = c.scheme.css; g.beginPath(); g.arc(c.pos.x * m.s + m.ox, c.pos.z * m.s + m.oz, (c.human ? .3 : .22) * u, 0, 6.2832); g.fill(); }
  const x = me.pos.x * m.s + m.ox, y = me.pos.z * m.s + m.oz;
  g.fillStyle = '#070b0e'; g.beginPath(); g.arc(x, y, .56 * u, 0, 6.2832); g.fill();
  g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, .46 * u, 0, 6.2832); g.fill();
  g.fillStyle = me.scheme.css; g.beginPath(); g.arc(x, y, .33 * u, 0, 6.2832); g.fill();
}
function uiFit(v) { // view changed size, role or track: reclass the HUD and rebuild its minimap. Compares only, no layout reads.
  const h = v.hud, st = h.root.style, n = SD.views.length;
  if (h.fs === st.fontSize && h.vw === v.w && h.vh === v.h && h.nv === n && h.gen === uiGen && h.spec === v.spectate) return;
  h.fs = st.fontSize; h.vw = v.w; h.vh = v.h; h.nv = n; h.gen = uiGen; h.spec = v.spectate;
  const px = parseFloat(h.fs) || 16, wEm = uiW * v.w / px, hEm = uiH * v.h / px;
  h.board = (n === 1 || v.spectate) && wEm >= 58 && hEm >= 30; h.hasMap = hEm >= 24 && !!uiMap;
  h.root.className = 'hud' + (v.spectate ? ' spectate' : '') + (n === 1 ? ' solo' : ' multi') + (hEm < 24 ? ' short' : '') + (wEm < 52 ? ' narrow' : '') + (h.board ? ' has-board' : '') + (h.hasMap ? '' : ' no-map');
  h.root._cwarn = h.root._cshielded = undefined; h.camCar = null;
  if (h.hasMap) uiMapBuild(h, px); h.mapT = 0; h.boardT = 0;
}
function uiBoard(h, me) {
  const o = SD.race.order, rows = h.rows;
  for (let i = 0; i < 8; i++) {
    const r = rows[i], c = o[i], vis = !!c; if (r.vis !== vis) { r.vis = vis; r.li.hidden = !vis; } if (!c) continue;
    if (r.car !== c) { r.car = c; r.chip.style.background = c.scheme.css; txt(r.name, c.name); txt(r.pos, '' + (i + 1)); r.li.className = c === me ? 'me' : c.human ? 'hum' : ''; }
    const d = Math.round(c.total - me.total); txt(r.gap, c.finished ? 'FIN' : c === me ? '' : (d > 0 ? '+' : d < 0 ? '−' : '') + Math.abs(d) + ' m');
  }
}
function updateHud(v, dt) {
  const h = v.hud, el = h.el, c = v.car, R = SD.race; if (!c || !R) return;
  uiFit(v);
  if (SD.state !== 'drive') return; // hidden on the title and results screens, frozen under the pause menu
  if (h.hasMap && (h.mapT -= dt) <= 0) { h.mapT = .05 + v.i * .004; uiMapDraw(h, c); }
  if (h.board && (h.boardT -= dt) <= 0) { h.boardT = .3; uiBoard(h, c); }
  if (v.spectate) { if (h.camCar !== c) { h.camCar = c; txt(el.camn, c.name); h.root.style.setProperty('--pc', c.scheme.css); } return; }

  const N = SD.cars.length, cnt = R.phase === 'count';
  txt(el.pos, '' + c.place); txt(el.of, '/' + N); txt(el.lap, clamp(c.lap, 1, R.laps) + '/' + R.laps); txt(el.pn, c.name);
  txt(el.time, c.finished ? fmt(c.finishT) : uiFmt1(R.time)); uiCls(el.time, 'done', c.finished);
  if ((h.spT -= dt) <= 0) { h.spT = .066; txt(el.kmh, '' + Math.round(c.vel.length() * 3.6 * PACE * (c.slow > 0 ? SLOW : 1))); }
  const bo = Math.round(c.boost * 100); if (bo !== h.boost) { h.boost = bo; el.boost.style.transform = 'scaleX(' + bo / 100 + ')'; }
  uiCls(el.spd, 'boost', !!c.boosting); uiCls(el.spd, 'dry', bo < 12);

  const wall = Math.abs(c.th), tag = !c.on ? 'Airborne' : c.support < 14 && wall > 1.5 ? 'Grip failing' : wall > 2.3 ? 'Ceiling' : c.flip ? 'Inverted' : '';
  if (tag !== h.tag) { h.tag = tag; if (tag) el.tag.textContent = tag; el.tag.className = 'h-tag' + (tag ? ' on' : '') + (tag === 'Grip failing' ? ' warn' : ''); }

  if (c.vs < -5 && !cnt && !c.finished) h.wrong += dt; else h.wrong = 0;
  const warn = c.warn > 0, slowed = c.slow > 0, al = warn ? (c.warn < 10 ? 'Incoming ' + (c.warn / PACE).toFixed(1) : 'Incoming') : slowed ? 'Slowed ' + (c.slow / PACE).toFixed(1) : h.wrong > 1 ? 'Wrong way' : ''; // warn = seconds to impact
  if (al !== h.alert) { h.alert = al; if (al) el.alert.textContent = al; el.alert.className = 'h-alert' + (al ? ' on' : ''); }
  uiCls(h.root, 'slowed', slowed); const sm = c.slowing > 0; uiCls(h.root, 'slowmo', sm); uiCls(el.slowc, 'on', sm); if (sm) txt(el.slowt, (c.slowing / PACE).toFixed(1));
  uiCls(h.root, 'warn', warn); const sh = c.shield > 0; uiCls(h.root, 'shielded', sh); uiCls(el.shield, 'on', sh); if (sh) txt(el.shieldt, c.shield < 100 ? '' + Math.ceil(c.shield) : ''); // shield = seconds left

  for (let k = 0; k < 2; k++) { // power slots: 1 is what the fire button uses, 2 waits behind it
    const id = (k ? c.item2 : c.item) || null, key = k ? 'item2' : 'item'; if (id === h[key]) continue; h[key] = id;
    const d = id && SD.items[id], sl = h.slots[k]; txt(sl.n, id ? '' + (d && d.name || id) : 'Empty'); txt(sl.t, d && d.tip || ''); sl.g.innerHTML = id ? uiGlyph(id) : ''; sl.root.style.setProperty('--ic', d && d.css || ''); sl.root.classList.toggle('on', !!id);
    if (!k) { h.fireKey = null; if (v.i === 0) $('#t-fire').classList.toggle('armed', !!id); }
  }
  const it = h.item;
  const lk = c.lock, on = !!lk && uiP.copy(lk.pos).project(v.cam).z < 1 && Math.abs(uiP.x) < 1 && Math.abs(uiP.y) < 1; uiCls(el.lock, 'on', on); // seeker lock: a reticle on the car it would chase
  if (on) { el.lock.style.left = (uiP.x * 50 + 50).toFixed(2) + '%'; el.lock.style.top = (50 - uiP.y * 50).toFixed(2) + '%'; txt(el.lockn, lk.name + ' ' + Math.max(0, Math.round(lk.total - c.total)) + ' m'); }
  if (it !== null) { const fk = uiFireKey(c.player); if (fk !== h.fireKey) { h.fireKey = fk; el.itemk.textContent = fk; el.itemk.hidden = !fk; } }

  let bm = '', bs = '', bc = '';
  if (cnt) { bm = '' + clamp(Math.ceil(R.t), 1, 3); bc = ' count'; }
  else if (c.finished) { bm = 'FINISHED'; bs = UI_ORD[c.place] + ' of ' + N + ' · ' + fmt(c.finishT); bc = ' fin'; }
  else if (R.time < 1.1) { bm = 'GO'; bc = ' go'; }
  if (bm !== h.bigm) { h.bigm = bm; if (bm) { el.bigm.textContent = bm; el.big.className = 'h-big on' + bc + ((h.pop ^= 1) ? ' pa' : ' pb'); if (cnt && v.i === 0) SD.sfx('count', .5); } else el.big.className = 'h-big'; }
  if (bm) txt(el.bigs, bs);

  if (h.lastT > 0 && (h.lastT -= dt) <= 0) el.last.classList.remove('on');
  if (SD.views.length === 1) {
    const sc = track.sect[c.i], nm = track.names[sc];
    if (sc !== h.sect && nm) { h.sect = sc; h.sectT = 3; txt(el.sn, nm[0]); txt(el.sk, (nm[1] || '') + ' · km ' + (c.s / 1000).toFixed(1)); el.sect.classList.add('on'); }
    if (h.sectT > 0 && (h.sectT -= dt) <= 0) el.sect.classList.remove('on');
  }
}
SD.on('lap', c => { // crossing the line: last lap with the gain or loss against this driver's previous best
  const R = SD.race; if (!R || R.demo) return; const pb = c.uiPB || 0; c.uiPB = c.best; if (c.lap < 2 || !(c.last > 0)) return;
  for (const v of SD.views) {
    if (v.car !== c || v.spectate) continue; const h = v.hud, el = h.el, d = c.last - pb;
    txt(el.lastk, 'Lap ' + (c.lap - 1)); txt(el.lastt, fmt(c.last)); txt(el.lastd, pb ? (d <= 0 ? '−' : '+') + Math.abs(d).toFixed(2) : '');
    el.last.className = 'h-last on' + (!pb ? '' : d <= 0 ? ' gain' : ' loss') + (c.lap === R.laps ? ' final' : ''); h.lastT = 4.5;
  }
  if (c.human && SD.state === 'drive') SD.sfx(c.lap > R.laps ? 'finish' : 'lap', .5);
});
SD.on('go', () => { if (SD.state === 'drive') SD.sfx('go', .7); });

/* ---------- menu choices (remembered between visits) ---------- */
const UI_DIFF = ['Easy', 'Fair', 'Hard'];
let uiWantAi = SD.cfg.ai, uiBootTrack = -1, uiSaved = {};
try { uiSaved = JSON.parse(localStorage.getItem('stormdrain.menu') || '{}') || {}; } catch (err) { uiSaved = {}; }
{ const s = uiSaved, int = (x, a, b) => Number.isInteger(x) && x >= a && x <= b;
  if (int(s.p, 1, 4)) SD.cfg.players = s.p; if (s.l === 3 || s.l === 5) SD.cfg.laps = s.l; if (int(s.a, 0, 7)) uiWantAi = s.a;
  SD.cfg.difficulty = int(s.d, 0, 2) ? s.d : int(SD.cfg.difficulty, 0, 2) ? SD.cfg.difficulty : 1; if (int(s.t, 1, 99)) uiBootTrack = s.t;
  SD.cfg.ai = Math.min(uiWantAi, 8 - SD.cfg.players); if (s.s === 0) setSound(false); }
function uiSave() { try { localStorage.setItem('stormdrain.menu', JSON.stringify({ p: SD.cfg.players, l: SD.cfg.laps, a: uiWantAi, d: SD.cfg.difficulty, t: SD.cfg.track, s: soundOn ? 1 : 0 })); } catch (err) { /* private mode: nothing to remember */ } }

function uiSegFill(id, items) { $('#seg-' + id).innerHTML = items.map(it => `<button type="button" data-n="${it[0]}" aria-pressed="false">${uiEsc(it[1])}</button>`).join(''); }
function uiSegSync(id, val, max) {
  for (const b of $('#seg-' + id).children) { const n = +b.dataset.n, on = n === val; b.setAttribute('aria-pressed', on); b.tabIndex = on ? 0 : -1; b.disabled = max !== undefined && n > max; }
}
function uiInfo() { // eyebrow line and panel labels
  const tr = SD.track, def = tr && tr.def; if (!def || !uiReady) return;
  const n = SD.cfg.players + SD.cfg.ai, nm = def.name || 'Track';
  txt($('#m-info'), `${nm} · ${(tr.len / 1000).toFixed(1)} km · ${SD.cfg.laps} laps · ${n === 1 ? 'solo run' : n + ' on the grid'}`);
  txt($('#p-info'), nm); txt($('#r-info'), `${nm} · ${SD.cfg.laps} laps · final order`);
}
function uiSync() {
  const cap = 8 - SD.cfg.players; SD.cfg.ai = Math.min(uiWantAi, cap);
  uiSegSync('players', SD.cfg.players); uiSegSync('laps', SD.cfg.laps); uiSegSync('track', SD.cfg.track); uiSegSync('ai', SD.cfg.ai, cap); uiSegSync('diff', SD.cfg.difficulty);
  uiInfo(); uiLegend();
}
function uiTracks() { // rebuilt whenever the list of tracks changes length
  const d = SD.trackDefs; uiSegFill('track', d.map((t, i) => [i, t.name || 'Track ' + (i + 1)])); $('#seg-track').dataset.count = d.length; $('#seg-track').classList.toggle('many', d.length > 3);
}
function uiPick(id, n) {
  if (id === 'players') SD.cfg.players = n; else if (id === 'laps') SD.cfg.laps = n; else if (id === 'ai') uiWantAi = n; else if (id === 'diff') SD.cfg.difficulty = n;
  else if (id === 'track' && n !== SD.cfg.track && SD.trackDefs[n]) { const a = document.activeElement; SD.loadTrack(n); toTitle(); if (a && a.focus) a.focus(); }
  uiSync(); uiSave();
}
$('#m-opts').addEventListener('click', e => { const b = e.target.closest('button'); if (b && !b.disabled) uiPick(b.parentNode.id.slice(4), +b.dataset.n); });

/* controls legend: follows the player count, the pads that are connected and touch */
function uiLegend() {
  if (!uiReady) return; const n = SD.cfg.players, solo = n === 1, anyPad = uiPadSlot.some(i => i >= 0); let s = '';
  const nb = a => a.map((x, i) => `<span>${x}${i < a.length - 1 ? ' ·' : ''}</span>`).join(' '); // each binding stays on one line
  const row = (dt, dd, css) => `<div${css ? ` style="--pc:${css}"` : ''}><dt>${css ? '<i></i>' : ''}${dt}</dt><dd>${dd}</dd></div>`;
  if (touchMode) s += row('Touch', 'P1: drag the left side to steer · throttle is automatic · Boost, Brake, Fire on the right');
  for (let k = 0; k < n; k++) {
    const t = UI_KEYTEXT[k], pad = uiPadSlot[k] >= 0;
    const kb = nb(solo ? ['W A S D or arrows', 'Shift or Space boost', 'Q or E fire', 'R reset'] : [t.move, t.boost + ' boost', t.fire + ' fire', t.reset + ' reset']);
    s += row('P' + (k + 1), (pad ? `<span><b>Gamepad ${k + 1}</b> ${nb(['stick', 'RT gas', 'LT brake', 'A boost', 'X fire', 'Y reset'])}</span><br>` : '') + `<span${pad ? ' class="alt"' : ''}>${pad ? 'or ' : ''}${kb}</span>`, SCHEMES[k].css);
  }
  s += row('In the air', 'steer to roll') + row('Pause', 'Esc or P' + (anyPad ? ' · Start' : '')) + row('Menus', 'arrows + Enter' + (anyPad ? ' · D-pad + A' : ''));
  if (!anyPad && !touchMode) s += row('Gamepads', 'press any button to join');
  if (s !== uiLegend.last) { uiLegend.last = s; $('#m-keys').innerHTML = s; $('#p-keys').innerHTML = s; }
}

/* ---------- menu navigation: arrows and D-pad move by geometry, so it follows whatever layout the breakpoint chose ---------- */
function uiPanel() { return $(SD.state === 'title' ? '.m-title' : SD.state === 'paused' ? '.m-pause' : '.m-results'); }
function uiDefault() { return $(SD.state === 'title' ? '#b-drive' : SD.state === 'paused' ? '#b-resume' : '#b-again'); }
function uiFocus() { const b = uiDefault(); if (b) b.focus(); }
function uiGroups() { // [{seg, bs: [buttons], r: rect}]: a segmented control or a row of buttons is one group, a column is one group per button
  const out = [];
  uiPanel().querySelectorAll('[data-nav]').forEach(g => {
    const bs = [...g.querySelectorAll('button:not(:disabled)')].filter(b => b.offsetParent !== null); if (!bs.length) return;
    if (g.dataset.nav === 'col') for (const b of bs) out.push({ seg: false, bs: [b], r: b.getBoundingClientRect() }); else out.push({ seg: g.dataset.nav === 'seg', bs, r: g.getBoundingClientRect() });
  });
  return out;
}
function uiNav(dx, dy) {
  if (SD.state === 'drive' || (!dx && !dy)) return;
  const fresh = app.dataset.nav !== 'keys'; app.dataset.nav = 'keys';
  const gs = uiGroups(), a = document.activeElement, g = gs.find(x => x.bs.includes(a));
  if (!g) { uiFocus(); return; } if (fresh) return; // the first press only shows where the focus is
  const i = g.bs.indexOf(a), ar = a.getBoundingClientRect(), ax = (ar.left + ar.right) / 2, ay = (ar.top + ar.bottom) / 2;
  if (dx && g.bs[i + dx]) { const b = g.bs[i + dx]; b.focus(); if (g.seg) b.click(); return; }
  let best = null, bd = 1e9;
  for (const o of gs) {
    if (o === g) continue; const r = o.r, cx = clamp(ax, r.left, r.right), cy = clamp(ay, r.top, r.bottom);
    const fwd = dx ? (cx - ax) * dx : (cy - ay) * dy, side = dx ? Math.abs(cy - ay) : Math.abs(cx - ax); // distance along the pressed direction, and off to the side
    if (fwd < 4 || (dx && side > 24)) continue; const d = fwd + side * 2; if (d < bd) { bd = d; best = o; }
  }
  if (!best) return;
  let b = best.seg ? best.bs.find(x => x.getAttribute('aria-pressed') === 'true') : null;
  if (!b) { let md = 1e9; for (const x of best.bs) { const r = x.getBoundingClientRect(), d = Math.abs((r.left + r.right) / 2 - ax) + Math.abs((r.top + r.bottom) / 2 - ay); if (d < md) { md = d; b = x; } } }
  b.focus();
}
function uiAct() { // Enter with nothing focused, or A on a pad
  if (SD.state === 'drive') return; app.dataset.nav = 'keys'; const a = document.activeElement;
  if (a && a.tagName === 'BUTTON' && !a.disabled && uiPanel().contains(a)) a.click(); else uiDefault().click();
}
function uiStart() { if (SD.state === 'paused') togglePause(); else if (SD.state === 'title' || SD.state === 'results') startRace(); }
function uiBack() { if (SD.state === 'paused') togglePause(); }

/* ---------- results ---------- */
function uiResults() {
  const R = SD.race; if (!R) return; let fl = 0; for (const c of R.order) if (c.best > 0 && (!fl || c.best < fl)) fl = c.best;
  const solo = SD.cfg.players === 1, me = solo && R.order.find(c => c.human);
  txt($('#h-result'), me && me.finished ? UI_ORD[me.place] + ' PLACE' : 'RESULT');
  $('#m-order').innerHTML = R.order.map((c, i) => `<tr class="${c.human ? 'me' : ''}" style="--pc:${c.scheme.css}"><td>${i + 1}</td><th scope="row"><i></i>${uiEsc(c.name)}${c.human ? `<em>${solo ? 'You' : 'Player'}</em>` : ''}</th><td>${c.finished ? fmt(c.finishT) : 'Lap ' + clamp(c.lap, 1, R.laps) + '/' + R.laps}</td><td${c.best > 0 && c.best === fl ? ' class="fl"' : ''}>${fmt(c.best)}</td></tr>`).join('');
}
SD.on('finish', () => { if (SD.state === 'results') uiResults(); });
SD.on('raceEnd', R => { const show = () => { if (SD.race !== R || SD.state === 'title') return; if (SD.state === 'paused') { setTimeout(show, 500); return; } uiResults(); setState('results'); uiFocus(); }; setTimeout(show, 2600); });

/* ---------- game state ---------- */
function uiSoundSync() { const a = $('#b-sound'), b = $('#b-sound-p'); b.textContent = a.textContent; b.setAttribute('aria-pressed', a.getAttribute('aria-pressed')); }
function uiSetSound(on) { setSound(on); uiSoundSync(); uiSave(); }
function setState(s) { SD.state = s; app.dataset.state = s; SD.emit('state', s); }
function startRace() { initAudio(); if (ac && ac.state === 'suspended') ac.resume(); SD.setupRace(SD.cfg.players, Math.min(SD.cfg.ai, 8 - SD.cfg.players)); SD.layout(SD.cfg.players); setState('drive'); view.focus(); }
function toTitle() {
  if (uiBootTrack >= 0) { const t = uiBootTrack; uiBootTrack = -1; if (t !== SD.cfg.track && SD.trackDefs[t]) SD.loadTrack(t); } // first call: restore the remembered track
  SD.setupRace(0, 8, true); SD.layout(1, true); setState('title');
  if (+$('#seg-track').dataset.count !== SD.trackDefs.length) uiTracks();
  uiSync(); uiFocus();
}
function togglePause() { if (SD.state === 'drive') { setState('paused'); uiFocus(); } else if (SD.state === 'paused') { setState('drive'); view.focus(); } }

uiSegFill('players', [[1, '1'], [2, '2'], [3, '3'], [4, '4']]); uiSegFill('laps', [[3, '3'], [5, '5']]);
uiSegFill('ai', [0, 1, 2, 3, 4, 5, 6, 7].map(n => [n, '' + n])); uiSegFill('diff', UI_DIFF.map((t, i) => [i, t])); uiTracks();
$('#b-drive').addEventListener('click', startRace);
$('#b-sound').addEventListener('click', () => uiSetSound(!soundOn)); $('#b-sound-p').addEventListener('click', () => uiSetSound(!soundOn));
$('#b-resume').addEventListener('click', togglePause);
$('#b-restart').addEventListener('click', startRace); $('#b-again').addEventListener('click', startRace);
$('#b-quit').addEventListener('click', toTitle); $('#b-title').addEventListener('click', toTitle);
document.addEventListener('visibilitychange', () => { if (document.hidden && SD.state === 'drive') togglePause(); });
uiReady = true; setSound(soundOn); uiSoundSync(); uiSync();
