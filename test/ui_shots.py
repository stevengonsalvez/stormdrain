"""UI screenshots: title, races with 1 to 4 players, pause, results, phone layouts. Fails on any page error.
Usage: python3 test/ui_shots.py [outdir] [only-name-prefix]   (run ./build.sh first)."""
import sys, os, tempfile
from playwright.sync_api import sync_playwright
here = os.path.dirname(os.path.abspath(__file__))
out = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else tempfile.gettempdir(); only = sys.argv[2] if len(sys.argv) > 2 else ''
os.makedirs(out, exist_ok=True)
page = os.path.join(out, 'stormdrain-page.html')
open(page, 'w').write('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>' + open(os.path.join(here, '..', 'stormdrain.html')).read() + '</body></html>')
logs = []
AUTO = '()=>{ for (const c of window.__sd.cars) c.auto = true; }'
DRESS = '''()=>{ const SD = window.__sd; SD.items.missile = SD.items.missile || { name: 'Seeker' }; SD.items.mine = SD.items.mine || { name: 'Fatberg', kind: 'mine', css: '#ff9a2e' }; SD.items.zz = SD.items.zz || { name: 'Mystery crate' };
  const h = SD.cars.filter(c => c.human); const fx = [c => { c.item = 'missile'; }, c => { c.item = 'mine'; c.shield = 3; }, c => { c.item = 'zz'; c.warn = 1.4; }, c => { c.shield = 2; }];
  h.forEach((c, i) => fx[i % 4](c)); }'''

def shot(pg, name): pg.wait_for_timeout(350); pg.screenshot(path=os.path.join(out, name + '.png')); print('wrote', name)
def new(b, w, h, touch=False):
    cx = b.new_context(viewport={'width': w, 'height': h}, has_touch=touch, is_mobile=touch, device_scale_factor=2 if touch else 1)
    pg = cx.new_page(); pg.on('console', lambda m: logs.append(m.type + ': ' + m.text) if m.type in ('error', 'warning') else None); pg.on('pageerror', lambda e: logs.append('PAGEERROR: ' + str(e)))
    pg.goto('file://' + page); pg.wait_for_timeout(1800); return pg
def race(pg, players, secs=7, dress=True):
    pg.evaluate('()=>{ if (window.__sd.state !== "title") document.querySelector("#b-title, #b-quit").click(); }'); pg.evaluate('()=>{ if (window.__sd.state !== "title") document.querySelector("#b-quit").click(); }')
    pg.click('#seg-players button[data-n="%d"]' % players); pg.click('#b-drive'); pg.wait_for_timeout(300)
    pg.evaluate(AUTO); pg.evaluate('(s)=>window.__sd.simulate(s)', secs)
    if dress: pg.evaluate(DRESS)
    pg.wait_for_timeout(900)
def want(n): return n.startswith(only)

with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', args=['--ignore-gpu-blocklist'])
    if want('title') or want('race') or want('pause') or want('result') or want('count') or want('lap'):
        pg = new(b, 1280, 720)
        if want('title'):
            shot(pg, 'title-1280')
            pg.click('#seg-players button[data-n="4"]'); pg.keyboard.press('ArrowUp'); pg.keyboard.press('ArrowUp'); shot(pg, 'title-1280-4p-focus')
            pg.click('#seg-players button[data-n="1"]')
        if want('count'):
            pg.click('#seg-players button[data-n="2"]'); pg.click('#b-drive'); pg.wait_for_timeout(1500); shot(pg, 'count-2p')
        for n in (1, 2, 3, 4):
            if want('race%d' % n) or want('race-'): race(pg, n); shot(pg, 'race-%dp' % n)
        if want('lap'):
            race(pg, 1, 44, False)
            pg.evaluate('()=>{ const SD = window.__sd, c = SD.cars[0]; for (let k = 0; k < 4000 && c.lap < 2; k++) SD.simulate(.05); SD.simulate(.3); }'); shot(pg, 'lap-flash-1p')
            pg.evaluate('()=>{ const SD = window.__sd, c = SD.cars[0]; for (let k = 0; k < 4000 && c.lap < 3; k++) SD.simulate(.05); SD.simulate(.3); }'); shot(pg, 'final-lap-1p')
            pg.evaluate('()=>{ const SD = window.__sd, c = SD.cars[0]; c.auto = false; c.psi = 3.1; c.vs = -40; }'); pg.wait_for_timeout(1500); shot(pg, 'wrong-way-1p')
        if want('pause'):
            race(pg, 2); pg.keyboard.press('Escape'); pg.keyboard.press('ArrowDown'); pg.keyboard.press('ArrowDown'); shot(pg, 'pause-2p')
            pg.keyboard.press('Escape')
        if want('result'):
            race(pg, 2, 5, False)
            pg.evaluate('()=>{ const SD = window.__sd; for (let k = 0; k < 400 && !SD.race.done; k++) SD.simulate(1); }'); pg.wait_for_timeout(1200); shot(pg, 'finish-2p')
            pg.wait_for_timeout(2200); shot(pg, 'results-2p')
            print('state', pg.evaluate('()=>window.__sd.state'), 'focus', pg.evaluate('()=>document.activeElement.id'))
            race(pg, 1, 5, False)
            pg.evaluate('()=>{ const SD = window.__sd; for (let k = 0; k < 400 && !SD.race.done; k++) SD.simulate(1); }'); pg.wait_for_timeout(3400); shot(pg, 'results-1p')
        pg.context.close()
    if want('phone'):
        pg = new(b, 400, 800, True); shot(pg, 'phone-title-400'); pg.evaluate('()=>document.querySelector(".m-title").scrollTo(0, 9999)'); shot(pg, 'phone-title-400-scrolled')
        race(pg, 1); shot(pg, 'phone-race-400')
        pg.evaluate('()=>{ const SD = window.__sd; for (let k = 0; k < 400 && !SD.race.done; k++) SD.simulate(1); }'); pg.wait_for_timeout(3400); shot(pg, 'phone-results-400'); pg.context.close()
        pg = new(b, 800, 380, True); shot(pg, 'phone-title-800'); race(pg, 1); shot(pg, 'phone-race-800')
        pg.click('#t-pause'); shot(pg, 'phone-pause-800'); pg.context.close()
    if want('small'):
        pg = new(b, 1920, 1080); race(pg, 4); shot(pg, 'small-4p-1080'); pg.context.close()
        pg = new(b, 900, 520); shot(pg, 'small-title-900'); race(pg, 2); shot(pg, 'small-2p-900'); pg.context.close()
    b.close()
print('\n'.join(logs[:30]) or 'no console errors')
sys.exit(1 if any('PAGEERROR' in l for l in logs) else 0)
