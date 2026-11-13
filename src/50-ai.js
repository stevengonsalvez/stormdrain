/* ================= AI drivers (baseline: hold a lane, flat out) =================
   Contract: on every 'drive' event fill car.input for each car that is not human, or is human with car.auto set (finished, attract). */
SD.aiDrive = (c, dt) => { const inp = c.input; inp.steer = clamp((clamp((c.lane - c.th) * .5, -.5, .5) - c.psi) * 3, -1, 1); inp.gas = 1; inp.brake = 0; inp.boost = false; inp.fire = false; };
SD.on('drive', dt => { for (const c of SD.cars) if (!c.human || c.auto) SD.aiDrive(c, dt); });
