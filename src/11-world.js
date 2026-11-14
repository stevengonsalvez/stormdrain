/* ================= world: tunnel mesh, dressing, signage, landmarks, speed pads =================
   Two builders, picked by def.world: tkNight (the flooded night city of OUTFALL 9 and PENSTOCK 4) and tkDesert (the daylight airfield, second half of this file).
   Built once per track and cached on the def. Everything static is instanced or merged: the whole world is about a dozen draw calls.
   Open channel (A < 2.6) keeps a clear zone from 3 m to 40 m outside both lips for the destructible scenery module:
   only lip-mounted things (lamps, gantry legs, boards) sit closer, everything else is under the channel, on closed pipe, or far away. */
const tkBox = new T3.BoxGeometry(1, 1, 1), tkCyl = new T3.CylinderGeometry(1, 1, 1, 14), tkYup = V(0, 1, 0);
const tkDark = new T3.MeshStandardMaterial({ color: 0x1b2226, roughness: .7, metalness: .3 }), tkGlow = new T3.MeshBasicMaterial();
const tkBeacon = new T3.MeshBasicMaterial({ color: new T3.Color(3.4, .5, .35) });
const tkHOT = [new T3.Color(.3, 2.6, 2.8), new T3.Color(3.2, 1.5, .3), new T3.Color(3.4, .55, .4), new T3.Color(1.5, 1.7, 1.7), new T3.Color(.1, .75, .8), new T3.Color(1.1, .5, .1)];
const tkPadTex = canvasTex(64, 64, (g, w, h) => {
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.fillRect(0, 0, 4, h); g.fillRect(w - 4, 0, 4, h);
  g.strokeStyle = '#fff'; g.lineWidth = 9; g.lineJoin = 'miter'; g.beginPath(); g.moveTo(10, 46); g.lineTo(32, 16); g.lineTo(54, 46); g.stroke();
});
const tkPadMat = new T3.MeshBasicMaterial({ map: tkPadTex, color: new T3.Color(2.6, 1.7, .35), transparent: true, blending: T3.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
const tkWrap = a => mod(a + PI, 2 * PI) - PI;
// alternate routes on the night tracks: the main concrete, but the painted chevrons glow alarm red and the edges carry hazard dashes
let tkSpurMat = null;
function tkNightSpur() {
  if (tkSpurMat) return tkSpurMat;
  const g2 = canvasTex(512, 1024, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.lineCap = 'square'; g.lineJoin = 'miter';
    for (const [y, a, lw] of [[150, .95, 20], [260, .5, 14], [660, .95, 20], [770, .5, 14]]) { g.strokeStyle = `rgba(255,70,50,${a})`; g.lineWidth = lw; g.beginPath(); g.moveTo(146, y + 96); g.lineTo(256, y); g.lineTo(366, y + 96); g.stroke(); }
    g.fillStyle = 'rgba(255,150,40,.8)'; for (let y = 20; y < h; y += 64) g.fillRect(6, y, 8, 34); });
  g2.encoding = T3.sRGBEncoding;
  return tkSpurMat = new T3.MeshStandardMaterial({ map: concrete, emissiveMap: g2, emissive: 0xffffff, emissiveIntensity: 1.6, roughness: .4, metalness: .15, side: T3.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
}
const TK_STENCIL = '"Saira Stencil One", Impact, sans-serif', TK_MONO = '"Share Tech Mono", monospace';
// sign atlas tiles in pixels [x, y, w, h] on a 1024 square: lap gate banner, one tile per section name, chevrons, flat swatches (cyan, sodium, paint)
const TK_BANNER = [0, 0, 1024, 200], TK_CHEV = [0, 768, 384, 128], TK_SW = [[20, 950, 8, 8], [100, 950, 8, 8], [180, 950, 8, 8]], tkSectTile = k => [(k % 2) * 512, 208 + (k >> 1) * 136, 512, 128];
function tkDrawAtlas(g, track) {
  const def = track.def; g.clearRect(0, 0, 1024, 1024); g.textBaseline = 'middle';
  g.fillStyle = '#070a0c'; g.fillRect(0, 0, 1024, 200); g.save(); g.beginPath(); g.rect(0, 0, 1024, 200); g.clip(); g.fillStyle = '#ff9a2e';
  for (const x0 of [0, 884]) for (let x = x0 - 60; x < x0 + 150; x += 56) { g.beginPath(); g.moveTo(x, 200); g.lineTo(x + 70, 0); g.lineTo(x + 98, 0); g.lineTo(x + 28, 200); g.fill(); }
  g.fillStyle = '#070a0c'; g.fillRect(140, 0, 744, 200); g.restore(); g.fillStyle = '#35e0e6'; g.fillRect(140, 0, 6, 200); g.fillRect(878, 0, 6, 200);
  g.textAlign = 'center'; g.fillStyle = '#d5e2e4'; g.font = '400 112px ' + TK_STENCIL; g.fillText(def.name, 512, 82, 700);
  g.fillStyle = '#35e0e6'; g.font = '25px ' + TK_MONO; g.fillText('LAP GATE · ' + (track.len / 1000).toFixed(2) + ' KM · FLOOD CONTROL CIRCUIT ' + (SD.trackDefs.indexOf(def) + 1), 512, 164, 700);
  g.textAlign = 'left';
  track.names.forEach((nm, k) => { const t = tkSectTile(k); g.fillStyle = '#ff9a2e'; g.fillRect(t[0] + 6, t[1] + 8, 10, 112);
    g.fillStyle = '#d5e2e4'; g.font = '400 66px ' + TK_STENCIL; g.fillText(nm[0], t[0] + 30, t[1] + 46, 470);
    g.fillStyle = '#35e0e6'; g.font = '24px ' + TK_MONO; g.fillText((nm[1] || '').toUpperCase(), t[0] + 32, t[1] + 102, 470); });
  g.fillStyle = '#ff9a2e'; for (let k = 0; k < 3; k++) { const x = 14 + k * 124, y = 768; g.beginPath(); g.moveTo(x, y + 8); g.lineTo(x + 44, y + 8); g.lineTo(x + 100, y + 64); g.lineTo(x + 44, y + 120); g.lineTo(x, y + 120); g.lineTo(x + 56, y + 64); g.fill(); }
  ['#35e0e6', '#ff9a2e', '#a9b7b9'].forEach((c, k) => { g.fillStyle = c; g.fillRect(k * 80, 920, 64, 64); });
}

function tkMakePads(track) { // def.pads rows [section, metres in, th, count, gap, th step] become track.pads [{s, th, r, len, i}]
  const out = [], { len, ds, n, R, A, names } = track;
  for (const d of track.def.pads || []) for (let k = 0; k < (d[3] || 1); k++) {
    const s = mod(names[d[0]].i * ds + d[1] + k * (d[4] || 0), len), i = Math.floor(s / ds) % n, r = 3.2, full = A[i] >= PI - .02;
    let th = d[2] + k * (d[5] || 0); th = full ? tkWrap(th) : clamp(th, -A[i] + r / R[i] + .02, A[i] - r / R[i] - .02);
    out.push({ s, th, r, len: 14, i });
  }
  return out;
}

/* build kit for the desert world: scratch vectors, instance writers ([matrix, colour index] lists) and quad writers for a sign/paint mesh.
   The night builder below predates it and keeps its own inline copies of the same helpers. */
function tkKit(track) {
  const { n, P, T, N, R, len, ds } = track;
  const b = V(), p = V(), p2 = V(), tmp = V(), sgc = V(), o = new T3.Object3D(), m4 = new T3.Matrix4(), q = [V(), V(), V(), V()], sgp = [], sgu = [];
  const push = (list, col) => { o.updateMatrix(); list.push([o.matrix.clone(), col || 0]); };
  const frm = i => { b.crossVectors(T[i], N[i]); m4.makeBasis(tmp.copy(b).negate(), N[i], T[i]); return m4; }; // right-handed basis: x = left, y = surface up, z = along. Sets b (right) too
  const local = (i, x, y, z, out) => out.copy(P[i]).addScaledVector(b, x).addScaledVector(N[i], y).addScaledVector(T[i], z); // needs frm(i) first
  const put = (list, px, basis, sx, sy, sz, col) => { o.position.copy(px); o.quaternion.setFromRotationMatrix(basis); o.scale.set(sx, sy, sz); push(list, col); };
  const beam = (list, a, c, w, h, upv, col) => { o.position.copy(a).add(c).multiplyScalar(.5); o.up.copy(upv); o.lookAt(c); o.scale.set(w, h, a.distanceTo(c)); push(list, col); }; // box from a to c
  const rod = (list, a, c, r, col, r2) => { o.position.copy(a).add(c).multiplyScalar(.5); tmp.subVectors(c, a); const l = tmp.length(); o.quaternion.setFromUnitVectors(tkYup, tmp.divideScalar(l)); o.scale.set(r, l, r2 || r); push(list, col); }; // cylinder from a to c
  const slab = (list, x, y0, y1, z, sx, sz, rotY, col) => { o.position.set(x, (y0 + y1) / 2, z); o.rotation.set(0, rotY || 0, 0); o.scale.set(sx, y1 - y0, sz); push(list, col); }; // world-axis box standing on y0
  const hring = (list, x, y, z, r, col) => { o.position.set(x, y, z); o.rotation.set(PI / 2, 0, 0); o.scale.set(r, r, r); push(list, col); };
  /* signs and surface paint: quads into one atlas-mapped, single-sided mesh. Boards face their reader; paint faces the inside of the
     pipe, so nothing shows through the wall when a closed pipe is seen from outside. */
  const suv = (t, u, v) => sgu.push((t[0] + t[2] * u) / 1024, 1 - (t[1] + t[3] * (1 - v)) / 1024);
  const sign = (c, rx, upv, w, h, t, mir) => { // flat board centred on c, read with rx to the right; mir mirrors the image
    sgc.copy(c); for (const e of [[-1, -1], [1, -1], [-1, 1], [1, -1], [1, 1], [-1, 1]]) { p.copy(sgc).addScaledVector(rx, e[0] * w / 2).addScaledVector(upv, e[1] * h / 2); sgp.push(p.x, p.y, p.z); suv(t, mir ? (1 - e[0]) / 2 : (e[0] + 1) / 2, (e[1] + 1) / 2); }
  };
  const decal = (s0, th0, lenS, wid, t, dir, lift) => { // curved decal hugging the surface: reads along dir * T, top of the image towards the ceiling (to the right at th0 = 0)
    const i = Math.floor(mod(s0, len) / ds) % n, sg = Math.sign(th0) || 1, dth = wid / R[i], nu = Math.max(2, Math.round(lenS / 3)), nv = Math.max(3, Math.round(dth * 8));
    const pt = (u, v) => { track.toWorld(s0 + (u - .5) * lenS * dir, th0 + sg * (v - .5) * dth, lift || .07, p); sgp.push(p.x, p.y, p.z); suv(t, u, v); };
    for (let a = 0; a < nu; a++) for (let c = 0; c < nv; c++) { const u0 = a / nu, u1 = (a + 1) / nu, v0 = c / nv, v1 = (c + 1) / nv;
      if (sg * dir > 0) { pt(u0, v0); pt(u0, v1); pt(u1, v0); pt(u1, v0); pt(u0, v1); pt(u1, v1); } else { pt(u0, v0); pt(u1, v0); pt(u0, v1); pt(u1, v0); pt(u1, v1); pt(u0, v1); } }
  };
  const floor = (s0, th0, lenS, wid, t) => { // decal read while driving over it: image top points along the track, image right is track right
    const i = Math.floor(mod(s0, len) / ds) % n, dth = wid / R[i], nu = Math.max(2, Math.round(dth * 8)), nv = Math.max(2, Math.round(lenS / 5));
    const pt = (u, v) => { track.toWorld(s0 + (v - .5) * lenS, th0 + (u - .5) * dth, .06, p); sgp.push(p.x, p.y, p.z); suv(t, u, v); };
    for (let a = 0; a < nu; a++) for (let c = 0; c < nv; c++) { const u0 = a / nu, u1 = (a + 1) / nu, v0 = c / nv, v1 = (c + 1) / nv; pt(u0, v0); pt(u1, v0); pt(u0, v1); pt(u1, v0); pt(u1, v1); pt(u0, v1); }
  };
  const paint = t => { for (const e of [0, 1, 2, 2, 1, 3]) { sgp.push(q[e].x, q[e].y, q[e].z); suv(t, .5, .5); } }; // flat colour from a swatch tile. q = [near low th, near high th, far low th, far high th]
  const stripe = (s0, s1, th0, th1, t, lift) => { // painted rectangle on the surface between two s and two th, cut along s so it follows the track
    const k = Math.max(1, Math.ceil(Math.abs(s1 - s0) / 6)); for (let a = 0; a < k; a++) { const sa = lerp(s0, s1, a / k), sb = lerp(s0, s1, (a + 1) / k);
      track.toWorld(sa, th0, lift || .06, q[0]); track.toWorld(sa, th1, lift || .06, q[1]); track.toWorld(sb, th0, lift || .06, q[2]); track.toWorld(sb, th1, lift || .06, q[3]); paint(t); }
  };
  const inst = (grp, g, mat, list, pal) => { const m = new T3.InstancedMesh(g, mat, list.length); list.forEach((e, i) => { m.setMatrixAt(i, e[0]); if (pal) m.setColorAt(i, pal[e[1]]); }); m.frustumCulled = false; grp.add(m); return m; };
  const signMesh = (grp, tex, mult, redraw) => { // the atlas-mapped mesh holding every sign() decal() paint() quad written so far
    if (!sgp.length) return; tex.encoding = T3.sRGBEncoding;
    const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.Float32BufferAttribute(sgp, 3)); g.setAttribute('uv', new T3.Float32BufferAttribute(sgu, 2));
    const m = new T3.Mesh(g, new T3.MeshBasicMaterial({ map: tex, color: new T3.Color(mult, mult, mult), alphaTest: .4, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); m.frustumCulled = false; grp.add(m);
    // the stencil face may not have arrived when the first track is built: redraw once it has
    if (document.fonts && document.fonts.load) Promise.all([document.fonts.load('66px ' + TK_STENCIL), document.fonts.load('24px ' + TK_MONO)]).then(() => { redraw(tex.image.getContext('2d')); tex.needsUpdate = true; }).catch(() => {});
    return m;
  };
  return { b, p, p2, tmp, o, m4, q, push, frm, local, put, beam, rod, slab, hring, sign, decal, floor, paint, stripe, inst, signMesh };
}
/* surface of one spur as a geometry: M quads round, wound to face into the channel, one material group per surface kind.
   uvOf(sp, i, th, out) maps a vertex, shade(sp, i) is its vertex colour. flip turns the normals outward: the night tunnel mesh is lit that
   way round (it is what keeps its concrete dark under the moon), and a spur has to match it. */
function tkSpurGeo(sp, M, uvOf, shade, flip) {
  const rows = sp.n + 1, cols = M + 1, pos = new Float32Array(rows * cols * 3), nor = new Float32Array(rows * cols * 3), uv = new Float32Array(rows * cols * 2), col = new Float32Array(rows * cols * 3), byKind = [], idx = [], b = V(), p = V(), u2 = new T3.Vector2();
  for (let i = 0; i < rows; i++) { const A = Math.max(sp.A[i], .001), sh = shade ? shade(sp, i) : 1; b.crossVectors(sp.T[i], sp.N[i]);
    for (let j = 0; j <= M; j++) { const th = -A + 2 * A * j / M, c = Math.cos(th), s = Math.sin(th), k = i * cols + j; sp.surf(i, th, 0, p); pos.set([p.x, p.y, p.z], k * 3);
      const ns = flip ? -1 : 1; nor.set([ns * (c * sp.N[i].x - s * b.x), ns * (c * sp.N[i].y - s * b.y), ns * (c * sp.N[i].z - s * b.z)], k * 3); uvOf(sp, i, th, u2); uv.set([u2.x, u2.y], k * 2); col.set([sh, sh, sh], k * 3); } }
  for (let i = 0; i < sp.n; i++) { if (sp.A[i] < .01 || sp.A[i + 1] < .01) continue; const l = byKind[sp.kinds[i]] || (byKind[sp.kinds[i]] = []); for (let j = 0; j < M; j++) { const a = i * cols + j, c = a + cols; l.push(a, a + 1, c, a + 1, c + 1, c); } } // a gap has no surface
  const g = new T3.BufferGeometry(); byKind.forEach((l, k) => { g.addGroup(idx.length, l.length, k); for (const v of l) idx.push(v); });
  g.setAttribute('position', new T3.BufferAttribute(pos, 3)); g.setAttribute('normal', new T3.BufferAttribute(nor, 3)); g.setAttribute('uv', new T3.BufferAttribute(uv, 2)); g.setAttribute('color', new T3.BufferAttribute(col, 3)); g.setIndex(idx); return g;
}
/* holes in the main surface: returns rowCut(sample, A, M), which flags the quads (M across, from -A to A) of one row that lie inside the bore
   of a spur near its fork or its merge. The builders leave those out, so the way into a route is a real opening and not a drive through a wall.
   On open channel the strip of wall left between a hole and the lip goes too: no lintel hanging across the mouth. */
function tkCutter(track) {
  const sp = track.spurs, o = {}, p = V(), len = track.len, fl = new Uint8Array(64); if (!sp.length) return null;
  const hit = (s, th) => {
    for (const q of sp) { const da = mod(s - q.a + len / 2, len) - len / 2, db = mod(s - q.b + len / 2, len) - len / 2, nearA = da > 0 && da < 150, nearB = !q.open && db < 0 && db > -150; if (!nearA && !nearB) continue;
      track.toWorld(s, th, 0, p); const L = q.locate(p, nearA ? Math.min(q.n, Math.round(da / q.ds)) : Math.max(0, q.n + Math.round(db / q.ds)), o), f = L.f;
      if (L.s > 1 && L.s < q.L - 1 && f.A > .01 && L.r < f.R - .3 && L.r > f.R - 7 && (f.A >= PI - .02 || Math.abs(L.th) < f.A)) return true; }
    return false; };
  return (i, A, M) => { const s = (i + .5) * track.ds; let lo = -1, hi = M;
    for (let j = 0; j < M; j++) { fl[j] = hit(s, -A + 2 * A * (j + .5) / M) ? 1 : 0; if (fl[j] && A < 2.6) { if (j < M / 2) lo = j; else hi = Math.min(hi, j); } }
    for (let j = 0; j <= lo; j++) fl[j] = 1; for (let j = hi; j < M; j++) fl[j] = 1; return fl; };
}
// true if world point p is inside the bore of any spur, or within m of it: scenery of the main track stays out of there
function tkSpurNear(track) {
  const c = V(); return (p, m) => { for (const sp of track.spurs) for (let j = 0; j <= sp.n; j += 2) { const r = sp.R[j] + m; if (c.copy(sp.P[j]).addScaledVector(sp.N[j], sp.R[j]).distanceToSquared(p) < r * r) return true; } return false; };
}

/* ================= alternate routes: surface, rails, signs, baffles, pads =================
   One builder for both worlds. Night: the spur, its rails and its signs glow alarm red. Desert: hazard yellow paint, nothing glows.
   Every fork gets two boards on the lip before it, three arrows and two gate lines painted on the main surface, and a post at each edge of
   the mouth (the posts are what a car clips when it misses). o: night, mats (one per surface kind), uv(sp, i, th, out), shade(sp, i),
   and for the desert bank (sand material), skin (outer skin material per surface kind, for hulls and pipes) and scrap (material of the junk under a gap) */
const TKR_ARROW = [672, 0, 160, 256], TKR_HAZ = [864, 0, 160, 128], TKR_WARN = [880, 160, 8, 8], TKR_PAD = [672, 272, 160, 232], tkrBoard = k => [0, k * 136, 640, 128];
function tkDrawRoutes(g, track, night) {
  const warn = night ? '#ff4a36' : '#e9b21e', ink = night ? '#d5e2e4' : '#1b1917', bg = night ? '#070a0c' : '#e2ad22', sub = night ? '#ff9a2e' : '#1b1917';
  g.clearRect(0, 0, 1024, 512); g.textBaseline = 'middle'; g.textAlign = 'left'; g.lineJoin = 'miter'; g.lineCap = 'butt';
  track.spurs.forEach((sp, k) => { const t = tkrBoard(k), d = sp.tha < 0 ? -1 : 1, ax = d < 0 ? 70 : 570, tx = d < 0 ? 138 : 26, y = t[1];
    g.fillStyle = bg; g.fillRect(0, y, 640, 128); g.fillStyle = night ? warn : ink; g.fillRect(0, y, 640, 8); g.fillRect(0, y + 120, 640, 8);
    g.beginPath(); g.moveTo(ax + d * 48, y + 64); g.lineTo(ax - d * 4, y + 20); g.lineTo(ax - d * 4, y + 46); g.lineTo(ax - d * 48, y + 46); g.lineTo(ax - d * 48, y + 82); g.lineTo(ax - d * 4, y + 82); g.lineTo(ax - d * 4, y + 108); g.fill(); // arrow towards the mouth
    g.fillStyle = ink; g.font = '400 58px ' + TK_STENCIL; g.fillText(sp.name, tx, y + 50, 474); g.fillStyle = sub; g.font = '23px ' + TK_MONO; g.fillText((sp.def.note || '').toUpperCase(), tx + 2, y + 100, 474); });
  g.strokeStyle = warn; g.lineWidth = 30; for (const y of [128, 240]) { g.beginPath(); g.moveTo(694, y); g.lineTo(752, y - 96); g.lineTo(810, y); g.stroke(); } // surface arrow: two chevrons, pointing along the track
  g.save(); g.beginPath(); g.rect(864, 0, 160, 128); g.clip(); g.fillStyle = night ? '#1a0707' : '#1b1917'; g.fillRect(864, 0, 160, 128); g.fillStyle = warn;
  for (let x = 736; x < 1024; x += 64) { g.beginPath(); g.moveTo(x, 128); g.lineTo(x + 128, 0); g.lineTo(x + 160, 0); g.lineTo(x + 32, 128); g.fill(); } g.restore(); // hazard stripes
  g.fillStyle = warn; g.fillRect(868, 148, 32, 32);
  g.strokeStyle = night ? '#ff9a2e' : '#e9b21e'; g.lineWidth = 20; for (const y of [352, 426, 500]) { g.beginPath(); g.moveTo(696, y); g.lineTo(752, y - 60); g.lineTo(808, y); g.stroke(); } // painted pad
}
function tkRoutes(track, grp, o) {
  if (!track.spurs.length) return;
  const { n, P, T, N, R, A, len, ds } = track, night = o.night, tf = track.mk(), lo = {}, rp = [], ru = [], rl = [], pp = [], pu = [], bk = [], bku = [], bkc = [], dark = [], lit = [], scrap = [], u2 = new T3.Vector2();
  const qa = V(), qb = V(), qc = V(), qd = V(), p = V(), p2 = V(), b = V(), nr = V(), lt = V(), m4 = new T3.Matrix4(), ob = new T3.Object3D();
  const ruv = (t, u, v) => ru.push((t[0] + t[2] * u) / 1024, 1 - (t[1] + t[3] * (1 - v)) / 512);
  const quad = (a, c, d, e, t, u0, u1, v0, v1) => { for (const [v, uu, vv] of [[a, u0, v0], [c, u1, v0], [d, u0, v1], [c, u1, v0], [e, u1, v1], [d, u0, v1]]) { rp.push(v.x, v.y, v.z); ruv(t, uu, vv); } }; // a c / d e: faces the side that sees a to c running left to right with d above
  const dec = (sh, u, th, lenS, wid, t, lift) => { // decal on the surface of a sheet (main track or spur), image top along the track
    const dth = wid / sh.at(u, tf).R, ku = Math.max(1, Math.ceil(lenS / 4)), kv = 3, h = lift || .09;
    for (let a = 0; a < ku; a++) for (let c = 0; c < kv; c++) { const s0 = u + (a / ku - .5) * lenS, s1 = u + ((a + 1) / ku - .5) * lenS, t0 = th + (c / kv - .5) * dth, t1 = th + ((c + 1) / kv - .5) * dth;
      sh.toWorld(s0, t0, h, qa); sh.toWorld(s0, t1, h, qb); sh.toWorld(s1, t0, h, qc); sh.toWorld(s1, t1, h, qd); quad(qa, qb, qc, qd, t, c / kv, (c + 1) / kv, a / ku, (a + 1) / ku); } };
  const box = (list, pos, basis, sx, sy, sz) => { ob.position.copy(pos); if (basis) ob.quaternion.setFromRotationMatrix(basis); else ob.quaternion.set(0, 0, 0, 1); ob.scale.set(sx, sy, sz); ob.updateMatrix(); list.push(ob.matrix.clone()); };
  const frame = (f, th) => { const c = Math.cos(th), s = Math.sin(th); nr.copy(f.n).multiplyScalar(c).addScaledVector(f.b, -s); lt.copy(f.n).multiplyScalar(s).addScaledVector(f.b, c); return m4.makeBasis(p2.copy(lt).negate(), nr, f.t); }; // x = left, y = off the surface, z = along
  const onMain = (q, s) => { const M = track.locate(q, Math.floor(mod(s, len) / ds), lo); return Math.abs(M.r - M.f.R) < 1.6 && Math.abs(M.th) < M.f.A + .05; }; // still lying in the main surface: no rail, no bank there
  track.spurs.forEach((sp, k) => {
    const mesh = new T3.Mesh(tkSpurGeo(sp, 24, o.uv, o.shade, night), o.mats); mesh.frustumCulled = false; grp.add(mesh);
    for (let i = 0; i < sp.n; i++) { // lips: glowing rails at night, banks of sand down to the lake bed by day
      const A0 = sp.A[i], A1 = sp.A[i + 1]; if (A0 > (night ? 3 : 1.45) || A1 > (night ? 3 : 1.45) || A0 < .01 || A1 < .01) continue;
      for (const sg of [-1, 1]) { sp.surf(i, sg * A0, 0, qa); sp.surf(i + 1, sg * A1, 0, qc); if (onMain(qa, sp.sOf(i * sp.ds)) || onMain(qc, sp.sOf(i * sp.ds))) continue;
        if (night) { sp.surf(i, sg * A0, .5, qb); sp.surf(i + 1, sg * A1, .5, qd); for (const v of [qa, qc, qb, qb, qc, qd]) rl.push(v.x, v.y, v.z); }
        else { const toe = (lp, j, out) => { b.crossVectors(sp.T[j], sp.N[j]); b.y = 0; b.normalize(); out.copy(lp).addScaledVector(b, sg * (Math.max(0, lp.y - track.water) * 2.4 + .6)); out.y = track.water - .05; }; toe(qa, i, qb); toe(qc, i + 1, qd);
          for (const v of sg > 0 ? [qa, qb, qc, qc, qb, qd] : [qa, qc, qb, qc, qd, qb]) { bk.push(v.x, v.y, v.z); bku.push(v.x / 14, v.z / 14); bkc.push(1, 1, 1); } } } }
    if (o.skin) { const M = 20, byKind = {}; // outer skin a hand's width outside every enclosed stretch, so a hull or a pipe takes the sun from outside
      for (let i = 0; i < sp.n; i++) { const mat = o.skin[sp.kinds[i]]; if (!mat || sp.A[i] < 1.2 || sp.A[i + 1] < 1.2) continue; const l = byKind[sp.kinds[i]] || (byKind[sp.kinds[i]] = { pos: [], nor: [], uv: [], mat });
        const vert = (r, j) => { const A = sp.A[r], th = -A + 2 * A * j / M, c = Math.cos(th), sn = Math.sin(th); b.crossVectors(sp.T[r], sp.N[r]); sp.surf(r, th, -.3, p); l.pos.push(p.x, p.y, p.z); l.nor.push(sn * b.x - c * sp.N[r].x, sn * b.y - c * sp.N[r].y, sn * b.z - c * sp.N[r].z); o.uv(sp, r, th, u2); l.uv.push(u2.x, u2.y); };
        for (let j = 0; j < M; j++) { vert(i, j); vert(i + 1, j); vert(i, j + 1); vert(i, j + 1); vert(i + 1, j); vert(i + 1, j + 1); } }
      for (const kk in byKind) { const l = byKind[kk], g = new T3.BufferGeometry(); g.setAttribute('position', new T3.Float32BufferAttribute(l.pos, 3)); g.setAttribute('normal', new T3.Float32BufferAttribute(l.nor, 3)); g.setAttribute('uv', new T3.Float32BufferAttribute(l.uv, 2)); const m = new T3.Mesh(g, l.mat); m.frustumCulled = false; grp.add(m); } }
    // the approach, on the main surface
    const f0 = track.at(sp.a, track.mk()), sg = sp.tha < 0 ? -1 : 1, wid = Math.min(7, 2 * sp.ma * f0.R * .62);
    for (let j = 0; j < 3; j++) dec(track, sp.a - 150 + 45 * j, sp.tha, 16, wid, TKR_ARROW);
    for (const e of [-1, 1]) { const th = sp.tha + e * (sp.ma + .8 / f0.R); dec(track, sp.a - 32, sp.tha + e * sp.ma, 64, .7, TKR_WARN); if (Math.abs(th) > f0.A) continue;
      frame(f0, th); box(dark, track.toWorld(sp.a, th, 1.7, p), m4, .55, 3.4, .55); box(lit, track.toWorld(sp.a, th, 3.75, p), m4, .9, .7, .9); }
    for (const back of [200, 75]) { const i = Math.floor(mod(sp.a - back, len) / ds) % n; if (A[i] > 2.2) continue; b.crossVectors(T[i], N[i]);
      track.surf(i, sg * A[i], 0, p); p2.copy(p).addScaledVector(N[i], 2.6); m4.makeBasis(qa.copy(b).negate(), N[i], T[i]); box(dark, p2, m4, .4, 5.2, .4);
      p2.copy(p).addScaledVector(N[i], 5.4).addScaledVector(b, -sg * 3.2); box(dark, qb.copy(p2).addScaledVector(T[i], .16), m4, 11.6, 2.6, .2);
      qa.copy(p2).addScaledVector(b, -5.5).addScaledVector(N[i], -1.1); qb.copy(qa).addScaledVector(b, 11); qc.copy(qa).addScaledVector(N[i], 2.2); qd.copy(qb).addScaledVector(N[i], 2.2); quad(qa, qb, qc, qd, tkrBoard(k), 0, 1, 0, 1); }
    for (const bl of sp.blocks) for (let j = 0; j < 8; j++) { const a0 = bl.th - bl.w + 2 * bl.w * j / 8, a1 = a0 + bl.w / 4; // baffle: a striped plate standing 3.2 m off the wall
      sp.toWorld(bl.u, a0, 0, qa); sp.toWorld(bl.u, a1, 0, qb); sp.toWorld(bl.u, a0, 3.2, qc); sp.toWorld(bl.u, a1, 3.2, qd); quad(qa, qb, qc, qd, TKR_HAZ, j / 8, (j + 1) / 8, 0, 1); quad(qb, qa, qd, qc, TKR_HAZ, (j + 1) / 8, j / 8, 0, 1); }
    for (const g of sp.def.gaps || []) for (const u of [g[0] - 3, g[1] + 3]) { const f = sp.at(u, tf), w = 2 * f.A * f.R; dec(sp, u, 0, 3.4, w * .96, TKR_HAZ); // the edges of a gap: hazard paint and a marker on each lip
      for (const e of [-1, 1]) { frame(f, e * f.A); box(lit, sp.toWorld(u, e * f.A, 1, p), m4, .7, 2, .7); } }
    if (!night) for (const g of sp.def.gaps || []) for (let j = 0; j < 3; j++) { const f = sp.at(lerp(g[0] + 7, g[1] - 7, j / 2), tf); frame(f, 0); p.copy(f.p).addScaledVector(lt, (j - 1) * 2.5); p.y = track.water + 1.3; box(scrap, p, m4, 12.2, 2.6, 2.5); } // scrap containers lying across the gap, under the flight path
    for (const pd of sp.pads) { const r = sp.at(pd.u, tf).R; if (!night) { dec(sp, pd.u, pd.th, pd.len, pd.r * 2, TKR_PAD); continue; }
      const pt = (u, v) => { sp.toWorld(pd.u + (u - .5) * pd.len, pd.th + (v - .5) * 2 * pd.r / r, .08, p); pp.push(p.x, p.y, p.z); pu.push(v, u * 2); };
      for (let a = 0; a < 5; a++) for (let c = 0; c < 4; c++) { const u0 = a / 5, u1 = (a + 1) / 5, v0 = c / 4, v1 = (c + 1) / 4; pt(u0, v0); pt(u0, v1); pt(u1, v0); pt(u1, v0); pt(u0, v1); pt(u1, v1); } }
    if (night) for (let i = 10; i < sp.n; i += 20) { const q = sp.P[i]; if (sp.N[i].y < .85 || q.y < -62) continue; let ok = true; // pylons down to the water wherever nothing of the main track is in the way
      for (let j = 0; j < n && ok; j += 2) if (Math.hypot(P[j].x - q.x, P[j].z - q.z) < R[j] + 5) ok = false;
      if (ok) box(dark, p.set(q.x, (q.y - .4 - 69.5) / 2, q.z), null, 2.6, q.y - .4 + 69.5, 2.6); }
  });
  const flat = (arr, uvs, mat, order) => { if (!arr.length) return; const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.Float32BufferAttribute(arr, 3)); if (uvs) g.setAttribute('uv', new T3.Float32BufferAttribute(uvs, 2)); const m = new T3.Mesh(g, mat); m.frustumCulled = false; if (order) m.renderOrder = order; grp.add(m); return g; };
  const inst = (list, mat) => { if (!list.length) return; const m = new T3.InstancedMesh(tkBox, mat, list.length); list.forEach((e, i) => m.setMatrixAt(i, e)); m.frustumCulled = false; grp.add(m); };
  const tex = canvasTex(1024, 512, g => tkDrawRoutes(g, track, night)); tex.encoding = T3.sRGBEncoding;
  flat(rp, ru, new T3.MeshBasicMaterial({ map: tex, color: night ? new T3.Color(1.9, 1.9, 1.9) : new T3.Color(1, 1, 1), alphaTest: .4, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  if (document.fonts && document.fonts.load) Promise.all([document.fonts.load('58px ' + TK_STENCIL), document.fonts.load('23px ' + TK_MONO)]).then(() => { tkDrawRoutes(tex.image.getContext('2d'), track, night); tex.needsUpdate = true; }).catch(() => {});
  flat(rl, null, new T3.MeshBasicMaterial({ color: new T3.Color(1.15, .17, .11), side: T3.DoubleSide })); flat(pp, pu, tkPadMat, 2);
  const bg = flat(bk, bku, o.bank); if (bg) { bg.setAttribute('color', new T3.Float32BufferAttribute(bkc, 3)); bg.computeVertexNormals(); }
  inst(dark, night ? tkDark : new T3.MeshLambertMaterial({ color: 0x24262a })); inst(lit, night ? tkBeacon : new T3.MeshLambertMaterial({ color: 0xc98a12 })); if (o.scrap) inst(scrap, o.scrap);
}
function buildWorld(track) { return track.def.world === 'london' ? lnWorld(track) : track.def.world === 'desert' ? tkDesert(track) : tkNight(track); }

function tkNight(track) {
  const grp = new T3.Group(), def = track.def, theme = def.theme || SD.trackDefs[0].theme;
  const { n, P, T, N, K, R, A, len, ds, sect, names } = track, M = 36, rows = n + 1, cols = M + 1;
  const pos = new Float32Array(rows * cols * 3), nor = new Float32Array(rows * cols * 3), uv = new Float32Array(rows * cols * 2), idx = new Uint32Array(n * M * 6);
  const vT = Math.round(len / 40), b = V(), p = V(), p2 = V(), tmp = V();
  for (let r = 0; r < rows; r++) {
    const i = r % n; b.crossVectors(T[i], N[i]);
    for (let j = 0; j <= M; j++) {
      const th = -A[i] + 2 * A[i] * j / M, c = Math.cos(th), s = Math.sin(th), o = r * cols + j;
      track.surf(i, th, 0, p); pos.set([p.x, p.y, p.z], o * 3);
      nor.set([c * N[i].x - s * b.x, c * N[i].y - s * b.y, c * N[i].z - s * b.z], o * 3);
      uv.set([th / (2 * PI) * 6, r / n * vT], o * 2);
    }
  }
  const cut = tkCutter(track); let nq = 0;
  for (let r = 0; r < n; r++) { const fl = cut && cut(r, A[r], M); for (let j = 0; j < M; j++) { if (fl && fl[j]) continue; const a = r * cols + j, c = a + cols; idx.set([a, c, a + 1, a + 1, c, c + 1], nq); nq += 6; } }
  const geo = new T3.BufferGeometry();
  geo.setAttribute('position', new T3.BufferAttribute(pos, 3)); geo.setAttribute('normal', new T3.BufferAttribute(nor, 3)); geo.setAttribute('uv', new T3.BufferAttribute(uv, 2)); geo.setIndex(new T3.BufferAttribute(idx.subarray(0, nq), 1));
  grp.add(new T3.Mesh(geo, new T3.MeshStandardMaterial({ map: concrete, emissiveMap: glow, emissive: 0xffffff, emissiveIntensity: 1.5, roughness: .4, metalness: .15, side: T3.DoubleSide })));
  tkRoutes(track, grp, { night: true, mats: [tkNightSpur()], uv: (sp, i, th, out) => out.set(th / (2 * PI) * 6, i * sp.ds / 40) }); // alternate routes: same wet concrete, their own warning glow
  const closed = i => A[mod(i, n)] > 3.1, open = i => A[mod(i, n)] < 2.6;

  /* ---- lip rails on open channel: cyan on the left, sodium on the right ---- */
  const rp = [], rc = [], q = [V(), V(), V(), V()], cols2 = [[.35, 2.6, 2.8], [3, 1.5, .3]];
  const vq = col => { for (const k of [0, 2, 1, 1, 2, 3]) { rp.push(q[k].x, q[k].y, q[k].z); rc.push(col[0], col[1], col[2]); } };
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    if (A[i] <= 3 && A[j] <= 3) for (let sd = 0; sd < 2; sd++) {
      const sg = sd ? 1 : -1; track.surf(i, sg * A[i], 0, q[0]); track.surf(i, sg * A[i], .9, q[1]); track.surf(j, sg * A[j], 0, q[2]); track.surf(j, sg * A[j], .9, q[3]); vq(cols2[sd]);
    }
  }
  const rg = new T3.BufferGeometry(); rg.setAttribute('position', new T3.Float32BufferAttribute(rp, 3)); rg.setAttribute('color', new T3.Float32BufferAttribute(rc, 3));
  grp.add(new T3.Mesh(rg, new T3.MeshBasicMaterial({ vertexColors: true, side: T3.DoubleSide })));

  /* ---- instanced dressing: lists of [matrix, colour index] ---- */
  const o = new T3.Object3D(), m4 = new T3.Matrix4(), dk = [], hot = [], cy = [], rings = [], collars = [], bcn = [], lamps = [];
  const push = (list, col) => { o.updateMatrix(); list.push([o.matrix.clone(), col || 0]); };
  const frm = i => { b.crossVectors(T[i], N[i]); m4.makeBasis(tmp.copy(b).negate(), N[i], T[i]); return m4; }; // right-handed basis: x = left, y = surface up, z = along. Sets b (right) too
  const local = (i, x, y, z, out) => out.copy(P[i]).addScaledVector(b, x).addScaledVector(N[i], y).addScaledVector(T[i], z); // needs frm(i) first
  const put = (list, px, basis, sx, sy, sz, col) => { o.position.copy(px); o.quaternion.setFromRotationMatrix(basis); o.scale.set(sx, sy, sz); push(list, col); };
  const beam = (list, a, c, w, h, upv, col) => { o.position.copy(a).add(c).multiplyScalar(.5); o.up.copy(upv); o.lookAt(c); o.scale.set(w, h, a.distanceTo(c)); push(list, col); }; // box from a to c
  const rod = (a, c, r) => { o.position.copy(a).add(c).multiplyScalar(.5); tmp.subVectors(c, a); const l = tmp.length(); o.quaternion.setFromUnitVectors(tkYup, tmp.divideScalar(l)); o.scale.set(r, l, r); push(cy); }; // cylinder from a to c
  const slab = (list, x, y0, y1, z, sx, sz, rotY, col) => { o.position.set(x, (y0 + y1) / 2, z); o.rotation.set(0, rotY || 0, 0); o.scale.set(sx, y1 - y0, sz); push(list, col); }; // world-axis box standing on y0
  const hring = (x, y, z, r, col) => { o.position.set(x, y, z); o.rotation.set(PI / 2, 0, 0); o.scale.set(r, r, r); push(rings, col); };

  /* ---- signs and surface paint: quads into one atlas-mapped, single-sided mesh. Boards face their reader; paint faces the inside of the
     pipe, so nothing shows through the wall when a closed pipe is seen from outside. ---- */
  const sgp = [], sgu = [], ux = V(), sc = V(), sgc = V();
  const suv = (t, u, v) => sgu.push((t[0] + t[2] * u) / 1024, 1 - (t[1] + t[3] * (1 - v)) / 1024);
  const sign = (c, rx, upv, w, h, t, mir) => { // flat board centred on c, read with rx to the right; mir mirrors the image
    sgc.copy(c); for (const e of [[-1, -1], [1, -1], [-1, 1], [1, -1], [1, 1], [-1, 1]]) { p.copy(sgc).addScaledVector(rx, e[0] * w / 2).addScaledVector(upv, e[1] * h / 2); sgp.push(p.x, p.y, p.z); suv(t, mir ? (1 - e[0]) / 2 : (e[0] + 1) / 2, (e[1] + 1) / 2); }
  };
  const decal = (s0, th0, lenS, wid, t, dir) => { // curved decal hugging the surface: reads along dir * T, top of the image towards the ceiling
    const nu = Math.max(2, Math.round(lenS / 3)), nv = 3, i = Math.floor(mod(s0, len) / ds) % n, sg = Math.sign(th0) || 1, dth = wid / R[i];
    const pt = (u, v) => { track.toWorld(s0 + (u - .5) * lenS * dir, th0 + sg * (v - .5) * dth, .07, p); sgp.push(p.x, p.y, p.z); suv(t, u, v); };
    for (let a = 0; a < nu; a++) for (let c = 0; c < nv; c++) { const u0 = a / nu, u1 = (a + 1) / nu, v0 = c / nv, v1 = (c + 1) / nv;
      if (sg * dir > 0) { pt(u0, v0); pt(u0, v1); pt(u1, v0); pt(u1, v0); pt(u0, v1); pt(u1, v1); } else { pt(u0, v0); pt(u1, v0); pt(u0, v1); pt(u1, v0); pt(u1, v1); pt(u0, v1); } }
  };
  const paint = k => { for (const e of [0, 1, 2, 2, 1, 3]) { sgp.push(q[e].x, q[e].y, q[e].z); suv(TK_SW[k], .5, .5); } }; // q = [near low th, near high th, far low th, far high th]
  // closed pipe carries the two rail colours on as dashed guide lines at mid wall; on spiral sections they corkscrew
  const spin = i => def.spiral && sect[i] === def.spiral[0] ? mod(i - names[sect[i]].i, n) * ds * 2 * PI / def.spiral[1] : 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n; if (!closed(i) || !closed(j)) continue;
    const s0 = spin(i), s1 = s0 + (spin(j) > s0 ? spin(j) - s0 : 0), w = (s0 ? .3 : .16) / R[i]; if (!(s0 ? i % 8 < 6 : i % 6 < 3)) continue;
    for (const sg of [-1, 1]) { const a0 = sg * PI / 2 + s0, a1 = sg * PI / 2 + s1; track.surf(i, a0 - w, .05, q[0]); track.surf(i, a0 + w, .05, q[1]); track.surf(j, a1 - w, .05, q[2]); track.surf(j, a1 + w, .05, q[3]); paint(sg < 0 ? 0 : 1); }
  }
  for (let r = 0; r < 2; r++) for (let c = 0; c < 14; c++) if ((r + c) % 2 === 0) { // start line
    const a0 = -A[0] + 2 * A[0] * c / 14, a1 = a0 + 2 * A[0] / 14, s0 = (r - 1) * 1.6;
    track.toWorld(s0, a0, .06, q[0]); track.toWorld(s0, a1, .06, q[1]); track.toWorld(s0 + 1.6, a0, .06, q[2]); track.toWorld(s0 + 1.6, a1, .06, q[3]); paint(2);
  }
  const lipH = i => R[i] * (1 - Math.cos(A[i])), lipX = i => R[i] * Math.sin(A[i]);
  // a frame over the channel standing on both lips: returns the beam height above the channel floor
  const bridge = (i, rise, leg, z) => {
    frm(i); const h = lipH(i) + rise, x = lipX(i) + leg * .5 + .3;
    for (const sg of [-1, 1]) { local(i, sg * x, lipH(i) - 2, z, p); local(i, sg * x, h, z, p2); beam(dk, p, p2, leg, leg, T[i]); }
    local(i, -x - leg / 2, h, z, p); local(i, x + leg / 2, h, z, p2); beam(dk, p, p2, leg, leg, N[i]); return h;
  };

  for (let i = 0; i < n; i++) {
    frm(i);
    if (i % 16 === 0 && closed(i)) put(rings, p.copy(P[i]).addScaledVector(N[i], R[i]), m4, R[i] - .12, R[i] - .12, 1, (i / 16) % 3 ? 0 : 1);
    if (i % 16 === 8 && A[i] < 2.2) for (const sg of [-1, 1]) { // lamp posts on the lips
      track.surf(i, sg * A[i], 0, p); put(dk, p2.copy(p).addScaledVector(N[i], 4), m4, .4, 8, .4);
      put(hot, p2.copy(p).addScaledVector(N[i], 8).addScaledVector(b, -sg * 1.4), m4, 3.2, .3, .7, sg < 0 ? 0 : 1);
    }
    if (i % 20 === 0 && N[i].y > .85 && P[i].y > -62) { // pylons down to the water, or down to the top of a closed pipe passing underneath
      let base = -69.5, ok = true;
      for (let j = 0; j < n; j += 2) { const d = mod(j - i + n / 2, n) - n / 2, hd = Math.hypot(P[j].x - P[i].x, P[j].z - P[i].z); if (Math.abs(d) < 40 || P[j].y > P[i].y - 8 || hd > R[j] + 3) continue; if (closed(j) && hd < R[j] * .5) base = Math.max(base, P[j].y + 2 * R[j] + .3); else ok = false; }
      if (ok) { const w = base > -69 ? 3 : 5, h = P[i].y - .5 - (w / 2 + .6) * Math.abs(b.y) / N[i].y - base; slab(dk, P[i].x, base, base + h, P[i].z, w, w); } // a banked floor dips to one side: keep the cap under it
    }
    // closed pipe, outside: inspection catwalk along the crown and two service pipes on the shoulders
    if (i % 4 === 0 && closed(i) && closed(i + 1) && closed(i + 2) && closed(i + 3) && closed(i + 4)) {
      const j = (i + 4) % n;
      track.surf(i, PI, -.5, p); track.surf(j, PI, -.5, p2); beam(dk, p, p2, 2.4, .16, N[i]);
      for (const sg of [-1, 1]) {
        track.surf(i, PI, -1.55, p).addScaledVector(b, sg * 1.15); track.surf(j, PI, -1.55, p2).addScaledVector(tmp.crossVectors(T[j], N[j]), sg * 1.15); beam(dk, p, p2, .08, .08, N[i]);
        put(dk, p.addScaledVector(N[i], -.52), m4, .08, 1.05, .08);
        track.surf(i, sg * 2.2, -.75, p); track.surf(j, sg * 2.2, -.75, p2); rod(p, p2, sg < 0 ? .5 : .34);
      }
      if (i % 16 === 0) { track.surf(i, PI, -2.1, p).addScaledVector(b, 1.15); put(hot, p, m4, .5, .28, .5, 1); put(dk, p.addScaledVector(N[i], -.4), m4, .08, .7, .08); }
    }
  }

  /* ---- portal collars where the pipe closes or opens ---- */
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n; if (closed(i) === closed(j)) continue;
    const k = closed(i) ? i : j, entering = k === j, rr = R[k] + 1.3; frm(k); p.copy(P[k]).addScaledVector(N[k], R[k]);
    put(collars, p, m4, rr, rr, 12);
    for (const dz of [-1.25, 1.25]) put(rings, p2.copy(p).addScaledVector(T[k], dz), m4, rr, rr, 1, 2);
    for (let a = 0; a < 8; a++) { const an = a * PI / 4 + PI / 8; p2.copy(p).addScaledVector(b, Math.sin(an) * (rr + 1.1)).addScaledVector(N[k], Math.cos(an) * (rr + 1.1)); o.position.copy(p2); o.quaternion.setFromRotationMatrix(m4); o.rotateZ(an); o.scale.set(1.1, 1.7, 3.4); push(dk); }
    if (entering) { // name board over the mouth, facing traffic
      const sk = sect[(k + 10) % n]; p2.copy(p).addScaledVector(N[k], rr + 3.3).addScaledVector(T[k], -1.2);
      put(dk, p2, m4, 13, 3.6, .5); p2.addScaledVector(T[k], -.3); sign(p2, b, N[k], 12, 3, tkSectTile(sk));
      for (const sg of [-1, 1]) put(hot, sc.copy(p2).addScaledVector(b, sg * 6.9), m4, .3, 3.6, .3, sg < 0 ? 0 : 1);
    }
  }

  /* ---- lap gate at the start line ---- */
  {
    const gh = bridge(0, 10.5, 1.3, 0), gx = lipX(0) + .95; frm(0);
    local(0, -gx - .65, gh - 5.4, 0, p); local(0, gx + .65, gh - 5.4, 0, p2); beam(dk, p, p2, .6, .6, N[0]);
    for (let k = -4; k <= 4; k++) { local(0, k * gx / 4.5, gh - 5.4, 0, p); local(0, (k + (k % 2 ? 1 : -1) * .5) * gx / 4.5, gh, 0, p2); beam(dk, p, p2, .25, .25, T[0]); }
    local(0, 0, gh - 2.75, 0, p); put(dk, p, m4, gx * 2 - 2.4, 4.9, .8);
    for (const sg of [-1, 1]) { // banner on both faces so it reads from either direction
      local(0, 0, gh - 2.75, sg * .46, p); sign(p, ux.copy(b).multiplyScalar(-sg), N[0], 24, 24 * 200 / 1024, TK_BANNER);
      for (const s2 of [-1, 1]) { local(0, s2 * (gx + .65), gh - 4.6, sg * .7, p); put(hot, p, m4, .22, 9.5, .12, s2 < 0 ? 0 : 1); }
    }
    for (let k = -2; k <= 2; k++) { local(0, k * 3.4, gh - 6.3, -.2, p); put(lamps, p, m4, 1.5, 1.1, .5); local(0, k * 3.4, gh - 5.75, -.2, p); put(dk, p, m4, 1.9, .2, .9); }
  }

  /* ---- section names: a board over open channel, a wall stencil in closed pipe ---- */
  names.forEach((nm, k) => {
    const i = nm.i; if (!k || i === undefined) return;
    if (open(i)) { const h = bridge(i, 6.5, .6, 0), w = Math.min(15, lipX(i) * 2 - 1.5); local(i, 0, h - 2.2, 0, p); put(dk, p, m4, w + .8, 4.2, .4); local(i, 0, h - 2.2, -.28, p); sign(p, b, N[i], w, w / 4, tkSectTile(k)); }
    else for (const sg of [-1, 1]) decal(i * ds + 30, sg * 1.25, 26, 6.5, tkSectTile(k), -sg);
  });

  /* ---- direction chevrons on the outside of every bend ---- */
  for (let i = 4; i < n; i += 8) {
    frm(i); const kb = K[i].dot(b); if (Math.abs(kb) < 1 / 320) continue; const sg = kb > 0 ? -1 : 1; // sg = outer side
    if (A[i] < 1.9) { track.surf(i, sg * A[i], 0, p).addScaledVector(N[i], 2.3).addScaledVector(b, sg * .9); put(dk, p, m4, 5.6, 2.3, .25); put(dk, p2.copy(p).addScaledVector(N[i], -1.5), m4, .3, 1.4, .3); sign(p.addScaledVector(T[i], -.16), b, N[i], 5.2, 1.75, TK_CHEV, sg > 0); }
    else decal(i * ds, sg * Math.min(1.75, A[i] - .35), 7.5, 2.5, TK_CHEV, 1);
  }

  /* ---- speed pads ---- */
  track.pads = tkMakePads(track);
  { const pp = [], pu = [], nu = 5, nv = 4;
    const pt = (pd, u, v) => { track.toWorld(pd.s + (u - .5) * pd.len, pd.th + (v - .5) * 2 * pd.r / R[pd.i], .08, p); pp.push(p.x, p.y, p.z); pu.push(v, u * 2); };
    for (const pd of track.pads) for (let a = 0; a < nu; a++) for (let c = 0; c < nv; c++) { const u0 = a / nu, u1 = (a + 1) / nu, v0 = c / nv, v1 = (c + 1) / nv; pt(pd, u0, v0); pt(pd, u0, v1); pt(pd, u1, v0); pt(pd, u1, v0); pt(pd, u0, v1); pt(pd, u1, v1); }
    if (pp.length) { const pg = new T3.BufferGeometry(); pg.setAttribute('position', new T3.Float32BufferAttribute(pp, 3)); pg.setAttribute('uv', new T3.Float32BufferAttribute(pu, 2)); const pm = new T3.Mesh(pg, tkPadMat); pm.frustumCulled = false; pm.renderOrder = 2; grp.add(pm); }
  }

  /* ---- landmarks: this circuit's own tower, then whatever the theme lists. All far outside the clear zone. ---- */
  const Y0 = -70;
  if (def.tower) { // drop shaft the helix winds around, with a strut out to every pylon position
    const [tx, tz, tr, top] = def.tower; rod(p.set(tx, Y0, tz), p2.set(tx, top, tz), tr); rod(p.set(tx, top, tz), p2.set(tx, top + 9, tz), tr + 5);
    for (let k = 0; k < 4; k++) hring(tx, top - 14 - k * 38, tz, tr + .5, k ? 1 : 2);
    for (let k = 0; k < 6; k++) { const a = k * PI / 3; slab(bcn, tx + Math.cos(a) * (tr + 4), top + 9, top + 11.5, tz + Math.sin(a) * (tr + 4), 2.5, 2.5); }
    for (let i = 0; i < n; i += 28) { const dx = P[i].x - tx, dz = P[i].z - tz, d = Math.hypot(dx, dz); if (!closed(i) || d > tr * 4 || d < tr + R[i]) continue;
      p.set(tx + dx / d * (tr - 1), P[i].y + R[i], tz + dz / d * (tr - 1)); p2.set(P[i].x - dx / d * (R[i] - 1), P[i].y + R[i], P[i].z - dz / d * (R[i] - 1)); beam(dk, p, p2, 2.2, 3, tkYup); }
  }
  for (const m of theme.marks || []) {
    const kind = m[0], x = m[1], z = m[2];
    if (kind === 'stacks') for (let k = 0; k < 3; k++) { // pump station chimneys
      const px = x + k * 78 * Math.cos(m[3]), pz = z + k * 78 * Math.sin(m[3]), h = 270 - k * 38, r = 14 - k * 1.5;
      rod(p.set(px, Y0, pz), p2.set(px, Y0 + h, pz), r); hring(px, Y0 + h * .7, pz, r + .4, 1); hring(px, Y0 + h - 4, pz, r + .4, 2); slab(bcn, px, Y0 + h, Y0 + h + 5, pz, 5, 5);
    } else if (kind === 'gates') for (let k = -3; k <= 3; k++) { // tide barrier: piers with lit gates between them
      const c = Math.cos(m[3]), s = Math.sin(m[3]), px = x + k * 120 * c, pz = z + k * 120 * s;
      slab(dk, px, Y0, Y0 + 120 + (k % 2 ? 0 : 22), pz, 34, 74, -m[3]); for (const e of [-38, 38]) slab(hot, px - e * s, Y0 + 96, Y0 + 99, pz + e * c, 26, 1.5, -m[3], 4);
      if (k < 3) { slab(dk, px + 60 * c, Y0, Y0 + 44, pz + 60 * s, 88, 9, -m[3]); slab(hot, px + 60 * c, Y0 + 44, Y0 + 45.6, pz + 60 * s, 86, 1.6, -m[3], 1); }
      if (Math.abs(k) === 3 || !k) slab(bcn, px, Y0 + 143, Y0 + 147, pz, 4, 4);
    } else if (kind === 'mast') { slab(dk, x, Y0, Y0 + 360, z, 4.5, 4.5); for (let k = 1; k <= 3; k++) slab(bcn, x, Y0 + k * 120 - 3, Y0 + k * 120 + 3, z, 7, 7); }
    else if (kind === 'tank') { rod(p.set(x, Y0, z), p2.set(x, Y0 + 84, z), 56); hring(x, Y0 + 84, z, 56.5, 1); hring(x, Y0 + 42, z, 56.5, 4); }
    else if (kind === 'dam') for (let a = m[3]; a < m[5]; a += .058) { // curved dam wall: [kind, cx, cz, a0, radius, a1, height]
      const r = m[4], h = m[6], am = a + .029, px = x + Math.cos(am) * r, pz = z + Math.sin(am) * r, ry = Math.atan2(-Math.cos(am), -Math.sin(am)), kk = Math.round(a / .058);
      slab(dk, px, Y0, Y0 + h, pz, r * .06, 40, ry); slab(hot, x + Math.cos(am) * (r - 21), Y0 + h + 1, Y0 + h + 3, z + Math.sin(am) * (r - 21), 5, 2, ry, 5);
      if (kk % 3 === 0) slab(hot, x + Math.cos(am) * (r - 20.6), Y0 + 8, Y0 + h * (.55 + .3 * ((kk * 7) % 5) / 5), z + Math.sin(am) * (r - 20.6), 4, 1, ry, 4);
      if (kk % 8 === 4) { slab(dk, x + Math.cos(am) * (r - 34), Y0, Y0 + h + 46, z + Math.sin(am) * (r - 34), 26, 30, ry); slab(bcn, x + Math.cos(am) * (r - 34), Y0 + h + 46, Y0 + h + 50, z + Math.sin(am) * (r - 34), 4, 4); }
    }
  }

  const inst = (g, mat, list, colored) => { const m = new T3.InstancedMesh(g, mat, list.length); list.forEach((e, i) => { m.setMatrixAt(i, e[0]); if (colored) m.setColorAt(i, tkHOT[e[1]]); }); m.frustumCulled = false; grp.add(m); return m; };
  inst(new T3.TorusGeometry(1, .016, 6, 56), tkGlow, rings, true); inst(new T3.TorusGeometry(1, .1, 4, 48), tkDark, collars);
  inst(tkBox, tkDark, dk); inst(tkBox, tkGlow, hot, true); inst(tkCyl, tkDark, cy); inst(tkBox, tkBeacon, bcn);
  track.lamps = inst(tkBox, tkGlow, lamps, true); track.lampKey = -1;

  if (sgp.length) {
    const tex = canvasTex(1024, 1024, g => tkDrawAtlas(g, track)); tex.encoding = T3.sRGBEncoding;
    const sgeo = new T3.BufferGeometry(); sgeo.setAttribute('position', new T3.Float32BufferAttribute(sgp, 3)); sgeo.setAttribute('uv', new T3.Float32BufferAttribute(sgu, 2));
    const sm2 = new T3.Mesh(sgeo, new T3.MeshBasicMaterial({ map: tex, color: new T3.Color(1.7, 1.7, 1.7), alphaTest: .4, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); sm2.frustumCulled = false; grp.add(sm2);
    // the stencil face may not have arrived when the first track is built: redraw once it has
    if (document.fonts && document.fonts.load) Promise.all([document.fonts.load('66px ' + TK_STENCIL), document.fonts.load('24px ' + TK_MONO)]).then(() => { tkDrawAtlas(tex.image.getContext('2d'), track); tex.needsUpdate = true; }).catch(() => {});
  }

  /* ---- drowned skyline + flood water ---- */
  const ct = theme.city, win = canvasTex(64, 128, (g, w, h) => { g.fillStyle = '#05080a'; g.fillRect(0, 0, w, h); for (let y = 2; y < h; y += 4) for (let x = 2; x < w; x += 4) if (rnd() < ct.lit) { g.fillStyle = rnd() < .7 ? ct.win[0] : rnd() < .5 ? ct.win[1] : ct.win[2]; g.fillRect(x, y, 2, 2); } });
  win.magFilter = T3.NearestFilter; win.encoding = T3.sRGBEncoding;
  const sky = new T3.InstancedMesh(tkBox, new T3.MeshBasicMaterial({ map: win, color: new T3.Color(1.5, 1.5, 1.5) }), ct.n);
  for (let i = 0; i < ct.n; i++) {
    const a = ct.a0 + rnd() * (ct.a1 - ct.a0), d = ct.r0 + rnd() * (ct.r1 - ct.r0), h = 90 + rnd() * rnd() * ct.h, w = 40 + rnd() * 90;
    o.position.set(ct.x + Math.cos(a) * d, -70 + h / 2, ct.z + Math.sin(a) * d * ct.sq); o.quaternion.identity(); o.rotation.y = rnd() * PI; o.scale.set(w, h, w); o.updateMatrix(); sky.setMatrixAt(i, o.matrix);
  }
  sky.frustumCulled = false; grp.add(sky);
  const water = new T3.Mesh(new T3.PlaneGeometry(6000, 6000), new T3.MeshStandardMaterial({ color: 0x06090b, roughness: .25, metalness: .7 }));
  water.rotation.x = -PI / 2; water.position.y = -70; grp.add(water);
  return grp;
}

/* speed pads: driving over one gives car.surge. They sit on walls and ceilings, off the lazy line. */
SD.on('step', () => {
  const ps = track && track.pads; if (!ps || SD.locked) return;
  for (let k = 0; k < SD.cars.length; k++) {
    const c = SD.cars[k]; if (!c.on || c.br || c.surge > .9) continue; // a car on an alternate route is not on the main surface: its pads are handled with the route
    for (let j = 0; j < ps.length; j++) {
      const pd = ps[j], d = mod(c.s - pd.s + track.len / 2, track.len) - track.len / 2; if (d < -pd.len / 2 - 1 || d > pd.len / 2 + 1) continue;
      if (Math.abs(tkWrap(c.th - pd.th)) * track.R[pd.i] > pd.r + .6) continue;
      c.surge = 1.2; if (SD.sfx) SD.sfx('surge', .7, c.pos); SD.emit('pad', c, pd); break;
    }
  }
});
/* animated bits: pad chevrons scroll, beacons blink, the lap gate lamps count the start down */
SD.on('frame', () => {
  tkPadTex.offset.y = -((SD.time * 1.8) % 1);
  const bl = (SD.time * .7) % 1 < .45 ? 1 : .1; tkBeacon.color.setRGB(3.4 * bl, .5 * bl, .35 * bl);
  const L = track && track.lamps, R = SD.race; if (!L || !R) return;
  const key = R.demo ? 7 : R.phase === 'count' ? clamp(Math.floor((3.3 - R.t) / .62), 0, 5) : R.time < 4 ? 6 : 7;
  if (key === track.lampKey) return; track.lampKey = key;
  for (let k = 0; k < L.count; k++) L.setColorAt(k, key === 6 ? tkHOT[0] : key === 7 ? track.lampIdle || tkHOT[4] : k < key ? tkHOT[2] : track.lampIdle || tkHOT[5]);
  L.instanceColor.needsUpdate = true;
});

/* ================= desert world: DRY LAKE 27, an abandoned airfield in late afternoon sun =================
   Daylight needs what the night city could skip: its own surfaces (bleached tarmac, sand, bare aluminium, rusted pipe, hangar slab),
   a sky dome with a sun disc, sunlit instanced scenery with per-instance colour, and faked shade. The renderer casts no shadows, so:
   - interiors (hulls, pipeline, hangar) are darkened through vertex colour on the track mesh and lined with unlit boxes,
   - sunlight entering through hull windows and hangar glazing is drawn as additive shafts and pools of light,
   - long ground shadows are flat dark quads laid along the sun direction.
   Nothing here glows except knee-high runway lamps and the lap gate lamps: speed pads are painted on.
   Publishes track.landmarks (also def.landmarks) and track.clear for the destructible scenery module. A listed landmark is built
   by that module as a collapsible structure, so nothing is drawn for it here except its ground shadow, which leaves when it falls. */
const tkSrgb = hex => new T3.Color(hex).convertSRGBToLinear();
const tkLit = new T3.MeshStandardMaterial({ roughness: .85, metalness: .05 }), tkRock = new T3.MeshStandardMaterial({ roughness: 1, metalness: 0, flatShading: true });
const tkUnlit = new T3.MeshBasicMaterial(), tkLampOff = new T3.Color(.05, .07, .08), tkSph = new T3.SphereGeometry(1, 16, 8), tkMesa = new T3.CylinderGeometry(.8, 1, 1, 7), tkRib = new T3.TorusGeometry(1, .022, 5, 44);
// sunlit palette (instance colours on tkLit and tkRock)
const tkPAL = ['#b9b3a6', '#b4b9bb', '#e0dccf', '#8a4b2c', '#3d4144', '#d2b382', '#5f8f8a', '#c79a3a', '#a8503c', '#3b4b63', '#1d2c31', '#9aa39f', '#7d6a58', '#8e4c36', '#743f2e', '#a2684a', '#8c9296', '#cfc2a0', '#1c1c1c', '#e07a2a'].map(tkSrgb);
const P_CONC = 0, P_ALU = 1, P_WHITE = 2, P_RUST = 3, P_STEEL = 4, P_SAND = 5, P_GLASS = 10, P_WALL = 11, P_ROOF = 12, P_GALV = 16, P_CREAM = 17, P_TYRE = 18, P_SOCK = 19;
// unlit palette: things the sun must not reach. 0 lining, 1 truss, 2 hull rib, 3 deep shade
const tkUPAL = ['#3a3835', '#5d5b56', '#4a5052', '#211f1d'].map(tkSrgb);
// lamps and glazing: 0 runway white, 1 threshold green, 2 end red, 3 taxiway blue, 4 daylight through glass, 5 amber
const tkLAMP = [new T3.Color(1.9, 1.75, 1.35), new T3.Color(.25, 2.1, .5), new T3.Color(2.5, .3, .2), new T3.Color(.3, .7, 2.6), new T3.Color(1.7, 1.55, 1.25), new T3.Color(2.2, 1.3, .3)];

const tkNoise = (g, w, h, n, cols, a, s) => { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${cols[(tkRnd() * cols.length) | 0]},${tkRnd() * a})`; g.fillRect(tkRnd() * w, tkRnd() * h, 1 + tkRnd() * s, 1 + tkRnd() * s); } };
const tkCrack = (g, w, h, n, col, lw) => { g.strokeStyle = col; g.lineWidth = lw; for (let i = 0; i < n; i++) { let x = tkRnd() * w, y = tkRnd() * h, a = tkRnd() * 6.3; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 14; k++) { a += (tkRnd() - .5) * 1.3; x += Math.cos(a) * 16; y += Math.sin(a) * 16; g.lineTo(x, y); } g.stroke(); } };
// the desert keeps its own random stream and builds its textures on first use, so loading it never shifts what the night tracks draw from rnd()
let tkSeed = 2727; const tkRnd = () => (tkSeed = (tkSeed * 16807) % 2147483647) / 2147483647;
const TK_WIN = 1.9, tkHullHoles = (g, w, h) => { g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000'; for (const sg of [-1, 1]) { g.beginPath(); g.ellipse(w * (.5 + sg * TK_WIN / (2 * PI)), h * .25, 19, 42, 0, 0, 6.3); g.fill(); } g.globalCompositeOperation = 'source-over'; };
let tkTarmac, tkSandTex, tkLake, tkSlab, tkPipeTex, tkAluTex, tkSkinTex, tkSkyTex, tkHaloTex;
function tkDesertTextures() { if (tkTarmac) return;
  // sun-bleached tarmac: one tile is 16 m square
  tkTarmac = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#757169'; g.fillRect(0, 0, w, h); tkNoise(g, w, h, 14000, ['30,28,26', '168,162,150'], .2, 2);
    for (let i = 0; i < 10; i++) { g.fillStyle = `rgba(60,58,54,${.08 + tkRnd() * .12})`; g.fillRect(tkRnd() * w, tkRnd() * h, 40 + tkRnd() * 140, 30 + tkRnd() * 110); } // old repairs
    tkCrack(g, w, h, 16, 'rgba(34,32,30,.55)', 1.6);
    for (let i = 0; i < 14; i++) { const x = tkRnd() * w; g.fillStyle = `rgba(30,28,26,${.04 + tkRnd() * .07})`; g.fillRect(x, 0, 4 + tkRnd() * 9, h); } // rubber and oil streaks
    g.fillStyle = 'rgba(40,38,34,.35)'; g.fillRect(0, 0, w, 2); g.fillRect(0, 0, 2, h); g.fillRect(0, 255, w, 2);
  });
  // rippled sand: one tile is 14 m square
  tkSandTex = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#b8976a'; g.fillRect(0, 0, w, h); tkNoise(g, w, h, 14000, ['96,70,40', '236,212,168'], .16, 2);
    for (let y = 0; y < h; y += 9) { g.strokeStyle = `rgba(${y % 18 ? '120,90,52' : '246,224,180'},.26)`; g.lineWidth = 2; g.beginPath(); for (let x = 0; x <= w; x += 16) g.lineTo(x, y + Math.sin(x / w * 6.283 * 3 + y * .05) * 4); g.stroke(); }
  });
  // dry lake bed: one tile is 70 m square
  tkLake = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#cdb489'; g.fillRect(0, 0, w, h); tkNoise(g, w, h, 9000, ['140,108,70', '246,228,190'], .12, 3);
    for (let i = 0; i < 12; i++) { g.fillStyle = `rgba(${tkRnd() < .5 ? '170,140,96' : '236,216,176'},${.08 + tkRnd() * .1})`; g.beginPath(); g.ellipse(tkRnd() * w, tkRnd() * h, 30 + tkRnd() * 90, 20 + tkRnd() * 60, tkRnd() * 3, 0, 6.3); g.fill(); }
    tkCrack(g, w, h, 70, 'rgba(104,80,50,.5)', 1.2);
  });
  // hangar slab: one tile is 12 m square
  tkSlab = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#a9a59b'; g.fillRect(0, 0, w, h); tkNoise(g, w, h, 4000, ['60,58,54', '220,216,206'], .1, 2);
    for (let i = 0; i < 7; i++) { g.fillStyle = `rgba(40,36,30,${.1 + tkRnd() * .15})`; g.beginPath(); g.ellipse(tkRnd() * w, tkRnd() * h, 6 + tkRnd() * 22, 5 + tkRnd() * 14, tkRnd() * 3, 0, 6.3); g.fill(); } // oil
    g.fillStyle = 'rgba(50,48,44,.6)'; g.fillRect(0, 0, w, 2); g.fillRect(0, 0, 2, h); g.fillRect(0, 127, w, 1); g.fillRect(127, 0, 1, h);
  });
  // rusted pipe: four tiles around, 10 m along
  tkPipeTex = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#8b5536'; g.fillRect(0, 0, w, h); tkNoise(g, w, h, 6000, ['60,30,16', '196,130,86'], .16, 3);
    for (let i = 0; i < 30; i++) { const x = tkRnd() * w; g.fillStyle = `rgba(52,26,14,${.08 + tkRnd() * .14})`; g.fillRect(x, tkRnd() * h, 2 + tkRnd() * 5, 30 + tkRnd() * 120); }
    g.fillStyle = 'rgba(40,22,14,.7)'; g.fillRect(0, 0, w, 5); g.fillStyle = 'rgba(214,160,116,.5)'; g.fillRect(0, 5, w, 2); // weld seam
    for (let x = 8; x < w; x += 32) { g.fillStyle = 'rgba(36,20,12,.8)'; g.fillRect(x, 10, 5, 5); }
  });
  // cargo hull, one tile right round the hull by 5 m along. Window holes are cut (alpha 0) at th = +-TK_WIN, one per tile, in both skins.
  tkAluTex = canvasTex(1024, 256, (g, w, h) => { // inside: bare aluminium, frames every 2.5 m, stringers, primer patches
    g.fillStyle = '#7d8588'; g.fillRect(0, 0, w, h); tkNoise(g, w, h, 9000, ['40,46,48', '204,212,214'], .1, 3);
    for (let i = 0; i < 12; i++) { g.fillStyle = `rgba(${tkRnd() < .4 ? '118,132,84' : '96,104,108'},${.14 + tkRnd() * .2})`; g.fillRect(((tkRnd() * 40) | 0) * w / 40, ((tkRnd() * 2) | 0) * 128 + 8, w / 40 * (1 + ((tkRnd() * 3) | 0)), 112); }
    for (let k = 0; k < 40; k++) { const x = k * w / 40; g.fillStyle = 'rgba(30,34,36,.55)'; g.fillRect(x, 0, 3, h); g.fillStyle = 'rgba(226,232,234,.4)'; g.fillRect(x + 3, 0, 2, h); } // stringers
    for (const y of [0, 128]) { g.fillStyle = 'rgba(22,26,28,.8)'; g.fillRect(0, y, w, 12); g.fillStyle = 'rgba(232,238,240,.5)'; g.fillRect(0, y + 12, w, 3); for (let x = 10; x < w; x += 25.6) { g.fillStyle = 'rgba(12,14,16,.7)'; g.fillRect(x, y + 3, 4, 4); } } // frames
    g.fillStyle = 'rgba(30,30,28,.28)'; g.fillRect(w * .5 - 70, 0, 140, h); // scuffed belly where the deck was
    for (const sg of [-1, 1]) { g.strokeStyle = 'rgba(20,24,26,.8)'; g.lineWidth = 6; g.beginPath(); g.ellipse(w * (.5 + sg * TK_WIN / (2 * PI)), h * .25, 24, 47, 0, 0, 6.3); g.stroke(); }
    tkHullHoles(g, w, h);
  });
  tkSkinTex = canvasTex(1024, 256, (g, w, h) => { // outside: chalky white paint, a faded cheatline under the windows, grimy belly
    g.fillStyle = '#d8d4c8'; g.fillRect(0, 0, w, h); tkNoise(g, w, h, 8000, ['120,112,98', '255,252,244'], .1, 3);
    for (const sg of [-1, 1]) { const x = w * (.5 + sg * 1.5 / (2 * PI)); g.fillStyle = 'rgba(150,74,52,.75)'; g.fillRect(x - 13, 0, 26, h); g.fillStyle = 'rgba(70,92,112,.6)'; g.fillRect(x - sg * 22 - 5, 0, 10, h); }
    const gr = g.createLinearGradient(w * .32, 0, w * .68, 0); gr.addColorStop(0, 'rgba(96,88,76,0)'); gr.addColorStop(.5, 'rgba(96,88,76,.6)'); gr.addColorStop(1, 'rgba(96,88,76,0)'); g.fillStyle = gr; g.fillRect(w * .32, 0, w * .36, h);
    for (let i = 0; i < 40; i++) { const x = tkRnd() * w; g.fillStyle = `rgba(110,84,60,${.05 + tkRnd() * .1})`; g.fillRect(x, tkRnd() * h, 3 + tkRnd() * 8, 40 + tkRnd() * 160); } // streaks
    g.fillStyle = 'rgba(70,70,66,.5)'; for (let k = 0; k < 20; k++) g.fillRect(k * w / 20, 0, 2, h); g.fillRect(0, 0, w, 2); g.fillRect(0, 128, w, 2);
    tkHullHoles(g, w, h);
  });
  // sky: zenith at the top, horizon across the middle, the sun glow painted at u = .5 (the dome is turned to face the sun)
  tkSkyTex = canvasTex(512, 256, (g, w, h) => {
    const el = Math.asin(TK_SUN[1] / Math.hypot(TK_SUN[0], TK_SUN[1], TK_SUN[2])), sy = h / 2 - el / (PI / 2) * h / 2;
    let gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#1d4a8f'); gr.addColorStop(.25, '#3f76bb'); gr.addColorStop(.4, '#86aed2'); gr.addColorStop(.47, '#d9cdb0'); gr.addColorStop(.5, '#d8bc8e'); gr.addColorStop(1, '#d8bc8e');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9; i++) { g.fillStyle = `rgba(255,244,226,${.05 + tkRnd() * .08})`; g.beginPath(); g.ellipse(tkRnd() * w, 60 + tkRnd() * 50, 40 + tkRnd() * 90, 3 + tkRnd() * 5, 0, 0, 6.3); g.fill(); } // thin high cloud
    for (const [r, c] of [[150, 'rgba(255,214,150,.42)'], [60, 'rgba(255,236,196,.75)']]) { gr = g.createRadialGradient(w / 2, sy, 0, w / 2, sy, r); gr.addColorStop(0, c); gr.addColorStop(1, 'rgba(255,220,160,0)'); g.fillStyle = gr; g.save(); g.beginPath(); g.rect(0, 0, w, h / 2 + 2); g.clip(); g.fillRect(0, 0, w, h); g.restore(); }
  });
  tkSkyTex.wrapT = T3.ClampToEdgeWrapping;
  tkHaloTex = canvasTex(128, 128, (g, w, h) => { const gr = g.createRadialGradient(64, 64, 2, 64, 64, 64); gr.addColorStop(0, '#fff'); gr.addColorStop(.12, '#b9b9b9'); gr.addColorStop(.4, '#3a3a3a'); gr.addColorStop(1, '#000'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
  for (const t of [tkTarmac, tkSandTex, tkLake, tkSlab, tkPipeTex, tkAluTex, tkSkinTex, tkSkyTex]) t.encoding = T3.sRGBEncoding;
}
const tkSurf = (map, o) => new T3.MeshStandardMaterial(Object.assign({ map, vertexColors: true, roughness: 1, metalness: 0, side: T3.DoubleSide }, o));
const tkMatte = map => new T3.MeshLambertMaterial({ map, vertexColors: true, side: T3.DoubleSide }); // no sheen at all: a low sun on a standard material whites out tarmac and sand at grazing angles
const tkLightMat = new T3.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: T3.AdditiveBlending, depthWrite: false, side: T3.DoubleSide, fog: false });
const tkShadowMat = new T3.MeshBasicMaterial({ color: 0x0b0906, transparent: true, opacity: .6, depthWrite: false, side: T3.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
const TKD_NUM = [448, 760, 320, 256], TKD_PAD = [784, 768, 224, 240];
function tkDrawDesertAtlas(g, track) { // same tile layout as the night atlas: board, section tiles, chevrons, swatches (paint white, taxi yellow, black), plus the runway number
  const def = track.def; g.clearRect(0, 0, 1024, 1024); g.textBaseline = 'middle'; g.textAlign = 'center';
  g.fillStyle = '#d8d2c2'; g.fillRect(0, 0, 1024, 200); tkNoise(g, 1024, 200, 2500, ['120,104,80', '255,250,236'], .12, 4);
  g.strokeStyle = '#2a2824'; g.lineWidth = 8; g.strokeRect(10, 10, 1004, 180); g.fillStyle = '#2a2824'; g.font = '400 108px ' + TK_STENCIL; g.fillText(def.name, 512, 84, 900);
  g.font = '25px ' + TK_MONO; g.fillStyle = '#7a3a26'; g.fillText('AIRFIELD CLOSED · LAP GATE · ' + (track.len / 1000).toFixed(2) + ' KM', 512, 160, 900);
  track.names.forEach((nm, k) => { const t = tkSectTile(k); g.fillStyle = '#16150f'; g.fillRect(t[0], t[1], 512, 128); g.strokeStyle = '#e8b62c'; g.lineWidth = 5; g.strokeRect(t[0] + 6, t[1] + 6, 500, 116);
    g.fillStyle = '#e8b62c'; g.font = '400 60px ' + TK_STENCIL; g.fillText(nm[0], t[0] + 256, t[1] + 50, 470); g.fillStyle = '#d8d2c2'; g.font = '22px ' + TK_MONO; g.fillText((nm[1] || '').toUpperCase(), t[0] + 256, t[1] + 100, 470); });
  g.fillStyle = '#e8b62c'; g.fillRect(0, 768, 384, 128); g.fillStyle = '#16150f'; for (let k = 0; k < 3; k++) { const x = 14 + k * 124, y = 768; g.beginPath(); g.moveTo(x, y + 8); g.lineTo(x + 44, y + 8); g.lineTo(x + 100, y + 64); g.lineTo(x + 44, y + 120); g.lineTo(x, y + 120); g.lineTo(x + 56, y + 64); g.fill(); }
  ['#dedacd', '#d9a92a', '#191816'].forEach((c, k) => { g.fillStyle = c; g.fillRect(k * 80, 920, 64, 64); });
  g.fillStyle = '#dedacd'; g.font = '700 250px "Saira Condensed", Impact, sans-serif'; g.fillText('27', TKD_NUM[0] + 160, TKD_NUM[1] + 136, 300);
  g.fillStyle = '#d9a92a'; g.fillRect(TKD_PAD[0], TKD_PAD[1], 10, 240); g.fillRect(TKD_PAD[0] + 214, TKD_PAD[1], 10, 240); // speed pad: taxi-yellow arrows between two edge lines, pointing along the track
  for (const y of [8, 126]) { const x = TKD_PAD[0], t = TKD_PAD[1] + y; g.beginPath(); g.moveTo(x + 112, t); g.lineTo(x + 196, t + 76); g.lineTo(x + 196, t + 106); g.lineTo(x + 112, t + 34); g.lineTo(x + 28, t + 106); g.lineTo(x + 28, t + 76); g.fill(); }
  g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 900; i++) { const t = i < 500 ? TKD_NUM : TKD_PAD; g.fillStyle = `rgba(0,0,0,${tkRnd()})`; g.fillRect(t[0] + tkRnd() * t[2], t[1] + tkRnd() * t[3], 2 + tkRnd() * 9, 2 + tkRnd() * 5); } g.globalCompositeOperation = 'source-over'; // worn paint
}

function tkDesert(track) {
  tkDesertTextures(); const grp = new T3.Group(), def = track.def, kit = tkKit(track), G0 = track.water;
  const { b, p, p2, tmp, o, m4, q, push, frm, local, put, beam, rod, slab, sign, decal, stripe } = kit;
  const { n, P, T, N, K, R, A, len, ds, sect, names, kind } = track, KT = def.kinds, K_PIPE = KT.indexOf('pipe'), K_FLOOR = KT.indexOf('floor'), K_ALU = KT.indexOf('alu'), K_SAND = KT.indexOf('sand');
  const sun = V(TK_SUN[0], TK_SUN[1], TK_SUN[2]).normalize(), ray = sun.clone().negate(), shX = -sun.x / sun.y, shZ = -sun.z / sun.y; // a point h up throws its shadow (shX, shZ) * h away
  const closed = i => A[mod(i, n)] > 3.1, open = i => A[mod(i, n)] < 2.6, sAt = i => i * ds;
  const runs = (test, minLen) => { const out = []; let i0 = -1; for (let i = 0; i <= n; i++) { const t = i < n && test(i); if (t && i0 < 0) i0 = i; if (!t && i0 >= 0) { if (i - i0 >= minLen) out.push([i0, i - 1]); i0 = -1; } } return out; }; // [first, last] sample runs. No run on this circuit crosses the start line
  const hulls = runs(i => kind[i] === K_ALU && closed(i), 8), sheds = runs(i => kind[i] === K_FLOOR, 8), pipes = runs(i => kind[i] === K_PIPE && closed(i), 8);
  const marks = track.landmarks = def.landmarks = [], noBuild = new Uint8Array(n);
  // a landmark: a tall thing the destruct module builds and may bring down. from = sp.length before its ground shadow was written
  const mark = (kindName, pos, h, from) => { let bi = 0, bd = 1e18; for (let i = 0; i < n; i++) { const d = pos.distanceToSquared(P[i]); if (d < bd) { bd = d; bi = i; } } marks.push({ kind: kindName, pos: pos.clone(), s: sAt(bi), h, up: true, from, to: sp.length }); for (let i = bi - 24; i <= bi + 24; i++) noBuild[mod(i, n)] = 1; };

  /* ---- sky dome and sun disc: re-centred on each view's camera (see the 'view' handler below) ---- */
  const sky = track.sky = new T3.Group(), dome = new T3.Mesh(new T3.SphereGeometry(2100, 32, 16), new T3.MeshBasicMaterial({ map: tkSkyTex, side: T3.BackSide, fog: false, depthWrite: false }));
  dome.rotation.y = Math.atan2(-sun.z, sun.x); dome.renderOrder = -2; dome.frustumCulled = false; sky.add(dome);
  const disc = new T3.Mesh(new T3.CircleGeometry(34, 24), new T3.MeshBasicMaterial({ color: new T3.Color(9, 6.6, 3.6), fog: false, depthWrite: false })); disc.position.copy(sun).multiplyScalar(2000); disc.lookAt(0, 0, 0); disc.renderOrder = -1; disc.frustumCulled = false; sky.add(disc);
  const halo = new T3.Mesh(new T3.PlaneGeometry(520, 520), new T3.MeshBasicMaterial({ map: tkHaloTex, color: new T3.Color(1.5, 1.05, .55), transparent: true, blending: T3.AdditiveBlending, fog: false, depthWrite: false })); halo.position.copy(sun).multiplyScalar(1990); halo.lookAt(0, 0, 0); halo.renderOrder = -1; halo.frustumCulled = false; sky.add(halo);
  grp.add(sky);

  /* ---- track surface: one mesh, one material per surface kind, vertex colour carries the shade inside hulls, pipe and hangar ---- */
  const shedShade = i => { let d = 1e9; for (const r of sheds) if (i >= r[0] && i <= r[1]) d = Math.min(i - r[0], r[1] - i) * ds; return d > 1e8 ? 1 : lerp(1, .36, clamp(d / 24, 0, 1)); };
  const shade = i => kind[i] === K_FLOOR ? shedShade(i) : kind[i] === K_ALU || kind[i] === K_PIPE ? lerp(1, .36, clamp((A[i] - 2.2) / .9, 0, 1)) : 1;
  track.shade = Float32Array.from({ length: n }, (_, i) => shade(i)); // 1 in the open, down to .36 under a roof: for anything that wants to dim itself indoors
  const uvOf = (i, th, r, out) => { const k = kind[i], s = r * ds; if (k === K_ALU) out.set(th / (2 * PI) + .5, s / 5); else if (k === K_PIPE) out.set(th / (2 * PI) * 4, s / 10); else { const w = k === K_FLOOR ? 12 : k === K_SAND ? 14 : 16; out.set(th * R[i] / w + .5, s / w); } return out; };
  const M = 40, rows = n + 1, cols = M + 1, uv2 = new T3.Vector2(), cut = tkCutter(track); let mats;
  { const pos = new Float32Array(rows * cols * 3), nor = new Float32Array(rows * cols * 3), uv = new Float32Array(rows * cols * 2), col = new Float32Array(rows * cols * 3), byKind = KT.map(() => []);
    for (let r = 0; r < rows; r++) { const i = r % n, sh = shade(i); b.crossVectors(T[i], N[i]);
      for (let j = 0; j <= M; j++) { const th = -A[i] + 2 * A[i] * j / M, c = Math.cos(th), s = Math.sin(th), k = r * cols + j;
        track.surf(i, th, 0, p); pos.set([p.x, p.y, p.z], k * 3); nor.set([c * N[i].x - s * b.x, c * N[i].y - s * b.y, c * N[i].z - s * b.z], k * 3); uvOf(i, th, r, uv2); uv.set([uv2.x, uv2.y], k * 2); col.set([sh, sh, sh], k * 3); } }
    for (let r = 0; r < n; r++) { const fl = cut && cut(r, A[r], M); for (let j = 0; j < M; j++) { if (fl && fl[j]) continue; const a = r * cols + j, c = a + cols; byKind[kind[r]].push(a, a + 1, c, a + 1, c + 1, c); } } // wound to face into the channel
    const geo = new T3.BufferGeometry(), idx = []; byKind.forEach((l, k) => { geo.addGroup(idx.length, l.length, k); for (const v of l) idx.push(v); });
    geo.setAttribute('position', new T3.BufferAttribute(pos, 3)); geo.setAttribute('normal', new T3.BufferAttribute(nor, 3)); geo.setAttribute('uv', new T3.BufferAttribute(uv, 2)); geo.setAttribute('color', new T3.BufferAttribute(col, 3)); geo.setIndex(idx);
    mats = { tarmac: tkMatte(tkTarmac), pipe: tkSurf(tkPipeTex, { roughness: .8 }), floor: tkMatte(tkSlab), alu: tkSurf(tkAluTex, { alphaTest: .5, roughness: .55, metalness: .35 }), sand: tkMatte(tkSandTex) };
    grp.add(new T3.Mesh(geo, KT.map(k => mats[k]))); }
  { // outer skins for the hulls and the pipeline, a hand's width outside the running surface, so the outside takes full sun
    const pos = [], nor = [], uv = [], idx = [[], []]; let base = 0;
    for (let r = 0; r < n; r++) { const k = kind[r]; if (k !== K_ALU && k !== K_PIPE) continue;
      for (let e = 0; e < 2; e++) { const i = (r + e) % n; b.crossVectors(T[i], N[i]); for (let j = 0; j <= M; j++) { const th = -A[i] + 2 * A[i] * j / M, c = Math.cos(th), s = Math.sin(th); track.surf(i, th, -.3, p); pos.push(p.x, p.y, p.z); nor.push(s * b.x - c * N[i].x, s * b.y - c * N[i].y, s * b.z - c * N[i].z); uvOf(r, th, r + e, uv2); uv.push(uv2.x, uv2.y); } }
      for (let j = 0; j < M; j++) { const a = base + j, c = a + cols; idx[k === K_ALU ? 0 : 1].push(a, c, a + 1, a + 1, c, c + 1); } base += 2 * cols; }
    const geo = new T3.BufferGeometry(), all = []; idx.forEach((l, k) => { geo.addGroup(all.length, l.length, k); for (const v of l) all.push(v); });
    geo.setAttribute('position', new T3.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new T3.Float32BufferAttribute(nor, 3)); geo.setAttribute('uv', new T3.Float32BufferAttribute(uv, 2)); geo.setIndex(all);
    grp.add(new T3.Mesh(geo, [new T3.MeshStandardMaterial({ map: tkSkinTex, alphaTest: .5, roughness: .7, metalness: .1 }), new T3.MeshStandardMaterial({ map: tkPipeTex, roughness: .85, metalness: .2 })])); }

  /* ---- ground, and banks of sand (concrete in the hangar) from each lip of open channel down to it ---- */
  const lake = tkLake.clone(); lake.needsUpdate = true; lake.repeat.set(110, 110);
  const ground = new T3.Mesh(new T3.PlaneGeometry(7700, 7700), new T3.MeshLambertMaterial({ map: lake })); ground.rotation.x = -PI / 2; ground.position.set(90, G0, 171); grp.add(ground);
  const bankW = new Float32Array(n * 2), nearSpur = tkSpurNear(track); // how far each bank reaches out from the lip, per side
  { const pos = [], uv = [], col = [], toe = [V(), V(), V(), V()], lip = [V(), V(), V(), V()], cS = new T3.Color(1, 1, 1), cF = tkSrgb('#b1ada3');
    const edge = (i, sg, lp, tp) => { track.surf(i, sg * A[i], 0, lp); b.crossVectors(T[i], N[i]); tmp.set(b.x, 0, b.z).normalize(); const h = Math.max(0, lp.y - G0), w = h * (kind[i] === K_FLOOR ? .35 : 2.4) + .6; bankW[i * 2 + (sg > 0 ? 1 : 0)] = w; tp.copy(lp).addScaledVector(tmp, sg * w); tp.y = G0 - .05; };
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; if (A[i] > 1.45 || A[j] > 1.45) continue; // past that the lips curl over and there is nothing for sand to lie against
      for (const sg of [-1, 1]) { edge(i, sg, lip[0], toe[0]); edge(j, sg, lip[1], toe[1]); let thru = false; for (let k = 0; k <= 6 && !thru; k++) thru = nearSpur(tmp.copy(lip[0]).lerp(toe[0], k / 6), 1); if (thru) continue; /* an alternate route runs through here: no sand across it */ const c = kind[i] === K_FLOOR ? cF : cS, sh = kind[i] === K_FLOOR ? shedShade(i) : 1;
        for (const v of sg > 0 ? [lip[0], toe[0], lip[1], lip[1], toe[0], toe[1]] : [lip[0], lip[1], toe[0], lip[1], toe[1], toe[0]]) { pos.push(v.x, v.y, v.z); uv.push(v.x / 14, v.z / 14); col.push(c.r * sh, c.g * sh, c.b * sh); } } }
    const geo = new T3.BufferGeometry(); geo.setAttribute('position', new T3.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new T3.Float32BufferAttribute(uv, 2)); geo.setAttribute('color', new T3.Float32BufferAttribute(col, 3)); geo.computeVertexNormals();
    grp.add(new T3.Mesh(geo, tkMatte(tkSandTex))); }

  /* ---- instance lists, light shafts, ground shadows ---- */
  const bx = [], cyl = [], sph = [], dark = [], rib = [], ribL = [], lampL = [], lamps = [], mesa = [], lp = [], lc = [], sp = [], ux = V(), va = V(), vb = V(), vc = V(), vd = V();
  const glow = (a, c, d, e, i0, i1) => { for (const [v, k] of [[a, i0], [c, i0], [d, i1], [d, i1], [c, i0], [e, i1]]) { lp.push(v.x, v.y, v.z); lc.push(k, k * .8, k * .5); } }; // additive quad a c / d e, brightness i0 at a c and i1 at d e
  const shadow = (ax, az, cx, cz, h0, h1) => { const y = G0 + .05; for (const v of [[ax + shX * h0, az + shZ * h0], [cx + shX * h0, cz + shZ * h0], [ax + shX * h1, az + shZ * h1], [ax + shX * h1, az + shZ * h1], [cx + shX * h0, cz + shZ * h0], [cx + shX * h1, cz + shZ * h1]]) sp.push(v[0], y, v[1]); }; // shadow of the edge a..c lifted from h0 to h1
  const shadowOf = (x, z, w, h) => { const l = Math.hypot(shX, shZ), px = -shZ / l * w / 2, pz = shX / l * w / 2; shadow(x - px, z - pz, x + px, z + pz, 0, h); }; // an upright thing w wide and h tall standing at x, z
  const shSeg = (ax, az, ah, cx, cz, ch, w) => { const l = Math.hypot(shX, shZ), px = -shZ / l * w, pz = shX / l * w, y = G0 + .05, x0 = ax + shX * ah, z0 = az + shZ * ah, x1 = cx + shX * ch, z1 = cz + shZ * ch; for (const v of [[x0 - px, z0 - pz], [x0 + px, z0 + pz], [x1 - px, z1 - pz], [x1 - px, z1 - pz], [x0 + px, z0 + pz], [x1 + px, z1 + pz]]) sp.push(v[0], y, v[1]); }; // shadow of a bar 2w thick from a (ah up) to c (ch up)

  /* ---- paint: runway markings, taxi lines ---- */
  const WH = TK_SW[0], YE = TK_SW[1], rw = runs(i => R[i] > 70, 20), lat = (i, m) => m / R[i]; // runway samples: the wide flat ones
  { const r0 = R[0], a0 = A[0], e = a0 - 1.4 / r0, sBack = -(n - rw[rw.length - 1][0]) * ds + 30, sEnd = rw[0][1] * ds - 20;
    stripe(sBack, sEnd, e - .9 / r0, e, WH); stripe(sBack, sEnd, -e, -e + .9 / r0, WH); // edge lines
    stripe(-.7, .7, -e, e, WH); // start line
    for (let k = 0; k < 8; k++) for (const sg of [-1, 1]) { const m = sg * (1.6 + k * 3); stripe(9, 39, (m - .9) / r0, (m + .9) / r0, WH); } // threshold bars
    kit.floor(64, 0, 26, 21, TKD_NUM);
    for (let s = 100; s < sEnd - 30; s += 50) stripe(s, s + 30, -.45 / r0, .45 / r0, WH); for (let s = sBack + 10; s < -75; s += 50) stripe(s, s + 30, -.45 / r0, .45 / r0, WH); // centreline
    for (const s of [150, 300]) for (let k = 0; k < 3; k++) for (const sg of [-1, 1]) { const m = sg * (8.5 + k * 2.6); stripe(s, s + 22, (m - .8) / r0, (m + .8) / r0, WH); } // touchdown zone
    for (const sg of [-1, 1]) stripe(385, 430, (sg * 9 - 3) / r0, (sg * 9 + 3) / r0, WH); // aiming point
  }
  for (let i = 0; i < n; i++) { const j = (i + 1) % n, k = kind[i]; if (R[i] > 70 || R[j] > 70 || k === K_SAND || k === K_ALU || k === K_PIPE || closed(i) || closed(j)) continue; // taxi centreline, and two guide lines on the hangar slab
    for (const m of k === K_FLOOR ? [-6, 6] : [0]) { track.surf(i, lat(i, m - .2), .06, q[0]); track.surf(i, lat(i, m + .2), .06, q[1]); track.surf(j, lat(j, m - .2), .06, q[2]); track.surf(j, lat(j, m + .2), .06, q[3]); kit.paint(YE); } }

  /* ---- edge lamps: white down the runway, green bar at the threshold, red at the far end, blue on taxiway and bend ---- */
  for (let i = 3; i < n; i += 12) { if (!open(i) || kind[i] === K_SAND || kind[i] === K_FLOOR) continue; frm(i);
    for (const sg of [-1, 1]) { track.surf(i, sg * A[i], 0, p).addScaledVector(N[i], .45).addScaledVector(b, sg * .5); put(lampL, p, m4, .5, .34, .5, R[i] > 70 ? 0 : 3); put(bx, p.addScaledVector(N[i], -.3), m4, .16, .5, .16, P_STEEL); } }
  for (const [s, c] of [[4, 1], [rw[0][1] * ds - 8, 2]]) for (let k = -7; k <= 7; k++) { if (!k) continue; track.toWorld(s, k * 3.4 / R[0], .22, p); frm(0); put(lampL, p, m4, .6, .3, .6, c); }

  /* ---- lap gate: a galvanised truss over the threshold with a sun-bleached board ---- */
  const lipH = i => R[i] * (1 - Math.cos(A[i])), lipX = i => R[i] * Math.sin(A[i]);
  { frm(0); const gx = lipX(0) + 1.3, gh = lipH(0) + 12.5;
    for (const sg of [-1, 1]) { local(0, sg * gx, lipH(0) - 3, 0, p); local(0, sg * gx, gh, 0, p2); beam(bx, p, p2, 1.1, 1.1, T[0], P_GALV); for (const dz of [-3, 3]) { local(0, sg * gx, lipH(0) - 3, dz, va); local(0, sg * gx, lipH(0) + 5, 0, vb); beam(bx, va, vb, .4, .4, T[0], P_GALV); } }
    for (const dy of [0, -4.6]) { local(0, -gx - .6, gh + dy, 0, p); local(0, gx + .6, gh + dy, 0, p2); beam(bx, p, p2, .7, .7, N[0], P_GALV); }
    for (let k = -8; k < 8; k++) { local(0, k * gx / 8, gh - 4.6, 0, p); local(0, (k + 1) * gx / 8, gh, 0, p2); beam(bx, p, p2, .22, .22, T[0], P_GALV); local(0, (k + 1) * gx / 8, gh - 4.6, 0, p); beam(bx, p, p2, .22, .22, T[0], P_GALV); }
    local(0, 0, gh - 2.3, 0, p); put(bx, p, m4, 21, 4.3, .5, P_STEEL);
    for (const sg of [-1, 1]) { local(0, 0, gh - 2.3, sg * .3, p); sign(p, ux.copy(b).multiplyScalar(-sg), N[0], 20.4, 20.4 * 200 / 1024, TK_BANNER); }
    for (let k = -2; k <= 2; k++) { local(0, k * 3.4, gh - 5.6, -.2, p); put(lamps, p, m4, 1.5, 1.1, .5); local(0, k * 3.4, gh - 5, -.2, p); put(bx, p, m4, 1.9, .2, .9, P_STEEL); }
    for (const sg of [-1, 1]) { local(0, sg * gx, 0, 0, va); shadowOf(va.x, va.z, 1.2, gh + P[0].y - G0); } }

  /* ---- section boards: an airfield sign on posts just outside the left lip, or a painted panel on the wall of closed pipe ---- */
  names.forEach((nm, k) => { const i = nm.i; if (!k || i === undefined) return; const j = (i + 6) % n;
    if (open(j)) { frm(j); track.surf(j, -A[j], 0, p).addScaledVector(N[j], 3.4).addScaledVector(b, -1.6); put(bx, p, m4, 9.4, 2.6, .3, P_STEEL); sign(va.copy(p).addScaledVector(T[j], -.18), b, N[j], 9, 2.25, tkSectTile(k));
      for (const dx of [-3.5, 3.5]) put(bx, va.copy(p).addScaledVector(b, dx).addScaledVector(N[j], -2.6), m4, .25, 3, .25, P_GALV); }
    else for (const sg of [-1, 1]) decal(j * ds + 26, sg * 1.2, 22, 5.5, tkSectTile(k), -sg); });
  /* ---- chevron boards on the outside of the two bends ---- */
  for (let i = 8; i < n; i += 16) { frm(i); const kb = K[i].dot(b); if (Math.abs(kb) < 1 / 320 || !open(i)) continue; const sg = kb > 0 ? -1 : 1;
    track.surf(i, sg * A[i], 0, p).addScaledVector(N[i], 2.4).addScaledVector(b, sg * 1.1); put(bx, p, m4, 5.6, 2.2, .25, P_STEEL); put(bx, va.copy(p).addScaledVector(N[i], -1.7), m4, .25, 1.6, .25, P_GALV); sign(p.addScaledVector(T[i], -.16), b, N[i], 5.2, 1.75, TK_CHEV, sg > 0); }

  /* ---- cargo hulls: frames inside, shafts of sun through the windows, and outside a tail fin, tailplanes, wing stubs and torn rims ---- */
  // where sunlight entering at world point w lands on the far wall near sample i: fills hit {s, th} and returns the distance, or 0 if it escapes
  const hit = { s: 0, th: 0 }, sunHit = (i, sW, w) => { b.crossVectors(T[i], N[i]); tmp.copy(w).sub(P[i]).addScaledVector(N[i], -R[i]);
    const wb = tmp.dot(b), wn = tmp.dot(N[i]), db = ray.dot(b), dn = ray.dot(N[i]), aa = db * db + dn * dn, bb = 2 * (wb * db + wn * dn), cc = wb * wb + wn * wn - R[i] * R[i], disc2 = bb * bb - 4 * aa * cc; if (disc2 <= 0) return 0;
    const t = (-bb + Math.sqrt(disc2)) / (2 * aa); hit.th = Math.atan2(wb + t * db, -(wn + t * dn)); hit.s = sW + t * ray.dot(T[i]); return t > 1 && Math.abs(hit.th) < A[i] - .05 ? t : 0; };
  const pool = (s, th, i, halfS, halfM, k) => { const dth = halfM / R[i]; track.toWorld(s - halfS, th - dth, .09, va); track.toWorld(s - halfS, th + dth, .09, vb); track.toWorld(s + halfS, th - dth, .09, vc); track.toWorld(s + halfS, th + dth, .09, vd); glow(va, vb, vc, vd, k, k); }; // light landing on the surface
  hulls.forEach((h, hn) => { const i0 = h[0], i1 = h[1], im = (i0 + i1) >> 1;
    for (let i = i0 + 1; i < i1; i += 2) { frm(i); put(rib, p.copy(P[i]).addScaledVector(N[i], R[i]), m4, R[i] - .2, R[i] - .2, 1, 2); } // frames stand proud of the skin
    for (let s = Math.ceil((sAt(i0) + 4) / 10) * 10 + 3.75; s < sAt(i1) - 4; s += 10) { // every second window gets a shaft
      const i = Math.floor(s / ds) % n; b.crossVectors(T[i], N[i]); // windows sit at s = 5k + 3.75 (see tkHullHoles)
      for (const sg of [-1, 1]) { tmp.copy(N[i]).multiplyScalar(-Math.cos(sg * TK_WIN)).addScaledVector(b, Math.sin(sg * TK_WIN)); if (tmp.dot(sun) < .2) continue; // sunward side only
        track.toWorld(s, sg * TK_WIN, 0, p); const t = sunHit(i, s, p); if (!t) continue; p2.copy(p).addScaledVector(ray, t);
        tmp.copy(N[i]).multiplyScalar(Math.sin(sg * TK_WIN)).addScaledVector(b, Math.cos(sg * TK_WIN)); // up the wall at the window
        glow(va.copy(p).addScaledVector(tmp, 1.15), vb.copy(p).addScaledVector(tmp, -1.15), vc.copy(p2).addScaledVector(tmp, 1.5), vd.copy(p2).addScaledVector(tmp, -1.5), .06, .016);
        glow(va.copy(p).addScaledVector(T[i], .8), vb.copy(p).addScaledVector(T[i], -.8), vc.copy(p2).addScaledVector(T[i], 1), vd.copy(p2).addScaledVector(T[i], -1), .04, .012);
        pool(hit.s, hit.th, i, 1.3, 1.9, .3); } }
    for (const i of [i0, i1]) { frm(i); put(ribL, p.copy(P[i]).addScaledVector(N[i], R[i]), m4, R[i] + .25, R[i] + .25, 16, P_STEEL); } // torn rim hides the gap between the two skins
    frm(i0 + 10); const tailS = i0 + 10, crown = 2 * R[tailS] + .2, t0 = sp.length; // the tail is the end you enter by. Its fin is a landmark: only the tailplanes are drawn here
    for (const sg of [-1, 1]) { local(tailS, sg * 7, R[tailS] + 6, -4, p); local(tailS, sg * 30, R[tailS] + 8, -13, p2); beam(bx, p, p2, 13, 1.1, N[tailS], P_WHITE); }
    shadow(P[tailS].x, P[tailS].z, P[tailS].x - T[tailS].x * 20, P[tailS].z - T[tailS].z * 20, crown, crown + 38); local(tailS, 0, 0, -8, va); va.y = G0; mark('tailfin', va, crown + 40, t0);
    frm(im); for (const sg of [-1, 1]) { local(im, sg * (R[im] + 8), 5.3, 14, p); local(im, sg * (R[im] + 42), 2.2, -4, p2); beam(bx, p, p2, 28, 2.2, N[im], P_ALU); // wing stubs, tips down in the sand
      local(im, sg * (R[im] + 4.4), 5.5, 15, p); put(bx, p, m4, 10, 2.6, 34, P_ALU); // wing root, square to the hull so no corner pokes through the skin
      local(im, sg * (R[im] + 15), 2.2, 16, p); local(im, sg * (R[im] + 16), 2.2, 34, p2); rod(cyl, p, p2, 4.6, P_ALU); local(im, sg * (R[im] + 15.5), 2.2, 34, p); p2.copy(p).addScaledVector(T[im], .8); rod(cyl, p, p2, 4.1, P_TYRE); } // an engine left under each wing
    for (let i = i0 + 6; i < i1; i += 14) { frm(i); for (const sg of [-1, 1]) { local(i, sg * 8.9, 1.3, 0, p); put(bx, p, m4, 2.8, 3.2, 4.5, P_STEEL); } } // cradles
    shadow(P[i0].x, P[i0].z, P[i1].x, P[i1].z, 0, 2 * R[im]); for (let i = i0; i <= i1; i++) noBuild[i] = 1; });

  /* ---- hangar: sheet walls and a gabled roof over the half-pipe, lined dark, trusses overhead, glazing high in the sunward wall ---- */
  sheds.forEach(r => { const i0 = r[0] + 2, i1 = r[1] - 2, im = (i0 + i1) >> 1, L = (i1 - i0) * ds, W = 33, EH = 23, RH = 33, DW = 24, DH = 20; frm(im);
    const at = (x, y, z, out) => local(im, x, y - P[im].y + G0, z, out), sunSide = b.dot(sun) > 0 ? 1 : -1; // hangar coordinates: x right, y above ground, z along from the middle
    at(0, .06, 0, p); put(bx, p, m4, W * 2 + 44, .12, L + 70, P_CONC); // apron
    for (const sg of [-1, 1]) { at(sg * W, EH / 2, 0, p); put(bx, p, m4, .9, EH, L, P_WALL); at(sg * (W - .7), EH / 2, 0, p); put(dark, p, m4, .5, EH, L - 1, 0); // walls and their lining
      at(sg * (W + .6), EH, 0, p); at(0, RH + .4, 0, p2); beam(bx, p, p2, L + 3, .8, N[im], P_ROOF); at(sg * (W - .6), EH - .7, 0, p); at(0, RH - .5, 0, p2); beam(dark, p, p2, L - 1, .4, N[im], 0); // roof slope and lining
      for (const e of [-1, 1]) { const z = e * L / 2; at(sg * (W + DW) / 2, EH / 2, z, p); put(bx, p, m4, W - DW, EH, .9, P_WALL); at(sg * (W + DW) / 2, EH / 2, z - e * .7, p); put(dark, p, m4, W - DW, EH, .4, 0); // door cheeks
        at(sg * (DW + 5), DH / 2, z + e * 1.2, p); put(bx, p, m4, 13, DH, .5, P_GALV); } } // door leaves slid open
    for (const e of [-1, 1]) { const z = e * L / 2; at(0, (DH + EH) / 2, z, p); put(bx, p, m4, DW * 2, EH - DH, .9, P_WALL); for (let k = 0; k < 4; k++) { const y0 = EH + k * 2.5, w = W * (1 - (k + .5) * 2.5 / (RH - EH)); at(0, y0 + 1.25, z, p); put(bx, p, m4, w * 2, 2.5, .9, P_WALL); at(0, y0 + 1.25, z - e * .7, p); put(dark, p, m4, w * 2, 2.5, .4, 0); } // lintel and gable
      at(0, DH + 1.5, z + e * .5, p); sign(p, e < 0 ? b : ux.copy(b).negate(), N[im], 12, 3, tkSectTile(sect[im])); // name over the door, read from outside
    }
    for (let z = -L / 2 + 8; z <= L / 2 - 8; z += 18) { at(-W + 1, EH - .6, z, p); at(W - 1, EH - .6, z, p2); beam(dark, p, p2, .5, .7, N[im], 1); // trusses
      for (const sg of [-1, 1]) { at(sg * (W - 1), EH - .2, z, p); at(0, RH - 1.2, z, p2); beam(dark, p, p2, .45, .6, T[im], 1);
        for (let k = 1; k <= 3; k++) { const x = sg * (W - 1) * (1 - k / 4), yt = EH - .2 + (RH - 1 - EH) * k / 4; at(x, EH - .6, z, p); at(x, yt, z, p2); beam(dark, p, p2, .25, .25, T[im], 1); at(sg * (W - 1) * (1 - (k - 1) / 4), EH - .6, z, p); beam(dark, p, p2, .22, .22, T[im], 1); } } }
    for (let z = -L / 2 + 17; z <= L / 2 - 10; z += 18) { const wy = 15.5, wh = 5.5, wl = 11; // glazing: bright from inside, dark glass outside, and the sun it lets in
      at(sunSide * (W - 1.05), wy, z, p); put(lampL, p, m4, .2, wh, wl, 4); at(sunSide * (W + .5), wy, z, p); put(bx, p, m4, .3, wh, wl, P_GLASS);
      { at(sunSide * (W - 1.2), wy, z, p); const i = mod(im + Math.round(z / ds), n), t = sunHit(i, sAt(i), p); if (!t) continue; p2.copy(p).addScaledVector(ray, t); // one sheet per window: more would stack up when you look down the shed
        glow(va.copy(p).addScaledVector(N[im], wh / 2), vb.copy(p).addScaledVector(N[im], -wh / 2), vc.copy(p2).addScaledVector(N[im], wh / 2 + .6), vd.copy(p2).addScaledVector(N[im], -wh / 2 - .6), .03, .01); pool(hit.s, hit.th, i, 4.5, 2.6, .16); } }
    for (const e of [-1, 1]) for (let k = 0; k < 9; k++) { const sA = sAt(e < 0 ? r[0] : r[1]) - e * k * 3, kk = .16 * (1 - k / 9), kn = .16 * (1 - (k + 1) / 9), w = 13 / R[im]; // daylight spilling in at each door
      track.toWorld(sA, -w, .1, va); track.toWorld(sA, w, .1, vb); track.toWorld(sA - e * 3, -w, .1, vc); track.toWorld(sA - e * 3, w, .1, vd); glow(va, vb, vc, vd, kk, kn); }
    for (const sg of [-1, 1]) { at(sg * W, 0, -L / 2, va); at(sg * W, 0, L / 2, vb); shadow(va.x, va.z, vb.x, vb.z, 0, sg === sunSide ? EH : RH); }
    for (let i = r[0] - 14; i <= r[1] + 14; i++) noBuild[mod(i, n)] = 1; });

  /* ---- pipeline: flanges and saddles along the pipe, and a wheel of spokes on two A-frames holding up the loop ---- */
  pipes.forEach(r => { let top = r[0]; for (let i = r[0]; i <= r[1]; i++) { if (P[i].y > P[top].y) top = i; noBuild[i] = 1; }
    for (let i = r[0] + 2; i < r[1]; i += 6) { frm(i); put(ribL, p.copy(P[i]).addScaledVector(N[i], R[i]), m4, R[i] + .6, R[i] + .6, 9, P_RUST); if (P[i].y < G0 + 2 && N[i].y > .9 && i % 12 === 0) for (const sg of [-1, 1]) { local(i, sg * 9.2, 1.2, 0, p); put(bx, p, m4, 2.8, 3, 2.2, P_CONC); } }
    if (P[top].y < G0 + 40) return; const hy = (P[top].y + P[r[0]].y) / 2, cx = P[top].x, z0 = P[r[0]].z, z1 = P[r[1]].z, zm = (z0 + z1) / 2, za = Math.min(z0, z1) - 26, zb = Math.max(z0, z1) + 26;
    rod(cyl, p.set(cx, hy, za - 3), p2.set(cx, hy, zb + 3), 2.2, P_STEEL);
    for (const z of [za, zb]) { for (const sg of [-1, 1]) { beam(bx, p.set(cx, hy, z), p2.set(cx + sg * 52, G0, z), 2.6, 2.6, tkYup, P_GALV); slab(bx, cx + sg * 52, G0, G0 + 1.6, z, 9, 9, 0, P_CONC); shSeg(cx, z, hy, cx + sg * 52, z, 0, 1.6); } beam(bx, p.set(cx - 26, hy / 2, z), p2.set(cx + 26, hy / 2, z), 1.4, 1.4, tkYup, P_GALV); }
    for (let i = r[0]; i <= r[1]; i += 10) { if (P[i].y < G0 + 12) continue; va.copy(P[i]).addScaledVector(N[i], R[i]); p.set(cx, hy, lerp(zm, va.z, .7)); tmp.subVectors(va, p).normalize(); p2.copy(va).addScaledVector(tmp, -R[i] - .3); beam(bx, p, p2, .8, .8, T[i], P_GALV); }
    for (let i = r[0]; i < r[1]; i += 3) { va.copy(P[i]).addScaledVector(N[i], R[i]); vb.copy(P[i + 3]).addScaledVector(N[i + 3], R[i + 3]); shSeg(va.x, va.z, va.y - G0, vb.x, vb.z, vb.y - G0, R[i]); }
  });

  /* ---- control tower inside the bend, its base building, and a water tower by the dune: all tall enough to reach the track ---- */
  { const tx = 782, tz = 195; let t0 = sp.length; shadowOf(tx, tz, 9, 47); mark('tower', va.set(tx, G0, tz), 48, t0); // the tower itself is a landmark, its base building is plain scenery
    slab(bx, tx - 20, G0, G0 + 7, tz + 6, 26, 15, 0, P_CREAM); slab(bx, tx - 20, G0 + 7, G0 + 7.6, tz + 6, 27.5, 16.5, 0, P_ROOF); shadowOf(tx - 20, tz + 6, 26, 7.5);
    const wx = -330, wz = 342 + 80; t0 = sp.length; shadowOf(wx, wz, 19, 53); mark('watertower', va.set(wx, G0, wz), 54, t0);
    const hi = Math.round(330 / ds); frm(hi); tmp.set(b.x, 0, b.z).normalize(); va.copy(P[hi]).addScaledVector(tmp, lipX(hi) + bankW[hi * 2 + 1] + 20); va.y = G0; t0 = sp.length; shadowOf(va.x, va.z, 40, 18); mark('hangar', va, 18, t0); } // a derelict shed on the infield side of the runway, clear of the sand bank

  /* ---- windsock at the crest of the dune ---- */
  { let c = 0; for (let i = 0; i < n; i++) if (kind[i] === K_SAND && P[i].y > P[c].y) c = i; frm(c); track.surf(c, A[c], 0, p).addScaledVector(b, 1.5); p2.copy(p).addScaledVector(N[c], 9); beam(bx, p, p2, .22, .22, T[c], P_GALV);
    va.copy(p2).addScaledVector(T[c], -4.5).addScaledVector(N[c], -.9); o.position.copy(p2).add(va).multiplyScalar(.5); o.quaternion.setFromUnitVectors(tkYup, tmp.subVectors(va, p2).normalize()); o.scale.set(.75, 4.6, .75); push(cyl, P_SOCK); }

  /* ---- the boneyard: parked wrecks in rows, a line of cut-off tail fins, spare hangars, fuel tanks. All more than 40 m from any open lip. ---- */
  const far = (x, z, d) => { for (let i = 0; i < n; i += 4) if (Math.hypot(P[i].x - x, P[i].z - z) < d + (open(i) ? lipX(i) + Math.max(bankW[i * 2], bankW[i * 2 + 1]) + 44 : R[i] + 14)) return false; return true; };
  const wreck = (x, z, a, sc, v) => { // a derelict airliner: v 0 whole, 1 wings gone, 2 tail section only
    const r = 3.3 * sc, L = 46 * sc, ca = Math.cos(a), sa = Math.sin(a), hc = [P_WHITE, P_ALU, P_CREAM, P_WHITE][(tkRnd() * 4) | 0], fc = [6, 7, 8, 9, 2][(tkRnd() * 5) | 0], y = G0 + r * (v ? .82 : 1.5), at = (d, sd, h, out) => out.set(x + ca * d - sa * sd, y + h, z + sa * d + ca * sd);
    const f0 = -L / 2, f1 = v === 2 ? -L * .12 : L / 2; rod(cyl, at(f0, 0, 0, p), at(f1, 0, 0, p2), r, hc); // nose towards +d
    if (v < 2) { o.position.copy(at(f1, 0, 0, p)); o.rotation.set(0, -a, 0); o.scale.set(r * 2.1, r, r); push(sph, hc); }
    o.position.copy(at(f0, 0, .25 * r, p)); o.rotation.set(0, -a, 0); o.scale.set(r * 3.4, r * .8, r * .85); push(sph, hc);
    beam(bx, at(f0 + 1 * sc, 0, r * .6, p), at(f0 - 4.5 * sc, 0, r + 9.5 * sc, p2), .5 * sc, 7.5 * sc, va.set(ca, 0, sa), fc); // fin
    for (const sg of [-1, 1]) { beam(bx, at(f0 + 1.5 * sc, sg * r * .5, r * .3, p), at(f0 - 2 * sc, sg * 8.5 * sc, r * .5, p2), 4.2 * sc, .35 * sc, tkYup, hc);
      if (!v) { beam(bx, at(3 * sc, sg * r * .7, -r * .45, p), at(-6 * sc, sg * 21 * sc, -r * .1, p2), 8.5 * sc, .7 * sc, tkYup, P_ALU); if (tkRnd() < .6) rod(cyl, at(2.5 * sc, sg * 8 * sc, -r * .95, p), at(-2.2 * sc, sg * 8 * sc, -r * .95, p2), 1.25 * sc, P_STEEL); } }
    if (!v) for (const d of [f1 - 5 * sc, -2 * sc]) slab(bx, x + ca * d, G0, y - r * .7, z + sa * d, .8 * sc, .8 * sc, -a, P_STEEL);
    at(f0, 0, 0, p); at(f1 + (v < 2 ? r * 2 : 0), 0, 0, p2); shadow(p.x, p.z, p2.x, p2.z, 0, y - G0 + r); at(f0 - 4.5 * sc, 0, 0, p2); shadow(p.x, p.z, p2.x, p2.z, y - G0 + r, y - G0 + r + 9.5 * sc);
    if (!v) { at(-1.5 * sc, -21 * sc, 0, p); at(-1.5 * sc, 21 * sc, 0, p2); shadow(p.x, p.z, p2.x, p2.z, y - G0 - r * .4, y - G0 - r * .2); } };
  for (const [z, x0, x1, a0] of [[116, -430, 400, 1.02], [226, -430, 610, 2.12], [-124, -520, 330, 1.02], [458, -80, 330, 2.12]]) for (let x = x0; x <= x1; x += 74) { const zz = z + (tkRnd() - .5) * 10; if (far(x, zz, 26)) wreck(x + (tkRnd() - .5) * 8, zz, a0 + (tkRnd() - .5) * .16, .9 + tkRnd() * .35, tkRnd() < .5 ? 0 : tkRnd() < .6 ? 1 : 2); }
  for (let x = -330; x <= 250; x += 29) { const z = -212 + (tkRnd() - .5) * 4, h = 15 + tkRnd() * 6, c = [6, 7, 8, 9, 2, 8][(tkRnd() * 6) | 0]; if (!far(x, z, 10)) continue; // fins cut off and stood in a line
    beam(bx, p.set(x, G0, z), p2.set(x - h * .45, G0 + h, z), 1, h * .62, va.set(1, 0, 0), c); slab(bx, x - 1, G0, G0 + 1.4, z, 9, 4, 0, P_STEEL); shadow(x + 4, z, x - h * .45 - 4, z, 0, h); }
  for (const [x, z, l] of [[560, 500, 90], [420, 506, 70], [270, 560, 80]]) { slab(bx, x, G0, G0 + 12, z, l, 44, 0, P_WALL); rod(cyl, p.set(x - l / 2, G0 + 12, z), p2.set(x + l / 2, G0 + 12, z), 9, P_ROOF, 22); slab(bx, x - l / 2 - .3, G0, G0 + 11, z, .5, 30, 0, P_STEEL); shadow(x - l / 2, z, x + l / 2, z, 0, 21); }
  for (const [x, z] of [[400, -96], [448, -100], [424, -142]]) { rod(cyl, p.set(x, G0, z), p2.set(x, G0 + 13, z), 19, P_WHITE); rod(cyl, p.set(x, G0 + 13, z), p2.set(x, G0 + 13.6, z), 19.4, P_RUST); shadowOf(x, z, 38, 13); }
  /* ---- dunes close by and mesas on the horizon ---- */
  for (let k = 0, made = 0; k < 400 && made < 34; k++) { const a = tkRnd() * 6.283, d = 420 + tkRnd() * 1250, x = 90 + Math.cos(a) * d, z = 171 + Math.sin(a) * d * .85, rx = 70 + tkRnd() * 190, rz = rx * (.5 + tkRnd() * .5), h = 7 + tkRnd() * tkRnd() * 34;
    if (!far(x, z, rx + 40) || Math.abs(x) < 720 && z > -260 && z < 600) continue; o.position.set(x, G0 - h * .15, z); o.rotation.set(0, tkRnd() * 3.1, 0); o.scale.set(rx, h, rz); push(sph, P_SAND); made++; }
  for (let k = 0; k < 26; k++) { const a = k / 26 * 6.283 + tkRnd() * .2, d = 1380 + tkRnd() * 420, x = 90 + Math.cos(a) * d, z = 171 + Math.sin(a) * d, w = 110 + tkRnd() * 230, h = 60 + tkRnd() * tkRnd() * 190, c = 13 + ((tkRnd() * 3) | 0);
    o.position.set(x, G0 + h / 2, z); o.rotation.set(0, tkRnd() * 3.1, 0); o.scale.set(w, h, w * (.5 + tkRnd() * .6)); push(mesa, c); o.position.y = G0 + h * .16; o.scale.set(w * 1.5, h * .32, o.scale.z * 1.55); push(mesa, 15); }

  /* ---- speed pads: painted arrows, no glow ---- */
  track.pads = tkMakePads(track); for (const pd of track.pads) kit.floor(pd.s, pd.th, pd.len, pd.r * 2, TKD_PAD);

  /* ---- commit: instanced meshes, light shafts, shadows, signs ---- */
  const inst = (g, mat, list, pal) => kit.inst(grp, g, mat, list, pal);
  inst(tkBox, tkLit, bx, tkPAL); inst(tkCyl, tkLit, cyl, tkPAL); inst(tkSph, tkLit, sph, tkPAL); inst(tkMesa, tkRock, mesa, tkPAL); inst(tkBox, tkUnlit, dark, tkUPAL); inst(tkRib, tkUnlit, rib, tkUPAL); inst(tkRib, tkLit, ribL, tkPAL); inst(tkBox, tkGlow, lampL, tkLAMP);
  track.lamps = inst(tkBox, tkGlow, lamps, tkHOT); track.lampKey = -1; track.lampIdle = tkLampOff; // in daylight the gate lamps are dark glass until the countdown lights them
  const flat = (arr, mat, cols, order) => { const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.Float32BufferAttribute(arr, 3)); if (cols) g.setAttribute('color', new T3.Float32BufferAttribute(cols, 3)); const m = new T3.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = order; grp.add(m); return g.attributes.position; };
  const shPos = flat(sp, tkShadowMat, null, 1); flat(lp, tkLightMat, lc, 3);
  // a landmark's shadow can be lifted off the ground and laid back (the 'frame' handler below does it when the destruct target falls or is reset)
  for (const lm of marks) { const set = on => { for (let i = lm.from; i < lm.to; i++) shPos.array[i] = on ? sp[i] : 0; shPos.needsUpdate = true; }; lm.hide = () => set(false); lm.show = () => set(true); }
  kit.signMesh(grp, canvasTex(1024, 1024, g => tkDrawDesertAtlas(g, track)), 1, g => tkDrawDesertAtlas(g, track));

  /* ---- alternate routes: the same surfaces as the main track, drawn just proud of it where the two lie together ---- */
  tkRoutes(track, grp, { night: false, mats: KT.map(k => { const m = mats[k].clone(); m.polygonOffset = true; m.polygonOffsetFactor = m.polygonOffsetUnits = -1; return m; }), bank: tkMatte(tkSandTex), scrap: new T3.MeshLambertMaterial({ color: 0x7a3f24 }),
    skin: { [K_ALU]: new T3.MeshStandardMaterial({ map: tkSkinTex, alphaTest: .5, roughness: .7, metalness: .1 }), [K_PIPE]: new T3.MeshStandardMaterial({ map: tkPipeTex, roughness: .85, metalness: .2 }) },
    shade: (u, i) => lerp(1, .36, clamp((u.A[i] - 2.2) / .9, 0, 1)),
    uv: (u, i, th, out) => { const k = u.kinds[i], s = i * u.ds; if (k === K_ALU) out.set(th / (2 * PI) + .5, s / 5); else if (k === K_PIPE) out.set(th / (2 * PI) * 4, s / 10); else { const w = k === K_FLOOR ? 12 : k === K_SAND ? 14 : 16; out.set(th * u.R[i] / w + .5, s / w); } return out; } });

  /* ---- for the destructible scenery module: stretches of open channel whose 3 m to 40 m margins hold nothing of mine ---- */
  track.clear = runs(i => A[i] < 1.45 && !noBuild[i] && N[i].y > .9 && Math.max(bankW[i * 2], bankW[i * 2 + 1]) < 13, 16).map(r => [sAt(r[0]), sAt(r[1])]);
  return grp;
}
// keep the sky centred on whichever camera is about to render, so the dome never clips or shows parallax
SD.on('view', v => { if (track && track.sky) track.sky.position.copy(v.cam.position); });
// the shadow of a landmark whose destruct target has fallen leaves the ground, and returns when the target is reset. SD.targets lists landmark structures first, in landmark order.
SD.on('frame', () => { const L = track && track.landmarks, tg = SD.targets; if (!L) return;
  for (let k = 0; k < L.length; k++) { const m = L[k], t = tg && tg[k], up = !(t && t.kind === m.kind && t.alive === false); if (up !== m.up) { m.up = up; if (up) m.show(); else m.hide(); } } });
