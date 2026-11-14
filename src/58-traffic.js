/* ================= live traffic: buses and cabs to dodge (prefix tf) =================
   Runs only on a track whose def carries `traffic: { n, runs }`. n is the density: how many vehicles are out at once (up to TF_MAX).
   runs is [[from, to, lanes], ...]: stretches of the main track, in metres, that traffic may use, and a bit mask of the lanes it may use there
   (1 left kerb lane, 2 left of the crown, 4 right of the crown, 8 right kerb lane). Anything not in a run is kept clear.

   Rules, so traffic reads as steady obstacles and never as bad luck:
   - A vehicle drives the racing direction in one lane of one run at one speed (bus 24, cab 31 m/s simulated; racers do 92). It never changes lane.
     It slows only for the vehicle ahead in its lane, for wreckage lying in its lane (SD.hazards debris marked big) and for the end of its run.
   - On every run at most two lanes carry traffic at a time, so two lanes are always empty from end to end.
   - Nothing appears or vanishes in sight. A vehicle joins a run only where no camera can see it (TF_AHEAD metres up the road from any
     view's car, TF_BEHIND behind it, TF_NEAR in a straight line) and no racer is close behind, and one that reaches the end of its run
     unseen is taken off. Even then it is drawn growing in and shrinking out over a second, so a far-off lamp never blinks on.
     If a camera can see it at the end of its run, it brakes to the stop line like traffic at a red light and waits there
     (brake lights, hazard flashers) until nobody is looking.
   - Nothing moves in the countdown, and at GO the nearest vehicle is at least TF_GRID metres from the grid along the road, ahead or behind.
   - Contact: a vehicle is never moved. A racer that runs into the back of one is brought down to its speed and shouldered to one side
     (always the side with room: towards the crown off a kerb lane) until it is clear; one that clips a flank is pushed off it, straightened
     and scrubs a little speed. A car is never launched, held or reset by traffic. Cars inside an alternate route are not on this
     surface and are ignored. Kerb lanes hug the kerb, so the crown of the road (where a lost car is put back) is always free.
   - Weapons do nothing to traffic and traffic sets nothing off: seekers and rockets pass through, mines stay armed, a shockwave is ignored.
   Published: SD.traffic { live, n, list [{on, kind, s, th, x, v, len, w, h, run, lane, halt, pos}], runs, hits, set(n), clear(), at(s, th, pad) } and the
   event 'traffic' (car, vehicle, closing speed) on each new contact. AI drivers read SD.traffic.list (see aiPlan in 50-ai.js). */
const TF_MAX = 16, TF_AHEAD = 500, TF_BEHIND = 140, TF_NEAR = 260, TF_GRID = 600, TF_BRAKE = 9, TF_CW = 1.15, TF_CL = 2.3, TF_PUSH = 12; // TF_CW, TF_CL: half width and half length of a racer, for contact. TF_PUSH: m/s a car is shouldered aside at
const tfK = [{ name: 'bus', len: 11, w: 2.55, h: 4.4, v: 24 }, { name: 'cab', len: 4.6, w: 1.85, h: 1.85, v: 31 }];
// (numbers in a vehicle start as .5, not 0: they hold fractions from the first write on, and a field that changes kind is re-boxed)
const tfList = [], tfF = { p: V(), t: V(), n: V(), b: V(), k: V(), R: 0, A: 0, i: 0 }, tfA = V();
const tfNew = i => ({ id: i, on: false, kind: 0, len: .5, w: .5, h: .5, run: 0, lane: 0, s: .5, th: .5, x: .5, v: .5, v0: .5, halt: false, wait: .5, mir: false, sc: .5, pos: V(), t: V(1, 0, 0), up: V(0, 1, 0), rt: V(0, 0, 1) });
for (let i = 0; i < TF_MAX; i++) tfList.push(tfNew(i));
const tfProbe = tfNew(-1); // a place being tried for a new vehicle
const tf = SD.traffic = { live: false, n: 0, list: tfList, runs: [], total: 0, hits: 0, clock: 0, meshes: null,
  set(n) { tf.n = clamp(n | 0, 0, TF_MAX); }, // density, live: vehicles over the count leave when nobody is looking. The def's n comes back on the next track load
  clear() { for (let i = 0; i < TF_MAX; i++) { tfOff(tfList[i], 0); tfList[i].sc = 0; } }, // everything off the road now, seen or not: for tests that time a scripted car
  at(s, th, pad) { // the vehicle whose footprint covers (s, th) on the main track, grown by pad metres, or null
    if (tf.live) for (let i = 0; i < TF_MAX; i++) { const v = tfList[i]; if (v.on && Math.abs(gapS(s, v.s)) < v.len / 2 + (pad || 0) && Math.abs(th - v.th) * track.R[Math.floor(v.s / track.ds) % track.n] < v.w / 2 + (pad || 0)) return v; }
    return null; } };
let tfTick = 0, tfMir = null; // tfMir[i]: sample i is wet street, which shows a reflection

// lateral place of a lane, metres right of the crown, for a vehicle w wide where the road is hw to the kerb: kerb lanes hug the kerb
const tfLaneX = (lane, hw, w) => lane === 0 ? -(hw - w / 2 - .7) : lane === 3 ? hw - w / 2 - .7 : lane === 1 ? -3.6 : 3.6;
function tfPose(v, s) { // world pose of a vehicle at s on its lane. Returns the frame
  const f = track.at(s, tfF), hw = f.R * Math.sin(f.A); v.x = tfLaneX(v.lane, hw, v.w); v.th = Math.asin(clamp(v.x / f.R, -1, 1));
  const ct = Math.cos(v.th), st = Math.sin(v.th); v.up.copy(f.n).multiplyScalar(ct).addScaledVector(f.b, -st); v.t.copy(f.t); v.rt.crossVectors(v.up, v.t);
  v.pos.copy(f.p).addScaledVector(f.n, f.R * (1 - ct)).addScaledVector(f.b, f.R * st); v.mir = !!tfMir[f.i]; return f;
}
// can any camera see a point of the track? Ahead of a view's car, a little way behind it, or simply near it (across a square, on the next street)
function tfSeen(s, pos) {
  const vs = SD.views;
  for (let k = 0; k < vs.length; k++) { const c = vs[k].car; if (!c) continue; const g = gapS(s, c.s);
    if (g < TF_AHEAD && g > (vs[k].orbit ? -TF_AHEAD : -TF_BEHIND) || pos.distanceToSquared(c.pos) < TF_NEAR * TF_NEAR) return true; }
  return false;
}
function tfOff(v, wait) { v.on = false; v.halt = false; v.wait = wait; } // v keeps its place and speed: it is still drawn there while it shrinks away
// try once to put vehicle v on the road. init: before the countdown, when sight does not matter but the start line does
function tfSpawn(v, init) {
  const runs = tf.runs, len = track.len; if (!runs.length) return false;
  let pick = Math.random() * tf.total, k = 0; while (k < runs.length - 1 && pick > runs[k].b - runs[k].a) { pick -= runs[k].b - runs[k].a; k++; }
  const r = runs[k]; let used = 0, cnt = 0;
  for (let i = 0; i < TF_MAX; i++) { const o = tfList[i]; if (o.on && o.run === k && !(used >> o.lane & 1)) { used |= 1 << o.lane; cnt++; } }
  const ok = cnt >= 2 ? used & r.mask : r.mask; if (!ok) return false; // two lanes already carry traffic here: only those two
  let lane = Math.floor(Math.random() * 4); for (let q = 0; q < 4 && !(ok >> lane & 1); q++) lane = (lane + 1) % 4;
  const kd = Math.random() < (lane === 0 || lane === 3 ? .65 : .2) ? 0 : 1, K = tfK[kd], room = r.b - r.a;
  const s = r.a + K.len / 2 + 2 + Math.random() * Math.max(0, (init ? room - 60 : room * .6) - K.len);
  if (init && mod(s + TF_GRID + 100, len) < 2 * TF_GRID + 100) return false; // nothing within TF_GRID of the grid, ahead or behind, when the lights go out
  for (let i = 0; i < TF_MAX; i++) { const o = tfList[i]; if (o.on && o.run === k && o.lane === lane && Math.abs(o.s - s) < 55) return false; }
  if (!init) for (let i = 0; i < SD.cars.length; i++) { const g = gapS(s, SD.cars[i].s); if (g > -80 && g < 220) return false; } // never dropped in front of a racer
  tfProbe.lane = lane; tfProbe.w = K.w; tfPose(tfProbe, s); if (!init && tfSeen(s, tfProbe.pos)) return false; // v itself is untouched until the place is good: it may still be drawn shrinking where it left
  v.kind = kd; v.len = K.len; v.w = K.w; v.h = K.h; v.run = k; v.lane = lane; v.s = s; v.sc = 0; tfPose(v, s);
  v.v0 = K.v * (.94 + Math.random() * .12); v.v = v.v0; v.halt = false; v.on = true; return true;
}
function tfReset() { // a fresh street for a new race
  for (let i = 0; i < TF_MAX; i++) { tfOff(tfList[i], 0); tfList[i].sc = 0; } tf.hits = 0; tf.clock = 0;
  for (let i = 0; i < SD.pool.length; i++) { SD.pool[i].tfT = -9; SD.pool[i].tfPush = 0; }
  if (tf.live) for (let i = 0; i < tf.n; i++) for (let q = 0; q < 30 && !tfSpawn(tfList[i], true); q++);
}
SD.on('track', t => {
  const d = t.def.traffic; tf.live = !!(d && d.runs && d.runs.length); tf.runs.length = 0; tf.total = 0; tf.n = tf.live ? clamp(d.n | 0, 0, TF_MAX) : 0;
  if (tf.live) { for (const r of d.runs) { tf.runs.push({ a: r[0], b: r[1], mask: r[2] & 15 }); tf.total += r[1] - r[0]; }
    const kd = t.def.kinds; tfMir = new Uint8Array(t.n); if (kd && t.kind) for (let i = 0; i < t.n; i++) tfMir[i] = kd[t.kind[i]] === 'street' ? 1 : 0; }
  for (let i = 0; i < TF_MAX; i++) { tfOff(tfList[i], 0); tfList[i].sc = 0; }
  if (tf.live) tfBuild(); if (tfBody) tfBody[0].visible = tfBody[1].visible = tfLamp.visible = tfPool.visible = tf.live;
});
SD.on('raceSetup', tfReset);

SD.on('step', dt => {
  if (!tf.live || SD.locked) return; // nothing moves in the countdown
  const L = tfList, runs = tf.runs, cars = SD.cars, hz = SD.hazards, len = track.len; tf.clock += dt;
  for (let i = 0; i < TF_MAX; i++) {
    const v = L[i]; if (!v.on) continue;
    const r = runs[v.run], nose = v.s + v.len / 2, left = r.b - nose; let want = v.v0;
    for (let j = 0; j < TF_MAX; j++) { const o = L[j]; if (o.on && o !== v && o.run === v.run && o.lane === v.lane && o.s > v.s) want = Math.min(want, Math.sqrt(Math.max(0, 12 * (o.s - o.len / 2 - nose - 4)))); } // keep a gap in lane
    for (let j = 0; j < hz.length; j++) { const h = hz[j]; if (!h.big || h.kind !== 'debris') continue; const g = gapS(h.s, nose); if (g > -2 && g < 70 && Math.abs(h.th * track.R[Math.floor(v.s / track.ds) % track.n] - v.x) < v.w / 2 + (h.r || 2)) want = Math.min(want, Math.sqrt(Math.max(0, 12 * (g - (h.r || 2) - 3)))); } // wreckage in its lane: it stops short and waits for it to clear
    if (v.halt) { want = Math.min(want, Math.sqrt(Math.max(0, 2 * TF_BRAKE * (left - .3)))); if (!tfSeen(v.s, v.pos)) { tfOff(v, 1 + Math.random() * 3); continue; } }
    else if (left < v.v0 * v.v0 / (2 * TF_BRAKE) + 14) { if (tfSeen(v.s, v.pos)) v.halt = true; else { tfOff(v, 1 + Math.random() * 3); continue; } } // the end of the run: gone if unseen, else to the stop line
    v.v += clamp(want - v.v, -1.4 * TF_BRAKE * dt, 5 * dt); if (v.v < 0) v.v = 0;
    v.s += v.v * dt; tfPose(v, v.s);
  }
  // one vehicle a step: bring a waiting one on, or retire one that is over the count
  const v = L[tfTick++ % TF_MAX];
  if (v.on) { if (v.id >= tf.n && !tfSeen(v.s, v.pos)) tfOff(v, 0); }
  else if (v.id < tf.n && (v.wait -= dt * TF_MAX) <= 0 && !tfSpawn(v, false)) v.wait = .4;

  // contact with the racers. A car that met the end of a vehicle is still being shouldered aside: carry that on first
  for (let k = 0; k < cars.length; k++) { const c = cars[k], p = c.tfPush; if (!p) continue; const d = clamp(p, -TF_PUSH * dt, TF_PUSH * dt); c.tfPush = p - d; if (c.on && !c.br) c.th += d / track.R[c.i]; else c.tfPush = 0; }
  for (let i = 0; i < TF_MAX; i++) {
    const v = L[i]; if (!v.on) continue; const hl = v.len / 2, hw = v.w / 2;
    for (let k = 0; k < cars.length; k++) {
      const c = cars[k]; if (c.br) continue; const g = gapS(c.s, v.s); if (g > hl + 5 || g < -hl - 5) continue;
      const fresh = tf.clock - c.tfT > .4; let hit = false, vr = 0;
      if (c.on) { // on the road: in track space, pushed out along the shorter way
        const R = track.R[c.i], x = (c.th - v.th) * R, pL = hl + TF_CL - Math.abs(g), pX = hw + TF_CW - Math.abs(x); if (pL <= 0 || pX <= 0) continue;
        hit = true;
        if (pX < pL) { const side = x < 0 ? -1 : 1; c.th += side * pX / R; if (c.vl * side < 0) { vr = -c.vl * side; c.vl *= -.25; } if (c.psi * side < 0) c.psi *= .85; if (fresh) c.vs *= .96; c.scrape = Math.max(c.scrape, 8 + vr); } // a flank: off it, and straightened if still steering in
        else { const side = v.lane === 0 ? 1 : v.lane === 3 ? -1 : Math.abs(x) > .25 ? (x < 0 ? -1 : 1) : v.x > 0 ? -1 : 1; // an end: aside, to where there is room
          c.tfPush = side * (pX + .4);
          if (g < 0) { vr = Math.max(0, c.vs - v.v); c.s = mod(c.s - pL, len); c.total -= pL; if (fresh) { c.vs = v.v - Math.min(6, .1 * vr); c.impact = Math.max(c.impact, Math.min(30, 4 + vr * .4)); } else if (c.vs > v.v) c.vs = v.v; }
          else { c.s = mod(c.s + pL, len); c.total += pL; if (c.vs < v.v) c.vs = v.v; } }
      } else { // in the air: against the box, out through the nearest face. The roof only takes away the fall
        tfA.subVectors(c.pos, v.pos); const df = tfA.dot(v.t), dr = tfA.dot(v.rt), dn = tfA.dot(v.up), pe = hl + 1.6 - Math.abs(df), ps = hw + 1.2 - Math.abs(dr), pt = v.h + .7 - dn; if (pe <= 0 || ps <= 0 || pt <= 0 || dn < -1.5) continue;
        hit = true;
        if (pt < ps && pt < pe) { c.pos.addScaledVector(v.up, pt); const d = c.vel.dot(v.up); if (d < 0) c.vel.addScaledVector(v.up, -d); }
        else if (ps < pe) { const sg = dr < 0 ? -1 : 1, d = c.vel.dot(v.rt) * sg; c.pos.addScaledVector(v.rt, sg * ps); if (d < 0) { vr = -d; c.vel.addScaledVector(v.rt, -1.2 * d * sg); } }
        else { const sg = df < 0 ? -1 : 1, d = (c.vel.dot(v.t) - v.v) * sg; c.pos.addScaledVector(v.t, sg * pe); if (d < 0) { vr = -d; c.vel.addScaledVector(v.t, -1.1 * d * sg); } }
      }
      if (hit) { if (fresh) { tf.hits++; SD.emit('traffic', c, v, vr); } c.tfT = tf.clock; }
    }
  }
});

/* ---------------- how they look: two instanced bodies (bus, cab) with painted sides, one mesh of lamps, one of light on the road ----------------
   Local axes of a vehicle: x to its left (the kerb side it loads from), y up, z forward, origin on the road under its middle.
   Every body and lamp is drawn twice on a wet street, the second time upside down under the road, the way the London builder mirrors its lamps. */
const TF_LN = 7, tfM = new T3.Matrix4(), tfM2 = new T3.Matrix4(), tfM3 = new T3.Matrix4(), tfFlip = new T3.Matrix4().makeScale(1, -1, 1), tfZero = new T3.Matrix4().makeScale(0, 0, 0), tfCol = new T3.Color();
const tfHEAD = [3.4, 3, 2.3], tfTAIL = [1.5, .07, .05], tfSTOP = [3.6, .2, .12], tfAMB = [3.2, 1.5, .15], tfSIGN = [2.4, 1.3, .2];
// lamps per kind: [x, y, z, sx, sy, sz, role]. role 0 head, 1 tail, 2 hazard (lit in flashes while halted), 3 roof sign
const tfLamps = [
  [[.85, .78, 5.51, .42, .24, .08, 0], [-.85, .78, 5.51, .42, .24, .08, 0], [.98, 1.05, -5.51, .26, .5, .08, 1], [-.98, 1.05, -5.51, .26, .5, .08, 1], [1.02, 1.62, -5.51, .2, .2, .08, 2], [-1.02, 1.62, -5.51, .2, .2, .08, 2], [0, 0, 0, 0, 0, 0, 3]],
  [[.62, .72, 2.31, .34, .2, .08, 0], [-.62, .72, 2.31, .34, .2, .08, 0], [.72, .82, -2.31, .26, .16, .08, 1], [-.72, .82, -2.31, .26, .16, .08, 1], [.74, 1.02, -2.31, .16, .12, .08, 2], [-.74, 1.02, -2.31, .16, .12, .08, 2], [0, 1.95, .42, .62, .17, .2, 3]]];
let tfBody = null, tfLamp = null, tfPool = null;

// a box soup with a texture rect per face. box: [x0, x1, y0, y1, z0, z1], uv: { l, r, f, b, t } each [u0, v0, u1, v1] in canvas pixels (y down), or absent
function tfBoxes(list, W, H) {
  const pos = [], nor = [], uv = [], idx = [];
  const quad = (a, b, c, d, n, r) => { if (!r) return; const k = pos.length / 3; for (const p of [a, b, c, d]) { pos.push(p[0], p[1], p[2]); nor.push(n[0], n[1], n[2]); }
    uv.push(r[0] / W, 1 - r[3] / H, r[2] / W, 1 - r[3] / H, r[2] / W, 1 - r[1] / H, r[0] / W, 1 - r[1] / H); idx.push(k, k + 1, k + 2, k, k + 2, k + 3); }; // a b c d = bottom left, bottom right, top right, top left as seen from outside
  for (const [b, u] of list) { const [x0, x1, y0, y1, z0, z1] = b;
    quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], u.l); quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], u.r);
    quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], u.f); quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], u.b);
    quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], u.t); }
  const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T3.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new T3.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}
// paint the same picture twice: g in daylight colours, e as what glows at night. Each call takes (fill for g, fill for e or null)
function tfPaint(W, H, draw) {
  const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; }, cg = mk(), ce = mk(), g = cg.getContext('2d'), e = ce.getContext('2d');
  e.fillStyle = '#000'; e.fillRect(0, 0, W, H);
  const R = (x, y, w, h, col, glow) => { g.fillStyle = col; g.fillRect(x, y, w, h); e.fillStyle = glow || '#000'; e.fillRect(x, y, w, h); };
  const T = (s, x, y, px, col, glow, align) => { for (const [c, f] of [[g, col], [e, glow || '#000']]) { c.font = '700 ' + px + 'px "Arial Narrow", Arial, sans-serif'; c.textAlign = align || 'center'; c.textBaseline = 'middle'; c.fillStyle = f; c.fillText(s, x, y); } };
  draw(R, T);
  const tex = c => { const t = new T3.CanvasTexture(c); t.anisotropy = 8; t.encoding = T3.sRGBEncoding; return t; };
  return new T3.MeshStandardMaterial({ map: tex(cg), emissiveMap: tex(ce), emissive: 0xffffff, emissiveIntensity: .95, roughness: .82, metalness: 0, side: T3.DoubleSide }); // matt: a glossy flat panel flares white in the headlamps of the car behind
}
function tfBuild() {
  if (tfBody) return;
  const RED = '#b0141c', DEEP = '#6d0d13', GLASS = '#11161c', WARM = '#b98a4c', DIMW = '#5a4326', CREAM = '#d8cfb6', INK = '#0b0d10';
  // ---- the bus: 11 m, two decks. Atlas 1024 x 1024: left side, right side (300 px each), then front, rear, roof, tyre
  const busMat = tfPaint(1024, 1024, (R, T) => {
    const X = 1024 / 11, Y = 300 / 4.08, yOf = m => (4.4 - m) * Y; // metres to pixels on a side; yOf: height above the road to pixel row
    for (const y0 of [0, 300]) { const left = !y0; R(0, y0, 1024, 300, RED); R(0, y0 + yOf(.62), 1024, 300 - yOf(.62), DEEP); R(0, y0, 1024, 7, DEEP);
      R(10, y0 + yOf(3.92), 1004, yOf(3.02) - yOf(3.92), GLASS, WARM); R(10, y0 + yOf(2.2), 1004, yOf(1.22) - yOf(2.2), GLASS, WARM); // upper and lower saloon
      for (let k = 1; k < 8; k++) { R(k * 127 - 4, y0 + yOf(3.92), 8, yOf(3.02) - yOf(3.92), RED); R(k * 127 - 4, y0 + yOf(2.2), 8, yOf(1.22) - yOf(2.2), RED); }
      for (let k = 0; k < 11; k++) if ((k * 7 + (left ? 3 : 5)) % 4) { const x = 30 + k * 91; for (const m of [3.5, 1.78]) R(x, y0 + yOf(m), 26, 30, '#3a2c20', '#5b3f22'); } // heads at the windows
      R(120, y0 + yOf(2.86), 784, yOf(2.34) - yOf(2.86), CREAM, '#3b372c'); T(left ? 'PENNYWEIR PIES · HOT TILL THE LAST BUS' : 'GULLSWATER TEA · STEEPED IN THE RAIN', 512, y0 + (yOf(2.86) + yOf(2.34)) / 2 + 2, 30, '#1c1a14', '#0d0c08'); // an invented advert between the decks
      if (left) for (const x of [.55, 5.2]) { R(x * X, y0 + yOf(2.26), 1.25 * X, yOf(.5) - yOf(2.26), GLASS, DIMW); R(x * X + .6 * X, y0 + yOf(2.26), 5, yOf(.5) - yOf(2.26), INK); } // doors on the kerb side, front and middle
      for (const m of left ? [2.1, 8.2] : [2.8, 8.9]) { R(m * X - 50, y0 + yOf(.95), 100, 300 - yOf(.95), INK); } } // wheel arches (front of the bus is at the left of the left side, the right of the right side)
    // front (0..265 x 600..1024): blind, windscreens. rear (265..530). roof (530..700). tyre (704..760)
    const FY = 424 / 4.08, fy = m => 600 + (4.4 - m) * FY;
    for (const x0 of [0, 265]) { const front = !x0; R(x0, 600, 265, 424, RED); R(x0, fy(.62), 265, 1024 - fy(.62), DEEP);
      R(x0 + 14, fy(3.95), 237, fy(3.02) - fy(3.95), GLASS, front ? WARM : DIMW); R(x0 + (front ? 14 : 50), fy(2.25), front ? 237 : 165, fy(front ? 1.15 : 1.62) - fy(2.25), GLASS, DIMW);
      R(x0 + 30, fy(2.92), 205, fy(2.38) - fy(2.92), INK, '#120c02'); T(front ? '27 PENNYWEIR' : '27', x0 + 132, (fy(2.92) + fy(2.38)) / 2 + 2, front ? 31 : 44, '#ffb53c', '#ffb53c'); // the destination blind: nowhere real
      if (!front) R(x0 + 40, fy(1.3), 185, fy(.7) - fy(1.3), '#3d0a0e'); }
    R(530, 600, 170, 424, DEEP); R(545, 630, 140, 364, '#84151b'); R(704, 600, 56, 424, INK);
  });
  const S0 = [0, 0, 1024, 300], S1 = [0, 300, 1024, 600], TY = [710, 610, 750, 1000], wheel = (x, z) => [[x - .17, x + .17, 0, 1, z - .5, z + .5], { l: TY, r: TY, f: TY, b: TY }];
  const busGeo = tfBoxes([[[-1.275, 1.275, .32, 4.4, -5.5, 5.5], { l: S0, r: S1, f: [0, 600, 265, 1024], b: [265, 600, 530, 1024], t: [530, 600, 700, 1024] }],
    wheel(1.13, 3.4), wheel(-1.13, 3.4), wheel(1.13, -2.7), wheel(-1.13, -2.7)], 1024, 1024);
  // ---- the cab: 4.6 m, black, tall cabin set back, amber sign on the roof. Atlas 512 x 512: left side, right side (150 px each), front, rear, roof
  const cabMat = tfPaint(512, 512, (R, T) => {
    const X = 512 / 4.6, Y = 150 / 1.55, yOf = m => (1.85 - m) * Y, BLK = '#0c0e12', SHN = '#232a33';
    for (const y0 of [0, 150]) { const left = !y0, zx = z => left ? (2.3 - z) * X : (z + 2.3) * X; R(0, y0, 512, 150, BLK); R(0, y0 + yOf(1.02), 512, 4, SHN); R(0, y0 + yOf(.52), 512, 150 - yOf(.52), '#07080a');
      const a = Math.min(zx(.72), zx(-2)), b = Math.max(zx(.72), zx(-2)); R(a + 16, y0 + yOf(1.76), b - a - 32, yOf(1.24) - yOf(1.76), GLASS, '#241b10'); for (const z of [-1.3, -.55, .1]) R(zx(z) - 6, y0 + yOf(1.78), 12, yOf(1.16) - yOf(1.78), BLK); // windows and pillars
      for (const z of [1.45, -1.4]) R(zx(z) - 38, y0 + yOf(.78), 76, 150 - yOf(.78), '#050607'); }
    R(0, 300, 200, 212, BLK); R(16, 300 + 10, 168, 58, GLASS, '#241b10'); R(40, 300 + 122, 120, 30, '#1b2026'); R(52, 300 + 160, 96, 24, CREAM, '#57503e'); T('PW27 CAB', 100, 300 + 173, 19, '#111', '#0c0b08'); // front: screen, grille, an invented plate
    R(200, 300, 200, 212, BLK); R(222, 300 + 14, 156, 44, GLASS, '#1c150c'); R(252, 300 + 160, 96, 24, '#c9b03a', '#5d5118'); T('PW27 CAB', 300, 300 + 173, 19, '#111', '#0c0b08');
    R(400, 300, 112, 212, '#101319');
  });
  const cabGeo = tfBoxes([[[-.925, .925, .3, 1.1, -2.3, 2.3], { l: [0, 72.6, 512, 150], r: [0, 222.6, 512, 300], f: [0, 380, 200, 512], b: [200, 380, 400, 512], t: [400, 300, 512, 512] }],
    [[-.86, .86, 1.1, 1.85, -2, .72], { l: [175.8, 0, 478.6, 72.6], r: [33.4, 150, 336.2, 222.6], f: [0, 300, 200, 380], b: [200, 300, 400, 380], t: [400, 300, 512, 512] }]], 512, 512);
  const im = (g, m, n) => { const o = new T3.InstancedMesh(g, m, n); o.frustumCulled = false; for (let i = 0; i < n; i++) o.setMatrixAt(i, tfZero); scene.add(o); return o; };
  tfBody = [im(busGeo, busMat, TF_MAX * 2), im(cabGeo, cabMat, TF_MAX * 2)];
  tfLamp = im(new T3.BoxGeometry(1, 1, 1), new T3.MeshBasicMaterial(), TF_MAX * 2 * TF_LN); for (let i = 0; i < TF_MAX * 2 * TF_LN; i++) tfLamp.setColorAt(i, tfCol.setRGB(0, 0, 0));
  // light on the wet road: a soft blob, added to whatever is under it. Two per vehicle: headlamps ahead, tail lamps behind
  const blob = canvasTex(64, 64, (g, w) => { const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(.45, 'rgba(255,255,255,.3)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); });
  const pg = new T3.PlaneGeometry(1, 1); pg.rotateX(-PI / 2);
  tfPool = im(pg, new T3.MeshBasicMaterial({ map: blob, transparent: true, blending: T3.AdditiveBlending, depthWrite: false }), TF_MAX * 2); tfPool.renderOrder = 2;
  for (let i = 0; i < TF_MAX * 2; i++) tfPool.setColorAt(i, tfCol.setRGB(0, 0, 0));
  tf.meshes = [tfBody[0], tfBody[1], tfLamp, tfPool];
}
SD.on('frame', dt => {
  if (!tf.live || !tfBody) return;
  const back = SD.locked ? 0 : STEP * (1 - clamp(acc / STEP, 0, 1)), flash = (SD.time * 1.6) % 1 < .5, b0 = tfBody[0], b1 = tfBody[1]; // drawn between its last two steps, like the cars
  for (let i = 0; i < TF_MAX; i++) {
    const v = tfList[i], o = i * 2; v.sc = SD.locked ? (v.on ? 1 : 0) : clamp(v.sc + (v.on ? 1.2 : -2) * dt / PACE, 0, 1); // grows in over a second, shrinks out quicker (dt is paced, the fade is not)
    if (v.sc <= 0) { b0.setMatrixAt(o, tfZero); b0.setMatrixAt(o + 1, tfZero); b1.setMatrixAt(o, tfZero); b1.setMatrixAt(o + 1, tfZero); for (let k = 0; k < 2 * TF_LN; k++) tfLamp.setMatrixAt(o * TF_LN + k, tfZero); tfPool.setMatrixAt(o, tfZero); tfPool.setMatrixAt(o + 1, tfZero); continue; }
    const s = v.s, mine = tfBody[v.kind], other = tfBody[1 - v.kind], sc = v.sc; tfPose(v, s - (v.on ? v.v * back : 0));
    tfM.makeBasis(v.rt, v.up, v.t).scale(tfA.set(sc, sc, sc)).setPosition(v.pos); tfM2.multiplyMatrices(tfFlip, tfM);
    mine.setMatrixAt(o, tfM); mine.setMatrixAt(o + 1, v.mir ? tfM2 : tfZero); other.setMatrixAt(o, tfZero); other.setMatrixAt(o + 1, tfZero);
    const lamps = tfLamps[v.kind], braking = v.on && v.v < v.v0 - 1.5, still = v.on && v.v < 1, hl = v.len / 2;
    for (let k = 0; k < TF_LN; k++) { const q = lamps[k], role = q[6], on = role !== 2 || (v.halt || still) && flash, j = o * TF_LN + k * 2;
      tfM3.makeScale(on ? q[3] : 0, q[4], q[5]).setPosition(q[0], q[1], q[2]).premultiply(tfM); tfLamp.setMatrixAt(j, tfM3);
      if (v.mir) tfLamp.setMatrixAt(j + 1, tfM3.premultiply(tfFlip)); else tfLamp.setMatrixAt(j + 1, tfZero);
      const c = role === 0 ? tfHEAD : role === 1 ? braking ? tfSTOP : tfTAIL : role === 2 ? tfAMB : tfSIGN; tfCol.setRGB(c[0], c[1], c[2]); tfLamp.setColorAt(j, tfCol); tfLamp.setColorAt(j + 1, tfCol); }
    tfM2.makeScale(3.4, 1, 13).setPosition(0, .1, hl + 5.6).premultiply(tfM); tfPool.setMatrixAt(o, tfM2); tfPool.setColorAt(o, tfCol.setRGB(.15 * sc, .135 * sc, .1 * sc));
    tfM2.makeScale(3.2, 1, braking ? 7.5 : 5).setPosition(0, .1, -hl - 2).premultiply(tfM); tfPool.setMatrixAt(o + 1, tfM2); tfPool.setColorAt(o + 1, braking ? tfCol.setRGB(.8 * sc, .05 * sc, .03 * sc) : tfCol.setRGB(.36 * sc, .025 * sc, .015 * sc));
    tfPose(v, s); // leave the true pose for the next step
  }
  b0.instanceMatrix.needsUpdate = b1.instanceMatrix.needsUpdate = tfLamp.instanceMatrix.needsUpdate = tfPool.instanceMatrix.needsUpdate = tfLamp.instanceColor.needsUpdate = tfPool.instanceColor.needsUpdate = true;
});
