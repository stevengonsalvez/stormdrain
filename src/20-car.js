/* ================= car =================
   Jet-turbine belt runner. Twin tread pods, afterburner nacelle, gimballed cockpit ball that stays upright.
   Symmetric top to bottom so either side runs: cyan fins deploy when the original top is up, sodium fins when inverted.
   Nothing fixed reaches past ride height. Model forward is +Z. */
const PX = 1.5, BLEN = 3.5, RF = .5, RR = .76, BW = 1.0;
function buildCar(sc) {
  const g = new T3.Group(), box = new T3.BoxGeometry(1, 1, 1), fx = { phase: 0, dT: 1, dB: 0, burst: 0 };
  const std = (color, rough, metal, em, ei) => new T3.MeshStandardMaterial({ color, roughness: rough, metalness: metal, emissive: em || 0, emissiveIntensity: ei || 0, side: T3.DoubleSide });
  const hot = (r, gr, b) => new T3.MeshBasicMaterial({ color: new T3.Color(r, gr, b), side: T3.DoubleSide });
  const glowy = (r, gr, b, op) => new T3.MeshBasicMaterial({ color: new T3.Color(r, gr, b), transparent: true, opacity: op, blending: T3.AdditiveBlending, depthWrite: false, side: T3.DoubleSide });
  const rubber = std(0x0b0d0f, .9, 0), steel = std(0x56646c, .28, .85), gun = std(0x1c2328, .45, .7);
  const CY = hot(sc.a[0], sc.a[1], sc.a[2]), SO = hot(sc.b[0], sc.b[1], sc.b[2]), WH = hot(1.3, 1.6, 1.7);
  const add = (geo, mat, x, y, z, sx, sy, sz, par) => { const m = new T3.Mesh(geo, mat); m.position.set(x, y, z); if (sx) m.scale.set(sx, sy, sz); (par || g).add(m); return m; };
  const cyl = (rFront, rBack, h, seg, open) => { const c = new T3.CylinderGeometry(rFront, rBack, h, seg, 1, !!open); c.rotateX(PI / 2); return c; };
  const ring = (r, t) => new T3.TorusGeometry(r, t, 8, 32);
  const coneBack = (r, h) => { const c = new T3.ConeGeometry(r, h, 12, 1, true); c.rotateX(-PI / 2); c.translate(0, 0, -h / 2); return c; }; // base at z=0, tip at -h

  // belt path around a small front drum and a big rear drum: [y, z, ny, nz, distance]
  const path = fx.path = [];
  { const al = Math.asin((RR - RF) / BLEN), a0 = PI / 2 - al, K = 14;
    for (let k = 0; k <= K; k++) { const a = -a0 + 2 * a0 * k / K; path.push([RF * Math.sin(a), BLEN / 2 + RF * Math.cos(a), Math.sin(a), Math.cos(a)]); }
    for (let k = 0; k <= K; k++) { const a = a0 + (2 * PI - 2 * a0) * k / K; path.push([RR * Math.sin(a), -BLEN / 2 + RR * Math.cos(a), Math.sin(a), Math.cos(a)]); }
    path.push(path[0].slice()); let d = 0; path.forEach((p, i) => { if (i) d += Math.hypot(p[0] - path[i - 1][0], p[1] - path[i - 1][1]); p[4] = d; }); fx.per = d; }
  const strip = (w, lift) => { const pos = [], nor = [], idx = []; path.forEach((p, i) => { for (const sx of [-1, 1]) { pos.push(sx * w / 2, p[0] + p[2] * lift, p[1] + p[3] * lift); nor.push(0, p[2], p[3]); } if (i) { const a = i * 2 - 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }); const ge = new T3.BufferGeometry(); ge.setAttribute('position', new T3.Float32BufferAttribute(pos, 3)); ge.setAttribute('normal', new T3.Float32BufferAttribute(nor, 3)); ge.setIndex(idx); return ge; };
  const sideShape = new T3.Shape(); path.forEach((p, i) => i ? sideShape.lineTo(p[1], p[0]) : sideShape.moveTo(p[1], p[0]));
  const sideGeo = new T3.ShapeGeometry(sideShape); sideGeo.rotateY(-PI / 2);
  const hubF = ring(.3, .045), hubR = ring(.52, .05); hubF.rotateY(PI / 2); hubR.rotateY(PI / 2);
  const liv = canvasTex(256, 64, (c, w, h) => { c.fillStyle = '#0c1012'; c.fillRect(0, 0, w, h); c.fillStyle = '#ff9a2e'; for (let x = -20; x < 90; x += 22) { c.beginPath(); c.moveTo(x, h); c.lineTo(x + 30, 0); c.lineTo(x + 41, 0); c.lineTo(x + 11, h); c.fill(); } c.fillStyle = '#0c1012'; c.fillRect(98, 0, 160, h); c.fillStyle = '#d5e2e4'; c.font = '400 50px "Saira Stencil One", Impact, sans-serif'; c.textBaseline = 'middle'; c.fillText(sc.num, 106, 35); c.font = '11px "Share Tech Mono", monospace'; c.fillStyle = '#35e0e6'; c.fillText('OUTFALL AUTH.', 170, 22); c.fillText('BELT RUNNER', 170, 42); });
  liv.encoding = T3.sRGBEncoding; const livMat = new T3.MeshBasicMaterial({ map: liv });
  fx.glow = hot(sc.a[0], sc.a[1], sc.a[2]); fx.hubs = []; fx.colA = new T3.Color(sc.a[0], sc.a[1], sc.a[2]).multiplyScalar(.7); fx.colB = new T3.Color(sc.b[0], sc.b[1], sc.b[2]).multiplyScalar(.8);
  for (const sx of [-1, 1]) {
    const pod = new T3.Group(); pod.position.x = sx * PX; g.add(pod);
    add(strip(BW, 0), rubber, 0, 0, 0, 0, 0, 0, pod); add(strip(.14, .02), fx.glow, 0, 0, 0, 0, 0, 0, pod);
    for (const o of [-1, 1]) add(sideGeo, gun, o * BW * .48, 0, 0, 0, 0, 0, pod);
    add(hubF, WH, sx * BW * .5, 0, BLEN / 2, 0, 0, 0, pod); add(hubR, WH, sx * BW * .5, 0, -BLEN / 2, 0, 0, 0, pod);
    for (const [z, r] of [[BLEN / 2, .3], [-BLEN / 2, .52]]) { const sp = new T3.Group(); sp.position.set(sx * BW * .5, 0, z); pod.add(sp); sp.userData.live = true; fx.hubs.push(sp); for (let k = 0; k < 3; k++) add(box, steel, 0, 0, 0, .05, r * 2, .07, sp).rotation.x = k * PI / 3; }
    add(box, livMat, sx * (BW * .5 + .02), 0, -.1, .04, .5, 1.7, pod);
    add(new T3.CircleGeometry(.16, 10), WH, 0, 0, BLEN / 2 + RF + .01, 0, 0, 0, pod);
  }
  // moving cleats: both pods share one set of instance matrices
  const NC = 26, cm = new T3.MeshBasicMaterial(), c1 = fx.cleats = new T3.InstancedMesh(box, cm, NC), c2 = new T3.InstancedMesh(box, cm, NC);
  for (let k = 0; k < NC; k++) { c1.setMatrixAt(k, new T3.Matrix4()); c1.setColorAt(k, k % 4 ? new T3.Color(.06, .07, .08) : new T3.Color(sc.a[0] * .45, sc.a[1] * .45, sc.a[2] * .45)); }
  c1.position.x = PX; c2.position.x = -PX; c2.instanceMatrix = c1.instanceMatrix; c2.instanceColor = c1.instanceColor; c1.frustumCulled = c2.frustumCulled = false; g.add(c1, c2);

  // turbine nacelle, intake fan, flared afterburner
  add(cyl(.5, .56, 3.0, 20), steel, 0, 0, -.45);
  for (const z of [-1.35, -1.6]) add(ring(.585, .03), SO, 0, 0, z);
  add(box, CY, 0, .55, -.3, .16, .04, 2.0); add(box, SO, 0, -.55, -.3, .16, .04, 2.0);
  add(ring(.5, .07), CY, 0, 0, 1.05);
  fx.fan = new T3.Group(); fx.fan.userData.live = true; fx.fan.position.z = 1.02; g.add(fx.fan);
  for (let k = 0; k < 8; k++) { const b = add(box, steel, 0, 0, 0, .09, .4, .04, fx.fan); b.rotation.z = k * PI / 4; b.translateY(.26); b.rotateY(.5); }
  add(cyl(0, .17, .45, 10), SO, 0, 0, 1.2);
  add(cyl(.5, .68, .75, 14, true), gun, 0, 0, -2.3); add(ring(.66, .03), SO, 0, 0, -2.67);
  fx.burn = hot(2, 1, .3); add(new T3.CircleGeometry(.5, 16), fx.burn, 0, 0, -2.0).rotation.y = PI;
  fx.flames = [[.46, 3.4, [3, 1.2, .25], .3], [.32, 2.4, [3, 2, .8], .45], [.17, 1.5, [1.6, 2.8, 3], .8]].map(([r, h, c, op]) => add(coneBack(r, h), glowy(c[0], c[1], c[2], op), 0, 0, -2.1));
  fx.diamonds = [0, 1, 2, 3].map(k => add(new T3.SphereGeometry(.2 - k * .03, 8, 6), glowy(3, 2.6, 1.6, .9), 0, 0, -2.9 - k * .75));
  // zoomie exhaust stacks, four a side, firing in sequence
  fx.pipes = []; const zAx = V(0, 0, 1), zNeg = V(0, 0, -1), pipeG = cyl(.07, .08, .45, 8), puffG = coneBack(.1, .7);
  for (const sx of [-1, 1]) for (let k = 0; k < 4; k++) {
    const dir = V(sx * .62, 0, -.78).normalize(), bx = sx * .5, bz = .55 - k * .42;
    add(pipeG, steel, bx + dir.x * .2, 0, bz + dir.z * .2).quaternion.setFromUnitVectors(zAx, dir);
    const f = add(puffG, glowy(3, 1.4, .3, .8), bx + dir.x * .43, 0, bz + dir.z * .43); f.quaternion.setFromUnitVectors(zNeg, dir); fx.pipes.push(f);
  }
  // gyro halo spinning round the engine
  fx.halo = new T3.Group(); fx.halo.userData.live = true; fx.halo.position.z = -.75; g.add(fx.halo); add(ring(.69, .035), steel, 0, 0, 0, 0, 0, 0, fx.halo);
  for (let k = 0; k < 6; k++) add(box, k % 2 ? CY : SO, Math.cos(k * PI / 3) * .69, Math.sin(k * PI / 3) * .69, 0, .13, .13, .2, fx.halo);
  for (const sx of [-1, 1]) for (const z of [.45, -1.25]) add(box, gun, sx * .78, 0, z, .62, .12, .34).rotation.y = sx * .3;
  // cockpit ball on an axle between the pod noses: rotates to keep the pilot's head and whip aerial on the open side
  add(box, steel, 0, 0, 1.9, 2.1, .09, .14);
  fx.cab = new T3.Group(); fx.cab.userData.live = true; fx.cab.position.z = 1.9; g.add(fx.cab);
  add(new T3.SphereGeometry(.47, 22, 16), std(0x08161c, .06, .95, 0x0c4450, .9), 0, 0, 0, 0, 0, 0, fx.cab); add(ring(.58, .04), steel, 0, 0, 0, 0, 0, 0, fx.cab);
  add(new T3.SphereGeometry(.2, 12, 10), std(0xc8690f, .3, .4, 0xff8a1e, .5), 0, .4, .05, 0, 0, 0, fx.cab);
  add(box, new T3.MeshBasicMaterial({ color: 0x05080a }), 0, .42, .2, .26, .09, .12, fx.cab);
  add(box, steel, 0, 1.0, -.2, .025, 1.1, .025, fx.cab); fx.beacon = hot(3, .4, .3); add(new T3.SphereGeometry(.07, 8, 6), fx.beacon, 0, 1.58, -.2, 0, 0, 0, fx.cab);
  // deployable tail fins with a bridging wing, one set per side of the car
  const fs = new T3.Shape(); fs.moveTo(-.5, 0); fs.lineTo(-2.3, 0); fs.lineTo(-3.15, 1.9); fs.lineTo(-2.55, 1.9); fs.lineTo(-.5, 0);
  const finG = new T3.ExtrudeGeometry(fs, { depth: .07, bevelEnabled: false }); finG.rotateY(-PI / 2); finG.translate(.035, 0, 0);
  const finSet = mat => { const s = new T3.Group(); s.userData.live = true;
    for (const sx of [-1, 1]) { const f = new T3.Group(); f.position.x = sx * PX; f.rotation.z = -sx * .22; s.add(f); add(finG, gun, 0, 0, 0, 0, 0, 0, f); add(box, mat, 0, .95, -2.74, .1, 2.08, .07, f).rotation.x = -.42; }
    add(box, gun, 0, 1.78, -2.85, 4.0, .07, .6, s); add(box, mat, 0, 1.78, -3.17, 4.0, .05, .05, s); g.add(s); return s; };
  fx.finT = finSet(CY); fx.finB = finSet(SO); fx.finB.scale.y = -1;
  // forward-swept side scythes
  const ss = new T3.Shape(); ss.moveTo(PX + .5, -1.3); ss.lineTo(PX + 1.45, .6); ss.lineTo(PX + 1.6, 1.6); ss.lineTo(PX + 1.1, .8); ss.lineTo(PX + .5, .1); ss.lineTo(PX + .5, -1.3);
  const scG = new T3.ExtrudeGeometry(ss, { depth: .06, bevelEnabled: false }); scG.rotateX(PI / 2); scG.translate(0, .03, 0);
  for (const sx of [-1, 1]) { add(scG, gun, 0, 0, 0, sx, 1, 1); add(box, WH, sx * (PX + .975), 0, -.35, .05, .07, 2.13).rotation.y = sx * .463; add(new T3.SphereGeometry(.08, 8, 6), WH, sx * (PX + 1.6), 0, 1.6); }
  // static arcs from scythe tips to rear hubs and off the halo
  fx.arcEnds = [[V(PX + 1.6, 0, 1.6), V(PX + .5, 0, -1.75)], [V(-PX - 1.6, 0, 1.6), V(-PX - .5, 0, -1.75)], [V(.72, 0, -.75), V(1.0, .35, -.75)], [V(-.72, 0, -.75), V(-1.0, -.35, -.75)]];
  fx.arcPos = new Float32Array(4 * 7 * 6); const ag = new T3.BufferGeometry(); ag.setAttribute('position', new T3.BufferAttribute(fx.arcPos, 3));
  fx.arcs = new T3.LineSegments(ag, new T3.LineBasicMaterial({ color: new T3.Color(2.5, 4, 4.2), transparent: true, blending: T3.AdditiveBlending, depthWrite: false })); fx.arcs.frustumCulled = false; g.add(fx.arcs);
  // headlight beams
  const beamG = new T3.ConeGeometry(1.7, 18, 14, 1, true); beamG.rotateX(-PI / 2); beamG.translate(0, 0, 9);
  const beamM = glowy(.5, .7, .75, .012); for (const sx of [-1, 1]) add(beamG, beamM, sx * PX, 0, 2.3);
  for (const m of [...fx.flames, ...fx.diamonds, ...fx.pipes]) m.userData.live = true;
  for (const l of [fx.fan, fx.halo, fx.cab, fx.finT, fx.finB, ...fx.hubs]) bake(l);
  bake(g); makeTrail(fx); scene.add(g); return { g, fx };
}
// merge every static mesh under root into one mesh per material (skips nodes flagged userData.live): about 50 draw calls per car instead of 170
function bake(root) {
  root.updateMatrixWorld(true); const inv = new T3.Matrix4().copy(root.matrixWorld).invert(), by = new Map(), kill = [];
  (function walk(o) { for (const ch of o.children) { if (ch.userData.live || ch.isInstancedMesh || ch.isLineSegments) continue;
    if (ch.isMesh) { const ge = (ch.geometry.index ? ch.geometry.toNonIndexed() : ch.geometry.clone()).applyMatrix4(new T3.Matrix4().multiplyMatrices(inv, ch.matrixWorld)); if (!by.has(ch.material)) by.set(ch.material, []); by.get(ch.material).push(ge); kill.push(ch); } else walk(ch); } })(root);
  for (const k of kill) k.parent.remove(k);
  for (const [mat, list] of by) { let n = 0; for (const ge of list) n += ge.attributes.position.count;
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2); let o = 0;
    for (const ge of list) { pos.set(ge.attributes.position.array, o * 3); nor.set(ge.attributes.normal.array, o * 3); if (ge.attributes.uv) uv.set(ge.attributes.uv.array, o * 2); o += ge.attributes.position.count; }
    const out = new T3.BufferGeometry(); out.setAttribute('position', new T3.BufferAttribute(pos, 3)); out.setAttribute('normal', new T3.BufferAttribute(nor, 3)); out.setAttribute('uv', new T3.BufferAttribute(uv, 2)); root.add(new T3.Mesh(out, mat)); }
}

// light trails off both pods, one ribbon mesh per car
const TR = 30;
function makeTrail(fx) {
  const col = [], idx = [], geo = fx.trailGeo = new T3.BufferGeometry(); fx.trailPos = new Float32Array(2 * TR * 6); fx.trailAcc = 0;
  for (let t = 0; t < 2; t++) for (let k = 0; k < TR; k++) { const f = Math.pow(1 - k / (TR - 1), 1.6); col.push(f, f, f, f, f, f); if (k) { const a = (t * TR + k - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
  geo.setAttribute('position', new T3.BufferAttribute(fx.trailPos, 3)); geo.setAttribute('color', new T3.Float32BufferAttribute(col, 3)); geo.setIndex(idx);
  fx.trailMat = new T3.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: T3.AdditiveBlending, depthWrite: false, side: T3.DoubleSide });
  fx.trail = new T3.Mesh(geo, fx.trailMat); fx.trail.frustumCulled = false; scene.add(fx.trail);
}

// sparks and spray: one additive point pool
const PN = 1200, pPos = new Float32Array(PN * 3), pCol = new Float32Array(PN * 3), pVel = new Float32Array(PN * 3), pRGB = new Float32Array(PN * 3), pLife = new Float32Array(PN), pMax = new Float32Array(PN); let pNext = 0;
const pGeo = new T3.BufferGeometry(); pGeo.setAttribute('position', new T3.BufferAttribute(pPos, 3)); pGeo.setAttribute('color', new T3.BufferAttribute(pCol, 3));
const pts = new T3.Points(pGeo, new T3.PointsMaterial({ size: .55, vertexColors: true, transparent: true, blending: T3.AdditiveBlending, depthWrite: false,
  map: canvasTex(32, 32, c => { const gr = c.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, '#fff'); gr.addColorStop(1, '#000'); c.fillStyle = gr; c.fillRect(0, 0, 32, 32); }) }));
pts.frustumCulled = false; scene.add(pts);
function emit(p, v, r, g, b, life) { const i = pNext, o = i * 3; pNext = (pNext + 1) % PN; pPos[o] = p.x; pPos[o + 1] = p.y; pPos[o + 2] = p.z; pVel[o] = v.x; pVel[o + 1] = v.y; pVel[o + 2] = v.z; pRGB[o] = r; pRGB[o + 1] = g; pRGB[o + 2] = b; pLife[i] = pMax[i] = life; }
const rv = (v, s) => v.set(Math.random() - .5, Math.random() - .5, Math.random() - .5).multiplyScalar(s);
function updateParticles(dt) {
  for (let i = 0; i < PN; i++) { if (pLife[i] <= 0) continue; const o = i * 3, f = Math.max(0, (pLife[i] -= dt) / pMax[i]); pVel[o + 1] -= 14 * dt; pPos[o] += pVel[o] * dt; pPos[o + 1] += pVel[o + 1] * dt; pPos[o + 2] += pVel[o + 2] * dt; pCol[o] = pRGB[o] * f; pCol[o + 1] = pRGB[o + 1] * f; pCol[o + 2] = pRGB[o + 2] * f; }
  pGeo.attributes.position.needsUpdate = true; pGeo.attributes.color.needsUpdate = true;
}

/* ================= car animation + effects ================= */
const dum = new T3.Object3D();
function burst(car, count, spd, r, g, b) { for (let k = 0; k < count; k++) emit(tA.copy(car.pos).addScaledVector(car.n, -H * .8), rv(tB, spd).addScaledVector(car.vel, .7).addScaledVector(car.n, spd * .4), r, g, b, .3 + Math.random() * .5); }
function animCar(c, dt) {
  const fx = c.fx, g = c.mesh, sp = c.vel.length(), sp01 = Math.min(1, sp / 100), bo = c.boosting || c.surge > 0 ? 1 : 0;
  g.position.copy(c.pos); g.quaternion.copy(c.q);
  if (SD.state === 'paused') return;
  // belts run the opposite way round when the car is on its back
  fx.phase += (c.flip ? 1 : -1) * clamp(c.vF, -14, 14) * dt;
  const path = fx.path, per = fx.per, NC = fx.cleats.count;
  for (let k = 0; k < NC; k++) {
    const d = mod(fx.phase + k * per / NC, per); let j = 1; while (path[j][4] < d) j++;
    const a = path[j - 1], b = path[j], f = (d - a[4]) / (b[4] - a[4] || 1), ny = lerp(a[2], b[2], f), nz = lerp(a[3], b[3], f);
    dum.position.set(0, lerp(a[0], b[0], f) + ny * .04, lerp(a[1], b[1], f) + nz * .04); dum.rotation.set(Math.atan2(nz, ny), 0, 0); dum.scale.set(BW * 1.06, .1, .15); dum.updateMatrix(); fx.cleats.setMatrixAt(k, dum.matrix);
  }
  fx.cleats.instanceMatrix.needsUpdate = true;
  for (const h of fx.hubs) h.rotation.x = -fx.phase * 2;
  fx.glow.color.copy(fx.colA).lerp(fx.colB, bo).multiplyScalar(.3 + sp01 * .6);
  fx.fan.rotation.z += (5 + sp * .5) * dt; fx.halo.rotation.z -= (2 + sp * .22 + bo * 22) * dt;
  const pw = .12 + c.gas * .5 + bo * 1.25;
  fx.flames.forEach((f, i) => f.scale.set(1 + bo * .25, 1 + bo * .25, pw * (.85 + Math.random() * .3) * (1 + i * .1)));
  for (const d of fx.diamonds) { d.visible = !!bo; d.scale.setScalar(.7 + Math.random() * .6); }
  fx.burn.color.setRGB(1.2 + pw * 3, .6 + pw * 1.6, .2 + pw * .5);
  fx.pipes.forEach((p, i) => p.scale.set(1, 1, .15 + Math.max(0, Math.sin(SD.time * 46 + i * 2.4)) * (.25 + c.gas * .9 + bo)));
  if (c.on) fx.cab.rotation.z += ((c.flip ? PI : 0) - fx.cab.rotation.z) * Math.min(1, dt * 9);
  const blink = (SD.time * 1.6 + c.id * .37) % 1 < .12; fx.beacon.color.setRGB(blink ? 4 : .25, blink ? .5 : .03, blink ? .3 : .02);
  // fins slam out on whichever side faces away from the surface; both sides flare in the air
  fx.dT += ((!c.on || !c.flip ? 1 : 0) - fx.dT) * Math.min(1, dt * 12); fx.dB += ((!c.on || c.flip ? 1 : 0) - fx.dB) * Math.min(1, dt * 12);
  fx.finT.scale.y = Math.max(.02, fx.dT); fx.finT.visible = fx.dT > .04; fx.finB.scale.y = -Math.max(.02, fx.dB); fx.finB.visible = fx.dB > .04;
  // static arcs: bursts at random, constant under boost and in the air
  if (Math.random() < dt * .7) fx.burst = .12 + Math.random() * .2; fx.burst -= dt;
  const arc = !reduced && (bo || !c.on || fx.burst > 0); fx.arcs.visible = !!arc;
  if (arc) { let o = 0; const P = fx.arcPos, J = () => (Math.random() - .5) * .5;
    for (const e of fx.arcEnds) { const a = e[0], b = e[1]; let px = a.x, py = a.y, pz = a.z; for (let k = 1; k <= 7; k++) { const f = k / 7, w = k < 7 ? 1 : 0, x = lerp(a.x, b.x, f) + J() * w, y = lerp(a.y, b.y, f) + J() * w, z = lerp(a.z, b.z, f) + J() * w; P[o] = px; P[o + 1] = py; P[o + 2] = pz; P[o + 3] = x; P[o + 4] = y; P[o + 5] = z; o += 6; px = x; py = y; pz = z; } }
    fx.arcs.geometry.attributes.position.needsUpdate = true; }
  // trails, sparks on walls and ceiling, spray in the open channel
  rt.set(1, 0, 0).applyQuaternion(c.q); fx.trailAcc += dt; const shift = fx.trailAcc > 1 / 60; if (shift) fx.trailAcc = 0;
  for (let t = 0; t < 2; t++) {
    const o = t * TR * 6; tA.set((t ? 1 : -1) * PX, 0, -BLEN / 2 - RR * .8).applyQuaternion(c.q).add(c.pos);
    if (c.tele) for (let k = 0; k < TR; k++) fx.trailPos.set([tA.x, tA.y, tA.z, tA.x, tA.y, tA.z], o + k * 6); else if (shift) fx.trailPos.copyWithin(o + 6, o, o + (TR - 1) * 6);
    fx.trailPos.set([tA.x - rt.x * .14, tA.y - rt.y * .14, tA.z - rt.z * .14, tA.x + rt.x * .14, tA.y + rt.y * .14, tA.z + rt.z * .14], o);
    if (c.on && sp > 30 && !reduced) {
      tA.addScaledVector(c.n, -H * .85);
      if (Math.abs(c.th) > 1.2) { if (Math.random() < .6) emit(tA, rv(tB, 5).addScaledVector(c.vel, .55).addScaledVector(c.n, 3 + Math.random() * 6), 3, 1.3, .25, .25 + Math.random() * .35); }
      else if (track.A[c.i] < 2.6) emit(tA, rv(tB, 3).addScaledVector(c.vel, .3).addScaledVector(c.n, 5 + Math.random() * 7), .3, .5, .56, .35 + Math.random() * .3);
    }
  }
  c.tele = false; fx.trailGeo.attributes.position.needsUpdate = true; fx.trailMat.color.copy(fx.colA).lerp(fx.colB, bo).multiplyScalar(.1 + sp01 * .7);
  if (c.light) { c.light.position.copy(c.pos).addScaledVector(c.n, 2.5); c.light.intensity = 2.4 + bo * 2; }
}

