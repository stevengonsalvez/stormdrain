"""Audio check: (1) live run in headless Chrome for 1 and 4 players: every SD.sfx name plus bogus ones, sound toggle, pause, no page errors.
(2) offline renders of the same graph through SD.au in an OfflineAudioContext: no NaN, peak under 1.0, non-silent, engine centroid rises with speed.
Usage: python3 test/audio.py [outdir]   (run ./build.sh first; outdir must be absolute)."""
import sys, json, os, base64, tempfile
import numpy as np
from playwright.sync_api import sync_playwright
here = os.path.dirname(os.path.abspath(__file__)); out = sys.argv[1] if len(sys.argv) > 1 else tempfile.gettempdir()
page = os.path.join(out, 'stormdrain-audio.html'); fails = []
open(page, 'w').write('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>' + open(os.path.join(here, '..', 'stormdrain.html')).read() + '</body></html>')
NAMES = 'thump pickup missile lock explosion shield shieldHit mine shock surge collapse debris count go lap finish'.split()
def check(ok, msg):
    print(('ok   ' if ok else 'FAIL ') + msg)
    if not ok: fails.append(msg)

TAP = '''() => { const A = window.__sd.au, g = A.g; if (!g) return 'no graph'; const an = g.x.createAnalyser(); an.fftSize = 2048; g.clip.connect(an); window.__tap = an; window.__buf = new Float32Array(2048);
  window.__lvl = () => { an.getFloatTimeDomainData(window.__buf); let p = 0, s = 0, bad = 0; for (const v of window.__buf) { if (!isFinite(v)) bad++; p = Math.max(p, Math.abs(v)); s += v * v; } return { peak: p, rms: Math.sqrt(s / 2048), bad }; }; return 'ok'; }'''
def sample(pg, secs):  # poll the output tap, return max peak, mean rms, bad sample count
    pk = 0; rms = []; bad = 0
    for _ in range(int(secs / .1)):
        pg.wait_for_timeout(100); l = pg.evaluate('() => window.__lvl()'); pk = max(pk, l['peak']); rms.append(l['rms']); bad += l['bad']
    return pk, sum(rms) / len(rms), bad

def live(b, players):
    pg = b.new_page(viewport={'width': 1280, 'height': 720}); logs = []
    pg.on('console', lambda m: logs.append(m.type + ': ' + m.text) if m.type in ('error', 'warning') else None); pg.on('pageerror', lambda e: logs.append('PAGEERROR: ' + str(e)))
    pg.goto('file://' + page); pg.wait_for_timeout(1500)
    pre = pg.evaluate('() => { window.__sd.sfx("explosion", 1); window.__sd.sfx("nope"); return window.__sd.au.stats(); }')
    check(pre['state'] == 'none', '%dp: no AudioContext before the Race click (state %s)' % (players, pre['state']))
    pg.click('#seg-players button[data-n="%d"]' % players); pg.click('#b-drive'); pg.wait_for_timeout(700)
    check(pg.evaluate(TAP) == 'ok', '%dp: graph built after Race' % players)
    st = pg.evaluate('() => window.__sd.au.stats()'); check(st['state'] == 'running', '%dp: context running (%s)' % (players, st['state']))
    pg.evaluate('() => { const SD = window.__sd; for (const c of SD.cars) if (c.human) c.auto = true; }')
    pk, rms, bad = sample(pg, 5.5)  # countdown ticks, go, launch
    st = pg.evaluate('() => window.__sd.au.stats()')
    check(st['players'] == min(players, 4) and st['rivals'] >= 1, '%dp: %d player voices and %d rival voices plugged' % (players, st['players'], st['rivals']))
    check(bad == 0 and rms > 1e-3 and pk < 1, '%dp: racing output peak %.3f mean rms %.4f' % (players, pk, rms))
    pans = pg.evaluate('() => window.__sd.au.g.pl.filter(v => v.plug).map(v => +v.P.pan.v.toFixed(3))')
    check(len(set(pans)) == len(pans) and (players == 1) == (pans == [0]), '%dp: engine pans by view %s' % (players, pans))
    FRAMES = 'const frames = async (n, f) => { let m = null; for (let k = 0; k < n; k++) { await new Promise(r => requestAnimationFrame(r)); const v = f(); if (!m || v[0] > m[0]) m = v; } return m; };'
    scr = pg.evaluate('async () => { ' + FRAMES + ' const SD = window.__sd, c = SD.cars[0], tr = SD.track; SD.sfx("thump"); c.on = true; c.s = 100; c.vs = 60; c.th = tr.A[Math.floor(100 / tr.ds)] - .001; c.vl = 14; return (await frames(4, () => [SD.au.g.pl[0].P.sg.v]))[0]; }')
    env = pg.evaluate('async () => { ' + FRAMES + ' const SD = window.__sd, c = SD.cars[0], tr = SD.track, g = SD.au.g, P = g.pl[0].P; let i = 0; while (tr.A[i] < 3.13 || tr.A[i + 40] < 3.13) i++; c.on = true; c.s = (i + 20) * tr.ds; c.th = 3.1; c.vl = 0; c.vs = 85; c.psi = 0; return await frames(4, () => [P.hg.v, P.wet.v, P.dry.v, g.amb.drone.v, c.on, +c.th.toFixed(2)]); }')
    check(scr > .05, '%dp: lip hit raises the scrape layer (%.3f)' % (players, scr))
    check(env[0] > .3 and env[1] > .4 and env[3] > 0, '%dp: ceiling tone %.2f, reverb send %.2f (dry %.2f), drone %.2f in a closed pipe [on %s th %s]' % (players, env[0], env[1], env[2], env[3], env[4], env[5]))
    # every agreed name with and without a position, plus junk that must not throw
    r = pg.evaluate('''async (names) => { const SD = window.__sd, c = SD.cars[0], far = c.pos.clone().addScaledVector(c.t, 60), thrown = [];
      const junk = ['bogus', '', undefined, null, 42, '__proto__', 'constructor', 'toString'];
      for (const n of names.concat(junk)) { for (const args of [[n], [n, .8, c.pos], [n, 1.5, far], [n, NaN, { x: NaN, y: 0, z: 0 }], [n, -3, null]]) { try { SD.sfx(...args); } catch (e) { thrown.push(String(n) + ': ' + e.message); } }
        await new Promise(r => setTimeout(r, 130)); }
      for (let k = 0; k < 400; k++) SD.sfx(names[k % names.length], 1.5, c.pos); // pile-up
      return { thrown, stats: SD.au.stats() }; }''', NAMES)
    check(not r['thrown'] and r['stats']['errs'] == 0, '%dp: SD.sfx never threw (%s, internal errs %d)' % (players, r['thrown'] or 'none', r['stats']['errs']))
    check(r['stats']['busy'] <= 10, '%dp: pile-up of 400 calls left %d strips busy' % (players, r['stats']['busy']))
    pk, rms, bad = sample(pg, 3); check(bad == 0 and pk < 1, '%dp: after pile-up peak %.3f mean rms %.4f' % (players, pk, rms))
    pg.keyboard.press('m'); pg.wait_for_timeout(250); l = pg.evaluate('() => window.__lvl()'); pg.wait_for_timeout(600); st = pg.evaluate('() => window.__sd.au.stats()')
    btn = pg.evaluate('() => [document.querySelector("#b-sound").textContent, document.querySelector("#b-sound").getAttribute("aria-pressed")]')
    check(l['rms'] < 2e-3 and st['state'] == 'suspended' and btn == ['Sound off', 'false'], '%dp: sound off -> rms %.5f, context %s, button %s' % (players, l['rms'], st['state'], btn))
    pg.keyboard.press('m'); pg.wait_for_timeout(700); st = pg.evaluate('() => window.__sd.au.stats()'); pk, rms, bad = sample(pg, 1)
    check(st['state'] == 'running' and rms > 1e-3, '%dp: sound on -> context %s, rms %.4f' % (players, st['state'], rms))
    pg.keyboard.press('p'); pg.wait_for_timeout(250); l = pg.evaluate('() => window.__lvl()'); pg.wait_for_timeout(600); st = pg.evaluate('() => [window.__sd.state, window.__sd.au.stats().state]')
    pg.evaluate('() => window.__sd.sfx("explosion", 1.5)')
    check(l['rms'] < 2e-3 and st == ['paused', 'suspended'], '%dp: paused -> rms %.5f, %s' % (players, l['rms'], st))
    pg.keyboard.press('p'); pg.wait_for_timeout(700); st = pg.evaluate('() => [window.__sd.state, window.__sd.au.stats().state]'); pk, rms, bad = sample(pg, 1)
    check(st == ['drive', 'running'] and rms > 1e-3, '%dp: resumed -> %s, rms %.4f' % (players, st, rms))
    # restart twice and go back to the title: the graph must survive and the title must be quieter
    pg.evaluate('() => { const SD = window.__sd; SD.setupRace(SD.cfg.players, 4); SD.layout(SD.cfg.players); SD.simulate(6); for (const c of SD.cars) c.auto = true; }'); pg.wait_for_timeout(1500)
    pk, drive_rms, bad = sample(pg, 1.5)
    pg.keyboard.press('p'); pg.wait_for_timeout(200); pg.click('#b-quit'); pg.wait_for_timeout(1500); st = pg.evaluate('() => window.__sd.au.stats()'); pk, title_rms, bad = sample(pg, 2)
    check(st['players'] == 0 and st['state'] == 'running' and 1e-4 < title_rms < drive_rms, '%dp: title ambience rms %.4f under race rms %.4f, player voices %d' % (players, title_rms, drive_rms, st['players']))
    HIDE = '(h) => { Object.defineProperty(document, "hidden", { configurable: true, get: () => h }); document.dispatchEvent(new Event("visibilitychange")); }'
    pg.evaluate(HIDE, True); pg.wait_for_timeout(600); hid = pg.evaluate('() => window.__sd.au.stats().state'); pg.evaluate(HIDE, False); pg.wait_for_timeout(900); vis = pg.evaluate('() => window.__sd.au.stats().state')
    check(hid == 'suspended' and vis == 'running', '%dp: hidden tab -> %s, visible again -> %s' % (players, hid, vis))
    th = pg.evaluate('() => window.__sd.au.g.thEnd'); check(th > 0, '%dp: lightning scheduled thunder (ends at context time %.1f s)' % (players, th))
    fatal = pg.evaluate('()=>document.querySelector("#fatal").hidden ? "" : document.querySelector("#fatal").textContent')
    check(not fatal and not logs, '%dp: no fatal, no console errors or warnings (%s)' % (players, (fatal + ' ' + ' | '.join(logs[:5])).strip() or 'clean')); pg.close()

RENDER = '''async (sc) => { const A = window.__sd.au, sr = 48000, x = new OfflineAudioContext(2, Math.round(sr * sc.secs), sr), g = A.build(x); g.master.gain.value = sc.master === undefined ? A.level : sc.master;
  const at = (k, t) => { let i = 0; while (i < k.length - 2 && t >= k[i + 1][0]) i++; const a = k[i], b = k[i + 1] || a, f = b === a ? 0 : Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0]))); return a.map((v, j) => v + (b[j] - v) * f); };
  (sc.voices || []).forEach((k, n) => { const v = g.pl[n]; A.plug(g, v, true); for (let t = 0; t < sc.secs; t += 1 / 60) { const p = at(k, t); A.drive(v, p[1], p[2], p[3] > .5, p[4] > .5, p[5], p[6], p[7], p[8], p[9], t, 1 / 60); } });
  (sc.rivals || []).forEach((k, n) => { const v = g.rv[n]; A.plug(g, v, true); for (let t = 0; t < sc.secs; t += 1 / 60) { const p = at(k, t); A.rival(v, p[1], p[2], p[3], p[4], p[5], 1, t, .06); } });
  for (const s of sc.shots || []) A.fire(g, s[0], s[1], s[2], s[3] || 0, s[4] || 0);
  if (sc.amb) { g.amb.rain.p.value = sc.amb[0]; g.amb.drone.p.value = sc.amb[1]; }
  if (sc.thunder) A.thunder(g, sc.thunder[0], sc.thunder[1]);
  const buf = await x.startRendering(), b64 = d => { const u = new Uint8Array(d.buffer); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); };
  return [b64(buf.getChannelData(0)), b64(buf.getChannelData(1))]; }'''
def render(pg, sc):
    L, R = [np.frombuffer(base64.b64decode(c), dtype=np.float32) for c in pg.evaluate(RENDER, sc)]; return L, R
def stats(L, R, t0=0, t1=None, sr=48000):
    a, b = int(t0 * sr), int(t1 * sr) if t1 else len(L); l, r = L[a:b].astype(np.float64), R[a:b].astype(np.float64); m = (l + r) / 2
    sp = np.abs(np.fft.rfft(m * np.hanning(len(m)))) ** 2; f = np.fft.rfftfreq(len(m), 1 / sr)
    return { 'nan': int(np.sum(~np.isfinite(L)) + np.sum(~np.isfinite(R))), 'peak': float(max(np.max(np.abs(l)), np.max(np.abs(r)))), 'rms': float(np.sqrt((np.mean(l * l) + np.mean(r * r)) / 2)), 'centroid': float(np.sum(f * sp) / max(np.sum(sp), 1e-30)) }
def kf(sp, gas, boost=0, on=1, ceil=0, scr=0, wet=0, pan=0, lvl=1): return [sp, gas, boost, on, ceil, scr, wet, pan, lvl]

def offline(b):
    pg = b.new_page(); pg.goto('file://' + page); pg.wait_for_timeout(1200); res = {}
    print('\n-- engine, one player, full throttle, steady speed (measured over the last 1.5 s of 3 s) --'); cents = []
    for sp in (10, 35, 65, 97):
        L, R = render(pg, { 'secs': 3, 'voices': [[[0] + kf(sp, 1), [3] + kf(sp, 1)]] }); s = stats(L, R, 1.5); cents.append(s['centroid']); res['engine_%d' % sp] = s
        print('  %3d m/s  peak %.3f  rms %.4f (%.1f dBFS)  centroid %.0f Hz  nan %d' % (sp, s['peak'], s['rms'], 20 * np.log10(s['rms'] + 1e-12), s['centroid'], s['nan']))
        check(s['nan'] == 0 and s['peak'] < 1 and s['rms'] > .01, 'engine at %d m/s is finite, under 1.0 and audible' % sp)
    check(all(a < b for a, b in zip(cents, cents[1:])), 'engine spectral centroid rises with speed: ' + ' < '.join('%.0f' % c for c in cents))
    print('\n-- engine layers at 80 m/s --')
    for name, k in (('cruise', kf(80, 1)), ('liftoff', None), ('afterburner', kf(80, 1, boost=1)), ('ceiling+pipe', kf(80, 1, ceil=1, wet=1)), ('lip scrape', kf(80, 1, scr=1)), ('airborne', kf(80, 0, on=0))):
        keys = [[0] + kf(80, 1), [1.5] + kf(80, 1), [1.52] + kf(78, 0), [3] + kf(60, 0)] if k is None else [[0] + k, [3] + k]
        L, R = render(pg, { 'secs': 3, 'voices': [keys] }); s = stats(L, R, 1.6, 2.6); res['layer_' + name] = s
        print('  %-13s peak %.3f  rms %.4f  centroid %.0f Hz' % (name, s['peak'], s['rms'], s['centroid'])); check(s['nan'] == 0 and s['peak'] < 1 and s['rms'] > .005, 'engine layer %s ok' % name)
    print('\n-- rival pass: closing at 40 m/s then pulling away (doppler 1.21 -> .85) --')
    L, R = render(pg, { 'secs': 3, 'rivals': [[[0, .8, 80, 1.21, -.6, 0], [1.45, .8, 9, 1.21, -.2, 0], [1.55, .8, 9, .85, .2, 0], [3, .8, 80, .85, .6, 0]]] })
    a, m, z = stats(L, R, .2, 1.2), stats(L, R, 1.2, 1.8), stats(L, R, 2, 3); res['rival_pass'] = { 'approach': a, 'near': m, 'depart': z }
    print('  approach rms %.4f centroid %.0f | alongside rms %.4f | depart rms %.4f centroid %.0f' % (a['rms'], a['centroid'], m['rms'], z['rms'], z['centroid']))
    check(m['rms'] > a['rms'] * 2 and m['rms'] > z['rms'] * 2 and m['peak'] < 1, 'rival is loudest alongside')
    print('\n-- one-shots, gain 1, dry, alone --'); sig = {}
    for n in NAMES + ['bump', 'bogus']:
        L, R = render(pg, { 'secs': 3.2, 'shots': [[n, 1, .05]] }); s = stats(L, R); m = np.abs((L + R) / 2); live_s = float(np.sum(m > .003) / 48000); res['shot_' + n] = dict(s, dur=live_s); sig[n] = (round(s['centroid']), round(live_s, 2))
        print('  %-10s peak %.3f  rms %.4f  centroid %5.0f Hz  audible %.2f s' % (n, s['peak'], s['rms'], s['centroid'], live_s))
        check(s['nan'] == 0 and .02 < s['peak'] < 1 and float(np.max(m[-2400:])) < 1e-3, 'one-shot %s is finite, audible, under 1.0 and ends in silence' % n)
    check(len(set(sig[n] for n in NAMES)) == len(NAMES), 'all %d agreed one-shots have distinct (centroid, length) signatures' % len(NAMES))
    check(res['shot_bogus']['peak'] < res['shot_thump']['peak'] * .5, 'unknown name is a quiet blip')
    print('\n-- ambience --')
    for name, sc in (('rain', { 'secs': 3, 'amb': [.14, 0] }), ('pipe drone', { 'secs': 3, 'amb': [0, .35] }), ('thunder', { 'secs': 6, 'thunder': [.2, 1] })):
        L, R = render(pg, sc); s = stats(L, R, .3); res['amb_' + name] = s; print('  %-10s peak %.3f  rms %.4f  centroid %.0f Hz' % (name, s['peak'], s['rms'], s['centroid'])); check(s['nan'] == 0 and s['peak'] < 1 and s['rms'] > .002, 'ambience %s ok' % name)
    print('\n-- worst case: 4 boosting engines in a pipe, 3 rivals alongside, thunder, 8 strips of explosions and collapses at gain 1.5 --')
    v = [[[0] + kf(100, 1, 1, 1, 1, 1, 1, p, .5), [4] + kf(100, 1, 1, 1, 1, 1, 1, p, .5)] for p in (-.4, -.3, .3, .4)]
    L, R = render(pg, { 'secs': 4, 'voices': v, 'rivals': [[[0, 1, 9, 1, 0, 1], [4, 1, 9, 1, 0, 1]]] * 3, 'amb': [.14, .35], 'thunder': [.5, 1], 'shots': [[('explosion', 'collapse')[k % 2], 1.5, 1 + k * .01, 0, 1] for k in range(8)] })
    s = stats(L, R); res['worst'] = s; print('  peak %.3f  rms %.4f  nan %d' % (s['peak'], s['rms'], s['nan'])); check(s['nan'] == 0 and s['peak'] < 1, 'worst-case mix stays under 1.0 after the limiter (peak %.3f)' % s['peak'])
    json.dump(res, open(os.path.join(out, 'audio-numbers.json'), 'w'), indent=1); pg.close()

with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', args=['--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'])
    for n in (1, 3, 4): live(b, n)
    offline(b); b.close()
print('\n%d failed' % len(fails) if fails else '\nall audio checks passed'); sys.exit(1 if fails else 0)
