# Stormdrain source layout and module contract

`./build.sh` concatenates `head.html`, `style.css`, `markup.html` and every `src/NN-*.js` (in numeric order) into
`stormdrain.html`, the single self-contained page that is published. All JS files land inside ONE strict-mode IIFE,
so top-level names are shared between files. three.js r128 is the global `THREE` (alias `T3`). No other libraries.

Test: `./build.sh && python3 test/smoke.py 2 <outdir>` (headless Chrome, prints race result JSON, writes
`title.png` and `race.png` to outdir, exits 1 on page error or NaN). `window.__sd` is `SD` for console poking.
`SD.simulate(seconds)` runs the fixed-step sim without rendering.
Time and speed: the simulation runs at `PACE` (.6) simulated seconds per real second. Every speed, acceleration and duration in the code is in simulated units, as tuned (3 g gravity, about 92 m/s flat out);
on screen that is 1.1 g and about 200 km/h. Show a speed as `v * 3.6 * PACE`, a duration as `t / PACE`. `race.time`, `car.lapT`, `last`, `best` and `finishT` already count real seconds. The countdown runs unpaced (nothing moves in it).
The frame loop hands `frame` handlers the paced dt, so particles and debris stay in step with the cars. `SD.simulate` and `SD.stepAll` take simulated seconds.
Steering is grip limited: yaw rate is `SD.steerRate(speed)` = `min(YAW, LAT / speed)`, so a car turns in less the faster it goes. Anything that steers a car (AI, test drivers) should divide the yaw rate it wants by that.
`python3 test/routes.py <outdir>` times every alternate route against the main track (good run, clipped mouth, baffle, too slow for a gap), checks laps and places across forks and merges, and counts how the AI uses the routes at each difficulty.
Between rendered frames `car.pos` and `car.q` hold a blend of the last two fixed steps (`SD.blend(a)`, called by the frame loop); `SD.stepAll` puts the true pose back first, so step handlers never see the blend.

## Files and owners

| file | owns |
|---|---|
| 00-core.js | utils, `SD`, renderer, scene, lights, `canvasTex`, shared textures |
| 10-track.js | `buildTrack(def)`, `tkSpur` (alternate routes, `track.spurs`), `SD.trackDefs`, `SD.loadTrack(i)` |
| 11-world.js | `buildWorld(track)`, signage, landmarks, speed pads (prefix `tk`) |
| 12-london.js | London world builder `lnWorld(track)` and the `londonsw1` def (prefix `ln`) |
| 20-car.js | `buildCar(scheme)`, trails, particle pool (`emit`, `burst`, `rv`), `animCar` |
| 30-physics.js | `newCar`, `pose`, `place`, `stepCar`, `SD.blast`, `SD.respawn`, car contact, `SD.stepAll` |
| 40-race.js | car pool, `SD.setupRace`, countdown, laps, places |
| 50-ai.js | AI drivers |
| 55-weapons.js | pickups, weapons, projectiles (new) |
| 57-destruct.js | destructible scenery and debris (new) |
| 58-traffic.js | live traffic (buses, cabs) on a track whose def has `traffic`: `SD.traffic`, contact with cars (prefix `tf`) |
| 60-input.js | keyboard maps, gamepads, touch |
| 70-audio.js | `initAudio`, `setSound(on)`, `soundOn`, `updateAudio(live)`, `SD.sfx` |
| 80-post.js | render targets, bloom, final composite (`pass`, `mFinal`) |
| 85-ui.js | `makeHud`, `updateHud(view, dt)`, menus, `setState`, `startRace`, `toTitle`, `togglePause` |
| 90-main.js | rain, split-screen views (`SD.layout`), cameras, frame loop |

## Coordinates

Track space: `s` metres along the centreline (0..track.len, wraps), `th` radians around the cross-section
(0 = bottom, positive = right, +-PI = ceiling in a closed pipe). Cross-section at each sample is a circular arc
of radius `R` covering `-A..A`; `A >= PI - .02` means closed pipe. World is Y up, metres.

`track` (same as `SD.track`): `len, n, ds, P[], T[], N[], K[], R[], A[], sect[], names[]`,
`at(s, frame)`, `mk()` (new frame `{p,t,n,b,k,R,A,i}`), `surf(i, th, h, out)`, `toWorld(s, th, h, out)`,
`locate(pos, hintI, o)` (world to track: fills `o.s, o.th, o.r, o.i`), `group` (the T3.Group holding the world mesh).
Signed gap along the track from a to b: `mod(b - a + track.len / 2, track.len) - track.len / 2`.

## Alternate routes (spurs)

`track.spurs[]` (empty when a def has no `routes`): each is a short track of its own that leaves the main surface at a fork and rejoins it at a merge.
A spur has the same shape and API as `track` (`L` (length), `n, ds, P[], T[], N[], K[], R[], A[], kinds[]`, `at(u, frame)`, `surf(i, th, h, out)`, `toWorld(u, th, h, out)`, `locate(pos, hintI, o)`),
with `u` metres along the spur (0..L, no wrap) in place of `s`, plus `k` (index), `name`, `kind` (`'pipe' | 'slot' | 'jump'`), `a, b` (main `s` of the fork and the merge), `tha, ma` (centre and half-width of the mouth, as main `th`), `thb`,
`span` (main metres bypassed), `rate` (main metres per spur metre), `sOf(u)` (the main `s` a point of the spur counts as), `blocks [{u, th, w}]` (baffles), `pads [{u, th, r, len}]`, `def` (the route spec: see the comment above `tkSpur` in 10-track.js).
A sheet whose `A` is under .01 is a gap: nothing to drive or land on.

A car on spur k has `car.br = k + 1` and `car.bu` metres along it. Its `s`, `total`, `lap` and `i` go on counting in main-track terms (faster than it covers ground when the spur is the shorter way),
so order, gaps, lap counting and anything that compares cars by `s` keep working. Its `th` is the angle on the spur's own cross-section, so anything that turns `(s, th)` into a place must use `car.pos`,
or `car.br ? track.spurs[car.br - 1].toWorld(car.bu, car.th, h, out) : track.toWorld(car.s, car.th, h, out)`. `car.rk` is the route in progress (still set while the car flies a gap):
a car lost with `rk` set is put back 20 m before the fork with the `total` it had there, so a failed shortcut never gains ground.
Known limit: a seeker, rocket or mine let go inside a route appears on the main track at the matching `s`, and a seeker cannot follow a car into a route.

## SD

- `SD.state`: `'title' | 'drive' | 'paused' | 'results'`. `SD.time` seconds. `SD.cfg {players, ai, laps, track}`.
- `SD.cars`: active cars this race. `SD.cars[k]` for `k < players` is human player k. `SD.pool`: all 8 car objects.
- `SD.views`: split-screen views `{i, car, cam, x, y, w, h, hud, spectate, orbit, shake}`.
- `SD.race`: `{phase: 'count'|'go'|'done', t (countdown), time, laps, order[] (cars sorted by place), demo, done}`.
- `SD.locked`: true during the countdown (cars cannot accelerate).
- `SD.env`: the current track's `def.theme` merged over defaults, refreshed on every `track` event. Colour fields (`fog, flash, sky, ground, moon, moonI, moonDir, density`) are applied by `tkTheme`; the main loop reads `hemiI` (hemisphere intensity), `rain` (0..1), `storm` (lightning strength 0..1), `exposure`, `bloom`. Track looks differ (night neon tunnels, sunlit desert): visuals must read in all of them.
- `SD.hazards`: `[{s, th, r, kind, pos}]` things on the track to avoid (debris, mines). Owners push and remove their own. Cleared on track load. Debris entries carry `big` (true launches a car, false is drag only).
- `SD.pickups`: `[{s, th, on, br, id}]` weapon pickups (weapons module publishes; others must tolerate it being undefined). `id` is the power it gives (a key of `SD.items`), fixed while `on`, rolled again each time it comes back. `br` is set (spur index + 1) on a pickup placed inside an alternate route (`route.bait`): it is not on the main surface at `(s, th)`.
- Daylight tracks (optional `trackDef` fields, see the comment above the defs in 10-track.js): `world: 'desert'` picks the desert builder in 11-world.js, `upright` with `free` control point ranges, `ground` (floor height, also `track.water`), `kinds` (surface names, read back per sample as `track.kind[i]`, an index into `def.kinds`). The built track adds `shade[i]` (0 to 1, how covered the sample is), `clear [[s0, s1]]` (stretches with empty margins, the only places the destruct module adds its own structures), `sky`, and `landmarks`: the world builder draws none of the listed ones, only their ground shadow, which each entry's `hide()` / `show()` lifts and restores as its destruct target falls and resets. `SD.targets` lists landmark structures first, in landmark order. A landmark entry with `ghost: true` (or `def.dsGhost = true`) tells the destruct module a static mesh already stands there, so it shows its own pieces only once the structure falls.
- `trackDef.landmarks [{kind, pos, s?, h?, w?, show?}]` (optional): scenery the destruct module builds and may bring down, `pos` is the base at ground level. Kinds: `tower`, `tailfin`, `hangar`, `watertower`; street furniture for flat walled roads: `scaffold` (stood 3.6 m outside the kerb whatever `pos` says), `gantry` and `roadworks` (over the road at `s`, a leg 3.9 m outside each kerb), `shelter`, `phonebox`; anything else is a plain tower. Street furniture is skipped in the first 100 m and last 70 m of the lap, within 60 m of a route fork or merge or of a hazard the track published itself, and where the road is walled. `show: true` picks the final-lap showpiece (default: the tallest, the last of equals). `def.dsProcedural = false` stops the module adding its own; `def.dsMirror = y` makes it draw every piece again mirrored about height y.
- `SD.targets`: `[{pos, alive, r, kind}]` destructible scenery, replaced on every `track`. An `explosion` within radius + 10 m of `pos` collapses it, or call `SD.dsCollapse(target)`. Optional for other modules.
- `trackDef.traffic { n, runs }` (optional) turns live traffic on for that track: `n` vehicles out at once (the density, up to 16), `runs [[from, to, lanes]]` the stretches of the main track they may use, in metres, with a bit mask of lanes (1 left kerb lane, 2 left of the crown, 4 right of the crown, 8 right kerb lane). Everything outside a run is kept clear. Rules are at the top of 58-traffic.js: one lane and one speed per vehicle, at most two lanes of a run in use, nothing joins or leaves where a camera can see it (a vehicle seen at the end of its run stops at the line), nothing moves in the countdown.
- `SD.traffic`: `{live, n, list [{on, kind (0 bus, 1 cab), s, th, x (metres right of the crown), v, len, w, h, run, lane, halt, pos}], runs, hits, set(n), clear(), at(s, th, pad)}`. `live` is false on a track without traffic. `set(n)` changes the density until the next track load, `clear()` empties the road at once (tests that time a scripted car), `at` returns the vehicle covering a point of the main track or null. Vehicles are never moved by anything: a car that meets one is slowed and pushed aside (it is never launched or reset by traffic), weapons pass through. Test: `python3 test/traffic.py <outdir>`.
- `SD.wp`: weapons API `{K, ids, use(car), hit(car, power, owner, kind), give(car, id), stats()}`. Each item has a spawn weight `w`; `give(car)` without an id rolls from those. Item ids (players see `name`, each with its own `css` colour and `glyph`): `eel` SEEKER (kind `homing`), `rocket` ROCKET (`direct`, unguided along its lane), `sluice` SURGE (`surge`), `valve` SHIELD (`shield`), `fatberg` MINE (`mine`), `hammer` SHOCKWAVE (`shock`), `stasis` SLOW-MO (`slow`). Cars hold two powers: `item` is what fire uses, `item2` waits behind it and moves up (HUD slots 1 and 2, top centre). Cars also carry `shield`, `warn`, `slow` (seconds its time runs at half rate, applied by `SD.stepAll`), `slowing` (seconds its own slow-mo has left) and `lock` (the car a held seeker would chase, drawn as the HUD reticle).
- `SD.items`: registry `id -> {name}` for whatever `car.item` holds. The HUD shows `SD.items[car.item].name`.
- `SD.blast(car, impulseVec3, spin)`: knock a car off the surface, tumbling. It lands on either side and keeps going.
- `SD.respawn(car)`, `SD.setupRace(humans, ai, demo)`, `SD.loadTrack(i)`, `SD.layout(players, orbit)`.
- `SD.sfx(name, gain, pos)`: one-shot sound. Agreed names: `thump pickup missile lock explosion shield shieldHit mine shock surge collapse debris count go lap finish`. Unknown names must not throw. Also `bump`. `SD.au` is the audio test hook (`test/audio.py`).

## Car fields

Identity: `id, name, human, player, auto (AI drives a human car), scheme {a, b, css, num}, mesh, fx, light`.
Track state: `s, th, psi (heading vs track), vs, vl (speed along and around), vF (forward speed), on (on surface), flip (running inverted), air (seconds airborne), i (sample index)`.
World state (read): `pos, vel, n (surface normal / up), t (track forward), lat (track right), q`.
Driving: `input {steer -1..1, gas 0..1, brake 0..1, boost bool, fire bool}`, `boost` meter 0..1, `boosting`, `support` (below 0 the car falls off).
Modifiers others may set: `power` (thrust multiplier, 1), `surge` (seconds of free extra thrust), `drag` (seconds of heavy drag), `lane` (AI home th), `item` (held weapon id or null).
Race: `total` (metres since the start line, the source of truth for order), `lap, lapT, last, best, place, finished, finishT`.
Routes: `br` (spur the car is on + 1, 0 = main track), `bu` (metres along it), `bi` (spur sample), `rk` (route in progress + 1), `rkT` (`total` at its fork), `noFork` (true keeps a car out of every route).
Traffic: `tfT` (traffic clock at the last contact), `tfPush` (metres the car is still being shouldered aside).
Add your own fields freely, prefixed if generic (weapons own `shield`).

## Events (`SD.on(name, fn)`, `SD.emit(name, a, b, c)`)

| event | args | when |
|---|---|---|
| `track` | track | a track was loaded: rebuild per-track content |
| `raceSetup` | race | grid placed, before the countdown: reset per-race state |
| `go` | | countdown ended |
| `drive` | dt | 120 Hz, before physics: fill `car.input` |
| `step` | dt | 120 Hz, after physics and race rules: simulate your things |
| `frame` | dt | once per rendered frame, not while paused: animate visuals |
| `view` | view, dt | just before each split-screen view renders: per-view visuals |
| `lap` | car | car crossed the line |
| `finish` | car | car finished the race |
| `raceEnd` | race | every human finished |
| `bump` | carA, carB, speed | cars hit each other |
| `explosion` | pos, radius, ownerCar | weapons emit; destructibles react |
| `state` | state | game state changed |
| `pad` | car, pad | car drove over a speed pad (`track.pads [{s, th, r, len, i}]`, or `{u, th, r, len}` from `spur.pads` inside a route) |
| `route` | car, spur | car entered an alternate route through its mouth |
| `routeHit` | car, spur | car clipped the rim of a mouth, or drove into a baffle inside a route |
| `routeFail` | car, spur | car was lost on a route and put back before its fork |
| `pickup` | car, id | car collected a weapon |
| `fire` | car, id | car used its item |
| `hit` | victim, owner, kind | a weapon hit a car |
| `absorb` | car, owner, kind | a shield ate a hit |
| `traffic` | car, vehicle, speed | a car touched a traffic vehicle (once per contact; speed is the closing speed) |

## Rules

- Only edit the files you own. If you need a change elsewhere, do not make it: put the exact diff in your report.
- Prefix every new top-level name with your module prefix (`tk`, `ai`, `wp`, `ds`, `ui`, `au`, `tf`): one shared scope.
  Do not reuse the scratch vectors `tA tB tC nrm lat fw up rt`: declare your own.
- The scene renders once per view (up to 4x per frame). Keep draw calls low: InstancedMesh or pooled meshes,
  no per-frame allocation, no new lights (4 player PointLights already exist).
- Colours above 1.0 on MeshBasicMaterial bloom (HDR target). Additive, `depthWrite: false` for glows.
- Look: wet neon industrial flood tunnels. Palette: ink, concrete, mist, sodium `#ff9a2e`, cyan `#35e0e6`, alarm `#ff4d3d`.
- Original work only: no names, vehicles, tracks, art or UI from any existing game. No music. No em dashes anywhere.
- Everything must survive `SD.setupRace` being called repeatedly and `SD.loadTrack` switching tracks.
