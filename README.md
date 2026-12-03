# STORMDRAIN

A high-speed 3D combat racer that runs in the browser. Four tracks (two wet neon industrial circuits, a desert airfield in daylight, and a rainy night circuit through central London), eight cars, seven pickup powers, alternate routes with shortcuts and jumps, live traffic on the London track, and destructible scenery.

The whole game is one self-contained HTML page: `stormdrain.html`. three.js r128 is loaded from cdnjs and the fonts from Google Fonts. Everything else is in the file.

Original work. It borrows genre mechanics only: no names, cars, tracks, art or music from any other game.

## Play

Open `stormdrain.html` in a modern desktop browser, or visit it on stevengonsalvez.com/games/stormdrain.

| input | action |
|---|---|
| W A S D, or arrow keys | gas, steer, brake |
| Shift, or Space | boost |
| Q, or E | fire the held power |
| R | reset onto the track |
| gamepad | supported |
| touch | on-screen buttons |

Up to four players share the screen (split view). Each player takes a key cluster; see `src/60-input.js`.

## Build

```sh
./build.sh
```

`build.sh` concatenates `src/head.html`, `src/style.css`, `src/markup.html` and every `src/NN-*.js` (in numeric order) into `stormdrain.html`. Do not edit `stormdrain.html` by hand. Module layout, shared `SD` object and event list are in [`src/README.md`](src/README.md).

## Test

The tests drive the built page in headless Google Chrome (must be installed) with Playwright for Python:

```sh
pip install playwright
mkdir -p /tmp/sd-out
python3 test/smoke.py 2 /tmp/sd-out      # boots a 2 player race, fails on page error or NaN
python3 test/weapons.py /tmp/sd-out
python3 test/routes.py /tmp/sd-out
python3 test/traffic.py /tmp/sd-out
```

Output directories must exist and be absolute paths. `out/` is gitignored.

## Licence

MIT, see [LICENSE](LICENSE).
