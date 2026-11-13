/* ================= car =================
   Double-sided endurance prototype. The body is mirrored top to bottom: each face has its own glazed canopy, aero
   and active wing, so the car races on whichever side it lands on. Tyres stand a few centimetres proud of both
   faces through open-topped arches. Model forward is +Z, +X is the car's left when upright. The visual rig rides
   H - RF from the physics origin towards the surface so the tyres touch down.
   Everything is built once as a template and cloned per car; only paint, tail lights and brake discs are per car.
   Draw calls per car: paint, parts, glass, tail lights, discs, 4 wheels, 2 wings, seat, flame, trail. */
const PX = .88, BLEN = 2.88, RF = .5, RR = .5, BW = .36; // half track, wheelbase, wheel radii, tyre width
const carZF = 1.46, carZR = -1.42, carZT = -2.42, carRA = .55, carUIN = .6; // axles, tail, arch radius, arch inner wall (fraction of half width)
const carCZ = .28, carCA = .4, carCLF = .8, carCLR = .9, carCN = 2.4, carCP = .462; // canopy footprint (centre, half width, front and rear length, squareness) and peak
const carSM = 1.56, carKX = 204.8, carKY = 448 / 3.12; // livery unwrap: half span in metres, pixels per metre along and across
const carSS = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
function carSpline(p) { // smooth curve through [x, y] knots
  const n = p.length, m = p.map((k, i) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(n - 1, i + 1)]; return (b[1] - a[1]) / (b[0] - a[0]); });
  return x => {
    if (x <= p[0][0]) return p[0][1]; if (x >= p[n - 1][0]) return p[n - 1][1]; let i = 0; while (p[i + 1][0] < x) i++;
    const d = p[i + 1][0] - p[i][0], t = (x - p[i][0]) / d, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * p[i][1] + (t3 - 2 * t2 + t) * d * m[i] + (3 * t2 - 2 * t3) * p[i + 1][1] + (t3 - t2) * d * m[i + 1];
  };
}

/* ---- body shape: half width along the car, and the height of one face above the centre plane ---- */
const carWS = carSpline([[-2.42, 1.04], [-2, 1.1], [-1.42, 1.12], [-.95, 1.11], [-.68, 1.03], [-.45, .97], [.45, .97], [.7, 1], [.95, 1.08], [1.46, 1.09], [1.9, 1.07]]);
const carWid = z => z > 1.9 ? 1.07 * Math.pow(Math.max(0, 1 - Math.pow((z - 1.9) / .52, 2.4)), 1 / 2.4) : carWS(z);
const carDeck = carSpline([[-2.42, .19], [-1.9, .23], [-1, .24], [0, .23], [1, .18], [1.6, .14], [2.2, .1], [2.42, .08]]);
const carCtrH = carSpline([[-2.42, .22], [-2, .28], [-1.3, .35], [-.7, .39], [-.3, .31], [.6, .27], [1.1, .25], [1.6, .21], [2.2, .14], [2.42, .11]]);
const carCtrW = carSpline([[-2.42, .2], [-1.5, .26], [-.7, .4], [0, .52], [.8, .5], [1.3, .4], [2, .32], [2.42, .28]]);
const carOutH = carSpline([[-2.42, .25], [-2.1, .33], [-1.42, .44], [-.95, .41], [-.6, .3], [-.3, .25], [.35, .25], [.7, .32], [1, .41], [1.46, .44], [1.9, .4], [2.2, .3], [2.42, .2]]);
function carHgt(x, z, noEdge) { // nose keel, cockpit surround and spine down the middle, fender pontoons outboard, channels between
  const w = carWid(z) || 1e-6, a = Math.abs(x), u = Math.min(1, a / w), d = carDeck(z), c = carCtrW(z);
  let h = d + (carCtrH(z) - d) * (1 - carSS(c * .7, c * 1.15, a)) + (carOutH(z) - d) * carSS(.53, .61, u);
  if (z > 2.25) h *= Math.sqrt(Math.max(0, 1 - ((z - 2.25) / .17) ** 2));
  return noEdge || u < .84 ? h : h * Math.pow(Math.max(0, 1 - Math.pow((u - .84) / .16, 3)), 1 / 3);
}
const carCnp = (x, z) => { const d = z - carCZ; return Math.pow(Math.pow(Math.abs(x) / carCA, carCN) + Math.pow(Math.abs(d) / (d > 0 ? carCLF : carCLR), carCN), 1 / carCN); }; // 1 on the canopy footprint edge
const carRim = a => { const c = Math.cos(a), s = Math.sin(a), e = 2 / carCN; return [carCA * Math.sign(c) * Math.pow(Math.abs(c), e), (s > 0 ? carCLF : carCLR) * Math.sign(s) * Math.pow(Math.abs(s), e)]; };
const carGlassY = (x, z) => { const f = carCnp(x, z); if (f < 1e-4) return carCP; const e = carHgt(x / f, carCZ + (z - carCZ) / f); return e - .012 + (carCP - e) * Math.pow(Math.max(0, 1 - Math.pow(Math.min(1, f), 2.3)), .6); };

/* ---- parts atlas: one texture set shared by every car for tyres, rims, carbon, grilles, lamps and the driver ---- */
const carSwatch = [ // colour, roughness, metalness, emissive
  ['#6a6f77', .34, .85, 0], ['#22252a', .36, .9, 0], ['#b01218', .4, .25, 0], ['#0d0e10', .8, 0, 0], ['#8b9198', .3, .95, 0], ['#ffffff', .3, 0, 1], ['#cfe2ff', .3, 0, 1], ['#1b2742', .85, 0, 0],
  ['#e8eaed', .22, 0, 0], ['#06080b', .08, .7, 0], ['#e2261c', .5, .1, 0], ['#9a7426', .34, 1, 0], ['#050607', .95, 0, 0], ['#d4202a', .3, .85, 0], ['#3a3e44', .14, 1, 0], ['#15171a', .4, .3, 0]];
// 0 rim silver, 1 rim dark, 2 caliper, 3 rubber trim, 4 steel, 5 LED, 6 running light, 7 race suit, 8 helmet, 9 visor, 10 tow red, 11 gold foil, 12 arch liner, 13 wheel nut, 14 dark chrome, 15 satin carbon
const carSw = n => [(n % 16 + .5) / 16, 1 - (672 + (n >> 4) * 64) / 1024];
const carTV = y => 1 - y / 1024;
const carFONT_N = '"Saira Stencil One", Impact, "Arial Black", sans-serif', carFONT_T = '"Saira Condensed", "Arial Narrow", Arial, sans-serif';
function carAtlasDraw(c, m) { // m: 0 colour, 1 roughness in G and metalness in B, 2 emissive
  const f = (col, r, me, em) => { c.fillStyle = m === 0 ? col : m === 1 ? `rgb(0,${Math.round(r * 255)},${Math.round(me * 255)})` : em ? '#fff' : '#000'; };
  c.setTransform(1, 0, 0, 1, 0, 0); f('#000', 1, 0); c.fillRect(0, 0, 1024, 1024);
  f('#17181a', .92, 0); c.fillRect(0, 0, 1024, 128); // wet tread: three ribs and chevron drains
  f('#030304', 1, 0); for (const y of [34, 64, 94]) c.fillRect(0, y - 4, 1024, 8);
  if (m === 0) { c.strokeStyle = '#030304'; c.lineWidth = 9; c.beginPath(); for (let x = -64; x < 1100; x += 128) { c.moveTo(x, 64); c.lineTo(x + 78, 0); c.moveTo(x, 64); c.lineTo(x + 78, 128); } c.stroke(); }
  f('#0f1012', .7, 0); c.fillRect(0, 128, 1024, 96); // sidewall
  if (m === 0) { for (const x of [40, 552]) { c.fillStyle = '#d4d6d9'; c.font = '700 58px ' + carFONT_T; c.textBaseline = 'middle'; c.fillText('SKARN', x, 170); c.fillStyle = '#e8b21e'; c.font = '600 24px ' + carFONT_T; c.fillText('WET-R  32/71 R18', x + 190, 172); }
    c.fillStyle = '#e8b21e'; c.fillRect(0, 204, 1024, 4); c.fillStyle = '#1b1c1f'; c.fillRect(0, 132, 1024, 5); }
  f('#030405', .6, .1); c.fillRect(0, 224, 1024, 128); // grille mesh
  if (m === 0) { c.strokeStyle = '#23272c'; c.lineWidth = 2.2; c.beginPath(); for (let x = -128; x < 1024; x += 16) { c.moveTo(x, 224); c.lineTo(x + 128, 352); c.moveTo(x + 128, 224); c.lineTo(x, 352); } c.stroke(); }
  if (m === 0) { const gr = c.createLinearGradient(0, 0, 1024, 0); [[0, '#8d9299'], [.35, '#a8946a'], [.58, '#8a5a3c'], [.72, '#6b4a86'], [.88, '#2c5aa6'], [1, '#191b1f']].forEach(s => gr.addColorStop(s[0], s[1])); c.fillStyle = gr; } else f('#000', .28, 1);
  c.fillRect(0, 352, 1024, 32); // exhaust heat stain
  f('#0b0c0e', .3, .35); c.fillRect(0, 384, 512, 256); // carbon twill
  if (m === 0) for (let y = 384; y < 640; y += 6) for (let x = 0; x < 512; x += 6) { const k = ((x + y - 384) / 6) % 4; c.fillStyle = k < 2 ? '#15171a' : '#0a0b0d'; c.fillRect(x, y, 6, 6); }
  f('#e9ebee', .2, 0); c.fillRect(512, 384, 256, 128); // helmet: visor faces u = .25
  f('#05070a', .06, .8); c.beginPath(); c.ellipse(576, 452, 40, 17, 0, 0, 7); c.fill();
  if (m === 0) { c.fillStyle = '#d81e2c'; c.fillRect(568, 384, 16, 46); c.fillRect(512, 492, 256, 10); c.fillStyle = '#15171a'; c.fillRect(556, 384, 8, 46); c.fillRect(588, 384, 8, 46); }
  carSwatch.forEach((s, n) => { f(s[0], s[1], s[2], s[3]); c.fillRect(n % 16 * 64, 640 + (n >> 4) * 64, 64, 64); });
}
const carAtlas = [0, 1, 2].map(m => { const t = canvasTex(1024, 1024, c => carAtlasDraw(c, m)); if (m !== 1) t.encoding = T3.sRGBEncoding; return t; });
const carPart = new T3.MeshStandardMaterial({ map: carAtlas[0], roughnessMap: carAtlas[1], metalnessMap: carAtlas[1], emissiveMap: carAtlas[2], emissive: 0xffffff, emissiveIntensity: 1.7, envMapIntensity: .55 });
const carGlass = new T3.MeshPhysicalMaterial({ color: 0x04070a, metalness: 0, roughness: .07, transmission: .5, transparent: true, depthWrite: false, envMapIntensity: .75 }); // dark tint that lets the reflections through at full strength
const carFlameMat = new T3.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: T3.AdditiveBlending, depthWrite: false, side: T3.DoubleSide });
const carEnvMats = [carPart, carGlass], carRedraw = [];
// The player's point light travels with the car. From the chase camera it sits in mirror position on every glossy panel and burns the
// clearcoat out to white, so the car's own materials leave point lights out and take their light from sun, sky and the reflection map.
// A low sun opposite the camera does the same at grazing angles, so the direct highlight is capped under the bloom runaway.
const carNoPoint = m => { m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_begin>', T3.ShaderChunk.lights_fragment_begin.replace('( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )', '0')).replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(.45));'); }; return m; };
carNoPoint(carPart); carNoPoint(carGlass);

/* ---- reflections: a tiny scene built from the track environment, prefiltered once per track load ---- */
const carPmrem = new T3.PMREMGenerator(renderer), carEnvScene = new T3.Scene(); let carEnv = null, carGain = 1;
function carMakeEnv() {
  const e = SD.env, S = carEnvScene, sky = new T3.Color(e.fog), hor = new T3.Color(e.sky), gnd = new T3.Color(e.ground), col = new T3.Color();
  const dark = 1 - carSS(.05, .3, sky.r * .3 + sky.g * .6 + sky.b * .1);
  while (S.children.length) { const o = S.children[0]; S.remove(o); o.geometry.dispose(); o.material.dispose(); }
  const card = (geo, r, g, b, x, y, z) => { const m = new T3.Mesh(geo, new T3.MeshBasicMaterial({ color: new T3.Color(r, g, b), side: T3.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); S.add(m); };
  const dome = new T3.SphereGeometry(60, 24, 16), dp = dome.attributes.position, dc = new Float32Array(dp.count * 3);
  if (dark < .5) { col.copy(sky); sky.copy(hor); hor.copy(col).multiplyScalar(1.25); } else hor.multiplyScalar(.3); // by day the fog colour is the horizon haze and the hemisphere colour the zenith; at night the fog is the black overhead
  for (let i = 0; i < dp.count; i++) { const t = dp.getY(i) / 60; if (t < 0) col.copy(gnd).lerp(hor, Math.pow(1 + t, 6)); else col.copy(sky).lerp(hor, Math.pow(1 - t, 3)); dc[i * 3] = col.r; dc[i * 3 + 1] = col.g; dc[i * 3 + 2] = col.b; }
  dome.setAttribute('color', new T3.BufferAttribute(dc, 3)); S.add(new T3.Mesh(dome, new T3.MeshBasicMaterial({ vertexColors: true, side: T3.BackSide })));
  const sun = new T3.Color(e.moon).multiplyScalar(e.moonI * lerp(7, 1.6, dark)), sd = V(e.moonDir[0], e.moonDir[1], e.moonDir[2]).normalize().multiplyScalar(50);
  card(new T3.CircleGeometry(lerp(5, 9, dark), 16), sun.r, sun.g, sun.b, sd.x, sd.y, sd.z);
  if (dark > .05) { // night: the tunnel's cyan and sodium strips plus a few cold work lamps, so paint and glass have something to catch
    const bar = new T3.PlaneGeometry(70, 1.6), lamp = new T3.PlaneGeometry(9, 5), k = dark;
    card(bar, .3 * 1.3 * k, 2.6 * 1.3 * k, 2.8 * 1.3 * k, -22, 26, 0); card(bar, 3.2 * 1.3 * k, 1.5 * 1.3 * k, .3 * 1.3 * k, 22, 26, 0);
    for (let i = 0; i < 5; i++) { const a = i * 1.257 + .4; card(lamp, 1.2 * k, 1.4 * k, 1.5 * k, Math.cos(a) * 40, 16 + (i % 2) * 14, Math.sin(a) * 40); }
    for (let i = 0; i < 8; i++) { const a = i * .785; card(new T3.PlaneGeometry(3, 1.2), 2 * k, 1 * k, .25 * k, Math.cos(a) * 45, 3, Math.sin(a) * 45); }
  }
  const rt = carPmrem.fromScene(S, .03); if (carEnv) carEnv.dispose(); carEnv = rt;
  // the lights differ a lot between tracks: scale the car's albedo so full light lands just under the bloom threshold (a little over it where the track runs less bloom)
  const hs = new T3.Color(e.sky), sc = new T3.Color(e.moon), gain = carGain = clamp((1.2 - .45 * clamp(e.bloom, 0, .9)) / (e.hemiI * Math.max(hs.r, hs.g, hs.b) + e.moonI * Math.max(sc.r, sc.g, sc.b)), .2, 1);
  for (const m of carEnvMats) { m.envMap = rt.texture; if (m !== carGlass) m.color.setScalar(gain); m.needsUpdate = true; }
}
SD.on('track', carMakeEnv);

/* ---- livery: one canvas per scheme. Rows 0..447 are the top face seen from above with the nose to the right, 448..895 the bottom face
   the same way round, 896.. the wing graphics and a carbon tile. Panel lines are shared with the normal map so they catch the light. ---- */
const carFace = (c, f) => c.setTransform(carKX, 0, 0, carKY, 512, f * 448 + 224); // draw in metres: x along the car, y across
const carAt = (c, f, z, t, rot) => { const cs = Math.cos(rot) * .01, sn = Math.sin(rot) * .01; c.setTransform(carKX * cs, carKY * sn, -carKX * sn, carKY * cs, 512 + z * carKX, f * 448 + 224 + t * carKY); }; // draw a decal in centimetres
function carPanels(c, hm) { // shut lines, ducts, vents and lamp lenses. hm: paint heights (white flush, black deep) instead of ink
  const ink = a => hm ? '#000' : `rgba(3,4,5,${a})`; c.lineJoin = c.lineCap = 'round';
  const L = (p, close, w) => { c.beginPath(); p.forEach((q, i) => i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1])); if (close) c.closePath(); c.lineWidth = (w || 1) * (hm ? .013 : .007); c.strokeStyle = ink(.75); c.stroke(); };
  const fill = (p, col) => { c.beginPath(); p.forEach((q, i) => i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1])); c.closePath(); c.fillStyle = col; c.fill(); };
  L([[1.05, -.46], [1.9, -.35], [2.24, -.22], [2.24, .22], [1.9, .35], [1.05, .46]], true); // bonnet
  L([[-.7, -.54], [-2.27, -.45], [-2.27, .45], [-.7, .54]], true); L([[-2.29, -1.56], [-2.29, 1.56]]); L([[2.31, -1], [2.31, 1]]); // engine cover, tail and nose joints
  for (const sg of [-1, 1]) {
    L([[.8, sg * .56], [.8, sg * 1.3], [-.4, sg * 1.3], [-.4, sg * .62], [.1, sg * .54]], true); // door
    for (const za of [carZF, carZR]) { L([[za + .74, sg * 1.56], [za + .74, sg * .61], [za - .74, sg * .61], [za - .74, sg * 1.56]]); // fender clip
      for (let k = 0; k < 5; k++) { const z = za - .44 - k * .055; fill([[z, sg * .7], [z - .022, sg * .7], [z - .022, sg * 1], [z, sg * 1]], ink(.9)); } } // louvres behind each arch
    for (const z0 of [1.52, -.98]) { const t0 = sg * (z0 > 0 ? .19 : .33), gr = c.createLinearGradient(z0, 0, z0 - .36, 0); gr.addColorStop(0, hm ? '#fff' : 'rgba(0,0,0,0)'); gr.addColorStop(1, hm ? '#000' : 'rgba(0,0,0,.92)'); // NACA ducts: shallow at the tip, deep at the mouth
      c.beginPath(); c.moveTo(z0, t0 - .012); c.bezierCurveTo(z0 - .2, t0 - .02, z0 - .26, t0 - .075, z0 - .36, t0 - .075); c.lineTo(z0 - .36, t0 + .075); c.bezierCurveTo(z0 - .26, t0 + .075, z0 - .2, t0 + .02, z0, t0 + .012); c.closePath(); c.fillStyle = gr; c.fill(); c.lineWidth = hm ? .01 : .005; c.strokeStyle = ink(.6); c.stroke(); }
    for (const z0 of [.86, -.5]) { const p = [[z0, sg * 1.04], [z0 - .36, sg * 1.04], [z0 - .36, sg * 1.4], [z0, sg * 1.4]]; fill(p, hm ? '#555' : '#040506'); // side intake and fender outlet, meshed
      if (!hm) { c.save(); c.beginPath(); p.forEach((q, i) => i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1])); c.clip(); c.lineWidth = .006; c.strokeStyle = '#3a3f45'; c.beginPath(); for (let k = -30; k < 30; k++) { c.moveTo(z0 + k * .035, sg * 1.04); c.lineTo(z0 + k * .035 - .4, sg * 1.44); c.moveTo(z0 + k * .035 - .76, sg * 1.04); c.lineTo(z0 + k * .035 - .36, sg * 1.44); } c.stroke(); c.restore(); } L(p, true); }
    for (let k = 0; k < 6; k++) { const z = -1.3 - k * .1; fill([[z, sg * .44], [z - .03, sg * .44], [z - .05, sg * .6], [z - .02, sg * .6]], ink(.9)); } // engine cover slots
    fill([[1.98, sg * .58], [2.26, sg * .5], [2.33, sg * .66], [2.17, sg * .97], [1.98, sg * 1.01]], hm ? '#c8c8c8' : '#020304'); // lamp lens
    c.beginPath(); c.arc(-.55, sg * .82, .055, 0, 7); c.lineWidth = hm ? .014 : .009; c.strokeStyle = hm ? '#000' : '#b0141a'; c.stroke(); // fuel filler
    for (const q of [[1.05, .46], [1.5, .41], [1.9, .35], [-.7, .54], [-1.5, .5], [-2.27, .45]]) { c.beginPath(); c.arc(q[0], sg * q[1], .012, 0, 7); c.fillStyle = hm ? '#000' : '#9aa0a6'; c.fill(); } // quick-release fasteners
  }
}
const carNorm = canvasTex(1024, 1024, c => {
  c.fillStyle = '#fff'; c.fillRect(0, 0, 1024, 1024); if ('filter' in c) c.filter = 'blur(1.1px)';
  for (const f of [0, 1]) { c.save(); c.beginPath(); c.rect(0, f * 448, 1024, 448); c.clip(); carFace(c, f); carPanels(c, true); c.restore(); }
  c.setTransform(1, 0, 0, 1, 0, 0); if ('filter' in c) c.filter = 'none';
  const im = c.getImageData(0, 0, 1024, 1024), d = im.data, h = new Float32Array(1 << 20); for (let i = 0; i < h.length; i++) h[i] = d[i * 4];
  for (let y = 0; y < 1024; y++) for (let x = 0; x < 1024; x++) { const i = y * 1024 + x, nx = (h[y * 1024 + Math.max(0, x - 1)] - h[y * 1024 + Math.min(1023, x + 1)]) * .008, ny = (h[Math.min(1023, y + 1) * 1024 + x] - h[Math.max(0, y - 1) * 1024 + x]) * .008, l = 127 / Math.hypot(nx, ny, 1);
    d[i * 4] = 128 + nx * l; d[i * 4 + 1] = 128 + ny * l; d[i * 4 + 2] = 128 + l; d[i * 4 + 3] = 255; }
  c.putImageData(im, 0, 0);
});
const carCss = (a, k) => { const m = Math.max(a[0], a[1], a[2]); return `rgb(${a.map(v => Math.round(v / m * (k || 235))).join(',')})`; };
function carLiveryDraw(c, sc, k) {
  const white = a => Math.min(a[0], a[1], a[2]) / Math.max(a[0], a[1], a[2]) > .8, A = carCss(sc.a), B = carCss(sc.b), ink = '#0b0c0e', wht = '#eef0f1';
  const N = white(sc.a) || white(sc.b) || k % 2 ? '#15171a' : wht, pat = k % 4;
  const poly = (p, col, lw) => { c.beginPath(); p.forEach((q, i) => i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1])); c.closePath(); if (lw) { c.lineWidth = lw; c.strokeStyle = col; c.stroke(); } else { c.fillStyle = col; c.fill(); } };
  const spear = [[2.5, -.2], [1.2, -.46], [-.4, -.6], [-2.5, -.42], [-2.5, .42], [-.4, .6], [1.2, .46], [2.5, .2]];
  const chev = (z0, wd, col) => poly([[z0, 0], [z0 - .8, -1.56], [z0 - .8 - wd, -1.56], [z0 - wd, 0], [z0 - .8 - wd, 1.56], [z0 - .8, 1.56]], col);
  c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#000'; c.fillRect(0, 0, 1024, 1024);
  for (const f of [0, 1]) {
    c.save(); c.beginPath(); c.rect(0, f * 448, 1024, 448); c.clip(); carFace(c, f); c.fillStyle = A; c.fillRect(-2.5, -1.56, 5, 3.12);
    if (pat === 0) { c.fillStyle = B; c.fillRect(-2.5, -.27, 5, .15); c.fillRect(-2.5, .12, 5, .15); c.fillStyle = N; c.fillRect(-2.5, -.31, 5, .025); c.fillRect(-2.5, .285, 5, .025); c.fillRect(-2.5, -.75, 5, .02); c.fillRect(-2.5, .73, 5, .02); } // twin stripes
    else if (pat === 1) { poly([[.9, -1.56], [-1.3, 1.56], [-2.5, 1.56], [-2.5, -1.56]], N); poly([[.9, -1.56], [-1.3, 1.56], [-1, 1.56], [1.2, -1.56]], B); poly([[1.38, -1.56], [-.82, 1.56], [-.74, 1.56], [1.46, -1.56]], B); } // diagonal slash
    else if (pat === 2) { poly(spear, N); poly(spear, B, .06); c.fillStyle = B; c.fillRect(-2.5, -.93, 5, .05); c.fillRect(-2.5, .88, 5, .05); } // centre spear
    else { chev(-1.1, 3, N); chev(-.72, .24, B); chev(-.34, .07, B); chev(1.75, .1, B); } // chevrons
    if (f) { poly(spear, B); poly(spear, N, .035); } // the underside carries the second colour down its spine so an inverted car still reads as itself
    for (const sg of [-1, 1]) { c.beginPath(); c.moveTo(-2.5, sg * 1.6); for (let z = -2.5; z <= 2.501; z += .05) c.lineTo(z, sg * (carWid(z) + carHgt(carWid(z), z, 1) - .07)); c.lineTo(2.5, sg * 1.6); c.fillStyle = '#0a0b0c'; c.fill(); } // carbon belt round the waist
    carPanels(c, false);
    const roundel = (z, t, r, rot) => { carAt(c, f, z, t, rot); c.fillStyle = wht; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill(); c.lineWidth = r * .1; c.strokeStyle = ink; c.stroke(); c.fillStyle = ink; c.font = `400 ${r * 1.15}px ${carFONT_N}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(sc.num, 0, r * .08); };
    const word = (s, z, t, rot, size, inv) => { carAt(c, f, z, t, rot); c.font = `italic 700 ${size}px ${carFONT_T}`; c.textAlign = 'center'; c.textBaseline = 'middle'; const w = c.measureText(s).width + size * .7; c.fillStyle = inv ? ink : wht; c.fillRect(-w / 2, -size * .62, w, size * 1.24); c.fillStyle = inv ? wht : ink; c.fillText(s, 0, size * .06); };
    roundel(1.68, 0, 17, PI / 2); roundel(-1.3, 0, 14, PI / 2); word('HYDRAUX', 2.0, 0, PI / 2, 6, 1);
    for (const sg of [-1, 1]) { const side = sg < 0 ? PI : 0; // side graphics stand upright for someone looking at the car from that side
      roundel(-.14, sg * .8, 15, side); word('VOLTRIQ', .42, sg * .8, side, 10, 0);
      word('SKARN', 1.93, sg * .84, PI / 2, 5.5, 1); word('TORQA', -.96, sg * .88, PI / 2, 6.5, 0); word('FENWAVE', -2.12, sg * .8, PI / 2, 6, 1);
      carAt(c, f, 1.0, sg * .5, 0); c.fillStyle = '#d81e2c'; c.beginPath(); c.arc(0, 0, 2.6, 0, 7); c.fill(); c.fillStyle = wht; c.font = '700 3.6px Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('E', 0, .2); // extinguisher pull
      carAt(c, f, .62, sg * .6, side); c.fillStyle = wht; c.font = `600 3.4px ${carFONT_T}`; c.textAlign = 'left'; c.fillText(sg < 0 ? 'R. VASK' : 'I. OKONJI', 0, 0); c.fillStyle = B; c.fillRect(-5, -1.5, 3.6, 1.5); c.fillStyle = N; c.fillRect(-5, 0, 3.6, 1.5); }
    c.restore();
  }
  c.setTransform(1, 0, 0, 1, 0, 0);
  [[0, A, sc.a], [448, B, sc.b]].forEach(([x, col, raw]) => { const on = white(raw) || raw[1] / Math.max(raw[0], raw[1], raw[2]) > .75 ? ink : wht; // wing upper surfaces, one per face
    c.fillStyle = col; c.fillRect(x, 896, 448, 128); c.fillStyle = N; c.fillRect(x, 896, 448, 12); c.fillStyle = ink; c.fillRect(x, 1010, 448, 14);
    c.fillStyle = on; c.font = `italic 700 78px ${carFONT_T}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('VOLTRIQ', x + 224, 962); c.font = `400 50px ${carFONT_N}`; c.fillText(sc.num, x + 46, 962); c.fillText(sc.num, x + 402, 962); });
  for (let y = 896; y < 1024; y += 4) for (let x = 896; x < 1024; x += 4) { c.fillStyle = ((x + y) / 4) % 4 < 2 ? '#131518' : '#090a0b'; c.fillRect(x, y, 4, 4); }
}
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { for (const f of carRedraw) f(); }); // the display faces usually land after the first draw

/* ---- geometry helpers ---- */
function carSoup() { // flat-shaded triangle soup. Points are [x, y, z] or [x, y, z, u, v]; hint is a rough outward direction used to fix the winding
  const P = [], N = [], U = [], va = V(), vb = V(), vn = V();
  const tri = (a, b, c, uv, hint) => {
    vn.crossVectors(va.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]), vb.set(c[0] - a[0], c[1] - a[1], c[2] - a[2])); if (vn.lengthSq() < 1e-14) return; vn.normalize();
    if (hint && vn.x * hint[0] + vn.y * hint[1] + vn.z * hint[2] < 0) { const t = b; b = c; c = t; vn.negate(); }
    for (const p of [a, b, c]) { P.push(p[0], p[1], p[2]); N.push(vn.x, vn.y, vn.z); if (p.length > 3) U.push(p[3], p[4]); else U.push(uv[0], uv[1]); }
  };
  return { tri, quad: (a, b, c, d, uv, hint) => { tri(a, b, c, uv, hint); tri(a, c, d, uv, hint); },
    geo() { const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T3.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new T3.Float32BufferAttribute(U, 2)); return g; } };
}
function carLathe(pts, seg, tile) { // surface of revolution about X from [radius, x, u, v] points. The visible side is on the left walking the profile with x to the right and radius up
  const pos = [], uv = [], idx = [], n = pts.length;
  for (let j = 0; j <= seg; j++) { const a = j / seg * 2 * PI, cs = Math.cos(a), sn = Math.sin(a); for (const p of pts) { pos.push(p[1], p[0] * cs, p[0] * sn); uv.push(p[2] + j / seg * (tile || 0), p[3]); } }
  for (let j = 0; j < seg; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + n; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T3.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const nr = g.attributes.normal; for (let i = 0; i < n; i++) { const b = seg * n + i, y = nr.getY(i) + nr.getY(b), z = nr.getZ(i) + nr.getZ(b), x = nr.getX(i) + nr.getX(b), l = Math.hypot(x, y, z) || 1; nr.setXYZ(i, x / l, y / l, z / l); nr.setXYZ(b, x / l, y / l, z / l); } // close the seam
  return g;
}
const carFlat = (geo, n) => { const uv = geo.attributes.uv, s = carSw(n); for (let i = 0; i < uv.count; i++) uv.setXY(i, s[0], s[1]); return geo; };
const carWeave = (x, y) => [(16 + x * 200) / 1024, carTV(400 + y * 200)]; // planar fit into the carbon tile of the parts atlas

function carSkin() { // the painted shell: a height field over the plan outline, with the wheel arches and cockpit cut by sliding vertices onto the cut line
  const us = [], hu = [0, .09, .18, .27, .35, .42, .48, .53, .57, .592, .6, .66, .75, .84, .89, .93, .965, .99, 1]; for (let i = hu.length - 1; i > 0; i--) us.push(-hu[i]); us.push(...hu);
  const zs = [2.42, 2.414, 2.4, 2.375, 2.34, 2.3, 2.25, 2.18, 2.1]; for (let z = 2.01; z > -2.38; z -= .0886) zs.push(z); zs.push(carZT);
  const NU = us.length, NZ = zs.length, X = [], Z = [], F = [], R2 = carRA * carRA;
  const arch = (u, za, s) => { let d = s * .4; for (let k = 0; k < 8; k++) d = s * Math.sqrt(Math.max(0, R2 - carHgt(u * carWid(za + d), za + d) ** 2)); return d; }; // where the arch cylinder meets the skin
  for (const z0 of zs) for (const u of us) {
    let z = z0, x = u * carWid(z), f = 0;
    if (Math.abs(u) >= carUIN) for (const za of [carZF, carZR]) { const d = z - za; if (Math.abs(d) < carRA && carHgt(x, z) ** 2 + d * d < R2) { z = za + arch(u, za, d < 0 ? -1 : 1); x = u * carWid(z); f = 1; } }
    const cf = carCnp(x, z); if (cf < 1) { if (cf < 1e-3) { x = 0; z = carCZ + carCLF; } else { x /= cf; z = carCZ + (z - carCZ) / cf; } f = 2; }
    X.push(x); Z.push(z); F.push(f);
  }
  const face = sg => {
    const pos = [], uv = [], idx = [];
    for (let n = 0; n < X.length; n++) { const x = X[n], z = Z[n], h = carHgt(x, z), s = Math.sign(x) * (Math.abs(x) + carHgt(x, z, 1) - h); pos.push(x, sg * h, z); uv.push((z + 2.5) / 5, carTV(sg > 0 ? (carSM - s) * carKY : 448 + (carSM + s) * carKY)); }
    for (let j = 0; j < NZ - 1; j++) for (let i = 0; i < NU - 1; i++) { const a = j * NU + i, b = a + 1, c = a + NU, d = c + 1; if (F[a] && F[b] && F[c] && F[d]) continue; if (sg > 0) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d); }
    const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T3.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const nr = g.attributes.normal; for (let j = 0; j < NZ; j++) for (const i of [0, NU - 1]) { const n = j * NU + i, l = Math.hypot(nr.getX(n), nr.getZ(n)) || 1; nr.setXYZ(n, nr.getX(n) / l, 0, nr.getZ(n) / l); } // the two faces meet square at the waist
    return g;
  };
  const S = carSoup(), lin = carSw(12), K = 5;
  for (const za of [carZF, carZR]) for (const s of [-1, 1]) {
    const col = us.map(u => { if (Math.abs(u) < carUIN) return null; const d = arch(u, za, s), th = Math.atan2(carHgt(u * carWid(za + d), za + d), Math.abs(d)), p = []; for (let k = 0; k <= K; k++) { const a = th * (1 - 2 * k / K), z = za + s * carRA * Math.cos(a); p.push([u * carWid(z), carRA * Math.sin(a), z]); } return p; });
    for (let i = 0; i < NU - 1; i++) if (col[i] && col[i + 1]) for (let k = 0; k < K; k++) S.quad(col[i][k], col[i + 1][k], col[i + 1][k + 1], col[i][k + 1], lin, [0, -col[i][k][1] - col[i][k + 1][1], -s]); // arch liner
  }
  for (const za of [carZF, carZR]) for (const sx of [-1, 1]) { const u = sx * carUIN, ring = []; // arch inner wall
    for (const s of [1, -1]) { const d = arch(u, za, s), th = Math.atan2(carHgt(u * carWid(za + d), za + d), Math.abs(d)); for (let k = 0; k <= K; k++) { const a = s * th * (1 - 2 * k / K), z = za + s * carRA * Math.cos(a); ring.push([u * carWid(z), carRA * Math.sin(a), z]); } }
    const ctr = [u * carWid(za), 0, za]; for (let k = 0; k < ring.length; k++) S.tri(ctr, ring[k], ring[(k + 1) % ring.length], lin, [sx, 0, 0]); }
  for (let m = 0; m < 40; m++) { const a = carRim(m / 40 * 2 * PI), b = carRim((m + 1) / 40 * 2 * PI), ha = carHgt(a[0], carCZ + a[1]), hb = carHgt(b[0], carCZ + b[1]); // cockpit tub wall
    S.quad([a[0], ha, carCZ + a[1]], [b[0], hb, carCZ + b[1]], [b[0], -hb, carCZ + b[1]], [a[0], -ha, carCZ + a[1]], carSw(15), [-a[0], 0, -a[1]]); }
  for (let i = 0; i < 24; i++) { const q = k => { const x = (k / 12 - 1) * carWid(carZT) * .995, y = carHgt(x, carZT) * .93; return [[x, y, carZT + .035, x * 1.6, carTV(288 - y * 200)], [x, -y, carZT + .035, x * 1.6, carTV(288 + y * 200)]]; }, a = q(i), b = q(i + 1); S.quad(a[1], b[1], b[0], a[0], null, [0, 0, -1]); } // meshed tail panel, set in from the shell's lip
  return { top: face(1), bottom: face(-1), inner: S.geo() };
}

function carWheel() { // tyre, rim, spokes and nut merged into one mesh. Local +X is outboard
  const g = new T3.Group(), rm = carSw(0), dk = carSw(1), put = (geo, x, y, z) => { const m = new T3.Mesh(geo, carPart); m.position.set(x || 0, y || 0, z || 0); g.add(m); return m; };
  const wall = s => [[.33, s * .165, 0, carTV(220)], [.4, s * .182, 0, carTV(196)], [.46, s * .176, 0, carTV(158)], [.49, s * .152, 0, carTV(132)]];
  put(carLathe(wall(-1), 32, 2)); put(carLathe(wall(1).reverse(), 32, -2)); // lettering reads clockwise from outside
  put(carLathe([[.49, -.152, 0, carTV(2)], [.499, -.12, 0, carTV(12)], [.5, 0, 0, carTV(64)], [.499, .12, 0, carTV(116)], [.49, .152, 0, carTV(126)]], 32, 14));
  put(carLathe([[.335, .163, rm[0], rm[1]], [.345, .186, rm[0], rm[1]], [.318, .176, rm[0], rm[1]], [.302, .14, dk[0], dk[1]], [.3, -.165, dk[0], dk[1]], [.335, -.165, dk[0], dk[1]]], 32));
  put(carLathe([[.09, .04, dk[0], dk[1]], [.09, .095, rm[0], rm[1]], [.055, .112, rm[0], rm[1]], [0, .112, rm[0], rm[1]]], 14));
  const nut = carSw(13); put(carLathe([[.044, .11, nut[0], nut[1]], [.044, .15, nut[0], nut[1]], [0, .15, nut[0], nut[1]]], 6));
  const sp = carFlat(new T3.BoxGeometry(.03, .25, .03), 0);
  for (let k = 0; k < 10; k++) { const a = (k >> 1) * PI * .4 + (k % 2 ? .15 : -.15), m = put(sp, .104, Math.cos(a) * .185, Math.sin(a) * .185); m.rotation.set(a, 0, -.22); }
  bake(g); return g.children[0].geometry;
}

function carWing(lower) { // main plane with gurney, endplates and swan-neck pylons, about its own pivot. The lower wing is mounted mirrored, so its graphic is laid out the other way
  const S = carSoup(), up = [[.2, 0], [.1, .03], [-.02, .04], [-.16, .024], [-.215, .012], [-.22, .04]], dn = [[.2, 0], [.05, -.022], [-.22, 0]], X = .97, cb = (z, y) => [(900 + (z + .5) * 150) / 1024, carTV(904 + (y + .56) * 150)];
  const gu = x => (lower ? 448 + (x + X) / (2 * X) * 448 : (X - x) / (2 * X) * 448) / 1024;
  for (let i = 0; i < up.length - 1; i++) { const a = up[i], b = up[i + 1], va = carTV(902 + (.2 - a[0]) / .42 * 116), vb = carTV(902 + (.2 - b[0]) / .42 * 116); S.quad([X, a[1], a[0], gu(X), va], [-X, a[1], a[0], gu(-X), va], [-X, b[1], b[0], gu(-X), vb], [X, b[1], b[0], gu(X), vb], null, i === 4 ? [0, 0, 1] : [0, 1, 0]); }
  for (let i = 0; i < dn.length - 1; i++) { const a = dn[i], b = dn[i + 1]; S.quad([X, a[1], a[0], ...cb(a[0], -.2)], [-X, a[1], a[0], ...cb(a[0], .2)], [-X, b[1], b[0], ...cb(b[0], .2)], [X, b[1], b[0], ...cb(b[0], -.2)], null, [0, -1, 0]); }
  S.quad([X, .04, -.22, ...cb(0, 0)], [-X, .04, -.22, ...cb(0, .1)], [-X, 0, -.22, ...cb(.02, .1)], [X, 0, -.22, ...cb(.02, 0)], null, [0, 0, -1]);
  const plate = (x, th, pts) => { for (const o of [-1, 1]) { const q = pts.map(p => [x + o * th, p[1], p[0], ...cb(p[0], p[1])]); for (let i = 1; i < q.length - 1; i++) S.tri(q[0], q[i], q[i + 1], null, [o, 0, 0]); }
    pts.forEach((p, i) => { const n = pts[(i + 1) % pts.length]; S.quad([x - th, p[1], p[0], ...cb(p[0], p[1])], [x + th, p[1], p[0], ...cb(p[0], p[1])], [x + th, n[1], n[0], ...cb(n[0], n[1])], [x - th, n[1], n[0], ...cb(n[0], n[1])], null, [0, (p[0] - n[0]), (n[1] - p[1])]); }); };
  for (const sx of [-1, 1]) { plate(sx * (X + .012), .012, [[.3, .07], [-.3, .13], [-.44, .1], [-.4, -.34], [-.12, -.4], [.22, -.1]]); plate(sx * .36, .011, [[.12, -.012], [-.1, -.012], [-.03, -.56], [.2, -.56]]); }
  return S.geo();
}

let carTpl = null, carCount = 0;
function carTemplate() {
  const g = new T3.Group(), rig = new T3.Group(), top = new T3.Group(), named = n => { const m = new T3.MeshBasicMaterial(); m.name = n; return m; };
  const PAINT = named('paint'), TAIL = named('tail'), DISC = named('disc'), boxes = {}, box = n => boxes[n] || (boxes[n] = carFlat(new T3.BoxGeometry(1, 1, 1), n));
  rig.name = 'rig'; rig.userData.live = true; g.add(rig); rig.add(top);
  const put = (geo, mat, par, x, y, z, sx, sy, sz) => { const m = new T3.Mesh(geo, mat); m.position.set(x || 0, y || 0, z || 0); if (sx) m.scale.set(sx, sy, sz); par.add(m); return m; };
  const bar = (par, a, b, w, t, n) => { const m = put(box(n), carPart, par, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, w, t, a.distanceTo(b)); m.lookAt(b); return m; }; // box from a to b
  const rib = (S, pts, w, n, lift, yf) => { const uv = carSw(n), Lf = [], Rt = []; yf = yf || carHgt; // strip that follows the skin (or the glass) along [x, z] points
    pts.forEach((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]; let dx = b[0] - a[0], dz = b[1] - a[1]; const l = Math.hypot(dx, dz) || 1; dx *= w / 2 / l; dz *= w / 2 / l; const q = (x, z) => [x, yf(x, z) + lift, z]; Lf.push(q(p[0] - dz, p[1] + dx)); Rt.push(q(p[0] + dz, p[1] - dx)); });
    for (let i = 0; i < pts.length - 1; i++) S.quad(Lf[i], Rt[i], Rt[i + 1], Lf[i + 1], uv, [0, 1, 0]); };
  const sk = carSkin(); put(sk.top, PAINT, rig); put(sk.bottom, PAINT, rig); put(sk.inner, carPart, rig);

  // ---- one face's worth of detail, mirrored onto the other face further down ----
  const S = carSoup();
  { const NR = 6, NS = 40, pos = [0, carCP, carCZ], idx = []; // canopy glass
    for (let k = 1; k <= NR; k++) for (let m = 0; m < NS; m++) { const b = carRim(m / NS * 2 * PI), r = k / NR * 1.03, x = b[0] * r, z = carCZ + b[1] * r; pos.push(x, carGlassY(x, z), z); }
    for (let m = 0; m < NS; m++) { const n = (m + 1) % NS; idx.push(0, 1 + n, 1 + m); for (let k = 0; k < NR - 1; k++) { const a = 1 + k * NS, b = a + NS; idx.push(a + m, b + n, b + m, a + m, a + n, b + n); } }
    const gg = new T3.BufferGeometry(); gg.setAttribute('position', new T3.Float32BufferAttribute(pos, 3)); gg.setIndex(idx); gg.computeVertexNormals(); put(gg, carGlass, top);
    for (let m = 0; m < NS; m++) { const q = (mm, r) => { const b = carRim(mm / NS * 2 * PI), x = b[0] * r, z = carCZ + b[1] * r; return [x, carGlassY(x, z) + .004, z]; }; S.quad(q(m, .9), q(m + 1, .9), q(m + 1, 1.04), q(m, 1.04), carSw(3), [0, 1, 0]); } } // black band where the glass is bonded in
  const hoop = [], spine = []; for (let k = -8; k <= 8; k++) hoop.push([k / 8 * .385, carCZ - .14]); for (let k = 0; k <= 8; k++) spine.push([0, carCZ - .14 - k / 8 * (carCLR - .16)]);
  rib(S, hoop, .055, 15, .006, carGlassY); rib(S, spine, .07, 15, .006, carGlassY); // roll hoop and roof spine over the glass
  rib(S, [[0, -.72], [0, -1.2], [0, -1.7], [0, -2.2]], .05, 15, .012); // spine ridge down the engine cover
  for (const sx of [-1, 1]) {
    for (const q of [[.63, 2.17], [.73, 2.14], [.83, 2.1]]) rib(S, [[sx * (q[0] - .028), q[1]], [sx * (q[0] + .028), q[1]]], .04, 5, .008); // LED projector cells
    rib(S, [[sx * .56, 2.265], [sx * .7, 2.24], [sx * .9, 2.16], [sx * .975, 2.05]], .014, 6, .008); // running light
    for (const x of [.33, .47]) { const z0 = -1.92, z1 = carZT, a = [sx * x, carHgt(sx * x, z0) - .01, z0], b = [sx * x, carHgt(sx * x, z1) - .01, z1], c = [sx * x, carHgt(sx * x, z1) + .1, z1], d = [sx * x, carHgt(sx * x, z0) + .015, z0]; for (const o of [-1, 1]) S.quad(a, b, c, d, carSw(15), [o, 0, 0]); } // diffuser strakes
    const mb = V(sx * .6, carHgt(sx * .6, .84) - .01, .84), mt = V(sx * .66, mb.y + .075, .8); bar(top, mb, mt, .05, .012, 15); // mirror: teardrop pod on a short blade
    put(carFlat(new T3.SphereGeometry(1, 10, 6), 15), carPart, top, mt.x + sx * .03, mt.y + .018, mt.z + .02, .085, .034, .075); put(box(4), carPart, top, mt.x + sx * .03, mt.y + .018, mt.z - .036, .13, .046, .008);
    put(carFlat(new T3.CylinderGeometry(.05, .05, .012, 14), 4), carPart, top, sx * .82, carHgt(sx * .82, -.55) + .004, -.55); // fuel cap
  }
  const wy = (x, z) => V(x, carGlassY(x, z) + .014, z); bar(top, wy(.02, carCZ + carCLF * .97), wy(.2, carCZ + .5), .014, .01, 3); bar(top, wy(.06, carCZ + .58), wy(.34, carCZ + .4), .022, .012, 3); // wiper arm and blade
  bar(top, V(0, carHgt(0, -.95) + .005, -.86), V(0, carHgt(0, -1.05) + .045, -1.06), .016, .05, 15); bar(top, V(0, carHgt(0, -1.05), -1.05), V(0, carHgt(0, -1.05) + .085, -1.12), .006, .006, 4); // GPS fin and aerial
  put(S.geo(), carPart, top);
  const bot = top.clone(); bot.scale.y = -1; rig.add(bot);

  // ---- centre-plane parts ----
  const M = carSoup();
  { const row = []; for (let k = 0; k <= 16; k++) { const z = 1.99 + k / 16 * .525, x = 1.145 * Math.pow(Math.max(0, 1 - Math.pow((z - 1.9) / .615, 2.4)), 1 / 2.4); row.push([x, z]); } // splitter blade: on the mid plane, so it has to start ahead of the tyres
    const P4 = (x, y, z) => [x, y, z, ...carWeave(x + 1.2, z - 1.5)];
    for (let k = 0; k < 16; k++) { const a = row[k], b = row[k + 1]; for (const y of [-.014, .014]) M.quad(P4(-a[0], y, a[1]), P4(a[0], y, a[1]), P4(b[0], y, b[1]), P4(-b[0], y, b[1]), null, [0, y, 0]);
      for (const sx of [-1, 1]) M.quad(P4(sx * a[0], -.014, a[1]), P4(sx * a[0], .014, a[1]), P4(sx * b[0], .014, b[1]), P4(sx * b[0], -.014, b[1]), null, [sx * (b[1] - a[1]), 0, a[0] - b[0]]); } }
  put(M.geo(), carPart, rig);
  for (const sx of [-1, 1]) {
    put(box(15), carPart, rig, sx * 1.125, 0, 2.1, .014, .13, .2); // splitter end fence
    put(box(0), TAIL, rig, sx * .615, 0, carZT - .004, .77, .034, .05); put(box(0), TAIL, rig, sx * 1.0, 0, carZT - .004, .034, .3, .05); // light bar and corner blades
    for (const sy of [-1, 1]) { const t = put(carLathe([[.061, -.1, 0, carTV(368)], [.061, .075, .93, carTV(368)], [.05, .078, 1, carTV(368)], [.05, -.09, ...carSw(12)]], 14), carPart, rig, sx * .088, sy * .088, carZT); t.rotation.y = PI / 2; } // quad exhaust tips
    for (const [z, d] of [[carZF, -1], [carZR, 1]]) { const x = sx * (z > 0 ? PX : PX + .03);
      put(carLathe([[.12, -.016, 0, 0], [.272, -.016, 0, 0], [.272, .016, 0, 0], [.12, .016, 0, 0]], 24), DISC, rig, x, 0, z); put(box(2), carPart, rig, x, 0, z + d * .215, .066, .17, .1); put(box(4), carPart, rig, x - sx * .12, 0, z, .3, .06, .06); } // disc, caliper, stub axle
  }
  put(box(12), carPart, rig, 0, 0, carZT + .03, .3, .3, .012); // black recess behind the pipes
  const hook = carFlat(new T3.TorusGeometry(.045, .012, 6, 12), 10); put(hook, carPart, rig, .42, 0, 2.5).rotation.y = PI / 2; put(hook, carPart, rig, -.72, 0, carZT - .05).rotation.y = PI / 2; // tow eyes

  // ---- moving parts ----
  const wheel = carWheel();
  for (let k = 0; k < 4; k++) { const sx = k % 2 ? -1 : 1, rear = k > 1, kn = new T3.Group(), w = new T3.Mesh(wheel, carPart); kn.name = 'k' + k; kn.userData.live = true; kn.position.set(sx * (rear ? PX + .03 : PX), 0, rear ? carZR : carZF); kn.rotation.y = sx < 0 ? PI : 0;
    w.name = 'w' + k; w.userData.d = sx; if (rear) w.scale.x = 1.06; kn.add(w); rig.add(kn); }
  for (const lower of [0, 1]) { const w = new T3.Mesh(carWing(lower), PAINT); w.name = lower ? 'wingB' : 'wingT'; w.userData.live = true; w.position.z = -2.2; if (lower) w.scale.y = -1; rig.add(w); }
  const seat = new T3.Group(), Q = carSoup(), z0 = carCZ; seat.name = 'seat'; seat.userData.live = true; rig.add(seat); // the driver's pod rolls over with the car so the driver always sits heads-up
  for (let i = 0; i < 6; i++) { const p = k => { const x = (k / 3 - 1) * .34, y = -.25 + .1 * (x / .34) ** 2; return [[x, y, z0 - .78, ...carWeave(x + .4, 0)], [x, y, z0 + .74, ...carWeave(x + .4, 1.2)]]; }, a = p(i), b = p(i + 1); for (const o of [-1, 1]) Q.quad(a[0], b[0], b[1], a[1], null, [0, o, 0]); }
  put(Q.geo(), carPart, seat);
  bar(seat, V(0, -.21, z0 - .1), V(0, .1, z0 - .4), .38, .05, 15); put(box(15), carPart, seat, 0, .14, z0 - .43, .22, .16, .06); // seat back and head rest
  bar(seat, V(0, -.13, z0 + .14), V(0, .03, z0 - .25), .34, .15, 7); // torso
  for (const sx of [-1, 1]) { bar(seat, V(sx * .17, .03, z0 - .2), V(sx * .1, .06, z0 + .3), .07, .07, 7); bar(seat, V(sx * .1, -.13, z0 + .14), V(sx * .1, -.04, z0 + .72), .11, .1, 7); put(box(3), carPart, seat, sx * .1, .065, z0 + .32, .06, .06, .07); }
  const helm = new T3.SphereGeometry(.125, 14, 10), hu = helm.attributes.uv; for (let i = 0; i < hu.count; i++) hu.setXY(i, (512 + hu.getX(i) * 256) / 1024, carTV(384 + (1 - hu.getY(i)) * 128)); put(helm, carPart, seat, 0, .17, z0 - .21);
  put(box(3), carPart, seat, 0, .07, z0 + .34, .25, .13, .03); put(box(14), carPart, seat, 0, .075, z0 + .322, .09, .06, .01); bar(seat, V(0, .06, z0 + .34), V(0, -.02, z0 + .72), .05, .05, 3); // wheel, display, column
  put(box(15), carPart, seat, 0, .1, z0 + .68, .62, .05, .3); // dash cowl
  bake(seat);
  { const pos = [], col = [], cone = (x, y, r, c) => { for (let i = 0; i < 8; i++) { const a = i * PI / 4, b = a + PI / 4; pos.push(x + Math.cos(a) * r, y + Math.sin(a) * r, 0, x + Math.cos(b) * r, y + Math.sin(b) * r, 0, x, y, -1); col.push(c[0], c[1], c[2], c[0], c[1], c[2], 0, 0, 0); } }; // exhaust flames: unit length, scaled along Z by throttle
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) { cone(sx * .088, sy * .088, .05, [2.6, 1.1, .25]); cone(sx * .088, sy * .088, .028, [.6, .9, 1.5]); }
    const fg = new T3.BufferGeometry(); fg.setAttribute('position', new T3.Float32BufferAttribute(pos, 3)); fg.setAttribute('color', new T3.Float32BufferAttribute(col, 3)); const fl = new T3.Mesh(fg, carFlameMat); fl.name = 'flame'; fl.userData.live = true; fl.position.z = carZT - .08; fl.frustumCulled = false; rig.add(fl); }
  bake(rig); return g;
}

function buildCar(sc) {
  if (!carTpl) carTpl = carTemplate(); if (!carEnv) carMakeEnv();
  const k = carCount++, g = carTpl.clone(), fx = { dT: 1, dB: 0, spin: 0, heat: 0, brk: 0, wheels: [], knuckles: [] };
  const liv = canvasTex(1024, 1024, c => carLiveryDraw(c, sc, k)); liv.encoding = T3.sRGBEncoding; carRedraw.push(() => { carLiveryDraw(liv.image.getContext('2d'), sc, k); liv.needsUpdate = true; });
  const paint = carNoPoint(new T3.MeshPhysicalMaterial({ map: liv, normalMap: carNorm, clearcoatNormalMap: carNorm, roughness: .45, metalness: .1, clearcoat: 1, clearcoatRoughness: .12, envMap: carEnv.texture, envMapIntensity: .5 })); paint.color.copy(carPart.color); carEnvMats.push(paint); fx.paint = paint;
  fx.tail = new T3.MeshBasicMaterial({ color: new T3.Color(1.1, .06, .04) });
  fx.disc = new T3.MeshStandardMaterial({ color: 0x24262a, roughness: .5, metalness: .7, emissive: 0x000000, side: T3.DoubleSide });
  g.traverse(o => { if (!o.isMesh) return; const n = o.material.name; if (n === 'paint') o.material = paint; else if (n === 'tail') o.material = fx.tail; else if (n === 'disc') o.material = fx.disc; });
  fx.rig = g.getObjectByName('rig'); fx.wingT = g.getObjectByName('wingT'); fx.wingB = g.getObjectByName('wingB'); fx.seat = g.getObjectByName('seat'); fx.flame = g.getObjectByName('flame');
  for (let i = 0; i < 4; i++) { fx.wheels.push(g.getObjectByName('w' + i)); fx.knuckles.push(g.getObjectByName('k' + i)); }
  fx.colA = new T3.Color(sc.a[0], sc.a[1], sc.a[2]).multiplyScalar(.7); fx.colB = new T3.Color(sc.b[0], sc.b[1], sc.b[2]).multiplyScalar(.8);
  makeTrail(fx); scene.add(g); return { g, fx };
}
// merge every static mesh under root into one mesh per material (skips nodes flagged userData.live). Mirrored parts get their winding turned back
function bake(root) {
  root.updateMatrixWorld(true); const inv = new T3.Matrix4().copy(root.matrixWorld).invert(), by = new Map(), kill = [];
  (function walk(o) { for (const ch of o.children) { if (ch.userData.live || ch.isInstancedMesh || ch.isLineSegments) continue;
    if (ch.isMesh) { const m = new T3.Matrix4().multiplyMatrices(inv, ch.matrixWorld), ge = (ch.geometry.index ? ch.geometry.toNonIndexed() : ch.geometry.clone()).applyMatrix4(m);
      if (m.determinant() < 0) for (const k of ['position', 'normal', 'uv']) { const at = ge.attributes[k]; if (!at) continue; const a = at.array, n = at.itemSize; for (let i = 0; i < a.length; i += n * 3) for (let j = 0; j < n; j++) { const t = a[i + n + j]; a[i + n + j] = a[i + 2 * n + j]; a[i + 2 * n + j] = t; } }
      if (!by.has(ch.material)) by.set(ch.material, []); by.get(ch.material).push(ge); kill.push(ch); } else walk(ch); } })(root);
  for (const k of kill) k.parent.remove(k);
  for (const [mat, list] of by) { let n = 0; for (const ge of list) n += ge.attributes.position.count;
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2); let o = 0;
    for (const ge of list) { pos.set(ge.attributes.position.array, o * 3); nor.set(ge.attributes.normal.array, o * 3); if (ge.attributes.uv) uv.set(ge.attributes.uv.array, o * 2); o += ge.attributes.position.count; }
    const out = new T3.BufferGeometry(); out.setAttribute('position', new T3.BufferAttribute(pos, 3)); out.setAttribute('normal', new T3.BufferAttribute(nor, 3)); out.setAttribute('uv', new T3.BufferAttribute(uv, 2)); root.add(new T3.Mesh(out, mat)); }
}

// tail-light streaks: two thin ribbons per car in one mesh
const TR = 10;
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
const dum = new T3.Object3D(), carVA = V(), carVB = V(), carVR = V(), carRed = new T3.Color(1.7, .1, .05);
function burst(car, count, spd, r, g, b) { for (let k = 0; k < count; k++) emit(carVA.copy(car.pos).addScaledVector(car.n, -H * .8), rv(carVB, spd).addScaledVector(car.vel, .7).addScaledVector(car.n, spd * .4), r, g, b, .3 + Math.random() * .5); }
function animCar(c, dt) {
  const fx = c.fx, g = c.mesh, rig = fx.rig, sp = c.vel.length(), sp01 = Math.min(1, sp / 100), bo = c.boosting || c.surge > 0 ? 1 : 0, fs = c.flip ? -1 : 1, k = Math.min(1, dt * 10);
  g.position.copy(c.pos); g.quaternion.copy(c.q);
  if (SD.state === 'paused') return;
  const brake = SD.locked ? 0 : c.input.brake * Math.min(1, sp / 30);
  // the rig settles onto whichever face is down, leans out of corners and pitches under brakes and power
  rig.position.y += (-fs * (H - RF) - rig.position.y) * k;
  rig.rotation.z += (-c.steer * .022 * sp01 - rig.rotation.z) * k; rig.rotation.x += (fs * (brake * .014 - c.gas * .005 - bo * .007) - rig.rotation.x) * k * .5;
  fx.spin = (fx.spin + fs * clamp(c.vF, -13, 13) / RF * dt) % (2 * PI); // capped so the spokes blur instead of strobing
  for (let i = 0; i < 4; i++) { const w = fx.wheels[i]; w.rotation.x = fx.spin * w.userData.d; if (i < 2) fx.knuckles[i].rotation.set(0, (i ? PI : 0) - fs * c.steer * .24, 0); } // all three angles: a cloned half turn about Y comes back as a half turn about X and Z
  fx.brk += (brake - fx.brk) * Math.min(1, dt * 14); fx.heat += (brake - fx.heat) * Math.min(1, dt * (brake > fx.heat ? 2.2 : .5));
  fx.tail.color.setRGB(1.1 + fx.brk * 4.4, .06 + fx.brk * .3, .04 + fx.brk * .16); const ht = fx.heat * fx.heat; fx.disc.emissive.setRGB(ht * 3.4, ht * fx.heat * 1.1, ht * ht * .15);
  // the wing on the face away from the surface rises and tips into an air brake; in the air both come up
  fx.dT += ((!c.on || !c.flip ? 1 : 0) - fx.dT) * Math.min(1, dt * 7); fx.dB += ((!c.on || c.flip ? 1 : 0) - fx.dB) * Math.min(1, dt * 7);
  fx.wingT.position.y = .27 + fx.dT * .43; fx.wingT.rotation.x = fx.dT * (.1 + fx.brk * .45); fx.wingB.position.y = -.27 - fx.dB * .43; fx.wingB.rotation.x = -fx.dB * (.1 + fx.brk * .45);
  if (c.on) fx.seat.rotation.z += ((c.flip ? PI : 0) - fx.seat.rotation.z) * Math.min(1, dt * 9);
  const pw = c.gas * .16 + bo * 1.5; fx.flame.visible = pw > .02; if (pw > .02) fx.flame.scale.set(1 + bo * .7, 1 + bo * .7, pw * (.75 + Math.random() * .5));
  // tail-light streaks, sparks on walls and ceiling, spray in the open channel
  carVR.set(1, 0, 0).applyQuaternion(c.q); fx.trailAcc += dt; const shift = fx.trailAcc > 1 / 60, P = fx.trailPos; if (shift) fx.trailAcc = 0;
  const kd = track.def.kinds && track.def.kinds[track.kind[c.i]], dust = !SD.env.rain && (kd === 'sand' || kd === 'tarmac'); // dry tracks kick up dust where wet ones throw spray
  for (let t = 0; t < 2; t++) {
    const o = t * TR * 6; carVA.set((t ? 1 : -1) * 1.0, rig.position.y, carZT).applyQuaternion(c.q).add(c.pos);
    if (c.tele) for (let i = 0; i < TR; i++) { const q = o + i * 6; P[q] = P[q + 3] = carVA.x; P[q + 1] = P[q + 4] = carVA.y; P[q + 2] = P[q + 5] = carVA.z; } else if (shift) P.copyWithin(o + 6, o, o + (TR - 1) * 6);
    P[o] = carVA.x - carVR.x * .035; P[o + 1] = carVA.y - carVR.y * .035; P[o + 2] = carVA.z - carVR.z * .035; P[o + 3] = carVA.x + carVR.x * .035; P[o + 4] = carVA.y + carVR.y * .035; P[o + 5] = carVA.z + carVR.z * .035;
    if (c.on && sp > 30 && !reduced) {
      carVA.set((t ? 1 : -1) * PX, 0, carZR - .3).applyQuaternion(c.q).add(c.pos).addScaledVector(c.n, -H * .9);
      if (Math.abs(c.th) > 1.2) { if (Math.random() < .6) emit(carVA, rv(carVB, 5).addScaledVector(c.vel, .55).addScaledVector(c.n, 3 + Math.random() * 6), 3, 1.3, .25, .25 + Math.random() * .35); }
      else if (SD.env.rain ? track.A[c.i] < 2.6 : dust) emit(carVA, rv(carVB, 3).addScaledVector(c.vel, .3).addScaledVector(c.n, 5 + Math.random() * 7), dust ? .16 : .07, dust ? .13 : .11, dust ? .09 : .13, .3 + Math.random() * .25);
    }
  }
  if (track.shade) fx.paint.color.setScalar(carGain * track.shade[c.i]); // no shadows in the game: tracks with roofs publish how dark each sample is
  c.tele = false; fx.trailGeo.attributes.position.needsUpdate = true; fx.trailMat.color.copy(carRed).lerp(fx.colA, bo * .75).multiplyScalar(.05 + sp01 * .22 + fx.brk * .5 + bo * .5);
  if (c.light) { c.light.position.copy(c.pos).addScaledVector(c.n, 2.5); c.light.intensity = 2.4 + bo * 2; }
}
