"""Alternate routes report: every spur of every track, driven by a scripted car and then raced by the AI, in headless Chrome.
Usage: python3 test/routes.py [outdir] [track=all|0|1|2] [seeds=2] [laps=3]   (run ./build.sh first)

Part 1, scripted and repeatable. One car, same start (160 m before the fork) and same speed for every run, timed to a line 140 m past the merge:
  main   stays on the main track, clear of the mouth
  good   takes the route: through the middle of the mouth, round the baffles, over the pads
  rim    clips the edge of the mouth
  block  takes the route and drives straight into its first baffle (routes with baffles)
  slow   arrives well under the speed the route needs (routes with a gap: it falls in and is put back at the fork)
Checked: good is faster than main, every failing run is slower than main, a car that merges has exactly the fork total plus the bypassed
span (so a route can not add or lose distance), lap = floor(total / lap length) + 1 throughout, a car put back at the fork has lost ground,
and with two cars side by side (one on the route, one on main) the gap in total equals the gap on the road once both are back on main.

Part 2, AI. Full races at each difficulty: how many times each route was taken, completed, failed (put back at the fork) and clipped.
Checked: everyone finishes on the right lap count, no NaN, no car is reset 3 times within 20 s (a loop at a fork), and the hard AI
takes routes at least as often as the easy one. Exits 1 on any failed check or page error."""
import sys, json, os, tempfile
from playwright.sync_api import sync_playwright
here = os.path.dirname(os.path.abspath(__file__))
out = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else tempfile.gettempdir()
trk = sys.argv[2] if len(sys.argv) > 2 else 'all'
seeds = int(sys.argv[3]) if len(sys.argv) > 3 else 2
laps = int(sys.argv[4]) if len(sys.argv) > 4 else 3
os.makedirs(out, exist_ok=True)
page = os.path.join(out, 'stormdrain-routes.html')
open(page, 'w').write('<!doctype html><html><head><meta charset="utf-8"></head><body>' + open(os.path.join(here, '..', 'stormdrain.html')).read() + '</body></html>')

SETUP = r'''() => { const SD = window.__sd, W = window, PI = Math.PI, wrap = a => ((a + PI) % (2 * PI) + 2 * PI) % (2 * PI) - PI, cl = (x, a, b) => Math.max(a, Math.min(b, x));
  W.__ev = { route: [], fail: [], hit: [] }; SD.on('route', (c, sp) => W.__ev.route.push([c.id, sp.k])); SD.on('routeFail', (c, sp) => W.__ev.fail.push([c.id, sp.k])); SD.on('routeHit', (c, sp) => W.__ev.hit.push([c.id, sp.k]));
  const aiDrive = SD.aiDrive;
  // one scripted run. modes: one per car. Returns one row per car.
  W.__run = (ti, k, modes) => {
    const t = SD.cfg.track === ti ? SD.track : SD.loadTrack(ti), sp = t.spurs[k], len = t.len, f = t.mk(), sg = sp.tha < 0 ? -1 : 1, R0 = t.at(sp.a, f).R, v0 = Math.max(78, sp.need + 8);
    SD.cfg.laps = 9; SD.setupRace(modes.length, 0); if (SD.traffic) { SD.traffic.set(0); SD.traffic.clear(); } /* the scripted runs time a bare road */ SD.simulate(4); W.__ev.route.length = W.__ev.fail.length = W.__ev.hit.length = 0;
    const s0 = sp.a - 160, endT = s0 + 160 + sp.span + 140, st = modes.map(() => ({ t: 0, forkT: null, mergeErr: null, lapBad: 0, tele: 0, air: 0, minV: 1e9, back: null, was: 0, far: 0 }));
    const aim = (c, mode) => { // the angle this car steers for
      if (c.br) { const q = t.spurs[c.br - 1]; let tgt = 0, best = 1e9;
        for (const b of q.blocks) { const d = b.u - c.bu; if (mode === 'block' && c.on && d > 0 && d < 40) { c.th = b.th; c.vl = 0; c.psi = 0; } // placed for the last metres, like the rim run: steering at speed is too slow to be sure of the hit
          if (d > -2 && d < 90 && d < best) { best = d; tgt = mode === 'block' ? b.th : wrap(b.th + (wrap(c.th - b.th) < 0 ? -1 : 1) * Math.min(PI, b.w + 4.5 / q.R[c.bi])); if (q.A[c.bi] < PI - .02) tgt = cl(tgt, -q.A[c.bi] + .1, q.A[c.bi] - .1); } }
        if (mode !== 'block') for (const b of q.pads) { const d = b.u - c.bu; if (d > -4 && d < 70 && d < best) { best = d; tgt = b.th; } }
        return tgt; }
      const g = ((sp.a - c.s) % len + len * 1.5) % len - len / 2; if (g < 0 || mode === 'main' && g < 2) return mode === 'main' && g > -sp.span ? c.__away : 0;
      if (mode === 'rim' && g < 2.5) { c.th = sp.tha - sg * (sp.ma + .7 / R0); c.vl = 0; c.psi = 0; } // the last metres are placed, so the clip is certain
      return mode === 'main' ? c.__away : mode === 'rim' ? sp.tha - sg * (sp.ma + .7 / R0) : sp.tha; };
    SD.aiDrive = (c, dt) => { const mode = modes[c.id], i = c.input, tgt = aim(c, mode), q = c.br ? t.spurs[c.br - 1] : t, R = c.br ? q.R[c.bi] : t.R[c.i];
      q.at(c.br ? c.bu : c.s, f); const kL = f.k.dot(f.n) * Math.sin(c.th) + f.k.dot(f.b) * Math.cos(c.th); // feed the bend forward: steering is grip limited, a plain heading loop runs wide
      i.steer = c.on ? cl(((cl(wrap(tgt - c.th) * R / 30, -.5, .5) - c.psi) * 4 + c.vs * kL * .5) / SD.steerRate(Math.abs(c.vs)), -1, 1) : 0; i.gas = mode === 'slow' && c.__cap && c.vs > c.__v ? 0 : 1; i.brake = 0; i.boost = false; i.fire = false; };
    modes.forEach((mode, j) => { const c = SD.cars[j]; c.auto = true; c.__cap = true; c.__away = cl(sp.tha - sg * (sp.ma + (5 + 4 * j) / R0), -t.at(s0, f).A + .12, t.at(s0, f).A - .12); c.__v = mode === 'slow' ? sp.need * .55 : v0;
      c.br = c.rk = 0; c.s = ((s0 % len) + len) % len; c.th = mode === 'main' ? c.__away : mode === 'rim' ? sp.tha - sg * (sp.ma + .7 / R0) : sp.tha; c.psi = 0; c.vs = c.__v; c.vl = 0; c.on = true; c.total = s0; c.lap = Math.floor(s0 / len) + 1; c.tele = false; c.boost = 1; c.surge = 0; c.item = null; });
    let k2 = 0;
    for (; k2 < 120 * 40; k2++) { if (SD.pickups) for (const q of SD.pickups) q.on = false; SD.stepAll(1 / 120); let all = true;
      modes.forEach((mode, j) => { const c = SD.cars[j], s = st[j]; if (c.rk && !s.was) s.forkT = c.rkT; if (s.was && !c.rk) c.__cap = false; // the slow car holds its speed until the route has thrown it out or let it through
        if (c.tele) { c.tele = false; s.tele++; if (s.was) s.back = +(c.total - s.forkT).toFixed(1); } else if (s.was && !c.rk && c.on && s.mergeErr === null) s.mergeErr = +(c.total - (s.forkT + sp.span) - ((c.s - sp.b) % len + len * 1.5) % len + len / 2).toFixed(2);
        if (c.br) s.far = Math.max(s.far, c.bu); s.was = c.rk; if (c.lap !== Math.floor(c.total / len) + 1 && c.total >= 0) s.lapBad++; if (!c.on) s.air++; if (!s.t) s.minV = Math.min(s.minV, c.vs);
        if (!s.t && c.total >= endT) s.t = (k2 + 1) / 120; if (!s.t) all = false; });
      if (all) break; }
    SD.aiDrive = aiDrive; const A = SD.cars[0], B = SD.cars[1];
    return { rows: modes.map((mode, j) => ({ mode, t: +st[j].t.toFixed(2), took: W.__ev.route.filter(e => e[0] === j && e[1] === k).length, hits: W.__ev.hit.filter(e => e[0] === j).length, fails: W.__ev.fail.filter(e => e[0] === j).length,
        tele: st[j].tele, mergeErr: st[j].mergeErr, back: st[j].back, lapBad: st[j].lapBad, far: +(st[j].far / sp.L).toFixed(2), air: +(st[j].air / 120).toFixed(2), minV: Math.round(st[j].minV) })),
      pair: B ? { dTotal: +(A.total - B.total).toFixed(2), dRoad: +(((A.s - B.s) % len + len * 1.5) % len - len / 2).toFixed(2), on: A.on && B.on && !A.br && !B.br, placeOK: (A.total > B.total) === (A.place < B.place) } : null };
  };
  W.__info = ti => { const t = SD.loadTrack(ti); return { name: t.def.name, len: t.len, spurs: t.spurs.map(sp => ({ name: sp.name, kind: sp.kind, a: sp.a, b: sp.b, L: +sp.L.toFixed(0), span: +sp.span.toFixed(0), need: sp.need, blocks: sp.blocks.length, pads: sp.pads.length, gaps: (sp.def.gaps || []).length, open: sp.open })) }; };
  // one AI race
  W.__race = (ti, d, seed, laps) => { let sd = seed * 7919 + 13; const rnd = Math.random; Math.random = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
    if (SD.cfg.track !== ti) SD.loadTrack(ti); SD.cfg.difficulty = d; SD.cfg.laps = laps; if (SD.traffic && SD.track.def.traffic) SD.traffic.set(SD.track.def.traffic.n); SD.setupRace(0, 8, false); W.__ev.route.length = W.__ev.fail.length = W.__ev.hit.length = 0;
    const t = SD.track, ns = t.spurs.length, z = () => new Array(ns).fill(0), done = z(), inR = SD.cars.map(() => -1), rs = SD.cars.map(() => []); let nan = false, loop = 0, lapBad = 0, resets = 0;
    for (const c of SD.cars) c.tele = false;
    for (let k = 0; k < 120 * (70 * laps + 40); k++) { SD.stepAll(1 / 120);
      SD.cars.forEach((c, j) => { if (!isFinite(c.pos.x + c.pos.y + c.pos.z + c.s + c.th + c.psi + c.total)) nan = true; if (c.rk) inR[j] = c.rk - 1; else if (inR[j] >= 0) { if (!c.tele) done[inR[j]]++; inR[j] = -1; }
        if (c.tele) { c.tele = false; if (SD.race.time > 1 && !c.finished) { resets++; const r = rs[j]; r.push(SD.race.time); if (r.length >= 3 && r[r.length - 1] - r[r.length - 3] < 20) loop++; } }
        if (!c.finished && SD.race.phase !== 'count' && c.total >= 0 && c.lap !== Math.floor(c.total / t.len) + 1) lapBad++; });
      if (SD.cars.every(c => c.finished)) break; }
    Math.random = rnd; const took = z(), fail = z(), hit = z(); for (const e of W.__ev.route) took[e[1]]++; for (const e of W.__ev.fail) fail[e[1]]++; for (const e of W.__ev.hit) hit[e[1]]++;
    const ord = SD.race.order;
    return { d, seed, time: +SD.race.time.toFixed(1), fin: SD.cars.filter(c => c.finished).length, laps: SD.cars.map(c => c.lap), nan, loop, lapBad, resets, took, done, fail, hit, best: +Math.min(...SD.cars.map(c => c.best || 999)).toFixed(2),
      orderOK: ord.every((c, i) => c.place === i + 1 && (!i || ord[i - 1].finishT <= c.finishT)) }; };
  return SD.trackDefs.length; }'''

bad = []
def check(ok, msg):
    if not ok: bad.append(msg); print('   !! ' + msg)
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', args=['--ignore-gpu-blocklist'])
    pg = b.new_page(viewport={'width': 640, 'height': 360}); logs = []
    pg.on('console', lambda m: logs.append(m.type + ': ' + m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: logs.append('PAGEERROR: ' + str(e)))
    pg.goto('file://' + page); pg.wait_for_timeout(1500); nt = pg.evaluate(SETUP)
    tracks = range(nt) if trk == 'all' else [int(trk)]
    for ti in tracks:
        info = pg.evaluate('ti => window.__info(ti)', ti)
        print('\n==== %s (%d m): %d routes' % (info['name'], info['len'], len(info['spurs'])))
        check(len(info['spurs']) >= 2, '%s has fewer than 2 routes' % info['name'])
        print('%-16s %-5s %5s %5s %5s | %-5s %6s %6s %5s %4s %5s %5s %8s %6s' % ('route', 'kind', 'fork', 'merge', 'len', 'run', 'time s', 'vs main', 'took', 'hits', 'fails', 'air s', 'mergeErr', 'back m'))
        for k, sp in enumerate(info['spurs']):
            modes = ['main', 'good', 'rim'] + (['block'] if sp['blocks'] else []) + (['slow'] if sp['gaps'] or sp['open'] else [])
            rows = [pg.evaluate('([ti, k, m]) => window.__run(ti, k, [m]).rows[0]', [ti, k, m]) for m in modes]; base = rows[0]['t']
            for r in rows:
                print('%-16s %-5s %5d %5d %5d | %-5s %6.2f %+6.2f %5d %4d %5d %5.2f %8s %6s' % (sp['name'], sp['kind'], sp['a'], sp['b'], sp['L'], r['mode'], r['t'], r['t'] - base, r['took'], r['hits'], r['fails'], r['air'], r['mergeErr'], r['back']))
                nm = '%s / %s %s' % (info['name'], sp['name'], r['mode'])
                check(r['t'] > 0, nm + ': never reached the line'); check(r['lapBad'] == 0, nm + ': lap out of step with total')
                if r['mode'] == 'main': check(r['took'] == 0 and r['tele'] == 0, nm + ': main run left the main track')
                elif r['mode'] == 'good':
                    check(r['took'] == 1 and r['fails'] == 0 and r['tele'] == 0 and r['far'] > .9, nm + ': did not complete the route (reached %d%% of it)' % (r['far'] * 100)); check(r['t'] < base - .2, nm + ': no gain over main (%.2f s)' % (r['t'] - base))
                    check(r['mergeErr'] is not None and abs(r['mergeErr']) < 1.5, nm + ': total at the merge is off by %s m' % r['mergeErr'])
                else:
                    check(r['t'] > base + .15, nm + ': a failed run is not slower than main (%.2f s)' % (r['t'] - base))
                    if r['mode'] == 'slow': check(r['fails'] >= 1 and r['back'] is not None and r['back'] <= -19, nm + ': not put back behind the fork')
            pr = pg.evaluate('([ti, k]) => window.__run(ti, k, ["good", "main"]).pair', [ti, k])
            print('%-16s two cars, route against main: gap in total %+.2f m, gap on the road %+.2f m, places agree: %s' % (sp['name'], pr['dTotal'], pr['dRoad'], pr['placeOK']))
            check(pr['on'] and abs(pr['dTotal'] - pr['dRoad']) < 2 and pr['placeOK'], '%s / %s: total and road position disagree after the merge' % (info['name'], sp['name']))
        print('\n%-4s %-4s %6s %4s %6s %5s | %s' % ('diff', 'seed', 'race s', 'fin', 'resets', 'best', 'per route: taken / completed / failed / clipped'))
        tk = {0: 0, 1: 0, 2: 0}; dn = {0: 0, 1: 0, 2: 0}
        for d in (0, 1, 2):
            for seed in range(1, seeds + 1):
                r = pg.evaluate('([ti, d, seed, laps]) => window.__race(ti, d, seed, laps)', [ti, d, seed, laps]); tk[d] += sum(r['took']); dn[d] += sum(r['done'])
                print('%-4d %-4d %6.1f %4d %6d %5.2f | %s' % (d, seed, r['time'], r['fin'], r['resets'], r['best'], '   '.join('%s %d/%d/%d/%d' % (info['spurs'][k]['name'], r['took'][k], r['done'][k], r['fail'][k], r['hit'][k]) for k in range(len(info['spurs'])))))
                nm = '%s difficulty %d seed %d' % (info['name'], d, seed)
                check(r['fin'] == 8 and not r['nan'], nm + ': %d of 8 finished, nan=%s' % (r['fin'], r['nan'])); check(all(l == laps + 1 for l in r['laps']), nm + ': lap counts %s' % r['laps'])
                check(r['loop'] == 0, nm + ': a car was reset 3 times within 20 s'); check(r['lapBad'] == 0, nm + ': lap out of step with total'); check(r['orderOK'], nm + ': places out of order')
        print('routes taken, easy / medium / hard: %d / %d / %d   completed: %d / %d / %d' % (tk[0], tk[1], tk[2], dn[0], dn[1], dn[2]))
        check(tk[2] >= tk[0] and tk[2] > 0, '%s: the hard AI does not take routes more than the easy one' % info['name'])
    fatal = pg.evaluate('()=>document.querySelector("#fatal").hidden ? "" : document.querySelector("#fatal").textContent')
    print('\nfatal:', fatal or 'none'); print('\n'.join(logs[:20]) or 'no console errors'); b.close()
    print('\n%d failed checks' % len(bad)); [print(' - ' + m) for m in bad]
    sys.exit(1 if (bad or fatal or any('PAGEERROR' in l for l in logs)) else 0)
