/* ================= rain (one streak mesh, re-centred on each view's camera before that view renders) ================= */
const RN = 900, RB = 90, rainBase = new Float32Array(RN * 3), rainPos = new Float32Array(RN * 6);
for (let i = 0; i < RN * 3; i++) rainBase[i] = Math.random() * RB;
const rainGeo = new T3.BufferGeometry(); rainGeo.setAttribute('position', new T3.BufferAttribute(rainPos, 3));
const rainMat = new T3.LineBasicMaterial({ color: 0x9fc4cc, transparent: true, opacity: .3, depthWrite: false });
const rain = new T3.LineSegments(rainGeo, rainMat); rain.frustumCulled = false; scene.add(rain);
function placeRain(v, open, dt) {
  v.rain += (open * .32 * SD.env.rain - v.rain) * Math.min(1, dt * 3); rainMat.opacity = v.rain; rain.visible = v.rain > .01; if (!rain.visible) return;
  const c = v.cam.position, vel = v.car.vel, sx = -vel.x * .03, sy = (-60 - vel.y) * .03, sz = -vel.z * .03;
  for (let i = 0; i < RN; i++) { const o = i * 3, x = c.x + mod(rainBase[o] - c.x + RB / 2, RB) - RB / 2, y = c.y + mod(rainBase[o + 1] - c.y + RB / 2, RB) - RB / 2, z = c.z + mod(rainBase[o + 2] - c.z + RB / 2, RB) - RB / 2, p = i * 6;
    rainPos[p] = x; rainPos[p + 1] = y; rainPos[p + 2] = z; rainPos[p + 3] = x + sx; rainPos[p + 4] = y + sy; rainPos[p + 5] = z + sz; }
  rainGeo.attributes.position.needsUpdate = true;
}

/* ================= views: split screen =================
   A view = camera + HUD + screen rect (x, y, w, h as 0..1, y from the top). 1 player: full screen. 2: top and bottom. 3 or 4: quadrants (the spare quadrant follows the leader). */
const viewPool = [], RECTS = { 1: [[0, 0, 1, 1]], 2: [[0, 0, 1, .5], [0, .5, 1, .5]], 4: [[0, 0, .5, .5], [.5, 0, .5, .5], [0, .5, .5, .5], [.5, .5, .5, .5]] };
SD.layout = (players, orbit) => {
  const n = players === 3 ? 4 : players; SD.views.length = 0;
  while (viewPool.length < n) viewPool.push({ i: viewPool.length, car: null, cam: new T3.PerspectiveCamera(70, 1, .3, 2600), camF: V(1, 0, 0), camU: V(0, 1, 0), fov: 70, shake: 0, bo: 0, rain: 0, orbit: false, spectate: false, x: 0, y: 0, w: 1, h: 1, hud: makeHud() });
  viewPool.forEach((v, k) => {
    v.hud.root.hidden = k >= n; if (k >= n) return; const r = RECTS[n][k]; v.x = r[0]; v.y = r[1]; v.w = r[2]; v.h = r[3];
    v.spectate = k >= players; v.orbit = !!orbit; v.car = SD.cars[v.spectate ? SD.cars.length - 1 : k]; v.camF.copy(v.car.t); v.camU.copy(v.car.n); v.shake = v.bo = 0; v.hud.sect = -1;
    const st = v.hud.root.style; st.left = v.x * 100 + '%'; st.top = v.y * 100 + '%'; st.width = v.w * 100 + '%'; st.height = v.h * 100 + '%'; st.setProperty('--pc', v.car.scheme.css);
    SD.views.push(v);
  });
  resize();
};
function resize() {
  const w = app.clientWidth || innerWidth, h = app.clientHeight || innerHeight, pr = renderer.getPixelRatio(), v0 = SD.views[0] || { w: 1, h: 1 };
  renderer.setSize(w, h, false); const vw = w * v0.w, vh = h * v0.h;
  for (const v of SD.views) { v.cam.aspect = vw / vh; v.cam.updateProjectionMatrix(); v.hud.root.style.fontSize = clamp(Math.min(vw / 62, vh / 30), 10, 18) + 'px'; }
  rtScene.setSize(Math.round(vw * pr), Math.round(vh * pr)); const bw = Math.max(2, Math.round(vw * pr / 4)), bh = Math.max(2, Math.round(vh * pr / 4)); rtA.setSize(bw, bh); rtB.setSize(bw, bh);
}
addEventListener('resize', resize);

const camR = V(), look = V(); let flash = 0, flashT = 6;
function updateCam(v, dt) { // chase camera: up follows the surface under the car, never the car itself, so a flip does not roll the view
  const c = v.car, cam = v.cam, sp = c.vel.length(), sp01 = clamp(sp / 100, 0, 1.4), bo = c.boosting || c.surge > 0;
  if (SD.state !== 'paused') {
    if (sp > 6) tA.copy(c.vel).divideScalar(sp); else tA.set(0, 0, 1).applyQuaternion(c.q);
    v.camF.lerp(tA, 1 - Math.exp(-6 * dt)).normalize(); camR.crossVectors(v.camF, v.camU).normalize();
    if (v.camU.dot(c.n) < -.9) v.camU.addScaledVector(camR, .08);
    v.camU.lerp(c.n, 1 - Math.exp(-5 * dt)).normalize();
    v.fov += (62 + 20 * Math.min(1, sp01) + (bo ? 8 : 0) - v.fov) * Math.min(1, dt * 4); v.shake *= Math.exp(-6 * dt); v.bo += ((bo ? 1 : 0) - v.bo) * Math.min(1, dt * 5); // eased: boost used to snap the camera a metre in one frame
  }
  tB.copy(v.camF); if (v.orbit) tB.applyAxisAngle(v.camU, Math.sin(SD.time * .21) * 2.4);
  const dist = 6.6 + sp01 * 2.2 + v.bo, sh = reduced || SD.state === 'paused' ? 0 : v.shake * .5 + v.bo * .015 + sp01 * sp01 * .006; // hits shake hard, speed only hums
  cam.position.copy(c.pos).addScaledVector(tB, -dist).addScaledVector(v.camU, 2.7);
  cam.position.x += (Math.random() - .5) * sh; cam.position.y += (Math.random() - .5) * sh; cam.position.z += (Math.random() - .5) * sh;
  cam.up.copy(v.camU); cam.lookAt(look.copy(c.pos).addScaledVector(tB, 12).addScaledVector(v.camU, 1.2)); cam.fov = v.fov * (cam.aspect > 2.4 ? .74 : 1); cam.updateProjectionMatrix(); // letterbox views (2 players) would otherwise see a fisheye strip
  return sp01;
}
function renderView(v, dt) { // scene to HDR target, bright pass, two blur rounds, composite into this view's screen rect
  const c = v.car, sp01 = updateCam(v, dt), open = track.A[c.i] < 2.6 ? 1 : 0;
  if (SD.state !== 'paused') placeRain(v, open, dt);
  const fl = flash * open * SD.env.storm; hemi.intensity = SD.env.hemiI + fl * 3.2; scene.background.copy(FOG).lerp(FLASH, fl * .6); scene.fog.color.copy(scene.background);
  SD.emit('view', v, dt);
  renderer.setRenderTarget(rtScene); renderer.render(scene, v.cam);
  mBright.uniforms.t.value = rtScene.texture; pass(mBright, rtA);
  for (const sc of [1, 2.4]) { mBlur.uniforms.t.value = rtA.texture; mBlur.uniforms.d.value.set(sc / rtA.width, 0); pass(mBlur, rtB); mBlur.uniforms.t.value = rtB.texture; mBlur.uniforms.d.value.set(0, sc / rtA.height); pass(mBlur, rtA); }
  mFinal.uniforms.tS.value = rtScene.texture; mFinal.uniforms.tB.value = rtA.texture; mFinal.uniforms.uTime.value = SD.time % 97; mFinal.uniforms.uExp.value = SD.env.exposure; mFinal.uniforms.uBloom.value = SD.env.bloom;
  mFinal.uniforms.uBlur.value = reduced ? 0 : Math.min(.2, sp01 * sp01 * .085 + v.bo * .05);
  const W = app.clientWidth || innerWidth, Hh = app.clientHeight || innerHeight;
  renderer.setViewport(v.x * W, (1 - v.y - v.h) * Hh, v.w * W, v.h * Hh); renderer.setScissor(v.x * W, (1 - v.y - v.h) * Hh, v.w * W, v.h * Hh); renderer.setScissorTest(true);
  pass(mFinal, null);
}

/* ================= frame ================= */
let last = performance.now(), acc = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (now - last) / 1000), sdt = dt * (SD.race && SD.race.phase === 'count' ? 1 : PACE), live = SD.state === 'drive' || SD.state === 'results'; last = now; pollPads();
  if (SD.state !== 'paused') {
    acc += sdt; while (acc >= STEP) { SD.stepAll(STEP); acc -= STEP; } SD.blend(acc / STEP);
    SD.time += dt;
    for (let i = 0; i < RN; i++) rainBase[i * 3 + 1] = mod(rainBase[i * 3 + 1] - 60 * dt, RB);
    if (!reduced && (flashT -= dt) < 0) { flashT = 5 + Math.random() * 11; flash = 1; } // lightning over the open channel
    flash *= Math.exp(-(flash > .5 ? 22 : 5) * dt);
    for (const c of SD.cars) {
      const hit = Math.max(c.impact * .03, c.scrape * .01);
      if (hit > 0) { burst(c, c.impact > 0 ? 28 : 12, c.impact > 0 ? 10 : 8, 3, 1.4, .3); for (const v of SD.views) if (v.car === c && !v.spectate) { v.shake = Math.min(1.2, v.shake + hit); if (live) SD.sfx('thump', hit * 1.6, c.pos); } c.impact = c.scrape = 0; }
      animCar(c, sdt);
    }
    updateParticles(sdt); SD.emit('frame', sdt); // the world (particles, debris, effects) runs at PACE, except through the countdown, which nothing moves in; camera, HUD and audio run in real time
  }
  updateAudio(live);
  for (const v of SD.views) { if (v.spectate && SD.race) v.car = SD.race.order[0]; renderView(v, dt); updateHud(v, dt); }
}
SD.loadTrack(SD.trackDefs[uiBootTrack] ? uiBootTrack : 0); toTitle();
requestAnimationFrame(frame);
