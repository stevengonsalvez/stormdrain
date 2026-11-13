# Stormdrain source layout and module contract

`./build.sh` concatenates `head.html`, `style.css`, `markup.html` and every `src/NN-*.js` (in numeric order) into
`stormdrain.html`, the single self-contained page that is published. All JS files land inside ONE strict-mode IIFE,
so top-level names are shared between files. three.js r128 is the global `THREE` (alias `T3`). No other libraries.

Test: `./build.sh && python3 test/smoke.py 2 <outdir>` (headless Chrome, prints race result JSON, writes
`title.png` and `race.png` to outdir, exits 1 on page error or NaN). `window.__sd` is `SD` for console poking.
`SD.simulate(seconds)` runs the fixed-step sim without rendering.
Between rendered frames `car.pos` and `car.q` hold a blend of the last two fixed steps (`SD.blend(a)`, called by the frame loop); `SD.stepAll` puts the true pose back first, so step handlers never see the blend.

## Files and owners

| file | owns |
|---|---|
| 00-core.js | utils, `SD`, renderer, scene, lights, `canvasTex`, shared textures |
| 10-track.js | `buildTrack(def)`, `buildWorld(track)`, `SD.trackDefs`, `SD.loadTrack(i)` |
| 11-world.js | `buildWorld(track)`, signage, landmarks, speed pads (prefix `tk`) |
| 20-car.js | `buildCar(scheme)`, trails, particle pool (`emit`, `burst`, `rv`), `animCar` |
| 30-physics.js | `newCar`, `pose`, `place`, `stepCar`, `SD.blast`, `SD.respawn`, car contact, `SD.stepAll` |
| 40-race.js | car pool, `SD.setupRace`, countdown, laps, places |
| 50-ai.js | AI drivers |
| 55-weapons.js | pickups, weapons, projectiles (new) |
| 57-destruct.js | destructible scenery and debris (new) |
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

## SD

- `SD.state`: `'title' | 'drive' | 'paused' | 'results'`. `SD.time` seconds. `SD.cfg {players, ai, laps, track}`.
- `SD.cars`: active cars this race. `SD.cars[k]` for `k < players` is human player k. `SD.pool`: all 8 car objects.
- `SD.views`: split-screen views `{i, car, cam, x, y, w, h, hud, spectate, orbit, shake}`.
- `SD.race`: `{phase: 'count'|'go'|'done', t (countdown), time, laps, order[] (cars sorted by place), demo, done}`.
- `SD.locked`: true during the countdown (cars cannot accelerate).
- `SD.env`: the current track's `def.theme` merged over defaults, refreshed on every `track` event. Colour fields (`fog, flash, sky, ground, moon, moonI, moonDir, density`) are applied by `tkTheme`; the main loop reads `hemiI` (hemisphere intensity), `rain` (0..1), `storm` (lightning strength 0..1), `exposure`, `bloom`. Track looks differ (night neon tunnels, sunlit desert): visuals must read in all of them.
- `SD.hazards`: `[{s, th, r, kind, pos}]` things on the track to avoid (debris, mines). Owners push and remove their own. Cleared on track load. Debris entries carry `big` (true launches a car, false is drag only).
- `SD.pickups`: `[{s, th, on}]` weapon pickups (weapons module publishes; others must tolerate it being undefined).
- Daylight tracks (optional `trackDef` fields, see the comment above the defs in 10-track.js): `world: 'desert'` picks the desert builder in 11-world.js, `upright` with `free` control point ranges, `ground` (floor height, also `track.water`), `kinds` (surface names, read back per sample as `track.kind[i]`, an index into `def.kinds`). The built track adds `shade[i]` (0 to 1, how covered the sample is), `clear [[s0, s1]]` (stretches with empty margins, the only places the destruct module adds its own structures), `sky`, and `landmarks`: the world builder draws none of the listed ones, only their ground shadow, which each entry's `hide()` / `show()` lifts and restores as its destruct target falls and resets. `SD.targets` lists landmark structures first, in landmark order. A landmark entry with `ghost: true` (or `def.dsGhost = true`) tells the destruct module a static mesh already stands there, so it shows its own pieces only once the structure falls.
- `trackDef.landmarks [{kind, pos, s?, h?}]` (optional): tall scenery near the track, `pos` is the base at ground level. The destruct module rebuilds each as a collapsible structure (`tower`, `tailfin`, `hangar`, anything else is a plain tower). `def.dsProcedural = false` stops it adding its own.
- `SD.targets`: `[{pos, alive, r, kind}]` destructible scenery, replaced on every `track`. An `explosion` within radius + 10 m of `pos` collapses it, or call `SD.dsCollapse(target)`. Optional for other modules.
- `SD.wp`: weapons API `{K, ids, use(car), hit(car, power, owner, kind), give(car, id), stats()}`. Item ids (players see `name`, each with its own `css` colour and `glyph`): `eel` SEEKER (kind `homing`), `rocket` ROCKET (`direct`, unguided along its lane), `sluice` SURGE (`surge`), `valve` SHIELD (`shield`), `fatberg` MINE (`mine`), `hammer` SHOCKWAVE (`shock`), `stasis` SLOW-MO (`slow`). Cars hold two powers: `item` is what fire uses, `item2` waits behind it and moves up (HUD slots 1 and 2, top centre). Cars also carry `shield`, `warn`, `slow` (seconds its time runs at half rate, applied by `SD.stepAll`), `slowing` (seconds its own slow-mo has left) and `lock` (the car a held seeker would chase, drawn as the HUD reticle).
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
| `pad` | car, pad | car drove over a speed pad (`track.pads [{s, th, r, len, i}]`) |
| `pickup` | car, id | car collected a weapon |
| `fire` | car, id | car used its item |
| `hit` | victim, owner, kind | a weapon hit a car |
| `absorb` | car, owner, kind | a shield ate a hit |

## Rules

- Only edit the files you own. If you need a change elsewhere, do not make it: put the exact diff in your report.
- Prefix every new top-level name with your module prefix (`tk`, `ai`, `wp`, `ds`, `ui`, `au`): one shared scope.
  Do not reuse the scratch vectors `tA tB tC nrm lat fw up rt`: declare your own.
- The scene renders once per view (up to 4x per frame). Keep draw calls low: InstancedMesh or pooled meshes,
  no per-frame allocation, no new lights (4 player PointLights already exist).
- Colours above 1.0 on MeshBasicMaterial bloom (HDR target). Additive, `depthWrite: false` for glows.
- Look: wet neon industrial flood tunnels. Palette: ink, concrete, mist, sodium `#ff9a2e`, cyan `#35e0e6`, alarm `#ff4d3d`.
- Original work only: no names, vehicles, tracks, art or UI from any existing game. No music. No em dashes anywhere.
- Everything must survive `SD.setupRace` being called repeatedly and `SD.loadTrack` switching tracks.
