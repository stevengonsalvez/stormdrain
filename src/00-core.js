/* ================= core: shared scope, SD object, events =================
   All src/NN-*.js files are concatenated in order into one strict-mode IIFE, so top-level names are shared.
   Modules talk through SD (also window.__sd): state, cars, views, hazards, events. Contract: src/README.md */
const $ = s => document.querySelector(s);
const fatal = e => { const f = $('#fatal'); f.hidden = false; f.textContent = 'Stormdrain stopped: ' + (e && e.message || e) + '\nReload the page to try again.'; };
window.addEventListener('error', e => fatal(e.error || e.message));
if (!window.THREE) { fatal('the 3D library did not load. Check your connection.'); return; }
const T3 = THREE, V = (x, y, z) => new T3.Vector3(x, y, z), PI = Math.PI;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t, mod = (x, m) => ((x % m) + m) % m;
const app = $('#app'), view = $('#view');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = matchMedia('(pointer: coarse)').matches;
const SD = window.__sd = {
  state: 'title', time: 0, track: null, trackDefs: [], cars: [], pool: [], views: [], hazards: [], items: {}, race: null, locked: false,
  cfg: { players: 1, ai: 7, laps: 3, track: 0, difficulty: 1 },
  _h: {}, on(e, f) { (this._h[e] || (this._h[e] = [])).push(f); }, emit(e, a, b, c) { const l = this._h[e]; if (l) for (const f of l) f(a, b, c); },
};
let track = null; // current track, same object as SD.track

/* ================= renderer + scene ================= */
const renderer = new T3.WebGLRenderer({ canvas: view, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, coarse ? 1.5 : 1.75));
const scene = new T3.Scene(), FOG = new T3.Color(0x0a1519), FLASH = new T3.Color(0x5d7f96);
scene.background = FOG.clone(); scene.fog = new T3.FogExp2(FOG.getHex(), .0014);
const hemi = new T3.HemisphereLight(0x6d94a6, 0x141a1e, 1.15); scene.add(hemi);
const moon = new T3.DirectionalLight(0x8fb4ff, .95); moon.position.set(-.4, 1, .3); scene.add(moon);
// per-track environment: a track def may carry `env` overriding any of these (the night storm is the default)
const ENV0 = { sky: 0x0a1519, fogD: .0014, hemiSky: 0x6d94a6, hemiGround: 0x141a1e, hemiI: 1.15, sunCol: 0x8fb4ff, sunI: .95, sunDir: [-.4, 1, .3], rain: 1, flash: 1, exposure: 1.1, bloom: .9 };
SD.applyEnv = e => { e = SD.env = { ...ENV0, ...e }; FOG.setHex(e.sky); scene.fog.density = e.fogD; hemi.color.setHex(e.hemiSky); hemi.groundColor.setHex(e.hemiGround); moon.color.setHex(e.sunCol); moon.intensity = e.sunI; moon.position.set(...e.sunDir); };
SD.applyEnv(); SD.on('track', t => SD.applyEnv(t.def.env));

function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new T3.CanvasTexture(c); t.wrapS = t.wrapT = T3.RepeatWrapping; t.anisotropy = 8; return t; }
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// wet concrete: one tile is about 12 m around by 40 m along
const concrete = canvasTex(512, 1024, (g, w, h) => {
  g.fillStyle = '#4a565c'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 5000; i++) { g.fillStyle = `rgba(${rnd() < .5 ? '0,0,0' : '150,170,176'},${rnd() * .07})`; g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 3, 1 + rnd() * 3); }
  for (let i = 0; i < 46; i++) { const x = rnd() * w, y = rnd() * h, l = 80 + rnd() * 420; const gr = g.createLinearGradient(0, y, 0, y + l); gr.addColorStop(0, 'rgba(8,12,14,.34)'); gr.addColorStop(1, 'rgba(8,12,14,0)'); g.fillStyle = gr; g.fillRect(x, y, 3 + rnd() * 16, l); }
  for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(120,150,160,${.04 + rnd() * .05})`; g.fillRect(rnd() * w, rnd() * h, 40 + rnd() * 160, 2); }
  g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(0, 0, w, 5); g.fillRect(0, 512, w, 4); g.fillRect(0, 0, 4, h);
  g.fillStyle = 'rgba(255,200,60,.22)'; for (let y = 20; y < h; y += 128) g.fillRect(8, y, 5, 64);
});
concrete.encoding = T3.sRGBEncoding;
const glow = canvasTex(512, 1024, (g, w, h) => {
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.lineCap = 'square'; g.lineJoin = 'miter';
  const chev = (y, a, lw) => { g.strokeStyle = `rgba(40,205,214,${a})`; g.lineWidth = lw; g.beginPath(); g.moveTo(146, y + 96); g.lineTo(256, y); g.lineTo(366, y + 96); g.stroke(); };
  chev(410, .95, 20); chev(520, .5, 14); chev(620, .22, 10);
  g.fillStyle = 'rgba(255,150,40,.5)'; for (let y = 20; y < h; y += 128) g.fillRect(8, y, 5, 64);
});
glow.encoding = T3.sRGBEncoding;

