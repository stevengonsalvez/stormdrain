import sys, os, json
from playwright.sync_api import sync_playwright
html = os.path.abspath(sys.argv[1]); out = os.path.abspath(sys.argv[2]); page = os.path.join(out, 'stormdrain-real-page.html')
os.makedirs(out, exist_ok=True); open(page, 'w').write('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>' + open(html).read() + '</body></html>')
SETUP = '''() => { const SD = window.__sd; SD.loadTrack(2); const T = SD.track; window.__cam = null;
  SD.on('view', v => { const c = window.__cam; if (!c) return; v.cam.position.copy(c.pos); v.cam.up.set(0, 1, 0); v.cam.lookAt(c.look); v.cam.fov = c.fov || 62; v.cam.updateProjectionMatrix(); });
  window.__park = (s, th) => { const c = SD.cars[0]; c.s = ((s % T.len) + T.len) % T.len; c.th = th || 0; c.vs = 0; c.vl = 0; c.psi = 0; c.on = true; c.input.gas = 0; SD.simulate(.05); };
  window.__look = (k, back, up, fov) => { const t = SD.targets[k], S = t.ds, f = T.at(S.s - back, T.mk()); const pos = f.p.clone().addScaledVector(f.n, up); window.__cam = { pos, look: S.probes[1].clone(), fov }; window.__park(S.s - back - 40, 0); };
  window.__nan = () => { for (const c of SD.cars) if (!isFinite(c.pos.x + c.pos.y + c.pos.z + c.s + c.th + c.psi + c.total + c.vel.x + c.vel.y + c.vel.z)) return true; return false; };
  window.__mine = () => SD.hazards.filter(h => h.kind === 'debris');
  window.__boom = k => { const S = SD.targets[k].ds, i = S.i; SD.emit('explosion', T.P[i].clone().addScaledVector(T.N[i], 1), 8, null); }; }'''
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', args=['--ignore-gpu-blocklist']); pg = b.new_page(viewport={'width': 1280, 'height': 720}); logs = []
    pg.on('console', lambda m: logs.append(m.type + ': ' + m.text) if m.type in ('error', 'warning') else None); pg.on('pageerror', lambda e: logs.append('PAGEERROR: ' + str(e)))
    pg.goto('file://' + page); pg.wait_for_timeout(2000); pg.evaluate(SETUP); pg.click('#b-drive'); pg.wait_for_timeout(400)
    fresh = '() => { const SD = window.__sd; SD.setupRace(1, 7); SD.simulate(3.6); }'
    n = pg.evaluate('() => window.__sd.targets.length')
    for k in range(n):
        pg.evaluate(fresh); pg.evaluate('k => window.__look(k, 110, 14)', k); pg.wait_for_timeout(600); pg.screenshot(path=os.path.join(out, 'real-%d-a.png' % k))
        pg.evaluate('k => window.__boom(k)', k); pg.wait_for_timeout(1500); pg.screenshot(path=os.path.join(out, 'real-%d-b.png' % k)); pg.wait_for_timeout(2400); pg.screenshot(path=os.path.join(out, 'real-%d-c.png' % k))
    r = pg.evaluate('''() => { const SD = window.__sd, o = { per: [] };
      for (let k = 0; k < SD.targets.length; k++) { SD.setupRace(1, 7); SD.simulate(3.6); window.__boom(k); const dead = !SD.targets[k].alive, others = SD.targets.filter((t, j) => j !== k && !t.alive).length; SD.simulate(7);
        const hz = window.__mine(); o.per.push([SD.targets[k].ds.type, dead, others, hz.length, hz.filter(h => h.big).length]); }
      SD.setupRace(1, 7); SD.simulate(3.6); for (const c of SD.cars) c.auto = true; let nan = false, early = 0;
      for (let i = 0; i < 300 && !SD.race.done; i++) { SD.simulate(1); if (window.__nan()) nan = true; if (i === 40) early = SD.targets.filter(t => !t.alive).length; }
      o.nan = nan; o.done = SD.race.done; o.time = +SD.race.time.toFixed(1); o.downBy40s = early; o.downAtEnd = SD.targets.map(t => t.alive ? 0 : 1).join(''); o.left = window.__mine().length;
      SD.setupRace(1, 7); o.restored = SD.targets.every(t => t.alive && t.ds.st === 0); return o; }''')
    print(json.dumps(r)); print('\n'.join(logs[:10]) or 'no console errors'); b.close()
