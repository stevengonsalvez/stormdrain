"""Destructible street furniture on LONDON SW1 (track index 3) of a built page: scaffolding, sign and roadworks gantries, bus shelters,
call boxes. Photographs each kind standing, falling and fallen, then checks that only street furniture can fall, that every piece of it
stands off the carriageway and out of the no-go zones, that each falls to a blast on the road beside it, that debris becomes hazards and
clears, that a lane stays open, and that a driver gets warning of the scripted collapse.
Usage: python3 test/destruct_london.py BUILT_HTML ABS_OUTDIR [all|shots|checks]. Exits 1 on a failed check, page error or NaN."""
import sys, json, os
from playwright.sync_api import sync_playwright
html = os.path.abspath(sys.argv[1]); out = os.path.abspath(sys.argv[2]); mode = sys.argv[3] if len(sys.argv) > 3 else 'all'
os.makedirs(out, exist_ok=True); page = os.path.join(out, 'stormdrain-london-page.html')
open(page, 'w').write('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>' + open(html).read() + '</body></html>')
STREET = ['scaffold', 'gantry', 'roadworks', 'shelter', 'phonebox']
SETUP = '''() => { const SD = window.__sd; SD.loadTrack(3); const T = SD.track; window.__cam = null;
  SD.on('view', v => { const c = window.__cam; if (!c) return; v.cam.position.copy(c.pos); v.cam.up.set(0, 1, 0); v.cam.lookAt(c.look); v.cam.fov = c.fov || 62; v.cam.updateProjectionMatrix(); });
  const f = T.mk(), pt = (s, up, side) => { T.at(s, f); return f.p.clone().addScaledVector(f.n, up).addScaledVector(f.b, side); };
  // camera on the road `back` metres before target k, `up` above it and `side` right of the centre line, looking at the structure
  window.__look = (k, back, up, side, fov) => { const S = SD.targets[k].ds, look = S.probes[1].clone(); look.y = Math.min(look.y, 9); window.__cam = { pos: pt(S.s - back, up, side || 0), look, fov };
    const c = SD.cars[0]; c.s = ((S.s - back - 60) % T.len + T.len) % T.len; c.th = 0; c.vs = 0; c.vl = 0; c.psi = 0; c.on = true; c.br = 0; SD.simulate(.05); };
  window.__nan = () => { for (const c of SD.cars) if (!isFinite(c.pos.x + c.pos.y + c.pos.z + c.s + c.th + c.psi + c.total + c.vel.x + c.vel.y + c.vel.z)) return true; return false; };
  window.__mine = () => SD.hazards.filter(h => h.kind === 'debris');
  window.__boom = (k, r) => { const S = SD.targets[k].ds, i = S.i; SD.emit('explosion', T.P[i].clone().addScaledVector(T.N[i], 1), r || 8, null); }; // a seeker-sized blast on the crown of the road beside it
  window.__fresh = () => { SD.setupRace(1, 7); SD.simulate(3.6); for (const c of SD.cars) { c.vs = 0; c.input.gas = 0; } SD.locked = true; }; // a race with the field held on the grid, so nothing but the test sets anything off
}'''
fails = []
def check(name, ok, info=''):
    print(('PASS ' if ok else 'FAIL ') + name + (' ' + str(info) if info != '' else ''))
    if not ok: fails.append(name)

with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', args=['--ignore-gpu-blocklist'])
    pg = b.new_page(viewport={'width': 1280, 'height': 720}); logs = []
    pg.on('console', lambda m: logs.append(m.type + ': ' + m.text) if m.type in ('error', 'warning') else None); pg.on('pageerror', lambda e: logs.append('PAGEERROR: ' + str(e)))
    shot = lambda name: pg.screenshot(path=os.path.join(out, name + '.png'))
    pg.goto('file://' + page); pg.wait_for_timeout(2000)
    if pg.evaluate('() => !window.__sd.trackDefs[3] || window.__sd.trackDefs[3].world !== "london"'): print('track 3 is not London'); sys.exit(1)
    pg.evaluate(SETUP); pg.click('#b-drive'); pg.wait_for_timeout(400); pg.evaluate('() => window.__fresh()')
    lst = pg.evaluate('''() => { const SD = window.__sd, T = SD.track; return { name: T.def.name, len: Math.round(T.len), isle: T.lnIsle ? T.lnIsle.s : null, spurs: T.spurs.map(s => [s.a, s.b]), def: (T.def.landmarks || []).map(l => l.kind), mirror: T.def.dsMirror,
      t: SD.targets.map((t, k) => ({ k, kind: t.kind, type: t.ds.type, s: Math.round(t.ds.s), side: t.ds.side, top: +t.ds.top.toFixed(1), show: t.ds.show, bodies: t.ds.bodies.length })) }; }''')
    T = lst['t']; print(json.dumps(lst)); first = {}
    for e in T: first.setdefault(e['kind'], e['k'])
    count = lambda kind: sum(1 for e in T if e['kind'] == kind)
    print('standing:', ', '.join('%s x%d' % (k, count(k)) for k in STREET if count(k)))
    check('structures present', len(T) >= 1, len(T)); check('only street furniture can fall', all(e['kind'] in STREET for e in T), sorted(set(e['kind'] for e in T)))
    check('no landmark came out as the plain tower', all(e['type'] != 'generic' for e in T)); check('scaffolding present', count('scaffold') >= 1, count('scaffold'))
    for kind in ('gantry', 'roadworks', 'shelter', 'phonebox'):
        if kind in lst['def']: check(kind + ' listed by the def is built', count(kind) >= 1, count(kind))
        else: print('SKIP ' + kind + ': the London def lists none')
    check('exactly one showpiece', sum(1 for e in T if e['show']) == 1)

    if mode in ('all', 'shots'):
        views = {'scaffold': (42, 8, -9), 'gantry': (75, 4, 0), 'roadworks': (75, 4, 0), 'shelter': (15, 3, 0), 'phonebox': (13, 3, 0)}
        for kind, k in first.items():
            back, up, side = views[kind]; sd = side - 8 * T[k]['side'] if kind in ('shelter', 'phonebox') else side * (T[k]['side'] or 1)
            pg.evaluate('() => window.__fresh()'); pg.evaluate('a => window.__look(a[0], a[1], a[2], a[3])', [k, back, up, sd]); pg.wait_for_timeout(900); shot('london-%s-standing' % kind)
            for i, ms in enumerate((900, 2200, 3600)):  # real time: the game runs at 0.6 of the simulated clock
                pg.evaluate('() => window.__fresh()'); pg.evaluate('a => window.__look(a[0], a[1], a[2], a[3])', [k, back, up, sd]); pg.wait_for_timeout(400); pg.evaluate('k => window.__boom(k)', k); pg.wait_for_timeout(ms); shot('london-%s-fall-%d' % (kind, i))
            pg.wait_for_timeout(5000); shot('london-%s-fallen' % kind)
            if kind in ('scaffold', 'gantry', 'roadworks'): pg.evaluate('a => window.__look(a[0], 32, 5, a[1])', [k, 0]); pg.wait_for_timeout(500); shot('london-%s-fallen-road' % kind)
        k = next(e['k'] for e in T if e['show'])  # the driver's view of the scripted collapse: 230 m out, flat out
        for i, ms in enumerate((300, 1700, 3100, 4300)):
            pg.evaluate('() => { window.__fresh(); window.__cam = null; }'); pg.evaluate('k => { const SD = window.__sd, S = SD.targets[k].ds, c = SD.cars[0]; SD.locked = false; c.auto = true; c.s = S.s - 240; c.th = 0; c.vs = 90; c.psi = 0; SD.simulate(.02); }', k); pg.wait_for_timeout(500)
            pg.evaluate('k => window.__sd.dsCollapse(window.__sd.targets[k])', k); pg.wait_for_timeout(ms); shot('london-driver-%d' % i)
        pg.evaluate('() => { window.__cam = null; }')

    if mode in ('all', 'checks'):
        r = pg.evaluate('''() => { const SD = window.__sd, T = SD.track, D = T.dsSet, o = { zone: [], road: [], per: [], mir: 0 }, len = T.len, gap = (a, b) => Math.abs(((a - b + len / 2) % len + len) % len - len / 2);
          window.__fresh();
          // no-go zones, by where each structure stands
          for (const t of SD.targets) { const s = t.ds.s, bad = []; if (s < 100 || s > len - 70) bad.push('grid'); if (T.lnIsle && gap(s, T.lnIsle.s) < 60) bad.push('cenotaph'); if (s > 3075 - 30 && s < 3358 + 30) bad.push('underpass');
            for (const sp of T.spurs) { if (gap(s, sp.a) < 60) bad.push('fork ' + sp.name); if (gap(s, sp.b) < 60) bad.push('merge ' + sp.name); } if (T.A[t.ds.i] > .5) bad.push('walled'); if (bad.length) o.zone.push([t.kind, Math.round(s), bad]); }
          // nothing standing on the carriageway: every drawn part is either outside the kerbs or at least 9 m above the road
          const m4 = new THREE.Matrix4(), v = new THREE.Vector3(), L = {}; let low = 99, parts = 0;
          for (const S of D.structs) for (const b of S.bodies) for (const p of b.parts) { if (p.mi >= 0) o.mir++; D.mesh[p.kind].getMatrixAt(p.idx, m4); v.setFromMatrixPosition(m4); const q = T.locate(v, S.i, L), f = q.f, h = f.R - q.r; parts++;
            if (Math.abs(q.th) < f.A - .4 / f.R) { low = Math.min(low, h); if (h < 9) o.road.push([S.type, Math.round(S.s), +(q.th * f.R).toFixed(1), +h.toFixed(1)]); } }
          o.parts = parts; o.lowest = +low.toFixed(1); o.road = o.road.slice(0, 6);
          // each falls to a blast on the road beside it, alone, and leaves debris that is published and later gone
          for (let k = 0; k < SD.targets.length; k++) { window.__fresh(); window.__boom(k); const t = SD.targets[k], dead = !t.alive, others = SD.targets.filter((x, j) => j !== k && !x.alive).length; let peak = 0, big = 0, first = -1;
            for (let i = 0; i < 80; i++) { SD.simulate(.1); const hz = window.__mine(); if (hz.length && first < 0) first = (i + 1) / 10; if (hz.length > peak) { peak = hz.length; big = hz.filter(h => h.big).length; } }
            const hz = window.__mine(), ok = hz.every(h => isFinite(h.s + h.th + h.r) && h.pos && h.r > 0 && Math.abs(h.th) <= T.A[t.ds.i] && gap(h.s, t.ds.s) < 80);
            // widest free strip across the road at any big block
            let lane = 99; const R = T.R[t.ds.i], A = T.A[t.ds.i], bigs = hz.filter(h => h.big);
            for (const h of bigs) { const iv = bigs.filter(g => gap(g.s, h.s) < 12).map(g => [g.th - g.r / R, g.th + g.r / R]).sort((a, c) => a[0] - c[0]); let x = -A, best = 0; for (const [l, hi] of iv) { best = Math.max(best, l - x); x = Math.max(x, hi); } best = Math.max(best, A - x); lane = Math.min(lane, best * R); }
            const far = bigs.length ? Math.min(...bigs.map(h => (A + t.ds.side * h.th) * R - h.r)) : 99; // free road between the far kerb and the nearest big piece (side structures)
            const near = SD.targets.filter((x, j) => j !== k && gap(x.ds.s, t.ds.s) < 35).length;
            SD.simulate(34); o.per.push({ kind: t.kind, s: Math.round(t.ds.s), dead, others, near, peak, big, first, ok, lane: +lane.toFixed(1), far: +far.toFixed(1), left: window.__mine().length }); }
          // the scripted collapse: how much warning the leader gets
          window.__fresh(); SD.locked = false; const show = SD.targets.find(t => t.ds.show), S = show.ds, c = SD.cars[0]; const base = (SD.race.laps - 1) * len + S.s - 400, wrap = v => ((v % len) + len) % len, sgap = () => ((S.s - c.s + len / 2) % len + len) % len - len / 2;
          SD.cars.forEach((x, j) => { x.auto = true; x.total = base - (j ? 300 + 25 * j : 0); x.s = wrap(x.total); x.lap = Math.floor(x.total / len) + 1; x.vs = j ? 60 : 92; x.th = j ? x.lane : 0; x.psi = 0; x.on = true; x.br = 0; }); // the field 400 m short of it on (or about to start) the last lap, the test car leading
          SD.simulate(.05); let t0 = -1, g0 = 0, v0 = 0, tHaz = -1, tPass = -1, hit = false, t = 0;
          let tAt = -1; for (let i = 0; i < 400 && tPass < 0; i++) { SD.simulate(.05); t += .05; const g = sgap(); if (t0 < 0 && !show.alive) { t0 = t; g0 = g; v0 = c.vs; o.lead = SD.race.order[0] === c; }
            if (t0 >= 0 && tHaz < 0 && window.__mine().length) tHaz = t - t0; if (t0 >= 0 && !c.on) hit = true; if (t0 >= 0 && tAt < 0 && g < 0) tAt = t - t0; if (t0 >= 0 && g < -40) tPass = t - t0; }
          // warn: simulated seconds between the first movement and the leader arriving. sideways: metres the car can move across the road in that time at SD.steerRate (lateral grip 40 m/s2, turn in then straighten: 10 t2)
          o.script = { fell: t0 >= 0, wasLeader: !!o.lead, gap: Math.round(g0), speed: Math.round(v0), warn: +tAt.toFixed(2), warnRealSeconds: +(tAt / .6).toFixed(1), firstHazard: +tHaz.toFixed(2), leaderLaunched: hit, sideways: Math.round(10 * tAt * tAt) };
          // a race through everything: every structure blown at the start, then at the end, and reset
          SD.setupRace(1, 7); SD.simulate(3.6); for (const x of SD.cars) x.auto = true; SD.targets.forEach((x, k) => window.__boom(k)); let nan = false; for (let i = 0; i < 500 && !SD.race.done; i++) { SD.simulate(1); if (window.__nan()) nan = true; }
          o.race = { done: SD.race.done, time: +SD.race.time.toFixed(1), nan, finished: SD.cars.filter(x => x.finished).length };
          SD.setupRace(1, 7); o.restored = SD.targets.every(x => x.alive && x.ds.st === 0) && window.__mine().length === 0;
          const n = SD.targets.length; SD.loadTrack(0); const other = SD.targets.length; SD.loadTrack(3); SD.setupRace(1, 7); o.reload = SD.targets.length === n && SD.targets.every(x => x.alive) && window.__mine().length === 0 && other > 0; return o; }''')
        print(json.dumps(r))
        check('none in a no-go zone (grid, Cenotaph, underpass, route forks and merges)', not r['zone'], r['zone'])
        check('nothing stands on the carriageway (lowest part over the road, m)', not r['road'], r['road'] or r['lowest'])
        if lst['mirror'] is not None: check('pieces are mirrored in the wet road', r['mir'] > 0, r['mir'])
        else: print('SKIP mirror copies: the London def has no dsMirror')
        per = r['per']
        check('every structure falls to a blast on the road beside it', all(e['dead'] for e in per), [(e['kind'], e['s']) for e in per if not e['dead']])
        check('a blast drops only the structure beside it', all(e['others'] <= e['near'] for e in per), [(e['kind'], e['s'], e['others']) for e in per if e['others'] > e['near']])
        check('structures stand at least 35 m apart along the road', all(e['near'] == 0 for e in per), [(e['kind'], e['s']) for e in per if e['near']])
        check('debris hazards appear, on the road beside the structure', all(e['peak'] > 0 and e['ok'] for e in per), [(e['kind'], e['s'], e['peak']) for e in per if not (e['peak'] > 0 and e['ok'])])
        check('scaffolding and gantries leave big pieces', all(e['big'] > 0 for e in per if e['kind'] in ('scaffold', 'gantry', 'roadworks')), [(e['kind'], e['s'], e['big']) for e in per if e['kind'] in ('scaffold', 'gantry', 'roadworks')])
        check('shelters and call boxes leave only small pieces', all(e['big'] == 0 for e in per if e['kind'] in ('shelter', 'phonebox')), [(e['kind'], e['s'], e['big']) for e in per if e['kind'] in ('shelter', 'phonebox') and e['big']])
        check('a lane at least 7 m wide stays open', all(e['lane'] >= 7 for e in per), min(e['lane'] for e in per))
        check('fallen scaffolding leaves the far side of the road clear (m)', all(e['far'] >= 7 for e in per if e['kind'] == 'scaffold'), [e['far'] for e in per if e['kind'] == 'scaffold'])
        check('debris clears', all(e['left'] == 0 for e in per), [(e['kind'], e['s'], e['left']) for e in per if e['left']])
        sc = r['script']
        check('scripted collapse fires on the final lap, for the leader', sc['fell'] and sc['wasLeader']); check('leader gets at least 2 simulated seconds of warning', sc['warn'] >= 2, sc)
        check('race through all of it finishes, no NaN', r['race']['done'] and not r['race']['nan'], r['race'])
        check('setupRace restores every structure', r['restored']); check('track switch and back restores', r['reload'])
        print('per structure: ' + '; '.join('%s@%d %d pieces (%d big) lane %.0f m' % (e['kind'], e['s'], e['peak'], e['big'], min(e['lane'], 28)) for e in per))

    fatal = pg.evaluate('()=>document.querySelector("#fatal").hidden ? "" : document.querySelector("#fatal").textContent')
    print('fatal:', fatal or 'none'); print('\n'.join(logs[:20]) or 'no console errors'); b.close()
    sys.exit(1 if (fails or fatal or any('PAGEERROR' in l for l in logs)) else 0)
