/* ================= destructible scenery =================
   Pump towers, vent stacks, overflow tanks, gantry cranes, pipe bridges and one leaning tower block stand in the flood
   water beside and over the open channel. Each structure is a set of rigid bodies, each body a few instanced parts
   (lit boxes, lit cylinders, glow boxes: three draw calls for everything, plus one for dust). Intact, the bodies sit
   at rest. On collapse the structure hinges about a pivot, bodies tear off at staggered angles, fall with spin, and
   on hitting the channel either survive (pipe and girder sections) or shatter into pooled rubble that bounces once
   and settles. Settled debris is published in SD.hazards, slows or launches cars, and sinks after about 25 s.
   Triggers: an 'explosion' event in reach, a fast car clipping the alarm-red brace at the channel lip, and the
   showpiece coming down on the final lap as the leader approaches. Structure-local axes: X away from the channel
   (X across it for spans), Y up, Z along the track. Local y = 0 is the channel lip.
   A track def may hand over `landmarks` [{kind, pos, s, h}]: those are rebuilt here as collapsible structures standing
   on their own ground (control tower, airliner tail, hangar, or a plain tower for any other kind), and the procedural
   ones only top the count up. In daylight (SD.env.rain === 0) lamps and windows drop below 1.0 and dust turns to sand.
   Street furniture (landmark kinds scaffold, gantry, roadworks, shelter, phonebox) is for flat walled roads: it stands on the
   pavement or over the carriageway, never in the grid, a tunnel, a route mouth or merge, or beside a traffic island, and where
   the def sets dsMirror its pieces are copied upside down under the wet road like the rest of the street. */
const dsWATER = -70, dsGRAV = 30, dsNRUB = 150, dsNDUST = 260;
const dsPAL = { conc: new T3.Color(2.0, 2.3, 2.4), pale: new T3.Color(2.7, 2.9, 2.95), dark: new T3.Color(.8, .95, 1.05), steel: new T3.Color(1.5, 1.8, 1.95), rust: new T3.Color(3.6, 1.5, .65), teal: new T3.Color(.6, 2.1, 2.2), haz: new T3.Color(4.2, 2.9, .5), alu: new T3.Color(3.5, 3.65, 3.75), wood: new T3.Color(4.6, 2.9, 1.3), net: new T3.Color(.75, 2.1, 1.25), zinc: new T3.Color(2.2, 2.45, 2.6), red: new T3.Color(3.4, .32, .28), sign: new T3.Color(.22, .7, 1.9), sand: new T3.Color(3.3, 2.85, 2.2) };
const dsDAYGLASS = new T3.Color(.13, .2, .28), dsDAYPAINT = new T3.Color(.95, .2, .1); // daylight stand-ins for lamps: nothing but fire stays above 1.0
const dsHOT = { so: new T3.Color(3.2, 1.5, .3), cy: new T3.Color(.3, 2.6, 2.8), al: new T3.Color(3.6, .55, .35), wh: new T3.Color(2.1, 2.5, 2.6), am: new T3.Color(3.2, 1.9, .2), gr: new T3.Color(.35, 2.8, .7) };
const dsQI = new T3.Quaternion(), dsQa = new T3.Quaternion(), dsMa = new T3.Matrix4(), dsMb = new T3.Matrix4(), dsNone = new T3.Matrix4().makeScale(0, 0, 0);
const dsA = V(), dsB = V(), dsE = V(), dsF = V(), dsUnit = V(1, 1, 1), dsUp = V(0, 1, 0), dsLoc = {}, dsCol = new T3.Color(), dsIvL = new Float32Array(40), dsIvH = new Float32Array(40);
const dsLit = new T3.MeshStandardMaterial({ map: concrete, roughness: .6, metalness: .25 }), dsGlowMat = new T3.MeshBasicMaterial();
const dsBoxG = new T3.BoxGeometry(1, 1, 1), dsCylG = new T3.CylinderGeometry(1, 1, 1, 14);
let dsCur = null, dsSeed = 1, dsSfxT = 0, dsT = 0, dsDay = false;
const dsRnd = () => (dsSeed = (dsSeed * 48271) % 2147483647) / 2147483647; // layout randomness, seeded per track so a track always builds the same

// dust: one pool of big soft puffs (the shared spark pool is too fine to read at structure scale). Additive mist at night, alpha-blended sand by day.
const dsDP = new Float32Array(dsNDUST * 3), dsDC = new Float32Array(dsNDUST * 4), dsDV = new Float32Array(dsNDUST * 3), dsDB = new Float32Array(dsNDUST), dsDL = new Float32Array(dsNDUST), dsDM = new Float32Array(dsNDUST);
let dsDn = 0;
const dsDustGeo = new T3.BufferGeometry(); dsDustGeo.setAttribute('position', new T3.BufferAttribute(dsDP, 3)); dsDustGeo.setAttribute('color', new T3.BufferAttribute(dsDC, 4));
const dsDust = new T3.Points(dsDustGeo, new T3.PointsMaterial({ size: 12, vertexColors: true, transparent: true, blending: T3.AdditiveBlending, depthWrite: false,
  map: canvasTex(64, 64, c => { const gr = c.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.4, 'rgba(255,255,255,.33)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = gr; c.fillRect(0, 0, 64, 64); }) }));
dsDust.frustumCulled = false; scene.add(dsDust);
function dsPuff(p, spread, vy, bright, life) {
  const i = dsDn, o = i * 3; dsDn = (dsDn + 1) % dsNDUST;
  dsDP[o] = p.x + (Math.random() - .5) * spread; dsDP[o + 1] = p.y + (Math.random() - .5) * spread * .5; dsDP[o + 2] = p.z + (Math.random() - .5) * spread;
  dsDV[o] = (Math.random() - .5) * 5; dsDV[o + 1] = vy * (.4 + Math.random()); dsDV[o + 2] = (Math.random() - .5) * 5; dsDB[i] = bright; dsDL[i] = dsDM[i] = life * (.7 + Math.random() * .6);
}
function dsSparks(p, count, spread, spd, lift, r, g, b) { for (let k = 0; k < count; k++) { rv(dsA, spread).add(p); rv(dsB, spd); dsB.y += lift; emit(dsA, dsB, r, g, b, .35 + Math.random() * .7); } }
function dsShake(p, amt, range) { for (const v of SD.views) { const k = Math.min(1.2, amt) * clamp(1 - v.car.pos.distanceTo(p) / range, 0, 1); if (k > v.shake) v.shake = k; } }
function dsSfx(name, gain, p) { if (name === 'debris') { if (dsSfxT > 0) return; dsSfxT = .09; } if (SD.sfx) SD.sfx(name, gain, p); }

const dsLmPos = lm => { const a = lm.pos, g = (k, j) => +(a[k] !== undefined ? a[k] : a[j]); return V(g('x', 0), g('y', 1), g('z', 2)); }; // landmark pos as a Vector3, whatever shape it came in
function dsMkBody(S, cx, cy, cz, hx, hy, hz) {
  return { S, c: V(cx, cy, cz), h: V(hx, hy, hz), rad: Math.hypot(hx, hy, hz), ext: clamp(Math.min(hx, hy, hz), .6, 3), hr: Math.max(hx, hy, hz) * .9, parts: [], fixed: false, keep: false, leg: 0, brk: .2,
    rest: V(), pos: V(), q: new T3.Quaternion(), vel: V(), w: V(), tp: V(), tq: new T3.Quaternion(), nrm: V(), st: 0, n: 0, t: 0, i: 0, s: 0, th: 0, hk: 1, life: 0, fl: 0, live: false, big: false, rub: false, hz: null };
}

/* ---------- placement: pick sites from the track data ---------- */
function dsPlan(tr, floor, opt) { // opt: show (place the showpiece), want (count, default 8 to 12), avoid (sample indices already taken)
  const { n, P, T, N, R, A, K, ds } = tr, q = V(), c = V(), bx = V(), cand = [], picked = opt.avoid.map(i => ({ i, fake: true })), real = () => picked.reduce((a, p) => a + (p.fake ? 0 : 1), 0);
  const clr = tr.clear || (tr.def && tr.def.clear); // [[s0, s1]] in metres: when the track lists them, only those stretches have empty margins
  const inClear = i => { if (!Array.isArray(clr)) return true; const s = i * ds; for (const r of clr) { const a = r[0] + 18, b = r[1] - 18; if (a <= b ? s >= a && s <= b : s >= a || s <= b) return true; } return false; };
  const okAt = i => A[i] < 1.75 && N[i].y > .9 && Math.abs(T[i].y) < .28;
  const gap = (a, b) => { const d = Math.abs(a - b); return Math.min(d, n - d); };
  // true if point p stays m clear of every part of the track except the stretch it stands beside (loops, crossovers)
  const far = (i, p, m) => {
    for (let j = 0; j < n; j += 2) {
      if (gap(i, j) <= 40) continue;
      if (A[j] > 2 || R[j] < 30) { c.copy(P[j]).addScaledVector(N[j], R[j]); const lim = R[j] + m; if (c.distanceToSquared(p) < lim * lim) return false; } // pipe or tight channel: keep clear of the whole tube
      else for (let k = -2; k <= 2; k++) if (tr.surf(j, A[j] * k / 2, 0, c).distanceToSquared(p) < m * m) return false; // wide shallow channel (a runway): nothing like a tube, measure to the surface itself
    }
    for (const sp of tr.spurs || []) for (let j = 0; j <= sp.n; j += 2) if (c.copy(sp.P[j]).addScaledVector(sp.N[j], Math.min(sp.R[j], 8)).distanceToSquared(p) < (m + 6) * (m + 6)) return false; // alternate routes: keep clear of those too
    return true;
  };
  const sideClear = (i, sd) => {
    bx.crossVectors(T[i], N[i]); bx.y = 0; bx.normalize(); tr.surf(i, sd * Math.min(A[i], PI / 2), 0, q).addScaledVector(bx, sd * 14); const y0 = q.y;
    for (let dy = -60; dy <= 60; dy += 20) { q.y = Math.max(floor, y0 + dy); if (!far(i, q, 42)) return false; } return true; // room for the structure and for its fall
  };
  for (let i = 0; i < n; i += 4) {
    if (i % 16 === 8 || Math.min(i, n - i) * ds < 70 || !inClear(i)) continue; // lamp posts stand at 8 mod 16, and the grid stays clear
    let ok = true, km = 0, before = 0; for (let d = -8; d <= 8; d++) { const j = mod(i + d, n); if (!okAt(j)) ok = false; km = Math.max(km, K[j].length()); } if (!ok) continue;
    const sides = [-1, 1].filter(sd => sideClear(i, sd)); if (!sides.length) continue;
    for (let d = 1; d <= 130; d++) if (A[mod(i - d, n)] < 2.6) before++;
    cand.push({ i, sides, before, A: A[i], type: null, portal: false, side: 0, span: A[i] < 1.4 && A[i] > .25 && N[i].y > .97 && Math.abs(T[i].y) < .12 && km < .006 && sides.length === 2 });
  }
  if (!cand.length) return [];
  // showpiece: the site with the longest open run-up, so it is seen from far off
  let show = null, best = -1e9; for (const cd of cand) { const sc = cd.before - (cd.A > 1.45 ? 200 : 0) - (Math.min(cd.i, n - cd.i) * ds < 160 ? 80 : 0); if (sc > best) { best = sc; show = cd; } }
  if (opt.show) { show.type = 'tower'; picked.push(show); }
  // a sentinel at every pipe mouth
  for (let i = 0; i < n; i++) {
    if ((A[i] < 2.6) === (A[(i + 1) % n] < 2.6) || real() >= (opt.want === undefined ? 12 : opt.want)) continue; let bc = null, bd = 70;
    for (const cd of cand) { const d = gap(cd.i, i); if (d < bd && !picked.some(p => gap(p.i, cd.i) < 24)) { bd = d; bc = cd; } }
    if (bc) { bc.portal = true; picked.push(bc); }
  }
  // fill the rest of the lap, always taking the candidate farthest from everything already chosen
  const want = opt.want === undefined ? clamp(real() + 6, 8, 12) : opt.want;
  for (const minGap of [60, 36]) while (real() < (minGap > 40 ? want : Math.min(want, 8))) { // spread out; pack tighter only if the track is short of open channel
    let bc = null, bd = 0; for (const cd of cand) { if (picked.includes(cd)) continue; let d = 1e9; for (const p of picked) d = Math.min(d, gap(p.i, cd.i)); if (d > bd) { bd = d; bc = cd; } }
    if (!bc || bd * ds < minGap) break; picked.push(bc);
  }
  const out = picked.filter(p => !p.fake).sort((a, b) => a.i - b.i);
  // deal types from a balanced queue; spans only where the channel is level, straight and clear on both sides
  const queue = ['gantry', 'pump', 'pipes', 'tank', 'stack', 'gantry', 'tank', 'pipes', 'pump', 'stack', 'gantry', 'pump', 'pipes', 'tank', 'stack'], isSpan = t => t === 'gantry' || t === 'pipes'; let sd = 1;
  for (const p of out) {
    if (p.type === 'tower') { let turn = 0; bx.crossVectors(T[p.i], N[p.i]); for (let d = 0; d < 60; d++) turn += K[mod(p.i + d, n)].dot(bx); p.side = p.sides.length === 2 ? (turn > 0 ? -1 : 1) : p.sides[0]; continue; }
    const k = queue.findIndex(t => p.span || !isSpan(t)); p.type = k < 0 ? 'pump' : queue.splice(k, 1)[0];
    if (!isSpan(p.type)) { sd = -sd; p.side = p.sides.length === 2 ? sd : p.sides[0]; }
  }
  return out;
}

/* ---------- construction ---------- */
function dsBuild(tr) {
  dsSeed = 1 + Math.round(tr.len * 13) % 90001;
  const def = tr.def || {}, floor = isFinite(def.ground) ? def.ground : isFinite(tr.water) ? tr.water : dsWATER, P = dsPAL, H = dsHOT; // what the structures stand in: desert ground or flood water
  const D = { structs: [], bodies: [], rub: [], rubNext: 0, live: [], haz: [], cnt: [0, 0, 0], pulse: [], mesh: [], group: new T3.Group(), targets: [], floor, show: null, scripted: false, dirty: false };
  const mirY = isFinite(def.dsMirror) ? +def.dsMirror : null; // wet street: everything standing on it is drawn a second time upside down about this height
  const QX = new T3.Quaternion().setFromAxisAngle(V(0, 0, 1), -PI / 2), QZ = new T3.Quaternion().setFromAxisAngle(V(1, 0, 0), PI / 2);
  let S = null, cur = null;
  const site = (cd, gapOut, lean) => { // structure frame at track sample i: beside the channel (side +-1) or centred over it (side 0)
    const i = cd.i, side = cd.side, A = tr.A[i], Ae = Math.min(A, PI / 2), lipR = tr.surf(i, A, 0, V()), lipL = tr.surf(i, -A, 0, V()), wR = tr.surf(i, Ae, 0, V()), wL = tr.surf(i, -Ae, 0, V());
    const bx = V().crossVectors(tr.T[i], tr.N[i]); bx.y = 0; bx.normalize();
    const X = bx.clone().multiplyScalar(side < 0 ? -1 : 1), Z = V().crossVectors(X, dsUp), O = V();
    if (side) { O.copy(side > 0 ? wR : wL).addScaledVector(X, gapOut); O.y = (side > 0 ? lipR : lipL).y; } else { O.copy(wR).add(wL).multiplyScalar(.5); O.y = Math.max(lipR.y, lipL.y); }
    const M = new T3.Matrix4().makeBasis(X, dsUp, Z); if (lean) M.multiply(new T3.Matrix4().makeRotationZ(lean));
    M.setPosition(O);
    mkS(cd.type, i, side, M, Z, Math.max(3, (O.y - floor + 2) / Math.cos(lean || 0) + (lean ? 3 : 0)), floor); S.lean += lean || 0; S.half = Math.hypot(wR.x - wL.x, wR.z - wL.z) / 2; S.reach = gapOut + S.half; return S;
  };
  const lmGeo = lm => { // where a landmark sits relative to the track: nearest sample, signed lateral offset, and whether it stands over the track itself
    const p = dsLmPos(lm); let i = 0;
    if (isFinite(lm.s)) i = mod(Math.round(lm.s / tr.ds), tr.n); else { let bd = 1e18; for (let j = 0; j < tr.n; j++) { const d = tr.P[j].distanceToSquared(p); if (d < bd) { bd = d; i = j; } } }
    const bx = V().crossVectors(tr.T[i], tr.N[i]); bx.y = 0; bx.normalize(); const az = V().crossVectors(bx, dsUp), rel = p.clone().sub(tr.P[i]), off = rel.dot(bx), A = tr.A[i];
    const lipLat = Math.abs(tr.surf(i, Math.min(A, PI / 2), 0, V()).sub(tr.P[i]).dot(bx));
    return { p, i, bx, az, rel, off, A, lipLat, side: off < 0 ? -1 : 1, over: Math.abs(off) < lipLat + 2 };
  };
  const siteAt = (lm, type, halfW, gap, snap) => { // frame for a landmark beside the track: base on the ground at lm.pos, local x = 0 at its channel-side edge
    const g = lmGeo(lm), inner = snap ? g.lipLat + gap : Math.max(Math.abs(g.off) - halfW, g.lipLat + (gap || 4)); // never closer than gap (4 m) to the lip; snap puts it exactly there
    const X = g.bx.clone().multiplyScalar(g.side), Z = V().crossVectors(X, dsUp), O = tr.P[g.i].clone().addScaledVector(X, inner).addScaledVector(g.az, clamp(g.rel.dot(g.az), -30, 30)); O.y = g.p.y;
    const M = new T3.Matrix4().makeBasis(X, dsUp, Z); M.setPosition(O);
    mkS(type, g.i, g.side, M, Z, 3, g.p.y - .5); S.lm = true; S.cx = halfW; S.far = inner - g.lipLat; S.reach = inner; return S;
  };
  const mkS = (type, i, side, M, Z, depth, flr) => { // the structure record. M must already carry its position.
    const A = tr.A[i], q = new T3.Quaternion().setFromRotationMatrix(M), inv = M.clone().invert();
    S = { type, i, s: i * tr.ds, side, A, M, q, depth, half: 0, lips: { '1': tr.surf(i, A, 0, V()).applyMatrix4(inv), '-1': tr.surf(i, -A, 0, V()).applyMatrix4(inv) }, floor: flr, lm: false, ghost: false, mir: null, keepMax: 3, bigMax: -1, shard: false, aimW: 1.5, pick: false, far: 4, reach: 18, aim: 0, aimS: i * tr.ds, aimA: A,
      bodies: [], st: 0, ang: 0, om: 0, k: 1, lean: .12, left: 0, kept: 0, bigs: 0, t: 0, rum: 0, arm: true, top: 40, cx: 0, legX: 0, legTop: 0, pivot: V(), axis: V(), zAxis: Z.clone(), weak: null, target: null, probes: [], show: false };
    D.structs.push(S); return S;
  };
  const body = (cx, cy, cz, hx, hy, hz, flag) => { cur = dsMkBody(S, cx, cy, cz, hx, hy, hz); cur.fixed = flag === 1; cur.keep = flag === 2; cur.i = S.i; S.bodies.push(cur); D.bodies.push(cur); return cur; };
  const part = (kind, x, y, z, sx, sy, sz, col, q, k) => { const p = { kind, idx: D.cnt[kind]++, mi: S.mir === null ? -1 : D.cnt[kind]++, col, k: k || 1, fire: false, lm: new T3.Matrix4().compose(V(x - cur.c.x, y - cur.c.y, z - cur.c.z), q || dsQI, V(sx, sy, sz)) }; cur.parts.push(p); return p; };
  const box = (x, y, z, sx, sy, sz, col) => part(0, x, y, z, sx, sy, sz, col);
  const cyl = (x, y, z, r, len, ax, col) => part(1, x, y, z, r, len, r, col, ax === 0 ? QX : ax === 2 ? QZ : dsQI); // ax: 0 along X, 1 upright, 2 along Z
  const glo = (x, y, z, sx, sy, sz, col, k) => part(2, x, y, z, sx, sy, sz, col, null, k);
  const tilt = (x, y, z, sx, sy, sz, col, ang, ax) => part(0, x, y, z, sx, sy, sz, col, new T3.Quaternion().setFromAxisAngle(ax ? V(1, 0, 0) : V(0, 0, 1), ang)); // box rolled about local Z (or X): roof slopes, swept fins
  const beam = (x1, y1, z1, x2, y2, z2, t, col, kind) => { const d = V(x2 - x1, y2 - y1, z2 - z1), l = d.length(); return part(kind || 0, (x1 + x2) / 2, (y1 + y2) / 2, (z1 + z2) / 2, t, l, t, col, new T3.Quaternion().setFromUnitVectors(dsUp, d.divideScalar(l))); };
  const pulse = (p, mode, ph) => { D.pulse.push({ p, S, mode, ph: ph || dsRnd() * 6 }); p.fire = mode === 3; return p; }; // mode 1 brace flash, 2 beacon blink, 3 flame
  const brace = (x, y, z, sg) => { // the marked weak support: alarm-red strut from the structure down to the channel lip
    const l = S.lips[sg], y2 = l.y + .5; body((x + l.x) / 2, (y + y2) / 2, (z + l.z) / 2, 1.2, Math.max(1.2, Math.abs(y - y2) / 2), 1.2); cur.brk = 0;
    beam(x, y, z, l.x, y2, l.z, .8, P.dark);
    for (const f of [.16, .42, .68]) pulse(beam(lerp(x, l.x, f), lerp(y, y2, f), lerp(z, l.z, f), lerp(x, l.x, f + .14), lerp(y, y2, f + .14), lerp(z, l.z, f + .14), 1.15, H.al, 2), 1, f * 5);
    pulse(glo(l.x, l.y + 1.4, l.z, 1.7, .6, 1.7, H.al), 1, 0);
    S.weak = { sg, pos: l.clone().applyMatrix4(S.M) };
  };
  const done = (top, tx, ty, tz) => {
    const w = (x, y, z) => V(x, y, z).applyMatrix4(S.M); S.top = top; S.k = clamp(45 / top, .7, 1.5);
    S.target = { pos: w(tx, ty, tz), alive: true, r: 12, kind: S.type, ds: S }; D.targets.push(S.target);
    S.probes.push(S.target.pos, w(S.cx, top * .5, 0), w(S.cx, 3, 0)); if (S.weak) S.probes.push(S.weak.pos);
    if (S.far < 90) S.probes.push(tr.P[S.i].clone().addScaledVector(tr.N[S.i], 3), S.lips['1'].clone().applyMatrix4(S.M), S.lips['-1'].clone().applyMatrix4(S.M)); // a blast on the track beside it counts
    if (S.side && S.reach < 80) { // too far back or too low to simply topple into the channel: a share of its pieces is hurled at it instead
      const short = (S.reach - .42 * top) / Math.sqrt(2 * (top + 8) / dsGRAV), need = Math.max(short > 5 ? short / 15 : 0, S.lips[S.side].y > .3 * top ? 1 : 0); S.aim = need > 0 ? clamp(.35 + .4 * need, 0, .8) : 0;
    }
    for (const b of S.bodies) { b.rest.copy(b.c).applyMatrix4(S.M); if (S.side && !b.fixed && b.brk) b.brk = clamp(lerp(.46, .12, b.c.y / top) + (dsRnd() - .5) * .16, .03, .55); }
  };
  const win = () => { const r = dsRnd(); return r < .68 ? H.so : r < .86 ? H.cy : H.wh; };

  const types = {
    pump(cd) { // pump tower: concrete shaft, overhanging pump house, discharge pipe, beacon mast
      site(cd, 4); const W = 9, cx = S.cx = W / 2 + .5, dp = S.depth, tiers = 5 + (dsRnd() * 2 | 0), lamp = dsRnd() < .5 ? H.so : H.cy;
      body(cx, -dp / 2, 0, W / 2 + .5, dp / 2, W / 2 + .5, 1); box(cx, -dp / 2, 0, W + 1, dp, W + 1, P.conc); box(cx, -.4, 0, W + 2.6, 1.2, W + 2.6, P.dark);
      for (let k = 0; k < tiers; k++) {
        const y = k * 6 + 3; body(cx, y, 0, W / 2, 3, W / 2); box(cx, y, 0, W, 6, W, P.conc); box(cx, y - 2.7, 0, W + .7, .6, W + .7, P.dark);
        if (dsRnd() < .85) glo(cx - W / 2 - .1, y + .6, 0, .3, 1.2, W * .62, lamp, .6 + dsRnd() * .4);
        for (const sz of [-1, 1]) if (dsRnd() < .65) glo(cx + 1, y + .6, sz * (W / 2 + .1), W * .4, 1, .3, H.so, .5 + dsRnd() * .5);
        cyl(cx + W / 2 + 1, y, 2.2, .8, 6, 1, P.teal); cyl(cx + W / 2 + .7, y, -1.4, .5, 6, 1, P.rust);
      }
      const hy = tiers * 6;
      for (const ix of [-1, 1]) for (const iz of [-1, 1]) {
        const x = cx + ix * 3.4, z = iz * 3.4; body(x, hy + 4, z, 3.4, 4, 3.4); box(x, hy + 4, z, 6.8, 8, 6.8, P.dark); box(x, hy + 8.4, z, 3, 1, 3.6, P.steel);
        glo(cx + ix * 6.9, hy + 5, z, .3, 1.4, 5.6, H.cy); glo(x, hy + 5, iz * 6.9, 5.6, 1.4, .3, H.cy); glo(cx + ix * 6.9, hy + 1.6, z, .3, .5, 6.2, H.so, .6);
      }
      body(cx - W / 2 - 3, hy - 4, 0, 3.5, 1.5, 1.5, 2); cyl(cx - W / 2 - 3, hy - 4, 0, 1.5, 7, 0, P.teal); cyl(cx - W / 2 - 6.2, hy - 4, 0, 1.8, .5, 0, P.dark); glo(cx - W / 2 - 6.6, hy - 4, 0, .25, 1.6, 1.6, H.cy);
      body(cx, hy + 14, 0, .6, 6, .6); box(cx, hy + 14, 0, .6, 12, .6, P.steel); pulse(glo(cx, hy + 20.5, 0, 1.4, 1.4, 1.4, H.al), 2);
      brace(cx - W / 2, 9, 0, S.side); done(hy + 21, .5, 7, 0);
    },
    stack(cd) { // vent stack: tall banded chimney with a burning flare
      site(cd, 4); const r = 3.1, cx = S.cx = r + .9, dp = S.depth, tiers = 7;
      body(cx, -dp / 2, 0, r + .6, dp / 2, r + .6, 1); cyl(cx, -dp / 2, 0, r + .5, dp, 1, P.conc); cyl(cx, -.3, 0, r + 1.4, 1, 1, P.dark);
      for (let k = 0; k < tiers; k++) {
        const y = k * 6.5 + 3.25, rr = r - k * .17; body(cx, y, 0, rr, 3.25, rr); cyl(cx, y, 0, rr, 6.5, 1, k % 3 === 2 ? P.rust : P.conc); cyl(cx, y + 3, 0, rr + .3, .5, 1, P.dark);
        if (k % 2) for (const a of [0, 1, 2, 3]) { const dx = [1, -1, 0, 0][a], dz = [0, 0, 1, -1][a]; glo(cx + dx * (rr + .35), y + 3, dz * (rr + .35), dz ? 2.4 : .3, .5, dx ? 2.4 : .3, k % 4 === 1 ? H.al : H.wh, .8); }
        if (k === 4) box(cx, y - 2, 0, rr * 2 + 3.4, .4, rr * 2 + 3.4, P.steel);
      }
      const top = tiers * 6.5; body(cx, top + 1.8, 0, 1.3, 1.8, 1.3); cyl(cx, top + .6, 0, 1.4, 1.2, 1, P.dark);
      pulse(glo(cx, top + 2.4, 0, 2, 2.6, 2, H.so, 1.3), 3); pulse(glo(cx, top + 4.4, 0, 1.1, 1.6, 1.1, H.wh), 3);
      brace(cx - r, 8, 0, S.side); done(top + 5, .5, 7, 0);
    },
    tank(cd) { // overflow tank: three stacked drums on a stilt frame, level gauge facing the channel
      site(cd, 4); const cx = S.cx = 8.7, dp = S.depth;
      body(cx, -dp / 2, 0, 6.5, dp / 2, 6.5, 1); for (const ix of [-1, 1]) for (const iz of [-1, 1]) box(cx + ix * 5, -dp / 2, iz * 5, 2.2, dp, 2.2, P.conc); box(cx, -.5, 0, 13.5, 1, 13.5, P.dark);
      for (const iz of [-1, 1]) {
        body(cx, 5.2, iz * 5, 6, 5.2, 1); for (const ix of [-1, 1]) box(cx + ix * 5, 5.2, iz * 5, 1.1, 10.4, 1.1, P.steel);
        beam(cx - 5, .2, iz * 5, cx + 5, 9.8, iz * 5, .5, P.steel); beam(cx + 5, .2, iz * 5, cx - 5, 9.8, iz * 5, .5, P.steel); box(cx, 9.9, iz * 5, 12, .9, 1.3, P.dark);
      }
      for (let k = 0; k < 3; k++) {
        const y = 13.15 + k * 5.5; body(cx, y, 0, 7.5, 2.75, 7.5); cyl(cx, y, 0, 7.5, 5.5, 1, k === 1 ? P.rust : P.teal); cyl(cx, y + 2.55, 0, 7.75, .45, 1, P.dark);
        glo(cx - 7.62, y, 0, .3, 4.8, 1.4, H.cy, k === 2 ? .25 : 1); for (const sz of [-1, 1]) glo(cx, y + 1, sz * 7.62, 1.8, .5, .3, H.so, .8);
      }
      body(cx, 27.6, 0, 7.8, 1, 7.8); cyl(cx, 27.3, 0, 7.9, .8, 1, P.dark); cyl(cx + 2.5, 29.2, 1.5, .7, 3, 1, P.steel);
      for (let a = 0; a < 8; a++) glo(cx + Math.cos(a * PI / 4) * 7.5, 28, Math.sin(a * PI / 4) * 7.5, .7, .7, .7, H.so);
      body(cx, 31.5, 0, .5, 3.5, .5); box(cx, 31, 0, .5, 6.4, .5, P.steel); pulse(glo(cx, 34.6, 0, 1.3, 1.3, 1.3, H.al), 2);
      body(cx - 9.7, 12.5, 3, 2.6, 1.1, 1.1, 2); cyl(cx - 9.7, 12.5, 3, 1.1, 5.2, 0, P.rust); glo(cx - 12.4, 12.5, 3, .25, 1.2, 1.2, H.so);
      brace(cx - 5, 8, -5, S.side); done(35, 1.2, 8, 0);
    },
    gantry(cd) { // gantry crane straddling the channel: twin box girders, machinery house, cab and hook
      site(cd, 0); const X = S.legX = S.half + 5.5, dp = S.depth, L = 2 * X + 7, sl = L / 6, sgn = cd.i % 32 ? 1 : -1; S.legTop = 25; S.lean = .2;
      for (const sg of [-1, 1]) {
        body(sg * X, -dp / 2, 0, 2, dp / 2, 8.4, 1); box(sg * X, -dp / 2, 0, 4, dp, 16.8, P.conc); box(sg * X, -.4, 0, 5.2, 1, 18, P.dark);
        for (const lv of [0, 1]) {
          const y0 = lv * 12.5; body(sg * X, y0 + 6.25, 0, 1.4, 6.25, 8).leg = sg;
          for (const sz of [-1, 1]) { box(sg * X, y0 + 6.25, sz * 7, 1.9, 12.5, 1.9, P.haz); glo(sg * (X - 1.02), y0 + 6.5, sz * 7, .2, 4, .6, H.so, .8); }
          box(sg * X, y0 + 12, 0, 1.3, 1, 14, P.steel); beam(sg * X, y0 + .6, lv ? 7 : -7, sg * X, y0 + 11.6, lv ? -7 : 7, .8, P.steel);
          if (lv) { for (const sz of [-1, 1]) { pulse(glo(sg * X, 29.6, sz * 7, 1.3, 1.3, 1.3, H.al), 2); beam(sg * X, 17, sz * 3.6, sg * (X - 7.5), 24.8, sz * 3.6, .9, P.haz); } }
        }
      }
      for (let k = 0; k < 6; k++) {
        const x = -L / 2 + (k + .5) * sl; body(x, 26.9, 0, sl / 2, 1.9, 4.6, 2);
        for (const sz of [-1, 1]) { box(x, 26.7, sz * 3.6, sl, 3.4, 1.8, P.haz); glo(x, 24.9, sz * 3.6, 3.2, .25, 1.1, H.so); glo(x, 26.7, sz * 4.56, sl * .55, .4, .15, H.cy, .7); }
        box(x, 28.6, 0, 1.2, .5, 7.2, P.steel);
      }
      const tx = -S.half * .35; body(tx, 26.5, 0, 3.4, 6, 4.6);
      box(tx, 30.3, 0, 6.5, 3, 9.2, P.dark); glo(tx, 30.6, 4.66, 5, .8, .15, H.so, .7); glo(tx, 30.6, -4.66, 5, .8, .15, H.so, .7);
      box(tx + 1.6, 22.4, 0, 3.4, 3, 4, P.steel); for (const sz of [-1, 1]) glo(tx + 1.6, 22.8, sz * 2.05, 2.8, 1.2, .15, H.cy); glo(tx + 3.35, 22.8, 0, .15, 1.2, 3.2, H.cy);
      body(tx - 1.6, 17.6, 0, .9, 6.2, .9); box(tx - 1.6, 18.6, 0, .3, 10.4, .3, P.dark); box(tx - 1.6, 12.6, 0, 1.7, 1.6, 1.7, P.rust); glo(tx - 1.6, 11.7, 0, .7, .25, .7, H.al);
      brace(sgn * (X - .9), 11, 0, sgn); done(31.5, 0, 26, 0);
    },
    pipes(cd) { // pipe bridge: three mains carried over the channel inside a truss, on trestle towers
      site(cd, 0); const X = S.legX = S.half + 5, dp = S.depth, L = 2 * (X + 4.6), sl = L / 6, cols = [P.teal, P.rust, P.pale], sgn = cd.i % 32 ? 1 : -1, py = 18.6; S.legTop = 16.5; S.lean = .2;
      for (const sg of [-1, 1]) {
        body(sg * X, -dp / 2, 0, 1.8, dp / 2, 6.5, 1); box(sg * X, -dp / 2, 0, 3.6, dp, 13, P.conc); box(sg * X, -.4, 0, 4.8, 1, 14, P.dark);
        body(sg * (X + 4.6), (py - dp) / 2, 0, 1.6, (py + dp) / 2, 5.2, 1); for (let k = 0; k < 3; k++) cyl(sg * (X + 4.6), (py - dp) / 2, (k - 1) * 3.6, 1.6, py + dp, 1, cols[k]);
        body(sg * X, 8.3, 0, 1.6, 8.3, 6.5).leg = sg;
        for (const sz of [-1, 1]) { beam(sg * X, 0, sz * 6, sg * X, 16.4, sz * 2.4, 1.4, P.steel); glo(sg * (X - .9), 8, sz * 4.3, .2, 3.4, .5, H.cy, .8); }
        box(sg * X, 16.6, 0, 3.4, .8, 11.5, P.dark); box(sg * X, 8, 0, .8, .8, 8.6, P.steel); for (const sz of [-1, 1]) pulse(glo(sg * X, 25.6, sz * 4.4, 1.2, 1.2, 1.2, H.al), 2);
      }
      for (let k = 0; k < 6; k++) {
        const x = -L / 2 + (k + .5) * sl; body(x, py, 0, sl / 2, 1.8, 5.2, 2);
        for (let j = 0; j < 3; j++) { cyl(x, py, (j - 1) * 3.6, 1.6, sl, 0, cols[j]); cyl(x - sl / 2 + .3, py, (j - 1) * 3.6, 1.9, .45, 0, P.dark); }
        glo(x, py - 1.75, 0, 2.6, .2, .9, H.so, .9);
        body(x, 22.8, 0, sl / 2, 2.4, 4.8); // truss over the mains
        for (const sz of [-1, 1]) { box(x, 24.8, sz * 4.4, sl, .8, .8, P.steel); box(x - sl / 2 + .4, 22.6, sz * 4.4, .7, 4.4, .7, P.steel); beam(x - sl / 2, 20.6, sz * 4.4, x + sl / 2, 24.6, sz * 4.4, .55, P.steel); glo(x, 25.35, sz * 4.4, sl * .5, .2, .2, k % 2 ? H.cy : H.so, .8); }
        box(x, 20.6, 0, sl, .3, 2.4, P.dark); box(x, 24.8, 0, .6, .6, 8.8, P.steel);
        if (k === 2 || k === 3) { box(x, 22.2, 0, 3.4, 2.8, 2.8, P.dark); glo(x, 22.5, 1.45, 2.6, 1.1, .15, H.so); glo(x, 22.5, -1.45, 2.6, 1.1, .15, H.so); }
      }
      brace(sgn * (X - .9), 8, 0, sgn); done(26, 0, py, 0);
    },
    tower(cd) { // showpiece: a tower block already leaning toward the channel
      site(cd, 5, .11); S.show = true; D.show = S; S.cx = 9; const dp = S.depth, tiers = 8;
      body(9, -dp / 2, 0, 8.4, dp / 2, 11.4, 1); box(9, -dp / 2, 0, 16.8, dp, 22.8, P.conc);
      for (let k = 0; k < 14; k++) glo(.58, -3 - dsRnd() * 24, (dsRnd() - .5) * 18, .25, 1.4, 3.6, win(), .22);
      for (let t = 0; t < tiers; t++) for (const ix of [0, 1]) for (const iz of [0, 1]) {
        if (t === tiers - 1 && ix === 1 && iz === 0) continue; // a bite already missing from the top corner
        const x = 5 + ix * 8, y = t * 7.5 + 3.75, z = (iz - .5) * 11; body(x, y, z, 4, 3.75, 5.5);
        box(x, y, z, 8, 7.5, 11, (t + ix + iz) % 3 ? P.conc : P.pale); box(x, y - 3.5, z, 8.3, .5, 11.3, P.dark);
        const xf = ix ? 17.13 : .87, zf = z + (iz ? 5.63 : -5.63);
        for (const row of [-1.2, 2.3]) {
          for (const sg of [-2.6, 2.6]) if (dsRnd() < .55) glo(xf, y + row, z + sg, .25, 1.5, 4.4, win(), .16 + dsRnd() * .3);
          for (const sg of [-1.9, 1.9]) if (dsRnd() < .5) glo(x + sg, y + row, zf, 3.2, 1.5, .25, win(), .16 + dsRnd() * .3);
        }
        if (!ix && iz && t >= 2 && t <= 6) { // vertical sign fin on the channel face, abstract glyph bars
          box(-.5, y, 8.6, 2.6, 7.5, .5, P.dark);
          for (const gy of [-2.4, 0, 2.4]) for (const sz of [-1, 1]) { const w = .7 + dsRnd() * 1.5; glo(-.5 + (dsRnd() - .5) * (2.2 - w), y + gy, 8.6 + sz * .32, w, 1.2 + dsRnd() * .6, .12, H.cy, .8); }
        }
      }
      const ty = tiers * 7.5; body(5, ty + 1.8, 2, 4, 1.8, 5); box(5, ty + 1.8, 2, 8, 3.6, 10, P.dark); glo(.9, ty + 2, 2, .25, 1.2, 8, H.so, .6);
      body(11, ty + 2.4, 6, 2.7, 2.4, 2.7); cyl(11, ty + 2.4, 6, 2.6, 4.4, 1, P.teal); for (const a of [-1, 1]) box(11 + a * 1.6, ty + .3, 6, .4, .6, 4, P.steel);
      body(4, ty + 9, 5, .6, 5.4, .6); box(4, ty + 9, 5, .6, 10.8, .6, P.steel); box(4, ty + 11, 5, 3, .3, .3, P.steel); pulse(glo(4, ty + 14.8, 5, 1.5, 1.5, 1.5, H.al), 2);
      brace(1, 10, 0, S.side); done(ty + 15, 0, 9, 0); S.target.r = 20;
    },
    ctower(lm) { // landmark: airfield control tower, slim shaft with a flared glass cab, radar bar and mast
      const h = clamp(+lm.h || 44, 24, 90), W = 6.4, cx = 5.2, cabY = h - 15; siteAt(lm, 'ctower', cx); const tiers = Math.max(2, Math.round((cabY - 5.2) / 6)), th = (cabY - 5.2) / tiers;
      body(cx, -1.5, 0, 7, 1.5, 7, 1); box(cx + 1, -1.5, 0, 14, 3, 13, P.conc);
      body(cx + 1.2, 2.6, 0, 6.3, 2.6, 6); box(cx + 1.2, 2.6, 0, 12.6, 5.2, 12, P.sand); box(cx + 1.2, 5.4, 0, 13.2, .5, 12.6, P.dark); glo(cx - 5.2, 3, 0, .25, 1.3, 8, H.so, .5);
      for (let k = 0; k < tiers; k++) {
        const y = 5.2 + (k + .5) * th; body(cx, y, 0, W / 2, th / 2, W / 2); box(cx, y, 0, W, th, W, k === tiers - 1 ? P.rust : k % 2 ? P.pale : P.sand); box(cx, y - th / 2 + .25, 0, W + .5, .5, W + .5, P.dark); glo(cx - W / 2 - .08, y, 0, .2, th * .5, 1.1, H.cy, .5);
      }
      for (const ix of [-1, 1]) for (const iz of [-1, 1]) {
        const x = cx + ix * 3.3, z = iz * 3.3; body(x, cabY + 3.4, z, 3.3, 3.4, 3.3); box(x, cabY + .4, z, 7.4, .8, 7.4, P.dark); box(x, cabY + 3.2, z, 5.6, 4.8, 5.6, P.steel); box(x, cabY + 6.2, z, 6.9, .8, 6.9, P.pale);
        glo(cx + ix * 6.15, cabY + 3.5, z, .25, 2.6, 5.4, H.cy, .8); glo(x, cabY + 3.5, iz * 6.15, 5.4, 2.6, .25, H.cy, .8);
      }
      body(cx, cabY + 8, 0, 2.4, 1.4, 2.4); box(cx - 1.2, cabY + 7.6, 1, 2.4, 2, 2.4, P.steel); box(cx + 1.2, cabY + 8.6, -1, 4, .5, 1.4, P.pale); box(cx + 1.2, cabY + 7.5, -1, .4, 1.8, .4, P.steel);
      const my = cabY + 6.6, ml = Math.max(4, h - my); body(cx + 1.5, my + ml / 2, 1.5, .5, ml / 2, .5); box(cx + 1.5, my + ml / 2, 1.5, .5, ml, .5, P.steel); pulse(glo(cx + 1.5, my + ml + .6, 1.5, 1.3, 1.3, 1.3, H.al), 2);
      if (S.far < 14) brace(cx - W / 2, 9, 0, S.side); done(my + ml + 1, cx - W / 2, 8, 0);
    },
    tailfin(lm) { // landmark: scrapped airliner. Rear fuselage on the ground, swept fin standing broadside to the approach, tailplanes.
      const h = clamp(+lm.h || 20, 12, 40), k = h / 20, cx = 10.5 * k; siteAt(lm, 'tailfin', cx); const fr = 2.9 * k, fy = fr * .9, liv = [P.rust, P.teal, P.haz][dsRnd() * 3 | 0];
      body(cx, -1, 0, cx + 1, 1, 6 * k, 1); box(cx, -1.2, 0, 21 * k + 2, 2, 9 * k, P.sand);
      body(8 * k, fy, 0, 6 * k, fr, fr, 2); cyl(8 * k, fy, 0, fr, 12 * k, 0, P.alu); cyl(2.1 * k, fy, 0, fr * .93, .4, 0, P.dark); for (const sz of [-1, 1]) box(8 * k, fy + .3 * k, sz * fr * .96, 11 * k, .5 * k, .3, liv);
      body(17.5 * k, fy + .5 * k, 0, 3.5 * k, fr * .7, fr * .7, 2); cyl(17.5 * k, fy + .5 * k, 0, fr * .68, 7 * k, 0, P.alu); cyl(21.2 * k, fy + .6 * k, 0, fr * .34, 1.2 * k, 0, P.dark);
      const n = 5, y0 = fy + fr * .8, sh = (h - y0) / n, sw = Math.atan2(6.3 * k, h - y0);
      for (let j = 0; j < n; j++) {
        const f = (j + .5) / n, ch = lerp(10, 4.4, f) * k, x = lerp(11.5, 17.8, f) * k, y = y0 + (j + .5) * sh; body(x, y, 0, ch / 2, sh / 2, .6 * k, 2);
        tilt(x, y, 0, ch * Math.cos(sw), sh / Math.cos(sw) + .05, 1.1 * k, j >= n - 2 ? liv : P.alu, -sw); tilt(x + ch * .34, y, 0, .25, sh / Math.cos(sw), 1.16 * k, P.dark, -sw);
        if (j === n - 1) pulse(glo(x + .5 * k, h + .4, 0, .8, .8, .8, H.al), 2);
      }
      for (const sz of [-1, 1]) { const z = sz * (fr * .6 + 4.2 * k); body(16.5 * k, fy + fr * .5, z, 2.6 * k, .4 * k, 4.2 * k, 2); box(16.5 * k, fy + fr * .5, z, 5.2 * k, .5 * k, 8.4 * k, P.alu); box(17 * k, fy + fr * .5, z + sz * 3.7 * k, 4 * k, .56 * k, k, liv); }
      if (S.far < 14) brace(2.2 * k, fy, 0, S.side); done(h + 1, 2 * k, fy + 2, 0);
    },
    hangar(lm) { // landmark: steel-framed hangar, pitched roof, tall door panels facing the track
      const h = clamp(+lm.h || 16, 9, 30), Dp = h * 1.7, Ln = h * 2.2, cx = Dp / 2; siteAt(lm, 'hangar', cx); const bays = 4, bl = Ln / bays, eave = h * .62, ra = Math.atan2(h - eave, cx), rl = cx / Math.cos(ra) + .4;
      body(cx, -1, 0, cx + .5, 1, Ln / 2 + .5, 1); box(cx, -1, 0, Dp + 1, 2, Ln + 1, P.conc);
      for (let j = 0; j < bays; j++) for (const ix of [0, 1]) {
        const z = -Ln / 2 + (j + .5) * bl, sgx = ix ? -1 : 1, x0 = ix ? Dp : 0, xm = cx - sgx * cx / 2; body(xm, h / 2, z, cx / 2, h / 2, bl / 2);
        if (ix) box(Dp - .25, eave / 2, z, .5, eave, bl, P.rust); else { box(.25, eave * .52, z, .5, eave * .9, bl * .84, j % 2 ? P.pale : P.sand); box(.25, eave - .4, z, .7, .8, bl, P.dark); }
        tilt(xm, (eave + h) / 2, z, rl, .45, bl, j % 2 ? P.pale : P.alu, sgx * ra);
        box(x0 + sgx * .7, eave / 2, z - bl / 2 + .35, .8, eave, .7, P.steel); beam(x0 + sgx * .7, eave, z - bl / 2 + .35, cx, h - .4, z - bl / 2 + .35, .6, P.steel); glo(xm, eave - 1.2, z, 1.8, .3, 1.8, H.so, .7);
      }
      for (const sz of [-1, 1]) for (const ix of [0, 1]) { const xm = cx + (ix ? 1 : -1) * cx / 2; body(xm, h * .4, sz * Ln / 2, cx / 2, h * .4, .5); box(xm, eave / 2, sz * Ln / 2, cx, eave, .5, P.rust); box(cx + (ix ? 1 : -1) * cx * .3, eave + (h - eave) * .3, sz * Ln / 2, cx * .6, (h - eave) * .6, .5, P.rust); }
      body(cx, h + 2.2, 0, .5, 2.4, .5); box(cx, h + 2, 0, .4, 4.4, .4, P.steel); pulse(glo(cx, h + 4.6, 0, 1.1, 1.1, 1.1, H.al), 2);
      if (S.far < 14) brace(.3, eave * .5, 0, S.side); done(h + 5, 0, eave * .6, 0);
    },
    wtower(lm) { // landmark: water tower, a banded tank on four braced legs
      const h = clamp(+lm.h || 50, 24, 80), cx = 8; siteAt(lm, 'wtower', cx); const tankH = Math.min(15, h * .3), legTop = h - tankH - 3, tiers = Math.max(2, Math.round(legTop / 10)), th = legTop / tiers;
      body(cx, -1.5, 0, 7.5, 1.5, 7.5, 1); for (const ix of [-1, 1]) for (const iz of [-1, 1]) box(cx + ix * 5.5, -1.5, iz * 5.5, 2.6, 3, 2.6, P.conc);
      for (let t = 0; t < tiers; t++) for (const iz of [-1, 1]) {
        const y = (t + .5) * th, z = iz * 5.5; body(cx, y, z, 6.2, th / 2, .9); for (const ix of [-1, 1]) box(cx + ix * 5.5, y, z, 1, th, 1, P.steel);
        beam(cx - 5.5, y - th / 2 + .3, z, cx + 5.5, y + th / 2 - .3, z, .5, P.steel); beam(cx + 5.5, y - th / 2 + .3, z, cx - 5.5, y + th / 2 - .3, z, .5, P.steel); box(cx, y + th / 2 - .3, z, 12, .6, .8, P.dark);
        if (iz > 0) cyl(cx, y, 0, .9, th, 1, P.rust);
      }
      body(cx, legTop + .5, 0, 7.8, .5, 7.8); cyl(cx, legTop + .5, 0, 8.2, 1, 1, P.dark);
      for (let d = 0; d < 2; d++) { const y = legTop + 1 + (d + .5) * tankH / 2; body(cx, y, 0, 7.6, tankH / 4, 7.6); cyl(cx, y, 0, 7.6, tankH / 2, 1, d ? P.pale : P.sand); cyl(cx, y + tankH / 4 - .25, 0, 7.85, .5, 1, P.rust); glo(cx - 7.72, y, 0, .3, tankH * .4, 1.4, H.cy, .8); }
      body(cx, h - .8, 0, 6, 1.4, 6); cyl(cx, h - 1.5, 0, 7.8, .7, 1, P.dark); cyl(cx, h - .5, 0, 4.5, 1.2, 1, P.rust); box(cx, h + 1.6, 0, .4, 3, .4, P.steel); pulse(glo(cx, h + 3.4, 0, 1.2, 1.2, 1.2, H.al), 2);
      if (S.far < 14) brace(cx - 5.5, 8, -5.5, S.side); done(h + 4, cx - 7.6, legTop * .5, 0);
    },
    rooffin(lm) { // landmark: tail fin of a hull the track runs through. Only the fin is built, standing on the hull roof; it goes over the side.
      const g = lmGeo(lm), i = g.i, topY = tr.P[i].y + tr.R[i] * (1 - Math.cos(Math.min(g.A, PI))) + .2, hh = clamp((+lm.h || 60) - (topY - g.p.y), 12, 60), k = hh / 17, liv = [P.rust, P.teal, P.haz][dsRnd() * 3 | 0];
      const X = g.bx.clone(), Z = V().crossVectors(X, dsUp), O = tr.P[i].clone().addScaledVector(X, -1.2 * k); O.y = topY; const M = new T3.Matrix4().makeBasis(X, dsUp, Z); M.setPosition(O);
      mkS('rooffin', i, 1, M, Z, 3, floor); S.lm = true; S.cx = 1.2 * k; S.far = 0; S.reach = 999; const n = 5, sh = hh / n, sw = Math.atan2(6.3 * k, hh);
      body(1.2 * k, .6 * k, 2 * k, 1.2 * k, .7 * k, 8 * k); box(1.2 * k, .5 * k, 2 * k, 2 * k, 1.2 * k, 16 * k, P.alu); // dorsal fairing
      for (let j = 0; j < n; j++) {
        const f = (j + .5) / n, ch = lerp(10, 4.4, f) * k, z = lerp(0, 6.3, f) * k, y = (j + .5) * sh; body(1.2 * k, y, z, .6 * k, sh / 2, ch / 2, 2);
        tilt(1.2 * k, y, z, 1.1 * k, sh / Math.cos(sw) + .05, ch * Math.cos(sw), j >= n - 2 ? liv : P.alu, sw, 1); if (j === n - 1) pulse(glo(1.2 * k, hh + .4, z + .5 * k, .9, .9, .9, H.al), 2);
      }
      done(hh + 1, 1.2 * k, hh * .3, 0);
      for (let d = 0; d <= 36 && !S.aim; d++) for (const sg of [1, -1]) { const j = mod(i + sg * d, tr.n); if (tr.A[j] < 2.4) { S.aim = .7; S.aimS = j * tr.ds; S.aimA = tr.A[j]; break; } } // the nearest open stretch within 90 m takes the pieces
    },
    shed(lm) { // landmark: the hangar the track drives through. Portal frames straddle the channel; roof and cladding hang off them.
      const g = lmGeo(lm); site({ i: g.i, side: 0, type: 'shed' }, 0); S.lm = true; S.floor = g.p.y - .5; S.lean = .2;
      const lipH = Math.max(0, S.M.elements[13] - g.p.y), top = clamp((+lm.h || 30) - lipH, 16, 40), eave = Math.max(12, top * .6), X = S.legX = S.half + 6, bays = 4, bl = 9.5, Ln = bays * bl, ra = Math.atan2(top - eave, X), rl = X / Math.cos(ra) + .5, sgn = g.i % 32 ? 1 : -1; S.legTop = eave;
      for (const sg of [-1, 1]) { body(sg * X, -lipH / 2 - .5, 0, 1, lipH / 2 + .5, Ln / 2 + 1, 1); for (let j = 0; j <= bays; j++) box(sg * X, -lipH / 2 - .5, -Ln / 2 + j * bl, 1.2, lipH + 1, 1.2, P.steel); box(sg * (X + .5), -lipH / 2 - .5, 0, .4, lipH + 1, Ln, P.rust); }
      for (let j = 0; j < bays; j++) for (const sg of [-1, 1]) {
        const z = -Ln / 2 + (j + .5) * bl, zc = z - bl / 2; body(sg * X, eave / 2, z, 1.2, eave / 2, bl / 2).leg = sg;
        box(sg * X, eave / 2, zc, 1.2, eave, 1.2, P.steel); if (j === bays - 1) box(sg * X, eave / 2, z + bl / 2, 1.2, eave, 1.2, P.steel); box(sg * (X + .5), eave / 2, z, .4, eave, bl, j % 2 ? P.rust : P.sand); glo(sg * (X - .7), eave * .55, z, .2, 3, .6, H.so, .7);
        body(sg * X / 2, (eave + top) / 2, z, X / 2, (top - eave) / 2 + 1, bl / 2); tilt(sg * X / 2, (eave + top) / 2 + .5, z, rl, .45, bl, j % 2 ? P.pale : P.alu, -sg * ra);
        beam(sg * X, eave, zc, 0, top - .3, zc, .8, P.steel); if (j === bays - 1) beam(sg * X, eave, z + bl / 2, 0, top - .3, z + bl / 2, .8, P.steel); glo(sg * X * .45, eave + (top - eave) * .55 - 1, z, 2, .3, 2, H.so, .8);
        if (!j && sg > 0) { box(0, top + 1.6, z, .4, 3, .4, P.steel); pulse(glo(0, top + 3.4, z, 1.2, 1.2, 1.2, H.al), 2); }
      }
      brace(sgn * (X - .9), 9, 0, sgn); done(top + 4, 0, eave, 0);
    },
    scaffold(lm) { // street: tube scaffolding up a building front. Boarded lifts, netting on some bays, hoarding along the pavement. Topples into the road in frames.
      const h = clamp(+lm.h || 19, 9, 32), secs = Math.max(2, Math.round(h / 6.3)), lh = h / secs / 2, bays = clamp(Math.round((+lm.w || 24) / 4.8), 2, 8), bl = 4.8, Ln = bays * bl, Dp = 2.6;
      siteAt(lm, 'scaffold', Dp / 2, 3.6, true); S.mir = mirY; S.keepMax = 5; S.bigMax = 0; S.shard = true; // the back standards stand 6.2 m outside the kerb, against a facade on the 6.5 m building line
      for (let j = 0; j < bays; j++) for (let v = 0; v < secs; v++) {
        const z = -Ln / 2 + (j + .5) * bl, y0 = v * 2 * lh, yc = y0 + lh, last = j === bays - 1, dg = j % 2 ? -1 : 1, hsh = (j * 7 + v * 13 + S.i) % 5; body(Dp / 2, yc, z, Dp / 2, lh, bl / 2, 2);
        for (const d of [1, 2]) { const y = y0 + d * lh; box(Dp / 2, y - .06, z, Dp - .3, .12, bl - .1, P.wood); for (const x of [.1, Dp - .1]) box(x, y - .2, z, .14, .14, bl, P.zinc); box(.06, y + .2, z, .06, .32, bl - .2, P.haz); box(.1, y + 1.05, z, .1, .1, bl, P.zinc); box(Dp / 2, y - .2, z - bl / 2 + .1, Dp, .12, .12, P.zinc); }
        for (const x of [.1, Dp - .1]) { box(x, yc, z - bl / 2 + .1, .2, 2 * lh, .2, P.zinc); if (last) box(x, yc, z + bl / 2 - .1, .2, 2 * lh, .2, P.zinc); }
        beam(.1, y0 + .2, z + dg * (bl / 2 - .2), .1, y0 + 2 * lh - .3, z - dg * (bl / 2 - .2), .13, P.zinc);
        if (!v) { box(-.08, 1.25, z, .1, 2.5, bl - .06, j % 2 ? P.sign : P.dark); glo(-.15, 2.25, z, .05, .2, bl - .6, H.am, .45); if (!j || last) pulse(glo(-.1, 2.85, z + (j ? 1 : -1) * (bl / 2 - .25), .4, .4, .4, H.al), 2); }
        else if (hsh < 3) box(-.04, yc, z, .05, 2 * lh - .3, bl - .25, hsh ? P.net : P.pale);
        if (hsh === 4 || (v === secs - 1 && !(j % 2))) glo(.32, y0 + 2 * lh - .75, z, .3, .3, 1, H.wh, .9);
      }
      done(h + 1.1, 0, Math.min(8, h * .45), 0); S.aim = 0; S.k = .8; for (const b of S.bodies) b.brk = .3 + dsRnd() * .25; // a plain, slow topple that holds together most of the way down: it lays itself across the lanes on its own side, the far kerb stays the way round
    },
    sgantry(lm) { // street: sign gantry (or a roadworks portal) over the carriageway, a leg on each pavement. Comes down across every lane.
      const g = lmGeo(lm), rw = lm.kind === 'roadworks'; site({ i: g.i, side: 0, type: 'sgantry' }, 0); S.lm = true; S.mir = mirY; S.floor = S.M.elements[13] - .5; S.lean = .2; S.keepMax = 4; S.bigMax = 0; S.shard = true;
      const X = S.legX = S.half + 3.9, y1 = 10.4, bh = rw ? 1.4 : 1.9, L = 2 * X + 1.6, ns = 6, sl = L / ns, cA = rw ? P.haz : P.zinc, zf = 1.2; S.legTop = y1;
      for (const sg of [-1, 1]) for (const lv of [0, 1]) {
        const y0 = lv * y1 / 2; body(sg * X, y0 + y1 / 4, 0, .5, y1 / 4, 1.5).leg = sg; for (const sz of [-1, 1]) box(sg * X, y0 + y1 / 4, sz * 1.1, .34, y1 / 2, .34, cA);
        beam(sg * X, y0 + .2, lv ? 1.1 : -1.1, sg * X, y0 + y1 / 2 - .2, lv ? -1.1 : 1.1, .2, cA); box(sg * X, y0 + y1 / 2 - .15, 0, .3, .3, 2.5, cA);
        if (!lv) { box(sg * X, .45, 0, 1.5, .9, 3.4, P.conc); for (const q of [-1, 0, 1]) glo(sg * (X - .78), .5, q * 1.05, .06, .5, .55, q ? H.wh : H.al, .5); pulse(glo(sg * X, 1.25, zf + .5, .32, .32, .32, H.am), 2); }
      }
      for (let k = 0; k < ns; k++) {
        const x = -L / 2 + (k + .5) * sl, cy = y1 + bh / 2; body(x, cy, 0, sl / 2, bh / 2 + .1, 1.2, 2);
        for (const sz of [-1, 1]) { for (const yy of [y1, y1 + bh]) box(x, yy, sz * .95, sl, .26, .26, cA); beam(x - sl / 2 + .1, y1, sz * .95, x + sl / 2 - .1, y1 + bh, sz * .95, .16, cA); }
        box(x - sl / 2 + .15, cy, 0, .2, bh, 2.1, cA); if (k === ns - 1) box(x + sl / 2 - .15, cy, 0, .2, bh, 2.1, cA);
        if (!k || k === ns - 1) continue; // the four middle sections hang over the lanes
        if (rw) { // roadworks: red and white boards, a lane-closed cross, amber beacons
          for (let q = -2; q <= 2; q++) { if (q & 1) box(x + q * 1.05, cy, zf, 1.05, 1.1, .1, P.red); else glo(x + q * 1.05, cy, zf, 1.05, 1.1, .1, H.wh, .32); }
          if (k % 2) { box(x, y1 - .85, zf - .2, 1.5, 1.5, .25, P.dark); for (const e of [-1, 1]) beam(x - .5, y1 - .85 - e * .5, zf, x + .5, y1 - .85 + e * .5, zf, .2, H.al, 2); }
          pulse(glo(x + sl * .3, y1 + bh + .35, zf - .2, .4, .4, .4, H.am), 2, k * 1.7);
        } else { // signs: a board per lane with a lane arrow, a route patch and two bars of lettering, all abstract
          const sy = cy + .9; box(x, sy, zf, sl - .9, 3.5, .14, P.sign); glo(x, sy + 1.68, zf + .02, sl - 1, .1, .14, H.wh, .5); glo(x, sy - 1.68, zf + .02, sl - 1, .1, .14, H.wh, .5);
          glo(x - sl * .22, sy + 1.05, zf + .08, 1.1, .55, .05, k % 2 ? H.am : H.gr, .55); glo(x + .5, sy + 1.15, zf + .08, 2.3, .22, .05, H.wh, .7); glo(x + .2, sy + .7, zf + .08, 1.7, .22, .05, H.wh, .7);
          glo(x, sy - .35, zf + .08, .3, 1.3, .05, H.wh, .9); for (const e of [-1, 1]) beam(x, sy - 1.3, zf + .08, x + e * .7, sy - .6, zf + .08, .26, H.wh, 2);
          box(x, y1 - .7, zf - .2, 1.1, 1.1, .25, P.dark); if (k === 2) for (const e of [-1, 1]) beam(x - .32, y1 - .7 - e * .32, zf, x + .32, y1 - .7 + e * .32, zf, .16, H.al, 2); else { glo(x, y1 - .6, zf, .16, .55, .05, H.gr); for (const e of [-1, 1]) beam(x, y1 - 1.02, zf, x + e * .3, y1 - .72, zf, .16, H.gr, 2); }
        }
      }
      done(y1 + bh + (rw ? .6 : 2.7), 0, y1, 0);
    },
    shelter(lm) { // street: bus shelter on the pavement. Glazed back, lit soffit and end panel, a stop flag on a pole. Its pieces are small: drag only.
      const W = 1.6, Ln = 4.6; siteAt(lm, 'shelter', W / 2, 1); S.mir = mirY;
      for (const sz of [-1, 1]) {
        const z = sz * Ln / 4; body(W / 2, 1.4, z, W / 2, 1.4, Ln / 4); box(W / 2 - .15, 2.7, z, W + .5, .1, Ln / 2, P.dark); glo(W / 2 - .15, 2.62, z, W, .05, Ln / 2 - .3, H.wh, .5);
        for (const x of [.1, W - .1]) box(x, 1.33, z + sz * (Ln / 4 - .08), .09, 2.66, .09, P.dark); glo(W - .06, 1.5, z, .04, 1.9, Ln / 2 - .2, H.cy, .05); box(W - .4, .5, z, .42, .08, Ln / 2 - .4, P.red);
      }
      body(W / 2, 1.35, Ln / 2 + .12, W / 2, 1.1, .12); box(W / 2, 1.35, Ln / 2 + .12, W - .2, 2.2, .14, P.dark); for (const sz of [-1, 1]) glo(W / 2, 1.4, Ln / 2 + .12 + sz * .08, W - .45, 1.75, .03, H.wh, .65);
      body(.2, 1.7, -Ln / 2 - .9, .3, 1.7, .3); box(.2, 1.6, -Ln / 2 - .9, .1, 3.2, .1, P.dark); glo(.2, 3.05, -Ln / 2 - .9, .06, .5, .6, H.am, .9);
      done(3.4, 0, 1.6, 0); S.aim = .9; S.aimW = .7; S.target.r = 3; // too low to fall into the road: a blast throws the pieces there
    },
    phonebox(lm) { // street: a red call box, lit from inside. One piece: a blast throws it into the road, where it only drags.
      siteAt(lm, 'phonebox', .48, 1); S.mir = mirY; body(.48, 1.25, 0, .48, 1.25, .48); box(.48, 1.2, 0, .95, 2.4, .95, P.red); box(.48, 2.46, 0, 1.02, .12, 1.02, P.red);
      for (const a of [0, 1, 2, 3]) { const dx = [1, -1, 0, 0][a], dz = [0, 0, 1, -1][a]; glo(.48 + dx * .48, 1.3, dz * .48, dz ? .7 : .03, 1.5, dx ? .7 : .03, H.wh, .32); glo(.48 + dx * .49, 2.22, dz * .49, dz ? .8 : .03, .16, dx ? .8 : .03, H.wh, .8); }
      done(2.6, 0, 1.3, 0); S.aim = 1; S.aimW = .7; S.target.r = 2;
    },
    generic(lm) { // landmark of a kind this module does not know: a plain service tower of the stated height
      const h = clamp(+lm.h || 36, 16, 90), W = 7, cx = 4.5, capY = h - 8; siteAt(lm, 'generic', cx); const tiers = Math.max(2, Math.round(capY / 6)), th = capY / tiers;
      body(cx, -1.5, 0, 5, 1.5, 5, 1); box(cx, -1.5, 0, 10, 3, 10, P.conc);
      for (let k = 0; k < tiers; k++) { const y = (k + .5) * th; body(cx, y, 0, W / 2, th / 2, W / 2); box(cx, y, 0, W, th, W, k % 2 ? P.conc : P.sand); box(cx, y - th / 2 + .3, 0, W + .6, .6, W + .6, P.dark); if (dsRnd() < .7) glo(cx - W / 2 - .1, y + .5, 0, .3, 1.1, W * .6, H.so, .6); }
      for (const ix of [-1, 1]) for (const iz of [-1, 1]) { const x = cx + ix * 2.4, z = iz * 2.4; body(x, capY + 2.5, z, 2.4, 2.5, 2.4); box(x, capY + 2.5, z, 4.8, 5, 4.8, P.dark); glo(cx + ix * 4.85, capY + 3, z, .25, 1.2, 4, H.cy); glo(x, capY + 3, iz * 4.85, 4, 1.2, .25, H.cy); }
      body(cx, capY + 6.5, 0, .4, 1.5, .4); box(cx, capY + 6.5, 0, .5, 3, .5, P.steel); pulse(glo(cx, capY + 8.4, 0, 1.2, 1.2, 1.2, H.al), 2);
      if (S.far < 14) brace(cx - W / 2, 7, 0, S.side); done(h + 1, cx - W / 2, 7, 0);
    },
  };
  // landmarks handed over by the track come first and the tallest becomes the showpiece; procedural structures then make the count up
  const src = Array.isArray(tr.landmarks) ? tr.landmarks : def.landmarks, lms = Array.isArray(src) ? src.filter(l => l && l.pos && isFinite(dsLmPos(l).lengthSq())).slice(0, 40) : [];
  const kinds = new Map([['tower', 'ctower'], ['tailfin', 'tailfin'], ['hangar', 'hangar'], ['watertower', 'wtower'], ['scaffold', 'scaffold'], ['gantry', 'sgantry'], ['roadworks', 'sgantry'], ['shelter', 'shelter'], ['phonebox', 'phonebox']]);
  const street = new Set(['scaffold', 'sgantry', 'shelter', 'phonebox']), isles = SD.hazards.filter(h => h && h.kind !== 'debris' && h.kind !== 'mine' && isFinite(h.s)).map(h => h.s); // obstacles the track itself published: a traffic island
  const streetOK = i => { // street furniture keeps out of the grid, tunnels and their mouths, route forks and merges, and away from islands
    const s = i * tr.ds, gap = a => Math.abs(mod(s - a + tr.len / 2, tr.len) - tr.len / 2); if (s < 100 || s > tr.len - 70 || isles.some(a => gap(a) < 60)) return false;
    for (const sp of tr.spurs || []) if (gap(sp.a) < 60 || gap(sp.b) < 60) return false;
    for (let d = -12; d <= 12; d += 4) if (tr.A[mod(i + d, tr.n)] > .5) return false; return true; };
  for (const lm of lms) {
    const g = lmGeo(lm); let ty = kinds.get(lm.kind) || 'generic'; if (street.has(ty) && !streetOK(g.i)) continue;
    if (g.over && ty === 'tailfin' && g.A >= 2) ty = 'rooffin'; else if (g.over && ty === 'hangar' && g.A < 1.6 && tr.N[g.i].y > .95) ty = 'shed'; // standing on the track itself: fin on the hull roof, hangar astride the channel
    types[ty](lm); S.ghost = def.dsGhost === true || lm.ghost === true; S.pick = lm.show === true; S.target.kind = lm.kind || 'tower'; }
  if (D.structs.length) { let tall = D.structs[0]; for (const st of D.structs) if (st.pick ? !tall.pick : !tall.pick && (st.top > tall.top + .01 || (st.top > tall.top - .01 && st.s > tall.s))) tall = st; tall.show = true; tall.target.r = Math.max(tall.target.r, 20); D.show = tall; } // the showpiece: the one the def marks `show`, else the tallest (of equals, the last before the finish: one just past the line would give the final-lap leader no warning)
  const fill = !lms.length ? undefined : def.dsProcedural === false ? 0 : Math.max(0, 8 - lms.length);
  if (fill !== 0) for (const cd of dsPlan(tr, floor, { show: !lms.length, want: fill, avoid: D.structs.map(st => st.i) })) types[cd.type](cd);

  // rubble pool: single lit boxes, sized and coloured when a body shatters
  S = null; for (let k = 0; k < dsNRUB; k++) { const b = dsMkBody(null, 0, 0, 0, 1, 1, 1); b.rub = true; b.st = 6; b.parts.push({ kind: 0, idx: D.cnt[0]++, mi: -1, col: new T3.Color(), k: 1, lm: new T3.Matrix4() }); D.rub.push(b); }
  D.mesh = [new T3.InstancedMesh(dsBoxG, dsLit, Math.max(1, D.cnt[0])), new T3.InstancedMesh(dsCylG, dsLit, Math.max(1, D.cnt[1])), new T3.InstancedMesh(dsBoxG, dsGlowMat, Math.max(1, D.cnt[2]))];
  for (const m of D.mesh) { m.frustumCulled = false; m.instanceMatrix.setUsage(T3.DynamicDrawUsage); m.setMatrixAt(0, dsNone); m.setColorAt(0, dsCol.setRGB(0, 0, 0)); D.group.add(m); }
  return D;
}

/* ---------- instance writes ---------- */
function dsWrite(D, b) {
  dsMa.compose(b.pos, b.q, dsUnit); D.dirty = true;
  for (const p of b.parts) {
    const m = D.mesh[p.kind], e = dsMb.multiplyMatrices(dsMa, p.lm).elements; m.setMatrixAt(p.idx, dsMb); if (p.mi < 0) continue;
    if (b.st === 5) { m.setMatrixAt(p.mi, dsNone); continue; } // a piece sinking into the road has no reflection left
    e[1] = -e[1]; e[9] = -e[9]; e[4] = -e[4]; e[6] = -e[6]; e[13] = 2 * b.S.mir - e[13]; m.setMatrixAt(p.mi, dsMb); // the same box mirrored in the wet road: flip Y in the world and in the box
  }
}
function dsHide(D, b) { for (const p of b.parts) { D.mesh[p.kind].setMatrixAt(p.idx, dsNone); if (p.mi >= 0) D.mesh[p.kind].setMatrixAt(p.mi, dsNone); } D.dirty = true; }
function dsInk(D, p, col) { const m = D.mesh[p.kind]; m.setColorAt(p.idx, col); if (p.mi >= 0) m.setColorAt(p.mi, col); }
function dsTint(p, lf) { // colour of a glow part at light factor lf: HDR lamp at night, glass or paint under the sun (fire always burns)
  return dsDay && !p.fire ? dsCol.copy(p.col === dsHOT.al ? dsDAYPAINT : dsDAYGLASS).multiplyScalar(Math.min(1, .6 + .5 * p.k) * (.55 + .45 * Math.min(1, lf))) : dsCol.copy(p.col).multiplyScalar(p.k * lf);
}
function dsGlow(D, b, lf) { for (const p of b.parts) if (p.kind === 2) dsInk(D, p, dsTint(p, lf)); }
function dsPose(b) { const S = b.S; dsQa.setFromAxisAngle(S.axis, S.ang); b.pos.copy(b.rest).sub(S.pivot).applyQuaternion(dsQa).add(S.pivot); b.q.copy(dsQa).multiply(S.q); }
function dsUnhaz(D, b) {
  const H = SD.hazards, k = H.indexOf(b.hz), j = D.haz.indexOf(b);
  if (k >= 0) { H[k] = H[H.length - 1]; H.pop(); } if (j >= 0) { D.haz[j] = D.haz[D.haz.length - 1]; D.haz.pop(); }
}
function dsGone(D, b) { dsUnhaz(D, b); b.st = 6; dsHide(D, b); }
function dsRestore(D, S) { // put one structure back together
  S.st = 0; S.ang = S.om = S.t = 0; S.left = S.kept = S.bigs = 0; S.arm = true; S.target.alive = true;
  for (const b of S.bodies) { if (b.hz) dsUnhaz(D, b); b.st = 0; b.n = 0; b.fl = 0; b.pos.copy(b.rest); b.q.copy(S.q); if (S.ghost) dsHide(D, b); else dsWrite(D, b); dsGlow(D, b, 1); for (const p of b.parts) if (p.kind < 2) dsInk(D, p, p.col); }
}
function dsReset(D) {
  for (const b of D.live) b.live = false; D.live.length = 0;
  for (const S of D.structs) dsRestore(D, S);
  for (const b of D.rub) { if (b.hz) dsUnhaz(D, b); b.st = 6; dsHide(D, b); }
  D.haz.length = 0; D.scripted = false; for (const m of D.mesh) if (m.instanceColor) m.instanceColor.needsUpdate = true;
}

/* ---------- collapse ---------- */
function dsCollapse(S, from) { // from: optional world position of the blast, decides which leg of a span gives way
  const D = dsCur; if (!D || !S || S.st) return false;
  S.st = 1; S.ang = 0; S.om = .16; S.t = 0; S.rum = 0; S.target.alive = false; S.left = 0;
  if (S.side) { S.pivot.set(.5, 0, 0).applyMatrix4(S.M); S.axis.copy(S.zAxis).applyAxisAngle(dsUp, (Math.random() - .5) * .5); }
  else {
    let sg = S.weak ? S.weak.sg : 1; if (from) { dsA.copy(from).sub(S.target.pos); sg = dsA.x * S.M.elements[0] + dsA.z * S.M.elements[2] < 0 ? -1 : 1; }
    S.pivot.set(-sg * S.legX, S.legTop, 0).applyMatrix4(S.M); S.axis.copy(S.zAxis).multiplyScalar(-sg);
    for (const b of S.bodies) if (!b.fixed && b.brk) b.brk = b.leg === sg ? .01 + Math.random() * .04 : b.leg ? .1 + Math.random() * .06 : .05 + .28 * (1 - Math.abs(b.c.x + sg * S.legX) / (2 * S.legX)) + Math.random() * .06;
  }
  for (const b of S.bodies) { if (b.fixed) continue; b.st = 1; b.n = 0; b.t = 0; b.life = 0; b.fl = .3 + Math.random() * 1.3; S.left++; if (!b.live) { b.live = true; D.live.push(b); } }
  const p = S.target.pos; dsSfx('collapse', 1.1, p); dsShake(p, .8, 340);
  for (let k = 0; k < 10; k++) dsPuff(S.pivot, 16, 5, .13, 3); dsSparks(S.weak ? S.weak.pos : S.pivot, 40, 2, 26, 12, 3.2, 1.3, .3);
  return true;
}
function dsLaneOK(D, s, th, hr, f) { // would a big block at (s, th) still leave a free lane at least 7.5 m wide across the surface?
  let m = 0; const need = 7.5 / f.R, A = Math.min(f.A, PI);
  dsIvL[m] = th - (hr + 1.2) / f.R; dsIvH[m++] = th + (hr + 1.2) / f.R;
  for (const b of D.haz) { if (!b.big || m >= 40) continue; const g = mod(b.s - s + track.len / 2, track.len) - track.len / 2; if (Math.abs(g) > 14 + hr + b.hr) continue; dsIvL[m] = b.th - (b.hr + 1.2) / f.R; dsIvH[m++] = b.th + (b.hr + 1.2) / f.R; }
  for (let a = -1; a < m; a++) { // a free gap can only start at the left edge or where a block ends
    const lo = a < 0 ? -A : dsIvH[a]; if (lo >= A) continue; let hi = A;
    for (let k = 0; k < m; k++) { if (dsIvL[k] <= lo + 1e-4 && dsIvH[k] > lo + 1e-4) { hi = lo; break; } if (dsIvL[k] > lo) hi = Math.min(hi, dsIvL[k]); }
    if (hi - lo >= need) return true;
  }
  return false;
}
function dsRubble(D, src, big) { // one pooled block thrown out of a shattering body
  const b = D.rub[D.rubNext]; D.rubNext = (D.rubNext + 1) % dsNRUB; if (b.hz) dsUnhaz(D, b);
  if (big) b.h.set(2.3 + Math.random() * 1.2, 1.2 + Math.random() * .8, 1.9 + Math.random() * 1.2); else if (src.S && src.S.shard) b.h.set(.8 + Math.random() * 1.3, .06 + Math.random() * .05, .1 + Math.random() * .16); else b.h.set(.5 + Math.random() * .9, .35 + Math.random() * .6, .5 + Math.random() * .9); // shard: boards and tubes, not masonry
  b.rad = b.h.length(); b.ext = Math.max(.6, Math.min(b.h.x, b.h.y, b.h.z)); b.hr = Math.max(b.h.x, b.h.z) * .9; b.big = big; b.S = src.S || null;
  const p = b.parts[0]; p.lm.makeScale(b.h.x * 2, b.h.y * 2, b.h.z * 2); let col = dsPAL.conc; for (let k = 0, n = src.parts.length, k0 = src.S && src.S.shard ? Math.random() * n | 0 : 0; k < n; k++) { const sp = src.parts[(k0 + k) % n]; if (sp.kind < 2) { col = sp.col; break; } }
  D.mesh[0].setColorAt(p.idx, p.col.copy(col).multiplyScalar(.42 + Math.random() * .3)); D.mesh[0].instanceColor.needsUpdate = true;
  b.pos.set((Math.random() - .5) * src.h.x, (Math.random() - .5) * src.h.y, (Math.random() - .5) * src.h.z).applyQuaternion(src.q).add(src.pos);
  rv(b.vel, big ? 8 : 18).addScaledVector(src.vel, .5); if (src.S) b.vel.addScaledVector(src.S.zAxis, (Math.random() - .5) * (big ? 22 : 30)); rv(b.w, big ? 3 : 9); b.q.set(Math.random() - .5, Math.random() - .5, Math.random() - .5, Math.random() - .5).normalize();
  const L = track.locate(b.pos, src.i, dsLoc), f = L.f; dsF.copy(f.b).multiplyScalar(L.x / L.r).addScaledVector(f.n, -L.y / L.r); // start inside the channel and heading off the surface
  if (Math.abs(L.th) <= f.A && L.r > f.R - b.ext - .3 && L.r < f.R + 8) b.pos.addScaledVector(dsF, f.R - b.ext - .3 - L.r);
  b.vel.addScaledVector(dsF, -Math.max(0, b.vel.dot(dsF)) - 4 - Math.random() * (big ? 5 : 10));
  b.st = 2; b.n = 0; b.t = 0; b.life = 0; b.i = L.i; b.fl = 0; if (!b.live) { b.live = true; D.live.push(b); }
  return b;
}
function dsImpact(b, vr) { // dust, sparks, shake and sound for a body hitting the channel
  const sz = clamp(b.rad / 6, .15, 1.2), hit = clamp(vr / 30, .2, 1.2);
  for (let k = 0; k < 1 + sz * 4; k++) dsPuff(b.pos, b.rad, 4, .1 + .06 * sz, 2.6);
  dsSparks(b.pos, 6 + sz * 22 | 0, b.rad * .5, 14 + vr * .4, 6, 3.2, 1.4, .3); dsSparks(b.pos, 4 + sz * 10 | 0, b.rad * .6, 10, 8, .4, .55, .6);
  dsShake(b.pos, sz * hit * 1.5, 150 + b.rad * 18); dsSfx('debris', clamp(sz * hit * 1.4, .15, 1.3), b.pos);
}
function dsSettle(D, b, L, f) { // come to rest lying on the flattest side (frames and truss sections go flat however they land), then publish as a hazard
  let best = -1, bk = 1, bs = 1; b.nrm.copy(dsE).negate();
  for (let k = 0; k < 3; k++) { dsA.set(k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0).applyQuaternion(b.q); const d = dsA.dot(b.nrm), hk = b.h.getComponent(k), sc = Math.abs(d) / (b.S && b.S.shard ? hk * hk : hk); if (sc > best) { best = sc; bk = k; bs = d < 0 ? -1 : 1; } }
  dsA.set(bk === 0 ? bs : 0, bk === 1 ? bs : 0, bk === 2 ? bs : 0).applyQuaternion(b.q); dsQa.setFromUnitVectors(dsA, b.nrm); b.tq.copy(dsQa).multiply(b.q);
  b.hk = b.h.getComponent(bk); b.hr = Math.max(bk === 0 ? 0 : b.h.x, bk === 1 ? 0 : b.h.y, bk === 2 ? 0 : b.h.z) * .9; b.big = b.hr >= 2;
  b.s = L.s; b.th = L.th;
  if (b.big && !dsLaneOK(D, b.s, b.th, b.hr, f)) { for (let k = 0; k < 3; k++) dsPuff(b.pos, b.rad, 4, .12, 2.5); dsSparks(b.pos, 14, b.rad * .5, 12, 6, .4, .55, .6); dsGone(D, b); return; }
  b.tp.copy(b.pos).addScaledVector(dsE, b.ext).addScaledVector(b.nrm, b.hk * .82); // b.pos sits ext inside the surface here: drop onto it, slightly bedded in
  b.st = 3; b.t = 0; b.vel.set(0, 0, 0); b.w.set(0, 0, 0); if (!b.life) b.life = 23 + Math.random() * 5; else if (b.life < .6) b.life = .6; dsGlow(D, b, .04); // a punted piece keeps its old clock
  const h = b.hz || (b.hz = { s: 0, th: 0, r: 0, kind: 'debris', pos: b.pos, big: false }); h.s = b.s; h.th = b.th; h.r = b.hr; h.big = b.big;
  SD.hazards.push(h); D.haz.push(b);
}
function dsStepBody(D, b, dt) { // returns true when the body is finished and leaves the live list
  const S = b.S;
  if (b.st === 1) { // still attached to the toppling structure
    if (S.st !== 1) return true; if (S.ang < b.brk) return false;
    dsPose(b); dsA.copy(b.pos).sub(S.pivot); b.vel.crossVectors(S.axis, dsA).multiplyScalar(S.om); rv(dsB, 3); b.vel.add(dsB).addScaledVector(S.zAxis, (Math.random() - .5) * (S.side ? 26 : 16)); rv(b.w, 1.8).addScaledVector(S.axis, S.om);
    if (S.aim && Math.random() < S.aim) { // ballistic arc to a random spot on the channel beside the structure
      track.toWorld(S.aimS + (Math.random() - .5) * 36, (Math.random() - .5) * S.aimW * Math.min(S.aimA, 1.2), 2, dsF).sub(b.pos); const tf = clamp(Math.hypot(dsF.x, dsF.z) / 26, .9, 2.2);
      b.vel.set(dsF.x / tf, dsF.y / tf + .5 * dsGRAV * tf, dsF.z / tf);
    }
    b.st = 2; b.t = 0; S.left--; dsSparks(b.pos, 5, b.rad * .6, 9, 2, .9, 2.2, 2.6); if (Math.random() < .5) dsPuff(b.pos, b.rad, 1, .07, 2.2);
    return false;
  }
  if (b.st === 2) {
    b.t += dt; b.vel.y -= dsGRAV * dt; b.pos.addScaledVector(b.vel, dt);
    const wl = b.w.length(); if (wl > 1e-3) { dsQa.setFromAxisAngle(dsA.copy(b.w).divideScalar(wl), wl * dt); b.q.premultiply(dsQa); }

    if (b.t > 14) { dsGone(D, b); return true; }
    if (b.rad > 3 && !b.rub && Math.random() < dt * 5) dsPuff(b.pos, b.rad, 1, .07, 2.2); // dust trail
    if (b.rad > 1.6 && b.vel.y < -4) for (const c of SD.cars) { // falling masonry swats cars
      const rr = Math.min(b.rad, 4) + 1.5; if (!(c.dsCool > 0) && c.pos.distanceToSquared(b.pos) < rr * rr) { c.dsCool = 1.2; c.drag = Math.max(c.drag, .5); SD.blast(c, dsA.copy(b.vel).multiplyScalar(.3).addScaledVector(c.n, 7), 5); dsSparks(c.pos, 20, 1, 16, 6, 3.2, 1.4, .3); for (const v of SD.views) if (v.car === c) v.shake = 1.2; dsSfx('debris', 1, c.pos); }
    }
    const L = track.locate(b.pos, b.i, dsLoc), f = L.f, r = L.r, R = f.R, inCh = Math.abs(L.th) <= f.A + .05, flr = S ? S.floor : D.floor; b.i = L.i;
    if (b.pos.y < flr + 1 && !(inCh && r < R + 2)) { // missed the channel: into the flood water with a splash, or into the ground in a burst of dust
      dsF.copy(b.pos); dsF.y = flr + 1;
      if (dsDay || (S && S.lm)) { for (let k = b.rad > 2 ? 3 : 1; k > 0; k--) dsPuff(dsF, b.rad + 2, 5, .11, 2.8); } else { dsSparks(dsF, 5 + b.rad * 3 | 0, b.rad, 12, 16 + b.rad * 2, .5, .8, .9); if (b.rad > 2) dsPuff(dsF, b.rad, 7, .09, 2.4); }
      dsGone(D, b); return true;
    }
    if (!inCh) return false;
    dsE.copy(f.b).multiplyScalar(L.x / r).addScaledVector(f.n, -L.y / r); const vr = b.vel.dot(dsE);
    if (r > R + .15) { // outside the shell: only the curled-over wall near a pipe mouth can be hit from here
      if (r - b.ext > R || vr >= 0) return false; b.pos.addScaledVector(dsE, R + b.ext - r); b.vel.addScaledVector(dsE, -1.3 * vr).multiplyScalar(.85); if (!b.n) { b.n = 1; dsImpact(b, -vr); } return false;
    }
    if (r + b.ext < R || vr <= 0) return false;
    b.pos.addScaledVector(dsE, R - b.ext - r); const first = b.n === 0; b.n++;
    if (first) {
      dsImpact(b, vr);
      if (!b.rub) {
        if (b.rad < 2.2 || (b.keep && S.kept < S.keepMax && dsLaneOK(D, L.s, L.th, b.hr, f))) { if (b.rad >= 2.2) S.kept++; }
        else { // shatter into pooled rubble: at most a few big blocks per structure, and only where a lane stays open
          b.vel.addScaledVector(dsE, -1.3 * vr).multiplyScalar(.7);
          if (b.rad > 3.4 && S.bigs < (S.bigMax < 0 ? (S.show ? 7 : 4) : S.bigMax) && dsLaneOK(D, L.s, clamp(L.th, -.5, .5), 3.2, f)) { S.bigs++; dsRubble(D, b, true); }
          for (let k = b.rad > 3.4 ? 3 : 2; k > 0; k--) dsRubble(D, b, false);
          dsGone(D, b); return true;
        }
      }
      b.vel.addScaledVector(dsE, -1.32 * vr).multiplyScalar(.66); rv(dsA, 2.5); b.w.multiplyScalar(.4).add(dsA); return false;
    }
    if (Math.abs(L.th) <= Math.min(b.hr >= 2 ? .55 : .8, f.R > 100 ? f.A - 3 / f.R : f.A * .7) && (vr < 9 || b.n > 2)) { dsSettle(D, b, L, f); return b.st === 6; }
    b.vel.addScaledVector(dsE, -1.2 * vr); if (vr > 3) b.vel.multiplyScalar(.75); else b.vel.multiplyScalar(1 - 1.4 * dt); b.w.multiplyScalar(1 - 3 * dt); return false; // too steep to rest: slide and tumble down the wall (a street, R over 100, is flat to the kerb: only its last 3 m are out of bounds)
  }
  if (b.st === 3) { // easing flat onto the surface
    b.t += dt; const k = 1 - Math.exp(-16 * dt); b.pos.lerp(b.tp, k); b.q.slerp(b.tq, k);
    if (b.t > .35) { b.pos.copy(b.tp); b.q.copy(b.tq); b.st = 4; dsWrite(D, b); return true; }
    return false;
  }
  if (b.st === 5) { b.t += dt; b.pos.addScaledVector(b.nrm, -(b.hk * 2 + .6) / 2.4 * dt); if (b.t > 2.4) { dsGone(D, b); return true; } return false; } // sinking away
  return true;
}
function dsHazStep(D, dt) { // settled debris: lifetime and car contact
  for (let k = D.haz.length - 1; k >= 0; k--) {
    const b = D.haz[k]; if (b.st !== 3 && b.st !== 4) continue;
    if ((b.life -= dt) <= 0) { b.life = 0; dsUnhaz(D, b); b.st = 5; b.t = 0; if (!b.live) { b.live = true; D.live.push(b); } continue; }
    for (const c of SD.cars) {
      const rr = b.hr + 1.6; if (Math.abs(c.pos.x - b.pos.x) > rr || c.pos.distanceToSquared(b.pos) > rr * rr) continue;
      if (!b.big) { // small debris: heavy drag, and the piece is punted down the channel
        c.drag = Math.max(c.drag, .8); dsUnhaz(D, b); b.st = 2; b.n = 1; b.t = 0; rv(b.vel, 5).addScaledVector(c.vel, .55).addScaledVector(c.n, 6 + Math.random() * 6); rv(b.w, 9); if (!b.live) { b.live = true; D.live.push(b); }
        dsSparks(b.pos, 8, .6, 10, 4, 3.2, 1.4, .3); dsSfx('debris', .35, b.pos); break;
      }
      const sp = c.vel.length();
      if (c.on && sp > 30 && !(c.dsCool > 0)) { // big block at speed: launched and tumbling
        c.dsCool = 1.2; c.drag = Math.max(c.drag, .6); SD.blast(c, dsA.copy(c.vel).multiplyScalar(-.3).addScaledVector(c.n, 11 + sp * .05), 5);
        dsSparks(c.pos, 30, 1, 20, 6, 3.2, 1.4, .3); dsPuff(b.pos, b.rad, 4, .1, 2); for (const v of SD.views) if (v.car === c) v.shake = 1.2; dsSfx('debris', 1, b.pos); b.life -= 7;
      } else if (c.on) { const sg = c.th >= b.th ? 1 : -1; c.th += sg * 10 * dt / track.R[c.i]; if (c.vs > 14) c.vs *= 1 - 2.5 * dt; c.drag = Math.max(c.drag, .2); } // slow: shouldered round it
    }
  }
}
function dsTriggers(D, dt) {
  const R = SD.race, len = track.len;
  for (const c of SD.cars) if (c.dsCool > 0) c.dsCool -= dt;
  for (const S of D.structs) { // a fast car scraping along the lip (within 2 m) takes out the marked brace
    if (S.st || !S.weak) continue;
    for (const c of SD.cars) {
      if (!c.on || c.br || Math.abs(c.vs) < 38 || c.th * S.weak.sg < S.A - 2 / track.R[S.i]) continue; const g = mod(S.s - c.s + len / 2, len) - len / 2; if (Math.abs(g) > 3.2) continue;
      c.vs *= .8; c.drag = Math.max(c.drag, .3); c.scrape = Math.max(c.scrape, 30); dsCollapse(S, null); break;
    }
  }
  if (!R || R.phase === 'count' || !R.order.length) return;
  const lead = R.order[0], reach = Math.max(150, lead.vs * 2.5);
  if (R.demo) { // attract mode: things come down now and then, and are rebuilt once the pack is far away
    for (const S of D.structs) {
      const g = mod(S.s - lead.s + len / 2, len) - len / 2;
      if (S.st === 2) { if ((S.t += dt) > 40 && Math.abs(g) > 400) dsRestore(D, S); }
      else if (!S.st) { if (g > 40 && g < reach) { if (S.arm) { S.arm = false; if (Math.random() < (S.show ? .5 : .22)) dsCollapse(S, null); } } else if (g < -30 || g > reach + 80) S.arm = true; }
    }
    return;
  }
  const S = D.show; // scripted: the showpiece comes down on the final lap as the leader bears in
  if (S && !S.st && !D.scripted && !lead.finished && lead.lap >= R.laps) { const g = mod(S.s - lead.s + len / 2, len) - len / 2; if (g > 30 && g < reach) { D.scripted = true; dsCollapse(S, null); } }
}

/* ---------- wiring ---------- */
SD.on('track', tr => {
  dsDay = !!(SD.env && SD.env.rain === 0); dsDust.material.blending = dsDay ? T3.NormalBlending : T3.AdditiveBlending; dsDust.material.needsUpdate = true; dsDL.fill(0);
  if (dsCur) scene.remove(dsCur.group); dsCur = tr.dsSet || (tr.dsSet = dsBuild(tr)); scene.add(dsCur.group); dsReset(dsCur); SD.targets = dsCur.targets;
});
SD.on('raceSetup', () => { if (dsCur) dsReset(dsCur); for (const c of SD.pool) c.dsCool = 0; });
SD.on('explosion', (pos, radius) => {
  const D = dsCur; if (!D || !pos) return; const rad = radius || 12;
  for (const S of D.structs) { if (S.st) continue; for (const p of S.probes) if (p.distanceTo(pos) < rad + 12) { dsCollapse(S, pos); break; } }
  for (let k = D.haz.length - 1; k >= 0; k--) { const b = D.haz[k]; if (b.pos.distanceTo(pos) > rad + b.hr) continue; dsSparks(b.pos, 16, b.rad * .5, 22, 8, 3.2, 1.4, .3); dsPuff(b.pos, b.rad, 5, .12, 2); dsGone(D, b); }
});
SD.on('step', dt => {
  const D = dsCur; if (!D) return; if (dsSfxT > 0) dsSfxT -= dt;
  dsTriggers(D, dt);
  for (const S of D.structs) {
    if (S.st !== 1) continue;
    S.om += S.k * Math.sin(S.ang + S.lean) * dt; S.ang += S.om * dt; S.t += dt;
    if ((S.rum -= dt) < 0) { S.rum = .1; dsPuff(S.pivot, 14, 4, .09, 2.6); dsSparks(S.pivot, 4, 4, 14, 6, 3.2, 1.4, .3); dsShake(S.pivot, .4, 280); }
    if (S.left <= 0) { S.st = 2; S.t = 0; }
  }
  for (let k = D.live.length - 1; k >= 0; k--) { const b = D.live[k]; if (dsStepBody(D, b, dt)) { D.live[k] = D.live[D.live.length - 1]; D.live.pop(); b.live = false; } }
  dsHazStep(D, dt);
});
SD.on('frame', dt => {
  const D = dsCur; if (!D) return; dsT += dt;
  for (const b of D.live) {
    if (b.st === 6) continue; if (b.st === 1) { if (b.S.ghost) continue; dsPose(b); } dsWrite(D, b);
    if (b.fl > 0) { b.fl -= dt; dsGlow(D, b, b.fl > 0 ? (Math.random() < .55 ? 1 : .08) : .04); }
  }
  for (const e of D.pulse) { // beacons blink, the weak brace flashes, flares flicker
    if (e.S.st) continue; const p = e.p, k = e.mode === 1 ? (Math.sin(dsT * 7 + e.ph) > 0 ? 1.15 : .3) : e.mode === 2 ? ((dsT * .9 + e.ph) % 1 < .45 ? 1 : .12) : .65 + Math.random() * .5;
    dsInk(D, p, dsTint(p, k));
  }
  D.mesh[2].instanceColor.needsUpdate = true;
  if (D.dirty) { D.dirty = false; for (const m of D.mesh) m.instanceMatrix.needsUpdate = true; }
  for (let i = 0; i < dsNDUST; i++) { // dust: quick fade in, slow drift and fade out
    const o = i * 3, c = i * 4; if (dsDL[i] <= 0) { dsDC[c + 3] = 0; continue; }
    const u = Math.max(0, (dsDL[i] -= dt) / dsDM[i]), a = Math.min(1, (1 - u) * 7) * u * dsDB[i], dr = 1 - 1.2 * dt;
    dsDV[o] *= dr; dsDV[o + 1] *= dr; dsDV[o + 2] *= dr; dsDP[o] += dsDV[o] * dt; dsDP[o + 1] += dsDV[o + 1] * dt; dsDP[o + 2] += dsDV[o + 2] * dt;
    if (dsDay) { dsDC[c] = .96; dsDC[c + 1] = .85; dsDC[c + 2] = .66; dsDC[c + 3] = Math.min(.75, a * 4.5); } else { dsDC[c] = .55; dsDC[c + 1] = .66; dsDC[c + 2] = .7; dsDC[c + 3] = a; }
  }
  dsDustGeo.attributes.position.needsUpdate = true; dsDustGeo.attributes.color.needsUpdate = true;
});
SD.dsCollapse = t => dsCollapse(t && t.ds ? t.ds : dsCur && dsCur.structs[t | 0], null); // direct hook for weapons and tests: pass an SD.targets entry or an index
