"""Weapons test: boots the built page in headless Chrome, forces each item onto a car, checks the effect, screenshots it mid-flight,
measures what a hit costs the victim, then runs a full 3-lap race with every car firing on sight.
Usage: python3 test/weapons.py [outdir=/tmp] [quick]   (run ./build.sh first). Exits 1 on any failed check, page error or NaN."""
import sys, json, os, tempfile
from playwright.sync_api import sync_playwright
here = os.path.dirname(os.path.abspath(__file__))
out = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else tempfile.gettempdir(); mode = sys.argv[2] if len(sys.argv) > 2 else 'full'; quick = mode != 'full'
os.makedirs(out, exist_ok=True); page = os.path.join(out, 'stormdrain-page.html')
open(page, 'w').write('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>' + open(os.path.join(here, '..', 'stormdrain.html')).read() + '</body></html>')
fails = []
def check(ok, msg, detail=''):
    print(('  ok   ' if ok else '  FAIL ') + msg + (' ' + str(detail) if detail != '' else ''))
    if not ok: fails.append(msg)

HELPERS = '''() => {
  const SD = window.__sd; let sd = 12345; Math.random = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  const ev = { hit: [], absorb: [], explosion: [], pickup: [], fire: [], sfx: {} }, press = {}; let all = false;
  SD.on('hit', (c, o, k) => ev.hit.push({ c: c.id, o: o ? o.id : -1, k, t: SD.race.time })); SD.on('absorb', (c, o, k) => ev.absorb.push({ c: c.id, k }));
  SD.on('explosion', (p, r, o) => ev.explosion.push({ r, o: o ? o.id : -1, t: SD.race.time, bad: !isFinite(p.x + p.y + p.z) }));
  SD.on('pickup', (c, id) => ev.pickup.push({ c: c.id, id })); SD.on('fire', (c, id) => ev.fire.push({ c: c.id, id }));
  // scenarios below are scripted against a passive field: pin the lane-holding baseline driver (test/race.py covers the real AI)
  SD.aiDrive = c => { const inp = c.input; inp.steer = Math.max(-1, Math.min(1, (Math.max(-.5, Math.min(.5, (c.lane - c.th) * .5)) - c.psi) * 3)); inp.gas = 1; inp.brake = 0; inp.boost = false; inp.fire = false; c.power = 1; };
  const sfx0 = SD.sfx; SD.sfx = (n, g, p) => { ev.sfx[n] = (ev.sfx[n] || 0) + 1; return sfx0(n, g, p); };
  SD.on('drive', () => { for (const c of SD.cars) { if (press[c.id] > 0) { c.input.fire = true; press[c.id]--; } else if (all) c.input.fire = !!c.item; } });
  const gap = (a, b) => ((b - a + SD.track.len / 2) % SD.track.len + SD.track.len) % SD.track.len - SD.track.len / 2;
  const bad = () => SD.cars.some(c => !isFinite(c.pos.x + c.pos.y + c.pos.z + c.s + c.th + c.psi + c.total + c.vel.x + c.vel.y + c.vel.z));
  window.T = { ev, gap, bad,
    clear() { for (const k of ['hit', 'absorb', 'explosion', 'pickup', 'fire']) ev[k].length = 0; },
    race(realtime) { SD.setupRace(1, 7); SD.layout(1); SD.state = realtime ? 'drive' : 'paused'; SD.simulate(3.4); SD.cars[0].auto = true; T.clear(); return SD.cars[0]; },
    press(c, id) { if (id) c.item = id; press[c.id] = 3; },
    all(on) { all = on; },
    until(fn, max) { for (let i = 0; i < max * 120; i++) { SD.simulate(1 / 120); if (fn()) return true; } return false; },
    snap() { return { cars: SD.cars.map(c => { const o = {}; for (const k in c) { const v = c[k]; if (v && (v.isVector3 || v.isQuaternion)) o[k] = v.clone(); else if (v === null || typeof v !== 'object') o[k] = v; } o.input = Object.assign({}, c.input); return o; }),
      race: Object.assign({}, SD.race, { order: SD.race.order.slice() }), locked: SD.locked, pk: SD.pickups.map(p => [p.on, p.t]) }; },
    restore(S) { SD.cars.forEach((c, i) => { const o = S.cars[i]; for (const k in o) { const v = o[k]; if (k === 'input') Object.assign(c.input, v); else if (v && (v.isVector3 || v.isQuaternion)) c[k].copy(v); else c[k] = v; } });
      Object.assign(SD.race, S.race, { order: S.race.order.slice() }); SD.locked = S.locked; SD.pickups.forEach((p, i) => { p.on = S.pk[i][0]; p.t = S.pk[i][1]; }); },
  };
}'''
COST = '''(K) => { const SD = window.__sd, out = []; K = K || {}; const dense = K.dense; delete K.dense; Object.assign(SD.wp.K, K);
  const dl = []; for (let i = 0; i < (dense || 0); i++) dl.push([4 + i * 43 / dense, null, (i * 3) % 8]);
  for (const [t0, lane, who] of dense ? dl : [[5, null, 3], [9, null, 0], [9, 3.1, 4], [13, 1.6, 2], [17, null, 5], [20.5, null, 1], [22, null, 6], [24, null, 3], [29, null, 0], [35, -2.6, 2], [38, null, 7], [41, null, 4], [11, -1.5, 1], [33, null, 5]]) {
    T.race(); const c = SD.cars[who], lane0 = c.lane; if (lane !== null) { SD.simulate(Math.max(0, t0 - 5)); c.lane = lane; SD.simulate(Math.min(5, t0)); c.lane = lane0; } else SD.simulate(t0);
    const S = T.snap(), sect = SD.track.names[SD.track.sect[c.i]][0], th = c.th, v0 = c.vF;
    SD.simulate(7); const ctrl = c.total, vEnd = c.vF; T.restore(S); SD.wp.hit(c, 1, null, 'test'); let air = 0, vmin = 999; for (let i = 0; i < 840; i++) { SD.simulate(1 / 120); if (!c.on) air += 1 / 120; else vmin = Math.min(vmin, c.vF); }
    out.push({ t0, sect, th: +th.toFixed(2), v0: Math.round(v0), cost: +((ctrl - c.total) / vEnd).toFixed(2), air: +air.toFixed(2), vmin: Math.round(vmin) });
  } return out; }'''
FREEZE = 'async () => { await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); window.__sd.state = "paused"; }'

with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', args=['--ignore-gpu-blocklist'])
    pg = b.new_page(viewport={'width': 1280, 'height': 720}); logs = []
    pg.on('console', lambda m: logs.append(m.type + ': ' + m.text) if m.type in ('error', 'warning') else None); pg.on('pageerror', lambda e: logs.append('PAGEERROR: ' + str(e)))
    pg.goto('file://' + page); pg.wait_for_timeout(1500)
    pg.click('#seg-players button[data-n="1"]'); pg.click('#b-drive'); pg.wait_for_timeout(400); pg.evaluate(HELPERS)
    def shot(name, trigger, settle=700):
        """let real frames run so the camera settles, run the trigger, let two frames draw it, freeze, screenshot"""
        pg.evaluate('() => { window.__sd.state = "drive"; }'); pg.wait_for_timeout(settle); r = pg.evaluate(trigger); pg.evaluate(FREEZE); pg.screenshot(path=os.path.join(out, name + '.png')); return r

    if mode == 'sweep':  # tuning aid: python3 test/weapons.py out sweep '[{"brake": .8}, ...]'
        for K in json.loads(sys.argv[3]):
            r = pg.evaluate(COST, K); cs = [x['cost'] for x in r]; lo = [x['cost'] for x in r if x['sect'] == 'THE SIPHON']; hi = [x['cost'] for x in r if x['sect'] != 'THE SIPHON']
            print(json.dumps(K), 'n %d min %.2f mean %.2f max %.2f | off-loop min %.2f mean %.2f max %.2f | siphon' % (len(cs), min(cs), sum(cs) / len(cs), max(cs), min(hi), sum(hi) / len(hi), max(hi)), lo)
        b.close(); sys.exit(0)
    print('pickups')
    r = pg.evaluate('''() => { const SD = window.__sd, P = SD.pickups.filter(p => !p.br), len = SD.track.len, rows = []; // rows on the main track: a route bait (p.br) is a single, counted apart
      for (const p of P) { const l = rows[rows.length - 1]; if (l && Math.abs(l.s - p.s) < 1e-6) l.th.push(+p.th.toFixed(2)); else rows.push({ s: p.s, th: [+p.th.toFixed(2)], A: +SD.track.at(p.s, SD.track.mk()).A.toFixed(2) }); }
      const gaps = rows.map((r, i) => (rows[(i + 1) % rows.length].s - r.s + len) % len);
      return { len, n: P.length, rows: rows.map(r => Math.round(r.s) + ' A' + r.A + ' [' + r.th + ']'), gaps: gaps.map(Math.round), sizes: rows.map(r => r.th.length), wall: P.filter(p => Math.abs(p.th) > 1.4).length, shape: Object.keys(P[0]).join(','), items: Object.entries(SD.items).map(e => e[0] + '=' + e[1].name) }; }''')
    print(json.dumps(r, indent=1))
    check(all(300 <= g <= 500 for g in r['gaps']), 'rows every 300 to 500 m', r['gaps']); check(all(3 <= s <= 4 for s in r['sizes']), 'rows of 3 or 4', r['sizes'])
    check(r['wall'] >= 4, 'pickups on walls and ceilings', r['wall']); check(len(r['items']) == 7, 'seven items registered', r['items'])
    r = pg.evaluate('''() => { const SD = window.__sd, c = T.race(), P = SD.pickups[0], keep = [P.s, P.pos.clone()], ids = SD.wp.ids, o = {};
      P.s = c.s; P.pos.copy(c.pos); SD.simulate(1 / 120); o.item = c.item; o.off = !P.on; o.ev = T.ev.pickup.length; P.s = keep[0]; P.pos.copy(keep[1]);
      SD.simulate(5.8); o.stillOff = !P.on; SD.simulate(.4); o.backOn = P.on; o.known = ids.includes(o.item); o.hud = SD.items[o.item].name;
      const dist = place => { const k = {}; c.place = place; for (let i = 0; i < 4000; i++) { const id = SD.wp.give(c); k[id] = (k[id] || 0) + 1; } return k; };
      o.first = dist(1); o.last = dist(8); c.item = null; return o; }''')
    print(json.dumps(r)); atk = lambda d: (d.get('eel', 0) + d.get('sluice', 0) + d.get('hammer', 0)) / 4000
    check(r['known'] and r['off'] and r['ev'] == 1, 'driving through a pickup gives an item', r['item']); check(r['stillOff'] and r['backOn'], 'pickup respawns after about 6 s')
    check(atk(r['last']) > atk(r['first']) + .3, 'back markers draw stronger items', '%.2f vs %.2f' % (atk(r['last']), atk(r['first'])))

    print('gutter eel')
    r = pg.evaluate('''() => { const SD = window.__sd, c = T.race(), o = {}; SD.simulate(2); T.press(c, 'eel'); SD.simulate(2 / 120); const e = SD.wp.eels.find(e => e.on);
      o.launched = SD.wp.stats().eels; o.item = c.item; o.target = e && e.target ? e.target.id : -1; o.warn = e && e.target ? e.target.warn : 0; o.gap0 = e && e.target ? T.gap(c.s, e.target.s) : 0;
      const ahead = SD.cars.filter(x => x !== c && T.gap(c.s, x.s) > 0).sort((a, b) => T.gap(c.s, a.s) - T.gap(c.s, b.s))[0]; o.nearestAhead = ahead ? ahead.id : -1;
      o.hit = T.until(() => T.ev.hit.length > 0, 7); o.t = SD.race.time; o.ev = T.ev.hit[0]; o.victimOff = o.ev ? !SD.cars.find(x => x.id === o.ev.c).on : false; o.drag = o.ev ? SD.cars.find(x => x.id === o.ev.c).drag : 0;
      o.expl = T.ev.explosion.length; o.left = SD.wp.stats().eels; o.ownerOn = c.on; o.warnAfter = SD.cars.map(x => x.warn); SD.simulate(.5); o.warnAfter = Math.max(...SD.cars.map(x => x.warn)); return o; }''')
    print(json.dumps(r))
    check(r['launched'] == 1 and r['item'] is None, 'firing launches one eel and spends the item'); check(r['target'] == r['nearestAhead'] and r['target'] >= 0, 'eel targets the nearest car ahead', r['target'])
    check(r['warn'] > 0, 'target car.warn is set', r['warn']); check(r['hit'] and r['ev']['k'] == 'eel' and r['ev']['c'] == r['target'] and r['victimOff'], 'eel blasts its target', r['ev'])
    check(r['drag'] > 0 and r['expl'] == 1 and r['left'] == 0 and r['warnAfter'] == 0, 'drag applied, explosion emitted, eel returned to pool, warn cleared')

    print('rocket and the second slot')
    r = pg.evaluate('''() => { const SD = window.__sd, c = T.race(), o = {}; SD.simulate(2); const L = SD.track.len, lead = SD.race.order[0] === c ? SD.race.order[1] : SD.race.order[0];
      const put = d => { c.s = ((lead.s + d) % L + L) % L; c.th = lead.th; c.lane = lead.lane; c.vs = lead.vs; c.vl = 0; c.psi = 0; SD.simulate(1 / 120); };
      put(-25); T.clear(); c.item2 = 'valve'; T.press(c, 'rocket'); SD.simulate(3 / 120); o.launched = T.ev.fire.filter(e => e.id === 'rocket' && e.c === c.id).length; o.slot1 = c.item; o.slot2 = c.item2;
      o.hit = T.until(() => T.ev.hit.length > 0, 1); o.ev = T.ev.hit[0]; o.lead = lead.id; o.me = c.id; c.item = null;
      SD.simulate(3); put(30); T.clear(); T.press(c, 'rocket'); SD.simulate(3); o.missHits = T.ev.hit.length; o.left = SD.wp.stats().eels;
      const P = SD.pickups[0], keep = [P.s, P.pos.clone()]; c.item = 'eel'; c.item2 = null; P.on = true; P.s = c.s; P.pos.copy(c.pos); SD.simulate(1 / 120); o.filled = c.item === 'eel' && !!c.item2;
      P.on = true; P.s = c.s; P.pos.copy(c.pos); SD.simulate(1 / 120); o.fullKeeps = P.on; P.s = keep[0]; P.pos.copy(keep[1]); c.item = c.item2 = null; return o; }''')
    print(json.dumps(r))
    check(r['launched'] == 1 and r['slot1'] == 'valve' and r['slot2'] is None, 'firing spends slot 1 and slot 2 moves up', [r['slot1'], r['slot2']])
    check(r['hit'] and r['ev']['k'] == 'rocket' and r['ev']['c'] != r['me'] and r['ev']['o'] == r['me'], 'rocket hits a car in its lane ahead', r['ev'])  # the pack is tight this early: any car in the lane counts
    check(r['missHits'] == 0 and r['left'] == 0, 'rocket with nothing ahead burns out', [r['missHits'], r['left']])
    check(r['filled'] and r['fullKeeps'], 'a second pickup fills slot 2, a third is left on the track')

    print('open sluice')
    r = pg.evaluate('''() => { const SD = window.__sd, c = T.race(), o = {}; SD.simulate(6); const S = T.snap(); SD.simulate(1.5); o.ctrl = c.vF; T.restore(S);
      T.press(c, 'sluice'); SD.simulate(.05); o.surge = c.surge; SD.simulate(1.45); o.vF = c.vF; o.item = c.item; return o; }''')
    print(json.dumps(r)); check(r['surge'] > 2.4 and r['item'] is None, 'surge applied', r['surge']); check(r['vF'] > r['ctrl'] + 8, 'surging car is faster than the same car without it', '%.1f vs %.1f' % (r['vF'], r['ctrl']))

    print('check valve')
    r = pg.evaluate('''() => { const SD = window.__sd, c = T.race(), o = {}; SD.simulate(5); T.press(c, 'valve'); SD.simulate(.1); o.shield = c.shield;
      o.blasted1 = SD.wp.hit(c, 1, null, 'test'); o.on1 = c.on; o.shield1 = c.shield; o.absorbed = T.ev.absorb.length === 1 && T.ev.hit.length === 0; SD.simulate(.7);
      o.blasted2 = SD.wp.hit(c, 1, null, 'test'); o.on2 = c.on; SD.simulate(.2); o.blasted3 = SD.wp.hit(c, 1, null, 'test'); return o; }''')
    print(json.dumps(r)); check(r['shield'] > 7.5, 'shield raised', r['shield']); check(not r['blasted1'] and r['on1'] and r['shield1'] == 0 and r['absorbed'], 'shield absorbs one hit and is spent')
    check(r['blasted2'] and not r['on2'], 'the next hit lands'); check(not r['blasted3'], 'a car that was just hit cannot be hit again at once')

    print('fatberg')
    r = pg.evaluate('''() => { const SD = window.__sd, me = T.race(), o = {}; SD.simulate(5); const lead = SD.race.order[0]; T.press(lead, 'fatberg'); SD.simulate(.05);
      const m = SD.hazards[0]; o.hazards = SD.hazards.length; o.kind = m && m.kind; o.owner = m && m.owner === lead; o.behind = m ? T.gap(lead.s, m.s) : 0; o.fields = m ? ['s', 'th', 'r', 'kind', 'pos', 'owner'].every(k => k in m) : false;
      o.hit = T.until(() => T.ev.hit.length > 0, 4); o.ev = T.ev.hit[0]; o.leadId = lead.id; o.left = SD.hazards.length; o.expl = T.ev.explosion.length;
      // owner immunity: park a fresh fatberg on its owner
      const c = T.race(); SD.simulate(5); T.press(c, 'fatberg'); SD.simulate(.03); const m2 = SD.hazards[0]; let t = 0, first = -1;
      for (let i = 0; i < 180 && first < 0; i++) { m2.s = c.s; m2.pos.copy(c.pos); SD.simulate(1 / 120); t += 1 / 120; if (T.ev.hit.length) first = t; }
      o.ownerHitAt = first; o.ownerEv = T.ev.hit[0]; return o; }''')
    print(json.dumps(r)); check(r['hazards'] == 1 and r['kind'] == 'mine' and r['owner'] and r['fields'] and -12 < r['behind'] < -2, 'mine dropped behind into SD.hazards', r['behind'])
    check(r['hit'] and r['ev']['k'] == 'mine' and r['ev']['c'] != r['leadId'] and r['left'] == 0 and r['expl'] == 1, 'a following car triggers it and it is removed', r['ev'])
    check(.95 < r['ownerHitAt'] < 1.1, 'owner is immune to their own mine for 1 s', r['ownerHitAt'])

    print('water hammer')
    r = pg.evaluate('''() => { const SD = window.__sd, c = T.race(), o = {}; SD.simulate(1.6); const near = SD.cars.filter(x => x !== c && x.pos.distanceTo(c.pos) < 30).map(x => x.id).sort(), far = SD.cars.filter(x => x !== c && x.pos.distanceTo(c.pos) >= 30).map(x => x.id);
      const mate = SD.cars.find(x => x !== c && x.pos.distanceTo(c.pos) < 22); SD.items.fatberg.use(mate); o.minesBefore = SD.wp.stats().mines;
      const eelCar = SD.cars[SD.cars.length - 1]; SD.items.eel.use(SD.cars.find(x => x !== c && x.pos.distanceTo(c.pos) < 16)); o.eelsBefore = SD.wp.stats().eels;
      T.press(c, 'hammer'); SD.simulate(2 / 120); o.near = near; o.far = far; o.victims = T.ev.hit.filter(h => h.k === 'hammer').map(h => h.c).sort(); o.eelsAfter = SD.wp.stats().eels; o.ownerOn = c.on;
      SD.simulate(.4); o.minesAfter = SD.wp.stats().mines; o.expl = T.ev.explosion.map(e => e.r); o.hazards = SD.hazards.length; return o; }''')
    print(json.dumps(r)); check(len(r['near']) >= 2 and r['victims'] == r['near'], 'blasts exactly the cars within 30 m', '%s of %d cars' % (r['victims'], len(r['near']) + len(r['far']) + 1))
    check(r['ownerOn'], 'owner unharmed'); check(r['minesBefore'] == 1 and r['minesAfter'] == 0 and r['hazards'] == 0 and len(r['expl']) >= 2, 'detonates mines', r['expl']); check(r['eelsBefore'] == 1 and r['eelsAfter'] == 0, 'kills incoming eels')

    print('cost of a hit (seconds lost against the same car unhit)')
    r = pg.evaluate(COST, None)
    for x in r: print('  ', json.dumps(x))
    costs = [x['cost'] for x in r]; off = [x['cost'] for x in r if x['sect'] != 'THE SIPHON']
    check(max(costs) <= 3.0, 'a hit never costs more than 3 s', '%.2f .. %.2f' % (min(costs), max(costs))); check(min(off) >= 1.3, 'away from the loop a hit costs at least about 1.5 s', '%.2f' % min(off))

    print('screenshots')
    pg.evaluate('''() => { const SD = window.__sd, c = T.race(true); T.until(() => SD.pickups.some(p => p.on && T.gap(c.s, p.s) > 45 && T.gap(c.s, p.s) < 60 && SD.track.A[c.i] < 2), 30); }'''); shot('pickups-open', '() => 0', 500)
    pg.evaluate('''() => { const SD = window.__sd, c = T.race(true); T.until(() => SD.pickups.some(p => p.on && T.gap(c.s, p.s) > 45 && T.gap(c.s, p.s) < 60 && SD.track.A[c.i] > 3), 60); }'''); shot('pickups-pipe', '() => 0', 500)
    BACK = 'const back = (c, d) => { c.s = ((c.s - d) % SD.track.len + SD.track.len) % SD.track.len; c.total -= d; };'
    pg.evaluate('() => { const SD = window.__sd, c = T.race(true); SD.simulate(4); %s back(c, 60); c.item = "eel"; }' % BACK)
    shot('eel-held', '() => 0', 500); shot('eel-flight', '() => { const SD = window.__sd; T.press(SD.cars[0]); SD.simulate(.3); }', 50)
    shot('eel-hit', '() => { const SD = window.__sd; T.until(() => T.ev.explosion.length > 0, 6); SD.simulate(.05); }', 0)
    shot('eel-hit-late', '() => { window.__sd.state = "drive"; window.__sd.simulate(.25); }', 0)
    pg.evaluate('() => { const SD = window.__sd, c = T.race(true); SD.simulate(8); }'); shot('sluice', '() => { const SD = window.__sd; T.press(SD.cars[0], "sluice"); SD.simulate(.12); }')
    shot('valve', '() => { const SD = window.__sd; T.press(SD.cars[0], "valve"); SD.simulate(.5); }'); shot('valve-hit', '() => { const SD = window.__sd; SD.wp.hit(SD.cars[0], 1, null, "test"); SD.simulate(.06); }', 300)
    pg.evaluate('() => { const SD = window.__sd, c = T.race(true); SD.simulate(4); %s back(c, 90); }' % BACK)
    shot('fatberg', '() => { const SD = window.__sd, c = SD.cars[0], a = SD.cars.filter(x => x !== c).sort((p, q) => T.gap(c.s, p.s) - T.gap(c.s, q.s))[0], th = a.th; a.th = c.th; T.press(a, "fatberg"); SD.simulate(3 / 120); a.th = th; SD.simulate(.72); }', 500)
    shot('fatberg-boom', '() => { const SD = window.__sd; T.until(() => T.ev.explosion.length > 0, 6); SD.simulate(.06); }', 0)
    shot('fatberg-tumble', '() => { window.__sd.state = "drive"; window.__sd.simulate(.35); }', 0)
    pg.evaluate('() => { const SD = window.__sd, c = T.race(true); SD.simulate(1.3); }'); shot('hammer', '() => { const SD = window.__sd; T.press(SD.cars[0], "hammer"); SD.simulate(.1); }', 300)
    shot('hammer-late', '() => { window.__sd.state = "drive"; window.__sd.simulate(.2); }', 0)

    if not quick:
        print('full race, every car fires on sight')
        r = pg.evaluate('''() => { const SD = window.__sd, c = T.race(), mx = { eels: 0, mines: 0, fx: 0, hazards: 0 }, per = {}; T.all(true); let nan = false, t = 0, worstAir = 0;
          for (; t < 400 && !SD.race.done; t++) { SD.simulate(1); if (T.bad()) nan = true; const s = SD.wp.stats(); for (const k in mx) mx[k] = Math.max(mx[k], s[k]); for (const x of SD.cars) worstAir = Math.max(worstAir, x.air * !x.on); }
          for (const f of T.ev.fire) per[f.id] = (per[f.id] || 0) + 1; const hits = T.ev.hit.length, abs = T.ev.absorb.length;
          const o = { nan, done: SD.race.done, raceTime: +SD.race.time.toFixed(1), order: SD.race.order.map(x => x.name + ' ' + (x.finished ? x.finishT.toFixed(1) : 'lap ' + x.lap)), max: mx, fired: per, pickups: T.ev.pickup.length, hits, absorbed: abs, explosions: T.ev.explosion.length, badExpl: T.ev.explosion.filter(e => e.bad).length, worstAir: +worstAir.toFixed(2), sfx: T.ev.sfx };
          T.all(false); for (const x of SD.cars) x.item = null; SD.simulate(36); o.after = SD.wp.stats(); if (T.bad()) o.nan = true;
          // repeated races and a track reload with things in flight
          const n0 = SD.pickups.length; for (let k = 0; k < 4; k++) { T.race(); SD.simulate(2); for (const x of SD.cars) { SD.items.fatberg.use(x); SD.items.eel.use(x); SD.items.valve.use(x); } SD.simulate(.3); if (k === 2) SD.loadTrack(SD.cfg.track); }
          o.inFlight = SD.wp.stats(); T.race(); o.reset = SD.wp.stats(); o.shields = SD.pool.filter(x => x.shield > 0 || x.item).length; o.pickupsSame = SD.pickups.length === n0; SD.simulate(8); if (T.bad()) o.nan = true; return o; }''')
        print(json.dumps(r, indent=1))
        check(not r['nan'], 'no NaN'); check(r['done'], 'race finishes', r['raceTime']); check(len(r['fired']) == 7, 'all seven items were used', r['fired'])
        check(r['max']['eels'] <= 10 and r['max']['mines'] <= 24 and r['max']['hazards'] <= 24, 'pools stay inside their bounds', r['max'])
        a = r['after']; check(a['eels'] == 0 and a['mines'] == 0 and a['fx'] == 0 and a['hazards'] == 0, 'pools drain to zero when the firing stops', a)
        z = r['reset']; check(z['eels'] == 0 and z['mines'] == 0 and z['fx'] == 0 and z['hazards'] == 0 and z['pickupsOn'] == z['pickups'] and r['shields'] == 0 and r['pickupsSame'], 'raceSetup and track reload reset everything', z)
        check(r['badExpl'] == 0 and r['worstAir'] < 3.4, 'explosions finite, nobody stuck in the air', r['worstAir'])
        print('second track (synthetic), then back')
        r = pg.evaluate('''() => { const SD = window.__sd, PI = Math.PI, o = {}, i1 = SD.trackDefs.length, i0 = SD.cfg.track;
          SD.trackDefs.push({ id: 'wptest', name: 'WP TEST', pts: [[0, 0, 0, 14, 1.1, 'ALPHA', 'open'], [400, 0, 0, 12, PI, 'BRAVO', 'pipe'], [700, -10, 200, 12, PI], [700, -10, 600, 14, 1.2, 'CHARLIE', 'open'], [300, 0, 800, 16, 1.1], [-100, 0, 600, 12, PI, 'DELTA', 'pipe'], [-200, 5, 250, 13, 1.3]] });
          SD.loadTrack(i1); const len = SD.track.len, rows = [...new Set(SD.pickups.map(p => p.s))]; o.len = Math.round(len); o.n = SD.pickups.length; o.gaps = rows.map((s, i) => Math.round((rows[(i + 1) % rows.length] - s + len) % len));
          o.wall = SD.pickups.filter(p => Math.abs(p.th) > 1.4).length; o.finite = SD.pickups.every(p => isFinite(p.pos.x + p.pos.y + p.pos.z));
          T.race(); T.all(true); let nan = false; for (let t = 0; t < 60; t++) { SD.simulate(1); if (T.bad()) nan = true; } o.nan = nan; o.pickups = T.ev.pickup.length; o.fired = T.ev.fire.length; o.mid = SD.wp.stats();
          SD.loadTrack(i0); o.back = SD.wp.stats(); T.race(); SD.simulate(20); if (T.bad()) o.nan = true; T.all(false); SD.trackDefs.length = i1; return o; }''')
        print(json.dumps(r)); check(all(300 <= g <= 500 for g in r['gaps']) and r['finite'] and r['wall'] >= 2, 'pickups rebuilt for the new track', r['gaps'])
        check(not r['nan'] and r['fired'] > 0, 'racing and firing on it works', r['fired']); z = r['back']; check(z['eels'] == 0 and z['mines'] == 0 and z['hazards'] == 0 and z['pickups'] == 32, 'switching back resets', z)  # 30 in rows and 2 route baits
    fatal = pg.evaluate('()=>document.querySelector("#fatal").hidden ? "" : document.querySelector("#fatal").textContent')
    print('fatal:', fatal or 'none'); print('\n'.join(logs[:20]) or 'no console errors'); b.close()
    print('FAILED: ' + '; '.join(fails) if fails else 'ALL CHECKS PASSED')
    sys.exit(1 if (fatal or fails or any('PAGEERROR' in l for l in logs)) else 0)
