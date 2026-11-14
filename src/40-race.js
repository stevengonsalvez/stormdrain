/* ================= race: car pool, grid, countdown, laps, places ================= */
const SCHEMES = [ // a = running-side glow (right way up), b = glow when inverted, css = HUD colour
  { a: [.3, 2.6, 2.8], b: [3.2, 1.5, .25], css: '#35e0e6', num: '09' }, { a: [3, .45, 2.2], b: [1.4, 3, .3], css: '#ff5fd0', num: '27' },
  { a: [1.4, 3, .3], b: [1.7, .8, 3.2], css: '#9dff4a', num: '41' }, { a: [3.2, .5, .3], b: [2.4, 2.6, 2.6], css: '#ff5a40', num: '13' },
  { a: [3, 2.3, .2], b: [.4, 1, 3.2], css: '#ffd23c', num: '66' }, { a: [1.7, .8, 3.2], b: [3, 2.3, .2], css: '#a97bff', num: '08' },
  { a: [2.4, 2.6, 2.6], b: [3.2, .5, .3], css: '#e6f2f4', num: '52' }, { a: [.4, 1, 3.2], b: [3, .45, 2.2], css: '#5c8dff', num: '30' }];
const AI_NAMES = ['GUTTERSNIPE', 'SLUICE QUEEN', 'BACKFLOW', 'MR RUNOFF', 'DELUGE', 'SUMP LORD', 'WET SIGNAL', 'OVERSPILL'];
const playerLights = [0, 1, 2, 3].map(() => { const l = new T3.PointLight(0xc8f4ff, 0, 80, 2); scene.add(l); return l; });
function ensurePool() { while (SD.pool.length < 8) { const id = SD.pool.length, c = newCar(id), m = buildCar(SCHEMES[id]); c.mesh = m.g; c.fx = m.fx; c.scheme = SCHEMES[id]; SD.pool.push(c); } }

// humans always take pool slots 0..humans-1 (so SD.cars[k] is player k) and start at the back of the grid
SD.setupRace = (humans, ai, demo) => {
  ensurePool(); const n = Math.min(8, humans + ai); SD.cars.length = 0; for (const l of playerLights) l.intensity = 0;
  SD.pool.forEach((c, k) => {
    c.active = k < n; c.mesh.visible = c.fx.trail.visible = c.active; if (!c.active) return;
    const slot = k < humans ? n - humans + k : k - humans, back = 10 + slot * 7;
    c.human = k < humans; c.player = c.human ? k : -1; c.auto = false; c.name = c.human ? 'P' + (k + 1) : AI_NAMES[k - humans]; c.light = c.human ? playerLights[k] : null;
    c.lane = (slot % 2 ? 1 : -1) * Math.min(.24, 3.9 / track.R[0]); /* about 3.9 m off centre, also on wide flat sections */ place(c, track.len - back, demo ? 60 : 0, c.lane); c.total = demo ? 0 : -back;
    c.lap = demo ? 1 : 0; c.lapT = 0; c.last = 0; c.best = 0; c.place = slot + 1; c.finished = false; c.finishT = 0; c.item = null;
    c.boost = 1; c.surge = 0; c.drag = 0; c.power = c.human ? 1 : .93 + (7 - slot) * .012; c.steer = 0; Object.assign(c.input, { steer: 0, gas: 0, brake: 0, boost: false, fire: false });
    SD.cars.push(c);
  });
  SD.race = { phase: demo ? 'go' : 'count', t: 3.3, time: 0, laps: SD.cfg.laps, order: SD.cars.slice(), demo: !!demo, done: false };
  SD.locked = !demo; SD.emit('raceSetup', SD.race);
};
function raceStep(dt) {
  const R = SD.race; if (!R) return;
  if (R.phase === 'count') { R.t -= dt; if (R.t <= 0) { R.phase = 'go'; SD.locked = false; for (const c of SD.cars) c.lapT = 0; SD.emit('go'); } return; }
  R.time += dt / PACE; // the race clock counts real seconds
  for (const c of SD.cars) {
    if (c.finished) continue; const lap = Math.floor(c.total / track.len) + 1; if (lap <= c.lap) continue;
    if (c.lap > 0) { c.last = c.lapT; if (!c.best || c.last < c.best) c.best = c.last; }
    c.lapT = 0; c.lap = lap; SD.emit('lap', c);
    if (!R.demo && lap > R.laps) { c.finished = true; c.auto = true; c.finishT = R.time; SD.emit('finish', c);
      if (!R.done && SD.cars.every(x => !x.human || x.finished)) { R.done = true; R.phase = 'done'; SD.emit('raceEnd', R); } }
  }
  R.order.sort((a, b) => a.finished && b.finished ? a.finishT - b.finishT : a.finished ? -1 : b.finished ? 1 : b.total - a.total); R.order.forEach((c, i) => { c.place = i + 1; });
}
