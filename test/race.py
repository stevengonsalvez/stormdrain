"""AI race report: full 8-car races through SD.simulate-style stepping in headless Chrome, one table per difficulty.
Usage: python3 test/race.py [outdir] [proxy=auto|decent|stub|none] [seeds=2] [laps=3] [track=0|1|..|torture] [items=1|0]   (run ./build.sh first)
items=0 switches every pickup off so the run measures driving alone. track 'torture' adds a synthetic circuit (narrow channel, 45 m hairpin, esses in closed pipe, sharp crest) to check the drivers are not tuned to one track.
proxy is who drives the one human car: auto = the AI pilot (car.auto), decent = lane holder that dumps boost when full,
stub = lane holder with no boost, slow = lane holder at 55 m/s (gets lapped: checks clean passing), none = 8 AI cars.
Columns: air s = seconds airborne, rst = resets by physics (flew off), rsp = SD.respawn calls, lips = lip scrapes, bumps = car contacts
(b6 = in the first 6 s), fire = shots, hit = times hit by a weapon, power = mean car.power, roof = seconds on the ceiling, pass/lost = places gained/lost (sampled every 2 s). Exits 1 on page error, NaN, or a car that never finishes."""
import sys, json, os, tempfile
from playwright.sync_api import sync_playwright
here = os.path.dirname(os.path.abspath(__file__))
out = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else tempfile.gettempdir()
proxy = sys.argv[2] if len(sys.argv) > 2 else 'auto'
seeds = int(sys.argv[3]) if len(sys.argv) > 3 else 2
laps = int(sys.argv[4]) if len(sys.argv) > 4 else 3
trk = sys.argv[5] if len(sys.argv) > 5 else '0'
trk = -1 if trk == 'torture' else int(trk)
items = (sys.argv[6] if len(sys.argv) > 6 else '1') != '0'
os.makedirs(out, exist_ok=True)
page = os.path.join(out, 'stormdrain-race.html')
open(page, 'w').write('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>' + open(os.path.join(here, '..', 'stormdrain.html')).read() + '</body></html>')
JS = r'''(o) => {
  const SD = window.__sd, W = window;
  let sd = o.seed * 7919 + 13; Math.random = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  if (!W.__hook) { W.__hook = { bumps: null, resp: null };
    SD.on('bump', (a, b) => { const h = W.__hook.bumps; if (h) { h[a.id]++; h[b.id]++; if (SD.race.time < 6) { W.__hook.b6[a.id]++; W.__hook.b6[b.id]++; } } });
    SD.on('drive', () => { const px = W.__proxy; if (!px) return; for (const c of SD.cars) if (c.human && !c.auto) { const inp = c.input;
      inp.steer = Math.max(-1, Math.min(1, (Math.max(-.5, Math.min(.5, (0 - c.th) * .5)) - c.psi) * 3)); inp.gas = px === 'slow' && c.vs > 55 ? 0 : 1; inp.brake = 0; inp.fire = false;
      if (px === 'decent') { if (c.boost > .95) c.__b = true; else if (c.boost < .05) c.__b = false; inp.boost = !!c.__b; } else inp.boost = false; } });
    SD.on('hit', v => { const h = W.__hook.hits; if (h && v) h[v.id]++; });
    const rs = SD.respawn; SD.respawn = c => { const h = W.__hook.resp; if (h) h[c.id]++; rs(c); }; }
  if (o.track < 0) { const PI = Math.PI; let ti = SD.trackDefs.findIndex(d => d.id === 'torture');
    if (ti < 0) { ti = SD.trackDefs.length; SD.trackDefs.push({ id: 'torture', name: 'TORTURE', pts: [[0, 0, 0, 14, 1, 'START', 'Open'], [200, 0, 0, 14, 1], [320, 0, 20, 10, .6, 'NARROWS', 'Narrow channel'], [420, 0, 90, 10, .6],
      [460, 0, 180, 13, 1.1, 'HAIRPIN', 'Tight'], [430, 0, 250, 13, 1.1], [360, 0, 250, 13, 1.1], [300, 4, 180, 11, PI, 'ESSES', 'Closed pipe'], [230, 8, 230, 10, PI], [160, 4, 170, 10, PI], [90, 0, 230, 11, PI],
      [0, 0, 260, 14, 1, 'HUMP', 'Crest'], [-80, 22, 250, 14, 1], [-160, 0, 230, 14, 1], [-240, -10, 150, 12, PI, 'DROP PIPE', 'Closed pipe'], [-260, -10, 60, 12, PI], [-200, -4, -20, 14, 1, 'RETURN', 'Open'], [-100, 0, -10, 14, 1]] }); }
    o.track = ti; }
  if (SD.cfg.track !== o.track && SD.trackDefs[o.track]) SD.loadTrack(o.track);
  SD.cfg.difficulty = o.diff; SD.cfg.laps = o.laps; const humans = o.proxy === 'none' ? 0 : 1;
  W.__proxy = o.proxy === 'decent' || o.proxy === 'stub' || o.proxy === 'slow' ? o.proxy : null;
  SD.setupRace(humans, 8 - humans, false); if (o.proxy === 'auto') SD.cars[0].auto = true;
  const tr = SD.track, cars = SD.cars, st = cars.map(c => ({ name: c.name, id: c.id, grid: c.place, laps: [], air: 0, resets: 0, lips: 0, atLip: false, pw: 0, n: 0, minV: 1e9, maxV: 0, roof: 0, passes: 0, lost: 0, place: c.place, fire: 0 }));
  const bumps = W.__hook.bumps = new Array(8).fill(0), resp = W.__hook.resp = new Array(8).fill(0), b6 = W.__hook.b6 = new Array(8).fill(0), hits = W.__hook.hits = new Array(8).fill(0);
  for (const c of cars) c.tele = false;
  let nan = false, lead = 0, leadName = '', t1 = 0, spreadAt = null; const R = SD.race, lapSeen = cars.map(() => 0);
  for (let k = 0; k < 120 * (60 * o.laps + 40); k++) {
    if (!o.items && SD.pickups) for (const q of SD.pickups) q.on = false;
    SD.stepAll(1 / 120);
    for (let j = 0; j < cars.length; j++) { const c = cars[j], s = st[j];
      if (!isFinite(c.pos.x + c.pos.y + c.pos.z + c.s + c.th + c.psi + c.total + c.input.steer)) nan = true;
      if (c.lap > lapSeen[j]) { if (lapSeen[j] > 0) s.laps.push(+c.last.toFixed(2)); lapSeen[j] = c.lap; }
      if (c.finished) continue;
      if (c.input.fire) s.fire++;
      if (!c.on) s.air++; if (c.tele) { s.resets++; c.tele = false; }
      const lip = c.on && tr.A[c.i] < Math.PI - .02 && Math.abs(c.th) >= tr.A[c.i] - 1e-3 && c.scrape > 0; if (lip && !s.atLip) s.lips++; s.atLip = lip; c.scrape = 0; c.impact = 0;
      if (R.phase !== 'count') { s.pw += c.power; s.n++; if (R.time > 6) { s.minV = Math.min(s.minV, c.vs); s.maxV = Math.max(s.maxV, c.vs); } if (Math.abs(c.th) > 2.3) s.roof++; }
      if (R.time > 8 && k % 240 === 0) { if (c.place < s.place) s.passes += s.place - c.place; else s.lost += c.place - s.place; s.place = c.place; } }
    if (R.phase !== 'count' && R.order[0].name !== leadName) { if (R.time > 8) lead++; leadName = R.order[0].name; }
    if (!spreadAt && R.order[0].finished) spreadAt = R.order.map(c => +(R.order[0].total - c.total).toFixed(0));
    if (cars.every(c => c.finished || (c.human && o.proxy === 'slow'))) break;
  }
  return { nan, time: +R.time.toFixed(1), len: +tr.len.toFixed(0), leadChanges: lead, gapsAtFlag: spreadAt, allDone: cars.every(c => c.finished || (c.human && o.proxy === 'slow')),
    rows: R.order.map(c => { const s = st[cars.indexOf(c)]; return { place: c.place, name: (c.human ? '*' : '') + s.name, grid: s.grid, fin: c.finished ? +c.finishT.toFixed(2) : null, laps: s.laps,
      air: +(s.air / 120).toFixed(2), resets: s.resets, respawns: resp[c.id], lips: s.lips, bumps: bumps[c.id], b6: b6[c.id], hits: hits[c.id], pw: +(s.pw / Math.max(1, s.n)).toFixed(3), minV: +s.minV.toFixed(0), maxV: +s.maxV.toFixed(0), roof: +(s.roof / 120).toFixed(1), passes: s.passes, lost: s.lost, fire: s.fire }; }) };
}'''
bad = False; summary = []
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', args=['--ignore-gpu-blocklist'])
    pg = b.new_page(viewport={'width': 640, 'height': 360}); logs = []
    pg.on('console', lambda m: logs.append(m.type + ': ' + m.text) if m.type in ('error', 'warning') else None); pg.on('pageerror', lambda e: logs.append('PAGEERROR: ' + str(e)))
    pg.goto('file://' + page); pg.wait_for_timeout(1500)
    for diff in (0, 1, 2):
        for seed in range(1, seeds + 1):
            r = pg.evaluate(JS, {'diff': diff, 'seed': seed, 'proxy': proxy, 'laps': laps, 'track': trk, 'items': items})
            fins = [x['fin'] for x in r['rows'] if x['fin']]
            print('\n== difficulty %d seed %d proxy %s: race %.1fs, track %dm, lead changes %d, spread first to last %.1fs, gaps at flag (m) %s' % (diff, seed, proxy, r['time'], r['len'], r['leadChanges'], (max(fins) - min(fins)) if fins else -1, r['gapsAtFlag']))
            print('%2s %-13s %4s %7s  %-22s %5s %4s %4s %4s %5s %3s %5s %7s %5s %4s %4s %4s %3s' % ('P', 'name', 'grid', 'finish', 'laps', 'air s', 'rst', 'rsp', 'lips', 'bumps', 'b6', 'power', 'v range', 'roof', 'pass', 'lost', 'fire', 'hit'))
            for x in r['rows']:
                print('%2d %-13s %4d %7s  %-22s %5.2f %4d %4d %4d %5d %3d %5.3f %3d-%3d %5.1f %4d %4d %4d %3d' % (x['place'], x['name'], x['grid'], x['fin'], ' '.join('%.2f' % l for l in x['laps']), x['air'], x['resets'], x['respawns'], x['lips'], x['bumps'], x['b6'], x['pw'], x['minV'], x['maxV'], x['roof'], x['passes'], x['lost'], x['fire'], x['hits']))
            if r['nan'] or not r['allDone']: bad = True; print('!! nan=%s allDone=%s' % (r['nan'], r['allDone']))
            ai = [x for x in r['rows'] if not x['name'].startswith('*')]; hu = [x for x in r['rows'] if x['name'].startswith('*')]
            fly = [l for x in ai for l in x['laps'][1:]]; summary.append((diff, seed, fly, [l for x in hu for l in x['laps'][1:]], hu[0]['place'] if hu else 0, r['rows'][0]['name'], (max(fins) - min(fins)) if fins else -1,
                sum(x['air'] for x in ai), sum(x['resets'] + x['respawns'] for x in ai), sum(x['lips'] for x in ai), sum(x['bumps'] for x in r['rows']) // 2, r['leadChanges'], sum(x['passes'] for x in r['rows']), sum(x['hits'] for x in hu), sum(x['hits'] for x in ai) / max(1, len(ai))))
    print('\n== summary (flying laps only, AI cars)')
    for d in (0, 1, 2):
        rows = [x for x in summary if x[0] == d]; fly = [l for x in rows for l in x[2]]; hl = [l for x in rows for l in x[3]]
        if fly: print('difficulty %d: AI lap mean %.2f best %.2f worst %.2f | human proxy lap mean %s, places %s | winners %s | spread %.1fs | per race: air %.2fs, resets+respawns %.1f, lip scrapes %.1f, contacts %.1f, lead changes %.1f, places gained %.1f, weapon hits on the human %.1f, per AI car %.1f' % (
            d, sum(fly) / len(fly), min(fly), max(fly), ('%.2f' % (sum(hl) / len(hl))) if hl else '-', [x[4] for x in rows], [x[5] for x in rows], sum(x[6] for x in rows) / len(rows),
            sum(x[7] for x in rows) / len(rows), sum(x[8] for x in rows) / len(rows), sum(x[9] for x in rows) / len(rows), sum(x[10] for x in rows) / len(rows), sum(x[11] for x in rows) / len(rows), sum(x[12] for x in rows) / len(rows), sum(x[13] for x in rows) / len(rows), sum(x[14] for x in rows) / len(rows)))
    fatal = pg.evaluate('()=>document.querySelector("#fatal").hidden ? "" : document.querySelector("#fatal").textContent')
    print('\nfatal:', fatal or 'none'); print('\n'.join(logs[:20]) or 'no console errors'); b.close()
    sys.exit(1 if (bad or fatal or any('PAGEERROR' in l for l in logs)) else 0)
