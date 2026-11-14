/* ================= AI drivers =================
   Contract: on every 'drive' event fill car.input for each car that is not human, or is human with car.auto set (finished, attract).
   Three layers, all in track space (s along, th around):
   1. aiBuild (on 'track'): per-sample tables from track.K/A/R. Lip limits with look-ahead, an inside line and a banked line through bends,
      roof zones in closed pipe, a speed cap, jump tests for crests and boost zones. Nothing is specific to one track.
   2. aiPlan (20 Hz per car, staggered): scores candidate th lanes (line preference, cars ahead and alongside, hazards, pickups, support)
      and keeps the cheapest as an offset from the driver's own line. Live traffic (SD.traffic) is weighed like a hazard that moves.
      Also sets rubber-band power and decides when to fire.
   3. SD.aiDrive (120 Hz): pursuit steering toward the lane with feed-forward for track bend and gravity, lip guard, boost bursts,
      recovery, and roll control while airborne. No allocation in layers 2 and 3.
   Per-car state lives in car.ai. Weapons: branches on SD.items[id].kind ('homing' | 'surge' | 'shield' | 'mine' | 'shock' | 'slow' | 'direct'), reads car.warn and
   car.shield, listens for 'hit'. Unknown kinds fall back to a guess from the name, then to a generic rule. */
const AI_PLAN = 6, AI_LIP = 2.6, AI_BAND = 220, AI_SUP = 16;
// Indexed by car id, so a name always has the same colours. With one human, ids 1..7 fill the grid front to back: the quick ones start mid-pack.
// pace: power offset. late: extra power by the end of the race. wob: form swing. line: 1 = inside of bends, -1 = banked outside.
// roof: how much of a closed pipe is spent on the ceiling. aggr: how hard they squeeze past. defend: how much they cover the car behind.
// bStart/bChunk: boost meter level that starts a burst and how much one burst burns (under .5 they also burst to attack or cover). wait0: seconds after GO before the first boost.
// hoard: seconds an item is kept waiting for a good shot. pick: metres off line they will go for a pickup. margin: support kept in hand.
const aiCrew = [
  { name: 'OVERSPILL', pace: -.02, late: 0, wob: .012, line: .5, roof: 0, bias: .1, aggr: .9, defend: .2, block: 5, bStart: .5, bChunk: .45, wait0: 0, react: .16, hoard: 2, pick: 14, margin: 9, kp: 5.5 },
  { name: 'GUTTERSNIPE', pace: -.012, late: -.006, wob: .008, line: 1, roof: 0, bias: -.06, aggr: 1, defend: .7, block: 5, bStart: .3, bChunk: .18, wait0: 0, react: .1, hoard: 3, pick: 12, margin: 9, kp: 5.5 },
  { name: 'MR RUNOFF', pace: -.004, late: 0, wob: .005, line: -.8, roof: 0, bias: -.1, aggr: .2, defend: .3, block: 10, bStart: .7, bChunk: .35, wait0: 3, react: .22, hoard: 20, pick: 6, margin: 15, kp: 4.5 },
  { name: 'DELUGE', pace: 0, late: 0, wob: .01, line: .2, roof: 0, bias: .05, aggr: .8, defend: .4, block: 6, bStart: .97, bChunk: .93, wait0: 0, react: .12, hoard: 5, pick: 12, margin: 10, kp: 5 },
  { name: 'BACKFLOW', pace: -.016, late: .04, wob: .006, line: .4, roof: .25, bias: .08, aggr: .6, defend: .1, block: 7, bStart: .85, bChunk: .6, wait0: 6, react: .28, hoard: 14, pick: 10, margin: 12, kp: 5 },
  { name: 'SLUICE QUEEN', pace: .014, late: 0, wob: .004, line: .7, roof: 0, bias: 0, aggr: .5, defend: .5, block: 8, bStart: .4, bChunk: .2, wait0: 1.2, react: .14, hoard: 9, pick: 8, margin: 13, kp: 5 },
  { name: 'SUMP LORD', pace: .004, late: .006, wob: .006, line: -.3, roof: 1, bias: 0, aggr: .5, defend: .2, block: 8, bStart: .55, bChunk: .3, wait0: 2, react: .2, hoard: 10, pick: 7, margin: 11, kp: 5 },
  { name: 'WET SIGNAL', pace: .012, late: 0, wob: .028, line: 0, roof: .5, bias: -.12, aggr: .7, defend: 0, block: 6, bStart: .6, bChunk: .5, wait0: 1, react: .18, hoard: 0, pick: 16, margin: 10, kp: 6 }];
const aiPilot = { name: 'AUTO', pace: 0, late: 0, wob: 0, line: .6, roof: 0, bias: 0, aggr: .5, defend: 0, block: 8, bStart: .45, bChunk: .25, wait0: 1, react: .2, hoard: 6, pick: 8, margin: 12, kp: 5 };
// per difficulty: base power, power shed per band when ahead of the best human, power gained when behind, share of the boost regen they spend,
// and mercy: seconds a human is left alone by every AI weapon after being hit or shot at
const aiLevels = [{ pow: .93, ahead: .06, behind: .015, use: .45, mercy: 25 }, { pow: .98, ahead: .035, behind: .035, use: .8, mercy: 10 }, { pow: .985, ahead: .02, behind: .05, use: 1, mercy: 4 }];
const aiCand = new Float32Array(24), aiOm = new Uint8Array(8), aiOt = new Float32Array(8), aiOu = new Float32Array(8), aiOg = new Float32Array(8), aiOv = new Float32Array(8);
const AI_HZ = 16, aiHt = new Float32Array(AI_HZ), aiHf = new Float32Array(AI_HZ), aiHr = new Float32Array(AI_HZ), aiHd = new Float32Array(AI_HZ), aiHs = new Float32Array(AI_HZ), aiHw = new Float32Array(AI_HZ);
const aiU = V(), aiRt = V(), aiFw = V(), aiGhost = newCar(99); aiGhost.noFork = true; // the crest test car never turns off into an alternate route
const aiRef = new Float64Array(1); // rubber-band reference total, in a typed slot so the write every step cannot allocate
let aiTk = null, aiTick = 0, aiRefOn = false;
const aiWrap = x => x - 2 * PI * Math.floor((x + PI) / (2 * PI));
const aiDel = (x, y, free) => free ? aiWrap(x - y) : x - y;

function aiSmooth(src, tmp, n, r, passes) { // circular box filter, in place
  for (let p = 0; p < passes; p++) {
    let acc = 0; for (let k = -r; k <= r; k++) acc += src[(k + n) % n];
    for (let i = 0; i < n; i++) { tmp[i] = acc / (2 * r + 1); acc += src[(i + r + 1) % n] - src[(i - r + n) % n]; }
    src.set(tmp);
  }
}
function aiBuild(tr) {
  const n = tr.n, ds = tr.ds, f = () => new Float32Array(n), b = V();
  const kn = f(), kb = f(), gn = f(), gb = f(), lim = f(), inn = f(), bank = f(), roof = f(), vcap = f(), bm = f(), bw = f(), crest = f(), calm = new Uint8Array(n), jump = new Uint8Array(n), ks = f(), kq = f(), tmp = f();
  // curvature and gravity resolved on the cross-section axes. Support at angle th and speed v is
  // (gn + v2 kn) cos th - (gb + v2 kb) sin th + grip, so each sample has one best-supported angle and a safe arc around it.
  for (let i = 0; i < n; i++) { b.crossVectors(tr.T[i], tr.N[i]); kn[i] = tr.K[i].dot(tr.N[i]); kb[i] = tr.K[i].dot(b); gn[i] = -G.dot(tr.N[i]); gb[i] = -G.dot(b); }
  // lip limit: stay AI_LIP metres inside the lip, and start coming down early where the channel narrows or a pipe opens up ahead
  for (let i = 0; i < n; i++) lim[i] = tr.A[i] >= PI - .02 ? 99 : tr.A[i] - AI_LIP / tr.R[i];
  for (let k = 2 * n - 1; k >= 0; k--) { const i = k % n; lim[i] = Math.min(lim[i], lim[(i + 1) % n] + .012 * ds); }
  ks.set(kb); aiSmooth(ks, tmp, n, 10, 3); kq.set(kb); aiSmooth(kq, tmp, n, 3, 2);
  // speed cap: enough steering authority left to hold a lane on the floor, and enough support left over crests
  const brake = () => { for (let k = 2 * n - 1; k >= 0; k--) { const i = k % n, j = (i + 1) % n; vcap[i] = Math.min(vcap[i], Math.sqrt(vcap[j] * vcap[j] + 2 * 36 * ds)); } };
  for (let i = 0; i < n; i++) {
    let v = 150; for (; v > 24; v -= 2) if (v * Math.abs(kq[i]) * (1 - ASSIST) <= .8 * steerRate(v)) break;
    vcap[i] = v; crest[i] = kn[i] < 0 ? Math.min(150, Math.sqrt((Math.max(0, gn[i]) + GRIP_MAX - AI_SUP - 6) / -kn[i])) : 150;
  }
  // crests that would throw a car: stay glued (crest speed), unless a driverless test car launched from three lanes at every speed up to the
  // top lands back on the track cleanly. Then it is a jump: no cap, and no support rules from the approach to the landing.
  let i0 = 0; while (i0 < n && crest[i0] < 140) i0++;
  for (let q = 0; q < n && i0 < n; q++) {
    const a = (i0 + q) % n; if (crest[a] >= 140 || crest[(a + n - 1) % n] < 140) continue;
    let e = 0, lo = 150, okV = 0, land = 0; while (e < n && (crest[(a + e) % n] < 140 || crest[(a + e + 12) % n] < 140)) { lo = Math.min(lo, crest[(a + e) % n]); e++; }
    for (let v = 70; v <= 130; v += 15) {
      if (v <= lo) { okV = v; continue; }
      let ok = true; for (let ln = -1; ln <= 1 && ok; ln++) { const r = aiJumpTest(tr, a, e, v, ln * .6 * Math.max(0, Math.min(lim[a], 1.2))); if (r < 0) ok = false; else land = Math.max(land, r); }
      if (!ok) break; okV = v;
    }
    if (okV > lo) for (let k = -16; k < land + 12; k++) { const j = (a + k + n) % n; if (okV >= 130) { crest[j] = 150; jump[j] = 1; } else if (k >= 0 && k < e) crest[j] = Math.max(crest[j], okV); }
  }
  for (let i = 0; i < n; i++) vcap[i] = Math.min(vcap[i], crest[i]);
  brake();
  // support band: the arc that keeps AI_SUP of support at the speed expected there, pulled in early so it can be reached in time.
  // Where the band closes up (wall to wall esses) the speed cap comes down until it opens.
  for (let it = 0; it < 8; it++) {
    let prev = 0, bad = 0;
    for (let i = 0; i < n; i++) {
      const v = Math.min(vcap[i], 128), v2 = v * v, sa = gn[i] + v2 * kn[i], sb = -(gb[i] + v2 * kb[i]), x = (AI_SUP - Math.min(GRIP_K * v2, GRIP_MAX)) / (Math.hypot(sa, sb) + 1e-6);
      if (x <= -1 || jump[i]) { bm[i] = -9; bw[i] = 9; continue; }
      let c0 = Math.atan2(sb, sa); c0 += 2 * PI * Math.round((prev - c0) / (2 * PI)); prev = c0;
      const w = x >= 1 ? 0 : Math.acos(x); bm[i] = c0 - w; bw[i] = c0 + w; // low and high edge for now
    }
    for (let k = 2 * n - 1; k >= 0; k--) { const i = k % n, j = (i + 1) % n; bm[i] = Math.max(bm[i], bm[j] - .012 * ds); bw[i] = Math.min(bw[i], bw[j] + .012 * ds); }
    for (let i = 0; i < n; i++) if (bm[i] > bw[i] - .2) { vcap[i] *= .92; bad++; }
    if (!bad) break; brake();
  }
  for (let i = 0; i < n; i++) { const lo = bm[i], hi = bw[i]; bm[i] = (lo + hi) / 2; bw[i] = Math.max(0, (hi - lo) / 2); if (bw[i] > PI - .05) { bm[i] = 0; bw[i] = 9; } }
  const lead = Math.round(35 / ds), vr2 = 100 * 100;
  for (let i = 0; i < n; i++) {
    const j = (i + lead) % n, w = Math.min(Math.max(lim[i], 0) * .8, 1);
    inn[i] = Math.tanh(ks[j] / .004) * w; // inside of the bend, set up a little early
    bank[i] = clamp(Math.atan2(-(gb[j] + vr2 * ks[j]), Math.max(1, gn[j] + vr2 * kn[j])), -w * 1.2, w * 1.2); // where the car sits with no steering at 100 m/s
    roof[i] = clamp((lim[i] - PI - .2), 0, 1);
  }
  aiSmooth(inn, tmp, n, 6, 2); aiSmooth(bank, tmp, n, 8, 2);
  const win = Math.round(160 / ds);
  for (let i = 0; i < n; i++) { let ok = 1; for (let k = 0; k < win; k += 4) if (vcap[(i + k) % n] < 134) { ok = 0; break; } calm[i] = ok; }
  aiTk = { src: tr, n, ds, kn, kb, gn, gb, lim, inn, bank, roof, vcap, bm, bw, calm, jump };
  for (let i = 0; i < n; i++) { inn[i] = aiBand(inn[i], i); bank[i] = aiBand(bank[i], i); } // the lines themselves stay where there is support
}
// Drive the real physics with no driver over the crest that starts at sample a (e samples long) at speed v from lane th.
// Returns how many samples past a it touched down, or -1 if it was lost, flew too long, came down on a lip, or landed out of shape.
function aiJumpTest(tr, a, e, v, th) {
  const g = aiGhost, inp = g.input, lock = SD.locked; SD.locked = false;
  place(g, a * tr.ds - 45, v, th); g.tele = false; g.power = 1; g.boost = 1; g.surge = g.drag = 0; inp.steer = 0; inp.gas = 1; inp.brake = 0; inp.boost = v > 95; inp.fire = false;
  let air = 0, flew = false, down = 0, land = -1, res = 0;
  for (let k = 0; k < 120 * 7; k++) {
    stepCar(g, STEP); if (g.tele) { res = -1; break; }
    if (!g.on) { flew = true; down = 0; if ((air += STEP) > 2.6) { res = -1; break; } }
    else if (flew) { if (land < 0 || down === 0) { land = mod(g.i - a, tr.n); if (tr.A[g.i] < PI - .02 && Math.abs(g.th) > tr.A[g.i] - 1.5 / tr.R[g.i]) { res = -1; break; } } if ((down += STEP) > .5) break; }
    else if (mod(g.i - a, tr.n) > e + 16 && mod(g.i - a, tr.n) < tr.n / 2) break;
  }
  SD.locked = lock;
  return res < 0 ? -1 : !flew ? 0 : Math.abs(g.psi) < .7 && g.vs > .55 * v ? land : -1;
}
// nearest angle to t inside the support band at sample i
function aiBand(t, i) { const w = aiTk.bw[i]; if (w > 8) return t; const m = aiTk.bm[i], d = aiWrap(t - m); return Math.abs(d) <= w ? t : m + (d < 0 ? -w : w); }
SD.on('track', aiBuild);
SD.aiTable = () => aiTk; // read-only view of the per-track tables, for tests and debug overlays

function aiInit(c) {
  return c.ai = { p: aiPilot, off: 0, side: 1, bias: 0, day: 0, ph: 0, per: .2, react: .2, stuck: 0, lift: 0, bOn: false, bFloor: 0, bud: 1,
    item: null, kind: 0, hold: 0, wait: 0, fire: false, gA: 1e9, gB: -1e9, cA: null, cB: null, dN: 1e9, dH: 1e9, gH: 1e9, hitT: -99, aimT: -99 };
}
// the driver's own line at sample i: inside or banked through bends, plus the ceiling for roof riders where the pipe stays closed
function aiPref(a, i) {
  const tk = aiTk, p = a.p, base = (p.line >= 0 ? p.line * tk.inn[i] : -p.line * tk.bank[i]) + a.bias * Math.min(1, Math.max(0, tk.lim[i]));
  const r = p.roof * tk.roof[i]; return r > 0 ? base + r * (a.side * PI - base) : base;
}
// nearest angle to t that keeps m of support, where support = sa cos t + sb sin t + grip
function aiSafe(t, sa, sb, grip, m) {
  const S = Math.hypot(sa, sb), x = (m - grip) / (S + 1e-6); if (x <= -1) return t;
  const c0 = Math.atan2(sb, sa); if (x >= 1) return c0;
  const w = Math.acos(x), d = aiWrap(t - c0); return Math.abs(d) <= w ? t : c0 + (d < 0 ? -w : w);
}
function aiKindOf(s) {
  if (/direct|straight|unguided/.test(s)) return 7;
  if (/ahead|homing|missile|rocket|seek|torpedo|bolt|dart|lance|harpoon/.test(s)) return 1;
  if (/shock|wave|pulse|emp|nova|quake|near|area/.test(s)) return 5;
  if (/speed|surge|turbo|nitro|rush|jet/.test(s)) return 2;
  if (/defend|shield|armou?r|guard|ward|bubble|cloak/.test(s)) return 3;
  if (/behind|mine|trap|slick|oil|drop|spill|sludge|caltrop/.test(s)) return 4;
  if (/slow|time|stasis|freeze/.test(s)) return 6;
  return 0;
}
// 1 homing shot at a car ahead, 2 speed, 3 shield, 4 drop behind, 5 area blast, 0 unknown. Runs once per pickup.
// SD.items[id].kind (or .ai) decides; the id and display name are only a fallback for items that declare neither.
function aiKind(id) {
  const it = SD.items && SD.items[id], hint = it && (it.kind || it.ai);
  return hint && aiKindOf(('' + hint).toLowerCase()) || aiKindOf((id + ' ' + (it && it.name || '')).toLowerCase());
}
// a car that is no use as a target right now: shielded, just hit (immune for about 2 s), or a human still inside the level's mercy window
function aiSpare(o, t, mercy) { const b = o.ai; return o.shield > 0 || !!b && (t - b.hitT < 2.2 || o.human && t - Math.max(b.hitT, b.aimT) < mercy); }
SD.on('hit', victim => { if (victim && victim.ai && SD.race) victim.ai.hitT = SD.race.time; }); // weapons module: victim is immune for about 2 s

SD.on('raceSetup', R => {
  if (!aiTk || aiTk.src !== track) aiBuild(track);
  const cs = SD.cars, rn = Math.random;
  for (let k = 0; k < cs.length; k++) {
    const c = cs[k], a = c.ai || aiInit(c), p = a.p = c.human ? aiPilot : aiCrew[c.id % aiCrew.length];
    if (!c.human) c.name = p.name;
    a.bias = c.human ? 0 : p.bias + (rn() - .5) * .06; a.day = (rn() - .5) * .05; a.ph = rn() * 2 * PI; a.per = 2 * PI / (22 + rn() * 20); a.react = p.react * (.6 + rn() * .8);
    a.side = c.th < 0 ? -1 : 1; a.off = c.th - aiPref(a, c.i); a.stuck = 0; a.lift = 0; a.bOn = false; a.bFloor = 0; a.bud = 1; a.rtK = -1; a.rtGo = false; a.rtBad = 0;
    a.item = null; a.kind = 0; a.hold = 0; a.wait = 0; a.fire = false; a.gA = 1e9; a.gB = -1e9; a.cA = a.cB = null; a.dN = a.dH = a.gH = 1e9; a.hitT = -99; a.aimT = 0; // aimT 0: every human starts the race inside the mercy window
  }
});

function aiPlan(c, a, i) {
  const tk = aiTk, p = a.p, n = tk.n, len = track.len, half = len / 2, v = Math.max(c.vs, 1), R = track.R[i], th = c.th, race = SD.race;
  const look = Math.round(clamp(v * .6, 10, 70) / tk.ds), iL = (i + look) % n, iM = (i + (look >> 1)) % n, L = Math.min(tk.lim[i], tk.lim[iL]), free = L >= PI, pref = aiPref(a, i), cars = SD.cars, hz = SD.hazards, pk = SD.pickups;
  const v2 = v * v, grip = Math.min(GRIP_K * v2, GRIP_MAX), a0 = tk.gn[i] + v2 * tk.kn[i], b0 = -(tk.gb[i] + v2 * tk.kb[i]), a1 = tk.gn[iL] + v2 * tk.kn[iL], b1 = -(tk.gb[iL] + v2 * tk.kb[iL]);
  const mercy = aiLevels[SD.cfg.difficulty === 0 ? 0 : SD.cfg.difficulty === 2 ? 2 : 1].mercy, lineW = clamp((v - 15) / 45, .05, 1), flying = tk.jump[i] || tk.jump[iL];
  if (Math.abs(th) > 1.2) a.side = th < 0 ? -1 : 1;

  // the other cars, classified once: 1 ahead and in reach, 2 alongside, 3 closing from behind (worth covering)
  let no = 0; a.gA = 1e9; a.gB = -1e9; a.cA = a.cB = null; a.dN = a.dH = a.gH = 1e9;
  for (let k = 0; k < cars.length; k++) {
    const o = cars[k]; if (o === c) continue;
    const g = mod(o.s - c.s + half, len) - half, cv = c.vs - o.vs, apart = o.br !== c.br; // a car on another route is a gap on the board, not something to drive round
    if (g > 0 && g < a.gA) { a.gA = g; a.cA = o; } else if (g <= 0 && g > a.gB) { a.gB = g; a.cB = o; }
    if (o.human && !o.finished && g <= 0 && -g < a.gH) a.gH = -g;
    if (!o.finished) { const d2 = c.pos.distanceToSquared(o.pos); if (!aiSpare(o, race.time, mercy)) { if (d2 < a.dN) a.dN = d2; } else if (o.human && d2 < a.dH) a.dH = d2; } // nearest car a blast would hurt, nearest human it must not
    if (!o.on || apart) continue;
    let md = 0, u = 0;
    if (Math.abs(g) < 5.5) { md = 2; u = 1; }
    else if (g > 0) { const gH = Math.min(90, 14 + Math.max(cv, 0) * 2.2); if (g < gH) { md = 1; u = clamp(1 - (g - 8) / (gH - 8), .1, 1); } }
    else if (p.defend > 0 && g > -32 && cv < -1.5) { md = 3; u = p.defend; }
    if (md) { aiOm[no] = md; aiOt[no] = o.th + clamp(o.vl / track.R[o.i] * .3, -.3, .3); aiOu[no] = u; aiOg[no] = g; aiOv[no] = cv; no++; }
  }

  // hazards in reach, once (not our own fresh mine, and nobody reacts to a drop instantly): angle, the least and most we could have moved sideways by then, clearance, and how much our line drifts on the way there
  let nh = 0;
  if (hz) for (let j = 0; j < hz.length && nh < AI_HZ; j++) {
    const h = hz[j], ht = +h.th; if (ht !== ht || h.owner === c && h.age < 1 || h.age < a.react + .15) continue; const g = mod(h.s - c.s + half, len) - half; if (!(g >= -4 && g <= 14 + v * 1.4)) continue;
    aiHt[nh] = ht; aiHs[nh] = Math.max(0, g - 4 - .3 * v) * .12; aiHf[nh] = Math.max(0, g + 4) * .26; aiHr[nh] = (h.r || 2) + 3; aiHw[nh] = 25; aiHd[nh] = aiPref(a, (i + Math.round(Math.max(g, 0) / tk.ds)) % n) - pref; nh++;
  }
  // live traffic (58-traffic.js): the same test, but against something that moves. What counts is the road we cover before we are on its
  // bumper, not the gap now. A vehicle dead ahead that we can no longer steer round is braked for instead of rammed.
  const tfc = SD.traffic; let jam = 0;
  if (tfc && tfc.live) for (let j = 0, tl = tfc.list; j < tl.length && nh < AI_HZ; j++) {
    const q = tl[j]; if (!q.on) continue; const g = mod(q.s - c.s + half, len) - half, hl = q.len / 2, cv = v - q.v; if (g < -hl - 7 || g > 320 || cv < 1 && g > hl + 14) continue;
    const gg = Math.max(0, g - hl - 3), reach = cv > 1 ? gg * v / cv : gg > 0 ? 1e4 : 0; if (reach > 30 + v * 2.8) continue;
    const x = Math.abs(aiDel(q.th, th, free)) * R, need = q.w / 2 + 1.7 - x; // metres we still have to move sideways to miss it
    if (need > 0 && cv > 3 && gg / cv < .16 + Math.sqrt(need / 20)) jam = 1; // sideways grip is LAT (40 m/s2): need metres take about sqrt(need / 20) s
    aiHt[nh] = q.th; aiHs[nh] = Math.max(0, reach - 4 - .3 * v) * .12; aiHf[nh] = Math.max(0, reach + 4) * .26; aiHr[nh] = q.w / 2 + 3.3; aiHw[nh] = 45; aiHd[nh] = aiPref(a, (i + Math.round(Math.min(reach, 300) / tk.ds)) % n) - pref; nh++;
  }

  // candidate lanes: evenly round the pipe or across the channel, the driver's own line, the current plan, and a pickup or speed pad if one is cheap
  let m = 0;
  if (free) for (let k = 0; k < 16; k++) aiCand[m++] = -PI + k * PI / 8;
  else { const w = Math.max(L, .05); for (let k = 0; k < 9; k++) aiCand[m++] = -w + k * w / 4; }
  aiCand[m++] = free ? aiWrap(pref) : clamp(pref, -L, L);
  const keep = m; aiCand[m++] = free ? aiWrap(pref + a.off) : clamp(pref + a.off, -L, L);
  let pkK = -1, pdK = -1;
  if (pk && !c.item && !c.finished) {
    let best = p.pick;
    for (let k = 0; k < pk.length; k++) {
      const q = pk[k]; if (!q || q.on === false || q.br) continue; /* q.br: inside an alternate route, not on this surface */ const qt = +q.th; if (qt !== qt || (!free && Math.abs(qt) > L)) continue;
      const g = mod(q.s - c.s + half, len) - half; if (!(g >= 6 && g <= 12 + v * 1.3) || Math.abs(aiDel(qt, th, free)) * R > g * .22 + 2) continue;
      const d = Math.abs(aiDel(qt, pref, free)) * R; if (d < best) { best = d; aiCand[m] = qt; pkK = m; }
    }
    if (pkK >= 0) m++;
  }
  const pads = track.pads; // speed pads (track module): worth a bigger detour than a pickup, pointless while already surging
  if (pads && !(c.surge > .4) && !c.finished) {
    let best = p.pick * 1.5 + 4;
    for (let k = 0; k < pads.length; k++) {
      const q = pads[k], qt = q.th; if (!free && Math.abs(qt) > L) continue;
      const g = mod(q.s - c.s + half, len) - half; if (!(g >= 3 && g <= 12 + v * 1.3) || Math.abs(aiDel(qt, th, free)) * R > g * .22 + 2) continue;
      const d = Math.abs(aiDel(qt, pref, free)) * R; if (d < best) { best = d; aiCand[m] = qt; pdK = m; }
    }
    if (pdK >= 0) m++;
  }

  let bestK = keep, bestC = 1e9;
  for (let k = 0; k < m; k++) {
    const t = aiCand[k], dP = aiDel(t, pref, free) * R, dM = aiDel(t, th, free) * R, ct = Math.cos(t), st = Math.sin(t);
    let cost = lineW * dP * dP / 64 + Math.abs(dM) * .03 - (k === keep ? .5 : 0) - (k === pkK ? 2.5 : k === pdK ? 3 : 0);
    if (dM * c.vl < 0 && Math.abs(dM) > 1.5) cost += Math.abs(c.vl) * .1; // changing your mind mid-move costs time
    const sup = Math.min(a0 * ct + b0 * st, a1 * ct + b1 * st) + grip; if (sup < p.margin && !flying) cost += 40 + p.margin - sup;
    if (tk.bw[iL] < 8) { const x = Math.abs(aiWrap(t - tk.bm[iL])) - tk.bw[iL]; if (x > 0) cost += 40 + 20 * x; }
    if (tk.bw[iM] < 8) { const x = Math.abs(aiWrap(t - tk.bm[iM])) - tk.bw[iM]; if (x > 0) cost += 40 + 20 * x; }
    for (let j = 0; j < no; j++) {
      const d = Math.abs(aiDel(t, aiOt[j], free)) * R, md = aiOm[j];
      if (md === 1) { if (d < 5.6) cost += p.block * aiOu[j] * (1.15 - d / 5.6); }
      else if (md === 2) { const dc = aiDel(aiOt[j], th, free) * R; if (d < 4.6) cost += 9 * (1.2 - d / 4.6) * (1 - .4 * p.aggr); else if (dM * dc > 0 && Math.abs(dM) > Math.abs(dc)) cost += 9; }
      else if (d < 6) cost -= aiOu[j] * (1 - d / 6);
    }
    for (let j = 0; j < nh; j++) { // a lane change sweeps a band of possible positions by the time we reach the hazard: the band has to miss it
      const tm = aiDel(t + aiHd[j], th, free) * R, am = Math.abs(tm), hx = aiDel(aiHt[j], th, free) * R * (tm < 0 ? -1 : 1), xs = Math.min(am, aiHs[j]), xf = Math.min(am, aiHf[j]);
      const d = hx < xs ? xs - hx : hx > xf ? hx - xf : 0; if (d < aiHr[j]) cost += aiHw[j] * (1.4 - d / aiHr[j]);
    }
    if (cost < bestC) { bestC = cost; bestK = k; }
  }
  a.off = aiDel(aiCand[bestK], pref, free);

  // boxed in: ease off instead of ramming the car in front
  a.lift = 0;
  for (let j = 0; j < no; j++) if (aiOm[j] === 1 && aiOv[j] > 4 && aiOg[j] < 6.5 + aiOv[j] * .45 && Math.abs(aiDel(th, aiOt[j], free)) * R < 3.7) a.lift = aiOv[j] > 12 ? 2 : p.aggr > .75 ? 0 : 1;
  if (jam) a.lift = 2;

  // pace: difficulty, personality, form, and a rubber band to the best human still racing (the pack average in attract mode)
  if (!c.human) {
    const lv = aiLevels[SD.cfg.difficulty === 0 ? 0 : SD.cfg.difficulty === 2 ? 2 : 1], prog = race.demo ? .5 : clamp(c.total / (race.laps * len), 0, 1);
    let pw = lv.pow + p.pace + a.day + p.late * prog + p.wob * Math.sin(a.ph + race.time * a.per);
    if (aiRefOn && !c.finished) { const x = clamp((c.total - aiRef[0]) / AI_BAND, -1, 1); pw -= x * (x > 0 ? lv.ahead : lv.behind); }
    c.power = clamp(pw, .88, 1.08);
  }

  // weapons: one step of input.fire (the weapons module fires on the rising edge). car.warn is seconds until an incoming shot lands.
  if (c.item !== a.item) { a.item = c.item; a.kind = c.item ? aiKind(c.item) : 0; a.hold = 0; a.wait = c.item ? a.react + .25 : 0; }
  if (c.item && !c.finished && !SD.locked) {
    const dtp = AI_PLAN * STEP, kd = a.kind, warn = c.warn > 0, over = a.hold > p.hoard, A = a.cA, B = a.cB; a.hold += dtp;
    const gA = A && !A.finished ? a.gA : 1e9, gB = B && !B.finished ? -a.gB : 1e9, latB = B ? Math.abs(aiDel(B.th, th, free)) * R : 99;
    const spA = !!A && aiSpare(A, race.time, mercy), spB = !!B && aiSpare(B, race.time, mercy);
    let go = false; const spH = kd === 6 && SD.cars.some(o => o.human && o !== c && aiSpare(o, race.time, mercy)); // slow-mo catches everyone: it waits while any human is being spared
    if (kd === 1) go = gA > 6 && gA < 300 && !spA && (gA < 120 || over || A.place <= 3);
    else if (kd === 2) go = c.vs < 70 || tk.calm[i] > 0 && !c.boosting && (c.boost < .5 || gA < 40 || over);
    else if (kd === 3) go = warn || over && (gB < 40 || gA < 40) || a.hold > p.hoard + 6;
    else if (kd === 4) go = !spB && (B && B.human ? mercy < 20 : a.gH > mercy * 10) && (gB > 5 && gB < 40 && latB < 6 || over && gB < 150); // easy: nobody mines a human. All levels: no mine left in a human's path meant for someone else
    else if (kd === 5) go = a.dN < 26 * 26 && a.dH > 34 * 34 || warn && c.warn < .35;
    else if (kd === 6) go = !spH && c.place > 1 && (gA < 150 || over);
    else if (kd === 7) go = !spA && gA > 6 && gA < 140 && Math.abs(aiDel(A.th, th, free)) * R < 3.5; // unguided: only with the target in its own lane
    if (go && kd === 7 && tfc && tfc.live) for (let j = 0, tl = tfc.list; j < tl.length; j++) { const q = tl[j], g = q.on ? mod(q.s - c.s + half, len) - half : -1; if (g > 0 && g < gA && Math.abs(aiDel(q.th, th, free)) * R < q.w / 2 + 1.2) go = false; } // not into the back of a bus
    else go = warn || gA < 90 || gB < 30 || a.hold > 5;
    if (kd === 5 && warn && c.warn < .35) a.wait = 0; // no time to dither
    // never sit on an item for ever (it blocks the next pickup), but do not dump it on someone who is being spared
    if (!go && a.hold > p.hoard + (kd === 5 ? 25 : 12)) go = kd === 1 || kd === 7 ? !spA || a.hold > 40 : kd === 4 ? !spB && a.gH > mercy * 10 || a.hold > 40 : kd === 5 ? a.dH > 34 * 34 : kd === 6 ? !spH || a.hold > 40 : true;
    if ((a.wait -= dtp) <= 0 && go) {
      a.fire = true; a.wait = .6;
      if ((kd === 1 || kd === 7) && A && A.human && A.ai) A.ai.aimT = race.time; else if (kd === 4 && B && B.human && B.ai && gB < 60) B.ai.aimT = race.time; else if (kd === 6) for (const o of SD.cars) if (o.human && o.ai) o.ai.aimT = race.time;
    }
  }
}

/* ---- alternate routes (track.spurs) ----
   Approaching a fork each driver decides once: take it or not. Odds rise with difficulty and with the driver's nerve, never below the speed
   the route needs, and never again this race on a route that already threw the car back. A driver who takes it lines up on the mouth;
   one who does not keeps the mouth and its rim clear. On the spur a small driver of its own holds the middle and goes round baffles. */
const AI_RT = [.12, .3, .5], AI_SEE = [45, 80, 130]; // chance of taking a route, and how far ahead a baffle is seen, per difficulty
function aiRoute(c, a, tT, R) {
  const sps = track.spurs, len = track.len, lv = SD.cfg.difficulty === 0 ? 0 : SD.cfg.difficulty === 2 ? 2 : 1;
  for (let k = 0; k < sps.length; k++) {
    const sp = sps[k], g = mod(sp.a - c.s + len / 2, len) - len / 2; if (g < -4 || g > 230) { if (a.rtK === k && g < -4) a.rtK = -1; continue; }
    if (a.rtK !== k) { a.rtK = k; a.rtGo = !c.finished && !(a.rtBad >> k & 1) && c.vs >= sp.need && Math.abs(c.th - sp.tha) * R < g * .14 + 2 && Math.random() < clamp(AI_RT[lv] * (.6 + .8 * a.p.aggr), 0, .8); } // not when slow, not when it is too far across to line up
    if (a.rtGo) return g < 170 ? sp.tha : tT; // line up on the middle of the mouth
    const edge = sp.ma + 3.2 / R, d = tT - sp.tha; return g < 120 && Math.abs(d) < edge ? sp.tha + (sp.tha > 0 ? -edge : edge) : tT; // pass on the main side of the rim
  }
  return tT;
}
SD.on('routeFail', (c, sp) => { if (c.ai) c.ai.rtBad |= 1 << sp.k; }); // thrown back to the fork: not that one again this race
function aiSpur(c, a, dt) {
  const sp = track.spurs[c.br - 1], inp = c.input, p = a.p, i = c.bi, v = Math.abs(c.vF), th = c.th, lv = SD.cfg.difficulty === 0 ? 0 : SD.cfg.difficulty === 2 ? 2 : 1;
  const Ld = clamp(v * .45, 14, 55), iL = Math.min(sp.n, i + Math.round(Ld / sp.ds)), iS = Math.min(sp.n, i + Math.round(v * .09 / sp.ds)), R = sp.R[i], A = Math.min(sp.A[i], sp.A[iL]), free = A >= PI - .02;
  let tT = 0, near = 1e9;
  for (let k = 0; k < sp.blocks.length; k++) { const b = sp.blocks[k], g = b.u - c.bu; if (g < -2 || g > AI_SEE[lv] || g > near) continue; near = g; // a baffle in sight: round the nearer edge of it
    tT = b.th + ((free ? aiWrap(th - b.th) : th - b.th) >= 0 ? 1 : -1) * (b.w + 3.5 / R); }
  for (let k = 0; k < sp.pads.length; k++) { const b = sp.pads[k], g = b.u - c.bu; if (g > -4 && g < 90 && g < near) { near = g; tT = b.th; } } // or a speed pad, if that comes first
  const bait = sp.def.bait; if (bait && !(c.item && c.item2) && bait[0] - c.bu > -4 && bait[0] - c.bu < Math.min(90, near)) tT = bait[1]; // the pickup inside, when there is a free slot for it
  let e = free ? aiWrap(tT - th) : clamp(tT, -(A - 2 / R), A - 2 / R) - th;
  const pm = lerp(.42, .2, clamp(v / 100, 0, 1)) * (1 + .25 * p.aggr), pd = clamp(e * R / Ld, -pm, pm);
  aiU.crossVectors(sp.T[iS], sp.N[iS]); const s1 = Math.sin(th), c1 = Math.cos(th), kL = sp.K[iS].dot(sp.N[iS]) * s1 + sp.K[iS].dot(aiU) * c1;
  aiU.crossVectors(sp.T[i], sp.N[i]); const gL = 30 * (sp.N[i].y * s1 + aiU.y * c1), ff = gL / (7 * Math.max(v, 20));
  const rate = steerRate(v) * clamp(c.vF / 8, -1, 1);
  inp.steer = clamp((p.kp * (pd + ff - c.psi) + c.vs * kL * (1 - ASSIST)) / (rate < 0 ? Math.min(rate, -.3) : Math.max(rate, .3)), -1, 1);
  inp.gas = 1; inp.brake = 0; inp.boost = sp.open && c.boost > .1 && v < sp.need + 25; // a jump wants all the speed there is
}

SD.aiDrive = (c, dt) => {
  const a = c.ai || aiInit(c), p = a.p, inp = c.input, race = SD.race;
  if (!aiTk || aiTk.src !== track) aiBuild(track);
  const tk = aiTk, n = tk.n, i = c.i < n ? c.i : 0;
  inp.fire = a.fire; a.fire = false; inp.brake = 0; inp.boost = false; inp.gas = 1;
  if (SD.locked || !race) { inp.steer = 0; return; }
  if (!c.on) { // airborne: roll so the wheels or the roof meet the nearest surface flat
    aiU.set(0, 1, 0).applyQuaternion(c.q); aiRt.set(1, 0, 0).applyQuaternion(c.q); aiFw.set(0, 0, 1).applyQuaternion(c.q);
    let ph = Math.atan2(aiRt.dot(c.n), aiU.dot(c.n)); if (ph > PI / 2) ph -= PI; else if (ph < -PI / 2) ph += PI;
    inp.steer = clamp(2.5 * ph + .9 * c.w.dot(aiFw), -1, 1); a.bOn = false; return;
  }
  // recovery: wrong way, stuck or crawling for 2 s
  if (race.time > 1.5 && (c.vs < 8 || Math.abs(c.psi) > 1.7)) { if ((a.stuck += dt) > 2) { a.stuck = 0; SD.respawn(c); a.off = c.th - aiPref(a, c.i); a.bOn = false; return; } }
  else if (a.stuck > 0) a.stuck = Math.max(0, a.stuck - 2 * dt);
  if (c.br) { aiSpur(c, a, dt); return; }
  if ((aiTick + c.id) % AI_PLAN === 0) aiPlan(c, a, i);

  // lane keeping: aim at the planned lane one look-ahead further on, inside the lips and inside the arc that still has support
  const sp = Math.abs(c.vF), th = c.th, R = track.R[i], Ld = clamp(sp * .45, 14, 55), iL = (i + Math.round(Ld / tk.ds)) % n;
  const L = Math.min(tk.lim[i], tk.lim[iL]), free = L >= PI, v2 = sp * sp, grip = Math.min(GRIP_K * v2, GRIP_MAX);
  let tT = aiBand(aiBand(aiPref(a, iL) + a.off, iL), i), e; if (track.spurs.length) tT = aiRoute(c, a, tT, R);
  if (!tk.jump[i] && !tk.jump[iL]) {
    tT = aiSafe(tT, tk.gn[iL] + v2 * tk.kn[iL], -(tk.gb[iL] + v2 * tk.kb[iL]), grip, p.margin);
    tT = aiSafe(tT, tk.gn[i] + v2 * tk.kn[i], -(tk.gb[i] + v2 * tk.kb[i]), grip, p.margin);
  }
  if (free) e = aiWrap(tT - th);
  else if (Math.abs(th) > L) e = (th < 0 ? -1 : 1) * (L - .04) - th; // above the limit with a lip coming: come down on this side
  else e = clamp(aiWrap(tT), -L, L) - th;
  const pm = lerp(.42, .2, clamp(sp / 100, 0, 1)) * (1 + .25 * p.aggr);
  let pd = clamp(e * R / Ld, -pm, pm);
  const A = track.A[i];
  if (A < PI - .02) { const sg = th < 0 ? -1 : 1, out = c.vl * sg, room = (A - Math.abs(th)) * R; if (out > 0 && room < 1 + out * .4) pd = -sg * pm; } // about to touch a lip
  // steering: close the heading error, cancel the half of the track bend that ASSIST leaves, and hold against gravity on a wall.
  // The rate and the 7 /s side-slip decay mirror stepCar in 30-physics.js.
  const iS = (i + Math.round(sp * .09 / tk.ds)) % n, s1 = Math.sin(th), c1 = Math.cos(th);
  const kL = tk.kn[iS] * s1 + tk.kb[iS] * c1, gL = tk.gn[i] * s1 + tk.gb[i] * c1, ff = gL / (7 * Math.max(sp, 20));
  const rate = steerRate(sp) * clamp(c.vF / 8, -1, 1);
  inp.steer = clamp((p.kp * (pd + ff - c.psi) + c.vs * kL * (1 - ASSIST)) / (rate < 0 ? Math.min(rate, -.3) : Math.max(rate, .3)), -1, 1);

  // speed
  const vc = tk.vcap[(i + Math.round(sp * .2 / tk.ds)) % n];
  if (race.time < a.react) inp.gas = 0;
  else if (sp > vc) { inp.gas = 0; if (sp > vc + 3) inp.brake = .5; }
  else if (a.lift === 2) { inp.gas = 0; inp.brake = .5; } else if (a.lift === 1) inp.gas = 0;

  // boost: bursts from bStart down by bChunk. Earlier when slow (exits, climbs, after a hit), to attack or cover, and all of it at the flag.
  // Easier levels only spend part of the regen: a.bud is a private meter that refills slower than the real one.
  const lv = aiLevels[SD.cfg.difficulty === 0 ? 0 : SD.cfg.difficulty === 2 ? 2 : 1];
  a.bud = clamp(a.bud + (c.boosting ? -.3 : .11 * (c.human ? 1 : lv.use)) * dt, 0, 1);
  if (!c.finished && inp.gas > 0 && Math.abs(c.psi) < .5) {
    const mtr = Math.min(c.boost, a.bud), sprint = !race.demo && race.laps * track.len - c.total < sp * (mtr / .3) * 1.05;
    if (a.bOn) { if (mtr <= a.bFloor && !sprint) a.bOn = false; }
    else if (sprint) { a.bOn = true; a.bFloor = 0; }
    else if (race.time > p.wait0 && tk.calm[i]) {
      const slow = clamp((92 * Math.sqrt(c.power) - sp) / 22, 0, 1), thr = lerp(p.bStart, .12, slow);
      // a short tactical burst to finish a pass on a car we are not already reeling in, or to cover one that is closing. Big-burst drivers do not bother.
      const duel = p.bChunk < .5 && mtr > lerp(.6, .25, p.aggr) && (a.gA > 4 && a.gA < 24 && a.cA.vs > c.vs - 3 || p.defend > .3 && a.gB > -22 && a.cB.vs > c.vs + 1);
      if (mtr >= thr || duel) { a.bOn = true; a.bFloor = Math.max(.03, mtr - (duel ? .2 : p.bChunk)); }
    }
    inp.boost = a.bOn;
  } else a.bOn = false;
};
SD.on('drive', dt => {
  const cs = SD.cars, race = SD.race; aiTick++;
  // rubber-band reference: the best human still racing, or the pack average when nobody is playing
  let best = -1e9, sum = 0, cnt = 0;
  for (let k = 0; k < cs.length; k++) { const c = cs[k]; if (c.human && !c.finished && c.total > best) best = c.total; if (!c.human) { sum += c.total; cnt++; } }
  aiRefOn = best > -1e8 || !!(race && race.demo && cnt); aiRef[0] = best > -1e8 ? best : cnt ? sum / cnt : 0;
  for (let k = 0; k < cs.length; k++) { const c = cs[k]; if (!c.human || c.auto) SD.aiDrive(c, dt); }
});
