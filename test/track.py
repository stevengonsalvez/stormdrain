"""Track check: geometry figures for every circuit, then a full AI race on one of them, with screenshots round the lap.
Usage: python3 test/track.py [track=1] [outdir] [shots=1]   (run ./build.sh first; outdir must be absolute).
Exits 1 on page error, NaN, a broken constraint on circuits past the first, an unfinished race or constant respawns."""
import sys, json, os, tempfile
from playwright.sync_api import sync_playwright
here = os.path.dirname(os.path.abspath(__file__)); ti = int(sys.argv[1]) if len(sys.argv) > 1 else 1
out = os.path.abspath(sys.argv[2]) if len(sys.argv) > 2 else tempfile.gettempdir(); shots = (sys.argv[3] if len(sys.argv) > 3 else '1') != '0'
page = os.path.join(out, 'stormdrain-page.html')
open(page, 'w').write('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>' + open(os.path.join(here, '..', 'stormdrain.html')).read() + '</body></html>')
GEO = '''(ti) => { const SD = window.__sd, t = SD.loadTrack(ti), { n, P, T, N, K, R, A, len, ds } = t, gap = (a, b) => { const d = Math.abs(a - b); return Math.min(d, n - d); };
  let minY = 1e9, minRad = 1e9, radAt = 0, minRatio = 1e9, clear = 1e9, clearAt = [0, 0], shell = 1e9, launch = [], rMin = 1e9, rMax = 0, aMin = 9, aMax = 0;
  const ax = P.map((p, i) => p.clone().addScaledVector(N[i], R[i]));
  for (let i = 0; i < n; i++) { minY = Math.min(minY, P[i].y); const k = K[i].length(), rad = 1 / Math.max(k, 1e-9); if (rad < minRad) { minRad = rad; radAt = i; } minRatio = Math.min(minRatio, rad / R[i]);
    rMin = Math.min(rMin, R[i]); rMax = Math.max(rMax, R[i]); aMin = Math.min(aMin, A[i]); aMax = Math.max(aMax, A[i]);
    for (const v of [70, 85, 100]) { const sup = 30 * N[i].y + 45 + v * v * K[i].dot(N[i]); if (sup < 0 && N[i].y > .5) { launch.push([v, Math.round(i * ds)]); break; } }
    for (let j = i + 2; j < n; j += 2) { if (gap(i, j) * ds < 150) continue; const d = P[i].distanceTo(P[j]); if (d < clear) { clear = d; clearAt = [i, j]; } shell = Math.min(shell, ax[i].distanceTo(ax[j]) - R[i] - R[j]); } }
  // start zone: 100 m before the line to 250 m after must be near-straight open channel
  let bend = 0, aStart = 0; for (let s = -100; s <= 250; s += 2.5) { const i = Math.round(((s + len) % len) / ds) % n; bend = Math.max(bend, Math.acos(Math.min(1, T[i].dot(T[0])))); aStart = Math.max(aStart, A[i]); }
  const pads = (t.pads || []).length, secs = t.names.map(x => x[0] + ' @' + Math.round(x.i * ds));
  let calls = 0, inst = 0; t.group.traverse(o => { if (o.isMesh) { calls++; if (o.isInstancedMesh) inst += o.count; } });
  // clear zone: nothing may sit 3 m to 40 m outside either lip of open channel (A < 2.6). Instance centres only.
  // Whatever stands with an alternate route (within 14 m of its line in plan) is exempt: the destruct module keeps its sites clear of routes.
  let viol = 0, vs = []; const m = new THREE.Matrix4(), q = new THREE.Vector3(), b = new THREE.Vector3();
  t.group.traverse(o => { if (!o.isInstancedMesh) return; for (let k = 0; k < o.count; k++) { o.getMatrixAt(k, m); q.setFromMatrixPosition(m); if ((t.spurs || []).some(sp => sp.P.some(p => Math.hypot(p.x - q.x, p.z - q.z) < 14))) continue; let bi = 0, bd = 1e18; for (let i = 0; i < n; i += 2) { const d = q.distanceToSquared(P[i]); if (d < bd) { bd = d; bi = i; } }
    if (A[bi] >= 2.6 || bd > 80 * 80 || (t.clear && !t.clear.some(r => bi * ds >= r[0] && bi * ds <= r[1]))) continue; b.crossVectors(T[bi], N[bi]); q.sub(P[bi]); const x = Math.abs(q.dot(b)), y = q.dot(N[bi]), lip = R[bi] * Math.sin(Math.min(A[bi], Math.PI / 2));
    if (x - lip > 3 && x - lip < 40 && y > -25 && y < 60) { viol++; if (vs.length < 6) vs.push([Math.round(bi * ds), +(x - lip).toFixed(1), +y.toFixed(1)]); } } });
  return { name: t.def.name, len: Math.round(len), n, minY: +minY.toFixed(1), R: [rMin, rMax], A: [+aMin.toFixed(2), +aMax.toFixed(2)], minBendRadius: +minRad.toFixed(1), minBendAt: Math.round(radAt * ds), minRadiusOverR: +minRatio.toFixed(2),
    clearance: +clear.toFixed(1), clearanceAt: clearAt.map(i => Math.round(i * ds)), shellGap: +shell.toFixed(1), startBendRad: +bend.toFixed(4), startMaxA: +aStart.toFixed(2), launchAt: launch.slice(0, 4), launchSamples: launch.length, pads, secs, drawCalls: calls, instances: inst, clearZoneHits: viol, clearZoneSample: vs, landmarks: (t.landmarks || []).map(m => m.kind + ' s=' + Math.round(m.s) + ' h=' + Math.round(m.h)), clear: (t.clear || []).map(r => r.map(Math.round)), ground: t.water }; }'''
RACE = '''() => { const SD = window.__sd; SD.simulate(4); for (const c of SD.cars) if (c.human) c.auto = true;
  let nan = false, air = 0, tele = 0, maxAir = 0, surge = 0, where = {}; const per = SD.cars.map(() => 0), padHits = {}; if (!window.__padHook) { window.__padHook = 1; SD.on('pad', (c, p) => { const k = Math.round(p.s) + '@' + p.th.toFixed(2); window.__ph[k] = (window.__ph[k] || 0) + 1; }); } window.__ph = padHits;
  for (let k = 0; k < 1200; k++) { for (const c of SD.cars) c.tele = false; SD.simulate(.25);
    SD.cars.forEach((c, i) => { if (!isFinite(c.pos.x + c.pos.y + c.pos.z + c.s + c.th + c.psi + c.total + c.vs + c.vl)) nan = true; if (!c.on) air++; maxAir = Math.max(maxAir, c.air * !c.on); if (c.surge > 0) surge++;
      if (c.tele) { tele++; per[i]++; const key = Math.round(c.s / 100) * 100; where[key] = (where[key] || 0) + 1; } }); if (SD.cars.every(c => c.finished)) break; }
  return { nan, airSamples: air, maxAir: +maxAir.toFixed(2), respawns: tele, respawnsPerCar: per, respawnAt: where, surgeSamples: surge, padHits, raceTime: +SD.race.time.toFixed(1), finished: SD.cars.filter(c => c.finished).length, cars: SD.cars.length,
    order: SD.race.order.map(c => c.name + ' lap ' + c.lap + (c.finished ? ' ' + c.finishT.toFixed(1) : '') + ' best ' + c.best.toFixed(1)) }; }'''
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', args=['--ignore-gpu-blocklist'])
    pg = b.new_page(viewport={'width': 1280, 'height': 720}); logs = []
    pg.on('console', lambda m: logs.append(m.type + ': ' + m.text) if m.type in ('error', 'warning') else None); pg.on('pageerror', lambda e: logs.append('PAGEERROR: ' + str(e)))
    pg.goto('file://' + page); pg.wait_for_timeout(2000)
    nt = pg.evaluate('() => window.__sd.trackDefs.length'); bad = []
    for k in range(nt):
        g = pg.evaluate(GEO, k); print(json.dumps(g)); 
        if k and (g['clearance'] < 45 or not 3500 <= g['len'] <= 5000 or g['minY'] < g['ground'] or g['startBendRad'] > .03 or g['startMaxA'] > 1.3 or g['clearZoneHits']): bad.append(g['name'])
    pg.evaluate('(ti) => { window.__sd.loadTrack(ti); }', ti); pg.click('#b-drive'); pg.wait_for_timeout(500)
    r = pg.evaluate(RACE); print(json.dumps(r, indent=1))
    if shots:
        pg.evaluate('() => { const SD = window.__sd; document.querySelector(SD.state === "results" ? "#b-again" : "#b-drive").click(); }'); pg.wait_for_timeout(300)
        names = pg.evaluate('() => { const SD = window.__sd; SD.simulate(4.5); for (const c of SD.cars) c.auto = true; return SD.track.names.map(x => [x[0], x.i * SD.track.ds]); }')
        spots = [('gate', -70, 0)] + [(nm.lower().replace(' ', '-'), s + d, th) for nm, s in names for d, th in ((-60, 0), (140, 0))] + [(a, None, None) for a in sys.argv[4:]]
        for extra in sys.argv[4:]: nm, s, th = extra.split(':'); spots.append((nm, float(s), float(th)))
        for nm, s, th in spots:
            if s is None: continue
            pg.evaluate('''([s, th]) => { const SD = window.__sd, L = SD.track.len; SD.cars.forEach((c, k) => { c.s = ((s - k * 45) % L + L) % L; c.th = k ? (k % 2 ? .3 : -.3) : th; c.psi = 0; c.vs = 70; c.vl = 0; c.on = true; c.flip = false; c.total = c.s; }); }''', [s, th])
            pg.wait_for_timeout(900); pg.screenshot(path=os.path.join(out, 't%d-%s-%d.png' % (ti, nm, s)))
        pg.evaluate('() => document.querySelector("#b-quit") && window.__sd.state !== "title" && (window.__sd.state === "drive" ? (document.dispatchEvent(new KeyboardEvent("keydown", {key: "Escape"})), 0) : 0)')
    fatal = pg.evaluate('()=>document.querySelector("#fatal").hidden ? "" : document.querySelector("#fatal").textContent')
    print('fatal:', fatal or 'none'); print('\n'.join(logs[:20]) or 'no console errors'); b.close()
    fail = fatal or r['nan'] or r['finished'] < r['cars'] or r['respawns'] > r['cars'] * 2 or bad or any('PAGEERROR' in l for l in logs)
    print('constraint failures:', bad or 'none'); print('FAIL' if fail else 'OK'); sys.exit(1 if fail else 0)
