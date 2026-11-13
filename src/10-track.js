/* ================= track =================
   Centreline spline with parallel-transport frames. Cross-section is a circular arc of radius R spanning
   angle -A..A around the bottom (A = PI is a closed tube). Cars live in track space: s along, th around. */
function buildTrack(def) {
  const raw = def.pts;
  const curve = new T3.CatmullRomCurve3(raw.map(c => V(c[0], c[1], c[2])), true, 'centripetal');
  curve.arcLengthDivisions = 6000;
  const len = curve.getLength(), n = Math.round(len / 2.5), ds = len / n;
  const P = curve.getSpacedPoints(n).slice(0, n), T = [], N = [], K = [], R = new Float32Array(n), A = new Float32Array(n), sect = new Uint8Array(n);
  for (let i = 0; i < n; i++) T[i] = P[(i + 1) % n].clone().sub(P[(i - 1 + n) % n]).normalize();
  const perp = (v, t) => v.addScaledVector(t, -v.dot(t)).normalize();
  N[0] = perp(V(0, 1, 0), T[0]);
  for (let i = 1; i < n; i++) N[i] = perp(N[i - 1].clone(), T[i]);
  const back = perp(N[n - 1].clone(), T[0]), twist = Math.atan2(T[0].dot(V().crossVectors(back, N[0])), back.dot(N[0]));
  for (let i = 0; i < n; i++) N[i].applyAxisAngle(T[i], twist * i / n);
  for (let i = 0; i < n; i++) K[i] = T[(i + 1) % n].clone().sub(T[(i - 1 + n) % n]).multiplyScalar(.5 / ds);
  // profile keys at the sample nearest each control point
  const at0 = raw.map(c => { const p = V(c[0], c[1], c[2]); let b = 0, bd = 1e9; for (let i = 0; i < n; i++) { const d = P[i].distanceToSquared(p); if (d < bd) { bd = d; b = i; } } return b; });
  const names = []; let cur = 0;
  raw.forEach((c, k) => {
    if (c[5]) { names.push([c[5], c[6]]); cur = names.length - 1; }
    const c2 = raw[(k + 1) % raw.length], i0 = at0[k]; let i1 = at0[(k + 1) % raw.length]; if (i1 <= i0) i1 += n;
    for (let i = i0; i < i1; i++) { let f = (i - i0) / (i1 - i0); f = f * f * (3 - 2 * f); R[i % n] = lerp(c[3], c2[3], f); A[i % n] = lerp(c[4], c2[4], f); sect[i % n] = cur; }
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



function buildWorld(track) {
  const grp = new T3.Group();
  const { n, P, T, N, R, A, len } = track, M = 36, rows = n + 1, cols = M + 1;
  const pos = new Float32Array(rows * cols * 3), nor = new Float32Array(rows * cols * 3), uv = new Float32Array(rows * cols * 2), idx = new Uint32Array(n * M * 6);
  const vT = Math.round(len / 40), b = V(), p = V();
  for (let r = 0; r < rows; r++) {
    const i = r % n; b.crossVectors(T[i], N[i]);
    for (let j = 0; j <= M; j++) {
      const th = -A[i] + 2 * A[i] * j / M, c = Math.cos(th), s = Math.sin(th), o = r * cols + j;
      track.surf(i, th, 0, p); pos.set([p.x, p.y, p.z], o * 3);
      nor.set([c * N[i].x - s * b.x, c * N[i].y - s * b.y, c * N[i].z - s * b.z], o * 3);
      uv.set([th / (2 * PI) * 6, r / n * vT], o * 2);
    }
  }
  for (let r = 0, k = 0; r < n; r++) for (let j = 0; j < M; j++) { const a = r * cols + j, c = a + cols; idx.set([a, c, a + 1, a + 1, c, c + 1], k); k += 6; }
  const geo = new T3.BufferGeometry();
  geo.setAttribute('position', new T3.BufferAttribute(pos, 3)); geo.setAttribute('normal', new T3.BufferAttribute(nor, 3)); geo.setAttribute('uv', new T3.BufferAttribute(uv, 2)); geo.setIndex(new T3.BufferAttribute(idx, 1));
  grp.add(new T3.Mesh(geo, new T3.MeshStandardMaterial({ map: concrete, emissiveMap: glow, emissive: 0xffffff, emissiveIntensity: 1.5, roughness: .4, metalness: .15, side: T3.DoubleSide })));

  // lip rails on open channel: cyan on the left, sodium on the right
  const rp = [], rc = [], q = [V(), V(), V(), V()], cols2 = [[.35, 2.6, 2.8], [3, 1.5, .3]];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n; if (A[i] > 3 || A[j] > 3) continue;
    for (let sd = 0; sd < 2; sd++) {
      const sg = sd ? 1 : -1; track.surf(i, sg * A[i], 0, q[0]); track.surf(i, sg * A[i], .9, q[1]); track.surf(j, sg * A[j], 0, q[2]); track.surf(j, sg * A[j], .9, q[3]);
      for (const k of [0, 2, 1, 1, 2, 3]) { rp.push(q[k].x, q[k].y, q[k].z); rc.push(...cols2[sd]); }
    }
  }
  const rg = new T3.BufferGeometry(); rg.setAttribute('position', new T3.Float32BufferAttribute(rp, 3)); rg.setAttribute('color', new T3.Float32BufferAttribute(rc, 3));
  grp.add(new T3.Mesh(rg, new T3.MeshBasicMaterial({ vertexColors: true, side: T3.DoubleSide })));

  // instanced dressing
  const o = new T3.Object3D(), m4 = new T3.Matrix4(), rings = [], posts = [], heads = [], pyl = [];
  const put = (list, px, basis, sx, sy, sz, col) => { o.position.copy(px); o.quaternion.setFromRotationMatrix(basis); o.scale.set(sx, sy, sz); o.updateMatrix(); list.push([o.matrix.clone(), col]); };
  for (let i = 0; i < n; i++) {
    b.crossVectors(T[i], N[i]); m4.makeBasis(b, N[i], T[i]);
    if (i % 16 === 0 && A[i] > 3.1) put(rings, p.copy(P[i]).addScaledVector(N[i], R[i]), m4, R[i] - .12, R[i] - .12, 1, (i / 16) % 3 ? 0 : 1);
    if (i % 16 === 8 && A[i] < 2.2) for (const sg of [-1, 1]) {
      track.surf(i, sg * A[i], 0, p); put(posts, p.clone().addScaledVector(N[i], 4), m4, .4, 8, .4, 0);
      put(heads, p.clone().addScaledVector(N[i], 8).addScaledVector(b, -sg * 1.4), m4, 3.2, .3, .7, sg < 0 ? 0 : 1);
    }
    if (i % 20 === 0 && N[i].y > .85 && P[i].y > -62) { const h = P[i].y + 69.5; put(pyl, p.set(P[i].x, P[i].y - .5 - h / 2, P[i].z), m4.identity(), 5, h, 5, 0); }
  }
  const HOT = [new T3.Color(.3, 2.6, 2.8), new T3.Color(3.2, 1.5, .3)];
  const inst = (g, mat, list, colored) => { const m = new T3.InstancedMesh(g, mat, list.length); list.forEach((e, i) => { m.setMatrixAt(i, e[0]); if (colored) m.setColorAt(i, HOT[e[1]]); }); m.frustumCulled = false; grp.add(m); };
  const box = new T3.BoxGeometry(1, 1, 1), dark = new T3.MeshStandardMaterial({ color: 0x1b2226, roughness: .7, metalness: .3 });
  inst(new T3.TorusGeometry(1, .016, 6, 56), new T3.MeshBasicMaterial(), rings, true);
  inst(box, dark, posts); inst(box, new T3.MeshBasicMaterial(), heads, true); inst(box, dark, pyl);

  // start gantry
  const l0 = V(), l1 = V(); track.surf(0, -A[0], 8, l0); track.surf(0, A[0], 8, l1);
  const bar = new T3.Mesh(box, new T3.MeshBasicMaterial({ color: new T3.Color(1.6, 2.4, 2.5) }));
  bar.position.copy(l0).add(l1).multiplyScalar(.5); bar.scale.set(l0.distanceTo(l1), .5, .5); bar.lookAt(bar.position.clone().add(T[0])); grp.add(bar);

  // drowned skyline + flood water
  const win = canvasTex(64, 128, (g, w, h) => { g.fillStyle = '#05080a'; g.fillRect(0, 0, w, h); for (let y = 2; y < h; y += 4) for (let x = 2; x < w; x += 4) if (rnd() < .22) { g.fillStyle = rnd() < .7 ? '#ffb45a' : rnd() < .5 ? '#7fe9ee' : '#e6f2f4'; g.fillRect(x, y, 2, 2); } });
  win.magFilter = T3.NearestFilter; win.encoding = T3.sRGBEncoding;
  const sky = new T3.InstancedMesh(box, new T3.MeshBasicMaterial({ map: win, color: new T3.Color(1.5, 1.5, 1.5) }), 240);
  for (let i = 0; i < 240; i++) {
    const a = rnd() * PI * 2, d = 900 + rnd() * 900, h = 90 + rnd() * rnd() * 520, w = 40 + rnd() * 90;
    o.position.set(80 + Math.cos(a) * d, -70 + h / 2, 350 + Math.sin(a) * d * .8); o.quaternion.identity(); o.rotation.y = rnd() * PI; o.scale.set(w, h, w); o.updateMatrix(); sky.setMatrixAt(i, o.matrix);
  }
  sky.frustumCulled = false; grp.add(sky);
  const water = new T3.Mesh(new T3.PlaneGeometry(6000, 6000), new T3.MeshStandardMaterial({ color: 0x06090b, roughness: .25, metalness: .7 }));
  water.rotation.x = -PI / 2; water.position.y = -70; grp.add(water);
  return grp;
}


/* track definitions: pts are [x, y, z, R, A, name?, note?]. R = cross-section radius, A = half-angle of surface (PI = closed pipe) */
SD.trackDefs.push({ id: 'outfall9', name: 'OUTFALL 9', pts: (() => {
  const raw = [
    [0, 0, 0, 16, 1.15, 'HEADWORKS', 'Open channel'], [250, 0, 0, 16, 1.15],
    [480, -6, 30, 12, PI, 'INTERCEPTOR TUNNEL', 'Closed pipe · ceiling is road'], [650, -18, 140, 11, PI], [700, -30, 330, 11, PI], [640, -30, 520, 12, PI],
    [500, -22, 625, 15, 1.0, 'THE SIPHON', 'Vertical loop · 120 m'], [370, -22, 640, 14, .95]];
  for (let k = 0; k <= 8; k++) { const a = k * PI / 4; raw.push([250 - 60 * Math.sin(a), -22 + 60 * (1 - Math.cos(a)), 640 + 5 * k, 14, .95]); }
  raw.push([130, -22, 680, 14, .95], [-150, -22, 700, 16, 1.15, 'LOW SPILLWAY', 'Open channel'], [-380, -10, 640, 16, 1.15],
    [-520, 10, 480, 12, PI, 'RISER', 'Closed pipe · climbing'], [-540, 25, 280, 11, PI],
    [-460, 32, 100, 14, 1.2, 'OUTFALL DROP', 'Open channel · crest'], [-300, 10, 10, 16, 1.15], [-150, 1, -4, 16, 1.15]);
  return raw; })() });
SD.loadTrack = i => {
  const def = SD.trackDefs[i]; if (!def.built) { def.built = buildTrack(def); def.built.group = buildWorld(def.built); }
  if (track) scene.remove(track.group); track = SD.track = def.built; scene.add(track.group); SD.cfg.track = i; SD.hazards.length = 0; SD.emit('track', track); return track;
};
