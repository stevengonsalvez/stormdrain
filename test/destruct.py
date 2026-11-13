"""Destructible scenery test: boots the built page in headless Chrome, photographs every structure type, blows one up,
photographs the collapse and the settled debris, then drives the AI field through it and checks the contract.
Usage: python3 test/destruct.py [outdir] [mode]   (run ./build.sh first; outdir must be absolute)
mode: all (default) | shots (photos only) | checks (assertions only). Exits 1 on any failed check, page error or NaN."""
import sys, json, os, tempfile
from playwright.sync_api import sync_playwright
here = os.path.dirname(os.path.abspath(__file__))
out = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else tempfile.gettempdir(); mode = sys.argv[2] if len(sys.argv) > 2 else 'all'
os.makedirs(out, exist_ok=True); page = os.path.join(out, 'stormdrain-page.html')
open(page, 'w').write('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>' + open(os.path.join(here, '..', 'stormdrain.html')).read() + '</body></html>')

HELPERS = '''() => {
  const SD = window.__sd, T = SD.track, V3 = THREE.Vector3;
  window.__cam = null; // free camera for beauty shots: {pos: Vector3, look: Vector3}
  SD.on('view', v => { const c = window.__cam; if (!c) return; v.cam.position.copy(c.pos); v.cam.up.set(0, 1, 0); v.cam.lookAt(c.look); v.cam.fov = c.fov || 62; v.cam.updateProjectionMatrix(); });
  window.__park = (s, th) => { const c = SD.cars[0]; c.s = ((s % T.len) + T.len) % T.len; c.th = th || 0; c.vs = 0; c.vl = 0; c.psi = 0; c.on = true; c.input.gas = 0; SD.simulate(.05); };
  // camera on the track centreline `back` metres before the structure, `up` metres above the channel floor, looking at its middle
  window.__look = (k, back, up, side, fov) => { const t = SD.targets[k], S = t.ds, f = T.at(S.s - back, T.mk()); const pos = f.p.clone().addScaledVector(f.n, up).addScaledVector(f.b, side || 0);
    const look = S.probes[1].clone(); look.y = Math.min(look.y, t.pos.y + 14); window.__cam = { pos, look, fov }; window.__park(S.s - back - 40, 0); };
  window.__list = () => SD.targets.map((t, k) => ({ k, type: t.kind, s: Math.round(t.ds.s), side: t.ds.side, A: +t.ds.A.toFixed(2), top: t.ds.top, alive: t.alive, show: t.ds.show }));
  window.__nan = () => { for (const c of SD.cars) if (!isFinite(c.pos.x + c.pos.y + c.pos.z + c.s + c.th + c.psi + c.total + c.vel.x + c.vel.y + c.vel.z)) return true; return false; };
  window.__mine = () => SD.hazards.filter(h => h.kind === 'debris');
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
    pg.goto('file://' + page); pg.wait_for_timeout(2000); pg.evaluate(HELPERS)
    pg.click('#seg-players button[data-n="1"]'); pg.click('#b-drive'); pg.wait_for_timeout(400)
    pg.evaluate('() => { window.__sd.simulate(4); }')
    lst = pg.evaluate('() => window.__list()'); print(json.dumps(lst)); types = {}
    for e in lst: types.setdefault(e['type'], e['k'])
    check('8 to 12 structures', 8 <= len(lst) <= 12, len(lst)); check('one showpiece', sum(1 for e in lst if e['show']) == 1)
    check('targets published and alive', all(e['alive'] for e in lst))
    target = next(e['k'] for e in lst if e['show'])

    if mode in ('all', 'shots'):
        for ty, k in types.items():  # every type intact: a beauty shot and what the driver sees
            pg.evaluate('k => window.__look(k, 95, 16, 0)', k); pg.wait_for_timeout(700); shot('intact-' + ty)
        pg.evaluate('k => { window.__cam = null; window.__park(window.__sd.targets[k].ds.s - 170, 0); }', target); pg.wait_for_timeout(1500); shot('driver-intact')
        for name, k in (('pipes', types.get('pipes')), ('gantry', types.get('gantry')), ('tower', target)):  # spans, then the showpiece
            if k is None: continue
            for i, ms in enumerate((250, 700, 1100, 1500, 1900, 2400, 3000, 3800, 5200)):  # slow motion: rerun the collapse, stop at successive times
                pg.evaluate('k => { const SD = window.__sd; SD.setupRace(1, 7); SD.simulate(3.5); window.__look(k, 120, 22, 0); }', k); pg.wait_for_timeout(350)
                pg.evaluate('k => { const SD = window.__sd, t = SD.targets[k]; SD.emit("explosion", t.pos.clone(), 14, null); }', k); pg.wait_for_timeout(ms); shot('%s-fall-%d' % (name, i))
            pg.wait_for_timeout(2500); shot(name + '-settled')
            pg.evaluate('k => window.__look(k, 60, 9, 0, 75)', k); pg.wait_for_timeout(600); shot(name + '-debris-close')
            pg.evaluate('k => { window.__cam = null; window.__park(window.__sd.targets[k].ds.s - 150, 0); }', k); pg.wait_for_timeout(1500); shot(name + '-debris-driver')
        pg.evaluate('() => { window.__cam = null; }')
        # what the driver sees at speed: approach flat out while it comes down (rerun, stopping at successive times)
        k = max((e['k'] for e in lst if e['type'] in ('gantry', 'pipes')), default=target)
        for i, ms in enumerate((300, 1100, 1900, 2600, 3200, 3800)):
            pg.evaluate('k => { const SD = window.__sd; SD.setupRace(1, 7); SD.simulate(3.5); const c = SD.cars[0], S = SD.targets[k].ds; c.auto = true; window.__park(S.s - 330, 0); c.vs = 88; }', k); pg.wait_for_timeout(500)
            pg.evaluate('k => { window.__sd.dsCollapse(window.__sd.targets[k]); }', k); pg.wait_for_timeout(ms); shot('pov-%d' % i)
        for name in ('pump', 'tank', 'stack'):  # the other types, four moments each
            k = types.get(name)
            if k is None: continue
            for i, ms in enumerate((600, 1400, 2300, 4200)):
                pg.evaluate('k => { const SD = window.__sd; SD.setupRace(1, 7); SD.simulate(3.5); window.__look(k, 110, 20, 0); }', k); pg.wait_for_timeout(350)
                pg.evaluate('k => { const SD = window.__sd, t = SD.targets[k]; SD.emit("explosion", t.pos.clone(), 14, null); }', k); pg.wait_for_timeout(ms); shot('%s-fall-%d' % (name, i))

    if mode in ('all', 'checks'):
        r = pg.evaluate('''k => { const SD = window.__sd, o = {}; SD.setupRace(1, 7); SD.simulate(4); SD.cars[0].auto = true;
          o.restoredFirst = SD.targets.every(t => t.alive) && window.__mine().length === 0;
          const t = SD.targets[k]; SD.emit('explosion', t.pos.clone(), 14, null); o.dead = !t.alive;
          SD.simulate(6); o.hazAfter = window.__mine().length; o.big = window.__mine().filter(h => h.big).length; o.hazOK = window.__mine().every(h => isFinite(h.s + h.th + h.r) && h.pos && h.r > 0);
          // every big block must leave a lane: measure the widest free gap across the channel at each big block
          let minGap = 99; const big = window.__mine().filter(h => h.big), R = SD.track.R[t.ds.i], A = t.ds.A;
          for (const h of big) { const iv = big.filter(g => Math.abs(g.s - h.s) < 12).map(g => [g.th - g.r / R, g.th + g.r / R]).sort((a, b) => a[0] - b[0]); let x = -A, best = 0; for (const [l, hi] of iv) { best = Math.max(best, l - x); x = Math.max(x, hi); } best = Math.max(best, A - x); minGap = Math.min(minGap, best * R); }
          o.minGap = +minGap.toFixed(1);
          let nan = false, blasts = 0, drags = 0; const laps0 = SD.cars.map(c => c.total); const h0 = window.__mine(); /* only this collapse: rivals may drop other structures meanwhile */
          for (let i = 0; i < 40 && !SD.race.done; i++) { SD.simulate(1); if (window.__nan()) nan = true; for (const c of SD.cars) { if (!c.on) blasts++; if (c.drag > 0) drags++; } if (i === 28) o.hazAt29 = window.__mine().filter(h => h0.includes(h)).length; }
          o.nan = nan; o.airSamples = blasts; o.dragSamples = drags; o.moved = SD.cars.map((c, i) => Math.round(c.total - laps0[i]));
          for (let i = 0; i < 200 && !SD.race.done; i++) { SD.simulate(1); if (window.__nan()) o.nan = true; }
          o.done = SD.race.done; o.time = +SD.race.time.toFixed(1); o.finished = SD.cars.filter(c => c.finished).length; o.hazEnd = window.__mine().length;
          o.scripted = !SD.targets.find(x => x.ds.show).alive; o.downAtEnd = SD.targets.filter(x => !x.alive).length;
          SD.setupRace(1, 7); o.restored = SD.targets.every(x => x.alive) && window.__mine().length === 0 && SD.targets.every(x => x.ds.st === 0);
          return o; }''', types.get('gantry', target))
        print(json.dumps(r))
        check('first setupRace restores', r['restoredFirst']); check('explosion kills target', r['dead'])
        check('hazards added', r['hazAfter'] > 0, r['hazAfter']); check('hazard entries well formed', r['hazOK']); check('lane left open (m)', r['minGap'] >= 6, r['minGap'])
        check('no NaN', not r['nan']); check('cars get through', min(r['moved']) > 1500, r['moved']); check('race finishes', r['done'], r['time'])
        check('hazards later removed', r['hazAt29'] < r['hazAfter'] or r['hazAt29'] == 0, r['hazAt29']); check('scripted showpiece collapse on final lap', r['scripted'])
        check('second setupRace restores', r['restored'])
        # ram trigger, debris destroyed by explosion, sink timer, repeated races and track reload
        r2 = pg.evaluate('''() => { const SD = window.__sd, o = {}; SD.setupRace(1, 7); SD.simulate(4);
          const t = SD.targets.find(x => x.ds.weak && x.ds.side), S = t.ds, c = SD.cars[0]; c.human = false;
          c.s = S.s - 25; c.th = S.weak.sg * (S.A - .02); c.vs = 70; c.vl = 0; c.psi = 0; c.on = true; c.lane = S.weak.sg * (S.A + .3); SD.simulate(1.2); o.rammed = !t.alive; c.lane = .24; c.th = 0;
          SD.simulate(7); const n0 = window.__mine().length; o.debris = n0;
          for (const h of window.__mine().slice()) SD.emit('explosion', h.pos.clone(), 6, null); o.afterBoom = window.__mine().length;
          const t2 = SD.targets.find(x => x.alive && x.ds.side === 0) || SD.targets.find(x => x.alive); SD.dsCollapse(t2); SD.simulate(8); const d2 = window.__mine(); o.debris2 = d2.length; SD.simulate(34); o.sunk = window.__mine().filter(h => d2.includes(h)).length; /* only this collapse: rivals may drop other structures meanwhile */
          for (let k = 0; k < 4; k++) { SD.setupRace(1, 7); SD.simulate(2); SD.targets.forEach((x, i) => { if (i % 2 === k % 2) SD.emit('explosion', x.pos.clone(), 12, null); }); SD.simulate(5); }
          o.nan = window.__nan(); const n = SD.targets.length; SD.loadTrack(SD.cfg.track); SD.setupRace(1, 7);
          o.reload = SD.targets.length === n && SD.targets.every(x => x.alive) && window.__mine().length === 0 && SD.hazards.length === 0; return o; }''')
        print(json.dumps(r2))
        check('ramming the weak brace collapses it', r2['rammed']); check('explosions destroy debris', r2['debris'] > 0 and r2['afterBoom'] == 0, [r2['debris'], r2['afterBoom']])
        check('debris sinks away', r2['debris2'] > 0 and r2['sunk'] == 0, [r2['debris2'], r2['sunk']]); check('repeated races, no NaN', not r2['nan']); check('track reload restores', r2['reload'])

    if mode in ('all', 'checks'):
        # a second, synthetic track: banked, narrower channel, short open runs. Then switch back and forth.
        r3 = pg.evaluate('''() => { const SD = window.__sd, o = {}, PI = Math.PI, n0 = SD.targets.length, first = SD.targets;
          SD.trackDefs.push({ id: 'synthetic', name: 'SYNTHETIC', pts: [[0, 0, 0, 14, 1.0, 'A', 'open'], [300, 0, 0, 14, 1.0], [500, 10, 150, 10, PI, 'B', 'pipe'], [500, 20, 400, 10, PI], [300, 25, 550, 18, 1.3, 'C', 'open'], [0, 25, 550, 18, 1.3], [-200, 10, 400, 12, .8, 'D', 'open'], [-200, 0, 150, 12, .8]] });
          const k = SD.trackDefs.length - 1; SD.loadTrack(k); SD.setupRace(1, 7); SD.simulate(4); SD.cars[0].auto = true;
          o.count = SD.targets.length; o.types = SD.targets.map(t => t.kind).join(','); o.fresh = SD.targets !== first && SD.targets.every(t => t.alive);
          SD.targets.forEach(t => SD.emit('explosion', t.pos.clone(), 12, null)); o.allDown = SD.targets.every(t => !t.alive);
          let nan = false; for (let i = 0; i < 45; i++) { SD.simulate(1); if (window.__nan()) nan = true; } o.nan = nan; o.hazLeft = window.__mine().length; o.moved = Math.round(Math.min(...SD.cars.map(c => c.total)));
          SD.loadTrack(0); SD.setupRace(1, 7); o.back = SD.targets === first && SD.targets.length === n0 && SD.targets.every(t => t.alive) && SD.hazards.length === 0;
          SD.loadTrack(k); SD.setupRace(1, 7); o.again = SD.targets.length === o.count && SD.targets.every(t => t.alive && t.ds.st === 0); SD.loadTrack(0); SD.setupRace(1, 7); SD.trackDefs.pop(); return o; }''')
        print(json.dumps(r3))
        check('second track gets structures', r3['count'] >= 4, [r3['count'], r3['types']]); check('second track fresh targets, all collapse', r3['fresh'] and r3['allDown'])
        check('second track no NaN, cars moving, debris cleared', not r3['nan'] and r3['moved'] > 1500 and r3['hazLeft'] == 0, [r3['moved'], r3['hazLeft']]); check('switching tracks restores', r3['back'] and r3['again'])
        # attract mode: things fall and are rebuilt, nothing leaks
        r4 = pg.evaluate('''() => { const SD = window.__sd, o = {}; SD.setupRace(0, 8, true); let downs = 0, ups = 0, prev = SD.targets.map(t => t.alive), nan = false, maxHaz = 0;
          for (let i = 0; i < 400; i++) { SD.simulate(1); SD.targets.forEach((t, k) => { if (prev[k] && !t.alive) downs++; if (!prev[k] && t.alive) ups++; prev[k] = t.alive; }); if (window.__nan()) nan = true; maxHaz = Math.max(maxHaz, SD.hazards.length); }
          o.downs = downs; o.ups = ups; o.nan = nan; o.maxHaz = maxHaz; SD.setupRace(1, 7); o.restored = SD.targets.every(t => t.alive) && SD.hazards.length === 0; return o; }''')
        print(json.dumps(r4)); check('attract mode collapses and rebuilds', r4['downs'] > 0 and r4['ups'] > 0 and not r4['nan'] and r4['restored'], [r4['downs'], r4['ups'], r4['maxHaz']])

    fatal = pg.evaluate('()=>document.querySelector("#fatal").hidden ? "" : document.querySelector("#fatal").textContent')
    print('fatal:', fatal or 'none'); print('\n'.join(logs[:20]) or 'no console errors'); b.close()
    sys.exit(1 if (fails or fatal or any('PAGEERROR' in l for l in logs)) else 0)
