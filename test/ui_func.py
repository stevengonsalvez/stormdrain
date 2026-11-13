"""UI functional checks: menu navigation by keyboard and (mocked) gamepad, pad slots, track list, remembered choices.
Usage: python3 test/ui_func.py [outdir]   (run ./build.sh first). Exits 1 on a failed check or page error."""
import sys, os, tempfile, json
from playwright.sync_api import sync_playwright
here = os.path.dirname(os.path.abspath(__file__)); out = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else tempfile.gettempdir()
page = os.path.join(out, 'stormdrain-page.html')
open(page, 'w').write('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>' + open(os.path.join(here, '..', 'stormdrain.html')).read() + '</body></html>')
logs = []; fails = []
def check(name, got, want):
    ok = got == want; print(('ok   ' if ok else 'FAIL ') + name + ('' if ok else '  got %r want %r' % (got, want)))
    if not ok: fails.append(name)
FOC = '()=>{ const a = document.activeElement; return (a.parentNode.id || "") + ":" + (a.id || a.dataset.n); }'
PADS = '''()=>{ window.__pads = [null, null, null, null]; navigator.getGamepads = () => window.__pads;
  window.__pad = (i, on) => { window.__pads[i] = on ? { index: i, connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) } : null; };
  window.__btn = (i, b, v) => { const x = window.__pads[i].buttons[b]; x.pressed = !!v; x.value = v ? 1 : 0; }; }'''
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', args=['--ignore-gpu-blocklist'])
    cx = b.new_context(viewport={'width': 1280, 'height': 720}); pg = cx.new_page()
    pg.on('console', lambda m: logs.append(m.type + ': ' + m.text) if m.type in ('error', 'warning') else None); pg.on('pageerror', lambda e: logs.append('PAGEERROR: ' + str(e)))
    pg.goto('file://' + page); pg.wait_for_timeout(1500)
    tap = lambda k: (pg.keyboard.press(k), pg.wait_for_timeout(40))
    check('boot focus', pg.evaluate(FOC), ':b-drive')
    tap('ArrowUp'); check('first press reveals only', pg.evaluate(FOC), ':b-drive')
    tap('ArrowUp'); check('up from Race lands on opponents (pressed)', pg.evaluate(FOC), 'seg-ai:7')
    tap('ArrowLeft'); check('left selects 6', pg.evaluate('()=>window.__sd.cfg.ai'), 6)
    tap('ArrowRight'); tap('ArrowRight'); check('right past the end jumps to difficulty', pg.evaluate(FOC), 'seg-diff:1')
    tap('ArrowRight'); check('difficulty hard', pg.evaluate('()=>window.__sd.cfg.difficulty'), 2)
    tap('ArrowUp'); check('up to track', pg.evaluate(FOC), 'seg-track:0')
    tap('ArrowUp'); check('up to laps or players', pg.evaluate(FOC) in ('seg-laps:3', 'seg-players:1'), True)
    pg.click('#seg-players button[data-n="3"]'); check('players 3 caps opponents', pg.evaluate('()=>[window.__sd.cfg.players, window.__sd.cfg.ai]'), [3, 5])
    check('opponent 6 disabled', pg.evaluate('()=>document.querySelector("#seg-ai button[data-n=\\"6\\"]").disabled'), True)
    check('aria-pressed follows', pg.evaluate('()=>[...document.querySelectorAll("#seg-players button")].map(b => b.getAttribute("aria-pressed")).join()'), 'false,false,true,false')
    pg.click('#seg-players button[data-n="1"]'); check('back to 1 restores wanted opponents', pg.evaluate('()=>window.__sd.cfg.ai'), 7)
    pg.click('#seg-laps button[data-n="5"]'); check('laps 5', pg.evaluate('()=>window.__sd.cfg.laps'), 5)
    # second track appears and loads
    pg.evaluate('()=>{ const SD = window.__sd; SD.trackDefs.push({ id: "t2", name: "SPILLWAY TEST", pts: SD.trackDefs[0].pts.map(p => [p[0] * .8, p[1], p[2] * 1.3, p[3], p[4], p[5], p[6]]) }); document.querySelector("#b-drive").click(); }')
    pg.wait_for_timeout(300); pg.keyboard.press('Escape'); pg.wait_for_timeout(100); check('escape pauses', pg.evaluate('()=>window.__sd.state'), 'paused'); check('pause focus', pg.evaluate(FOC), ':b-resume')
    tap('ArrowDown'); tap('ArrowDown'); tap('ArrowDown'); tap('ArrowDown'); check('down x3 in pause', pg.evaluate(FOC), ':b-quit'); tap('Enter'); pg.wait_for_timeout(200)
    check('back on title', pg.evaluate('()=>window.__sd.state'), 'title'); check('track seg has 4', pg.evaluate('()=>document.querySelectorAll("#seg-track button").length'), 4)
    pg.click('#seg-track button[data-n="1"]'); pg.wait_for_timeout(600)
    check('track 1 loaded, attract race on it', pg.evaluate('()=>[window.__sd.cfg.track, window.__sd.track.def.id, window.__sd.race.demo, window.__sd.state]'), [1, 'penstock4', True, 'title'])
    check('eyebrow names it', 'PENSTOCK 4' in pg.evaluate('()=>document.querySelector("#m-info").textContent'), True)
    pg.screenshot(path=os.path.join(out, 'func-title-2tracks.png'))
    check('saved', json.loads(pg.evaluate('()=>localStorage.getItem("stormdrain.menu")')), {'p': 1, 'l': 5, 'a': 7, 'd': 2, 't': 1, 's': 1})
    # game keys do not reach the page while driving; stuck keys clear on blur
    pg.click('#b-drive'); pg.wait_for_timeout(200)
    check('space and arrows are prevented in a race', pg.evaluate('()=>["Space", "ArrowDown", "Slash", "Tab", "KeyW"].map(c => { const e = new KeyboardEvent("keydown", { code: c, key: c, cancelable: true, bubbles: true }); window.dispatchEvent(e); return e.defaultPrevented; }).join()'), 'true,true,true,true,true')
    check('ctrl combos pass through', pg.evaluate('()=>{ const e = new KeyboardEvent("keydown", { code: "KeyR", key: "r", ctrlKey: true, cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; }'), False)
    pg.evaluate('()=>{ window.__sd.simulate(4); }'); gas0 = pg.evaluate('()=>window.__sd.cars[0].input.gas'); pg.evaluate('()=>window.dispatchEvent(new Event("blur"))'); pg.evaluate('()=>window.__sd.simulate(.1)')
    check('held W drives, blur releases it', [gas0, pg.evaluate('()=>window.__sd.cars[0].input.gas')], [1, 0])
    # gamepads: slots, legend, menu navigation
    pg.keyboard.press('Escape'); pg.wait_for_timeout(100); pg.click('#b-quit'); pg.wait_for_timeout(200)
    pg.evaluate(PADS); pg.evaluate('()=>{ __pad(1, true); __pad(3, true); }'); pg.wait_for_timeout(150)
    pg.click('#seg-players button[data-n="3"]'); pg.wait_for_timeout(100)
    leg = pg.evaluate('()=>document.querySelector("#m-keys").innerText')
    check('legend: P1 and P2 on pads, P3 on keys', [leg.count('Gamepad 1'), leg.count('Gamepad 2'), leg.count('Gamepad 3'), 'I J K L' in leg, 'D-pad + A' in leg], [1, 1, 0, True, True])
    pg.screenshot(path=os.path.join(out, 'func-title-pads.png'))
    pg.evaluate('()=>{ document.querySelector("#b-drive").focus(); document.querySelector("#app").dataset.nav = "keys"; __btn(3, 12, 1); }'); pg.wait_for_timeout(120); pg.evaluate('()=>__btn(3, 12, 0)'); pg.wait_for_timeout(80)
    check('d-pad up on second pad moves focus', pg.evaluate(FOC), 'seg-ai:5')
    pg.evaluate('()=>{ document.querySelector("#b-drive").focus(); __btn(1, 0, 1); }'); pg.wait_for_timeout(120); pg.evaluate('()=>__btn(1, 0, 0)'); pg.wait_for_timeout(200)
    check('A starts the race', pg.evaluate('()=>[window.__sd.state, window.__sd.cars.filter(c => c.human).length]'), ['drive', 3])
    pg.evaluate('()=>{ window.__sd.simulate(4); __pads[3].buttons[7].value = 1; __pads[3].axes[0] = 1; window.__sd.simulate(.2); }')
    check('pad in slot 2 drives player 2 only', pg.evaluate('()=>window.__sd.cars.slice(0, 3).map(c => [c.input.gas, Math.round(c.input.steer)])'), [[0, 0], [1, 1], [0, 0]])
    pg.evaluate('()=>{ __pad(1, false); }'); pg.wait_for_timeout(120)
    check('unplugging pad 1 mid-race keeps pad 2 on player 2', pg.evaluate('()=>{ window.__sd.simulate(.2); return window.__sd.cars.slice(0, 3).map(c => c.input.gas); }'), [0, 1, 0])
    pg.evaluate('()=>__btn(3, 9, 1)'); pg.wait_for_timeout(120); pg.evaluate('()=>__btn(3, 9, 0)'); pg.wait_for_timeout(80); check('Start pauses', pg.evaluate('()=>window.__sd.state'), 'paused')
    pg.screenshot(path=os.path.join(out, 'func-pause-pads.png'))
    pg.evaluate('()=>__btn(3, 1, 1)'); pg.wait_for_timeout(120); pg.evaluate('()=>__btn(3, 1, 0)'); pg.wait_for_timeout(80); check('B resumes', pg.evaluate('()=>window.__sd.state'), 'drive')
    # reload: choices and track come back
    pg.reload(); pg.wait_for_timeout(1500)
    check('choices restored after reload', pg.evaluate('()=>{ const c = window.__sd.cfg; return [c.players, c.laps, c.difficulty, c.ai]; }'), [3, 5, 2, 5])
    cx.close(); b.close()
print('\n'.join(logs[:20]) or 'no console errors'); print('%d failed' % len(fails))
sys.exit(1 if fails or any('PAGEERROR' in l for l in logs) else 0)
