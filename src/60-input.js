/* ================= input: up to 4 players on one keyboard, gamepads, touch for player 1 =================
   Contract: on every 'drive' event fill car.input for human cars that are not car.auto.
   Keyboard: player k always owns key cluster KEYMAPS[k]. Solo, player 1 also gets the arrow cluster, Space (boost) and E (fire).
   Gamepads: each pad takes the first free player slot when it connects and keeps it until it disconnects (uiPadSlot).
   On the title screen the slots are compacted so pads always fill from player 1. A player without a pad drives from the keyboard.
   Touch drives player 1 only: drag on the left 60% to steer, throttle is automatic, buttons sit bottom right. */
const KEYMAPS = [
  { l: 'KeyA', r: 'KeyD', gas: 'KeyW', brake: 'KeyS', boost: 'ShiftLeft', fire: 'KeyQ', reset: 'KeyR' },
  { l: 'ArrowLeft', r: 'ArrowRight', gas: 'ArrowUp', brake: 'ArrowDown', boost: 'ShiftRight', fire: 'Slash', reset: 'Period' },
  { l: 'KeyJ', r: 'KeyL', gas: 'KeyI', brake: 'KeyK', boost: 'KeyH', fire: 'KeyU', reset: 'KeyO' },
  { l: 'Numpad4', r: 'Numpad6', gas: 'Numpad8', brake: 'Numpad5', boost: 'Numpad0', fire: 'Numpad7', reset: 'Numpad9' }];
const UI_KEYTEXT = [ // legend text for each cluster, same order as KEYMAPS
  { move: 'W A S D', boost: 'L Shift', fire: 'Q', reset: 'R' },
  { move: 'Arrows', boost: 'R Shift', fire: '/', reset: '.' },
  { move: 'I J K L', boost: 'H', fire: 'U', reset: 'O' },
  { move: 'Num 8 4 5 6', boost: 'Num 0', fire: 'Num 7', reset: 'Num 9' }];
const keys = {}, touch = { id: null, x0: 0, y0: 0, steer: 0, brake: 0, boost: false, fire: false };
let touchMode = false, pads = [null, null, null, null], padPrev = [];
let uiReady = false, uiTouchAuto = coarse; // uiTouchAuto: the last driving input for player 1 was touch, so hold the throttle open
const uiPadSlot = [-1, -1, -1, -1]; // player k -> Gamepad.index, -1 = keyboard only
let uiPadOk = !!navigator.getGamepads, uiPadSig = -1, uiNavDir = 0, uiNavT = 0;

/* keys the page must not react to while driving (scroll, quick find, focus moves) */
const uiGameKeys = new Set(['Space', 'Tab', 'KeyE', 'Backspace', 'Quote', 'Enter', 'NumpadEnter']);
for (const m of KEYMAPS) for (const k in m) uiGameKeys.add(m[k]);
function uiClearKeys() { for (const k in keys) keys[k] = 0; touch.steer = 0; touch.brake = 0; touch.boost = touch.fire = false; }

addEventListener('keydown', e => {
  const code = e.code, st = SD.state;
  if (e.key === 'Meta' || e.key === 'OS') uiClearKeys(); // keyups are swallowed while a command key is held
  if (e.metaKey || e.ctrlKey || e.altKey) return;        // browser and system shortcuts stay untouched
  if (st === 'drive') { if (uiGameKeys.has(code)) e.preventDefault(); }
  else if (/^Arrow/.test(code)) { e.preventDefault(); uiNav(code === 'ArrowRight' ? 1 : code === 'ArrowLeft' ? -1 : 0, code === 'ArrowDown' ? 1 : code === 'ArrowUp' ? -1 : 0); return; }
  else if (code === 'Tab') app.dataset.nav = 'keys';
  if (e.repeat) return; keys[code] = 1;
  if (code === 'Escape' || code === 'KeyP') { togglePause(); return; }
  if (code === 'KeyM') { uiSetSound(!soundOn); return; }
  if ((code === 'Enter' || code === 'NumpadEnter') && st !== 'drive') { const a = document.activeElement; if (!a || a.tagName !== 'BUTTON') { e.preventDefault(); uiAct(); } return; }
  if (st !== 'drive') return;
  for (const c of SD.cars) if (c.human && !c.auto) { const m = KEYMAPS[c.player]; if (code === m.reset) SD.respawn(c); if (c.player === 0 && (code === m.gas || code === m.l || code === m.r)) uiTouchAuto = false; }
});
addEventListener('keyup', e => { keys[e.code] = 0; if (e.key === 'Meta' || e.key === 'OS') uiClearKeys(); });
addEventListener('blur', uiClearKeys);
addEventListener('pagehide', uiClearKeys);
document.addEventListener('visibilitychange', () => { if (document.hidden) uiClearKeys(); });
addEventListener('pointerdown', () => { if (app.dataset.nav) delete app.dataset.nav; }, true);

/* ---------- touch ---------- */
const uiTouchIds = ['#t-fire', '#t-brake', '#t-boost', '#t-pause', '#t-reset'];
function enableTouch() { if (touchMode) return; touchMode = true; app.classList.add('is-touch'); for (const id of uiTouchIds) $(id).hidden = false; if (uiReady) uiLegend(); }
if (coarse) enableTouch();
const nub = $('#t-nub'), uiBase = $('#t-base'), UI_THROW = 56; // px of thumb travel for full lock
const uiNubAt = (el, x, y) => { el.style.transform = `translate(${x}px,${y}px)`; };
view.addEventListener('pointerdown', e => {
  if (e.pointerType !== 'touch') return; enableTouch(); uiTouchAuto = true;
  if (touch.id !== null || SD.state !== 'drive' || e.clientX > innerWidth * .6) return;
  touch.id = e.pointerId; touch.x0 = e.clientX; touch.y0 = e.clientY; touch.steer = 0;
  uiNubAt(uiBase, touch.x0, touch.y0); uiNubAt(nub, touch.x0, touch.y0); uiBase.style.opacity = nub.style.opacity = 1;
});
view.addEventListener('pointermove', e => {
  if (e.pointerId !== touch.id) return; let dx = e.clientX - touch.x0;
  if (Math.abs(dx) > UI_THROW) { touch.x0 = e.clientX - Math.sign(dx) * UI_THROW; dx = Math.sign(dx) * UI_THROW; uiNubAt(uiBase, touch.x0, touch.y0); } // the origin follows the thumb, so reversing answers at once
  touch.steer = dx / UI_THROW; uiNubAt(nub, touch.x0 + dx, touch.y0);
});
const endTouch = e => { if (e.pointerId !== touch.id) return; touch.id = null; touch.steer = 0; uiBase.style.opacity = nub.style.opacity = 0; };
view.addEventListener('pointerup', endTouch); view.addEventListener('pointercancel', endTouch);
const hold = (id, fn) => { // press and hold button: pointer capture keeps it down when the thumb drifts off the edge
  const el = $(id); let pid = null;
  el.addEventListener('pointerdown', e => { e.preventDefault(); pid = e.pointerId; try { el.setPointerCapture(pid); } catch (err) { /* synthetic pointer */ } uiTouchAuto = true; fn(true); el.classList.add('active'); });
  const up = e => { if (e.pointerId !== pid) return; pid = null; fn(false); el.classList.remove('active'); };
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, up);
};
hold('#t-brake', v => { touch.brake = v ? 1 : 0; }); hold('#t-boost', v => { touch.boost = v; }); hold('#t-fire', v => { touch.fire = v; });
$('#t-pause').addEventListener('click', () => togglePause());
$('#t-reset').addEventListener('click', () => { const c = SD.cars[0]; if (SD.state === 'drive' && c && c.human && !c.auto) SD.respawn(c); });
$('#touch').addEventListener('contextmenu', e => e.preventDefault()); view.addEventListener('contextmenu', e => e.preventDefault());
SD.on('state', s => { if (s !== 'drive') { touch.id = null; touch.steer = 0; uiBase.style.opacity = nub.style.opacity = 0; } });

/* ---------- gamepads ---------- */
const uiPadUsable = p => !!p && p.connected && p.buttons.length >= 4 && p.axes.length >= 2;
function uiFireKey(player) { return pads[player] ? 'X' : touchMode && uiTouchAuto && player === 0 ? '' : UI_KEYTEXT[player].fire; }
function pollPads() { // once per frame: slot assignment, then edge-triggered buttons (pause, reset, menu navigation on any pad)
  if (!uiPadOk) return; let l;
  try { l = navigator.getGamepads(); } catch (err) { uiPadOk = false; return; } // blocked by the embedding page: keyboard and touch still work
  if (!l) return;
  const st = SD.state;
  for (let k = 0; k < 4; k++) if (uiPadSlot[k] >= 0 && !uiPadUsable(l[uiPadSlot[k]])) uiPadSlot[k] = -1;
  if (st === 'title') for (let k = 0, w = 0; k < 4; k++) { const i = uiPadSlot[k]; if (i >= 0) { uiPadSlot[k] = -1; uiPadSlot[w++] = i; } }
  for (let i = 0; i < l.length; i++) if (uiPadUsable(l[i]) && uiPadSlot.indexOf(i) < 0) { const k = uiPadSlot.indexOf(-1); if (k >= 0) uiPadSlot[k] = i; }
  let sig = 0; for (let k = 0; k < 4; k++) { pads[k] = uiPadSlot[k] >= 0 ? l[uiPadSlot[k]] : null; sig = sig * 9 + uiPadSlot[k] + 2; }
  if (sig !== uiPadSig) { uiPadSig = sig; uiLegend(); }
  let nx = 0, ny = 0;
  for (let i = 0; i < l.length; i++) {
    const p = l[i]; if (!uiPadUsable(p)) continue;
    const prev = padPrev[i] || (padPrev[i] = []), b = p.buttons, down = j => !!(b[j] && b[j].pressed), hit = j => down(j) && !prev[j];
    if (st === 'drive') {
      const k = uiPadSlot.indexOf(i), c = k >= 0 ? SD.cars[k] : null;
      if (hit(9)) togglePause(); else if (hit(3) && c && c.human && !c.auto) SD.respawn(c);
      if (k === 0 && (down(7) || Math.abs(p.axes[0]) > .3)) uiTouchAuto = false;
    } else {
      if (hit(0)) uiAct(); else if (hit(9)) uiStart(); else if (hit(1)) uiBack();
      nx += (down(15) ? 1 : 0) - (down(14) ? 1 : 0) + (Math.abs(p.axes[0]) > .6 ? Math.sign(p.axes[0]) : 0);
      ny += (down(13) ? 1 : 0) - (down(12) ? 1 : 0) + (Math.abs(p.axes[1]) > .6 ? Math.sign(p.axes[1]) : 0);
    }
    for (let j = 0; j < b.length; j++) prev[j] = b[j].pressed;
  }
  const dir = Math.sign(nx) + Math.sign(ny) * 3; // held direction repeats: 380 ms, then every 130 ms
  if (!dir) uiNavDir = 0;
  else { const now = performance.now(); if (dir !== uiNavDir || now > uiNavT) { uiNavT = now + (dir !== uiNavDir ? 380 : 130); uiNavDir = dir; uiNav(ny ? 0 : Math.sign(nx), Math.sign(ny)); } }
}
addEventListener('gamepadconnected', () => { uiPadOk = !!navigator.getGamepads; });

SD.on('drive', () => {
  const solo = SD.cfg.players === 1;
  for (const c of SD.cars) {
    if (!c.human || c.auto) continue;
    const m = KEYMAPS[c.player], m2 = solo ? KEYMAPS[1] : null, k = n => keys[m[n]] || (m2 && keys[m2[n]]) ? 1 : 0, inp = c.input;
    let steer = k('r') - k('l'), gas = k('gas'), brake = k('brake'), boost = !!k('boost') || (solo && !!keys.Space), fire = !!k('fire') || (solo && !!keys.KeyE);
    const p = pads[c.player];
    if (p) {
      const ax = p.axes[0] || 0, v = i => p.buttons[i] ? p.buttons[i].value : 0;
      if (Math.abs(ax) > .12) steer += Math.sign(ax) * Math.pow((Math.abs(ax) - .12) / .88, 1.4);
      steer += v(15) - v(14); gas = Math.max(gas, v(7)); brake = Math.max(brake, v(6));
      boost = boost || v(0) > .5 || v(5) > .5; fire = fire || v(2) > .5 || v(4) > .5;
    }
    if (touchMode && c.player === 0) { steer += touch.steer; brake = Math.max(brake, touch.brake); boost = boost || touch.boost; fire = fire || touch.fire; if (uiTouchAuto && !brake) gas = 1; }
    inp.steer = clamp(steer, -1, 1); inp.gas = gas; inp.brake = brake; inp.boost = boost; inp.fire = fire;
  }
});
