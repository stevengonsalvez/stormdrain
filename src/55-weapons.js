/* ================= weapons: pickups, seven powers, seekers, rockets, mines =================
   Everything is simulated in track space (s along, th around) on the 'step' event and drawn on 'frame' from three pooled
   instanced meshes: pickup signs (a disc in the power's colour carrying its HUD glyph, turned to each view's camera), pickup docks,
   and one fresnel "orb" mesh that draws eel segments, fatbergs, shield bubbles, flashes and shock domes. No lights, no per-frame allocation.
   A pickup shows the power it gives: `id` is rolled from the spawn weights (`w` on each item) when it appears and again each time it comes back.
   Publishes: SD.pickups, SD.items, SD.wp. Car fields: item (the power the fire button uses), item2 (the one waiting behind it), shield (seconds left), warn (seconds until a seeker lands),
   lock (the car a held seeker is locked on, or null), slow (seconds of slowed time left), slowing (seconds its own slow-mo has left to run).
   Emits: 'pickup' (car, id), 'fire' (car, id), 'hit' (victim, ownerCar, kind), 'absorb' (shielded car, ownerCar, kind), 'explosion' (pos, radius, ownerCar). */
const wpK = { respawn: 6, take: 3.1, eelV: 150, eelLife: 6, eelRange: 320, eelHit: 3.4, eelTurn: 34, rktV: 230, rktLife: 2.2, rktHit: 4, mineLife: 30, mineHit: 3.3, mineBlast: 7, shock: 30,
  shield: 8, slow: 3.5, surge: 2.6, pop: 9, brake: .85, drag: 2.8, spin: 8, imm: 2, airMax: 1.6, keepV: 55, softDrag: 2, kick: 1, kickV: 50, ringT: .5 };
const wpA = V(), wpB = V(), wpC = V(), wpI = V(), wpFr = { p: V(), t: V(), n: V(), b: V(), k: V(), R: 0, A: 0, i: 0 };
const wpGap = (a, b) => mod(b - a + track.len / 2, track.len) - track.len / 2; // signed metres along the track from a to b
const wpSfx = (name, gain, pos) => { if (SD.state === 'drive' || SD.state === 'results') SD.sfx(name, gain, pos); };

/* ---------- orb mesh: additive spheres with a per-instance colour and rim amount (0 = soft glow ball, 1 = thin shell, 2 = bubble with a faint fill) ---------- */
const wpN = 256, wpFxAttr = new T3.InstancedBufferAttribute(new Float32Array(wpN * 4), 4), wpOrbGeo = new T3.SphereGeometry(1, 32, 20);
wpFxAttr.setUsage(T3.DynamicDrawUsage); wpOrbGeo.setAttribute('aFx', wpFxAttr);
const wpOrb = new T3.InstancedMesh(wpOrbGeo, new T3.ShaderMaterial({
  // vIn fades an orb out as the camera gets close to it or inside it, so a blast passing over a view never whites it out
  vertexShader: 'attribute vec4 aFx; varying vec3 vN; varying vec3 vV; varying vec4 vFx; varying float vIn; void main(){ vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.); vN = normal; vV = cameraPosition - w.xyz; vFx = aFx; float cd = distance(cameraPosition, instanceMatrix[3].xyz); vIn = min(smoothstep(.9, 1.8, cd / instanceMatrix[0][0]), smoothstep(2., 8., cd)); gl_Position = projectionMatrix * viewMatrix * w; }',
  fragmentShader: 'varying vec3 vN; varying vec3 vV; varying vec4 vFx; varying float vIn; void main(){ float f = 1. - abs(dot(normalize(vN), normalize(vV))); float a = mix(pow(1. - f, 3.), .03 + .12 * max(vFx.a - 1., 0.) + pow(f, 3.2), min(vFx.a, 1.)); gl_FragColor = vec4(vFx.rgb * a * vIn, 1.); }',
  transparent: true, blending: T3.AdditiveBlending, depthWrite: false, side: T3.DoubleSide }), wpN);
wpOrb.instanceMatrix.setUsage(T3.DynamicDrawUsage); wpOrb.frustumCulled = false; wpOrb.count = 0; scene.add(wpOrb);
const wpMat = wpOrb.instanceMatrix.array, wpFxA = wpFxAttr.array; let wpOn = 0;
function wpPut(p, sc, r, g, b, rim) { // queue one orb for this frame
  if (wpOn >= wpN || sc <= 0) return; const o = wpOn * 16, q = wpOn * 4; wpOn++;
  wpMat[o] = wpMat[o + 5] = wpMat[o + 10] = sc; wpMat[o + 12] = p.x; wpMat[o + 13] = p.y; wpMat[o + 14] = p.z; wpMat[o + 15] = 1;
  wpFxA[q] = r; wpFxA[q + 1] = g; wpFxA[q + 2] = b; wpFxA[q + 3] = rim;
}

/* ---------- pickups: rows across the channel, on walls and ceilings inside closed pipe ---------- */
const wpPN = 72, wpPk = SD.pickups = []; let wpSoft = new Uint8Array(1); // wpSoft[i] = 1 where the track is about to go vertical or inverted (a loop)
const wpDock = new T3.InstancedMesh(new T3.RingGeometry(1.2, 1.55, 6), new T3.MeshBasicMaterial({ transparent: true, blending: T3.AdditiveBlending, depthWrite: false, side: T3.DoubleSide }), wpPN);
wpDock.setColorAt(0, new T3.Color(0, 0, 0)); wpDock.instanceMatrix.setUsage(T3.DynamicDrawUsage); wpDock.instanceColor.setUsage(T3.DynamicDrawUsage); wpDock.frustumCulled = false; wpDock.count = 0; scene.add(wpDock);
/* pickup signs: one camera-facing disc per pickup, in the power's colour with the power's glyph cut out of it in ink. One instanced draw.
   The vertex shader turns the disc to whichever camera is rendering (so every split-screen view gets its own facing) and, past the distance where the
   real disc would drop under uS.y pixels, grows it to hold that size, up to the pickup's own `big` metres across: a row reads as colours and marks from about 80 m out.
   The glyph atlas (wpIconTex, further down, once the glyphs exist) has room for 8 powers. */
const wpSgP = new T3.InstancedBufferAttribute(new Float32Array(wpPN * 4), 4), wpSgN = new T3.InstancedBufferAttribute(new Float32Array(wpPN * 4), 4), wpSgC = new T3.InstancedBufferAttribute(new Float32Array(wpPN * 4), 4);
const wpSgGeo = new T3.InstancedBufferGeometry().copy(new T3.CircleGeometry(1, 32)); wpSgGeo.instanceCount = 0;
for (const a of [wpSgP, wpSgN, wpSgC]) a.setUsage(T3.DynamicDrawUsage); wpSgGeo.setAttribute('aP', wpSgP); wpSgGeo.setAttribute('aN', wpSgN); wpSgGeo.setAttribute('aC', wpSgC);
const wpSgMat = new T3.ShaderMaterial({ uniforms: { tI: { value: null }, uG: { value: 1 }, uS: { value: new T3.Vector3(720, 34, 2.1) } }, // uS: view height in px, smallest size in px, real diameter in metres
  // aP: foot of the pickup on the surface + glyph cell, aN: surface normal + scale, aC: colour + the largest diameter it may grow to (set by how close its row neighbours are)
  vertexShader: 'attribute vec4 aP; attribute vec4 aN; attribute vec4 aC; uniform vec3 uS; varying vec2 vUv; varying vec3 vC; varying float vK; void main(){ float d = max(1., -(viewMatrix * vec4(aP.xyz, 1.)).z); float r = .5 * clamp(uS.y * d * 2. / (projectionMatrix[1][1] * uS.x), uS.z, aC.w) * aN.w; vec4 mv = viewMatrix * vec4(aP.xyz + aN.xyz * (r + .2), 1.); mv.xy += position.xy * r; vUv = position.xy; vC = aC.rgb; vK = aP.w; gl_Position = projectionMatrix * mv; }',
  fragmentShader: 'uniform sampler2D tI; uniform float uG; varying vec2 vUv; varying vec3 vC; varying float vK; void main(){ vec2 q = clamp(vUv / 1.8 + .5, 0., 1.); float a = texture2D(tI, vec2((vK + q.x) / 8., q.y)).r * step(abs(vUv.x), .9) * step(abs(vUv.y), .9); vec3 ink = vec3(.01, .014, .018); vec3 c = mix(mix(vC * uG, ink, a), ink, smoothstep(.88, .92, length(vUv))); gl_FragColor = vec4(c, 1.); }' });
const wpSign = new T3.Mesh(wpSgGeo, wpSgMat); wpSign.frustumCulled = false; scene.add(wpSign);
function wpPickupAt(tr, s, th, sMain) { // tr is the main track or a spur (then s is metres along the spur and sMain where that falls on the main track)
  const f = tr.at(s, wpFr), c = Math.cos(th), sn = Math.sin(th), p = { s: sMain === undefined ? s : sMain, br: sMain === undefined ? 0 : tr.k + 1, th, on: true, id: wpIds[0], k: 0, row: -1, big: 6.5, t: 0, pop: 1, ph: (s * .37 + th * 1.9) % 6.283, pos: V(), base: V(), n: V(), tn: f.t.clone(), lt: V() };
  p.n.copy(f.n).multiplyScalar(c).addScaledVector(f.b, -sn); p.lt.copy(f.n).multiplyScalar(sn).addScaledVector(f.b, c);
  tr.toWorld(s, th, 1.4, p.pos); tr.toWorld(s, th, .1, p.base); return p;
}
function wpBuild(tr) { // deterministic per track: a row of 3 or 4 every 300 to 500 m, clear of the start grid
  let sd = 1 + Math.round(tr.len * 7) % 99991; const rand = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  const rows = Math.max(1, Math.round(tr.len / 400)), gap = tr.len / rows, jit = clamp(Math.min(gap - 300, 500 - gap), 0, 40); wpPk.length = 0;
  for (let r = 0; r < rows && wpPk.length + 4 <= wpPN; r++) {
    const s = mod(150 + r * gap + (rand() - .5) * jit, tr.len), A = tr.at(s, wpFr).A, closed = A >= PI - .02, kind = r % 3; let n, th0, dth;
    if (!closed) { n = 3 + (rand() < .5 ? 1 : 0); th0 = -A * .72; dth = 2 * A * .72 / (n - 1); } // spread across the channel, up the banks
    else if (kind === 0) { n = 4; th0 = -3 * PI / 4; dth = PI / 2; } // low walls and high walls
    else if (kind === 1) { n = 4; th0 = -PI / 2; dth = PI / 2; } // floor, both walls, ceiling
    else { n = 3; th0 = PI - .5; dth = .5; } // ceiling arc
    for (let k = 0; k < n; k++) { const p = wpPickupAt(tr, s, mod(th0 + k * dth + PI, 2 * PI) - PI); p.row = r; wpPk.push(p); }
  }
  for (const sp of tr.spurs || []) { const b = sp.def.bait; if (b && wpPk.length < wpPN) wpPk.push(wpPickupAt(sp, b[0], b[1], sp.sOf(b[0]))); } // bait: one pickup inside each alternate route that asks for it
  // how far a sign may grow with distance: as wide as it can get before it would touch a neighbour in its row (the signs lean in towards the pipe axis as they grow)
  for (const p of wpPk) { if (p.row < 0) continue; let D = 6.5;
    for (; D > 2.1; D -= .2) { let ok = true; for (const q of wpPk) if (q !== p && q.row === p.row && wpA.copy(p.base).addScaledVector(p.n, D / 2).distanceTo(wpB.copy(q.base).addScaledVector(q.n, D / 2)) < D * 1.05) ok = false; if (ok) break; }
    p.big = Math.max(D, 2.1); }
  wpDock.count = wpSgGeo.instanceCount = wpPk.length;
  // a car hit on the way into a loop keeps enough speed to finish it: mark every sample with steep or inverted floor in the next 260 m
  const look = Math.round(260 / tr.ds); wpSoft = new Uint8Array(tr.n); let run = 0;
  for (let i = 2 * tr.n - 1; i >= 0; i--) { run = tr.N[i % tr.n].y < .35 ? look : run - 1; if (run > 0) wpSoft[i % tr.n] = 1; }
}
function wpCols(m, o, x, y, z, sx, sy, sz, p, h) { // write a 4x4: scaled basis columns x y z, origin p lifted h along y
  m[o] = x.x * sx; m[o + 1] = x.y * sx; m[o + 2] = x.z * sx; m[o + 3] = 0; m[o + 4] = y.x * sy; m[o + 5] = y.y * sy; m[o + 6] = y.z * sy; m[o + 7] = 0;
  m[o + 8] = z.x * sz; m[o + 9] = z.y * sz; m[o + 10] = z.z * sz; m[o + 11] = 0; m[o + 12] = p.x + y.x * h; m[o + 13] = p.y + y.y * h; m[o + 14] = p.z + y.z * h; m[o + 15] = 1;
}
function wpDrawPickups(dt) {
  const dm = wpDock.instanceMatrix.array, dc = wpDock.instanceColor.array, P = wpSgP.array, N = wpSgN.array, C = wpSgC.array, t = SD.time;
  for (let i = 0; i < wpPk.length; i++) {
    const p = wpPk[i], col = wpTint[p.k], bob = Math.sin(t * 3 + p.ph) * .16, o = i * 4, q = i * 3, lit = 2.2 * p.pop, dim = .22 * (1 - p.pop); p.pop += ((p.on ? 1 : 0) - p.pop) * Math.min(1, dt * 9);
    P[o] = p.base.x + p.n.x * bob; P[o + 1] = p.base.y + p.n.y * bob; P[o + 2] = p.base.z + p.n.z * bob; P[o + 3] = p.k; N[o] = p.n.x; N[o + 1] = p.n.y; N[o + 2] = p.n.z; N[o + 3] = p.pop;
    C[o] = col.r; C[o + 1] = col.g; C[o + 2] = col.b; C[o + 3] = p.big; dc[q] = col.r * lit + dim; dc[q + 1] = col.g * lit + dim; dc[q + 2] = col.b * lit + dim; // an empty dock goes grey: it does not say what comes back
    const d = .5 + .5 * p.pop; wpCols(dm, i * 16, p.tn, p.lt, p.n, d, d, d, p.base, 0);
    if (p.pop > .05) wpPut(wpC.copy(p.pos).addScaledVector(p.n, bob), 1.75 * p.pop, col.r * 1.5, col.g * 1.5, col.b * 1.5, 1);
  }
  wpDock.instanceMatrix.needsUpdate = wpDock.instanceColor.needsUpdate = wpSgP.needsUpdate = wpSgN.needsUpdate = wpSgC.needsUpdate = true;
}
const wpW = new Float32Array(8);
function wpRoll(p) { // which power a pickup shows next: spawn weights, minus whatever its lit neighbours in the same row already show, so a row is always a choice. Returns the index into wpIds
  const n = wpIds.length; let sum = 0;
  for (let i = 0; i < n; i++) { let w = SD.items[wpIds[i]].w; if (p && p.row >= 0) for (let k = 0; k < wpPk.length; k++) { const q = wpPk[k]; if (q !== p && q.on && q.row === p.row && q.k === i) w = 0; } wpW[i] = w; sum += w; }
  let x = Math.random() * sum, k = 0; while (k < n - 1 && ((x -= wpW[k]) >= 0 || !wpW[k])) k++;
  while (k > 0 && !wpW[k]) k--;
  if (p) { p.k = k; p.id = wpIds[k]; } return k;
}

/* ---------- pools ---------- */
const wpEels = [], wpMines = [], wpFxs = []; let wpFxI = 0;
for (let i = 0; i < 10; i++) wpEels.push({ on: false, dumb: false, s: 0, th: 0, v: 0, life: 0, age: 0, seek: 0, ph: 0, owner: null, target: null, pos: V() });
for (let i = 0; i < 24; i++) wpMines.push({ on: false, s: 0, th: 0, r: 2.6, kind: 'mine', pos: V(), n: V(), owner: null, age: 0, fuse: 0, ph: 0 });
for (let i = 0; i < 24; i++) wpFxs.push({ on: false, t: 0, dur: 1, r0: 0, r1: 1, cr: 0, cg: 0, cb: 0, rim: 0, car: null, pos: V() });
// the hammer's wave front: a band of light that spreads over the track surface itself, floor, walls and ceiling. Three pooled strip meshes
const wpRN = 56, wpRings = [];
for (let i = 0; i < 3; i++) {
  const g = new T3.BufferGeometry(), pos = new Float32Array((wpRN + 1) * 9), col = new Float32Array((wpRN + 1) * 9), idx = [];
  for (let j = 0; j <= wpRN; j++) { const o = j * 9; col[o + 3] = col[o + 4] = col[o + 5] = 1; col[o + 6] = col[o + 7] = col[o + 8] = .45; if (j < wpRN) { const a = j * 3; idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5); } }
  g.setAttribute('position', new T3.BufferAttribute(pos, 3)); g.setAttribute('color', new T3.BufferAttribute(col, 3)); g.setIndex(idx); g.attributes.position.setUsage(T3.DynamicDrawUsage);
  const m = new T3.Mesh(g, new T3.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: T3.AdditiveBlending, depthWrite: false, side: T3.DoubleSide })); m.frustumCulled = false; m.visible = false; scene.add(m);
  wpRings.push({ on: false, t: 0, s: 0, th: 0, mesh: m, pos });
}
function wpDrawRing(w) { // rows: tail (dark), crest (bright), front edge
  const k = clamp(w.t / wpK.ringT, 0, 1), e = 1 - (1 - k) * (1 - k), a = (1 - k) * (reduced ? .45 : 1), r = lerp(2, wpK.shock + 1, e), wd = 1.5 + r * .22;
  const j0 = Math.floor(mod(w.s, track.len) / track.ds) % track.n, R = track.R[j0], A = track.A[j0], open = A < PI - .02, p = w.pos;
  for (let j = 0; j <= wpRN; j++) {
    const an = j * 2 * PI / wpRN, cs = Math.cos(an), sn = Math.sin(an);
    for (let q = 0; q < 3; q++) { const rr = Math.max(0, r - wd * (q === 0 ? 1 : q === 1 ? .3 : 0)); let th = w.th + rr * sn / R; if (open) th = clamp(th, -A, A);
      track.toWorld(w.s + rr * cs, th, .35, wpA); const o = j * 9 + q * 3; p[o] = wpA.x; p[o + 1] = wpA.y; p[o + 2] = wpA.z; }
  }
  w.mesh.geometry.attributes.position.needsUpdate = true; w.mesh.material.color.setRGB(.7 * a, 2 * a, 2.6 * a);
}
function wpFx(pos, car, dur, r0, r1, cr, cg, cb, rim) { // expanding, fading orb. Round robin: the oldest one is recycled
  const f = wpFxs[wpFxI]; wpFxI = (wpFxI + 1) % wpFxs.length; const k = reduced ? .45 : 1;
  f.on = true; f.t = 0; f.dur = dur; f.r0 = r0; f.r1 = r1; f.cr = cr * k; f.cg = cg * k; f.cb = cb * k; f.rim = rim; f.car = car; f.pos.copy(pos);
}
function wpShake(pos, amp, range) { const vs = SD.views; for (let i = 0; i < vs.length; i++) { const v = vs[i], a = amp * (1 - v.car.pos.distanceTo(pos) / range); if (a > 0) v.shake = Math.min(1, v.shake + a); } }
function wpMineOff(m) { const hz = SD.hazards, i = hz.indexOf(m); if (i >= 0) { hz[i] = hz[hz.length - 1]; hz.length--; } m.on = false; m.owner = null; }
function wpEelOff(e, puff) {
  if (puff) for (let k = 0; k < 14; k++) emit(e.pos, rv(wpB, 12), .5, 2.2, 2.6, .2 + Math.random() * .3);
  e.on = false; e.owner = e.target = null;
}

/* ---------- hits and detonations ---------- */
// One hit on one car. Returns true if it was blasted. A shield eats the hit, and a car that was just hit cannot be hit again for wpK.imm seconds.
function wpHit(c, power, owner, kind) {
  if (c.wpImm > 0) return false;
  if (c.shield > 0) {
    c.shield = 0; c.wpImm = .5; c.wpKick = false; wpSfx('shieldHit', .8, c.pos); burst(c, 26, 14, .4, 2.3, 2.8); wpFx(c.pos, c, .32, 2.8, 6, 1.4, 5, 5.8, 2);
    SD.emit('absorb', c, owner, kind); return false;
  }
  const soft = wpSoft[c.i % wpSoft.length], sp = c.vel.length(); let br = wpK.brake * power; if (soft) br = clamp(1 - wpK.keepV / (sp + 1e-3), 0, br);
  wpI.copy(c.vel).multiplyScalar(-br).addScaledVector(c.n, wpK.pop * (.6 + .4 * power)); // pop it off the surface and take most of its speed
  SD.blast(c, wpI, wpK.spin); c.drag = Math.max(c.drag, soft ? wpK.softDrag : wpK.drag * power); c.wpImm = wpK.imm; c.wpAir = wpK.airMax; c.wpKick = true;
  burst(c, 30, 15, 3.2, .6, .3); for (let i = 0; i < SD.views.length; i++) if (SD.views[i].car === c) SD.views[i].shake = 1;
  SD.emit('hit', c, owner, kind); return true;
}
// A detonation at pos (not retained): flash, sparks, shake, sound, hits every car inside hitR except `immune`, lights the fuse of fatbergs in range.
function wpBoom(pos, n, visR, hitR, owner, immune, kind) {
  wpFx(pos, null, .3, visR * .2, visR * .62, 12, 6, 1.8, 0); wpFx(pos, null, .55, visR * .35, visR, 3, .9, .25, 0); wpFx(pos, null, .34, visR * .3, visR * 1.25, 2.6, 1.1, .4, 1);
  for (let k = 0; k < 44; k++) { rv(wpB, 34); if (n) wpB.addScaledVector(n, 9); emit(pos, wpB, 3.4, 1.1 + Math.random() * 1.2, .3, .3 + Math.random() * .6); }
  wpSfx('explosion', 1, pos); wpShake(pos, 1, visR * 7);
  const cars = SD.cars, h2 = hitR * hitR;
  for (let i = 0; i < cars.length; i++) { const c = cars[i]; if (c !== immune && c.pos.distanceToSquared(pos) < h2) wpHit(c, 1, owner, kind); }
  for (let i = 0; i < wpMines.length; i++) { const m = wpMines[i]; if (m.on && !m.fuse && m.pos.distanceToSquared(pos) < h2 + 9) m.fuse = .09; }
  SD.emit('explosion', pos, visR, owner);
}

/* ---------- the seven powers. Ids keep their working names, players only ever see `name` and `tip`. `w` is the spawn weight: how often a pickup shows that power.
   The two that touch the whole field (shock, slow) are the rare ones, the two that only help their holder (surge, shield) the common ones ---------- */
const wpIds = ['eel', 'rocket', 'sluice', 'valve', 'fatberg', 'hammer', 'stasis'];
function wpAhead(s, owner, range) { // nearest unfinished car ahead of s on the track
  const cars = SD.cars; let best = null, bg = range;
  for (let i = 0; i < cars.length; i++) { const c = cars[i]; if (c === owner || c.finished) continue; const g = wpGap(s, c.s); if (g > 0 && g < bg) { bg = g; best = c; } }
  return best;
}
SD.items.eel = { name: 'SEEKER', kind: 'homing', tip: 'Locks on the car ahead', w: 2, use(c, dumb) {
  let e = wpEels[0]; for (let i = 0; i < wpEels.length; i++) { const x = wpEels[i]; if (!x.on) { e = x; break; } if (x.life < e.life) e = x; }
  e.on = true; e.dumb = !!dumb; e.owner = c; e.target = dumb ? null : c.lock || null; e.s = mod(c.s + 4, track.len); e.th = c.th; e.v = Math.max(c.vs + 30, dumb ? 160 : 110); e.life = dumb ? wpK.rktLife : wpK.eelLife; e.age = 0; e.seek = 0; e.ph = Math.random() * 6;
  track.toWorld(e.s, e.th, .9, e.pos); wpSfx('missile', .7, c.pos);
} };
SD.items.rocket = { name: 'ROCKET', kind: 'direct', tip: 'Fires straight ahead', w: 2, use(c) { SD.items.eel.use(c, true); } }; // unguided: holds your lane, hits the first car in it
SD.items.sluice = { name: 'SURGE', kind: 'surge', tip: 'Instant burst of speed', w: 2.5, use(c) {
  c.surge = Math.max(c.surge, wpK.surge); burst(c, 40, 18, .5, 2.4, 2.8); wpFx(c.pos, c, .28, 1, 3.6, 1.6, 3.4, 4, 0); wpSfx('surge', .8, c.pos);
} };
SD.items.valve = { name: 'SHIELD', kind: 'shield', tip: 'Blocks the next hit', w: 2.5, use(c) {
  c.shield = wpK.shield; wpFx(c.pos, c, .25, 5.5, 2.8, 1.2, 4.2, 4.8, 2); wpSfx('shield', .7, c.pos);
} };
SD.items.fatberg = { name: 'MINE', kind: 'mine', tip: 'Drops behind you', w: 2, use(c) {
  let m = wpMines[0]; for (let i = 0; i < wpMines.length; i++) { const x = wpMines[i]; if (!x.on) { m = x; break; } if (x.age > m.age) m = x; }
  if (m.on) wpMineOff(m);
  const s = mod(c.s - 5, track.len), f = track.at(s, wpFr), ct = Math.cos(c.th), st = Math.sin(c.th);
  m.on = true; m.owner = c; m.s = s; m.th = f.A >= PI - .02 ? c.th : clamp(c.th, .06 - f.A, f.A - .06); m.age = 0; m.fuse = 0; m.ph = Math.random() * 6;
  m.n.copy(f.n).multiplyScalar(ct).addScaledVector(f.b, -st); track.toWorld(s, m.th, .75, m.pos); SD.hazards.push(m); wpSfx('mine', .6, c.pos);
} };
SD.items.hammer = { name: 'SHOCKWAVE', kind: 'shock', tip: 'Blasts every car near you', w: 1.5, use(c) {
  const R = wpK.shock, R2 = R * R, cars = SD.cars, pos = wpC.copy(c.pos);
  wpFx(pos, null, .5, 3, R + 1, 1.6, 3.2, 4, 1); wpFx(pos, c, .22, 1.5, 5, 1.5, 3, 3.6, 0);
  let w = wpRings[0]; for (let i = 0; i < wpRings.length; i++) { const x = wpRings[i]; if (!x.on) { w = x; break; } if (x.t > w.t) w = x; }
  w.on = true; w.t = 0; w.s = c.s; w.th = c.th; wpSfx('shock', 1, pos); wpShake(pos, 1, R * 3);
  for (let k = 0; k < 36; k++) { rv(wpB, 2).normalize().multiplyScalar(45 + Math.random() * 25).addScaledVector(c.vel, .6); emit(pos, wpB, .5, 1.8, 2.4, .2 + Math.random() * .25); }
  for (let i = 0; i < cars.length; i++) { const o = cars[i], d2 = o.pos.distanceToSquared(pos); if (o !== c && d2 < R2) wpHit(o, 1 - .3 * Math.sqrt(d2) / R, c, 'hammer'); }
  for (let i = 0; i < wpMines.length; i++) { const m = wpMines[i], d2 = m.pos.distanceToSquared(pos); if (m.on && d2 < R2) m.fuse = Math.min(m.fuse || 9, .04 + Math.sqrt(d2) / 240); } // the wave reaches them in turn
  for (let i = 0; i < wpEels.length; i++) { const e = wpEels[i]; if (e.on && e.owner !== c && e.pos.distanceToSquared(pos) < R2) wpEelOff(e, true); } // and it kills incoming eels
  SD.emit('explosion', pos, R, c);
} };
SD.items.stasis = { name: 'SLOW-MO', kind: 'slow', tip: 'Every rival crawls', w: 1, use(c) { // everyone else runs at half time. A shield soaks it up
  const cars = SD.cars; c.slowing = wpK.slow; wpFx(c.pos, null, .7, 4, 70, .5, 1, 4.2, 1); wpFx(c.pos, c, .3, 1.5, 6, .6, 1.2, 4, 0); wpSfx('shock', .6, c.pos);
  for (let i = 0; i < cars.length; i++) { const o = cars[i]; if (o === c || o.finished) continue;
    if (o.shield > 0) { o.shield = 0; wpSfx('shieldHit', .8, o.pos); wpFx(o.pos, o, .32, 2.8, 6, 1.4, 5, 5.8, 2); SD.emit('absorb', o, c, 'slow'); } else o.slow = wpK.slow; }
} };
// optional HUD extras: glyph = inner SVG for a 24x24 viewBox drawn in currentColor, css = chip colour
const wpSt = 'fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"';
Object.assign(SD.items.eel, { css: '#ff4d3d', glyph: `<circle cx="12" cy="12" r="7" ${wpSt}/><path d="M12 2v5M12 17v5M2 12h5M17 12h5" ${wpSt}/><circle cx="12" cy="12" r="2" fill="currentColor"/>` }); // red crosshair
Object.assign(SD.items.rocket, { css: '#ff9a2e', glyph: '<path d="M12 2c3.2 2.8 4.2 6.6 4.2 11H7.8c0-4.4 1-8.2 4.2-11z" fill="currentColor"/><path d="M7.8 11.5 4.5 16.5h3.3zM16.2 11.5l3.3 5h-3.3z" fill="currentColor"/><path d="M10 15.5 12 22l2-6.5z" fill="currentColor" opacity=".7"/>' }); // orange rocket
Object.assign(SD.items.fatberg, { css: '#ffe04a', glyph: `<circle cx="12" cy="12" r="5" fill="currentColor"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4M5 5l2.8 2.8M16.2 16.2 19 19M19 5l-2.8 2.8M7.8 16.2 5 19" ${wpSt}/>` }); // yellow spiked mine
Object.assign(SD.items.sluice, { css: '#62f08a', glyph: `<path d="M4 6l7 6-7 6M13 6l7 6-7 6" ${wpSt}/>` }); // green chevrons
Object.assign(SD.items.valve, { css: '#35e0e6', glyph: `<path d="M12 2.5 20 5.5v6c0 4.8-3.2 8.3-8 10-4.8-1.7-8-5.2-8-10v-6z" ${wpSt}/>` }); // cyan shield
Object.assign(SD.items.hammer, { css: '#ff6ad5', glyph: `<circle cx="12" cy="12" r="2.6" fill="currentColor"/><circle cx="12" cy="12" r="6.2" ${wpSt}/><circle cx="12" cy="12" r="10" ${wpSt} opacity=".5"/>` }); // magenta rings
Object.assign(SD.items.stasis, { css: '#8f9bff', glyph: `<circle cx="12" cy="12" r="9" ${wpSt}/><path d="M12 7v5l3.5 2" ${wpSt}/>` }); // violet clock
// the pickup signs wear the same marks: each glyph is drawn once, white on black, into one 128 px cell of an atlas. It reads <path> and <circle>, all the glyphs use,
// with the defaults the HUD's svg wrapper gives them (filled, 2 unit square stroke) unless the element says otherwise, and every stroke .8 heavier so it holds up at a distance
const wpTint = wpIds.map(id => new T3.Color(SD.items[id].css).convertSRGBToLinear());
const wpIconTex = canvasTex(1024, 128, g => {
  g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 128); g.fillStyle = g.strokeStyle = '#fff';
  wpIds.forEach((id, i) => {
    g.save(); g.translate(i * 128 + 12.8, 12.8); g.scale(102.4 / 24, 102.4 / 24);
    SD.items[id].glyph.replace(/<(path|circle)\b([^>]*)>/g, (m, tag, at) => {
      const A = k => { const r = new RegExp('(?:^|\\s)' + k + '="([^"]*)"').exec(at); return r ? r[1] : null; }, sh = tag === 'path' ? new Path2D(A('d')) : new Path2D(); if (tag === 'circle') sh.arc(+A('cx'), +A('cy'), +A('r'), 0, 7);
      g.globalAlpha = +(A('opacity') || 1); g.lineWidth = +(A('stroke-width') || 2) + .8; g.lineCap = A('stroke-linecap') || 'square'; g.lineJoin = A('stroke-linejoin') || 'miter';
      if (A('fill') !== 'none') g.fill(sh); if (A('stroke') !== 'none') g.stroke(sh); return m; });
    g.restore(); });
});
wpIconTex.wrapS = wpIconTex.wrapT = T3.ClampToEdgeWrapping; wpIconTex.anisotropy = 1; wpSgMat.uniforms.tI.value = wpIconTex;
function wpUse(c) { const id = c.item, it = id && SD.items[id]; if (!it || !it.use) return false; c.item = c.item2 || null; c.item2 = null; it.use(c); SD.emit('fire', c, id); return true; } // slot 2 moves up

/* ---------- simulation (120 Hz) ---------- */
function wpStepEel(e, dt, cars) {
  e.life -= dt; e.age += dt; e.v = e.dumb ? Math.min(wpK.rktV, e.v + 240 * dt) : Math.min(wpK.eelV, e.v + 60 * dt); e.s = mod(e.s + e.v * dt, track.len);
  let tg = e.target; if (tg && (tg.finished || wpGap(e.s, tg.s) < -8)) tg = e.target = null; // slipped past it: look for the next one
  if (!tg && !e.dumb && (e.seek -= dt) <= 0) { e.seek = .25; tg = e.target = wpAhead(e.s, e.owner, wpK.eelRange); if (tg) wpSfx('lock', .5, tg.pos); }
  const f = track.at(e.s, wpFr), closed = f.A >= PI - .02;
  if (tg) { let d = tg.th - e.th; if (closed) d = mod(d + PI, 2 * PI) - PI; const mx = wpK.eelTurn / f.R * dt; e.th += clamp(d, -mx, mx); }
  if (closed) e.th = mod(e.th + PI, 2 * PI) - PI; else e.th = clamp(e.th, .08 - f.A, f.A - .08);
  track.toWorld(e.s, e.th, .9, e.pos);
  if (SD.traffic && SD.traffic.at(e.s, e.th, .4)) { wpA.copy(e.pos); const own = e.owner, kind = e.dumb ? 'rocket' : 'eel'; wpEelOff(e, false); wpBoom(wpA, null, 8, 4.5, own, own, kind); return; } // live traffic stops a shot: it bursts on the bus or cab in its way
  if (tg) { const eta = Math.max(.05, wpGap(e.s, tg.s) / Math.max(15, e.v - tg.vs)); if (!tg.warn || eta < tg.warn) tg.warn = eta; }
  for (let i = 0; i < cars.length; i++) {
    const c = cars[i]; if (c === e.owner) continue; const g = wpGap(e.s, c.s); if (g > 7 || g < -7) continue;
    const reach = c === tg && !c.on && g < 2.5 ? 9 : e.dumb ? wpK.rktHit : wpK.eelHit; // it leaps for a target that is in the air
    if (c.pos.distanceToSquared(e.pos) < reach * reach) { wpA.copy(e.pos); const own = e.owner; const kind = e.dumb ? 'rocket' : 'eel'; wpEelOff(e, false); wpBoom(wpA, null, 8, 4.5, own, own, kind); return; }
  }
  if (e.life <= 0) wpEelOff(e, true);
}
function wpStepMine(m, dt, cars) {
  m.age += dt; if (m.age > wpK.mineLife) { for (let k = 0; k < 12; k++) emit(m.pos, rv(wpB, 6), 1.2, 1.6, .3, .3); wpMineOff(m); return; }
  let go = m.fuse > 0 && (m.fuse -= dt) <= 0;
  if (!go && m.age > .15) for (let i = 0; i < cars.length; i++) {
    const c = cars[i]; if (c === m.owner && m.age < 1) continue; const g = wpGap(m.s, c.s); if (g > 6 || g < -6) continue;
    if (c.pos.distanceToSquared(m.pos) < wpK.mineHit * wpK.mineHit) { go = true; break; }
  }
  if (go) { const own = m.owner, imm = m.age < 1 ? own : null; wpA.copy(m.pos); wpC.copy(m.n); wpMineOff(m); wpBoom(wpA, wpC, 9, wpK.mineBlast, own, imm, 'mine'); }
}
SD.on('step', dt => {
  const cars = SD.cars; if (!track) return;
  for (let i = 0; i < cars.length; i++) {
    const c = cars[i], f = c.input.fire; if (f && !c.wpFire && !SD.locked && c.item) wpUse(c); c.wpFire = f;
    if (c.shield > 0 && (c.shield -= dt) <= 0) c.shield = 0;
    if (c.wpImm > 0 && (c.wpImm -= dt) <= 0 && c.wpKick) { c.wpKick = false; if (c.vF < wpK.kickV) c.surge = Math.max(c.surge, wpK.kick); } // still crawling when the hit wears off: a short shove caps the loss
    if (c.wpAir > 0) { if (c.on) c.wpAir = 0; else if ((c.wpAir -= dt) <= 0) SD.respawn(c); } // a blasted car never hangs in the air longer than airMax
    if (c.slow > 0) c.slow -= dt; if (c.slowing > 0) c.slowing -= dt;
    const it = c.item && SD.items[c.item]; c.lock = it && it.kind === 'homing' ? wpAhead(c.s, c, wpK.eelRange) : null; // what a seeker fired now would chase
    c.warn = 0;
  }
  for (let i = 0; i < wpPk.length; i++) {
    const p = wpPk[i]; if (!p.on) { if ((p.t -= dt) <= 0) { wpRoll(p); p.on = true; } continue; } // back with a fresh power
    for (let k = 0; k < cars.length; k++) {
      const c = cars[k]; if (c.item && c.item2 || c.finished) continue; const g = wpGap(p.s, c.s); if (g > 5 || g < -5) continue;
      if (c.pos.distanceToSquared(p.pos) < wpK.take * wpK.take) { p.on = false; p.t = wpK.respawn; const id = p.id, col = wpTint[p.k]; if (c.item) c.item2 = id; else c.item = id; wpSfx('pickup', .5, c.pos); burst(c, 12, 9, col.r * 3, col.g * 3, col.b * 3); SD.emit('pickup', c, id); break; } // exactly the power it showed
    }
  }
  for (let i = 0; i < wpEels.length; i++) if (wpEels[i].on) wpStepEel(wpEels[i], dt, cars);
  for (let i = 0; i < wpMines.length; i++) if (wpMines[i].on) wpStepMine(wpMines[i], dt, cars);
  for (let i = 0; i < wpFxs.length; i++) { const f = wpFxs[i]; if (f.on && (f.t += dt) >= f.dur) { f.on = false; f.car = null; } }
  for (let i = 0; i < wpRings.length; i++) { const w = wpRings[i]; if (w.on && (w.t += dt) >= wpK.ringT) w.on = false; }
});

/* ---------- drawing (once per rendered frame) ---------- */
SD.on('frame', dt => {
  if (!track) return; const t = SD.time, cars = SD.cars; wpOn = 0; wpDrawPickups(dt);
  for (let i = 0; i < cars.length; i++) { const c = cars[i]; if (c.shield > 0) { const k = c.shield < 1.5 ? .45 + .55 * Math.abs(Math.sin(t * 16)) : .85 + .15 * Math.sin(t * 5 + i); wpPut(c.pos, 2.8, .6 * k, 3.2 * k, 3.8 * k, 2); } if (c.slow > 0) { const k = Math.min(1, c.slow * 2); wpPut(c.pos, 2.5, .25 * k, .3 * k, 1.5 * k, 1); } }
  for (let i = 0; i < wpEels.length; i++) {
    const e = wpEels[i]; if (!e.on) continue; const R = track.R[Math.floor(e.s / track.ds) % track.n];
    if (e.dumb) { track.toWorld(e.s, e.th, .9, wpA); wpPut(wpA, 1, 10, 4.4, .7, 0); wpPut(wpA, 1.5, 3, 1.3, .2, 1); track.toWorld(e.s - 2.4, e.th, .9, wpA); wpPut(wpA, .7, 5, 1.6, .2, .15); emit(wpA, rv(wpB, 5), 3.2, 1.4, .3, .15 + Math.random() * .2); continue; } // rocket: one hot orange head and its exhaust
    for (let k = 0; k < 5; k++) { // head and four body segments slithering behind it
      track.toWorld(e.s - k * 1.9, e.th + Math.sin(e.age * 16 + e.ph - k * 1.15) * (.6 + .3 * k) / R, .8, wpA);
      const g = 1 - k * .16; if (k) wpPut(wpA, .72 - .1 * k, 4.4 * g, .6 * g, .32 * g, .15); else { wpPut(wpA, .9, 9, 1.8, .8, 0); wpPut(wpA, 1.25, 2.6, .5, .3, 1); }
    }
    emit(wpA, rv(wpB, 5), .5, 2.2, 2.6, .18 + Math.random() * .2);
  }
  for (let i = 0; i < wpMines.length; i++) {
    const m = wpMines[i]; if (!m.on) continue; const hot = m.fuse > 0 || Math.sin(t * (m.age < 1 ? 26 : 7) + m.ph) > .55 ? 1 : .22, gr = Math.min(1, m.age * 5);
    wpPut(m.pos, 1.5 * gr, 1.7, 2.1, .3, 2); wpPut(m.pos, 1.15 * gr, 9 * hot, 1 * hot, .6 * hot, 0); wpPut(m.pos, 3.6 * gr, 2.6 * hot, .35 * hot, .2 * hot, 0);
  }
  for (let i = 0; i < wpFxs.length; i++) {
    const f = wpFxs[i]; if (!f.on) continue; const k = clamp(f.t / f.dur, 0, 1), e = 1 - (1 - k) * (1 - k), a = (1 - k) * (1 - k);
    wpPut(f.car ? f.car.pos : f.pos, lerp(f.r0, f.r1, e), f.cr * a, f.cg * a, f.cb * a, f.rim);
  }
  for (let i = 0; i < wpRings.length; i++) { const w = wpRings[i]; w.mesh.visible = w.on; if (w.on) wpDrawRing(w); }
  wpOrb.count = wpOn; wpOrb.instanceMatrix.needsUpdate = wpFxAttr.needsUpdate = true;
});

/* ---------- lifecycle ---------- */
function wpReset() { // per race: everything back in the pools, every pickup lit
  for (const e of wpEels) wpEelOff(e, false); for (const m of wpMines) if (m.on) wpMineOff(m); for (const f of wpFxs) { f.on = false; f.car = null; } for (const w of wpRings) { w.on = false; w.mesh.visible = false; }
  for (const p of wpPk) p.on = false; for (const p of wpPk) { wpRoll(p); p.on = true; p.t = 0; p.pop = 1; }
  for (const c of SD.pool) { c.shield = 0; c.warn = 0; c.wpFire = false; c.wpImm = 0; c.wpAir = 0; c.wpKick = false; c.item = c.item2 = null; c.lock = null; c.slow = 0; c.slowing = 0; }
}
SD.on('track', tr => { wpBuild(tr); wpReset(); wpSgMat.uniforms.uG.value = 1 + .12 * clamp(SD.env.bloom / .9, 0, 1); }); // a little over 1 where there is bloom to catch it, flat colour in daylight
SD.on('view', v => { wpSgMat.uniforms.uS.value.x = v.h * (app.clientHeight || innerHeight); });
SD.on('raceSetup', wpReset);
SD.wp = { K: wpK, ids: wpIds, eels: wpEels, mines: wpMines, fx: wpFxs, use: wpUse, hit: wpHit,
  give(c, id) { c.item = id || wpIds[wpRoll(null)]; return c.item; },
  stats() { const n = a => { let k = 0; for (const x of a) if (x.on) k++; return k; }; return { eels: n(wpEels), mines: n(wpMines), fx: n(wpFxs) + n(wpRings), pickupsOn: n(wpPk), pickups: wpPk.length, orbs: wpOrb.count, hazards: SD.hazards.filter(h => h.kind === 'mine').length }; } }; // weapon hazards only: debris from other modules shares the list
