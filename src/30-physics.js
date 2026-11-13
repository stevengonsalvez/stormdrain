/* ================= physics =================
   Cars live in track space: s along the centreline, th around the cross-section, psi heading relative to the track.
   On the surface they are kinematic; when support goes negative they detach and fly as free bodies until they touch down. */
const G = V(0, -30, 0), H = .78, STEP = 1 / 120, SLOW = .5, ASSIST = .5, GRIP_K = .019, GRIP_MAX = 45;
const fr = { p: V(), t: V(), n: V(), b: V(), k: V(), R: 0, A: 0, i: 0 }, loc = {};
const nrm = V(), lat = V(), fw = V(), up = V(), rt = V(), tA = V(), tB = V(), tC = V(), m4 = new T3.Matrix4(), q1 = new T3.Quaternion();
function newCar(id) {
  return { id, name: 'CAR ' + (id + 1), human: false, player: -1, auto: false, active: false, input: { steer: 0, gas: 0, brake: 0, boost: false, fire: false },
    s: 0, th: 0, psi: 0, vs: 0, vl: 0, vF: 0, on: true, flip: false, air: 0, i: 0, pos: V(), vel: V(), n: V(0, 1, 0), t: V(1, 0, 0), lat: V(0, 0, 1), q: new T3.Quaternion(), w: V(),
    steer: 0, gas: 0, boost: 1, boosting: false, support: 30, power: 1, surge: 0, drag: 0, lane: 0,
    total: 0, lap: 0, lapT: 0, last: 0, best: 0, place: 1, finished: false, finishT: 0, item: null, impact: 0, scrape: 0, tele: true,
    slow: 0, pp: V(), sp: V(), rp: V(), pq: new T3.Quaternion(), sq: new T3.Quaternion(), bl: false }; // slow = seconds of slowed time left. The rest is render blending, see SD.blend
}
function pose(c, snap) { // world position, orientation and velocity from track-space state
  const f = track.at(c.s, fr), ct = Math.cos(c.th), st = Math.sin(c.th);
  nrm.copy(f.n).multiplyScalar(ct).addScaledVector(f.b, -st); lat.copy(f.n).multiplyScalar(st).addScaledVector(f.b, ct);
  c.pos.copy(f.p).addScaledVector(f.n, f.R * (1 - ct)).addScaledVector(f.b, f.R * st).addScaledVector(nrm, H);
  fw.copy(f.t).multiplyScalar(Math.cos(c.psi)).addScaledVector(lat, Math.sin(c.psi));
  up.copy(nrm).multiplyScalar(c.flip ? -1 : 1); rt.crossVectors(up, fw);
  q1.setFromRotationMatrix(m4.makeBasis(rt, up, fw)); if (snap) c.q.copy(q1); else c.q.slerp(q1, .16);
  c.vel.copy(f.t).multiplyScalar(c.vs).addScaledVector(lat, c.vl); c.n.copy(nrm); c.t.copy(f.t); c.lat.copy(lat); c.i = f.i; return f;
}
function place(c, s, v, th) { c.s = mod(s, track.len); c.th = th || 0; c.psi = 0; c.vs = v; c.vl = 0; c.on = true; c.flip = false; c.air = 0; c.w.set(0, 0, 0); c.tele = true; pose(c, true); }

function stepCar(c, dt) {
  const inp = c.input, lock = SD.locked, gas = lock ? 0 : inp.gas, brake = lock ? 0 : inp.brake;
  c.steer += (inp.steer - c.steer) * Math.min(1, dt * 9); c.gas = gas;
  c.boosting = !lock && inp.boost && c.boost > .02 && gas > 0;
  c.boost = clamp(c.boost + (c.boosting ? -.3 : .11) * dt, 0, 1);
  if (c.surge > 0) c.surge -= dt; if (c.drag > 0) c.drag -= dt;
  if (c.on) {
    const f = track.at(c.s, fr), ct = Math.cos(c.th), st = Math.sin(c.th);
    nrm.copy(f.n).multiplyScalar(ct).addScaledVector(f.b, -st); lat.copy(f.n).multiplyScalar(st).addScaledVector(f.b, ct);
    let cp = Math.cos(c.psi), sp = Math.sin(c.psi), vF = c.vs * cp + c.vl * sp, vS = -c.vs * sp + c.vl * cp;
    c.psi += c.steer * lerp(2.1, 1.05, clamp(Math.abs(vF) / 100, 0, 1)) * dt * clamp(vF / 8, -1, 1);
    vF += (gas * 38 * c.power + (c.boosting ? 34 : 0) + (c.surge > 0 ? 40 : 0) - brake * (vF > 1 ? 70 : 22) - .0042 * vF * Math.abs(vF) * (c.drag > 0 ? 3.5 : 1) - .03 * vF) * dt;
    if (lock) vF *= Math.exp(-8 * dt);
    if (vF < -25) vF = -25;
    c.vF = vF;
    vS *= Math.exp(-(brake > .5 && Math.abs(c.steer) > .5 ? 2.2 : 7) * dt); // brake + steer loosens the belts into a slide
    cp = Math.cos(c.psi); sp = Math.sin(c.psi);
    let vs = vF * cp - vS * sp + G.dot(f.t) * .5 * dt, vl = vF * sp + vS * cp + G.dot(lat) * dt;
    // the track bends under the car: in track space that rotates velocity and heading. ASSIST steers part of it for you.
    const kL = f.k.dot(lat), kN = f.k.dot(nrm), rot = -vs * kL * dt * (1 - ASSIST), cr = Math.cos(rot), sr = Math.sin(rot);
    c.vs = vs * cr - vl * sr; c.vl = vs * sr + vl * cr; c.psi += rot;
    c.s = mod(c.s + c.vs * dt, track.len); c.total += c.vs * dt; c.th += c.vl / f.R * dt;
    if (f.A >= PI - .02) c.th = mod(c.th + PI, 2 * PI) - PI;
    else if (Math.abs(c.th) > f.A) { const sg = Math.sign(c.th); c.th = sg * f.A; if (c.vl * sg > 0) { c.scrape = Math.max(c.scrape, Math.abs(c.vl)); c.vl *= -.25; c.vs *= .985; c.psi *= .7; } }
    if (c.psi > PI) c.psi -= 2 * PI; else if (c.psi < -PI) c.psi += 2 * PI;
    // what holds the car on: gravity into the surface, curvature, and speed-dependent downforce
    const v2 = c.vs * c.vs + c.vl * c.vl;
    c.support = -G.dot(nrm) + c.vl * c.vl / f.R + c.vs * c.vs * kN + Math.min(GRIP_K * v2, GRIP_MAX);
    pose(c);
    if (c.support < 0) { c.on = false; c.air = 0; c.w.set(0, 0, 0); c.pos.addScaledVector(c.n, .05); }
  } else {
    c.air += dt; c.vel.addScaledVector(G, dt); c.pos.addScaledVector(c.vel, dt);
    fw.set(0, 0, 1).applyQuaternion(c.q); c.w.addScaledVector(fw, -inp.steer * 7 * dt).multiplyScalar(1 - .8 * dt);
    const wl = c.w.length(); if (wl > 1e-4) { q1.setFromAxisAngle(tA.copy(c.w).divideScalar(wl), wl * dt); c.q.premultiply(q1); }
    const L = track.locate(c.pos, c.i, loc), f = L.f, r = L.r, lim = f.R - H, full = f.A >= PI - .02; c.i = L.i;
    c.total += mod(L.s - c.s + track.len / 2, track.len) - track.len / 2; c.s = L.s;
    tC.copy(f.b).multiplyScalar(L.x / r).addScaledVector(f.n, -L.y / r); const vr = c.vel.dot(tC);
    if (r > f.R * .35) c.n.copy(tC).negate();
    if (r >= lim && r < lim + 4 && vr > 0 && (full || Math.abs(L.th) <= f.A + .06)) { // touchdown: whichever side faces the surface becomes the running side
      c.th = full ? L.th : clamp(L.th, -f.A, f.A); const ct = Math.cos(c.th), st = Math.sin(c.th);
      nrm.copy(f.n).multiplyScalar(ct).addScaledVector(f.b, -st); lat.copy(f.n).multiplyScalar(st).addScaledVector(f.b, ct);
      c.flip = up.set(0, 1, 0).applyQuaternion(c.q).dot(nrm) < 0;
      c.vs = c.vel.dot(f.t); c.vl = c.vel.dot(lat);
      const pv = Math.atan2(c.vl, c.vs), pf = fw.dot(f.t), pl = fw.dot(lat); c.psi = Math.hypot(pf, pl) > .3 ? Math.atan2(pl, pf) : pv;
      if (Math.cos(c.psi - pv) < .3 && Math.hypot(c.vs, c.vl) > 10) c.psi = pv;
      c.impact = Math.max(c.impact, vr); c.on = true; pose(c);
    } else if (c.air > 3.5 || r > f.R + 40) place(c, c.s, 25);
  }
  c.lapT += dt;
}
// knock a car off the surface: impulse is a world-space velocity change, spin is tumble strength in rad/s. Weapons and wrecks call this.
SD.blast = (c, impulse, spin) => { if (c.on) { c.on = false; c.air = 0; c.pos.addScaledVector(c.n, .3); } c.vel.add(impulse); rv(c.w, spin || 0); };
SD.respawn = c => place(c, c.s, 25);

function shove(c, dir, ov, j) {
  if (c.on) { const ds = dir.dot(c.t), dl = dir.dot(c.lat); c.s = mod(c.s + ds * ov, track.len); c.th += dl * ov / track.R[c.i]; c.vs += ds * j; c.vl += dl * j; }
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
  for (const c of SD.cars) { const k = c.slow > 0 ? SLOW : 1; stepCar(c, dt * k); c.lapT += dt * (1 - k); } // a slowed car lives in slow motion, its lap clock does not
  collide(); raceStep(dt); SD.emit('step', dt);
};
SD.simulate = secs => { for (let i = 0; i < secs * 120; i++) SD.stepAll(STEP); }; // test hook
