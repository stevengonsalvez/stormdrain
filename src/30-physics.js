/* ================= physics =================
   Cars live in track space: s along the centreline, th around the cross-section, psi heading relative to the track.
   On the surface they are kinematic; when support goes negative they detach and fly as free bodies until they touch down.
   Alternate routes (track.spurs, see 10-track.js): a car on spur k has br = k + 1 and bu metres along it; s and total go on counting in
   main-track metres, th is the angle on the spur's own cross-section. rk marks a route in progress (on the spur, or in the air beyond the
   end of an open one): a car lost while rk is set goes back to the fork with the total it had there, so a failed shortcut never gains ground. */
const G = V(0, -30, 0), H = .78, STEP = 1 / 120, SLOW = .5, ASSIST = .5, GRIP_K = .019, GRIP_MAX = 45;
// PACE: simulated seconds per real second. Tracks, jumps, pads and weapons were all tuned at 3 g and 330 km/h; running the whole simulation at .6
// is the same world at 1.1 g and 200 km/h, with every jump still landing where it did. Speeds and accelerations in the code stay in simulated units:
// multiply a speed by PACE (an acceleration by PACE squared) for what the driver sees. Clocks shown to the driver count real seconds.
// Steering is grip limited: yaw rate is LAT / speed (never more than YAW), so the car turns in less the faster it goes and tight bends need the brake.
const PACE = .6, LAT = 40, YAW = 1.6, steerRate = v => Math.min(YAW, LAT / Math.max(v, 1));
const fr = { p: V(), t: V(), n: V(), b: V(), k: V(), R: 0, A: 0, i: 0 }, loc = {}, loc2 = {}, VOID = .01; // a sheet narrower than VOID is a gap: nothing to drive or land on
const nrm = V(), lat = V(), fw = V(), up = V(), rt = V(), tA = V(), tB = V(), tC = V(), m4 = new T3.Matrix4(), q1 = new T3.Quaternion();
function newCar(id) {
  return { id, name: 'CAR ' + (id + 1), human: false, player: -1, auto: false, active: false, input: { steer: 0, gas: 0, brake: 0, boost: false, fire: false },
    s: 0, th: 0, psi: 0, vs: 0, vl: 0, vF: 0, on: true, flip: false, air: 0, i: 0, pos: V(), vel: V(), n: V(0, 1, 0), t: V(1, 0, 0), lat: V(0, 0, 1), q: new T3.Quaternion(), w: V(),
    steer: 0, gas: 0, boost: 1, boosting: false, support: 30, power: 1, surge: 0, drag: 0, lane: 0,
    total: 0, lap: 0, lapT: 0, last: 0, best: 0, place: 1, finished: false, finishT: 0, item: null, impact: 0, scrape: 0, tele: true,
    slow: 0, pp: V(), sp: V(), rp: V(), pq: new T3.Quaternion(), sq: new T3.Quaternion(), bl: false, // slow = seconds of slowed time left. The rest is render blending, see SD.blend
    br: 0, bu: 0, bi: 0, rk: 0, rkT: 0, mIn: false, noFork: false }; // alternate routes: spur the car is on (0 = main), metres along it, spur sample, route in progress, total at its fork, was inside the main channel last step (airborne over a spur)
}
const sheet = c => c.br ? track.spurs[c.br - 1] : track; // the surface a car is on: a spur or the main track
const gapS = (a, b) => mod(a - b + track.len / 2, track.len) - track.len / 2; // signed main-track distance from b to a
function pose(c, snap) { // world position, orientation and velocity from track-space state
  const f = sheet(c).at(c.br ? c.bu : c.s, fr), ct = Math.cos(c.th), st = Math.sin(c.th);
  nrm.copy(f.n).multiplyScalar(ct).addScaledVector(f.b, -st); lat.copy(f.n).multiplyScalar(st).addScaledVector(f.b, ct);
  c.pos.copy(f.p).addScaledVector(f.n, f.R * (1 - ct)).addScaledVector(f.b, f.R * st).addScaledVector(nrm, H);
  fw.copy(f.t).multiplyScalar(Math.cos(c.psi)).addScaledVector(lat, Math.sin(c.psi));
  up.copy(nrm).multiplyScalar(c.flip ? -1 : 1); rt.crossVectors(up, fw);
  q1.setFromRotationMatrix(m4.makeBasis(rt, up, fw)); if (snap) c.q.copy(q1); else c.q.slerp(q1, .16);
  c.vel.copy(f.t).multiplyScalar(c.vs).addScaledVector(lat, c.vl); c.n.copy(nrm); c.t.copy(f.t); c.lat.copy(lat);
  if (c.br) { c.bi = f.i; c.i = Math.floor(c.s / track.ds) % track.n; } else c.i = f.i; return f; // c.i is always a main-track sample
}
function place(c, s, v, th) { c.br = c.rk = 0; c.s = mod(s, track.len); c.th = th || 0; c.psi = 0; c.vs = v; c.vl = 0; c.on = true; c.flip = false; c.air = 0; c.w.set(0, 0, 0); c.tele = true; pose(c, true); }
// put a lost car back: where it is, or at the fork of the route it was trying, with the total it had there less the run-up
function reset(c) { if (c.rk) { const sp = track.spurs[c.rk - 1]; c.total = c.rkT - 20; place(c, sp.a - 20, 25, 0); SD.emit('routeFail', c, sp); } else place(c, c.s, 25); }
// an airborne car meets sheet tk at L (a locate result): if it is on the inside of the surface and moving into it, it lands there
function touchDown(c, tk, L) {
  const f = L.f, r = L.r, lim = f.R - H, full = f.A >= PI - .02;
  tC.copy(f.b).multiplyScalar(L.x / r).addScaledVector(f.n, -L.y / r); const vr = c.vel.dot(tC);
  if (!(r >= lim && r < lim + 4 && vr > 0 && f.A > VOID && (full || Math.abs(L.th) <= f.A + .06))) return false;
  c.th = full ? L.th : clamp(L.th, -f.A, f.A); const ct = Math.cos(c.th), st = Math.sin(c.th); // whichever side faces the surface becomes the running side
  nrm.copy(f.n).multiplyScalar(ct).addScaledVector(f.b, -st); lat.copy(f.n).multiplyScalar(st).addScaledVector(f.b, ct);
  c.flip = up.set(0, 1, 0).applyQuaternion(c.q).dot(nrm) < 0;
  c.vs = c.vel.dot(f.t); c.vl = c.vel.dot(lat); // fw still holds the car's forward axis from the caller
  const pv = Math.atan2(c.vl, c.vs), pf = fw.dot(f.t), pl = fw.dot(lat); c.psi = Math.hypot(pf, pl) > .3 ? Math.atan2(pl, pf) : pv;
  if (Math.cos(c.psi - pv) < .3 && Math.hypot(c.vs, c.vl) > 10) c.psi = pv;
  c.impact = Math.max(c.impact, vr); c.on = true; return true;
}

function stepCar(c, dt) {
  const inp = c.input, lock = SD.locked, gas = lock ? 0 : inp.gas, brake = lock ? 0 : inp.brake, spurs = track.spurs;
  c.steer += (inp.steer - c.steer) * Math.min(1, dt * 9); c.gas = gas;
  c.dry = inp.boost && (c.dry || c.boost <= .02); // ran the tank dry with boost held: it stays off until the key comes up, instead of relighting every few steps on the trickle of regen
  c.boosting = !lock && inp.boost && !c.dry && gas > 0;
  c.boost = clamp(c.boost + (c.boosting ? -.3 : .11) * dt, 0, 1);
  if (c.surge > 0) c.surge -= dt; if (c.drag > 0) c.drag -= dt;
  if (c.on) {
    const sp = c.br ? spurs[c.br - 1] : null, f = (sp || track).at(sp ? c.bu : c.s, fr), ct = Math.cos(c.th), st = Math.sin(c.th);
    nrm.copy(f.n).multiplyScalar(ct).addScaledVector(f.b, -st); lat.copy(f.n).multiplyScalar(st).addScaledVector(f.b, ct);
    let cp = Math.cos(c.psi), sp2 = Math.sin(c.psi), vF = c.vs * cp + c.vl * sp2, vS = -c.vs * sp2 + c.vl * cp;
    c.psi += c.steer * steerRate(Math.abs(vF)) * dt * clamp(vF / 8, -1, 1);
    vF += (gas * 38 * c.power + (c.boosting ? 18 : 0) + (c.surge > 0 ? 40 : 0) - brake * (vF > 1 ? 70 : 22) - .0042 * vF * Math.abs(vF) * (c.drag > 0 ? 3.5 : 1) - .03 * vF) * dt;
    if (lock) vF *= Math.exp(-8 * dt);
    if (vF < -25) vF = -25;
    c.vF = vF;
    vS *= Math.exp(-(brake > .5 && Math.abs(c.steer) > .5 ? 2.2 : 7) * dt); // brake + steer loosens the belts into a slide
    cp = Math.cos(c.psi); sp2 = Math.sin(c.psi);
    let vs = vF * cp - vS * sp2 + G.dot(f.t) * .5 * dt, vl = vF * sp2 + vS * cp + G.dot(lat) * dt;
    // the track bends under the car: in track space that rotates velocity and heading. ASSIST steers part of it for you.
    const kL = f.k.dot(lat), kN = f.k.dot(nrm), rot = -vs * kL * dt * (1 - ASSIST), cr = Math.cos(rot), sr = Math.sin(rot);
    c.vs = vs * cr - vl * sr; c.vl = vs * sr + vl * cr; c.psi += rot;
    const adv = c.vs * dt, u0 = c.bu; let fA = f.A, off = false;
    if (sp) { c.bu += adv; c.total += adv * sp.rate; c.s = sp.sOf(clamp(c.bu, 0, sp.L)); } else { c.s = mod(c.s + adv, track.len); c.total += adv; }
    c.th += c.vl / f.R * dt;
    if (sp) { // on a spur: baffles and pads, then the two ends
      for (let k = 0; k < sp.blocks.length; k++) { const b = sp.blocks[k]; if (u0 < b.u && c.bu >= b.u && Math.abs(mod(c.th - b.th + PI, 2 * PI) - PI) < b.w) { c.vs *= .3; c.vl *= .3; c.impact = Math.max(c.impact, 26); c.scrape = Math.max(c.scrape, 40); SD.emit('routeHit', c, sp); } }
      for (let k = 0; k < sp.pads.length; k++) { const b = sp.pads[k]; if (c.surge <= .9 && Math.abs(c.bu - b.u) < b.len / 2 + 1 && Math.abs(mod(c.th - b.th + PI, 2 * PI) - PI) * f.R < b.r + .6) { c.surge = 1.2; if (SD.sfx) SD.sfx('surge', .7, c.pos); SD.emit('pad', c, b); } }
      if (c.bu >= sp.L) { if (sp.open) off = true; else { c.br = c.rk = 0; c.s = mod(sp.b + (c.bu - sp.L), track.len); c.th += sp.thb; fA = track.at(c.s, fr).A; } } // merged, or off the end of a jump
      else if (c.bu < 0) { c.br = c.rk = 0; c.s = mod(sp.a + c.bu, track.len); c.th += sp.tha; fA = track.at(c.s, fr).A; } // backed out through the fork
    } else if (adv > 0 && !c.noFork) for (let k = 0; k < spurs.length; k++) { // crossing a fork line: inside the mouth is on the spur, the rim of the mouth costs speed
      const q = spurs[k], g = gapS(c.s, q.a); if (g < 0 || g >= adv + 1e-6) continue; const d = c.th - q.tha, e = Math.abs(d) - q.ma;
      if (e <= 0) { c.br = c.rk = k + 1; c.bu = g; c.th = d; c.rkT = c.total - g; fA = q.A[0]; SD.emit('route', c, q); }
      else if (e < 1.5 / f.R) { c.vs *= .55; c.th += Math.sign(d) * (1.5 / f.R - e); c.impact = Math.max(c.impact, 16); c.scrape = Math.max(c.scrape, 30); SD.emit('routeHit', c, q); }
      break; }
    if (c.br && sp && Math.abs(c.th) > fA) { const e = sp.L - c.bu; // the first and last metres of a spur still lie in the main surface: over the edge there is simply back on main (6 m at the fork: past the posts you are in)
      if (c.bu < 6) { c.br = c.rk = 0; c.total = c.rkT + c.bu; c.s = mod(sp.a + c.bu, track.len); c.th += sp.tha; fA = track.at(c.s, fr).A; }
      else if (!sp.open && e < 18) { c.br = c.rk = 0; c.total = c.rkT + sp.span - e; c.s = mod(sp.b - e, track.len); c.th += sp.thb; fA = track.at(c.s, fr).A; } }
    if (fA >= PI - .02) c.th = mod(c.th + PI, 2 * PI) - PI;
    else if (Math.abs(c.th) > fA) { const sg = Math.sign(c.th); c.th = sg * fA; if (c.vl * sg > 0) { c.scrape = Math.max(c.scrape, Math.abs(c.vl)); c.vl *= -.25; c.vs *= .985; c.psi *= .7; } }
    if (c.psi > PI) c.psi -= 2 * PI; else if (c.psi < -PI) c.psi += 2 * PI;
    // what holds the car on: gravity into the surface, curvature, and speed-dependent downforce
    const v2 = c.vs * c.vs + c.vl * c.vl;
    c.support = -G.dot(nrm) + c.vl * c.vl / f.R + c.vs * c.vs * kN + Math.min(GRIP_K * v2, GRIP_MAX);
    if (off) c.bu = sp.L;
    pose(c);
    if (c.support < 0 || fA < VOID || off) { c.on = false; c.air = 0; c.mIn = false; c.w.set(0, 0, 0); c.pos.addScaledVector(c.n, .05);
      if (off) { c.br = 0; c.i = Math.floor(sp.b / track.ds) % track.n; } } // off an open end: from here it is tracked against the main track, starting where it should come down
  } else {
    c.air += dt; c.vel.addScaledVector(G, dt); c.pos.addScaledVector(c.vel, dt);
    fw.set(0, 0, 1).applyQuaternion(c.q); c.w.addScaledVector(fw, -inp.steer * 7 * dt).multiplyScalar(1 - .8 * dt);
    const wl = c.w.length(); if (wl > 1e-4) { q1.setFromAxisAngle(tA.copy(c.w).divideScalar(wl), wl * dt); c.q.premultiply(q1); }
    let done = false;
    if (c.br) { // in the air over a spur: land on it, or on the main track if that comes up first, or carry on past its end
      const sp = spurs[c.br - 1], L = sp.locate(c.pos, c.bi, loc), u = clamp(L.s, 0, sp.L); c.bi = L.i;
      c.total += (u - c.bu) * sp.rate; c.bu = u; c.s = sp.sOf(u); if (L.r > L.f.R * .35) c.n.copy(tC.copy(L.f.b).multiplyScalar(L.x / L.r).addScaledVector(L.f.n, -L.y / L.r)).negate();
      if (L.s >= 0 && L.s <= sp.L && touchDown(c, sp, L)) { pose(c); done = true; }
      else { const M = track.locate(c.pos, c.i, loc2);
        const inM = M.r < M.f.R - H; // only a car that was inside the main channel can land in it: a spur that runs close outside the wall must not count
        if (c.mIn && touchDown(c, track, M)) { c.total += gapS(M.s, c.s); c.s = M.s; c.br = c.rk = 0; pose(c); done = true; }
        else if (L.s > sp.L) { c.br = 0; c.i = sp.open ? Math.floor(sp.b / track.ds) % track.n : M.i; }
        c.mIn = inM; }
    } else {
      const L = track.locate(c.pos, c.i, loc), f = L.f, r = L.r; c.i = L.i;
      c.total += gapS(L.s, c.s); c.s = L.s;
      if (r > f.R * .35) c.n.copy(tC.copy(f.b).multiplyScalar(L.x / r).addScaledVector(f.n, -L.y / r)).negate();
      if (touchDown(c, track, L)) { c.rk = 0; pose(c); done = true; }
      else if (!c.rk && r > f.R + 40) { reset(c); done = true; }
    }
    if (!done && (c.air > 3.5 || c.rk && c.pos.y < track.water - 2)) reset(c); // lost: too long in the air, or a missed route has dropped it into the water (or through the lake bed)
  }
  c.lapT += dt;
}
// knock a car off the surface: impulse is a world-space velocity change, spin is tumble strength in rad/s. Weapons and wrecks call this.
SD.blast = (c, impulse, spin) => { if (c.on) { c.on = false; c.air = 0; c.pos.addScaledVector(c.n, .3); } c.vel.add(impulse); rv(c.w, spin || 0); };
SD.respawn = reset; SD.steerRate = steerRate;

function shove(c, dir, ov, j) {
  if (c.on) { const ds = dir.dot(c.t), dl = dir.dot(c.lat), sp = c.br ? track.spurs[c.br - 1] : null; if (sp) c.bu = clamp(c.bu + ds * ov, 0, sp.L - .01); else c.s = mod(c.s + ds * ov, track.len); c.th += dl * ov / (sp ? sp.R[c.bi] : track.R[c.i]); c.vs += ds * j; c.vl += dl * j; }
  else { c.pos.addScaledVector(dir, ov); c.vel.addScaledVector(dir, j); }
}
function collide() { // cars are 3.8 m spheres to each other
  const cs = SD.cars;
  for (let a = 0; a < cs.length; a++) for (let b = a + 1; b < cs.length; b++) {
    const A = cs[a], B = cs[b]; tA.subVectors(A.pos, B.pos); const d = tA.length(); if (d > 3.8 || d < 1e-3) continue;
    tA.divideScalar(d); const ov = (3.8 - d) * .5, rel = tB.subVectors(A.vel, B.vel).dot(tA), j = rel < 0 ? -rel * .55 : 0;
    shove(A, tA, ov, j); shove(B, tA, -ov, -j); if (j > 2) { A.scrape = Math.max(A.scrape, j); B.scrape = Math.max(B.scrape, j); SD.emit('bump', A, B, j); }
  }
}
// one fixed step of the whole simulation. Order: inputs (drive), cars, car contact, race rules, then everything else (step)
// Render blending: the frame loop calls SD.blend(a) after stepping, which leaves every car drawn between its last two fixed steps (a = the fraction
// of a step still owed). Without it a display that is not a clean divisor of 120 Hz shows 0, 1 or 2 steps per frame and the whole world judders.
// simPose puts the true pose back before anything simulates; a car that something else moved in the meantime is left where it was put.
function simPose(c) { if (c.bl) { c.bl = false; if (c.pos.equals(c.rp)) { c.pos.copy(c.sp); c.q.copy(c.sq); } } }
SD.blend = a => { for (const c of SD.cars) { simPose(c); c.sp.copy(c.pos); c.sq.copy(c.q); if (c.pp.distanceToSquared(c.sp) < 9) { c.pos.lerpVectors(c.pp, c.sp, a); c.q.copy(c.pq).slerp(c.sq, a); } c.rp.copy(c.pos); c.bl = true; } }; // 3 m in one step is a teleport: no blend
SD.stepAll = dt => {
  for (const c of SD.cars) { simPose(c); c.pp.copy(c.pos); c.pq.copy(c.q); }
  SD.emit('drive', dt);
  for (const c of SD.cars) { const k = c.slow > 0 ? SLOW : 1; stepCar(c, dt * k); c.lapT += dt / PACE - dt * k; } // a slowed car lives in slow motion, its lap clock does not. The clock counts real seconds
  collide(); raceStep(dt); SD.emit('step', dt);
};
SD.simulate = secs => { for (let i = 0; i < secs * 120; i++) SD.stepAll(STEP); }; // test hook
