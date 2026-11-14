"""Live traffic check (src/58-traffic.js) in headless Chrome. Usage: python3 test/traffic.py [outdir] [seeds=2] [laps=2] [shots=1] [only=scope,race,contact,weapons,pause,alloc]   (run ./build.sh first)
1. Scope: traffic only on a track whose def asks for it, none left over after a track change, a fresh street on restart, frozen while paused.
2. Rules, checked on every step of full 8-car races at each difficulty: vehicles stay inside their runs and lanes and out of the keep-out
   zones (grid, Cenotaph island, route mouths, the leap's merge, the underpass), at most two lanes of a run carry traffic, no vehicle
   appears or vanishes where a camera could see it, none is dropped in front of a racer, nothing within sight of the grid at GO.
3. AI: vehicles overtaken, contacts with traffic, time sat behind a vehicle, repeat hits on the same vehicle, resets and lap times, against the
   same races with density 0. One more set runs with pickups on ('+ weapons'): cars that are blown about do meet traffic, and that is reported, not judged.
4. Contact, scripted: square into the back of a bus, offset, a flank, a stopped bus, a bus arriving behind a stopped car, a car dropped on a roof,
   a car put back by SD.respawn beside traffic. The car is never launched, held or reset and the vehicle never moves off its line.
   Also: a vehicle stops short of big wreckage in its lane and moves off when it has gone.
5. Weapons: rocket, seeker, mine and shockwave leave traffic exactly as it was.
6. No allocation in the step and frame handlers (sampling heap profiler). Screenshots for 1 and 2 players.
Exits 1 on any broken rule, page error or NaN."""
import sys, json, os, tempfile
from playwright.sync_api import sync_playwright
here = os.path.dirname(os.path.abspath(__file__))
out = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else tempfile.gettempdir()
seeds = int(sys.argv[2]) if len(sys.argv) > 2 else 2
laps = int(sys.argv[3]) if len(sys.argv) > 3 else 2
shots = (sys.argv[4] if len(sys.argv) > 4 else '1') != '0'
only = sys.argv[5].split(',') if len(sys.argv) > 5 else ['scope', 'race', 'contact', 'weapons', 'pause', 'alloc']
os.makedirs(out, exist_ok=True)
html = open(os.path.join(here, '..', 'stormdrain.html')).read()
page = os.path.join(out, 'stormdrain-traffic.html')
open(page, 'w').write('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>' + html + '</body></html>')
bad = []
def need(ok, msg):
    if not ok: bad.append(msg); print('  !! ' + msg)

# keep-out zones on LONDON SW1, from the track author's notes: [from, to, lateral from, lateral to] in metres (lateral: right of the crown)
ZONES = [[4600, 4937.3, -99, 99, 'Piccadilly and the grid'], [0, 370, -99, 99, 'start straight'], [1196, 1234, -3.4, 3.4, 'Cenotaph island'], [2512, 2600, -99, 0, 'Waterloo Tube mouth'],
         [3690, 3740, -99, 0, 'cab rank leap mouth'], [3950, 3995, -99, 0, 'leap merge'], [3075, 3358, -99, 99, 'Strand underpass']]

COMMON = r'''
window.__tf = (() => { const SD = window.__sd, W = window, H = { ev: null, hook: false };
  const seed = n => { let sd = n * 7919 + 13; Math.random = () => (sd = (sd * 16807) % 2147483647) / 2147483647; };
  const gap = (a, b) => { const L = SD.track.len; return ((a - b + L / 2) % L + L) % L - L / 2; }; // signed metres from b to a
  const london = () => SD.trackDefs.findIndex(d => d.traffic);
  if (!H.hook) { H.hook = true; SD.on('traffic', (c, v, vr) => { if (H.ev) H.ev(c, v, vr); }); }
  return { SD, H, seed, gap, london };
})();'''

RACE = r'''(o) => { const { SD, H, seed, gap } = window.__tf, T = SD.traffic, tr = SD.loadTrack(o.track), len = tr.len; seed(o.seed);
  SD.cfg.difficulty = o.diff; SD.cfg.laps = o.laps; if (o.n !== undefined) { tr.def.traffic.n0 = tr.def.traffic.n0 === undefined ? tr.def.traffic.n : tr.def.traffic.n0; tr.def.traffic.n = o.n; SD.loadTrack(o.track); }
  SD.setupRace(o.humans, 8 - o.humans); SD.layout(o.humans); for (let k = 0; k < o.humans; k++) SD.cars[k].auto = true; if (o.items === false && SD.pickups) for (const q of SD.pickups) q.on = false;
  const cars = SD.cars, L = T.list, R = SD.race, views = SD.views, viol = {}, bump = m => { viol[m] = (viol[m] || 0) + 1; };
  const st = cars.map(c => ({ name: (c.human ? '*' : '') + c.name, hits: 0, sq: 0, air: 0, resets: 0, behind: 0, run: 0, maxRun: 0, rep: 0, lastV: -1, lastT: -9, cnt: 0, laps: [], lapSeen: 0, lost: 0, pass: 0, near: 0, close: 99, g: L.map(() => 0) }));
  const was = L.map(() => ({ on: false, s: 0, lane: -1, run: -1, x: 0, y: 0, z: 0 }));
  let spawns = 0, gone = 0, halts = 0, go = null, nan = false, maxOn = 0, sumOn = 0, steps = 0, minSpawnAhead = 1e9, minSeenGap = 1e9, hitLaunch = 0, hitReset = 0;
  H.ev = (c, v, vr) => { const s = st[cars.indexOf(c)]; if (!s) return; s.hits++; if (vr > 30) s.sq++; if (s.lastV === v.id && R.time - s.lastT < 4) { s.cnt++; s.rep = Math.max(s.rep, s.cnt); } else s.cnt = 1; s.lastV = v.id; s.lastT = R.time; s.hitOn = c.on; s.hitStep = steps; };
  const seenBy = (s, x, y, z) => { let best = 1e9; for (const v of views) { const c = v.car; if (!c) continue; const g = gap(s, c.s), d = Math.hypot(x - c.pos.x, y - c.pos.y, z - c.pos.z); if (g < 500 && g > -140 || d < 260) return 0; best = Math.min(best, g >= 500 ? g - 500 : -140 - g, d - 260); } return best; };
  for (const c of cars) c.tele = false;
  for (let k = 0; k < 120 * (70 * o.laps + 60); k++) {
    if (o.items === false && SD.pickups) for (const q of SD.pickups) q.on = false;
    const locked = SD.locked; SD.stepAll(1 / 120); steps++;
    if (locked && !SD.locked || (!go && !locked)) { go = { ahead: 1e9, behind: 1e9, dist: 1e9, n: 0 }; for (const v of L) if (v.on) { go.n++; for (const c of cars) { const g = gap(v.s, c.s); if (g > 0) go.ahead = Math.min(go.ahead, g); else go.behind = Math.min(go.behind, -g); go.dist = Math.min(go.dist, v.pos.distanceTo(c.pos)); } } }
    let on = 0; const lanes = T.runs.map(() => 0);
    for (let i = 0; i < L.length; i++) { const v = L[i], w = was[i];
      if (v.on) { on++; const r = T.runs[v.run]; lanes[v.run] |= 1 << v.lane;
        if (!isFinite(v.s + v.th + v.v + v.pos.x + v.pos.y + v.pos.z)) nan = true;
        if (v.s - v.len / 2 < r.a - .01 || v.s + v.len / 2 > r.b + .5) bump('outside its run'); if (!(r.mask >> v.lane & 1)) bump('lane not allowed on this run');
        for (const z of o.zones) if (v.s + v.len / 2 > z[0] && v.s - v.len / 2 < z[1] && v.x + v.w / 2 > z[2] && v.x - v.w / 2 < z[3]) bump('inside keep-out: ' + z[4]);
        if (v.v > v.v0 * 1.001 + .01 || v.v < 0) bump('speed off its cruise');
        if (w.on && (v.lane !== w.lane || v.run !== w.run || v.s < w.s - 1e-6)) { if (v.s < w.s - 30 || v.run !== w.run) { /* a new life in the same slot: handled below */ } else bump('changed lane or reversed'); }
        if (!w.on || v.run !== w.run || v.s < w.s - 30) { spawns++; if (!locked && R.phase !== 'count') { const m = seenBy(v.s, v.pos.x, v.pos.y, v.pos.z); if (m <= 0) bump('appeared in sight'); else minSeenGap = Math.min(minSeenGap, m); for (const c of cars) { const g = gap(v.s, c.s); if (g > -80 && g < 220) bump('appeared in front of a racer'); if (g > 0) minSpawnAhead = Math.min(minSpawnAhead, g); } } }
        if (v.halt && !w.halt) halts++; w.halt = v.halt; w.s = v.s; w.lane = v.lane; w.run = v.run; w.x = v.pos.x; w.y = v.pos.y; w.z = v.pos.z;
      } else if (w.on) { gone++; const m = seenBy(w.s, w.x, w.y, w.z); if (m <= 0) bump('vanished in sight'); else minSeenGap = Math.min(minSeenGap, m); }
      w.on = v.on; }
    lanes.forEach(m => { let n = 0; for (let b = 0; b < 4; b++) n += m >> b & 1; if (n > 2) bump('more than two lanes of a run in use'); });
    maxOn = Math.max(maxOn, on); if (R.phase !== 'count') sumOn += on;
    for (let j = 0; j < cars.length; j++) { const c = cars[j], s = st[j];
      if (!isFinite(c.pos.x + c.pos.y + c.pos.z + c.s + c.th + c.psi + c.total + c.vs)) nan = true;
      if (c.lap > s.lapSeen) { if (s.lapSeen > 0) s.laps.push(+c.last.toFixed(2)); s.lapSeen = c.lap; }
      if (c.finished) continue; if (!c.on) s.air++;
      if (c.tele) { s.resets++; c.tele = false; if (steps - s.hitStep < 360) hitReset++; }
      if (s.hitStep === steps - 30 && s.hitOn && !c.on) hitLaunch++; // on the road at the hit, in the air a quarter second later
      for (let i = 0; i < L.length; i++) { const v = L[i]; if (!v.on || c.br) { s.g[i] = 0; continue; } const g = gap(c.s, v.s), x = Math.abs((c.th - v.th) * tr.R[c.i]); // overtakes: the car's gap to a vehicle goes from behind to ahead
        if (s.g[i] < 0 && g >= 0 && g < 5) { s.pass++; if (x < 8.5) s.near++; s.close = Math.min(s.close, x - v.w / 2 - 1.15); } s.g[i] = g; }
      let sit = false; for (const v of L) if (v.on && !c.br) { const g = gap(v.s, c.s) - v.len / 2; if (g > 0 && g < 16 && Math.abs((c.th - v.th) * tr.R[c.i]) < 2.6 && c.vs < v.v + 5) sit = true; }
      if (sit) { s.behind++; s.run++; s.maxRun = Math.max(s.maxRun, s.run); } else s.run = 0; }
    if (cars.every(c => c.finished)) break;
  }
  H.ev = null;
  return { nan, viol, go, spawns, gone, halts, maxOn, meanOn: +(sumOn / steps).toFixed(1), n: T.n, minSeenGap: +minSeenGap.toFixed(0), minSpawnAhead: +minSpawnAhead.toFixed(0), hitLaunch, hitReset, time: +R.time.toFixed(1), allDone: cars.every(c => c.finished), totalHits: T.hits,
    rows: R.order.map(c => { const s = st[cars.indexOf(c)]; return { place: c.place, name: s.name, fin: c.finished ? +c.finishT.toFixed(1) : null, laps: s.laps, hits: s.hits, sq: s.sq, rep: s.rep, behind: +(s.behind / 120).toFixed(2), maxRun: +(s.maxRun / 120).toFixed(2), air: +(s.air / 120).toFixed(2), resets: s.resets, pass: s.pass, near: s.near, close: +s.close.toFixed(2) }; }) };
}'''

SCOPE = r'''() => { const { SD, london } = window.__tf, T = SD.traffic, li = london(), out = [];
  const snap = () => ({ live: T.live, on: T.list.filter(v => v.on).length, vis: T.meshes ? T.meshes.some(m => m.visible) : false, hz: SD.hazards.filter(h => h.kind === 'traffic').length });
  for (let i = 0; i < SD.trackDefs.length; i++) { SD.loadTrack(i); SD.setupRace(1, 7); SD.simulate(8); const a = snap(); a.track = SD.trackDefs[i].name; a.asks = !!SD.trackDefs[i].traffic; out.push(a); }
  SD.loadTrack(li); SD.setupRace(1, 7); SD.simulate(6); const before = snap(); SD.loadTrack(0); const after = snap(); SD.setupRace(1, 7); SD.simulate(6); const later = snap();
  SD.loadTrack(li); SD.setupRace(1, 7); const fresh = T.list.filter(v => v.on).map(v => v.s.toFixed(1)).join(','); SD.simulate(20); SD.setupRace(1, 7); const again = T.list.filter(v => v.on); const minS = Math.min(...again.map(v => v.s)), maxS = Math.max(...again.map(v => v.s));
  T.set(4); SD.simulate(40); const few = T.list.filter(v => v.on).length; T.set(16); SD.simulate(60); const many = T.list.filter(v => v.on).length; T.set(SD.track.def.traffic.n);
  return { tracks: out, before, after, later, restart: { n: again.length, minS: +minS.toFixed(0), maxS: +maxS.toFixed(0), hits: T.hits }, few, many }; }'''

CONTACT = r'''() => { const { SD, H, seed, gap, london } = window.__tf, T = SD.traffic, tr = SD.loadTrack(london()), L = T.list, out = []; seed(5);
  // staged on the South Bank straight (run 3 of the London def, s 1990 to 2660), where the road does not bend under the test car
  const RUN = T.runs.findIndex(r => r.a < 2100 && r.b > 2500), END = T.runs[RUN].b, R0 = tr.R[Math.floor(2300 / tr.ds)], KD = [{ len: 11, w: 2.55, h: 4.4 }, { len: 4.6, w: 1.85, h: 1.85 }];
  if (!window.__drv) { window.__drv = { f: null }; SD.on('drive', () => { const f = window.__drv.f; if (f) f(); }); }
  const stage = (veh, carS, carX, carV) => { SD.setupRace(1, 0); SD.layout(1); SD.simulate(3.4); for (const v of L) v.on = false; T.set(0); // a clean street: only what the case puts on it
    veh.forEach((q, k) => Object.assign(L[k], KD[q.kind], { on: true, kind: q.kind, lane: q.lane, run: RUN, s: q.s, v: q.v, v0: q.v0 === undefined ? q.v : q.v0, halt: !!q.halt }));
    const c = SD.cars[0]; c.auto = false; c.s = carS; c.total = carS; c.th = carX / R0; c.psi = 0; c.vs = carV; c.vl = 0; c.boost = 0; SD.stepAll(0); c.tele = false; return c; };
  const run = (name, veh, carS, carX, carV, drive, secs, extra) => { const c = stage(veh, carS, carX, carV), v = L[0], s0 = v.s, v0 = v.v, lane = v.lane; let hits = 0, vr0 = 0, air = 0, tele = 0, minV = 1e9, t = 0, past = 0, x0 = 0, nan = false, vAfter = null, held = 0, t1 = 0, shove = 0, dev = 0;
    H.ev = (cc, vv, vr) => { hits++; if (hits === 1) { vr0 = vr; x0 = c.th * R0; } };
    window.__drv.f = () => { const i = c.input, aim = hits ? 0 : Math.max(-.3, Math.min(.3, (carX - c.th * R0) * .12)); i.gas = 1; i.brake = 0; i.boost = false; i.fire = false;
      i.steer = Math.max(-1, Math.min(1, (aim - c.psi) * 5 / SD.steerRate(Math.max(8, c.vs)))); if (drive) drive(c, v, t); }; // holds its lane up to the first touch, then only keeps the nose straight
    if (extra) extra(c, v);
    for (let k = 0; k < 120 * secs; k++) { SD.stepAll(1 / 120); t += 1 / 120; if (!c.on) air++; if (c.tele) { tele++; c.tele = false; } minV = Math.min(minV, c.vs); if (!isFinite(c.s + c.th + c.vs + c.vl + c.pos.x + c.pos.y + c.pos.z)) nan = true;
      if (hits && vAfter === null) { if (!t1) t1 = t; if (t - t1 > .5) { vAfter = c.vs; shove = c.th * R0 - x0; } }
      if (v.on) dev = Math.max(dev, Math.abs(v.s - s0 - v0 * t), Math.abs(v.v - v0)); else if (!v.halt && Math.abs(gap(v.s, c.s)) < 100) dev = 99; // taken off the road while the car was beside it
      const g = gap(c.s, v.s); if (!past && g > v.len / 2 + 20) past = t; if (c.on && Math.abs(g) < v.len / 2 + 2.2 && Math.abs(c.th * R0 - v.x) < v.w / 2 + 1.05) held++; }
    H.ev = null; window.__drv.f = null;
    const r = { name, hits, closing: +vr0.toFixed(0), minV: +minV.toFixed(1), vAfter: vAfter === null ? null : +vAfter.toFixed(1), shove: +shove.toFixed(1), air: +(air / 120).toFixed(2), resets: tele, past: +past.toFixed(2), overlapSteps: held, vehLane: v.lane === lane, vehDrift: +dev.toFixed(3), nan, endV: +c.vs.toFixed(0), on: c.on };
    out.push(r); return r; };
  const bus = (s, lane, v, more) => Object.assign({ kind: 0, lane, s, v }, more || {}), cab = (s, lane, v, more) => Object.assign({ kind: 1, lane, s, v }, more || {});
  run('square into the back of a bus at 92', [bus(2290, 2, 24)], 2200, 3.6, 92, null, 5);
  run('1.5 m off centre into the back of a bus', [bus(2290, 2, 24)], 2200, 5.1, 92, null, 5);
  run('square into the back of a cab at 92', [cab(2290, 2, 31)], 2200, 3.6, 92, null, 5);
  run('square into the back of a kerb-lane bus', [bus(2290, 3, 24)], 2200, 12.2, 92, null, 5);
  run('clipping the corner of a bus (1 m overlap)', [bus(2290, 2, 24)], 2200, 6.0, 92, null, 5);
  run('drifting into the flank of a bus', [bus(2250, 2, 24)], 2242, 7.4, 30, (c, v, t) => { c.input.gas = c.vs < 34 ? 1 : 0; if (t < .5) c.input.steer = -.5; }, 5);
  run('full lock into the flank of a bus, held 1.2 s', [bus(2250, 2, 24)], 2242, 7.4, 30, (c, v, t) => { c.input.gas = c.vs < 34 ? 1 : 0; if (t < 1.2) c.input.steer = -1; }, 6);
  run('square into a stopped bus at the line', [bus(END - 5.8, 2, 0, { v0: 24, halt: true })], END - 140, 3.6, 92, (c) => { if (c.s > END + 40) c.input.gas = 0; }, 6);
  run('bus arrives behind a stopped car', [bus(2250, 2, 24)], 2290, 3.6, 0, (c, v, t) => { c.input.gas = t < 2.5 ? 0 : 1; }, 6);
  run('between two buses in neighbouring lanes', [bus(2290, 2, 24), bus(2290, 3, 24)], 2200, 7.9, 92, null, 4);
  run('between the two crown lanes (the respawn line)', [bus(2290, 1, 24), bus(2290, 2, 24)], 2200, 0, 92, null, 4);
  run('dropped on the roof of a bus', [bus(2290, 2, 24)], 2286, 3.6, 24, null, 6, (c, v) => { SD.blast(c, c.n.clone().multiplyScalar(26), 0); });
  run('blown sideways into a bus', [bus(2290, 2, 24)], 2288, -4, 24, null, 6, (c, v) => { SD.blast(c, c.lat.clone().multiplyScalar(14).addScaledVector(c.n, 9), 2); });
  // respawn beside traffic: lose the car level with a vehicle in every lane in turn, put it back, and watch for a contact in the next second
  let respawnHits = 0, respawns = 0; for (let lane = 0; lane < 4; lane++) for (const kind of [0, 1]) for (const off of [-6, 0, 6]) { const c = stage([{ kind, lane, s: 2300, v: 24 }], 2300 + off, 0, 60); let h = 0; H.ev = () => { h++; }; c.th = L[0].th; SD.respawn(c); respawns++; for (let k = 0; k < 120; k++) SD.stepAll(1 / 120); H.ev = null; respawnHits += h; }
  // wreckage: a big piece of debris in a vehicle's lane stops it short, a piece in the next lane does not, and it moves off when the piece has gone
  const wreck = {}; { const c = stage([bus(2250, 2, 24), bus(2250, 3, 24)], 2200, -9, 0), h = { s: 2320, th: 3.6 / R0, r: 2.5, kind: 'debris', big: true, pos: c.pos.clone() }; SD.hazards.push(h); window.__drv.f = () => { c.input.gas = 0; };
    for (let k = 0; k < 120 * 6; k++) SD.stepAll(1 / 120); wreck.gap = +(h.s - h.r - (L[0].s + 5.5)).toFixed(1); wreck.v = +L[0].v.toFixed(2); wreck.other = +L[1].v.toFixed(1); wreck.on = L[0].on && L[1].on;
    SD.hazards.splice(SD.hazards.indexOf(h), 1); for (let k = 0; k < 120 * 6; k++) SD.stepAll(1 / 120); wreck.after = +L[0].v.toFixed(1); window.__drv.f = null; }
  T.set(tr.def.traffic.n);
  return { cases: out, respawns, respawnHits, wreck }; }'''

WEAPONS = r'''() => { const { SD, H, seed, gap, london } = window.__tf, T = SD.traffic, tr = SD.loadTrack(london()), L = T.list, out = []; seed(9); if (!SD.wp) return { skipped: 'no weapons module' };
  const KD = { len: 11, w: 2.55, h: 4.4 }, R0 = tr.R[Math.floor(2300 / tr.ds)], RUN = T.runs.findIndex(r => r.a < 2100 && r.b > 2500), B = 2300;
  for (const id of ['rocket', 'eel', 'fatberg', 'hammer']) { SD.setupRace(2, 0); SD.layout(2); SD.simulate(3.4); for (const v of L) v.on = false; T.set(0);
    Object.assign(L[0], KD, { on: true, kind: 0, lane: 2, run: RUN, s: B, v: 24, v0: 24, halt: false }); const v = L[0], c = SD.cars[0], t = SD.cars[1];
    const put = (car, s, x, vs) => { car.auto = false; car.s = s; car.total = s; car.th = x / R0; car.psi = 0; car.vs = vs; car.vl = 0; };
    if (id === 'fatberg') { put(c, B + 40, 3.6, 24); put(t, B - 300, -8, 0); } else if (id === 'hammer') { put(c, B - 6, 7.4, 24); put(t, B - 300, -8, 0); } else { put(c, B - 40, 3.6, 24); put(t, B + 60, 3.6, 24); } // rocket and seeker: the bus stands between the shooter and its target
    SD.simulate(.05); const hz0 = SD.hazards.length; SD.wp.give(c, id); c.lock = t; let err = '', boom = 0, at = ''; const onBoom = pos => { boom++; if (!at) at = v.pos.distanceTo(pos) < 9 ? 'on the bus' : t.pos.distanceTo(pos) < 9 ? 'on the car beyond it' : 'elsewhere'; }; SD.on('explosion', onBoom);
    try { SD.wp.use(c); for (let k = 0; k < 120 * 4; k++) { c.vs = 24; t.vs = id === 'fatberg' || id === 'hammer' ? 0 : 24; SD.stepAll(1 / 120); } } catch (e) { err = String(e); }
    SD._h.explosion.splice(SD._h.explosion.indexOf(onBoom), 1);
    out.push({ id, err, vehOn: v.on, lane: v.lane, drift: +Math.abs(v.s - B - 24 * (4 + .05)).toFixed(2), v: +v.v.toFixed(2), mines: SD.hazards.filter(h => h.kind === 'mine').length, booms: boom, at, hzBefore: hz0 }); }
  T.set(tr.def.traffic.n); return out; }'''

with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', args=['--ignore-gpu-blocklist'])
    pg = b.new_page(viewport={'width': 1280, 'height': 720}); logs = []
    pg.on('console', lambda m: logs.append(m.type + ': ' + m.text) if m.type in ('error', 'warning') else None); pg.on('pageerror', lambda e: logs.append('PAGEERROR: ' + str(e)))
    pg.goto('file://' + page); pg.wait_for_timeout(1500); pg.evaluate(COMMON)
    li = pg.evaluate('() => window.__tf.london()')
    need(li >= 0, 'no track def asks for traffic')

    if 'scope' in only:
        print('== 1. scope')
        r = pg.evaluate(SCOPE)
        for t in r['tracks']:
            print('  %-12s asks %-5s live %-5s vehicles %2d meshes shown %s' % (t['track'], t['asks'], t['live'], t['on'], t['vis']))
            need(t['live'] == t['asks'] and (t['on'] > 0) == t['asks'] and t['vis'] == t['asks'], 'traffic state wrong on ' + t['track'])
        print('  London then OUTFALL 9: before %s, after the change %s, after a race there %s' % (r['before'], r['after'], r['later']))
        need(r['after']['on'] == 0 and not r['after']['vis'] and r['later']['on'] == 0, 'vehicles left over on another track')
        print('  restart: %d vehicles, s from %d to %d, contact count %d | density 4 gives %d out, 16 gives %d' % (r['restart']['n'], r['restart']['minS'], r['restart']['maxS'], r['restart']['hits'], r['few'], r['many']))
        need(r['restart']['minS'] >= 600 and r['restart']['maxS'] <= 4937 - 690 and r['restart']['hits'] == 0, 'restart did not give a fresh street clear of the grid')
        need(r['few'] <= 4 and r['many'] > r['few'], 'density does not follow SD.traffic.set')

    if 'race' in only:
        print('\n== 2 and 3. rules and AI, %d-lap races, 8 cars' % laps)
        summary = {}
        for label, n in (('no traffic', 0), ('traffic', None), ('+ weapons', None)):
            for diff in ((1,) if label == '+ weapons' else (0, 1, 2)):
                for seed in range(1, seeds + 1):
                    for humans in ((1, 2, 4) if (label == 'traffic' and seed == 1 and diff == 1) else (1,)):
                        o = {'track': li, 'diff': diff, 'seed': seed, 'laps': laps, 'humans': humans, 'zones': ZONES, 'items': label == '+ weapons'}
                        if n is not None: o['n'] = n
                        r = pg.evaluate(RACE, o); pg.evaluate('(i) => { const d = window.__sd.trackDefs[i].traffic; if (d.n0 !== undefined) { d.n = d.n0; } }', li)
                        ai = [x for x in r['rows'] if not x['name'].startswith('*')]; fly = [l for x in r['rows'] for l in x['laps'][1:]]
                        key = (label, diff); s = summary.setdefault(key, {'laps': [], 'hits': 0, 'sq': 0, 'rep': 0, 'behind': 0, 'maxRun': 0, 'resets': 0, 'races': 0, 'time': 0, 'air': 0, 'pass': 0, 'near': 0, 'close': 99})
                        s['laps'] += fly; s['hits'] += sum(x['hits'] for x in r['rows']); s['sq'] += sum(x['sq'] for x in r['rows']); s['rep'] = max([s['rep']] + [x['rep'] for x in r['rows']]); s['behind'] += sum(x['behind'] for x in r['rows'])
                        s['maxRun'] = max([s['maxRun']] + [x['maxRun'] for x in r['rows']]); s['resets'] += sum(x['resets'] for x in r['rows']); s['races'] += 1; s['time'] += r['time']; s['air'] += sum(x['air'] for x in r['rows']); s['pass'] += sum(x['pass'] for x in r['rows']); s['near'] += sum(x['near'] for x in r['rows']); s['close'] = min([s['close']] + [x['close'] for x in r['rows']])
                        print('  %-10s diff %d seed %d views %d: race %.0fs, vehicles out %d (mean %.1f), joined %d, left %d, stopped at a line %d, GO: nearest %s m ahead, %s m behind, %s m in a straight line | contacts %d (square %d), hit then airborne %d, hit then reset %d, worst sit behind %.1fs | nearest to a camera when joining or leaving +%s m, nearest racer behind a new vehicle %s m'
                              % (label, diff, seed, humans, r['time'], r['maxOn'], r['meanOn'], r['spawns'], r['gone'], r['halts'], ('%.0f' % r['go']['ahead']) if r['go'] and r['go']['n'] else '-', ('%.0f' % r['go']['behind']) if r['go'] and r['go']['n'] else '-', ('%.0f' % r['go']['dist']) if r['go'] and r['go']['n'] else '-',
                                 sum(x['hits'] for x in r['rows']), sum(x['sq'] for x in r['rows']), r['hitLaunch'], r['hitReset'], max(x['maxRun'] for x in r['rows']), r['minSeenGap'] if r['minSeenGap'] < 1e8 else '-', r['minSpawnAhead'] if r['minSpawnAhead'] < 1e8 else '-'))
                        for k, v in r['viol'].items(): need(False, '%s x%d (%s diff %d seed %d)' % (k, v, label, diff, seed))
                        need(not r['nan'], 'NaN'); need(r['allDone'], 'race not finished (%s diff %d seed %d)' % (label, diff, seed))
                        if label == '+ weapons': need(r['go'] and r['go']['ahead'] >= 590 and r['go']['behind'] >= 590, 'a vehicle within 590 m of the grid at GO')
                        elif n is None:
                            need(r['go'] and r['go']['n'] > 0 and r['go']['ahead'] >= 590 and r['go']['behind'] >= 590, 'a vehicle within 590 m of the grid at GO'); need(r['hitLaunch'] == 0, 'a car left the road after touching traffic'); need(r['hitReset'] == 0, 'a car was reset within 3 s of touching traffic')
                            need(max(x['maxRun'] for x in ai) < 3, 'an AI car sat behind a vehicle for 3 s'); need(max(x['rep'] for x in ai) < 3, 'an AI car hit the same vehicle three times running')
                        else: need(r['maxOn'] == 0, 'vehicles out with density 0')
        print('\n  per race            lap mean  best   worst | vehicles overtaken (in the next lane), closest clear m | contacts (square on) | s sat behind | resets | s airborne')
        for diff in (0, 1, 2):
            for label in ('no traffic', 'traffic', '+ weapons'):
                if (label, diff) not in summary: continue
                s = summary[(label, diff)]; k = s['races']
                print('  diff %d %-10s  %7.2f %6.2f %6.2f | %5.1f (%.1f), %s | %5.1f (%.1f) | %5.1f | %4.1f | %5.1f' % (diff, label, sum(s['laps']) / max(1, len(s['laps'])), min(s['laps'] or [0]), max(s['laps'] or [0]), s['pass'] / k, s['near'] / k, ('%.2f' % s['close']) if s['close'] < 90 else '-', s['hits'] / k, s['sq'] / k, s['behind'] / k, s['resets'] / k, s['air'] / k))

    if 'contact' in only:
        print('\n== 4. contact')
        r = pg.evaluate(CONTACT)
        print('  %-48s %4s %7s %6s %6s %6s %5s %6s %6s %7s | vehicle off its line by' % ('case', 'hits', 'closing', 'min v', '+0.5s', 'shove', 'air s', 'resets', 'past s', 'overlap'))
        for c in r['cases']:
            print('  %-48s %4d %7d %6.1f %6s %6.1f %5.2f %6d %6.2f %7d | %.3f' % (c['name'], c['hits'], c['closing'], c['minV'], c['vAfter'], c['shove'], c['air'], c['resets'], c['past'], c['overlapSteps'], c['vehDrift']))
            need(not c['nan'], 'NaN in ' + c['name']); need(c['resets'] == 0, 'car reset in ' + c['name']); need(c['vehLane'] and c['vehDrift'] < .01, 'vehicle disturbed in ' + c['name'])
            need(c['past'] > 0, 'car never got past in ' + c['name']); need(c['overlapSteps'] < 30, 'car held inside a vehicle in ' + c['name'])
            if 'roof' not in c['name'] and 'blown' not in c['name']: need(c['air'] == 0, 'car launched in ' + c['name'])
        if 'between' not in c['name']: need(c['hits'] >= 1, 'no contact in ' + c['name'] + ' (the case missed)')
        by = {c['name']: c for c in r['cases']}; sq = by['square into the back of a bus at 92']; need(sq['hits'] >= 1 and 17 <= sq['minV'] <= 25 and abs(sq['shove']) > 1.5, 'a square hit should bring the car down to the speed of the bus and shoulder it aside')
        need(by['square into the back of a kerb-lane bus']['shove'] < -1.5, 'off a kerb-lane bus the car should go towards the crown')
        need(by['between two buses in neighbouring lanes']['hits'] == 0 and by['between the two crown lanes (the respawn line)']['hits'] == 0, 'a car should fit between vehicles in neighbouring lanes')
        print('  put back by SD.respawn level with a vehicle, every lane and kind: %d respawns, %d contacts in the next second' % (r['respawns'], r['respawnHits'])); need(r['respawnHits'] == 0, 'a respawned car touched traffic')
        w = r['wreck']; print('  wreckage in lane: the bus stops %.1f m short of it (speed %.2f), the bus in the next lane carries on at %.1f, and it moves off again at %.1f once the piece has gone' % (w['gap'], w['v'], w['other'], w['after']))
        need(w['on'] and w['v'] < .1 and 1 < w['gap'] < 8 and w['other'] > 20 and w['after'] > 20, 'traffic does not stop for wreckage in its lane')

    if 'weapons' in only:
        print('\n== 5. weapons')
        r = pg.evaluate(WEAPONS)
        if isinstance(r, dict): print('  ' + r['skipped'])
        else:
            for w in r:
                print('  %-8s vehicle on %s, lane %d, off its line by %.2f m, speed %.2f, mines on the road %d, explosions %d %s %s' % (w['id'], w['vehOn'], w['lane'], w['drift'], w['v'], w['mines'], w['booms'], ('(burst ' + w['at'] + ')') if w['at'] else '', w['err']))
                need(not w['err'] and w['vehOn'] and w['lane'] == 2 and w['drift'] < .6 and abs(w['v'] - 24) < .01, 'traffic disturbed by ' + w['id'])
            need(r[2]['mines'] == 1, 'a vehicle set off or removed a mine')

    if 'pause' in only:
        print('\n== 1b. pause')
        pg.evaluate('(i) => { const SD = window.__sd; SD.cfg.track = i; SD.loadTrack(i); SD.cfg.players = 1; SD.cfg.ai = 7; }', li); pg.click('#b-drive'); pg.wait_for_timeout(5200)
        snap = "() => window.__sd.traffic.list.filter(v => v.on).map(v => v.s.toFixed(3)).join(',')"
        a0 = pg.evaluate(snap); pg.wait_for_timeout(400); a1 = pg.evaluate(snap); pg.keyboard.press('Escape'); pg.wait_for_timeout(300); st = pg.evaluate('() => window.__sd.state'); p0 = pg.evaluate(snap); pg.wait_for_timeout(700); p1 = pg.evaluate(snap)
        pg.keyboard.press('Escape'); pg.wait_for_timeout(500); a2 = pg.evaluate(snap)
        print('  moving before the pause: %s, state %s, frozen while paused: %s, moving again after: %s' % (a0 != a1, st, p0 == p1, a2 != p1)); need(a0 != a1 and st == 'paused' and p0 == p1 and a2 != p1, 'pause does not freeze traffic')

    if 'alloc' in only:
        print('\n== 6. allocation')
        pg.evaluate('''(i) => { const { SD, seed } = window.__tf; seed(3); SD.loadTrack(i); SD.cfg.difficulty = 1; SD.setupRace(1, 7); SD.layout(1); SD.cars[0].auto = true; SD.simulate(90); for (let k = 0; k < 600; k++) for (const f of SD._h.frame) f(1 / 60); }''', li)
        cdp = pg.context.new_cdp_session(pg); cdp.send('HeapProfiler.enable'); cdp.send('HeapProfiler.startSampling', {'samplingInterval': 256})
        pg.evaluate('''() => { const SD = window.__sd, st = SD._h.step, fr = SD._h.frame; for (let k = 0; k < 120 * 240; k++) { SD.stepAll(1 / 120); if (k % 2 === 0) for (const f of fr) f(1 / 60); } }''')
        prof = cdp.send('HeapProfiler.stopSampling')['profile']; lines = open(page).read().split('\n')
        lo = next(i for i, l in enumerate(lines) if 'live traffic: buses and cabs to dodge' in l) + 1; hi = next((i for i, l in enumerate(lines) if i > lo and l.startswith('/* ================= ') and 'live traffic' not in l), len(lines)) + 1
        mine = 0; total = 0; names = {}
        def walk(n):
            global mine, total
            cf = n['callFrame']; ln = cf['lineNumber'] + 1; sz = n.get('selfSize', 0); total += sz
            if sz and (lo <= ln < hi or cf['functionName'].startswith('tf') or cf['functionName'].startswith('ai')): mine += sz; names[cf['functionName'] or 'line %d' % ln] = names.get(cf['functionName'] or 'line %d' % ln, 0) + sz
            for ch in n.get('children', []): walk(ch)
        walk(prof['head'])
        print('  240 s of racing with traffic, 28800 steps and 14400 frames of handlers: %d bytes sampled in all, %d in traffic or AI code %s' % (total, mine, names or '')); need(mine < 28800 * 2, 'traffic or AI code allocates on every step')

    if shots:
        print('\n== screenshots')
        STAGE = '''(n) => { const SD = window.__sd, T = SD.traffic, tr = SD.track, L = T.list; SD.simulate(4); SD.locked = true; for (const v of L) v.on = false;
          const put = (k, kind, lane, s, halt) => Object.assign(L[k], [{ len: 11, w: 2.55, h: 4.4 }, { len: 4.6, w: 1.85, h: 1.85 }][kind], { on: true, kind, lane, run: 0, s, v: 0, v0: 20, halt: !!halt });
          put(0, 0, 2, 500); put(1, 1, 1, 486); put(2, 0, 0, 560); put(3, 1, 3, 502, true); put(4, 0, 3, 532, true); put(5, 1, 2, 545);
          const R0 = tr.R[Math.floor(468 / tr.ds)]; for (let k = 0; k < SD.cars.length; k++) { const c = SD.cars[k]; c.s = k < n ? 478 - k * 6 : 300 - k * 8; c.total = c.s; c.th = (k < n ? [.6, -7, 7.5, -3][k] : (k % 2 ? -5 : 5)) / R0; c.psi = 0; c.vs = 0; c.vl = 0; c.br = 0; }
          SD.locked = false; SD.simulate(.01); SD.locked = true; SD.simulate(.8); return L.filter(v => v.on).length; }'''
        st = pg.evaluate('() => window.__sd.state')
        if st == 'paused': pg.keyboard.press('Escape')
        elif st != 'drive': pg.evaluate('(i) => { const SD = window.__sd; SD.cfg.track = i; SD.loadTrack(i); }', li); pg.click('#b-again' if st == 'results' else '#b-drive')
        pg.wait_for_timeout(400)
        for n in (1, 2):
            pg.evaluate('(n) => { const SD = window.__sd; SD.cfg.players = n; SD.setupRace(n, 8 - n); SD.layout(n); }', n); pg.wait_for_timeout(300)
            k = pg.evaluate(STAGE, n); pg.wait_for_timeout(1300); f = os.path.join(out, 'traffic-%dp.png' % n); pg.screenshot(path=f); print('  %s (%d vehicles staged)' % (f, k))

    fatal = pg.evaluate('()=>document.querySelector("#fatal").hidden ? "" : document.querySelector("#fatal").textContent')
    print('\nfatal:', fatal or 'none'); print('\n'.join(logs[:20]) or 'no console errors'); b.close()
    if bad: print('\nFAILED:\n  ' + '\n  '.join(sorted(set(bad))))
    else: print('\nall traffic checks passed')
    sys.exit(1 if (bad or fatal or any('PAGEERROR' in l for l in logs)) else 0)
