"""Smoke test: boots the built page in headless Chrome, runs races, fails on any page error or NaN.
Usage: python3 test/smoke.py [players=2] [outdir=/tmp]   (run ./build.sh first). Writes title.png and race.png to outdir."""
import sys, json, os, tempfile
from playwright.sync_api import sync_playwright
here = os.path.dirname(os.path.abspath(__file__)); players = int(sys.argv[1]) if len(sys.argv) > 1 else 2
out = os.path.abspath(sys.argv[2]) if len(sys.argv) > 2 else tempfile.gettempdir()
page = os.path.join(out, 'stormdrain-page.html')
open(page, 'w').write('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>' + open(os.path.join(here, '..', 'stormdrain.html')).read() + '</body></html>')
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', args=['--ignore-gpu-blocklist'])
    pg = b.new_page(viewport={'width': 1280, 'height': 720}); logs = []
    pg.on('console', lambda m: logs.append(m.type + ': ' + m.text) if m.type in ('error', 'warning') else None); pg.on('pageerror', lambda e: logs.append('PAGEERROR: ' + str(e)))
    pg.goto('file://' + page); pg.wait_for_timeout(2500); pg.screenshot(path=os.path.join(out, 'title.png'))
    pg.click('#seg-players button[data-n="%d"]' % players); pg.click('#b-drive'); pg.wait_for_timeout(600)
    # render blending: cars are drawn between their last two steps, and the true pose comes back untouched before the next step
    pg.evaluate('''() => { window.__blend = () => { const SD = window.__sd, cs = SD.cars, P = cs.map(c => c.pos.clone()), Q = cs.map(c => c.q.clone()); SD.blend(.3);
      const mid = cs.every((c, i) => c.pos.distanceTo(c.pp.clone().lerp(P[i], .3)) < 1e-9) && cs.some((c, i) => c.pos.distanceTo(P[i]) > .05); SD.blend(1); SD.blend(.6); SD.stepAll(0);
      return mid && cs.every((c, i) => c.pp.distanceTo(P[i]) < 1e-9 && c.pq.angleTo(Q[i]) < 1e-6); }; }''')
    r = pg.evaluate('''() => { const SD = window.__sd; SD.simulate(4); for (const c of SD.cars) if (c.human) { c.auto = true; }
      let nan = false, maxAir = 0, blend = false; for (let k = 0; k < 150; k++) { SD.simulate(1); if (k === 3) blend = window.__blend(); for (const c of SD.cars) { if (!isFinite(c.pos.x + c.pos.y + c.pos.z + c.s + c.th + c.psi + c.total)) nan = true; if (!c.on) maxAir++; } if (SD.race.done) break; }
      return { nan, blend, airSamples: maxAir, raceTime: SD.race.time, done: SD.race.done, order: SD.race.order.map(c => c.name + ' lap ' + c.lap + (c.finished ? ' ' + c.finishT.toFixed(1) : '')), views: SD.views.length, hazards: SD.hazards.length }; }''')
    print(json.dumps(r, indent=1))
    pg.evaluate('''() => { const SD = window.__sd; if (SD.state !== 'drive') document.querySelector(SD.state === 'results' ? '#b-again' : '#b-drive').click(); }''')
    pg.wait_for_timeout(300); pg.evaluate('()=>{ const SD = window.__sd; SD.simulate(9); for (const c of SD.cars) c.auto = true; }'); pg.wait_for_timeout(1500); pg.screenshot(path=os.path.join(out, 'race.png'))
    fatal = pg.evaluate('()=>document.querySelector("#fatal").hidden ? "" : document.querySelector("#fatal").textContent')
    print('fatal:', fatal or 'none'); print('\n'.join(logs[:20]) or 'no console errors'); b.close()
    sys.exit(1 if (fatal or r['nan'] or not r['blend'] or any('PAGEERROR' in l for l in logs)) else 0)
