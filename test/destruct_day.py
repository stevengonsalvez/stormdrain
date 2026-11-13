"""Destructible scenery, daylight and landmarks: runs against a built page.
Pushes a synthetic sunlit airfield track that carries def.landmarks (control tower, tail fins, hangar, an unknown kind,
one array-shaped pos with no s), checks the collapsible versions are built and fall across the track, and photographs them.
Usage: python3 test/destruct_day.py BUILT_HTML ABS_OUTDIR [all|shots|checks]. Exits 1 on a failed check, page error or NaN."""
import sys, json, os
from playwright.sync_api import sync_playwright
html = os.path.abspath(sys.argv[1]); out = os.path.abspath(sys.argv[2]); mode = sys.argv[3] if len(sys.argv) > 3 else 'all'
os.makedirs(out, exist_ok=True); page = os.path.join(out, 'stormdrain-day-page.html')
open(page, 'w').write('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>' + open(html).read() + '</body></html>')

SETUP = '''() => {
  const SD = window.__sd, V3 = THREE.Vector3, PI = Math.PI;
  SD.trackDefs.push({ id: 'daytest', name: 'DAY TEST', upright: true, ground: 0, theme: { ...SD.trackDefs[0].theme, rain: 0, storm: 0, exposure: 1, bloom: .35 }, // night world set, daylight switches
    pts: [[-200, .3, 0, 64, .3, 'RUNWAY', 'flat'], [250, .3, 0, 64, .3], [420, .3, 60, 16, 1.2, 'HALF PIPE', 'walls'], [520, .3, 200, 16, 1.2], [420, .3, 340, 16, 1.2],
      [250, .3, 342, 10.5, PI, 'HULL', 'closed'], [60, .3, 342, 10.5, PI], [-80, .3, 342, 30, .8, 'DUNE', 'sand'], [-230, .3, 342, 30, .8], [-380, .3, 171, 28, .85, 'BERM', 'sand']],
    landmarks: [
      { kind: 'tower', pos: new V3(100, 0, -45), s: 300, h: 46 }, { kind: 'tailfin', pos: new V3(-50, 0, -34), s: 150, h: 20 },
      { kind: 'tailfin', pos: new V3(180, 0, 78), s: 380, h: 24 }, { kind: 'hangar', pos: new V3(520, 0, 200), h: 33 },
      { kind: 'windsock', pos: new V3(-150, 0, 384), h: 30 }, { kind: 'tailfin', pos: [-200, 0, 306], h: 18 }, { kind: 'tailfin', pos: new V3(90, 0, 342), h: 61 },
      { kind: 'watertower', pos: new V3(0, 0, 62), h: 54 }, { kind: 'broken' }, null] });
  SD.trackDefs.push({ id: 'cleartest', name: 'CLEAR TEST', upright: true, ground: 0, theme: SD.trackDefs[0].theme, clear: [[110, 420], [1250, 1420]],
    pts: [[-200, .3, 0, 64, .3, 'A', 'a'], [250, .3, 0, 64, .3], [420, .3, 170, 20, 1.1, 'B', 'b'], [250, .3, 342, 30, .8, 'C', 'c'], [-200, .3, 342, 30, .8], [-380, .3, 171, 28, .85, 'D', 'd']] });
  SD.loadTrack(SD.trackDefs.length - 1); window.__clear = SD.targets.map(t => Math.round(t.ds.s)); SD.trackDefs.pop();
  window.__k = SD.trackDefs.length - 1; SD.loadTrack(window.__k);
  const g = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), new THREE.MeshStandardMaterial({ color: 0xb79567, roughness: .95 })); g.rotation.x = -PI / 2; g.position.y = -.05; SD.track.group.add(g); // stand-in desert floor
  for (const o of SD.track.group.children) if (o.isInstancedMesh && o.count === 240) o.visible = false; // night skyline off
  const T = SD.track; window.__cam = null;
  SD.on('view', v => { const c = window.__cam; if (!c) return; v.cam.position.copy(c.pos); v.cam.up.set(0, 1, 0); v.cam.lookAt(c.look); v.cam.fov = c.fov || 62; v.cam.updateProjectionMatrix(); });
  window.__park = (s, th) => { const c = SD.cars[0]; c.s = ((s % T.len) + T.len) % T.len; c.th = th || 0; c.vs = 0; c.vl = 0; c.psi = 0; c.on = true; c.input.gas = 0; SD.simulate(.05); };
  window.__look = (k, back, up, fov) => { const t = SD.targets[k], S = t.ds, f = T.at(S.s - back, T.mk()); const pos = f.p.clone().addScaledVector(f.n, up); const look = S.probes[1].clone(); window.__cam = { pos, look, fov }; window.__park(S.s - back - 40, 0); };
  window.__nan = () => { for (const c of SD.cars) if (!isFinite(c.pos.x + c.pos.y + c.pos.z + c.s + c.th + c.psi + c.total + c.vel.x + c.vel.y + c.vel.z)) return true; return false; };
  window.__mine = () => SD.hazards.filter(h => h.kind === 'debris');
  window.__boom = k => { const S = SD.targets[k].ds, i = S.i; SD.emit('explosion', T.P[i].clone().addScaledVector(T.N[i], 1), 8, null); }; // an eel-sized blast on the track floor beside it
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
    pg.goto('file://' + page); pg.wait_for_timeout(2000); pg.evaluate(SETUP); pg.click('#b-drive'); pg.wait_for_timeout(400)
    fresh = 'k => { const SD = window.__sd; SD.setupRace(1, 7); SD.simulate(3.6); }'
    pg.evaluate(fresh, 0)
    lst = pg.evaluate('() => window.__sd.targets.map((t, k) => ({ k, kind: t.kind, type: t.ds.type, lm: t.ds.lm, far: Math.round(t.ds.far), top: Math.round(t.ds.top), show: t.ds.show, aim: +t.ds.aim.toFixed(2), s: Math.round(t.ds.s) }))')
    print(json.dumps(lst)); lms = [e for e in lst if e['lm']]
    check('eight landmarks built, bad entries skipped', len(lms) == 8, len(lms)); check('kinds kept', [e['kind'] for e in lms] == ['tower', 'tailfin', 'tailfin', 'hangar', 'windsock', 'tailfin', 'tailfin', 'watertower'])
    check('unknown kind falls back to a generic tower', lms[4]['type'] == 'generic'); check('types follow where the landmark stands', [e['type'] for e in lms] == ['ctower', 'tailfin', 'tailfin', 'shed', 'generic', 'tailfin', 'rooffin', 'wtower'], [e['type'] for e in lms])
    clr = pg.evaluate('() => window.__clear'); check('procedural sites stay inside track.clear', len(clr) >= 2 and all(110 <= x <= 420 or 1250 <= x <= 1420 for x in clr), clr)
    check('tallest landmark is the showpiece', [e['kind'] for e in lst if e['show']] == ['watertower'], [e['k'] for e in lst if e['show']])
    env = pg.evaluate('() => !!(window.__sd.env && window.__sd.env.rain === 0)'); check('daylight env active', env)

    if mode in ('all', 'shots'):
        for e in lst:
            pg.evaluate('k => window.__look(k, 95, 12)', e['k']); pg.wait_for_timeout(600); shot('day-intact-%d-%s' % (e['k'], e['type']))
        for name, k in (('ctower', 0), ('tailfin', 1), ('farfin', 2), ('shed', 3), ('rooffin', 6), ('wtower', 7)):
            for i, ms in enumerate((500, 1300, 2100, 3000, 4400)):
                pg.evaluate(fresh, 0); pg.evaluate('k => window.__look(k, 110, 16)', k); pg.wait_for_timeout(350); pg.evaluate('k => window.__boom(k)', k); pg.wait_for_timeout(ms); shot('day-%s-fall-%d' % (name, i))
            pg.wait_for_timeout(1500); pg.evaluate('k => window.__look(k, 55, 7, 75)', k); pg.wait_for_timeout(500); shot('day-%s-debris' % name)
        pg.evaluate('() => { window.__cam = null; }')

    if mode in ('all', 'checks'):
        r = pg.evaluate('''() => { const SD = window.__sd, o = { per: [], hot: 0, fire: 0 }, D = SD.track.dsSet, col = D.mesh[2].instanceColor.array;
          SD.setupRace(1, 7); SD.simulate(3.6); SD.cars[0].auto = true;
          for (const S of D.structs) for (const b of S.bodies) for (const p of b.parts) if (p.kind === 2) { const m = Math.max(col[p.idx * 3], col[p.idx * 3 + 1], col[p.idx * 3 + 2]); if (p.fire) o.fire = Math.max(o.fire, m); else o.hot = Math.max(o.hot, m); }
          for (let k = 0; k < SD.targets.length; k++) { SD.setupRace(1, 7); SD.simulate(3.6); window.__boom(k); const dead = !SD.targets[k].alive, others = SD.targets.filter((t, j) => j !== k && !t.alive).length; SD.simulate(7);
            const hz = window.__mine(); o.per.push({ k, dead, others, haz: hz.length, big: hz.filter(h => h.big).length, ok: hz.every(h => isFinite(h.s + h.th + h.r)) }); }
          SD.setupRace(1, 7); SD.simulate(3.6); for (const c of SD.cars) c.auto = true; SD.targets.forEach((t, k) => window.__boom(k)); let nan = false;
          for (let i = 0; i < 300 && !SD.race.done; i++) { SD.simulate(1); if (window.__nan()) nan = true; }
          o.nan = nan; o.done = SD.race.done; o.time = +SD.race.time.toFixed(1); o.left = window.__mine().length;
          SD.setupRace(1, 7); o.restored = SD.targets.every(t => t.alive && t.ds.st === 0) && window.__mine().length === 0;
          const day = SD.targets; SD.loadTrack(0); SD.setupRace(1, 7); o.night = SD.targets !== day && SD.targets.every(t => t.alive) && !(SD.env.rain === 0);
          const D0 = SD.track.dsSet, c0 = D0.mesh[2].instanceColor.array; let mx = 0; for (let i = 0; i < c0.length; i++) mx = Math.max(mx, c0[i]); o.nightHot = +mx.toFixed(2);
          SD.loadTrack(window.__k); SD.setupRace(1, 7); o.back = SD.targets === day && SD.targets.every(t => t.alive); return o; }''')
        print(json.dumps(r))
        check('daylight: no lamp above 1.0 (max)', r['hot'] <= 1.0, round(r['hot'], 2))
        check('every structure falls to a blast on the track beside it', all(e['dead'] for e in r['per']), [e['k'] for e in r['per'] if not e['dead']])
        check('every landmark leaves debris on the track', all(e['haz'] > 0 and e['ok'] for e in r['per']), [(e['k'], e['haz'], e['big']) for e in r['per']])
        check('race through all of it finishes, no NaN, debris gone', r['done'] and not r['nan'] and r['left'] == 0, [r['time'], r['left']])
        check('setupRace restores landmarks', r['restored']); check('night track keeps its glow after a day track', r['night'] and r['nightHot'] > 2, r['nightHot']); check('switching back keeps the landmark set', r['back'])

    fatal = pg.evaluate('()=>document.querySelector("#fatal").hidden ? "" : document.querySelector("#fatal").textContent')
    print('fatal:', fatal or 'none'); print('\n'.join(logs[:20]) or 'no console errors'); b.close()
    sys.exit(1 if (fails or fatal or any('PAGEERROR' in l for l in logs)) else 0)
