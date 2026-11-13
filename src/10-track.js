/* ================= track =================
   Centreline spline with a frame at every sample: parallel transport by default (needed for vertical loops), or world-up
   with optional bank when def.upright is set. Cross-section is a circular arc of radius R spanning
   angle -A..A around the bottom (A = PI is a closed tube). Cars live in track space: s along, th around. */
function buildTrack(def) {
  const raw = def.pts;
  const curve = new T3.CatmullRomCurve3(raw.map(c => V(c[0], c[1], c[2])), true, 'centripetal');
  curve.arcLengthDivisions = 6000;
  const len = curve.getLength(), n = Math.round(len / 2.5), ds = len / n;
  const P = curve.getSpacedPoints(n).slice(0, n), T = [], N = [], K = [], R = new Float32Array(n), A = new Float32Array(n), sect = new Uint8Array(n);
  for (let i = 0; i < n; i++) T[i] = P[(i + 1) % n].clone().sub(P[(i - 1 + n) % n]).normalize();
  const perp = (v, t) => v.addScaledVector(t, -v.dot(t)).normalize();
  // the sample nearest each control point: profile keys sit there
  const at0 = raw.map(c => { const p = V(c[0], c[1], c[2]); let b = 0, bd = 1e9; for (let i = 0; i < n; i++) { const d = P[i].distanceToSquared(p); if (d < bd) { bd = d; b = i; } } return b; });
  const twistTo = (a, t, c) => Math.atan2(t.dot(V().crossVectors(a, c)), a.dot(c)); // signed angle about t that turns a onto c
  if (def.upright) { // world up keeps every open channel level (bank is added below). def.free lists control point ranges that loop:
    for (let i = 0; i < n; i++) N[i] = perp(V(0, 1, 0), T[i]); // through those the frame is carried along instead, then eased to meet world up again at the far end
    for (const fr of def.free || []) { const i0 = at0[fr[0]], i1 = at0[fr[1]], up1 = N[i1].clone();
      for (let i = i0 + 1; i <= i1; i++) N[i] = perp(N[i - 1].clone(), T[i]);
      const tw = twistTo(N[i1], T[i1], up1); for (let i = i0; i <= i1; i++) N[i].applyAxisAngle(T[i], tw * (i - i0) / (i1 - i0)); }
  } else {
    N[0] = perp(V(0, 1, 0), T[0]);
    for (let i = 1; i < n; i++) N[i] = perp(N[i - 1].clone(), T[i]);
    const back = perp(N[n - 1].clone(), T[0]), twist = twistTo(back, T[0], N[0]);
    for (let i = 0; i < n; i++) N[i].applyAxisAngle(T[i], twist * i / n);
  }
  for (let i = 0; i < n; i++) K[i] = T[(i + 1) % n].clone().sub(T[(i - 1 + n) % n]).multiplyScalar(.5 / ds);
  const names = [], kinds = def.kinds || [], kind = new Uint8Array(n); let cur = 0, ck = 0;
  raw.forEach((c, k) => {
    const again = k > 0 && c[5] === raw[0][5]; // naming a late point after the first section hands the run-in to the start line back to it
    if (again) cur = 0; else if (c[5]) { names.push([c[5], c[6]]); cur = names.length - 1; }
    if (c[8]) ck = Math.max(0, kinds.indexOf(c[8]));
    const c2 = raw[(k + 1) % raw.length], i0 = at0[k]; let i1 = at0[(k + 1) % raw.length]; if (i1 <= i0) i1 += n;
    for (let i = i0; i < i1; i++) { let f = (i - i0) / (i1 - i0); f = f * f * (3 - 2 * f); R[i % n] = lerp(c[3], c2[3], f); A[i % n] = lerp(c[4], c2[4], f); sect[i % n] = cur; kind[i % n] = ck; if (c[7] || c2[7]) N[i % n].applyAxisAngle(T[i % n], lerp(c[7] || 0, c2[7] || 0, f)); }
    if (c[5] && !again) names[cur].i = i0 % n; // first sample of each section
  });
  const mk = () => ({ p: V(), t: V(), n: V(), b: V(), k: V(), R: 0, A: 0, i: 0 });
  function at(s, o) {
    const x = mod(s, len) / ds, fl = Math.floor(x), i = fl % n, j = (i + 1) % n, f = x - fl;
    o.p.lerpVectors(P[i], P[j], f); o.t.lerpVectors(T[i], T[j], f).normalize();
    o.n.lerpVectors(N[i], N[j], f); perp(o.n, o.t); o.b.crossVectors(o.t, o.n); o.k.lerpVectors(K[i], K[j], f);
    o.R = lerp(R[i], R[j], f); o.A = lerp(A[i], A[j], f); o.i = i; return o;
  }
  const b = V();
  function surf(i, th, h, out) { // point on the surface of sample i at angle th, lifted h along the surface normal
    const c = Math.cos(th), s = Math.sin(th), r = R[i]; b.crossVectors(T[i], N[i]);
    return out.copy(P[i]).addScaledVector(N[i], r * (1 - c) + h * c).addScaledVector(b, r * s - h * s);
  }
  const tf = mk(), lv = V();
  function toWorld(s, th, h, out) { // world point at continuous track coords (s, th), lifted h off the surface
    const f = at(s, tf), c = Math.cos(th), sn = Math.sin(th); return out.copy(f.p).addScaledVector(f.n, f.R * (1 - c) + h * c).addScaledVector(f.b, f.R * sn - h * sn);
  }
  function locate(pos, i0, o) { // world point to track coords, searching outward from sample hint i0. Fills o: s, th, r (distance from pipe axis), x, y, i, f (frame)
    let i = mod(i0 | 0, n), d = 0; for (let k = 0; k < 8; k++) { d = lv.subVectors(pos, P[i]).dot(T[i]); const st = Math.round(d / ds); if (!st) break; i = mod(i + st, n); }
    const s = mod(i * ds + d, len), f = at(s, o.f || (o.f = mk())); lv.copy(pos).sub(f.p).addScaledVector(f.n, -f.R);
    o.x = lv.dot(f.b); o.y = -lv.dot(f.n); o.r = Math.hypot(o.x, o.y) || 1e-6; o.th = Math.atan2(o.x, o.y); o.s = s; o.i = f.i; return o;
  }
  const tk = { def, len, n, ds, P, T, N, K, R, A, sect, names, kind, water: def.ground === undefined ? -70 : def.ground, at, surf, mk, toWorld, locate, spurs: [] };
  tk.spurs = (def.routes || []).map((r, k) => tkSpur(tk, r, k)); return tk;
}

/* ================= spurs: alternate routes =================
   A spur is a short track of its own that leaves the main surface at a fork and either rejoins it at a merge or ends in the air (a jump).
   It is mapped onto the stretch of main it bypasses: a car on spur k has car.br = k + 1 and car.bu metres along the spur, while car.s
   and car.total keep advancing in main-track metres (faster than the car covers ground when the spur is the shorter way), so laps,
   places, gaps and every other module's idea of where the car is stay valid. car.th is the angle on the spur's own cross-section.
   At a fork the spur surface IS the main surface: same radius, re-centred on the angle tha, covering tha - ma .. tha + ma (the mouth).
   A car that crosses the fork line inside the mouth is on the spur from there; anything else stays on main. Same at the merge.
   Route spec (def.routes): { name, note, kind ('pipe' | 'slot' | 'jump'), a, tha, ma, b, thb, mb, open (true: no merge, b is where it should land),
   pts [[s, lat, dy, R, A, bank?, surface?]] (points placed from the main centreline at s: lat metres to the right, dy metres up),
   blocks [[u, th, half angle]] (baffles: plates across part of the bore), pads [[u, th]] (speed pads inside), gaps [[u0, u1]] (no surface between: a jump), bait [u, th] (a weapon pickup inside, placed by the weapons module),
   need (m/s an AI wants at the fork) }. u is metres along the spur. */
function tkSpur(tk, r, k) {
  const fr = tk.mk(), perp = (v, t) => v.addScaledVector(t, -v.dot(t)).normalize(), twistTo = (a, t, c) => Math.atan2(t.dot(V().crossVectors(a, c)), a.dot(c));
  const end = (s, th, m) => { const f = tk.at(s, fr), c = Math.cos(th), sn = Math.sin(th); return { p: tk.toWorld(s, th, 0, V()), t: f.t.clone(), n: f.n.clone().multiplyScalar(c).addScaledVector(f.b, -sn), R: f.R, A: m }; };
  const e0 = end(r.a, r.tha, r.ma), e1 = r.open ? null : end(r.b, r.thb, r.mb), kinds = tk.def.kinds || [];
  // the first and last 24 m run straight on in the main surface, so the spur leaves and rejoins with no kink
  const ctl = [{ p: e0.p, R: e0.R, A: e0.A, bank: 0, kind: r.pts[0] && r.pts[0][6] }, { p: e0.p.clone().addScaledVector(e0.t, 24), R: e0.R, A: e0.A, bank: 0 }];
  for (const c of r.pts) { const f = tk.at(c[0], fr), rt = V(f.b.x, 0, f.b.z).normalize(); ctl.push({ p: f.p.clone().addScaledVector(rt, c[1]).add(V(0, c[2], 0)), R: c[3], A: c[4], bank: c[5] || 0, kind: c[6] }); }
  if (e1) ctl.push({ p: e1.p.clone().addScaledVector(e1.t, -24), R: e1.R, A: e1.A, bank: 0 }, { p: e1.p, R: e1.R, A: e1.A, bank: 0 });
  const m = ctl.length, last = ctl[m - 1].p, lead = e0.p.clone().addScaledVector(e0.t, -50), tail = e1 ? e1.p.clone().addScaledVector(e1.t, 50) : last.clone().multiplyScalar(2).sub(ctl[m - 2].p);
  const curve = new T3.CatmullRomCurve3([lead].concat(ctl.map(c => c.p), [tail]), false, 'centripetal'), Q = 40, dense = [], acc = [0];
  for (let q = 0; q <= Q * (m - 1); q++) { dense.push(curve.getPoint((1 + q / Q) / (m + 1))); if (q) acc.push(acc[q - 1] + dense[q].distanceTo(dense[q - 1])); }
  // evenly spaced samples along a polyline
  const even = (pl, m) => { const a = [0]; for (let q = 1; q < pl.length; q++) a.push(a[q - 1] + pl[q].distanceTo(pl[q - 1])); const l = a[a.length - 1], o = [];
    for (let i = 0, q = 0; i <= m; i++) { const d = i * l / m; while (q < a.length - 2 && a[q + 1] < d) q++; o.push(pl[q].clone().lerp(pl[q + 1], clamp((d - a[q]) / (a[q + 1] - a[q] || 1), 0, 1))); } return o; };
  // a spline through hand-placed points bends hardest right at the points: relax it (30 passes, about 10 m of smoothing), then space the samples evenly again
  let P = even(dense, Math.max(4, Math.round(acc[acc.length - 1] / 2.5)));
  for (let it = 0; it < 30; it++) { const o = P.map(v => v.clone()); for (let i = 1; i < P.length - 1; i++) P[i].copy(o[i - 1]).add(o[i + 1]).multiplyScalar(.25).addScaledVector(o[i], .5); }
  let L = 0; for (let i = 1; i < P.length; i++) L += P[i].distanceTo(P[i - 1]);
  const sc = L / acc[acc.length - 1], n = Math.max(4, Math.round(L / 2.5)), ds = L / n, T = [], N = [], K = [], R = new Float32Array(n + 1), A = new Float32Array(n + 1), kind = new Uint8Array(n + 1);
  P = even(P, n); for (let q = 0; q < acc.length; q++) acc[q] *= sc; // where the control points fall along the relaxed line
  for (let i = 0; i <= n; i++) T[i] = P[Math.min(n, i + 1)].clone().sub(P[Math.max(0, i - 1)]).normalize();
  for (let i = 0; i <= n; i++) N[i] = perp(V(0, 1, 0), T[i]);
  ctl[0].bank = ctl[1].bank = twistTo(N[0], T[0], e0.n); if (e1) ctl[m - 1].bank = ctl[m - 2].bank = twistTo(N[n], T[n], e1.n); // the ends roll to lie in the main surface
  let ck = 0;
  for (let c = 0; c < m - 1; c++) { const a = ctl[c], b = ctl[c + 1], i0 = Math.round(acc[c * Q] / ds), i1 = c === m - 2 ? n + 1 : Math.round(acc[(c + 1) * Q] / ds); if (a.kind) ck = Math.max(0, kinds.indexOf(a.kind));
    for (let i = i0; i < i1; i++) { let f = (i - i0) / Math.max(1, Math.round(acc[(c + 1) * Q] / ds) - i0); f = f * f * (3 - 2 * f); R[i] = lerp(a.R, b.R, f); A[i] = Math.min(PI, lerp(a.R * a.A, b.R * b.A, f) / R[i]); kind[i] = ck; N[i].applyAxisAngle(T[i], lerp(a.bank, b.bank, f)); } } // width, not angle, is what eases: a wide flat mouth can narrow into a small pipe
  for (const g of r.gaps || []) for (let i = 0; i <= n; i++) if (i * ds > g[0] && i * ds < g[1]) A[i] = 0; // a gap: no surface, the car has to fly it
  for (let i = 0; i <= n; i++) { const a = Math.max(0, i - 2), b = Math.min(n, i + 2); K[i] = T[b].clone().sub(T[a]).multiplyScalar(1 / ((b - a) * ds)); }
  const mk = tk.mk, bv = V(), tf = mk(), lv = V();
  function at(u, o) { const x = clamp(u, 0, L - 1e-4) / ds, i = Math.floor(x), j = i + 1, f = x - i;
    o.p.lerpVectors(P[i], P[j], f); o.t.lerpVectors(T[i], T[j], f).normalize(); o.n.lerpVectors(N[i], N[j], f); perp(o.n, o.t); o.b.crossVectors(o.t, o.n); o.k.lerpVectors(K[i], K[j], f);
    o.R = lerp(R[i], R[j], f); o.A = lerp(A[i], A[j], f); o.i = i; return o; }
  function surf(i, th, h, out) { const c = Math.cos(th), s = Math.sin(th), rr = R[i]; bv.crossVectors(T[i], N[i]); return out.copy(P[i]).addScaledVector(N[i], rr * (1 - c) + h * c).addScaledVector(bv, rr * s - h * s); }
  function toWorld(u, th, h, out) { const f = at(u, tf), c = Math.cos(th), sn = Math.sin(th); return out.copy(f.p).addScaledVector(f.n, f.R * (1 - c) + h * c).addScaledVector(f.b, f.R * sn - h * sn); }
  function locate(pos, i0, o) { // as the main one, but o.s is metres along the spur and may fall before 0 or past L: the point is then off the spur
    let i = clamp(i0 | 0, 0, n), d = 0; for (let q = 0; q < 8; q++) { d = lv.subVectors(pos, P[i]).dot(T[i]); const st = Math.round(d / ds); if (!st || i + st < 0 || i + st > n) break; i += st; }
    const u = i * ds + d, f = at(u, o.f || (o.f = mk())); lv.copy(pos).sub(f.p).addScaledVector(f.n, -f.R);
    o.x = lv.dot(f.b); o.y = -lv.dot(f.n); o.r = Math.hypot(o.x, o.y) || 1e-6; o.th = Math.atan2(o.x, o.y); o.s = u; o.i = f.i; return o; }
  const span = mod(r.b - r.a, tk.len), gap = r.open ? last.distanceTo(tk.at(r.b, fr).p) : 0, rate = span / (L + gap);
  return { k, def: r, name: r.name, kind: r.kind, open: !!r.open, a: r.a, b: r.b, tha: r.tha, ma: r.ma, thb: r.thb || 0, span, L, len: L, n, ds, rate, P, T, N, K, R, A, kinds: kind, at, surf, toWorld, locate, mk,
    sOf: u => mod(r.a + u * rate, tk.len), blocks: (r.blocks || []).map(b => ({ u: b[0], th: b[1], w: b[2] })), pads: (r.pads || []).map(b => ({ u: b[0], th: b[1], r: 2.6, len: 12 })), need: r.need || 0 };
}

/* track definitions: pts are [x, y, z, R, A, name?, note?, bank?, surface?]. R = cross-section radius, A = half-angle of surface (PI = closed pipe),
   bank = roll in radians, positive leans the channel to the right, surface = one of def.kinds, carried on until the next point that names one.
   Optional per-def fields: upright (world-up frames instead of parallel transport) with free ([[k0, k1]] control point ranges that loop),
   world ('desert' picks the daylight builder in 11-world.js, anything else is the night city), ground (y of the floor the world stands on:
   flood water at -70 unless set), kinds (surface names),
   theme (fog, lightning, light tints, skyline, landmarks: see tkTheme), pads ([section, metres in, th, count, gap, th step]),
   spiral ([section, metres per turn]: tunnel light lines corkscrew), tower ([x, z, r, top]: concrete shaft landmark). */
SD.trackDefs.push({ id: 'outfall9', name: 'OUTFALL 9', pts: (() => {
  const raw = [
    [0, 0, 0, 16, 1.15, 'HEADWORKS', 'Open channel'], [250, 0, 0, 16, 1.15],
    [480, -6, 30, 12, PI, 'INTERCEPTOR TUNNEL', 'Closed pipe · ceiling is road'], [650, -18, 140, 11, PI], [700, -30, 330, 11, PI], [640, -30, 520, 12, PI],
    [500, -22, 625, 15, 1.0, 'THE SIPHON', 'Vertical loop · 120 m'], [370, -22, 640, 14, .95]];
  for (let k = 0; k <= 8; k++) { const a = k * PI / 4; raw.push([250 - 60 * Math.sin(a), -22 + 60 * (1 - Math.cos(a)), 640 + 5 * k, 14, .95]); }
  raw.push([130, -22, 680, 14, .95], [-150, -22, 700, 16, 1.15, 'LOW SPILLWAY', 'Open channel'], [-380, -10, 640, 16, 1.15],
    [-520, 10, 480, 12, PI, 'RISER', 'Closed pipe · climbing'], [-540, 25, 280, 11, PI],
    [-460, 32, 100, 14, 1.2, 'OUTFALL DROP', 'Open channel · crest'], [-300, 10, 10, 16, 1.15], [-150, 1, -4, 16, 1.15]);
  return raw; })(),
  pads: [[0, 190, .9], [1, 300, PI, 3, 150], [1, 375, -2.1], [3, 150, -.9], [4, 190, 2.2], [4, 290, PI], [4, 390, -2.2]],
  routes: [
    { name: 'SPILLWAY LEAP', note: 'Broken chute · carry speed', kind: 'jump', a: 1950, tha: -.5, ma: .22, b: 2260, thb: -.5, mb: .4, need: 68,
      pts: [[2015, -12, 1.5, 6, .9], [2048, -16, 1.5, 6, .9], [2076, -16, 1.5, 6, .9], [2104, -16, 5.5, 6, .9], [2138, -16, 5, 6, .9], [2166, -16, 1.5, 6, .9], [2196, -12, 1.6, 6, .9]], gaps: [[140, 184]], pads: [[236, 0], [268, 0]], bait: [205, 0] },
    { name: 'RELIEF MAIN', note: 'Tight pipe inside the riser', kind: 'pipe', a: 2440, tha: .55, ma: .2, b: 3290, thb: .5, mb: .4, need: 40,
      pts: [[2500, 12, -.5, 10, 2.2], [2560, 22, -1, 8, PI], [2650, 36, -2, 8, PI], [2760, 42, -3, 8, PI], [2880, 42, -4, 8, PI], [3000, 40, -5.5, 8, PI], [3100, 34, -8.5, 8, PI], [3180, 22, -7, 8, PI], [3240, 11, -1.5, 10, 2.2]], blocks: [[250, 0, .7], [480, 1.6, .7]], bait: [520, -1.2] }],
  theme: { fog: 0x0a1519, flash: 0x5d7f96, sky: 0x6d94a6, ground: 0x141a1e, moon: 0x8fb4ff, moonI: .95, moonDir: [-.4, 1, .3], density: .0014,
    city: { n: 240, x: 80, z: 350, r0: 900, r1: 1800, sq: .8, h: 520, a0: 0, a1: 2 * PI, lit: .22, win: ['#ffb45a', '#7fe9ee', '#e6f2f4'] },
    marks: [['gates', 60, -300, 0], ['stacks', 1010, 150, 1.3], ['mast', -150, 390], ['mast', 320, 930], ['tank', 40, 300], ['tank', 190, 360]] } });

/* PENSTOCK 4: starts high, corkscrews down a closed pipe around the drop shaft, jumps the weir, sweeps a banked bowl, then climbs back.
   No loops, so frames stay upright and the bowl can bank. */
SD.trackDefs.push({ id: 'penstock4', name: 'PENSTOCK 4', upright: true, pts: (() => {
  const O = 1.15, W = 1.2, B = 1.65, S = 2.62, raw = [ // S: slot roof, just past the 2.6 that counts as open channel, so no scenery is planted on its high lips
    [0, 48, 0, 16, O, 'FOREBAY', 'Open channel'], [250, 48, 0, 16, O, 'VORTEX DROP', 'Closed pipe · 540 degree descent'], [330, 48, 0, 11, PI]];
  for (let k = 1; k <= 18; k++) { const a = k * PI / 6; raw.push([330 + 95 * Math.sin(a), 48 - 4.5 * k, 95 - 95 * Math.cos(a), 11, PI]); } // 1.5 turns, 54 m apart
  raw.push([255, -38.5, 190, 13, PI, 'THE WEIR', 'Open channel · launch crest'], [170, -41, 190, 18, W], [100, -40.5, 190, 18, W], [40, -33, 190, 18, W],
    [-20, -24.6, 190, 18, W], [-58, -19.3, 190, 18, W], [-70, -18.2, 190, 18, W], [-82, -19.3, 190, 18, W], [-150, -28.8, 190, 18, W], [-210, -37.2, 190, 18, W],
    [-270, -44, 190, 18, W, 'STILLING BASIN', 'Banked bowl · ride the high wall', -.12], [-320, -46.5, 190, 18, 1.4, 0, 0, -.28]);
  for (let k = 1; k <= 5; k++) { const a = k * PI / 6; raw.push([-320 - 110 * Math.sin(a), -46.5 - 2.5 * Math.sin(a), 300 - 110 * Math.cos(a), 18, B, 0, 0, -.42]); }
  raw.push([-320, -46.5, 410, 18, B, 0, 0, -.25]);
  [-250, -170, -60, 60, 180, 290, 390].forEach((x, k) => { const u = (x + 320) / 710; raw.push([x, -46.5 + 76.5 * u, 410 + 15 * (1 - Math.cos(2 * PI * u)), k ? 12 : 16, k ? PI : B, k ? 0 : 'RISING MAIN', k ? 0 : 'Closed pipe · climbing']); });
  for (let k = 1; k <= 3; k++) { const a = k * PI / 6; raw.push([390 + 120 * Math.sin(a), 30 + 10 * k / 3, 290 + 120 * Math.cos(a), k > 1 ? 14 : 12, k > 1 ? S : PI, k > 1 ? 0 : 'SURGE GALLERY', k > 1 ? 0 : 'Slot roof · long sweep']); }
  raw.push([510, 45.3, 180, 14, S], [510, 50.6, 70, 14, S], [510, 56, -40, 14, S]);
  for (let k = 1; k <= 3; k++) { const a = k * PI / 6; raw.push([390 + 120 * Math.cos(a), 56, -40 - 120 * Math.sin(a), k > 2 ? 10.5 : 14, k > 2 ? PI : S, k === 2 ? 'SCOUR MAIN' : 0, k === 2 ? 'Closed pipe · follow the spiral' : 0]); }
  for (const x of [270, 150, 30, -90, -180]) raw.push([x, 48 + 8 * (x + 180) / 570, -160, 10.5, PI]);
  for (let k = 1; k <= 8; k++) { const a = k * PI / 8; raw.push([-180 - 80 * Math.sin(a), 48, -80 - 80 * Math.cos(a), 12, PI]); }
  raw.push([-100, 48, 0, 16, O, 'FOREBAY']);
  return raw; })(),
  pads: [[0, 150, -.9], [0, 200, .9], [1, 240, PI, 3, 200], [1, 340, -2.2, 3, 200], [2, 150, .98], [2, 150, -.98], [3, 110, 1.35, 3, 85], [4, 170, PI, 4, 140], [5, 200, 2.05], [5, 320, -2.05], [5, 440, 2.05], [6, 90, PI / 2 + 90 * PI / 120, 9, 60, PI / 2]],
  spiral: [6, 240], tower: [330, 95, 34, 86],
  routes: [
    { name: 'UNDERSLUICE', note: 'Gate under the weir · pads', kind: 'slot', a: 1395, tha: .5, ma: .2, b: 1840, thb: .5, mb: .4, need: 40,
      pts: [[1450, 11, -.7, 9, 2.3], [1500, 12, -5.9, 7, PI], [1560, 12, -14.3, 7, PI], [1630, 12, -23.5, 7, PI], [1700, 12, -14.8, 7, PI], [1750, 11, -7.6, 7, PI], [1790, 10, -1.8, 9, 2.3]], blocks: [[190, 0, .8], [340, PI, .8]], pads: [[110, 0], [268, PI]] },
    { name: 'BASIN BYPASS', note: 'Tight pipe under the bowl', kind: 'pipe', a: 1885, tha: -.55, ma: .2, b: 2305, thb: -.55, mb: .4, need: 40,
      pts: [[1940, -13, -1.5, 10, 2.2], [1985, -27, -4, 9, PI], [2055, -44, -6, 9, PI], [2135, -40, -6, 9, PI], [2205, -24, -3, 9, PI], [2262, -9.5, 1.6, 10, 2.4]], blocks: [[160, 0, .7]], bait: [200, 1.4] },
    { name: 'SCOUR CUT', note: 'Hatch in the wall · tight', kind: 'pipe', a: 4185, tha: -.8, ma: .28, b: 4490, thb: -.8, mb: .4, need: 40,
      pts: [[4250, -15, 3.1, 8, 2.4], [4295, -27, 3, 7, PI], [4335, -30, 3, 7, PI], [4375, -27, 3, 7, PI], [4420, -15, 3.3, 8, 2.4]], blocks: [[150, -PI / 2, .8]], bait: [185, PI / 2] }],
  theme: { fog: 0x110d1b, flash: 0x9079d6, sky: 0x8a7cb8, ground: 0x1c1512, moon: 0xffa869, moonI: .85, moonDir: [-.6, .5, .25], density: .0012,
    city: { n: 170, x: 40, z: 140, r0: 800, r1: 1600, sq: 1, h: 640, a0: -1.25, a1: 1.7, lit: .3, win: ['#ff6a4d', '#c9a0ff', '#ffd9a0'] },
    marks: [['dam', 40, 140, 2.25, 880, 4.05, 250], ['stacks', 760, -250, 2.2], ['mast', 650, 530], ['mast', -340, -430], ['tank', 50, -430], ['tank', 200, -480]] } });

/* DRY LAKE 27: an abandoned airfield on a dry lake bed, late afternoon. Everything sits on the desert floor (y = 0) except the pipeline loop
   and the dune. Runway east, pipeline loop, banked sweep round the control tower, back west through a hangar and two gutted cargo hulls,
   over the dune and round a banked sand berm onto the runway again. */
const TK_SUN = [.3, .27, -.92]; // low in the south-east: side-on to both long straights, so hull windows throw shafts across the track
SD.trackDefs.push({ id: 'drylake27', name: 'DRY LAKE 27', upright: true, world: 'desert', ground: 0, free: [[4, 16]],
  kinds: ['tarmac', 'pipe', 'floor', 'alu', 'sand'],
  pts: (() => {
    const Y = .3, Z = 342, RW = 90, RA = .32, raw = [ // runway: 58 m wide, lips only 4.6 m up
      [-200, Y, 0, RW, RA, 'RUNWAY 27', 'Flat out · wide open', 0, 'tarmac'], [50, Y, 0, RW, RA], [250, Y, 0, RW, RA],
      [330, Y, 0, 30, 1.25, 'THE PIPELINE', 'Closed pipe · vertical loop', 0, 'pipe'], [400, Y, 0, 11, PI], [470, Y + 1.5, 0, 11, PI]];
    for (let k = 0; k <= 8; k++) { const a = k * PI / 4; raw.push([520 + 60 * Math.sin(a), Y + 1.2 + 60 * (1 - Math.cos(a)), 6 * k, 11, PI]); } // points 6 to 14. The spline sags either side of a loop: the base rides a little high so it clears the ground
    raw.push([570, Y + 1.5, 48, 11, PI], [640, Y, 48, 11, PI], [700, Y, 48, 16, 2.2, 'TOWER BEND', 'Banked sweep', .1, 'tarmac']);
    for (let k = 1; k <= 5; k++) { const a = k * PI / 6; raw.push([700 + 147 * Math.sin(a), Y, 195 - 147 * Math.cos(a), 20, 1.35, 0, 0, .32]); }
    raw.push([700, Y, Z, 18, 1.2, 0, 0, .1], [640, Y, Z, 16, 1.2, 'HANGAR 3', 'Half-pipe under the trusses', 0, 'floor'], [540, Y, Z, 16, 1.2], [440, Y, Z, 16, 1.2, 0, 0, 0, 'alu'],
      [380, Y, Z, 10.5, PI, 'FUSELAGE ROW', 'Gutted hulls · walls and ceiling'], [290, Y, Z, 10.5, PI], [200, Y, Z, 10.5, PI], [170, Y, Z, 10.5, 2.15], [140, Y, Z, 10.5, PI], [50, Y, Z, 10.5, PI], [-40, Y, Z, 10.5, PI],
      [-100, Y, Z, 26, .85, 'DUNE JUMP', 'Launch crest · banked landing', 0, 'sand'], [-135, Y, Z, 38, .62], [-158, Y + 1, Z, 38, .56], [-195, Y + 5.2, Z, 38, .55], [-228, Y + 9, Z, 38, .55], [-240, Y + 10.1, Z, 38, .56, 0, 0, .02], [-252, Y + 9, Z, 38, .62, 0, 0, .04],
      [-290, Y + 4.6, Z, 38, .9, 0, 0, .08], [-322, Y + 1, Z, 38, 1, 0, 0, .12], [-345, Y, Z, 38, 1, 0, 0, .14], [-400, Y, Z, 38, 1, 0, 0, .18], [-460, Y, Z, 38, .94, 0, 0, .25], [-520, Y, Z, 38, .88, 'BONEYARD BERM', 'Banked sand', .3]); // narrow ramp, wide catch
    for (let k = 1; k <= 5; k++) { const a = k * PI / 6; raw.push([-520 - 171 * Math.sin(a), Y, 171 + 171 * Math.cos(a), 36, .85, 0, 0, .3]); }
    raw.push([-520, Y, 0, 36, .85, 0, 0, .12], [-420, Y, 0, RW, RA, 'RUNWAY 27', 0, 0, 'tarmac'], [-300, Y, 0, RW, RA]);
    for (const c of raw) if (c[7]) c[1] += c[3] * (1 - Math.cos(c[7])); // a banked channel dips on its low side: lift it so the floor stays above the lake bed
    return raw; })(),
  routes: [
    { name: 'HULL 4', note: 'Through the wreck · pads', kind: 'slot', a: 160, tha: -.26, ma: .045, b: 450, thb: -.24, mb: .07, need: 40,
      pts: [[235, -30, 3.4, 30, .16, 0, 'tarmac'], [275, -36, 4, 5.5, PI, 0, 'alu'], [310, -36.5, 4, 5.5, PI], [345, -36, 4, 5.5, PI], [385, -30, 3.4, 30, .16, 0, 'tarmac']], blocks: [[150, -1.1, 1]], pads: [[110, .45], [185, .45]] },
    { name: 'CULVERT', note: 'Pipe through the berm', kind: 'pipe', a: 1360, tha: .6, ma: .16, b: 1730, thb: .6, mb: .35, need: 40,
      pts: [[1460, 19, -.3, 9, 2, .2, 'pipe'], [1500, 27, -.8, 6, PI], [1545, 30, -.8, 6, PI], [1590, 27, -.8, 6, PI], [1630, 19, -.3, 9, 2, .2]], blocks: [[160, 0, .8]], bait: [200, -1.3] },
    { name: 'BONEYARD CUT', note: 'Sand trough · jump the scrap', kind: 'jump', a: 2975, tha: .5, ma: .12, b: 3455, thb: .5, mb: .22, need: 66,
      pts: [[3070, 31, -.5, 16, .9, .3, 'sand'], [3130, 45, -.7, 14, 1, .35], [3180, 50, -.7, 14, 1, .35], [3230, 50, 2.6, 14, 1, .35], [3270, 50, 2.6, 14, 1, .35], [3320, 46, -.7, 14, 1, .35], [3370, 31, -.5, 16, .9, .3]], gaps: [[176, 212]], bait: [245, 0] }],
  pads: [[0, 300, .22], [0, 420, -.22], [1, 150, PI], [2, 150, -.95, 3, 110], [3, 80, .95], [3, 160, -.95], [4, 60, PI, 2, 240], [4, 120, -2, 2, 240], [6, 180, -.6, 2, 150]], // none on the dune: a surge on the ramp would overshoot the landing
  // fog is the haze distant things fade into: the sky dome's horizon band, '#d8bc8e', taken to linear light. moon is the sun here.
  theme: { fog: 0xaf8145, flash: 0xaf8145, sky: 0x8fb0dc, ground: 0x7a5a36, moon: 0xffc98a, moonI: 1.8, moonDir: TK_SUN, density: .00046, hemiI: .66, rain: 0, storm: 0, exposure: .92, bloom: .3 } });


/* per-track mood: FOG, FLASH, hemi and moon are shared (00-core.js) and mutated here; the frame loop reads them every view */
function tkTheme(th) {
  FOG.setHex(th.fog); FLASH.setHex(th.flash); hemi.color.setHex(th.sky); hemi.groundColor.setHex(th.ground);
  moon.color.setHex(th.moon); moon.intensity = th.moonI; moon.position.set(th.moonDir[0], th.moonDir[1], th.moonDir[2]); scene.fog.density = th.density;
}
SD.loadTrack = i => {
  const def = SD.trackDefs[i]; if (!def.built) { def.built = buildTrack(def); def.built.group = buildWorld(def.built); }
  if (track) scene.remove(track.group); track = SD.track = def.built; scene.add(track.group); tkTheme(def.theme || SD.trackDefs[0].theme);
  SD.cfg.track = i; SD.hazards.length = 0; SD.emit('track', track); return track;
};
