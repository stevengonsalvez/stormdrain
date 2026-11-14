/* ================= LONDON SW1: the Westminster loop on a rainy night =================
   A street circuit through central London, anticlockwise, about 4.9 km: Piccadilly Circus, Lower Regent Street, Pall Mall, round the south-west
   corner of Trafalgar Square, Whitehall (split by the Cenotaph), Parliament Square, Westminster Bridge, the South Bank under the wheel and the
   Hungerford railway bridge, Waterloo Bridge, the Strand underpass (closed tube: walls and roof are road), the Strand, the north side of
   Trafalgar Square in front of the gallery, Haymarket and back round the Circus.
   Plan coordinates: x east, z south, metres, origin in the middle of Piccadilly Circus, street level y = 0, the Thames at LN_RIVER.
   Real street layout, simplified: junctions are opened up to radii a car can drive at speed, and the two legs that meet at the foot of
   Haymarket run 62 m apart and never touch. Everything here is drawn in code: no map data, no images, no real brands.
   This file holds the track def (built lazily: nothing is computed until the track is first loaded), the world builder lnWorld, and the
   few moving things (screens, train, the Cenotaph island). Prefix: ln. */
const LN_RIVER = -7, LN_SAG = .675; // every street has the same dish: the kerb stands LN_SAG above the crown line, so pavements are one flat level
// corners of the route [x, z, fillet radius], in driving order from the start line on Lower Regent Street
const LN_C = [[-72, 450, 72], [170, 450, 140], [460, 650, 110], [620, 1230, 62], [1090, 1230, 75], [1097, 1045, 300], [1160, 770, 300], [1272, 466, 80], [952, -3, 90], [560, 388, 120], [72, 388, 70], [72, -72, 72], [-72, -72, 72]];
const LN_START = [-72, 118];
// the Thames: centreline [x, z], LN_RW metres to each bank. It flows north past Westminster, then swings east after Waterloo Bridge.
const LN_THAMES = [[870, 2100], [870, 1230], [880, 1010], [950, 710], [1050, 436], [1134, 264], [1300, 125], [1600, 20], [2700, -60]], LN_RW = 130;
let lnGeo = null;
function lnPlan() {
  if (lnGeo) return lnGeo;
  const m = LN_C.length, D = [], dense = [], cum = [0];
  const add = (x, z) => { const k = dense.length; if (k && Math.hypot(x - dense[k - 1][0], z - dense[k - 1][1]) < .01) return; dense.push([x, z]); };
  const line = (ax, az, bx, bz) => { const l = Math.hypot(bx - ax, bz - az), k = Math.max(1, Math.round(l / 2)); for (let i = 0; i <= k; i++) add(lerp(ax, bx, i / k), lerp(az, bz, i / k)); };
  for (let k = 0; k < m; k++) { // fillet every corner: tangent points p0, p1 and the arc between them
    const a = LN_C[(k + m - 1) % m], c = LN_C[k], b = LN_C[(k + 1) % m], l0 = Math.hypot(c[0] - a[0], c[1] - a[1]), l1 = Math.hypot(b[0] - c[0], b[1] - c[1]);
    const d0 = [(c[0] - a[0]) / l0, (c[1] - a[1]) / l0], d1 = [(b[0] - c[0]) / l1, (b[1] - c[1]) / l1], cr = d0[0] * d1[1] - d0[1] * d1[0], ang = Math.acos(clamp(d0[0] * d1[0] + d0[1] * d1[1], -1, 1)), t = c[2] * Math.tan(ang / 2), sg = cr < 0 ? -1 : 1;
    D.push({ p0: [c[0] - d0[0] * t, c[1] - d0[1] * t], p1: [c[0] + d1[0] * t, c[1] + d1[1] * t], o: [c[0] - d0[0] * t - sg * d0[1] * c[2], c[1] - d0[1] * t + sg * d0[0] * c[2]], r: c[2], ang, sg });
  }
  add(LN_START[0], LN_START[1]);
  for (let k = 0; k < m; k++) { const d = D[k], prev = k ? D[k - 1].p1 : LN_START; line(prev[0], prev[1], d.p0[0], d.p0[1]);
    const a0 = Math.atan2(d.p0[1] - d.o[1], d.p0[0] - d.o[0]), q = Math.max(2, Math.round(d.r * d.ang / 2)); for (let i = 1; i <= q; i++) { const a = a0 + d.sg * d.ang * i / q; add(d.o[0] + d.r * Math.cos(a), d.o[1] + d.r * Math.sin(a)); } }
  line(D[m - 1].p1[0], D[m - 1].p1[1], LN_START[0], LN_START[1] - 2);
  // ease every corner in and out: three passes of a 26 m running mean turn the jump in curvature where a straight meets an arc into a ramp
  { const q = dense.length, w = 6; for (let pass = 0; pass < 3; pass++) { const o = dense.map(v => [v[0], v[1]]); for (let i = 0; i < q; i++) { let x = 0, z = 0; for (let j = -w; j <= w; j++) { const v = o[(i + j + q) % q]; x += v[0]; z += v[1]; } dense[i][0] = x / (2 * w + 1); dense[i][1] = z / (2 * w + 1); } } }
  for (let i = 1; i < dense.length; i++) cum.push(cum[i - 1] + Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]));
  const L = cum[cum.length - 1] + Math.hypot(dense[0][0] - dense[dense.length - 1][0], dense[0][1] - dense[dense.length - 1][1]);
  const sNear = (x, z) => { let b = 0, bd = 1e18; for (let i = 0; i < dense.length; i++) { const d = (dense[i][0] - x) ** 2 + (dense[i][1] - z) ** 2; if (d < bd) { bd = d; b = i; } } return cum[b]; };
  const xz = s => { s = mod(s, L); let lo = 0, hi = cum.length - 1; while (hi - lo > 1) { const md = (lo + hi) >> 1; if (cum[md] <= s) lo = md; else hi = md; } const f = clamp((s - cum[lo]) / Math.max(1e-6, cum[hi] - cum[lo]), 0, 1); return [lerp(dense[lo][0], dense[hi][0], f), lerp(dense[lo][1], dense[hi][1], f)]; };
  const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, zone = (s, a, b, ramp) => ss(a - ramp, a, s) * (1 - ss(b, b + ramp, s)); // 1 between a and b, eased over ramp outside
  const arcs = D.map(d => [sNear(d.p0[0], d.p0[1]), sNear(d.p1[0], d.p1[1])]); // where each corner starts and ends, in metres from the start line
  const sWest = sNear(870, 1230), sLoo = sNear(1134, 264), sT0 = sLoo + LN_RW + 4, sT1 = arcs[8][1] + 46; // bridge crowns, and the underpass: it starts to close at sT0, is a full tube from sT0 + 70 to sT1, and has opened again by sT1 + 70
  const A = { west: sWest, loo: sLoo, t0: sT0, t1: sT1, arcs, cenotaph: lerp(arcs[2][1], arcs[3][0], .56), rail: sNear(1149, 818), L };
  const yAt = s => 5 * zone(s, sWest, sWest, 175) + 6 * zone(s, sLoo, sLoo, 180) - 5 * zone(s, sT0 + 56, sT1 - 6, 92);
  const hwAt = s => 14.2 + 1.8 * (zone(s, arcs[11][0] - 60, L + 400, 50) + zone(s, -400, 250, 60)) + 3.8 * zone(s, arcs[2][1] + 30, arcs[3][0] - 60, 60) - 1.2 * zone(s, sWest, sWest, 170) - 1.2 * zone(s, sLoo - 100, sLoo, 110);
  const shape = (s, out) => { // cross-section at s: flat dished street, or the tube and the stretch that curls up into it
    const hw = hwAt(s), R0 = hw * hw / (2 * LN_SAG), t = s < (sT0 + sT1) / 2 ? clamp((s - sT0) / 70, 0, 1) : clamp((sT1 + 70 - s) / 70, 0, 1);
    if (t <= 0) { out[0] = R0; out[1] = Math.asin(hw / R0); } else if (t < .6) { const R = R0 * Math.pow(15 / R0, t / .6); out[0] = R; out[1] = Math.asin(Math.min(.9467, hw / R)); } else { const f = (t - .6) / .4; out[0] = lerp(15, 11, f); out[1] = lerp(1.243, PI, f * f * (3 - 2 * f)); }
    return out; };
  const names = [[0, 'PICCADILLY CIRCUS', 'Start and finish · long straight'], [arcs[0][0] - 20, 'PALL MALL', 'Left at Waterloo Place'], [arcs[1][1] + 40, 'TRAFALGAR SQUARE', 'Round the column'], [arcs[2][1] + 10, 'WHITEHALL', 'Split at the Cenotaph'],
    [arcs[3][0] - 150, 'PARLIAMENT SQUARE', 'Hard left at the clock tower'], [arcs[3][1] + 20, 'WESTMINSTER BRIDGE', 'Over the Thames'], [arcs[4][0], 'SOUTH BANK', 'Under the wheel and the railway'], [arcs[7][0] - 10, 'WATERLOO BRIDGE', 'Dome on the right'],
    [sT0 - 20, 'STRAND UNDERPASS', 'Closed tube · walls and roof are road'], [sT1 + 60, 'THE STRAND', 'Theatre row'], [arcs[9][0] - 20, 'GALLERY TERRACE', 'North side of the square'], [arcs[10][0] - 30, 'HAYMARKET', 'Flat out to the Circus'], [arcs[11][0] - 70, 'PICCADILLY CIRCUS', 0]];
  const pts = [], sh = [0, 0]; let ni = 0, kind = '';
  for (let s = 0; s < L - 12;) {
    const p = xz(s), y = yAt(s); shape(s, sh); const tube = s > sT0 + 24 && s < sT1 + 46, k = tube ? 'tunnel' : Math.abs(y) > .35 ? 'bridge' : 'street', row = [p[0], y, p[1], sh[0], sh[1]]; // street: level road, the only kind that mirrors the city. bridge: any open road off street level. tunnel: tiled
    if (ni < names.length && s >= names[ni][0] - 1e-6) { row[5] = names[ni][1]; row[6] = names[ni][2]; ni++; }
    if (k !== kind) { row[5] = row[5] || 0; row[6] = row[6] || 0; row[7] = 0; row[8] = kind = k; }
    pts.push(row); let st = s > sT0 - 20 && s < sT0 + 78 || s > sT1 - 8 && s < sT1 + 90 ? 14 : 30; // control points every 30 m, every 14 m where the section changes shape, every 15 m through the tighter corners
    for (let k = 0; k < m; k++) if (LN_C[k][2] < 100 && s > arcs[k][0] - 32 && s < arcs[k][1] + 18) st = Math.min(st, 15);
    s += st;
  }
  return lnGeo = { pts, A, L, xz, sNear, yAt, hwAt, dense, cum };
}
const lnDef = { id: 'londonsw1', name: 'LONDON SW1', upright: true, world: 'london', ground: -45, kinds: ['street', 'bridge', 'tunnel', 'tube'], dsProcedural: false, dsMirror: 0, // dsMirror: the destruct module copies its pieces upside down about street level, like everything else on a mirrored street
  // sections: 0 Piccadilly, 1 Pall Mall, 2 Trafalgar, 3 Whitehall, 4 Parliament Sq, 5 Westminster Br, 6 South Bank, 7 Waterloo Br, 8 underpass, 9 Strand, 10 gallery, 11 Haymarket
  pads: [[0, 300, .055], [3, 200, -.06], [3, 260, .06], [5, 250, 0], [8, 110, PI / 2, 3, 60, PI / 2], [8, 140, -PI / 2, 3, 60, -PI / 2], [9, 40, .05], [11, 120, -.05]], // none on the Strand inside 160 m of the leap fork: a surge there would outrun the route
  routes: [{ name: 'WATERLOO TUBE', note: 'Under the river · tight', kind: 'pipe', a: 2512, tha: -.055, ma: .03, b: 3300, thb: -1, mb: .4, need: 40,
    pts: [[2560, -11, -.6, 40, .14, 0, 'bridge'], [2600, -17, -4.5, 30, .18], [2640, -23, -10, 7, 2, 0, 'tube'], [2690, -29, -16, 7, PI], [2740, -30, -20, 7, PI], [2810, -30, -23.5, 7, PI], [2940, -30, -29, 7, PI], [3060, -30, -22.5, 7, PI], [3160, -26, -12, 7, PI], [3215, -19, -4, 7, PI], [3262, -12.5, 2.5, 9, 2.4]],
    blocks: [[300, 0, .7], [520, PI, .8]], pads: [[420, 0], [600, 0]], bait: [250, 1.4] },
  { name: 'CAB RANK LEAP', note: 'Ramp over the rank · carry speed', kind: 'jump', a: 3690, tha: -.05, ma: .028, b: 3995, thb: -.05, mb: .03, need: 66,
    pts: [[3742, -11, 0, 30, .2, 0, 'bridge'], [3772, -21, 0, 30, .2], [3802, -28, .1, 30, .2], [3834, -29, 2.6, 30, .2], [3848, -29, 4.2, 30, .2], [3864, -29, 2.2, 30, .2], [3905, -27, .1, 30, .2], [3945, -16, 0, 30, .2]], // 29 m out: any nearer and a car in the air is inside the main sheet's landing margin
    gaps: [[158, 188]], pads: [[226, 0], [256, 0], [286, 0]], bait: [212, 0] }], // the point at 3848 is inside the gap: it only sets the slope of the two lips
  // live traffic (58-traffic.js): n vehicles out at once; runs are [from, to, lanes], lanes a bit mask (1 left kerb lane, 2 left of the crown, 4 right of the crown, 8 right kerb lane).
  // Whitehall keeps to the kerb lanes (the Cenotaph), South Bank, the Strand and the terrace to the right (route mouths and the leap's merge are on the left). Nothing between Haymarket and Pall Mall: the grid
  traffic: { n: 10, runs: [[380, 840, 15], [935, 1425, 9], [1560, 1840, 15], [1990, 2660, 12], [2760, 3030, 15], [3430, 3700, 12], [3810, 4150, 12], [4290, 4580, 15]] },
  theme: { fog: 0x070b11, flash: 0x53627a, sky: 0x5d6f8c, ground: 0x1a1612, moon: 0x9db4d8, moonI: .5, moonDir: [.35, 1, -.3], density: .0015, hemiI: .95, rain: 1, storm: .25, exposure: 1.12, bloom: .95 } };
Object.defineProperty(lnDef, 'pts', { get: () => lnPlan().pts, enumerable: true });
SD.trackDefs.push(lnDef);

/* ================= textures: all drawn here, once, the first time the track is built ================= */
const LN_BAY = 3.6, LN_BANDS = 8; // facade atlas: 8 building types stacked, each one whole elevation, 8 window bays across
let lnTex = null, lnSeed = 9173; const lnRnd = () => (lnSeed = (lnSeed * 16807) % 2147483647) / 2147483647;
function lnTextures() {
  if (lnTex) return lnTex; const R = lnRnd;
  /* wet tarmac, u across the whole road, v 24 m along. The alpha channel is how much of the road hides what lies under it: the street
     kind is drawn see-through over a mirror image of the city, so tarmac lets a quarter of it through, puddles more, paint none. */
  const road = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#1c2024'; g.fillRect(0, 0, w, h); tkNoise(g, w, h, 6000, ['0,0,0', '130,140,150'], .1, 3);
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = 'rgba(0,0,0,.17)'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 14; k++) { const x = R() * w, y = R() * h, r = 40 + R() * 80; for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) { const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r); gr.addColorStop(0, 'rgba(0,0,0,.34)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x + dx - r, y + dy - r, 2 * r, 2 * r); } }
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#aeb2b6'; for (const u of [.25, .5, .75]) for (const y of [0, h / 2]) g.fillRect(u * w - 2, y + 24, 4, h / 4);
    g.fillStyle = '#b8962a'; for (const u of [.03, .045, .955, .97]) g.fillRect(u * w - 1.5, 0, 3, h);
  });
  /* facades by night: stone and brick already as dark as the night makes them, warmer near the pavement where the street lamps reach,
     windows lit or not. Rows: 0 Portland stone, 1 stucco over shops, 2 red brick, 3 stock brick, 4 glass office, 5 concrete, 6 theatre, 7 colonnade */
  const fac = canvasTex(1024, 2048, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    const D = [['#3d3c38', 5, .2, 0, 44], ['#48443b', 4, .34, 1, 46], ['#3a211b', 5, .36, 1, 40], ['#3b3122', 4, .3, 1, 44], ['#161c22', 7, .5, 2, 0], ['#33363a', 6, .4, 3, 0], ['#40291f', 3, .2, 4, 40], ['#45423b', 4, .16, 5, 40]];
    const warm = ['#ffd9a0', '#ffc778', '#ffe9c4'], cool = ['#cfe6ff', '#e8f3ff', '#a9d4ff'], shop = ['#ffe3b0', '#aef0ff', '#ffb3d1', '#fff2d8', '#c8ffd0', '#ffcf7a'];
    D.forEach((d, k) => {
      const y0 = k * 256 + 6, H = 244, yb = y0 + H, gf = d[3] === 2 || d[3] === 3 ? 30 : 54, top = 14, sh = (H - gf - top) / d[1], bw = 128;
      g.fillStyle = d[0]; g.fillRect(0, y0, w, H);
      for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${R() < .5 ? '0,0,0' : '160,150,130'},${R() * .08})`; g.fillRect(R() * w, y0 + R() * H, 2 + R() * 10, 1 + R() * 3); }
      for (let s = 0; s < d[1]; s++) for (let b = 0; b < 8; b++) { // windows
        const yt = y0 + top + s * sh, wide = d[3] === 2 || d[3] === 3, ww = wide ? 112 : d[4], wh = sh * (wide ? .62 : .66), x = b * bw + (bw - ww) / 2, y = yt + sh * .2, lit = R() < d[2];
        g.fillStyle = lit ? (d[3] === 2 ? cool : warm)[(R() * 3) | 0] : '#07090d'; g.globalAlpha = lit ? .75 + R() * .25 : 1; g.fillRect(x, y, ww, wh); g.globalAlpha = 1;
        if (!lit) { g.fillStyle = 'rgba(90,110,140,.16)'; g.fillRect(x, y, ww, wh * .4); }
        g.fillStyle = 'rgba(0,0,0,.7)'; if (wide) for (let q = 1; q < 4; q++) g.fillRect(x + q * ww / 4 - 1, y, 2, wh); else { g.fillRect(x + ww / 2 - 1, y, 2, wh); g.fillRect(x, y + wh * .45, ww, 2); }
        if (!wide) { g.fillStyle = 'rgba(200,190,170,.2)'; g.fillRect(x - 4, y + wh, ww + 8, 3); if (d[3] === 0 || d[3] === 5) g.fillRect(x - 5, y - 6, ww + 10, 4); }
      }
      if (d[3] === 5) { g.fillStyle = 'rgba(210,200,180,.2)'; for (let b = 0; b <= 8; b++) g.fillRect(b * bw - 9, y0 + top, 18, H - top - gf); } // pilasters
      const yg = yb - gf; // ground floor
      if (d[3] === 1) for (let b = 0; b < 8; b += 2) { g.fillStyle = '#0b0c0e'; g.fillRect(b * bw + 6, yg + 2, bw * 2 - 12, 13); g.fillStyle = shop[(R() * 6) | 0]; g.globalAlpha = .8; g.fillRect(b * bw + 6, yg + 5, bw * 2 - 12, 4); g.globalAlpha = R() < .8 ? .95 : .12; g.fillStyle = shop[(R() * 6) | 0]; g.fillRect(b * bw + 12, yg + 18, bw * 2 - 24, gf - 24); g.globalAlpha = 1; g.fillStyle = 'rgba(0,0,0,.75)'; for (let q = 1; q < 4; q++) g.fillRect(b * bw + 12 + q * (bw * 2 - 24) / 4, yg + 18, 3, gf - 24); }
      else if (d[3] === 0 || d[3] === 5) for (let b = 0; b < 8; b++) { g.fillStyle = '#06070a'; g.beginPath(); g.moveTo(b * bw + 34, yb - 3); g.lineTo(b * bw + 34, yg + 26); g.arc(b * bw + 64, yg + 26, 30, PI, 0); g.lineTo(b * bw + 94, yb - 3); g.fill(); if (R() < .3) { g.fillStyle = 'rgba(255,205,140,.8)'; g.fillRect(b * bw + 44, yg + 22, 40, gf - 28); } }
      else if (d[3] === 4) { g.fillStyle = '#fff0c8'; g.fillRect(0, yg - 6, w, 16); g.fillStyle = '#ff5a48'; g.fillRect(0, yg + 10, w, 3); for (let b = 0; b < 8; b++) { g.fillStyle = b % 2 ? shop[(R() * 6) | 0] : '#ffe2a8'; g.globalAlpha = .9; g.fillRect(b * bw + 14, yg + 18, bw - 28, gf - 22); g.globalAlpha = 1; } for (let x = 6; x < w; x += 12) { g.fillStyle = '#fff'; g.fillRect(x, yg - 9, 4, 3); } }
      else { g.fillStyle = 'rgba(255,225,180,.4)'; g.fillRect(0, yg + 4, w, gf - 8); g.fillStyle = 'rgba(0,0,0,.8)'; for (let b = 0; b <= 16; b++) g.fillRect(b * bw / 2 - 3, yg, 6, gf); }
      let gr = g.createLinearGradient(0, yb, 0, yb - 120); gr.addColorStop(0, 'rgba(255,180,100,.2)'); gr.addColorStop(1, 'rgba(255,180,100,0)'); g.fillStyle = gr; g.fillRect(0, yb - 120, w, 120); // lamp light from the street
      gr = g.createLinearGradient(0, y0, 0, y0 + 130); gr.addColorStop(0, 'rgba(0,2,8,.5)'); gr.addColorStop(1, 'rgba(0,2,8,0)'); g.fillStyle = gr; g.fillRect(0, y0, w, 130);
      g.fillStyle = 'rgba(205,195,175,.22)'; g.fillRect(0, y0 + 6, w, 5); g.fillStyle = '#000'; g.fillRect(0, k * 256, w, 6); g.fillRect(0, yb, w, 6);
    });
  });
  // Piccadilly screens: invented adverts, scrolled sideways by the frame handler
  const scr = canvasTex(2048, 256, (g, w, h) => {
    const ads = [['#ff2e63', '#2b0a3d', 'FIZZBIT'], ['#08d9d6', '#062a40', 'NOVA NOODLE'], ['#ffd400', '#7a1d00', 'ORBIT TEA'], ['#7cff5b', '#06301a', 'KITE AIR'], ['#ff7b00', '#3a0018', 'HALO GUM'], ['#e8e8ff', '#1d1b6b', 'STORMDRAIN GP']];
    ads.forEach((a, k) => { const x = k * w / 6, ww = w / 6, gr = g.createLinearGradient(x, 0, x + ww, h); gr.addColorStop(0, a[1]); gr.addColorStop(1, a[0]); g.fillStyle = gr; g.fillRect(x, 0, ww, h);
      g.fillStyle = 'rgba(255,255,255,.14)'; for (let q = 0; q < 5; q++) { g.beginPath(); g.arc(x + R() * ww, R() * h, 20 + R() * 70, 0, 7); g.fill(); }
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '900 ' + (a[2].length > 8 ? 46 : 70) + 'px Impact, sans-serif'; g.fillText(a[2], x + ww / 2, h / 2, ww - 30); g.fillStyle = '#000'; g.fillRect(x, 0, 4, h); });
  });
  scr.encoding = T3.sRGBEncoding; fac.encoding = T3.sRGBEncoding; road.encoding = T3.sRGBEncoding;
  const city = canvasTex(64, 128, (g, w, h) => { g.fillStyle = '#04060a'; g.fillRect(0, 0, w, h); for (let y = 2; y < h; y += 4) for (let x = 2; x < w; x += 4) if (R() < .3) { g.fillStyle = R() < .6 ? '#ffc98a' : '#bfe0ff'; g.fillRect(x, y, 2, 2); } });
  city.magFilter = T3.NearestFilter; city.encoding = T3.sRGBEncoding;
  return lnTex = { road, fac, scr, city };
}
/* sign atlas, in the 1024 units the kit's sign writer expects: banner, 13 section boards, chevrons, swatches, the tube station sign
   (our own: an arch over a bar, no roundel) and eight invented theatre boards */
const LN_BANNER = [0, 0, 640, 128], LN_TUBE = [656, 0, 256, 128], LN_CHEV = [0, 416, 256, 96], LN_SW = [[20, 524, 8, 8], [100, 524, 8, 8], [180, 524, 8, 8], [260, 524, 8, 8]], lnSect = k => [(k % 4) * 256, 136 + (k >> 2) * 68, 256, 64], lnShow = k => [(k % 2) * 512, 560 + (k >> 1) * 100, 512, 96];
const LN_SHOWS = ['THE GILDED OWL', 'MIDNIGHT OMNIBUS', 'BRASS MONKEY CABARET', 'A FOG OF PIGEONS', 'MARMALADE!', 'THE LAST TROLLEYBUS', 'KESTREL & PYE', 'TEAPOT LANE'];
function lnDrawAtlas(g, track) {
  g.clearRect(0, 0, 1024, 1024); g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#0b0d10'; g.fillRect(0, 0, 640, 128); g.strokeStyle = '#e9e4d6'; g.lineWidth = 5; g.strokeRect(6, 6, 628, 116); g.fillStyle = '#e9e4d6'; g.font = '84px ' + TK_STENCIL; g.fillText(track.def.name, 320, 68, 600);
  g.fillStyle = '#10213f'; g.fillRect(656, 0, 256, 128); g.strokeStyle = '#fff'; g.lineWidth = 9; g.beginPath(); g.arc(784, 70, 38, PI, 0); g.stroke(); g.fillStyle = '#ff5a3c'; g.fillRect(676, 66, 216, 22); g.fillStyle = '#fff'; g.font = '19px ' + TK_MONO; g.fillText('WATERLOO TUBE', 784, 77); g.font = '15px ' + TK_MONO; g.fillText('SUBWAY · SHORT CUT', 784, 110);
  track.names.forEach((nm, k) => { const t = lnSect(k); g.fillStyle = '#101418'; g.fillRect(t[0], t[1], t[2], t[3]); g.fillStyle = '#f2f2ea'; g.fillRect(t[0] + 4, t[1] + 4, t[2] - 8, t[3] - 8); g.fillStyle = '#101418'; g.fillRect(t[0] + 4, t[1] + 40, t[2] - 8, 2); g.font = '27px ' + TK_STENCIL; g.fillText(nm[0], t[0] + 128, t[1] + 24, 236); g.fillStyle = '#b3261e'; g.font = '13px ' + TK_MONO; g.fillText(nm[1] || 'CITY OF WESTMINSTER', t[0] + 128, t[1] + 51, 236); });
  g.fillStyle = '#0b0d10'; g.fillRect(0, 416, 256, 96); g.fillStyle = '#ffd21f'; for (let k = 0; k < 4; k++) { g.beginPath(); const x = 14 + k * 62; g.moveTo(x, 424); g.lineTo(x + 30, 424); g.lineTo(x + 54, 464); g.lineTo(x + 30, 504); g.lineTo(x, 504); g.lineTo(x + 24, 464); g.fill(); }
  ['#e8e8e2', '#ffd21f', '#c2261c', '#0b0d10'].forEach((c, k) => { g.fillStyle = c; g.fillRect(k * 80, 516, 48, 24); });
  LN_SHOWS.forEach((nm, k) => { const t = lnShow(k), c = ['#ff3d6e', '#ffd21f', '#35e0ff', '#ff8a1f'][k % 4]; g.fillStyle = '#120a0c'; g.fillRect(t[0], t[1], t[2], t[3]); g.strokeStyle = c; g.lineWidth = 5; g.strokeRect(t[0] + 6, t[1] + 6, t[2] - 12, t[3] - 12); g.fillStyle = c; g.font = '50px ' + TK_STENCIL; g.fillText(nm, t[0] + 256, t[1] + 52, 470); });
}

/* ================= the world =================
   How the wet street is faked (no reflection pass, no shadow maps): the level road is see-through tarmac with nothing under it but a
   second copy of every facade, lamp and sign turned upside down about street level, so the city shows in the road exactly where a mirror
   would put it. Pavements, squares and river walls are opaque and hide the copy everywhere else. The Thames works the same way about
   its own level. Lamps also stand a long dim bar under the road, which reads as the streak a wet surface draws towards the eye.
   Stone that is lit is a per-instance colour above 1.0 on the shared lit material: floodlighting with no lights added. */
const lnPAL = ['#514e47', '#26282b', '#000', '#0c0d0f', '#1d4a32', '#6e1010', '#3a2019', '#3d4042', '#000', '#1c1e21', '#000', '#070709', '#191613', '#000', '#2a5a4a', '#6f6b63'].map(tkSrgb);
lnPAL.push(new T3.Color(.12, .1, .078), tkSrgb('#12261a'), new T3.Color(2.3, 1.85, 1.2), new T3.Color(1.1, 1.45, 2)); lnPAL[2] = new T3.Color(.5, .4, .25); lnPAL[8] = new T3.Color(.7, .46, .15); lnPAL[10] = new T3.Color(.2, .26, .36); lnPAL[13] = new T3.Color(.4, .43, .5);
const L_STONE = 0, L_DARK = 1, L_FLOOD = 2, L_IRON = 3, L_GREEN = 4, L_RED = 5, L_BRICK = 6, L_CONC = 7, L_GOLD = 8, L_PAVE = 9, L_LEAD = 10, L_CAB = 11, L_BRONZE = 12, L_WHITE = 13, L_COPPER = 14, L_CREAM = 15, L_FLOOD2 = 16, L_GRASS = 17, L_FAR = 18, L_FARLEAD = 19;
const lnGLO = [[2.6, 2, 1.2], [.7, .52, .28], [3, .35, .25], [2.8, 1.5, .2], [.3, 2.6, .7], [1.9, 1.4, .7], [1.7, 1.9, 2.2], [.35, .8, 2.8], [2.6, .4, 1.8], [.3, 2.3, 2.6], [2.3, 2.1, 1.5], [.5, .38, .2], [2.6, .3, .9], [.12, .42, .5]].map(c => new T3.Color(c[0], c[1], c[2]));
const G_LAMP = 0, G_STREAK = 1, G_RED = 2, G_AMBER = 3, G_GREEN = 4, G_WIN = 5, G_COOL = 6, G_BLUE = 7, G_PINK = 8, G_CYAN = 9, G_CLOCK = 10, G_DIM = 11, G_EYE = 12, G_WATER = 13;
const lnCone = new T3.CylinderGeometry(0, 1, 1, 8), lnRim = new T3.TorusGeometry(1, .011, 6, 80);
const LN_OPEN = 1.9; // a route whose walls have curled past this half-angle counts as roofed: the pavement runs over it
const LN_RAIL0 = [761, 250], LN_RAILD = [.564, .826]; // the railway: from the station on the north bank, over the river and the South Bank road
function lnWorld(track) {
  const tx = lnTextures(), grp = new T3.Group(), def = track.def, G = lnPlan(), kit = tkKit(track), AN = G.A, RV = LN_RIVER, yG = LN_SAG;
  const { b, p, p2, o, m4, push, frm, local, put, beam, rod, slab, sign, stripe } = kit;
  const { n, P, T, N, K, R, A, len, ds, names, kind } = track, KT = def.kinds, K_STREET = 0, K_TUNNEL = 2;
  const va = V(), vb = V(), vc = V(), vd = V(), bh = V(), up = V(0, 1, 0); lnSeed = 9173; const rr = lnRnd;
  const lipX = i => R[i] * Math.sin(Math.min(A[i], PI / 2)), walled = i => A[i] > .5, edgeY = i => P[i].y + R[i] * (1 - Math.cos(A[i]));
  // half-width of what stands at sample i, at pavement level: the kerb line, or where the wall of the underpass meets the ground
  const lipB = Float32Array.from({ length: n }, (_, i) => { if (!walled(i)) return lipX(i); if (edgeY(i) < LN_SAG) return lipX(i) + .7; const dy = LN_SAG - P[i].y - R[i]; return Math.sqrt(Math.max(1, (R[i] + .7) ** 2 - dy * dy)) - .3; });
  const iOf = s => Math.round(mod(s, len) / ds) % n, rotOf = i => Math.atan2(T[i].x, T[i].z);
  const wetD = (x, z) => { let m = 1e9; for (let k = 0; k < LN_THAMES.length - 1; k++) { const a = LN_THAMES[k], c = LN_THAMES[k + 1], dx = c[0] - a[0], dz = c[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz), 0, 1); m = Math.min(m, Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t)); } return m; };
  const land = (x, z) => wetD(x, z) > LN_RW;
  // road samples in a coarse grid, for "is this point clear of every piece of road by m metres"
  const HC = 48, H0 = -400, HN = 48, cells = []; for (let i = 0; i < n; i += 2) { const k = Math.floor((P[i].z - H0) / HC) * HN + Math.floor((P[i].x - H0) / HC); (cells[k] || (cells[k] = [])).push(i); }
  const roadClear = (x, z, m) => { const cx = Math.floor((x - H0) / HC), cz = Math.floor((z - H0) / HC); for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { if (cx + dx < 0 || cx + dx >= HN) continue; const c = cells[(cz + dz) * HN + cx + dx]; if (!c) continue; for (const j of c) { const d = lipB[j] + m; if ((P[j].x - x) ** 2 + (P[j].z - z) ** 2 < d * d) return false; } } return true; };
  // open (roofless) stretches of an alternate route, clear of its fork and merge: the ground is left out there
  const spurOpen = (x, z, m) => { for (const sp of track.spurs) { const e = Math.ceil(28 / sp.ds); for (let j = e; j <= sp.n - e; j++) { if (sp.A[j] > LN_OPEN || sp.A[j] < .01) continue; const w = sp.R[j] * Math.sin(Math.min(sp.A[j], PI / 2)) + m; if ((sp.P[j].x - x) ** 2 + (sp.P[j].z - z) ** 2 < w * w) return true; } } return false; };
  const keep = [], free = (x, z) => roadClear(x, z, 5) && wetD(x, z) > LN_RW + 2 && !spurOpen(x, z, 4) && !keep.some(k => (k[0] - x) ** 2 + (k[1] - z) ** 2 < k[2] * k[2]);

  /* ---- road: one mesh, a material per surface kind ---- */
  const M = 24, rows = n + 1, cols = M + 1, cut = tkCutter(track), u2 = new T3.Vector2();
  const uvOf = (kd, th, Ai, s, out) => kd >= K_TUNNEL ? out.set(th / (2 * PI) * 6, s / 40) : out.set(th / (2 * Ai) + .5, s / 24);
  const mStreet = new T3.MeshStandardMaterial({ map: tx.road, roughness: .32, metalness: .2, transparent: true }), mBridge = new T3.MeshStandardMaterial({ map: tx.road, roughness: .4, metalness: .15 });
  const mTunnel = new T3.MeshStandardMaterial({ map: concrete, color: 0xe6dcc4, emissiveMap: glow, emissive: 0xffffff, emissiveIntensity: 1.5, roughness: .4, metalness: .15, side: T3.DoubleSide });
  { const pos = new Float32Array(rows * cols * 3), nor = new Float32Array(rows * cols * 3), uv = new Float32Array(rows * cols * 2), byKind = KT.map(() => []);
    for (let r = 0; r < rows; r++) { const i = r % n; b.crossVectors(T[i], N[i]);
      for (let j = 0; j <= M; j++) { const th = -A[i] + 2 * A[i] * j / M, c = Math.cos(th), s = Math.sin(th), k = r * cols + j; track.surf(i, th, 0, p); pos.set([p.x, p.y, p.z], k * 3); nor.set([c * N[i].x - s * b.x, c * N[i].y - s * b.y, c * N[i].z - s * b.z], k * 3); uvOf(kind[i], th, A[i], r * ds, u2); uv.set([u2.x, u2.y], k * 2); } }
    for (let r = 0; r < n; r++) { const fl = cut && cut(r, A[r], M); for (let j = 0; j < M; j++) { if (fl && fl[j]) continue; const a = r * cols + j, c = a + cols; byKind[kind[r]].push(a, a + 1, c, a + 1, c + 1, c); } }
    const geo = new T3.BufferGeometry(), idx = []; byKind.forEach((l, k) => { geo.addGroup(idx.length, l.length, k); for (const v of l) idx.push(v); });
    geo.setAttribute('position', new T3.BufferAttribute(pos, 3)); geo.setAttribute('normal', new T3.BufferAttribute(nor, 3)); geo.setAttribute('uv', new T3.BufferAttribute(uv, 2)); geo.setIndex(idx);
    const road = new T3.Mesh(geo, [mStreet, mBridge, mTunnel, mTunnel]); road.renderOrder = -1; road.frustumCulled = false; grp.add(road); }

  /* ---- writers: ground soup (vertex colour), facade soup (atlas), light pools, instance lists ---- */
  const gp = [], gk = [], fp = [], fu = [], lp = [], lc = [], st = [], cy = [], cn = [], sph = [], gl = [], gcy = [], tor = [], lampL = [];
  const gq = (a, c, d, e, col) => { for (const v of [a, c, d, c, e, d]) { gp.push(v.x, v.y, v.z); gk.push(col[0], col[1], col[2]); } }; // a c on one edge, d e on the other
  const C_PAVE = [.055, .058, .066], C_WALL = [.13, .125, .115], C_GREEN = [.007, .03, .017], C_PALE = [.2, .195, .18], C_RED = [.3, .03, .025], C_WHITE = [.3, .3, .29], C_SKIN = [.2, .15, .12], C_GRASS = [.03, .07, .035];
  const fquad = (ax, ay, az, bx, by, bz, yt, u0, u1, v0, v1) => { fp.push(ax, ay, az, bx, by, bz, ax, yt, az, bx, by, bz, bx, yt, bz, ax, yt, az); fu.push(u0, v0, u1, v0, u0, v1, u1, v0, u1, v1, u0, v1); };
  const block = (fx, fz, ax, az, nx, nz, wd, dp, h, band, y0) => { // a building: its front edge is centred on (fx, fz), runs along (ax, az) and faces (nx, nz); the body runs dp back from it
    const v0 = 1 - (band * 256 + 250) / 2048, v1 = 1 - (band * 256 + 8) / 2048, u0 = ((rr() * 8) | 0) / 8, uw = Math.max(1, Math.round(wd / LN_BAY)) / 8, ud = Math.max(1, Math.round(dp / LN_BAY)) / 8, hx = ax * wd / 2, hz = az * wd / 2, yb = y0 === undefined ? yG : y0, yt = yb + h;
    const c = [[fx - hx, fz - hz], [fx + hx, fz + hz], [fx + hx - nx * dp, fz + hz - nz * dp], [fx - hx - nx * dp, fz - hz - nz * dp]], us = [u0, u0 + uw, u0 + uw + ud, u0 + 2 * uw + ud, u0 + 2 * uw + 2 * ud];
    for (let e = 0; e < 4; e++) { const a = c[e], d = c[(e + 1) % 4]; fquad(a[0], yb, a[1], d[0], yb, d[1], yt, us[e], us[e + 1], v0, v1); }
    const vr = 1 - (band * 256 + 2) / 2048; fp.push(c[0][0], yt, c[0][1], c[1][0], yt, c[1][1], c[3][0], yt, c[3][1], c[1][0], yt, c[1][1], c[2][0], yt, c[2][1], c[3][0], yt, c[3][1]); for (let e = 0; e < 6; e++) fu.push(u0, vr);
  };
  const cyl = (list, x, y0, y1, z, r, col, r2) => rod(list, va.set(x, y0, z), vb.set(x, y1, z), r, col, r2);
  const ball = (x, y, z, r, col, ry) => { o.position.set(x, y, z); o.rotation.set(0, 0, 0); o.scale.set(r, ry || r, r); push(sph, col); };
  // a glowing box standing on y0. mir 1: copied upside down under the street. mir 2: copied under the river
  const glo = (x, y0, y1, z, sx, sz, rot, col, mir) => { slab(gl, x, y0, y1, z, sx, sz, rot, col); if (mir === 1) slab(gl, x, -y1, -y0, z, sx, sz, rot, col); else if (mir === 2) slab(gl, x, 2 * RV - y1, 2 * RV - y0, z, sx, sz, rot, col); };
  const disc = (x, y, z, nx, nz, r, col) => rod(gcy, va.set(x - nx * .15, y, z - nz * .15), vb.set(x + nx * .15, y, z + nz * .15), r, col); // lit disc facing (nx, nz)
  const side = (i, sg, off, out) => { frm(i); bh.set(b.x, 0, b.z).normalize(); track.surf(i, sg * A[i], 0, out); const y = out.y; out.copy(P[i]).addScaledVector(bh, sg * (lipB[i] + off)); out.y = walled(i) ? yG : y; return out; }; // a point off metres outside the kerb (or the tunnel wall) at sample i. Sets bh

  /* ---- ground: a 6 m grid of paving wherever there is neither road nor river, then strips that follow the kerbs and the banks exactly ---- */
  { const X0 = -330, Z0 = -330, C = 6, W = 312, H = 346, ok = new Uint8Array((W + 1) * (H + 1));
    for (let iz = 0; iz <= H; iz++) for (let ix = 0; ix <= W; ix++) { const x = X0 + ix * C, z = Z0 + iz * C; ok[iz * (W + 1) + ix] = roadClear(x, z, 3) && wetD(x, z) > LN_RW + .5 && !spurOpen(x, z, 3) ? 1 : 0; }
    for (let iz = 0; iz < H; iz++) { let run = -1; for (let ix = 0; ix <= W; ix++) { const k = iz * (W + 1) + ix, l = ix < W && ok[k] && ok[k + 1] && ok[k + W + 1] && ok[k + W + 2];
      if (l && run < 0) run = ix; if (!l && run >= 0) { const z = Z0 + iz * C; gq(va.set(X0 + run * C, yG - .04, z), vb.set(X0 + ix * C, yG - .04, z), vc.set(X0 + run * C, yG - .04, z + C), vd.set(X0 + ix * C, yG - .04, z + C), C_PAVE); run = -1; } } } }
  const E = [V(), V()], F = [V(), V()], Gd = [V(), V()], Hh = [V(), V()], q0 = V(), q1 = V();
  const isWet = i => !land(P[i].x, P[i].z), westB = i => Math.abs(i * ds - AN.west) < 400; // which bridge: Westminster is green iron, Waterloo pale concrete
  // beside an alternate route the pavement strip stops short of it
  const byRoute = k => track.spurs.some(sp => k * ds > sp.def.a && k * ds < sp.def.b);
  for (let i = 0; i < n; i++) for (const sg of [-1, 1]) {
    const j = (i + 1) % n, w = walled(i) || walled(j), wet = isWet(i) || isWet(j);
    for (let e = 0; e < 2; e++) { const k = e ? j : i; side(k, sg, 0, E[e]); side(k, sg, 3, F[e]); Gd[e].copy(F[e]).setY(yG); let wo = 12.5; if (byRoute(k)) for (wo = 3; wo < 12.5; wo += 1.5) { side(k, sg, wo + 1.5, Hh[e]); if (spurOpen(Hh[e].x, Hh[e].z, .6)) break; } side(k, sg, Math.min(wo, 12.5), Hh[e]).setY(yG); if (walled(k)) { F[e].copy(E[e]); Gd[e].copy(E[e]); } }
    if (spurOpen(E[0].x, E[0].z, 1.5)) continue;
    if (!w) { gq(E[0], E[1], F[0], F[1], C_PAVE); // footway, then the kerbside barrier: red and white blocks on the streets, the parapet on a bridge
      const blk = wet ? (westB(i) ? C_GREEN : C_PALE) : (i >> 2) & 1 ? C_RED : C_WHITE, bhh = wet ? 1.25 : .95; gq(E[0], E[1], q0.copy(E[0]).setY(E[0].y + bhh), q1.copy(E[1]).setY(E[1].y + bhh), blk);
      if (wet) { gq(F[0], F[1], q0.copy(F[0]).setY(F[0].y + 1.3), q1.copy(F[1]).setY(F[1].y + 1.3), westB(i) ? C_GREEN : C_PALE); gq(F[0], F[1], q0.copy(F[0]).setY(F[0].y - 2.2), q1.copy(F[1]).setY(F[1].y - 2.2), westB(i) ? C_GREEN : C_PALE); }
      else if (Math.abs(F[0].y - yG) > .06 || Math.abs(F[1].y - yG) > .06) gq(F[0], F[1], Gd[0], Gd[1], C_WALL); } // ramp wall: a bridge approach standing on the street, or the cutting down to the underpass
    if (!wet && land(Hh[0].x, Hh[0].z) && land(Hh[1].x, Hh[1].z)) gq(Gd[0], Gd[1], Hh[0], Hh[1], C_PAVE);
  }
  // inside the bore of an alternate route (clear of its ends): nothing of the main track's shell may hang there
  const inSpur = q => { for (const sp of track.spurs) { const e = Math.ceil(26 / sp.ds); for (let j = e; j <= sp.n - e; j += 2) { const r = sp.R[j] + 1; if (q1.copy(sp.P[j]).addScaledVector(sp.N[j], sp.R[j]).distanceToSquared(q) < r * r) return true; } } return false; };
  /* the cutting where an alternate route leaves the street: retaining walls, the pavement round it, and a lid from where its roof closes */
  { const reach = (v, dx, dz, mx) => { let w = 0; while (w < mx && roadClear(v.x + dx * (w + 1.5), v.z + dz * (w + 1.5), .3)) w += 1.5; return w; }, bs = V();
    for (const sp of track.spurs) { const e = Math.ceil(28 / sp.ds), opn = j => sp.A[j] < LN_OPEN && sp.A[j] > .01;
      for (let j = e; j < sp.n - e; j++) { const k = j + 1; let lid = !opn(j) && sp.P[j].y + 2 * sp.R[j] < yG + 1; if (lid) { lid = false; for (let q = j - 10; q <= j + 10; q++) if (q >= e && q <= sp.n - e && opn(q)) lid = true; }
        for (const sg of [-1, 1]) { const pt = (q, out, top) => { bs.crossVectors(sp.T[q], sp.N[q]).setY(0).normalize().multiplyScalar(sg); if (lid) out.copy(sp.P[q]); else sp.surf(q, sg * sp.A[q], 0, out); return top.copy(out).setY(yG); };
          if (!opn(j) && !lid || !opn(k) && !lid) continue; pt(j, va, vc); const w0 = lid ? 13 : reach(va, bs.x, bs.z, 13), x0 = bs.x, z0 = bs.z; pt(k, vb, vd); const w1 = lid ? 13 : reach(vb, bs.x, bs.z, 13);
          if (!roadClear(va.x, va.z, .5) || !roadClear(vb.x, vb.z, .5)) continue; if (!lid && (Math.abs(va.y - yG) > .1 || Math.abs(vb.y - yG) > .1)) gq(va, vb, vc, vd, C_WALL);
          gq(vc, vd, E[0].copy(vc).add(q0.set(x0 * w0, 0, z0 * w0)), E[1].copy(vd).add(q0.set(bs.x * w1, 0, bs.z * w1)), C_PAVE); } } } }
  /* the underpass from outside: a brick vault over every stretch whose walls have started to rise */
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; if (!walled(i) || !walled(j)) continue; const S = 10;
    for (let k = 0; k < S; k++) { const t0 = -1 + 2 * k / S, t1 = -1 + 2 * (k + 1) / S; track.surf(i, t0 * A[i], -.7, va); track.surf(i, t1 * A[i], -.7, vb); track.surf(j, t0 * A[j], -.7, vc); track.surf(j, t1 * A[j], -.7, vd); if (!inSpur(q0.copy(va).add(vd).multiplyScalar(.5))) gq(va, vb, vc, vd, C_SKIN); }
    if (edgeY(i) < yG || edgeY(j) < yG) for (const sg of [-1, 1]) { track.surf(i, sg * A[i], -.7, va); track.surf(j, sg * A[j], -.7, vb); gq(va, vb, side(i, sg, 0, vc), side(j, sg, 0, vd), C_WALL); } } // where the wall top is still below the pavement: the side of the cutting
  /* river: banks (promenade strip and wall), then the water itself, see-through over whatever is mirrored below it */
  { const wp = [];
    const fine = []; for (let k = 0; k < LN_THAMES.length - 1; k++) for (let q = 0; q < 24; q++) fine.push([lerp(LN_THAMES[k][0], LN_THAMES[k + 1][0], q / 24), lerp(LN_THAMES[k][1], LN_THAMES[k + 1][1], q / 24)]); fine.push(LN_THAMES[LN_THAMES.length - 1]);
    const bank = (x, z, sg, d, out) => { // from a point on the centreline, walk out to the bank and d metres past it
      let lo = 0, hi = 400; const k = fine.findIndex(f => f[0] === x && f[1] === z), a = fine[Math.max(0, k - 1)], c = fine[Math.min(fine.length - 1, k + 1)], l = Math.hypot(c[0] - a[0], c[1] - a[1]), nx = (c[1] - a[1]) / l * sg, nz = -(c[0] - a[0]) / l * sg;
      for (let it = 0; it < 14; it++) { const md = (lo + hi) / 2; if (wetD(x + nx * md, z + nz * md) < LN_RW) lo = md; else hi = md; } return out.set(x + nx * (hi + d), 0, z + nz * (hi + d)); };
    for (const sg of [-1, 1]) for (let k = 0; k < fine.length - 1; k++) { const f0 = fine[k], f1 = fine[k + 1];
      bank(f0[0], f0[1], sg, 0, va); bank(f1[0], f1[1], sg, 0, vb); bank(f0[0], f0[1], sg, 10, vc); bank(f1[0], f1[1], sg, 10, vd); if (va.distanceTo(vb) > 60) continue;
      const near = !roadClear(va.x, va.z, 3.2) || !roadClear(vb.x, vb.z, 3.2) || !roadClear(vc.x, vc.z, 3.2) || !roadClear(vd.x, vd.z, 3.2), top = near ? RV + 3 : yG + 1.1;
      gq(q0.copy(va).setY(top), q1.copy(vb).setY(top), E[0].copy(va).setY(-42), E[1].copy(vb).setY(-42), C_WALL); if (!near) { gq(va.setY(yG), vb.setY(yG), vc.setY(yG), vd.setY(yG), C_PAVE); if (k % 2 === 0 && va.x > -300 && va.x < 1500 && va.z < 1700) { bank(f0[0], f0[1], sg, -.7, q0); slab(st, q0.x, yG + 1.1, yG + 5.6, q0.z, .22, .22, 0, L_IRON); glo(q0.x, yG + 5.6, yG + 6.2, q0.z, .8, .8, 0, G_LAMP, 2); } } } // a lamp on the river wall and its image in the water
    for (let k = 0; k < fine.length - 1; k++) { const f0 = fine[k], f1 = fine[k + 1]; bank(f0[0], f0[1], -1, 1, va); bank(f1[0], f1[1], -1, 1, vb); bank(f0[0], f0[1], 1, 1, vc); bank(f1[0], f1[1], 1, 1, vd); for (const v of [va, vb, vc, vb, vd, vc]) wp.push(v.x, RV, v.z); }
    const wg = new T3.BufferGeometry(); wg.setAttribute('position', new T3.Float32BufferAttribute(wp, 3)); wg.computeVertexNormals();
    const water = new T3.Mesh(wg, new T3.MeshStandardMaterial({ color: 0x0b1218, roughness: .22, metalness: .55, transparent: true, opacity: .7, side: T3.DoubleSide })); water.renderOrder = -1; water.frustumCulled = false; grp.add(water); }

  /* ---- frame helpers: a point beside sample i (off metres from the centreline to side sg, al metres on along the road) ---- */
  const th2 = V(), fr = i => { frm(i); bh.set(b.x, 0, b.z).normalize(); th2.set(T[i].x, 0, T[i].z).normalize(); return i; };
  const at = (i, sg, off, al, out) => out.copy(P[i]).addScaledVector(bh, sg * off).addScaledVector(th2, al || 0).setY(yG); // needs fr(i)
  const near = (x, z) => { let bi = 0, bd = 1e18; for (let i = 0; i < n; i++) { const d = (P[i].x - x) ** 2 + (P[i].z - z) ** 2; if (d < bd) { bd = d; bi = i; } } return bi; };
  const stone = (x, y0, y1, z, sx, sz, rot, col) => slab(st, x, yG + y0, yG + y1, z, sx, sz, rot, col), cone = (x, y0, y1, z, r, col) => rod(cn, va.set(x, yG + y0, z), vb.set(x, yG + y1, z), r, col);
  const tower = (x, z, w, h, col, spire, sc) => { stone(x, 0, h, z, w, w, 0, col); if (spire) cone(x, h, h + spire, z, w * .62, sc === undefined ? col : sc); };

  /* ---- street furniture the destruct module builds and may bring down; nothing else on this track falls. Scaffolding on building fronts (the
     facade stays behind it), sign and roadworks gantries over the road, bus shelters; the call boxes join the list in the kerbside loop below.
     Rows are [kind, s, side (1 right, -1 left, 0 over the road), metres outside the kerb, height, showpiece]. All clear of the grid, the Cenotaph,
     both route forks and merges and the underpass; the gantries stand midway between street lamps. ---- */
  def.landmarks = [['scaffold', 150, 1, 5, 19], ['shelter', 560, -1, 4.7], ['gantry', 767.5, 0], ['scaffold', 1300, -1, 5, 19], ['roadworks', 2167.5, 0], ['scaffold', 2275, 1, 5, 19], ['shelter', 2400, -1, 4.7],
    ['scaffold', 3600, 1, 5, 19], ['gantry', 4092.5, 0], ['shelter', 4330, 1, 4.7], ['scaffold', 4420, -1, 5, 19, true]].map(e => { const i = fr(iOf(e[1])); if (e[2]) at(i, e[2], lipB[i] + e[3], 0, va); else va.copy(P[i]).setY(yG);
      return { kind: e[0], pos: va.clone(), s: i * ds, h: e[4], show: !!e[5] }; });

  /* ---- Piccadilly Circus: nine curved screens on the outside of the turn, the fountain and its winged archer on the island ---- */
  const scP = [], scU = [];
  { const RS = 96, a0 = -25 * PI / 180, da = -10 * PI / 180;
    for (let k = 0; k < 9; k++) { const a = a0 + k * da, a1 = a + da, am = a + da / 2, x0 = RS * Math.cos(a), z0 = RS * Math.sin(a), x1 = RS * Math.cos(a1), z1 = RS * Math.sin(a1), u0 = (9 - k) / 12, u1 = (8 - k) / 12;
      for (const m of [1, -1]) { const ya = m * 9.5, yb = m * 30; scP.push(x0, ya, z0, x1, ya, z1, x0, yb, z0, x1, ya, z1, x1, yb, z1, x0, yb, z0); scU.push(u0, 0, u1, 0, u0, 1, u1, 0, u1, 1, u0, 1); }
      const xm = Math.cos(am), zm = Math.sin(am), rot = Math.atan2(-xm, -zm); stone((RS + 6.3) * xm, 0, 33, (RS + 6.3) * zm, 17.6, 12, rot, L_DARK); keep.push([(RS + 8) * xm, (RS + 8) * zm, 13]);
      glo((RS + .1) * xm, yG + 1.4, yG + 5.4, (RS + .1) * zm, 14.5, .5, rot, k % 3 === 0 ? G_COOL : k % 3 === 1 ? G_WIN : G_PINK, 1); glo((RS + .1) * xm, yG + 31, yG + 31.6, (RS + .1) * zm, 17, .5, rot, G_CYAN, 1); }
    const fx = 0, fz = -4; keep.push([fx, fz, 12]);
    cyl(cy, fx, yG, yG + .5, fz, 8.4, L_STONE); cyl(cy, fx, yG + .5, yG + 1.1, fz, 6.6, L_STONE); cyl(cy, fx, yG + 1.1, yG + 1.8, fz, 4.8, L_STONE); cyl(cy, fx, yG + 1.8, yG + 4.2, fz, 2.3, L_BRONZE); cyl(cy, fx, yG + 4.2, yG + 4.8, fz, 3.5, L_BRONZE); cyl(cy, fx, yG + 4.8, yG + 7.8, fz, .8, L_BRONZE); cyl(cy, fx, yG + 7.8, yG + 8.2, fz, 1.7, L_BRONZE);
    cyl(gcy, fx, yG + 1.1, yG + 1.16, fz, 6.2, G_WATER); rod(cy, va.set(fx, yG + 8.2, fz), vb.set(fx + .35, yG + 9.6, fz), .14, L_FLOOD); ball(fx + .5, yG + 10.3, fz, .5, L_FLOOD, .95); ball(fx + .75, yG + 11.45, fz, .3, L_FLOOD);
    for (const e of [-1, 1]) beam(st, va.set(fx + .3, yG + 10.6, fz + e * .2), vb.set(fx - .9, yG + 12.4, fz + e * 1.5), 1, .1, up, L_FLOOD); rod(cy, va.set(fx + .6, yG + 10.7, fz), vb.set(fx + 2.1, yG + 10.3, fz), .07, L_FLOOD); }
  { stone(-70, 0, 1, 448, 12, 12, 0, L_STONE); stone(-70, 1, 6, 448, 5, 5, 0, L_STONE); cyl(cy, -70, yG + 6, yG + 33, 448, 1.5, L_FLOOD); stone(-70, 33, 34.1, 448, 3.8, 3.8, 0, L_STONE); cyl(cy, -70, yG + 34.1, yG + 37.6, 448, .55, L_BRONZE); keep.push([-70, 448, 10]); } // the column at Waterloo Place

  /* ---- Trafalgar Square: the column and its lions, two fountains, the gallery along the north side, the church at the north-east corner ---- */
  { const nx = 486, nz = 612; keep.push([nx, nz, 16], [460, 345, 30], [566, 308, 26]);
    stone(nx, 0, 1.3, nz, 17, 17, 0, L_STONE); stone(nx, 1.3, 8, nz, 7, 7, 0, L_FLOOD2); cyl(cy, nx, yG + 8, yG + 46, nz, 1.9, L_FLOOD); stone(nx, 46, 47.5, nz, 4.8, 4.8, 0, L_STONE); cyl(cy, nx, yG + 47.5, yG + 52, nz, .7, L_FLOOD2); ball(nx, yG + 52.5, nz, .6, L_FLOOD2);
    for (const e of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const lx = nx + e[0] * 9.5, lz = nz + e[1] * 9.5, rot = Math.atan2(e[0], e[1]); stone(lx, 1.3, 2.3, lz, 2.8, 6.4, rot, L_STONE); stone(lx, 2.3, 4.1, lz, 1.9, 5.2, rot, L_BRONZE); ball(lx + e[0] * 1.9, yG + 4.6, lz + e[1] * 1.9, 1, L_BRONZE); }
    for (const x of [440, 520]) { cyl(cy, x, yG, yG + .9, 500, 10, L_STONE); cyl(gcy, x, yG + .9, yG + .98, 500, 9.2, G_WATER); cyl(cy, x, yG + .9, yG + 3.2, 500, 1, L_STONE); cyl(cy, x, yG + 3.2, yG + 3.6, 500, 3, L_STONE); glo(x, yG + 3.6, yG + 8, 500, .5, .5, 0, G_COOL, 0); }
    block(460, 356, 1, 0, 0, 1, 160, 30, 17, 7); stone(460, 0, 2.2, 362, 34, 12, 0, L_STONE); stone(460, 0, 1.1, 369.2, 30, 2.4, 0, L_STONE); for (let k = 0; k < 8; k++) cyl(cy, 460 + (k - 3.5) * 4.2, yG + 2.2, yG + 13, 366.5, .85, L_FLOOD);
    stone(460, 13, 14.6, 362, 34, 11, 0, L_FLOOD); o.position.set(460, yG + 16.8, 362); o.rotation.set(0, 0, 0); o.scale.set(17.5, 4.4, 6); push(cn, L_FLOOD);
    cyl(cy, 460, yG + 17, yG + 22, 346, 6.5, L_STONE); ball(460, yG + 22, 346, 6.5, L_LEAD); cyl(cy, 460, yG + 28, yG + 31, 346, 1, L_STONE); for (const x of [410, 510]) { cyl(cy, x, yG + 17, yG + 20, 348, 2.6, L_STONE); ball(x, yG + 20, 348, 2.6, L_LEAD); }
    stone(562, 0, 13, 306, 16, 34, PI / 4, L_STONE); tower(575, 318, 7, 30, L_FLOOD2); cyl(cy, 575, yG + 30, yG + 38, 318, 3, L_FLOOD); cone(575, 38, 58, 318, 3.2, L_FLOOD); disc(575 + 2.5, yG + 25, 318 + 2.5, .707, .707, 1.6, G_CLOCK); }

  /* ---- Whitehall: Horse Guards on the right, the Cenotaph on its island in the middle of the road ---- */
  { let i = fr(iOf(1090)); const rot = rotOf(i), sg = 1; at(i, sg, lipB[i] + 22, 0, vc); keep.push([vc.x, vc.z, 40]);
    at(i, sg, lipB[i] + 25, 0, va); stone(va.x, 0, 13, va.z, 20, 30, rot, L_FLOOD2); stone(va.x, 13, 21, va.z, 6, 6, rot, L_FLOOD); cyl(cy, va.x, yG + 21, yG + 25, va.z, 2.6, L_FLOOD); ball(va.x, yG + 25, va.z, 2.9, L_COPPER); at(i, sg, lipB[i] + 21.8, 0, vb); disc(vb.x, yG + 17.5, vb.z, bh.x, bh.z, 1.5, G_CLOCK);
    at(i, sg, lipB[i] + 14.8, 0, vb); stone(vb.x, 0, 6.5, vb.z, .6, 5, rot, L_IRON); // the arch
    for (const e of [-1, 1]) { at(i, sg, lipB[i] + 17, e * 25, va); stone(va.x, 0, 11, va.z, 14, 20, rot, L_STONE); at(i, sg, lipB[i] + 4.2, e * 5, va); stone(va.x, 0, 2.7, va.z, 1.3, 1.3, rot, L_IRON); glo(va.x, yG + 2.7, yG + 2.9, va.z, 1.5, 1.5, rot, G_DIM, 0); }
    i = fr(iOf(AN.cenotaph)); const cr = rotOf(i), cp = P[i], hl = 17, hw = 2.2; track.lnIsle = { s: i * ds, l: hl, w: hw, R: R[i] };
    stone(cp.x, -.7, -.2, cp.z, hw * 2, (hl - 5) * 2, cr, L_PAVE); for (const e of [-1, 1]) { va.copy(cp).addScaledVector(th2, e * (hl - 4)); stone(va.x, -.7, -.2, va.z, 2.6, 2.6, cr + PI / 4, L_PAVE); va.copy(cp).addScaledVector(th2, e * (hl - 2.4)); stone(va.x, -.7, .9, va.z, .5, .5, cr, L_IRON); glo(va.x, yG + .9, yG + 1.5, va.z, .6, .6, cr, G_AMBER, 1); va.y = 2.4; sign(va.addScaledVector(th2, -e * .1), vb.copy(bh).multiplyScalar(-e), up, 3.4, 1.3, LN_CHEV, false); }
    stone(cp.x, -.2, .6, cp.z, 3, 5.4, cr, L_STONE); stone(cp.x, .6, 1.7, cp.z, 2.4, 4.2, cr, L_FLOOD2); stone(cp.x, 1.7, 9.4, cp.z, 1.9, 3.2, cr, L_FLOOD); stone(cp.x, 9.4, 10.2, cp.z, 2.2, 3.6, cr, L_FLOOD); stone(cp.x, 10.2, 11, cp.z, 1.4, 2.6, cr, L_FLOOD); }

  /* ---- Parliament: the clock tower at the bridge foot, the palace along the river, the abbey across the square ---- */
  { const cx = 700, cz = 1272; keep.push([cx, cz, 16], [520, 1340, 60], [560, 1290, 42]);
    tower(cx, cz, 12, 55, L_FLOOD); stone(cx, 55, 66, cz, 13.8, 13.8, 0, L_FLOOD); stone(cx, 66, 72, cz, 12, 12, 0, L_GOLD); cone(cx, 72, 86, cz, 8.8, L_DARK); stone(cx, 80, 84, cz, 6, 6, 0, L_GOLD); cone(cx, 84, 96, cz, 3.6, L_DARK);
    for (const e of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { disc(cx + e[0] * 6.95, yG + 60.5, cz + e[1] * 6.95, e[0], e[1], 3.7, G_CLOCK); for (let k = 0; k < 3; k++) glo(cx + e[0] * 6.05 + e[1] * (k - 1) * 3.2, yG + 8, yG + 50, cz + e[1] * 6.05 + e[0] * (k - 1) * 3.2, e[0] ? .2 : .5, e[0] ? .5 : .2, 0, G_DIM, 0); }
    stone(714, 0, 24, 1425, 44, 270, 0, L_FLOOD2); for (let z = 1296; z < 1556; z += 13) { tower(737, z, 2.2, 28, L_FLOOD2, 5); tower(691, z, 2.2, 28, L_FLOOD2, 5); glo(736.2, yG + 4, yG + 20, z + 6.5, .3, 5, 0, G_WIN, 0); slab(gl, 742.5, 2 * RV - yG - 20, 2 * RV - yG - 4, z + 6.5, .3, 5, 0, G_WIN); }
    cyl(cy, 712, yG + 24, yG + 40, 1420, 5, L_FLOOD2); cone(712, 40, 76, 1420, 5.4, L_FLOOD); tower(702, 1572, 22, 84, L_FLOOD); for (const e of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { cyl(cy, 702 + e[0] * 10.6, yG + 78, yG + 92, 1572 + e[1] * 10.6, 2.2, L_FLOOD); cone(702 + e[0] * 10.6, 92, 99, 1572 + e[1] * 10.6, 2.4, L_GOLD); }
    stone(552, 0, 31, 1340, 84, 22, 0, L_FLOOD2); stone(552, 31, 36, 1340, 84, 9, 0, L_DARK); for (const z of [1327, 1353]) { tower(506, z, 10, 62, L_FLOOD2); for (const e of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) cone(506 + e[0] * 4.2, 62, 69, z + e[1] * 4.2, 1.1, L_FLOOD2); }
    stone(560, 0, .12, 1290, 60, 46, 0, L_GRASS); }

  /* ---- the two road bridges: piers in the river and an arch rib under each parapet (green iron at Westminster, pale concrete at Waterloo) ---- */
  { let last = -1e9, prev = -1; for (let i = 0; i < n; i++) { if (!isWet(i)) { prev = -1; continue; } const wb = westB(i); if ((i - last) * ds < (wb ? 36 : 72)) continue; last = i; fr(i);
      slab(st, P[i].x, RV - 8, P[i].y - 1.7, P[i].z, lipB[i] * 2 + 7, wb ? 3.2 : 4.4, rotOf(i), L_STONE);
      if (prev >= 0) for (const sg of [-1, 1]) for (let k = 0; k < 6; k++) { const pt = (t, out) => { const q = Math.round(lerp(prev, i, t)); fr(q); return out.copy(P[q]).addScaledVector(bh, sg * (lipB[q] + 3.2)).setY(lerp(RV + 2.5, P[q].y - 2.9, Math.sin(PI * t))); }; pt(k / 6, va); pt((k + 1) / 6, vb); beam(st, va, vb, wb ? .5 : 1.2, wb ? 1.1 : 1.7, up, wb ? L_GREEN : L_CREAM); }
      if (wb) for (const sg of [-1, 1]) { fr(i); at(i, sg, lipB[i] + 2.6, 0, va); const y = edgeY(i); slab(st, va.x, y + 1.3, y + 5.2, va.z, .3, .3, 0, L_GREEN); glo(va.x, y + 5.2, y + 6, va.z, .8, .8, 0, G_LAMP, 2); for (const e of [-1, 1]) glo(va.x + th2.x * e * 1.1, y + 4.3, y + 5, va.z + th2.z * e * 1.1, .65, .65, 0, G_LAMP, 2); }
      prev = i; } }

  /* ---- South Bank: County Hall, the wheel, the railway bridge and its train, the concert hall, the theatre on the bend ---- */
  { keep.push([1031, 1060, 45], [1031, 1150, 45], [1136, 700, 44], [1310, 445, 42]);
    stone(1031, 0, 24, 1107, 38, 190, 0, L_FLOOD2); stone(1031, 24, 29, 1107, 30, 182, 0, L_BRICK); cyl(cy, 1031, yG + 29, yG + 36, 1107, 3, L_FLOOD2); cone(1031, 36, 45, 1107, 3.3, L_COPPER);
    for (let z = 1020; z < 1200; z += 9) { glo(1011.7, yG + 5, yG + 20, z, .3, 3.6, 0, G_WIN, 0); slab(gl, 1000, 2 * RV - yG - 20, 2 * RV - yG - 5, z, .3, 3.6, 0, G_WIN); glo(1050.3, yG + 5, yG + 20, z, .3, 3.6, 0, rr() < .5 ? G_WIN : G_DIM, 0); }
    // the wheel: rim 120 m across, hub 68 m up, standing in the river off the bank with its legs ashore
    const ex = 1016, ey = 68, ez = 925, dx = -.2, dz = -.98, wx = .98, wz = -.2, rot = Math.atan2(-dz, dx);
    for (const m of [0, 1]) { const y = m ? 2 * RV - ey : ey; o.position.set(ex, y, ez); o.rotation.set(0, rot, 0); o.scale.set(60, 60, 60); push(tor, G_EYE); o.scale.set(56, 56, 56); push(tor, G_BLUE); }
    for (let k = 0; k < 32; k++) { const a = k * PI / 16, c = Math.cos(a) * 61.6, s = Math.sin(a) * 61.6; glo(ex + dx * c, ey + s - 1, ey + s + 1, ez + dz * c, 3, 2.2, rot, G_COOL, 2); }
    rod(cy, va.set(ex - wx * 4, ey, ez - wz * 4), vb.set(ex + wx * 7, ey, ez + wz * 7), 2.3, L_WHITE); for (const e of [-1, 1]) rod(cy, va.set(ex + wx * 34 + dx * e * 24, yG, ez + wz * 34 + dz * e * 24), vb.set(ex + wx * 7, ey, ez + wz * 7), 1.3, L_WHITE);
    for (let k = 0; k < 16; k++) { const a = k * PI / 8; rod(cy, va.set(ex, ey, ez), vb.set(ex + dx * Math.cos(a) * 59, ey + Math.sin(a) * 59, ez + dz * Math.cos(a) * 59), .16, L_WHITE); }
    // the railway: deck on piers from the station, across the river and the road, a white-masted footbridge on each flank
    const rx = LN_RAILD[0], rz = LN_RAILD[1], rrot = Math.atan2(rx, rz), RL = 800; stone(LN_RAIL0[0] + rx * (RL / 2 - 10), 10, 11.6, LN_RAIL0[1] + rz * (RL / 2 - 10), 10, RL, rrot, L_IRON);
    for (const e of [-1, 1]) { stone(LN_RAIL0[0] + rx * (RL / 2 - 10) - rz * e * 5.2, 11.6, 14.6, LN_RAIL0[1] + rz * (RL / 2 - 10) + rx * e * 5.2, .5, RL, rrot, L_IRON); stone(LN_RAIL0[0] + rx * 400 - rz * e * 9.5, 9.6, 10, LN_RAIL0[1] + rz * 400 + rx * e * 9.5, 4, 350, rrot, L_WHITE); }
    for (let t = 600; t < RL; t += 18) keep.push([LN_RAIL0[0] + rx * t, LN_RAIL0[1] + rz * t, 12]);
    for (let t = 20; t < RL - 20; t += 46) { const x = LN_RAIL0[0] + rx * t, z = LN_RAIL0[1] + rz * t, wet = !land(x, z); if (!wet && !roadClear(x, z, 4)) continue;
      if (wet) for (const e of [-1, 1]) { cyl(cy, x - rz * e * 3.4, RV - 8, yG + 10, z + rx * e * 3.4, 1.6, L_DARK); rod(cy, va.set(x - rz * e * 9.5, yG + 10, z + rx * e * 9.5), vb.set(x - rz * e * 15, yG + 33, z + rx * e * 15), .4, L_WHITE); glo(x - rz * e * 15, yG + 33, yG + 34, z + rx * e * 15, 1, 1, 0, G_COOL, 2); glo(x - rz * e * 11, yG + 11.2, yG + 11.6, z + rx * e * 11, .6, .6, 0, G_LAMP, 2); }
      else stone(x, 0, 10, z, 9, 2.4, rrot, L_BRICK); }
    const tg = track.lnTrain = new T3.Group(), cars = [], wins = []; for (let k = 0; k < 6; k++) { o.position.set(0, 2, -k * 19.6); o.rotation.set(0, 0, 0); o.scale.set(2.9, 3.6, 18.8); push(cars); o.position.y = 2.5; o.scale.set(2.96, .95, 17.4); push(wins, G_WIN); }
    kit.inst(tg, tkBox, tkDark, cars); kit.inst(tg, tkBox, tkGlow, wins, lnGLO); tg.rotation.y = rrot; tg.position.y = yG + 11.6; grp.add(tg);
    // concert hall on the river side, and the stacked concrete theatre outside the bend before Waterloo Bridge
    const i = fr(iOf(2465)), hr = rotOf(i); stone(1136, 0, 20, 700, 50, 62, hr, L_FLOOD2); stone(1136, 20, 21.5, 700, 54, 66, hr, L_CONC); stone(1140, 21.5, 30, 705, 22, 26, hr, L_CONC);
    for (let k = -2; k <= 2; k++) { at(i, -1, 0, 0, va); va.set(1136 - bh.x * 25.3 + th2.x * k * 11, 0, 700 - bh.z * 25.3 + th2.z * k * 11); glo(va.x, yG + 3, yG + 17, va.z, .3, 8.5, hr, G_WIN, 0); va.set(1136 + bh.x * 25.3 + th2.x * k * 11, 0, 700 + bh.z * 25.3 + th2.z * k * 11); glo(va.x, yG + 3, yG + 17, va.z, .3, 8.5, hr, G_WIN, 0); }
    stone(1310, 0, 14, 445, 46, 42, .3, L_CONC); for (const y of [5, 9.5, 14]) { stone(1308, y, y + .9, 445, 54, 50, .3, L_CONC); glo(1308, yG + y - .25, yG + y, 445, 53, 49, .3, y === 9.5 ? G_PINK : G_WIN, 0); } stone(1318, 14, 35, 440, 16, 14, .3, L_FLOOD2); stone(1297, 14, 26, 456, 12, 12, .3, L_CONC); }

  /* ---- the Strand: the station hotel, its forecourt cross and the train shed behind ---- */
  { const i = fr(iOf(3518)), rot = rotOf(i); keep.push([761, 250, 46], [740, 226, 30], [790, 280, 40]);
    at(i, -1, lipB[i] + 16, 0, va); block(va.x, va.z, th2.x, th2.z, bh.x, bh.z, 76, 24, 30, 7); at(i, -1, lipB[i] + 28, 0, va); stone(va.x, 30, 35, va.z, 18, 72, rot, L_DARK); for (const e of [-1, 1]) { at(i, -1, lipB[i] + 19, e * 35, va); cone(va.x, 30, 41, va.z, 3.4, L_DARK); }
    at(i, -1, lipB[i] + 8.5, 0, va); stone(va.x, 0, 3, va.z, 3.4, 3.4, rot, L_STONE); stone(va.x, 3, 8, va.z, 2.5, 2.5, rot, L_FLOOD); stone(va.x, 8, 13, va.z, 1.7, 1.7, rot, L_FLOOD); cone(va.x, 13, 21, va.z, 1.3, L_FLOOD);
    at(i, -1, lipB[i] + 68, 0, va); stone(va.x, 0, 17, va.z, 56, 60, rot, L_DARK); }

  /* ---- the skyline east of Waterloo Bridge: the cathedral dome (lit hard enough to carry through the fog), City towers behind ---- */
  const sky = [];
  { const x = 1070, z = -360, q = 1.25, S = (a, c, d, e, f, g, h) => stone(x + a * q, c * q, d * q, z + e * q, f * q, g * q, 0, h); // seen from the south, as from the river: nave across, dome over the crossing, two towers at the west end
    S(-40, 0, 30, 0, 100, 34, L_FAR); S(0, 0, 30, 0, 30, 84, L_FAR); cyl(cy, x, yG + 30 * q, yG + 52 * q, z, 17 * q, L_FAR); ball(x, yG + 52 * q, z, 17 * q, L_FARLEAD, 20 * q); cyl(cy, x, yG + 70 * q, yG + 79 * q, z, 2.6 * q, L_FAR); cone(x, 79 * q, 88 * q, z, 2.2 * q, L_FAR);
    for (const e of [-1, 1]) { S(-84, 0, 46, e * 13, 9, 9, L_FAR); cone(x - 84 * q, 46 * q, 60 * q, z + e * 13 * q, 5 * q, L_FARLEAD); }
    for (const e of [[1250, -620, 46, 180], [1340, -700, 40, 150], [1430, -560, 60, 230], [1520, -720, 50, 200], [1180, -760, 44, 170], [1600, -600, 56, 260], [1690, -470, 48, 190], [1780, -350, 70, 150], [900, -700, 40, 120], [780, -620, 44, 110], [1980, 520, 50, 160], [2100, 640, 60, 300], [2240, 480, 46, 140], [1500, -420, 60, 90], [1900, -200, 70, 170], [2050, -60, 60, 210]]) { o.position.set(e[0], e[3] / 2 - 10, e[1]); o.rotation.set(0, e[0] * .7, 0); o.scale.set(e[2], e[3], e[2]); push(sky); } }

  /* ---- the streets: a wall of buildings down each side, by district. Rows are [from, to (metres), sides (1 right, 2 left), facade rows, height from, to] ---- */
  const ZN = [[0, 255, 3, [1, 0, 7, 1], 23, 28], [255, 372, 2, [1, 0], 22, 26], [372, 430, 3, [0, 7], 20, 24], [430, 498, 1, [0, 7], 20, 24], [498, 850, 1, [0, 2, 7], 20, 26], [560, 640, 2, [0, 1], 20, 24], [850, 930, 1, [0], 22, 26],
    [930, 1040, 3, [0, 7], 25, 30], [1040, 1140, 2, [0, 7], 25, 30], [1140, 1400, 3, [0, 7], 25, 30], [1400, 1590, 2, [0, 5], 22, 28], [1880, 2740, 1, [2, 4, 5, 4], 22, 44],
    [3040, 3430, 3, [2, 3, 1], 22, 28], [3430, 3720, 3, [6, 2, 6, 3, 1], 20, 27], [3720, 3800, 2, [0], 22, 26], [3950, 4160, 1, [0, 1, 7], 21, 25], [3960, 4140, 2, [0, 1], 20, 24], [4160, 4290, 1, [1, 6], 21, 25],
    [4290, 4560, 3, [6, 1, 0, 7, 6], 22, 28], [4560, 4615, 1, [1, 0], 23, 27], [4752, 4830, 1, [1], 23, 27], [4830, 4940, 1, [1, 0, 7], 23, 28], [4880, 4940, 2, [1, 0], 23, 28]];
  let shows = 0;
  for (const sg of [-1, 1]) for (let i = 2; i < n - 4;) {
    const k = Math.max(5, Math.round((15 + rr() * 17) / ds)), ic = i + (k >> 1), s = ic * ds, z = ZN.find(q => s >= q[0] && s < q[1] && (q[2] & (sg > 0 ? 1 : 2))); i += k; if (!z || ic >= n) continue;
    fr(ic); const off = lipB[ic] + 6.5, wd = k * ds * clamp(1 - sg * K[ic].dot(b) * (off + 6), .5, 1.7) + .3, fx = P[ic].x + bh.x * sg * off, fz = P[ic].z + bh.z * sg * off, ax = th2.x, az = th2.z, nx = -bh.x * sg, nz = -bh.z * sg;
    let dp = 0; for (const d of [16, 9]) { let good = true; for (const e of [[-.5, 0], [.5, 0], [-.5, 1], [.5, 1], [0, .5]]) if (!free(fx + ax * wd * e[0] - nx * d * e[1], fz + az * wd * e[0] - nz * d * e[1])) { good = false; break; } if (good) { dp = d; break; } } if (!dp) continue;
    const band = z[3][(rr() * z[3].length) | 0]; block(fx, fz, ax, az, nx, nz, wd, dp, z[4] + rr() * (z[5] - z[4]), band);
    if (band === 6) { const w = Math.min(wd - 2, 13.8), rot = rotOf(ic); va.set(fx + nx * 1.3, yG + 4.6, fz + nz * 1.3); stone(va.x, 4.3, 4.6, va.z, 2.6, wd - 1.5, rot, L_IRON); glo(va.x, yG + 4.1, yG + 4.3, va.z, 2.4, wd - 2, rot, G_LAMP, 1);
      va.set(fx + nx * 2.7, yG + 6.1, fz + nz * 2.7); sign(va, vb.set(nz, 0, -nx), up, w, w * 96 / 512, lnShow(shows++ % 8)); }
  }

  /* ---- the blocks behind the street fronts, so no sight line runs out across open ground. The squares and the South Bank promenade stay open ---- */
  { const open = [[480, 500, 100], [400, 545, 60], [486, 612, 45], [560, 1290, 58], [-70, 448, 26], [0, 0, 58]].concat(keep.map(k => [k[0], k[1], k[2] + 18]));
    for (let z = -300; z < 1700; z += 38) for (let x = -300; x < 1500; x += 38) { const px = x + rr() * 10, pz = z + rr() * 10, wd = wetD(px, pz); let dm = 1e9; for (let j = 0; j < n; j += 8) dm = Math.min(dm, Math.hypot(P[j].x - px, P[j].z - pz) - lipB[j]);
      if (dm < 30 || dm > 230 || wd < LN_RW + 28 || px > 960 && pz > 380 && pz < 1260 && wd < LN_RW + 105 || spurOpen(px, pz, 22) || open.some(k => (k[0] - px) ** 2 + (k[1] - pz) ** 2 < k[2] * k[2])) continue;
      block(px, pz + 15, 1, 0, 0, 1, 30, 30, 15 + rr() * 17, [0, 1, 2, 3, 5, 7][(rr() * 6) | 0]); } }

  /* ---- street lamps, alternating sides: post, arm, head, its image under the road, the streak, and a pool of light on the tarmac ---- */
  for (let i = 6, q = 0; i < n; i += 14, q++) { const sg = q % 2 ? 1 : -1; if (walled(i)) continue; fr(i); const ey = edgeY(i), wet = isWet(i), x = P[i].x + bh.x * sg * (lipB[i] + 1.3), z = P[i].z + bh.z * sg * (lipB[i] + 1.3), hx = x - bh.x * sg * 2.3, hz = z - bh.z * sg * 2.3, rot = rotOf(i); if (spurOpen(x, z, 1)) continue;
    slab(st, x, ey, ey + 9, z, .26, .26, rot, L_IRON); slab(st, x - bh.x * sg * 1.2, ey + 8.75, ey + 8.95, z - bh.z * sg * 1.2, 2.7, .18, rot, L_IRON); glo(hx, ey + 8.45, ey + 8.75, hz, 1.2, .55, rot, G_LAMP, wet ? 2 : kind[i] === K_STREET ? 1 : 0);
    const s0 = i * ds, t0 = sg * (A[i] - 4.5 / R[i]); track.toWorld(s0, t0, .07, vc);
    for (let a = 0; a < 8; a++) { const pt = (k, out) => track.toWorld(s0 + 10 * Math.cos(k * PI / 4), clamp(t0 + 7 * Math.sin(k * PI / 4) / R[i], -A[i], A[i]), .07, out); pt(a, va); pt(a + 1, vb); lp.push(vc.x, vc.y, vc.z, va.x, va.y, va.z, vb.x, vb.y, vb.z); lc.push(.34, .25, .13, 0, 0, 0, 0, 0, 0); } }

  /* ---- lap gate, section boards on gantries, chevrons on the outside of the bends, traffic lights at the junctions ---- */
  { fr(0); const gx = lipX(0) + .9, e0 = edgeY(0); local(0, -gx, 4.4 + e0, 0, va); put(st, va, m4, .6, 8.8, .6, L_IRON); local(0, gx, 4.4 + e0, 0, va); put(st, va, m4, .6, 8.8, .6, L_IRON); local(0, 0, 8.6 + e0, 0, va); put(st, va, m4, gx * 2 + .6, 3.4, .7, L_IRON);
    for (const sg of [-1, 1]) { local(0, 0, 8.6 + e0, sg * .4, va); sign(va, vb.copy(b).multiplyScalar(-sg), N[0], 16, 3.2, LN_BANNER); }
    for (let k = -2; k <= 2; k++) { local(0, k * 3.4, 6.2 + e0, -.2, va); put(lampL, va, m4, 1.5, 1.1, .5); local(0, k * 3.4, 6.85 + e0, -.2, va); put(st, va, m4, 1.9, .2, .9, L_IRON); }
    stripe(-.4, .4, -A[0] + .01, A[0] - .01, LN_SW[0]); }
  names.forEach((nm, k) => { const i = nm.i; if (!k || i === undefined || walled(i)) return; fr(i); const gx = lipX(i) + .7, e0 = edgeY(i);
    for (const sg of [-1, 1]) { local(i, sg * gx, 3.9 + e0, 0, va); put(st, va, m4, .4, 7.8, .4, L_IRON); } local(i, 0, 7.6 + e0, 0, va); put(st, va, m4, gx * 2 + .4, .4, .4, L_IRON); local(i, 0, 5.9 + e0, 0, va); put(st, va, m4, 12.6, 3.4, .3, L_IRON); local(i, 0, 5.9 + e0, -.2, va); sign(va, b, N[i], 12, 3, lnSect(k)); });
  for (let i = 4; i < n; i += 8) { fr(i); const kb = K[i].dot(b); if (Math.abs(kb) < 1 / 260 || walled(i)) continue; const sg = kb > 0 ? -1 : 1; track.surf(i, sg * A[i], 0, va).addScaledVector(bh, sg * 1.1); va.y += 2.6; put(st, va, m4, 5.6, 2.2, .25, L_IRON); sign(vb.copy(va).addScaledVector(T[i], -.16), b, N[i], 5.2, 1.95, LN_CHEV, sg > 0); }
  [372, 498, 851, 927, 1440, 1985, 2662, 3440, 3707, 3801, 4169, 4290, 4580].forEach((s, q) => { const i = fr(iOf(s)); if (walled(i)) return; const rot = rotOf(i), ey = edgeY(i);
    for (const sg of [-1, 1]) { const x = P[i].x + bh.x * sg * (lipB[i] + .9), z = P[i].z + bh.z * sg * (lipB[i] + .9); slab(st, x, ey, ey + 4.6, z, .2, .2, rot, L_IRON); slab(st, x, ey + 3.2, ey + 4.9, z - th2.z * 0, .55, .45, rot, L_IRON);
      const lit = q % 4 === 3 ? 0 : q % 4 === 1 ? 1 : 2; for (let k = 0; k < 3; k++) if (k === lit) glo(x - th2.x * .26, ey + 4.35 - k * .5, ey + 4.7 - k * .5, z - th2.z * .26, .34, .1, rot, [G_RED, G_AMBER, G_GREEN][k], kind[i] === K_STREET ? 1 : 0); } });

  /* ---- kerbside scenery: red double-deckers and black cabs drawn up on the pavement, phone boxes ---- */
  for (let s = 90, q = 0; s < len - 60; s += 97 + (q % 3) * 31, q++) { const i = fr(iOf(s)), sg = q % 2 ? -1 : 1; if (walled(i) || isWet(i) || kind[i] !== K_STREET) continue; const rot = rotOf(i), ey = edgeY(i), x = P[i].x + bh.x * sg * (lipB[i] + 1.65), z = P[i].z + bh.z * sg * (lipB[i] + 1.65); if (spurOpen(x, z, 3)) continue;
    if (q % 3 === 0) { slab(st, x, ey + .35, ey + 4.5, z, 2.5, 10.6, rot, L_RED); for (const y of [1.5, 3.2]) glo(x, ey + y, ey + y + .75, z, 2.56, 9.6, rot, G_DIM, 1); glo(x - th2.x * 5.32, ey + 2.5, ey + 2.9, z - th2.z * 5.32, 1.6, .06, rot, G_AMBER, 1); }
    else if (q % 3 === 1) { slab(st, x, ey + .3, ey + 1.25, z, 1.8, 4.5, rot, L_CAB); slab(st, x, ey + 1.25, ey + 1.8, z - th2.x * 0, 1.7, 2.5, rot, L_CAB); glo(x, ey + 1.8, ey + 1.95, z, .45, .2, rot, G_AMBER, 1); for (const e of [-1, 1]) glo(x - th2.x * 2.26 + bh.x * e * .7, ey + .8, ey + .95, z - th2.z * 2.26 + bh.z * e * .7, .3, .06, rot, G_RED, 1); }
    else def.landmarks.push({ kind: 'phonebox', pos: va.set(x, ey, z).clone(), s: i * ds, h: 2.5 }); } // call boxes are the destruct module's to draw: a blast can throw one into the road

  /* ---- a jump: black cabs side by side across the gap, and a wall closing each lip of the ramp ---- */
  for (const sp of track.spurs) for (const g of sp.def.gaps || []) { track.lnLeap = { k: track.spurs.indexOf(sp) + 1, u0: g[0], u1: g[1] + 3, y: yG + 1.5 }; // a car that drops this low inside the gap has hit the rank: see the step handler
    for (const j of [Math.floor(g[0] / sp.ds), Math.ceil(g[1] / sp.ds)]) { sp.surf(j, -sp.A[j], 0, va); sp.surf(j, sp.A[j], 0, vb); gq(va, vb, vc.copy(va).setY(yG), vd.copy(vb).setY(yG), C_WALL); }
    for (let u = g[0] + 4; u < g[1] - 3; u += 2.7) { const j = Math.round(u / sp.ds), x = sp.P[j].x, z = sp.P[j].z, rot = Math.atan2(sp.T[j].x, sp.T[j].z) + PI / 2;
      slab(st, x, yG + .3, yG + 1.25, z, 1.8, 4.5, rot, L_CAB); slab(st, x, yG + 1.25, yG + 1.8, z, 1.7, 2.5, rot, L_CAB); glo(x, yG + 1.8, yG + 1.95, z, .45, .2, rot, G_AMBER, 0); } }

  /* ---- speed pads ---- */
  track.pads = tkMakePads(track);
  { const pp = [], pu = [], pt = (pd, u, v) => { track.toWorld(pd.s + (u - .5) * pd.len, pd.th + (v - .5) * 2 * pd.r / R[pd.i], .09, p); pp.push(p.x, p.y, p.z); pu.push(v, u * 2); };
    for (const pd of track.pads) for (let a = 0; a < 5; a++) for (let c = 0; c < 4; c++) { const u0 = a / 5, u1 = (a + 1) / 5, v0 = c / 4, v1 = (c + 1) / 4; pt(pd, u0, v0); pt(pd, u0, v1); pt(pd, u1, v0); pt(pd, u1, v0); pt(pd, u0, v1); pt(pd, u1, v1); }
    if (pp.length) { const pg = new T3.BufferGeometry(); pg.setAttribute('position', new T3.Float32BufferAttribute(pp, 3)); pg.setAttribute('uv', new T3.Float32BufferAttribute(pu, 2)); const pm = new T3.Mesh(pg, tkPadMat); pm.frustumCulled = false; pm.renderOrder = 2; grp.add(pm); } }

  /* ---- commit ---- */
  const flat = (pos, attr, size, mat, order) => { const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.Float32BufferAttribute(pos, 3)); if (attr) g.setAttribute(size === 2 ? 'uv' : 'color', new T3.Float32BufferAttribute(attr, size)); const m = new T3.Mesh(g, mat); m.frustumCulled = false; if (order) m.renderOrder = order; grp.add(m); return m; };
  flat(gp, gk, 3, new T3.MeshLambertMaterial({ vertexColors: true, side: T3.DoubleSide })).geometry.computeVertexNormals();
  const fm = new T3.MeshBasicMaterial({ map: tx.fac, color: new T3.Color(1.35, 1.35, 1.35), side: T3.DoubleSide }), fmesh = flat(fp, fu, 2, fm), mir = new T3.Mesh(fmesh.geometry, fm); mir.scale.y = -1; mir.frustumCulled = false; grp.add(mir);
  flat(lp, lc, 3, new T3.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: T3.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 1);
  track.lnScr = tx.scr; flat(scP, scU, 2, new T3.MeshBasicMaterial({ map: tx.scr, color: new T3.Color(1.9, 1.9, 1.9), side: T3.DoubleSide }));
  const inst = (g, mat, list, pal) => list.length && kit.inst(grp, g, mat, list, pal);
  inst(tkBox, tkLit, st, lnPAL); inst(tkCyl, tkLit, cy, lnPAL); inst(lnCone, tkLit, cn, lnPAL); inst(tkSph, tkLit, sph, lnPAL); inst(tkBox, tkGlow, gl, lnGLO); inst(tkCyl, tkGlow, gcy, lnGLO); inst(lnRim, tkGlow, tor, lnGLO);
  inst(tkBox, new T3.MeshBasicMaterial({ map: tx.city, color: new T3.Color(.75, .8, .95), fog: false }), sky);
  track.lamps = kit.inst(grp, tkBox, tkGlow, lampL, tkHOT); track.lampKey = -1;
  kit.signMesh(grp, canvasTex(1024, 1024, g => lnDrawAtlas(g, track)), 1.5, g => lnDrawAtlas(g, track));
  tkRoutes(track, grp, { night: true, mats: [mBridge, mBridge, mTunnel, mTunnel], uv: (sp, i, th, out) => uvOf(sp.kinds[i], th, Math.max(sp.A[i], .001), i * sp.ds, out) });
  track.clear = []; // nothing procedural may be stood beside this road: every stretch is spoken for
  return grp;
}
/* the Cenotaph's island is solid: a car that meets it is shouldered to one side (the ends taper, so a glancing line slides past and a
   square hit scrubs speed). AI drivers see it as three permanent hazards on the centre line. */
SD.on('track', t => { const c = t.lnIsle; if (c) for (const d of [-9, 0, 9]) SD.hazards.push({ s: c.s + d, th: 0, r: c.w, age: 99, owner: null, kind: 'island' }); });
SD.on('step', () => { const c0 = track && track.lnIsle; if (!c0) return;
  const lp = track.lnLeap;
  for (let k = 0; k < SD.cars.length; k++) { const c = SD.cars[k]; if (lp && c.rk === lp.k && !c.on && c.bu > lp.u0 && c.bu < lp.u1 && c.pos.y < lp.y) c.air = 9; // into the cabs: physics takes a car that long in the air as lost and puts it back at the fork
    if (!c.on || c.br) continue; const d = mod(c.s - c0.s + track.len / 2, track.len) - track.len / 2, e = c0.l - Math.abs(d); if (e <= 0) continue;
    const w = c0.w * Math.min(1, e / 8) + 1.1, x = c.th * c0.R; if (Math.abs(x) >= w) continue; const sg = x < 0 ? -1 : 1; c.th = sg * w / c0.R; if (c.vl * sg < 0) c.vl = 0; if (e < 8 && d < 0) c.vs *= .985; } });
SD.on('frame', () => { if (!track || !track.lnScr) return; track.lnScr.offset.x = (SD.time * .012) % 1;
  const g = track.lnTrain, ph = (SD.time * 17) % 1900, u = ph < 860 ? ph - 40 : ph < 950 ? 820 : ph < 1810 ? 820 - (ph - 950) : -40; g.position.x = LN_RAIL0[0] + LN_RAILD[0] * u; g.position.z = LN_RAIL0[1] + LN_RAILD[1] * u; });
