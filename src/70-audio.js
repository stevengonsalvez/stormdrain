/* ================= audio: synthesized soundscape (Web Audio only: no files, no requests, no music) =================
   Voices: 4 player engines (turbine whine, core, tread rumble, intake roar, afterburner, overrun, wind, ceiling tone, lip scrape),
   3 pooled rival engines (nearest other cars, level by distance, pitch by closing speed), ambience (rain, pipe drone, thunder),
   10 one-shot strips (8 world + 2 race cues). Every voice ends in a strip: level -> pan -> dry send + wet send.
   Buses: dry + convolver return -> master -> compressor -> trim -> soft clip -> destination.
   Everything hangs off a graph object g (g.x is the context) so the same code renders in an OfflineAudioContext: see SD.au and test/audio.py.
   All persistent nodes are built once in auBuild. One-shots add a few short-lived source nodes that stop and disconnect themselves. */
let ac = null, soundOn = true, auG = null, auDead = false;
const AU_LIVE = .62, AU_TITLE = .2, AU_FX = .85; // master level while racing, on the title screen, and the one-shot bus trim

/* ---- small node helpers ---- */
const auGn = (x, v, dst) => { const n = x.createGain(); n.gain.value = v; if (dst) n.connect(dst); return n; };
const auBq = (x, type, f, q, dst) => { const n = x.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; if (dst) n.connect(dst); return n; };
const auKr = p => { try { p.automationRate = 'k-rate'; } catch (e) {} return p; }; // one value per render block: plenty for smoothed pitch and cutoff moves, and far cheaper
const auOs = (x, type, f, dst) => { const o = x.createOscillator(); o.type = type; o.frequency.value = f; auKr(o.frequency); auKr(o.detune); o.connect(dst); o.start(); return o; };
const auLoop = (x, buf, rate) => { const s = x.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate; s.start(0, Math.random() * (buf.duration - .2)); return s; };
const auFan = (src, a, b, c, d) => { src.connect(a); if (b) src.connect(b); if (c) src.connect(c); if (d) src.connect(d); };
function auPan(x, dst) { // StereoPanner, or a plain gain with an inert pan param where it is missing
  const n = x.createStereoPanner ? x.createStereoPanner() : auGn(x, 1); if (!n.pan) n.pan = { value: 0, setTargetAtTime() {}, setValueAtTime() {} };
  if (dst) n.connect(dst); return n;
}
// param wrapper: remembers the last target so the per-frame update only talks to the audio thread when a value really moved
const auW = p => ({ p, v: p.value });
const auWk = p => auW(auKr(p));
function auTo(w, v, t, tc) { if (Math.abs(v - w.v) > 1e-4 + Math.abs(w.v) * .004) { w.v = v; w.p.setTargetAtTime(v, t, tc); } }
const auSm = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);

function auNoise(x, secs, brown) { // white, or brown (leaky integrator, sub-bass removed) with the drift taken out so the loop point is seamless
  const n = Math.floor(x.sampleRate * secs), b = x.createBuffer(1, n, x.sampleRate), d = b.getChannelData(0); let l = 0, m = 0;
  for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; if (brown) { l = (l + .02 * w) / 1.02; m += (l - m) * .004; d[i] = (l - m) * 4.5; } else d[i] = w; }
  if (brown) { const dl = d[n - 1] - d[0]; for (let i = 0; i < n; i++) d[i] -= dl * i / n; }
  return b;
}
function auImpulse(x) { // concrete pipe: dense decaying noise that darkens over time, plus slap echoes off the far wall
  const sr = x.sampleRate, n = Math.floor(sr * 2.6), b = x.createBuffer(2, n, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch); let lp = 0;
    for (let i = 0; i < n; i++) { const t = i / sr; lp += (Math.random() * 2 - 1 - lp) * (.1 + .9 * Math.exp(-t * 2.4)); d[i] = lp * Math.exp(-t * 2.5) * Math.min(1, t / .012); }
    for (let e = 1; e < 7; e++) { const at = Math.floor(e * (.057 + ch * .006) * sr); for (let i = 0; i < 120; i++) d[at + i] += (Math.random() * 2 - 1) * .55 / e * (1 - i / 120); }
  }
  return b;
}
function auCurve() { // soft clip: linear below .5, tanh shoulder above, never reaches .87
  const n = 2049, c = new Float32Array(n);
  for (let i = 0; i < n; i++) { const v = i / (n - 1) * 2 - 1, a = Math.abs(v); c[i] = Math.sign(v) * (a < .5 ? a : .5 + .45 * Math.tanh((a - .5) / .45)); }
  return c;
}

/* ---- graph ---- */
function auStrip(g, v) { // level -> pan -> dry + wet sends. The sends only reach the buses while the strip is plugged, so idle voices cost nothing
  const x = g.x; v.out = auGn(x, 0); v.pan = auPan(x); v.out.connect(v.pan); v.dry = auGn(x, 1); v.wet = auGn(x, 0); v.pan.connect(v.dry); v.pan.connect(v.wet);
  v.plug = false; v.off = 0; v.P = { lvl: auW(v.out.gain), pan: auW(v.pan.pan), dry: auW(v.dry.gain), wet: auW(v.wet.gain) }; return v;
}
function auPlug(g, v, on) { if (v.plug === on) return; v.plug = on; if (on) { v.dry.connect(g.dry); v.wet.connect(g.rev); } else { v.dry.disconnect(); v.wet.disconnect(); } }

function auPlayer(g) {
  const x = g.x, v = auStrip(g, { rpm: .08 }), o = v.out, P = v.P;
  const wn = auLoop(x, g.nz, 1), bn = auLoop(x, g.nb, 1), slow = auLoop(x, g.nz, .0012), mid = auLoop(x, g.nz, .004), fast = auLoop(x, g.nz, .03); // the slowed loops are random LFOs
  // core: two saws a few cents apart plus a sub-octave square, through a lowpass that opens with revs and throttle
  const cl = auBq(x, 'lowpass', 300, 2.2), cg = auGn(x, .1, o); cl.connect(cg);
  const o1 = auOs(x, 'sawtooth', 40, cl), o3 = auOs(x, 'sawtooth', 40, cl), o2 = auOs(x, 'square', 20, auGn(x, .4, cl)); o3.detune.value = 11;
  // turbine whine: a sine and a blade-pass partial
  const wg = auGn(x, 0, o), w1 = auOs(x, 'sine', 500, wg), w2 = auOs(x, 'triangle', 750, auGn(x, .28, wg));
  const dr = auGn(x, 9), dw = auGn(x, 6); auFan(slow, dr, dw); auFan(dr, o1.detune, o3.detune); auFan(dw, w1.detune, w2.detune); // a few cents of random drift so nothing sits dead steady
  // belt and tread rumble: lowpassed brown noise chopped at the link rate
  const rg = auGn(x, 0, o), ra = auGn(x, .55, rg), rl = auBq(x, 'lowpass', 90, .9, ra), tl = auOs(x, 'triangle', 8, auGn(x, .45, ra.gain)); bn.connect(rl);
  // intake roar
  const og = auGn(x, 0, o), ob = auBq(x, 'bandpass', 500, .9, og);
  // afterburner: low roar plus flame hiss, fluttering
  const ag = auGn(x, 0, o), aa = auGn(x, .65, ag), al = auBq(x, 'lowpass', 420, 1.6, aa), ah = auBq(x, 'bandpass', 2400, .6, auGn(x, .25, aa)); mid.connect(auGn(x, .5, aa.gain));
  // lift-off overrun: resonant burble
  const vg = auGn(x, 0, o), va = auGn(x, .45, vg), vb = auBq(x, 'bandpass', 600, 4.5, va); slow.connect(auGn(x, .9, va.gain));
  // wind
  const ng = auGn(x, 0, o), nb = auBq(x, 'bandpass', 400, .55, ng);
  // hollow tone while running on the ceiling: two narrow resonances
  const hg = auGn(x, 0, o), h1 = auBq(x, 'bandpass', 150, 11, hg), h2 = auBq(x, 'bandpass', 355, 8, auGn(x, .6, hg));
  // lip scrape and sparks
  const sg = auGn(x, 0, o), sa = auGn(x, .5, sg), sb = auBq(x, 'bandpass', 5200, 1.8, sa), sr = auBq(x, 'bandpass', 3150, 14, auGn(x, .5, sa)), sh = auBq(x, 'highpass', 2600, .7); fast.connect(auGn(x, .8, sa.gain));
  auFan(sh, sb, sr); auFan(wn, ob, al, ah, vb); auFan(wn, nb, h1, h2, sh);
  P.f1 = auW(o1.frequency); P.f2 = auW(o2.frequency); P.f3 = auW(o3.frequency); P.cf = auWk(cl.frequency); P.cg = auW(cg.gain); P.w1 = auW(w1.frequency); P.w2 = auW(w2.frequency); P.wg = auW(wg.gain);
  P.rf = auWk(rl.frequency); P.tf = auW(tl.frequency); P.rg = auW(rg.gain); P.of = auWk(ob.frequency); P.og = auW(og.gain); P.ag = auW(ag.gain); P.vf = auWk(vb.frequency); P.vg = auW(vg.gain);
  P.nf = auWk(nb.frequency); P.ng = auW(ng.gain); P.h1 = auWk(h1.frequency); P.h2 = auWk(h2.frequency); P.hg = auW(hg.gain); P.sg = auW(sg.gain);
  return v;
}
// one frame of a player engine. sp m/s, gas 0..1, boost/on booleans, ceil/scr/wet 0..1, pan -1..1, lvl 0..1, t context time, dt seconds since the last call
function auDrive(v, sp, gas, boost, on, ceil, scr, wet, pan, lvl, t, dt) {
  const P = v.P, s01 = clamp(sp / 100, 0, 1.25), s1 = Math.min(1, s01), bo = boost ? 1 : 0;
  const tgt = .08 + s01 * .7 + gas * (.14 + .12 * (1 - s1)) + bo * .1, fall = tgt < v.rpm;
  v.rpm += (tgt - v.rpm) * (1 - Math.exp(-dt * (fall ? 2.2 : 5)));
  const r = v.rpm, over = fall ? clamp((r - tgt) * 7, 0, 1) * Math.min(1, s01 * 2) * (1 - gas) : 0;
  const f0 = 34 + 120 * r, fw = 430 * Math.pow(2, r * 2.6) * (1 + bo * .05), hf = 140 + sp * .5;
  auTo(P.lvl, lvl, t, .08); auTo(P.pan, pan, t, .1); auTo(P.dry, 1 - .3 * wet, t, .3); auTo(P.wet, .55 * wet, t, .3);
  auTo(P.f1, f0, t, .05); auTo(P.f2, f0 * .5, t, .05); auTo(P.f3, f0, t, .05); auTo(P.cf, 150 + 1400 * r * (.4 + .6 * gas) + bo * 400, t, .07); auTo(P.cg, .07 + .045 * gas + .03 * r, t, .07);
  auTo(P.w1, fw, t, .06); auTo(P.w2, fw * 1.502, t, .06); auTo(P.wg, .008 + .045 * Math.pow(r, 1.6), t, .08);
  auTo(P.rf, 60 + sp * 2.4, t, .1); auTo(P.tf, 5 + sp * .8, t, .08); auTo(P.rg, on ? Math.min(1, sp / 30) * (.3 + .3 * s1) : 0, t, .06);
  auTo(P.of, 320 + 1500 * r, t, .08); auTo(P.og, gas * (.08 + .3 * r), t, .07);
  auTo(P.ag, bo, t, bo ? .035 : .28);
  auTo(P.vf, 380 + 800 * r, t, .08); auTo(P.vg, over * .7, t, over * .7 > P.vg.v ? .04 : .22);
  auTo(P.nf, 260 + sp * 15, t, .12); auTo(P.ng, s1 * s1 * (on ? .32 : .42), t, .12);
  auTo(P.h1, hf, t, .12); auTo(P.h2, hf * 2.37, t, .12); auTo(P.hg, ceil * (.2 + .8 * s1) * 2.2, t, .15);
  auTo(P.sg, scr * .28, t, .025);
}

function auRival(g) {
  const x = g.x, v = auStrip(g, { car: null, freeAt: 0, fresh: false }), o = v.out, P = v.P, wn = auLoop(x, g.nz, 1);
  const cl = auBq(x, 'lowpass', 400, 1.8, auGn(x, .16, o)), o1 = auOs(x, 'sawtooth', 60, cl), o2 = auOs(x, 'square', 30, auGn(x, .4, cl));
  const wg = auGn(x, .02, o), w1 = auOs(x, 'sine', 900, wg), ob = auBq(x, 'bandpass', 700, .8, auGn(x, .14, o)); wn.connect(ob);
  P.f1 = auW(o1.frequency); P.f2 = auW(o2.frequency); P.cf = auWk(cl.frequency); P.w1 = auW(w1.frequency); P.wg = auW(wg.gain); P.of = auWk(ob.frequency);
  return v;
}
// r revs 0..1.2, dist metres, dop doppler ratio, tc smoothing (short when the voice was just handed a new car)
function auRivalDrive(v, r, dist, dop, pan, wet, lvl, t, tc) {
  const P = v.P, f0 = (34 + 120 * r) * dop, near = 1 / (1 + dist / 45);
  auTo(P.lvl, lvl / (1 + dist * dist / 260), t, .07); auTo(P.pan, pan, t, .08); auTo(P.dry, 1 - .3 * wet, t, .3); auTo(P.wet, .7 * wet, t, .3);
  auTo(P.f1, f0, t, tc); auTo(P.f2, f0 * .5, t, tc); auTo(P.cf, (220 + 1700 * r) * dop * near, t, tc);
  auTo(P.w1, 430 * Math.pow(2, r * 2.6) * dop, t, tc); auTo(P.wg, .05 * r * near, t, .1); auTo(P.of, (320 + 1500 * r) * dop, t, tc);
}

function auAmbience(g) {
  const x = g.x, a = g.amb = {}, n1 = auLoop(x, g.nz, 1), n2 = auLoop(x, g.nz, .93), bn = auLoop(x, g.nb, 1), sl = auLoop(x, g.nz, .0005);
  // rain: two decorrelated hiss bands left and right, plus patter on concrete that gusts slowly
  const rg = auGn(x, 0, g.dry), pl = auPan(x, rg), pr = auPan(x, rg), pa = auGn(x, .5, rg); pl.pan.value = -.75; pr.pan.value = .75;
  n1.connect(auBq(x, 'bandpass', 5600, .5, pl)); n2.connect(auBq(x, 'bandpass', 4300, .5, pr)); n2.connect(auBq(x, 'bandpass', 950, .8, pa)); sl.connect(auGn(x, .4, pa.gain));
  // closed pipe: low drone of distant water, mostly through the reverb
  const dg = auGn(x, 0, g.dry), da = auGn(x, .7, dg); bn.connect(auBq(x, 'bandpass', 130, .8, da)); n2.connect(auBq(x, 'bandpass', 520, .6, auGn(x, .04, da))); sl.connect(auGn(x, .3, da.gain)); dg.connect(auGn(x, .4, g.rev));
  // thunder: rumble (brown noise, closing lowpass) and crack (highpassed white). Envelopes are scheduled by auThunder
  const tg = auGn(x, 0, g.dry), tl = auBq(x, 'lowpass', 700, .6, tg), kg = auGn(x, 0, g.dry); bn.connect(auGn(x, .6, tl)); n1.connect(auBq(x, 'highpass', 900, .5, kg));
  tg.connect(auGn(x, .25, g.rev)); kg.connect(auGn(x, .2, g.rev));
  a.rain = auW(rg.gain); a.drone = auW(dg.gain); a.tg = tg.gain; a.tl = tl.frequency; a.kg = kg.gain;
}
function auThunder(g, t, amt) { // amt 0..1: full in the open channel, muffled inside a pipe
  const a = g.amb, p = a.tg, k = a.kg; g.thEnd = t + 4.8;
  a.tl.cancelScheduledValues(t); a.tl.setValueAtTime(300 + 900 * amt, t); a.tl.exponentialRampToValueAtTime(110, t + 3.5);
  k.cancelScheduledValues(t); k.setValueAtTime(0, t); k.linearRampToValueAtTime(.3 * amt * amt, t + .008); k.exponentialRampToValueAtTime(1e-4, t + .5 + Math.random() * .4); k.linearRampToValueAtTime(0, t + 1);
  p.cancelScheduledValues(t); p.setValueAtTime(0, t); p.linearRampToValueAtTime(amt, t + .05);
  for (let i = 1; i < 6; i++) p.linearRampToValueAtTime(amt * (.2 + Math.random() * .7) * (1 - i / 6.5), t + i * .62 + Math.random() * .25);
  p.linearRampToValueAtTime(0, t + 4.6);
}

function auBuild(x) {
  const g = { x, nz: auNoise(x, 2, false), nb: auNoise(x, 3, true), pl: [], rv: [], slot: [], load: 0, loadT: 0, wetAvg: 0, thEnd: 0, fi: 0 };
  g.clip = x.createWaveShaper(); g.clip.curve = auCurve(); g.clip.connect(x.destination);
  g.trim = auGn(x, .73, g.clip); // undoes the compressor's built-in makeup gain and leaves headroom
  const c = g.comp = x.createDynamicsCompressor(); c.threshold.value = -10; c.knee.value = 6; c.ratio.value = 12; c.attack.value = .003; c.release.value = .2; c.connect(g.trim);
  g.master = auGn(x, 0, c); g.mW = auW(g.master.gain); g.dry = auGn(x, 1, g.master);
  g.conv = x.createConvolver(); g.conv.buffer = auImpulse(x); g.conv.connect(auGn(x, 1.8, g.master)); g.rev = auGn(x, 1, g.conv);
  for (let k = 0; k < 4; k++) g.pl.push(auPlayer(g));
  for (let k = 0; k < 3; k++) g.rv.push(auRival(g));
  for (let k = 0; k < 10; k++) { const s = auStrip(g, { until: 0, sh: null, pr: 0 }); s.out.gain.value = 1; auPlug(g, s, true); g.slot.push(s); } // 0..7 world, 8..9 race cues
  auAmbience(g); return g;
}

/* ---- one-shots ----
   A shot is a few enveloped sources into one shot gain on a strip. Sources stop themselves; the last one to end unhooks the shot gain. */
function auEnv(p, t, d, pk, a, h) { // attack a, hold h, exponential fall, silent at t + d
  p.setValueAtTime(0, t); p.linearRampToValueAtTime(pk, t + a); if (h) p.setValueAtTime(pk, t + a + h);
  p.exponentialRampToValueAtTime(Math.max(pk * .003, 1e-5), t + d - .012); p.linearRampToValueAtTime(0, t + d);
}
function auEnd(sh, src, e, t, d, off) {
  sh.n++; if (t + d > sh.end) sh.end = t + d; src.onended = () => { e.disconnect(); if (!--sh.n) sh.sg.disconnect(); };
  if (off === undefined) src.start(t); else src.start(t, off); src.stop(t + d + .03);
}
function auT(g, sh, type, f0, f1, t, d, pk, a, h) { // tone gliding f0 -> f1
  const x = g.x, o = x.createOscillator(), e = auGn(x, 0, sh.sg); o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + d);
  auEnv(e.gain, t, d, pk, a, h); o.connect(e); auEnd(sh, o, e, t, d); return o;
}
function auN(g, sh, type, f0, f1, q, t, d, pk, a, h, brown) { // filtered noise, filter sweeping f0 -> f1
  const x = g.x, s = x.createBufferSource(), e = auGn(x, 0, sh.sg), f = auBq(x, type, f0, q, e); s.buffer = brown ? g.nb : g.nz; s.loop = true; s.connect(f);
  f.frequency.setValueAtTime(f0, t); if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + d);
  auEnv(e.gain, t, d, pk, a, h); auEnd(sh, s, e, t, d, Math.random() * 1.5);
}
const auRec = (f, gap, ref, pr, def) => ({ f, gap, ref, pr, def, last: -9 }); // recipe, min seconds between plays, distance for half power, priority, default gain
const auFx = {
  thump: auRec((g, s, t, v) => { auT(g, s, 'sine', 120, 40, t, .26, v * .9, .004); auN(g, s, 'lowpass', 500, 90, .7, t, .2, v * .7, .003); }, .07, 18, 1, .5),
  bump: auRec((g, s, t, v) => { auN(g, s, 'bandpass', 1100, 700, 4, t, .14, v * 1.6, .002); auT(g, s, 'triangle', 310, 180, t, .12, v * .5, .002); }, .07, 18, 1, .5),
  pickup: auRec((g, s, t, v) => { auT(g, s, 'triangle', 520, 1680, t, .17, v * .3, .005, .05); auN(g, s, 'bandpass', 5200, 8000, 3, t, .22, v * .14, .01, .02); }, .05, 25, 2, .8),
  missile: auRec((g, s, t, v) => { auN(g, s, 'bandpass', 420, 3400, 1.4, t, .6, v * 1.2, .03, .12); auT(g, s, 'sawtooth', 210, 70, t, .45, v * .2, .01, .05); }, .06, 35, 2, .8),
  lock: auRec((g, s, t, v) => { for (let k = 0; k < 2; k++) auT(g, s, 'square', 1480, 1480, t + k * .11, .075, v * .18, .004, .045); }, .2, 25, 2, .8),
  explosion: auRec((g, s, t, v) => { auN(g, s, 'lowpass', 2600, 90, .5, t, 1.5, v, .004, .05); auT(g, s, 'sine', 82, 26, t, 1, v * .9, .004, .06);
    auN(g, s, 'highpass', 1400, 1400, .5, t, .09, v * .5, .001); auN(g, s, 'bandpass', 300, 120, .8, t + .08, 1.6, v * .6, .2, .1, true); }, .09, 70, 3, 1),
  shield: auRec((g, s, t, v) => { auT(g, s, 'triangle', 170, 340, t, .5, v * .25, .08, .2); auN(g, s, 'bandpass', 1500, 5200, 7, t, .5, v * .4, .1, .15); }, .1, 25, 2, .8),
  shieldHit: auRec((g, s, t, v) => { auT(g, s, 'sine', 1240, 1212, t, .3, v * .2, .002); auT(g, s, 'sine', 1867, 1840, t, .22, v * .14, .002); auT(g, s, 'sine', 2713, 2690, t, .15, v * .1, .002);
    auN(g, s, 'highpass', 3000, 3000, .7, t, .04, v * .3, .001); }, .06, 25, 1, .8),
  mine: auRec((g, s, t, v) => { auT(g, s, 'sine', 160, 70, t, .1, v * .6, .003); auN(g, s, 'bandpass', 900, 900, 3, t, .05, v * .3, .002); auT(g, s, 'square', 2100, 2100, t + .14, .04, v * .09, .003, .02); }, .06, 25, 2, .8),
  shock: auRec((g, s, t, v) => { const o = auT(g, s, 'sawtooth', 900, 900, t, .42, v * .15, .004, .2); for (let k = 1; k < 14; k++) o.frequency.setValueAtTime(260 + Math.random() * 1700, t + k * .03);
    auT(g, s, 'square', 100, 100, t, .4, v * .11, .005, .25); auN(g, s, 'highpass', 3500, 3500, .7, t, .4, v * .2, .003, .2); }, .08, 30, 2, .8),
  surge: auRec((g, s, t, v) => { auN(g, s, 'bandpass', 260, 2600, 2, t, .7, v * 1.1, .25, .15); auT(g, s, 'sawtooth', 55, 230, t, .6, v * .2, .2, .15); }, .1, 30, 2, .8),
  collapse: auRec((g, s, t, v) => { auN(g, s, 'lowpass', 500, 60, .7, t, 2.6, v, .35, .5, true); auN(g, s, 'bandpass', 1800, 600, 1.5, t, 1.2, v * .2, .1, .2);
    for (let k = 0; k < 4; k++) auT(g, s, 'sine', 64 - k * 6, 30, t + k * k * .14, .5, v * .6 / (1 + k * .4), .005); }, .15, 90, 3, 1),
  debris: auRec((g, s, t, v) => { for (let k = 0; k < 4; k++) { const f = 900 + Math.random() * 2600; auN(g, s, 'bandpass', f, f * .8, 5, t + k * .05 + Math.random() * .03, .06, v * 1.6 / (1 + k * .3), .002); } }, .05, 22, 1, .6),
  count: auRec((g, s, t, v) => { auT(g, s, 'sine', 660, 660, t, .13, v * .36, .004, .05); }, .25, 0, 4, 1),
  go: auRec((g, s, t, v) => { auT(g, s, 'sine', 1320, 1320, t, .5, v * .24, .005, .3); auT(g, s, 'square', 1320, 1320, t, .5, v * .07, .005, .3); auN(g, s, 'bandpass', 900, 4000, 1, t, .5, v * .2, .02, .1); }, .25, 0, 4, 1),
  lap: auRec((g, s, t, v) => { auT(g, s, 'triangle', 880, 880, t, .22, v * .3, .005, .1); auT(g, s, 'sine', 1760, 1760, t, .22, v * .1, .005, .1); }, .25, 0, 4, 1),
  finish: auRec((g, s, t, v) => { auT(g, s, 'sawtooth', 220, 220, t, .95, v * .11, .04, .6); auT(g, s, 'sawtooth', 223.5, 223.5, t, .95, v * .11, .04, .6); auT(g, s, 'square', 110, 110, t, .95, v * .09, .04, .6);
    auN(g, s, 'bandpass', 600, 2400, 1, t, .9, v * .2, .3, .3); }, .25, 0, 4, 1),
  blip: auRec((g, s, t, v) => { auT(g, s, 'sine', 500, 500, t, .06, v * .08, .004, .02); }, .05, 25, 0, .6),
};
const auOwn = Object.prototype.hasOwnProperty;
function auShot(g, s, rec, v, pan, wet, t) {
  const sh = { sg: auGn(g.x, 1, s.out), n: 0, end: t }; s.pan.pan.setValueAtTime(pan, t); s.wet.gain.setValueAtTime(wet * .6, t); s.dry.gain.setValueAtTime(1 - wet * .3, t);
  rec.f(g, sh, t, v * AU_FX); s.sh = sh; s.until = sh.end; s.pr = rec.pr;
}
const auWet = c => { const A = track && c ? track.A[c.i] : 0; return A > 0 ? auSm((A - 2.5) / .55) : 0; }; // 0 open channel .. 1 closed pipe
let auErr = 0;
function auSfx(name, gain, pos) {
  const g = auG; if (!g || !soundOn || ac.state !== 'running' || SD.state === 'paused' || document.hidden) return;
  const rec = auOwn.call(auFx, name) ? auFx[name] : auFx.blip, t = ac.currentTime + .005;
  if (t - rec.last < rec.gap) return; // the same sound again too soon: a pile-up collapses into one hit
  let v = clamp(typeof gain === 'number' && isFinite(gain) ? gain : rec.def, 0, 1.5), pan = 0, wet = g.wetAvg;
  if (pos && rec.ref && isFinite(pos.x + pos.y + pos.z)) { // attenuate by distance to the nearest human car (the camera car on the title screen)
    let best = 1e12, lc = null, li = 0; const cs = SD.cars;
    for (let k = 0; k < cs.length && k < 4; k++) { const c = cs[k]; if (!c.human) continue; const dx = pos.x - c.pos.x, dy = pos.y - c.pos.y, dz = pos.z - c.pos.z, d2 = dx * dx + dy * dy + dz * dz; if (d2 < best) { best = d2; lc = c; li = k; } }
    if (!lc) { lc = SD.views[0] && SD.views[0].car; if (!lc) return; const dx = pos.x - lc.pos.x, dy = pos.y - lc.pos.y, dz = pos.z - lc.pos.z; best = dx * dx + dy * dy + dz * dz; }
    const d = Math.sqrt(best); v /= 1 + best / (rec.ref * rec.ref); wet = auWet(lc);
    pan = clamp(auLp[li] + ((pos.x - lc.pos.x) * lc.lat.x + (pos.y - lc.pos.y) * lc.lat.y + (pos.z - lc.pos.z) * lc.lat.z) / (d + 8) * .8, -1, 1); // that player's side of the split screen, then left or right of their car
  }
  g.load *= Math.exp((g.loadT - t) * 5); g.loadT = t; if (rec.pr < 4) { v /= 1 + g.load; g.load += v; } // many sounds at once each get quieter
  if (v < .004) return;
  const lo = rec.pr > 3 ? 8 : 0, hi = rec.pr > 3 ? 10 : 8; let s = null, steal = null, t0 = t;
  for (let k = lo; k < hi; k++) { const q = g.slot[k]; if (q.until <= t) { s = q; break; } if (q.pr <= rec.pr && (!steal || q.until < steal.until)) steal = q; }
  if (!s) { if (!steal) return; s = steal; s.sh.sg.gain.setTargetAtTime(0, t, .006); t0 = t + .03; } // all strips busy: fade out the one closest to done
  rec.last = t; auShot(g, s, rec, v, pan, rec.pr > 3 ? .12 : wet, t0);
}
SD.sfx = (name, gain, pos) => { try { auSfx(name, gain, pos); } catch (e) { auErr++; } }; // contract: named one-shot, gain 0..1.5, optional world position. Never throws

/* ---- lifecycle ---- */
const auNo = () => {};
const auQuiet = p => { if (p && p.catch) p.catch(auNo); };
function initAudio() { // call from a user gesture. Idempotent
  if (ac || !soundOn || auDead) return; const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  try { ac = new AC(); auG = auBuild(ac); } catch (e) { auDead = true; auG = null; if (ac && ac.close) auQuiet(ac.close()); ac = null; }
}
function setSound(on) {
  soundOn = !!on; const b = $('#b-sound'); if (b) { b.textContent = soundOn ? 'Sound on' : 'Sound off'; b.setAttribute('aria-pressed', soundOn); }
  if (soundOn && SD.state !== 'title') initAudio(); // turned on mid-race: this click or key press is the gesture. On the title screen the Race button creates it
  if (!soundOn && auG) { auG.mW.v = 0; auG.master.gain.setTargetAtTime(0, ac.currentTime, .02); }
}
document.addEventListener('visibilitychange', () => { // hidden tab: fade, then stop the audio clock. updateAudio wakes it when frames resume
  if (!document.hidden || !auG) return; auG.mW.v = 0; auG.master.gain.setTargetAtTime(0, ac.currentTime, .02);
  setTimeout(() => { if (document.hidden && ac && ac.state === 'running') auQuiet(ac.suspend()); }, 150);
});

/* ---- per-frame update: no allocation in here ---- */
const auLc = [null, null, null, null], auLp = new Float32Array(4), auD = new Float32Array(8), auLn = new Int8Array(8), auScr = new Float32Array(4);
let auLast = 0, auIdle = 0, auWake = 0, auFl = 0, auCnt = 9;
function auFlash() { try { return typeof flash === 'number' ? flash : 0; } catch (e) { return 0; } } // lightning level from the frame loop, if it exists yet
function updateAudio(live) {
  const g = auG; if (!g) return;
  const now = performance.now(), dt = Math.min(.1, Math.max(0, (now - auLast) / 1000)), t = ac.currentTime; auLast = now;
  if (!soundOn || SD.state === 'paused' || document.hidden) { // silent states: fade the master, then suspend the context
    auTo(g.mW, 0, t, .03); if ((auIdle += dt) > .3 && ac.state === 'running') auQuiet(ac.suspend()); return;
  }
  auIdle = 0; if (ac.state !== 'running') { if (now > auWake) { auWake = now + 500; auQuiet(ac.resume()); } return; }
  const views = SD.views, cs = SD.cars, nC = Math.min(cs.length, 8); let nL = 0, nP = 0, wetSum = 0, spMax = 0;
  for (let k = 0; k < views.length && nL < 4; k++) { const vw = views[k]; if (vw.spectate || !vw.car) continue; if (vw.car.human) nP++;
    auLc[nL] = vw.car; auLp[nL] = (vw.x + vw.w / 2 - .5) * 1.4 + (vw.y + vw.h / 2 - .5) * (vw.w > .99 ? .9 : .25); wetSum += auWet(vw.car); nL++; }
  if (!nL) return;
  const wetAvg = g.wetAvg = wetSum / nL, pLvl = 1 / Math.sqrt(Math.max(1, nP));
  auTo(g.mW, SD.state === 'drive' ? AU_LIVE : SD.state === 'results' ? AU_LIVE * .6 : AU_TITLE, t, .12);

  // player engines: voice k belongs to view k
  for (let k = 0; k < 4; k++) {
    const v = g.pl[k], c = k < nL ? auLc[k] : null;
    if (live && c && c.human) {
      const sp = c.vel.length(), A = track.A[c.i], lip = c.on && A < PI - .02 && Math.abs(c.th) > A - .03;
      const scr = Math.max(clamp(auScr[k] * .08, 0, 1), lip ? .22 * Math.min(1, sp / 40) : 0); auScr[k] *= Math.exp(-dt * 7); if (sp > spMax) spMax = sp;
      auPlug(g, v, true); v.off = t + .5;
      auDrive(v, sp, c.input.gas, c.boosting || c.surge > 0, c.on, c.on ? auSm((-c.n.y - .2) / .6) : 0, scr, auWet(c), auLp[k], pLvl, t, dt);
    } else if (v.plug) { auTo(v.P.lvl, 0, t, .06); if (t > v.off) auPlug(g, v, false); }
  }

  // rival engines: the 3 nearest cars that have no voice of their own, measured from whichever listener is closest
  for (let a = 0; a < nC; a++) {
    const c = cs[a]; let best = 1e12, bl = 0;
    if (!(live && c.human)) for (let l = 0; l < nL; l++) { const lc = auLc[l], dx = c.pos.x - lc.pos.x, dy = c.pos.y - lc.pos.y, dz = c.pos.z - lc.pos.z, d2 = dx * dx + dy * dy + dz * dz; if (d2 < best) { best = d2; bl = l; } }
    auD[a] = best; auLn[a] = bl;
  }
  for (let j = 0; j < 3; j++) { // release voices whose car dropped out of the nearest three
    const v = g.rv[j]; if (!v.car) { if (v.plug && t > v.off) auPlug(g, v, false); continue; }
    let a = -1; for (let k = 0; k < nC; k++) if (cs[k] === v.car) a = k;
    let rank = 0; if (a >= 0) for (let b = 0; b < nC; b++) if (auD[b] < auD[a] || (auD[b] === auD[a] && b < a)) rank++;
    if (a < 0 || rank > 2 || auD[a] > 32000) { v.car = null; v.freeAt = t + .2; v.off = t + .5; auTo(v.P.lvl, 0, t, .05); }
  }
  for (let a = 0; a < nC; a++) { // hand free voices to newcomers
    if (auD[a] > 26000) continue; let rank = 0, owned = false, free = null; for (let b = 0; b < nC; b++) if (auD[b] < auD[a] || (auD[b] === auD[a] && b < a)) rank++;
    if (rank > 2) continue;
    for (let j = 0; j < 3; j++) { const v = g.rv[j]; if (v.car === cs[a]) owned = true; else if (!v.car && t >= v.freeAt) free = v; }
    if (!owned && free) { free.car = cs[a]; free.fresh = true; auPlug(g, free, true); }
  }
  for (let j = 0; j < 3; j++) {
    const v = g.rv[j], c = v.car; if (!c) continue;
    let a = 0; for (let k = 0; k < nC; k++) if (cs[k] === c) a = k;
    const lc = auLc[auLn[a]], dx = c.pos.x - lc.pos.x, dy = c.pos.y - lc.pos.y, dz = c.pos.z - lc.pos.z, d = Math.sqrt(auD[a]);
    const rad = d > 1 ? ((c.vel.x - lc.vel.x) * dx + (c.vel.y - lc.vel.y) * dy + (c.vel.z - lc.vel.z) * dz) / d : 0; // positive: pulling away
    const pan = clamp(auLp[auLn[a]] + (dx * lc.lat.x + dy * lc.lat.y + dz * lc.lat.z) / (d + 8) * .8, -1, 1);
    auRivalDrive(v, clamp(.1 + c.vel.length() * .0075 + c.gas * .15, 0, 1.2), Math.sqrt(auD[a] + 64), 340 / (340 + clamp(rad * 1.5, -150, 150)), pan, auWet(lc), 1, t, v.fresh ? .005 : .06);
    v.fresh = false;
  }

  // ambience: rain in the open, drone in the pipes, thunder a moment after each lightning flash
  if (!live) for (let l = 0; l < nL; l++) spMax = Math.max(spMax, auLc[l].vel.length());
  auTo(g.amb.rain, (1 - wetAvg) * (.09 + .05 * Math.min(1, spMax / 100)), t, .35); auTo(g.amb.drone, wetAvg * .35, t, .5);
  const fl = auFlash(); if (fl > auFl + .2 && t > g.thEnd) auThunder(g, t + .25 + Math.random() * .9, 1 - .65 * wetAvg); auFl = fl;

  // countdown ticks straight from the race clock
  const R = SD.race;
  if (live && R && R.phase === 'count') { const n = Math.ceil(R.t); if (n < auCnt && n >= 1 && n <= 3) SD.sfx('count'); auCnt = n; } else auCnt = 9;
}

/* ---- race cues and contact, from events ---- */
SD.on('go', () => SD.sfx('go'));
SD.on('lap', c => { const R = SD.race; if (c.human && R && !R.demo && c.lap > 1 && c.lap <= R.laps) SD.sfx('lap'); });
SD.on('finish', c => { if (c.human) SD.sfx('finish'); });
SD.on('bump', (a, b, sp) => SD.sfx('bump', clamp(sp * .05, .1, 1.2), a.pos));
SD.on('step', () => { // lip hits are zeroed by the frame loop before updateAudio runs, so catch them here
  if (!auG) return; const cs = SD.cars;
  for (let k = 0; k < cs.length && k < 4; k++) { const c = cs[k]; if (c.human && c.on && c.scrape > auScr[k] && track.A[c.i] < PI - .02 && Math.abs(c.th) > track.A[c.i] - .03) auScr[k] = c.scrape; }
});
SD.on('raceSetup', () => { auCnt = 9; auScr.fill(0); if (auG) for (let j = 0; j < 3; j++) { const v = auG.rv[j]; v.car = null; auTo(v.P.lvl, 0, ac.currentTime, .03); v.freeAt = ac.currentTime + .15; v.off = ac.currentTime + .4; } });

// test hook: build the same graph on any context, drive a voice, fire a recipe at a set time
SD.au = { get g() { return auG; }, build: auBuild, plug: auPlug, drive: auDrive, rival: auRivalDrive, thunder: auThunder, names: Object.keys(auFx), level: AU_LIVE,
  fire(g, name, v, t, pan, wet) { auShot(g, g.slot[g.fi++ % 8], auOwn.call(auFx, name) ? auFx[name] : auFx.blip, v, pan || 0, wet || 0, t); },
  stats: () => ({ errs: auErr, state: ac ? ac.state : 'none', master: auG ? auG.mW.v : -1, busy: auG ? auG.slot.filter(s => s.until > ac.currentTime).length : 0, players: auG ? auG.pl.filter(v => v.plug).length : 0, rivals: auG ? auG.rv.filter(v => v.plug).length : 0 }) };
