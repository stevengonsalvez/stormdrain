/* ================= audio (synth engine + wind, no music) ================= */
let ac = null, soundOn = true, eng = null;
function initAudio() {
  if (ac || !soundOn) return; const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  ac = new AC(); const master = ac.createGain(); master.gain.value = .3; master.connect(ac.destination);
  const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 3; const eg = ac.createGain(); eg.gain.value = .5; lp.connect(eg); eg.connect(master);
  const o1 = ac.createOscillator(), o2 = ac.createOscillator(); o1.type = 'sawtooth'; o2.type = 'square'; const g2 = ac.createGain(); g2.gain.value = .4; o1.connect(lp); o2.connect(g2); g2.connect(lp); o1.start(); o2.start();
  const nb = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const ns = ac.createBufferSource(); ns.buffer = nb; ns.loop = true; const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = .6; const wg = ac.createGain(); wg.gain.value = 0; ns.connect(bp); bp.connect(wg); wg.connect(master); ns.start();
  eng = { master, lp, o1, o2, bp, wg, nb };
}
function thump(str) { if (!eng || !soundOn) return; const s = ac.createBufferSource(); s.buffer = eng.nb; const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 160; const g = ac.createGain(), t = ac.currentTime; g.gain.setValueAtTime(clamp(str, 0, 1.5), t); g.gain.exponentialRampToValueAtTime(.001, t + .35); s.connect(f); f.connect(g); g.connect(eng.master); s.start(t, Math.random()); s.stop(t + .4); }
function setSound(on) { soundOn = on; const b = $('#b-sound'); b.textContent = on ? 'Sound on' : 'Sound off'; b.setAttribute('aria-pressed', on); if (eng) eng.master.gain.value = on ? .3 : 0; }
function updateAudio(live) {
  const car = SD.views[0] && SD.views[0].car; if (!eng || !car) return; const sp = car.vel.length(); const t = ac.currentTime, f = 48 + sp * 1.9 + (car.boosting ? 40 : 0) + car.gas * 14;
  eng.o1.frequency.setTargetAtTime(f, t, .06); eng.o2.frequency.setTargetAtTime(f * .503, t, .06); eng.lp.frequency.setTargetAtTime(300 + sp * 26 + car.gas * 500, t, .08);
  eng.bp.frequency.setTargetAtTime(500 + sp * 14, t, .1); eng.wg.gain.setTargetAtTime(live ? Math.min(.9, sp * sp / 9000) : 0, t, .1);
  eng.master.gain.setTargetAtTime(soundOn ? (live ? .3 : .08) : 0, t, .1);
}

SD.sfx = (name, gain) => thump(gain === undefined ? .5 : gain); // audio module contract: named one-shot, gain 0..1.5
