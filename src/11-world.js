/* ================= world: tunnel mesh, dressing, signage, landmarks, speed pads =================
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

function buildWorld(track) {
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
  for (let r = 0, k = 0; r < n; r++) for (let j = 0; j < M; j++) { const a = r * cols + j, c = a + cols; idx.set([a, c, a + 1, a + 1, c, c + 1], k); k += 6; }
  const geo = new T3.BufferGeometry();
  geo.setAttribute('position', new T3.BufferAttribute(pos, 3)); geo.setAttribute('normal', new T3.BufferAttribute(nor, 3)); geo.setAttribute('uv', new T3.BufferAttribute(uv, 2)); geo.setIndex(new T3.BufferAttribute(idx, 1));
  grp.add(new T3.Mesh(geo, new T3.MeshStandardMaterial({ map: concrete, emissiveMap: glow, emissive: 0xffffff, emissiveIntensity: 1.5, roughness: .4, metalness: .15, side: T3.DoubleSide })));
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
    const c = SD.cars[k]; if (!c.on || c.surge > .9) continue;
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
  for (let k = 0; k < L.count; k++) L.setColorAt(k, key === 6 ? tkHOT[0] : key === 7 ? tkHOT[4] : k < key ? tkHOT[2] : tkHOT[5]);
  L.instanceColor.needsUpdate = true;
});
