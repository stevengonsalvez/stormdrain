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
  if (def.upright) for (let i = 0; i < n; i++) N[i] = perp(V(0, 1, 0), T[i]); // no loops on this circuit: world up keeps every open channel level (bank is added below)
  else {
    N[0] = perp(V(0, 1, 0), T[0]);
    for (let i = 1; i < n; i++) N[i] = perp(N[i - 1].clone(), T[i]);
    const back = perp(N[n - 1].clone(), T[0]), twist = Math.atan2(T[0].dot(V().crossVectors(back, N[0])), back.dot(N[0]));
    for (let i = 0; i < n; i++) N[i].applyAxisAngle(T[i], twist * i / n);
  }
  for (let i = 0; i < n; i++) K[i] = T[(i + 1) % n].clone().sub(T[(i - 1 + n) % n]).multiplyScalar(.5 / ds);
  // profile keys at the sample nearest each control point
  const at0 = raw.map(c => { const p = V(c[0], c[1], c[2]); let b = 0, bd = 1e9; for (let i = 0; i < n; i++) { const d = P[i].distanceToSquared(p); if (d < bd) { bd = d; b = i; } } return b; });
  const names = []; let cur = 0;
  raw.forEach((c, k) => {
    const again = k > 0 && c[5] === raw[0][5]; // naming a late point after the first section hands the run-in to the start line back to it
    if (again) cur = 0; else if (c[5]) { names.push([c[5], c[6]]); cur = names.length - 1; }
    const c2 = raw[(k + 1) % raw.length], i0 = at0[k]; let i1 = at0[(k + 1) % raw.length]; if (i1 <= i0) i1 += n;
    for (let i = i0; i < i1; i++) { let f = (i - i0) / (i1 - i0); f = f * f * (3 - 2 * f); R[i % n] = lerp(c[3], c2[3], f); A[i % n] = lerp(c[4], c2[4], f); sect[i % n] = cur; if (c[7] || c2[7]) N[i % n].applyAxisAngle(T[i % n], lerp(c[7] || 0, c2[7] || 0, f)); }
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
  return { def, len, n, ds, P, T, N, K, R, A, sect, names, at, surf, mk, toWorld, locate };
}

/* track definitions: pts are [x, y, z, R, A, name?, note?, bank?]. R = cross-section radius, A = half-angle of surface (PI = closed pipe),
   bank = roll in radians, positive leans the channel to the right (upright circuits only).
   Optional per-def fields: upright (world-up frames instead of parallel transport: only for circuits with no loops),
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
  theme: { fog: 0x110d1b, flash: 0x9079d6, sky: 0x8a7cb8, ground: 0x1c1512, moon: 0xffa869, moonI: .85, moonDir: [-.6, .5, .25], density: .0012,
    city: { n: 170, x: 40, z: 140, r0: 800, r1: 1600, sq: 1, h: 640, a0: -1.25, a1: 1.7, lit: .3, win: ['#ff6a4d', '#c9a0ff', '#ffd9a0'] },
    marks: [['dam', 40, 140, 2.25, 880, 4.05, 250], ['stacks', 760, -250, 2.2], ['mast', 650, 530], ['mast', -340, -430], ['tank', 50, -430], ['tank', 200, -480]] } });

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
