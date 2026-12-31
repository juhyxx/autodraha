/* ---------- Physics ---------- */
const VMAX = 640, STEP = 1 / 120;
const GRIP = [820, 1130, 1300], BANK = 1.07; // on a banking the car holds 7 % better, on a very steep one according to def.hold
const GZ = 820; // gravity in loops and on humps
const PIN = 3, HARD = 360; // how deep the guide reaches into the slot, and how hard a landing after a jump the car can take
// Jump over a gap: a ramp up, a missing piece and a ramp down. Over the gap the surface is only imaginary, an arc that joins both ramps smoothly;
// it is the path of a car that just about makes it. Returns the height, slope and curvature, or null elsewhere.
const leap = (T, s) => {
  const g = T.gap; if (!g) return null; const e = ((s - g.d) % T.L + T.L) % T.L, {up, len, h} = g, all = 2 * up + len, m = 2 * h / up, r = all - e; if (r <= 0) return null;
  return e < up ? [h * (e / up) ** 2, m * e / up, m / up] : r < up ? [h * (r / up) ** 2, -m * r / up, m / up] : [h + m * (e - up) * (r - up) / len, m * (r - e) / len, -2 * m / len];
};
const missing = (T, s) => { const g = T.gap; if (!g) return false; const e = (s % T.L + T.L) % T.L; return e > g.a && e < g.b; }; // is there no track at s?
// Curvature of the humps at s: negative = crest, positive = dip, 0 = off the humps. Matches the shape in profile().
const crest = (T, s) => { const j = leap(T, s); if (j) return j[2]; const g = T.humps; if (!g) return 0; const e = ((s - g.d) % T.L + T.L) % T.L; return e < g.n * g.len ? 2 * g.h * (Math.PI / g.len) ** 2 * Math.cos(2 * Math.PI * e / g.len) : 0; };
const grade = (T, s) => { const j = leap(T, s); if (j) return j[1]; const g = T.humps; if (!g) return 0; const e = ((s - g.d) % T.L + T.L) % T.L; return e < g.n * g.len ? g.h * Math.PI / g.len * Math.sin(2 * Math.PI * e / g.len) : 0; }; // slope of the hump
// Returns 0, 1 = flew off in a corner, 2 = fell off a loop or a barrel roll, 4 = fell off a wall ride, 6 = did not make it up the hammerhead, 8 = botched jump on a hump, 9 = fell into the gap.
function stepCar(c, gas, T, grip, dt) { // c.kv = car speed, c.kg = grip
  grip *= c.kg;
  c.u += Math.max(-dt * 10, Math.min(dt * 10, (gas ? 1 : 0) - c.u));
  const a = T.at(c.s), open = missing(T, c.s), jump = open || c.air > PIN; c.land = 0;
  if (!jump) c.v += (c.u * 700 * c.kv * (1 - c.v / VMAX / c.kv) - (1 - c.u) * (320 + .6 * c.v) - c.slip * 150) * dt;
  if (a.hm) { c.v -= GZ * a.hm.F[1] * dt; if (a.hm.z > 12 && a.hm.F[1] > -.1 && c.v < 70) { c.v = Math.max(0, c.v); return 6; } }
  else if (a.br) { // upside down only the speed and the magnet hold the car
    const up = -a.br.U[1]; c.v -= GZ * a.br.F[1] * dt;
    if (a.lp > .12 && a.lp < .88 && (c.v < 70 || c.v * c.v * a.br.bend * (T.hug || 1) < GZ * up * 1130 / Math.max(grip, 920))) { c.v = Math.max(0, c.v); return 2; }
  }
  else if (a.lp !== undefined) {
    const w = a.lp * 2 * Math.PI, up = -Math.cos(w); c.v -= GZ * Math.sin(w) * dt;
    if (a.lp > .12 && a.lp < .8 && (c.v < 70 || c.v * c.v / a.g.r * (T.hug || 1) < GZ * up * 1130 / Math.max(grip, 920))) { c.v = Math.max(0, c.v); return 2; }
  }
  if (T.walls.length && Math.abs(T.roll(c.s)) > .9 && c.v * c.v / T.walls[0].r < GZ * .38 * 1130 / Math.max(grip, 920)) return 4;
  if (c.v < 0) c.v = 0;
  c.s += c.v * dt;
  // On the crest of a hump only gravity and the magnet hold the car. If it is too fast, it lifts (air = height above the track) and jumps. After a soft landing it drops back into the slot and drives on.
  const bow = crest(T, c.s), over = missing(T, c.s); if (c.air < (over ? -14 : -PIN)) return 9; // too slow, it hits the edge on the other side
  if (bow || c.air) {
    const was = Math.atan(grade(T, c.s - c.v * dt)), now = Math.atan(grade(T, c.s)); c.rise += (-c.v * c.v * bow - GZ - (jump ? 0 : grip)) * dt; c.air += c.rise * dt;
    if (c.air > 0 || over) { c.tip += was - now; c.tip += (Math.atan(c.rise / Math.max(c.v, 1) + Math.tan(now)) - now - c.tip) * Math.min(1, 4 * dt); if (c.air > PIN && a.k) return 8; } // tip = how much higher the nose points than the track; in the air it slowly turns towards the flight direction
    else { if (jump || -c.rise > 150) { c.land = -c.rise; if (c.land > HARD) { c.air = 0; return 8; } c.v = Math.max(0, c.v - c.land * .15); } c.air = c.rise = 0; }
  }
  if (!c.air && c.tip) c.tip = Math.abs(c.tip) < .002 ? 0 : c.tip * Math.exp(-16 * dt);
  const e = a.hm ? a.hm.arc ? (c.v * c.v / a.g.rt - GZ * a.hm.arc) / grip : 0 : a.k && !a.w ? c.v * c.v * Math.abs(a.k) / grip / (a.b ? T.hold : 1) : 0;
  c.rate = Math.max(0, e - 1) * 3.6; // how fast the tail swings out of the corner
  if (e > 1) { c.slip += c.rate * dt; c.side = a.hm ? a.g.dir : Math.sign(a.k); }
  else c.slip = Math.max(0, c.slip - 2.2 * dt);
  return c.slip >= 1 ? 1 : 0;
}
// A simple driver for the demo in the menu.
function botGas(c, T, grip, skill) {
  const now = T.at(c.s), hm = now.hm; if (hm?.arc) return c.v * c.v < (grip * skill + GZ * hm.arc) * now.g.rt; if (now.lp !== undefined && !(hm && hm.F[1] >= 0 && now.lp < .5)) return true;
  let lim = 1e9;
  for (let d = 0; d < 330; d += 15) {
    const a = T.at(c.s + d), bow = crest(T, c.s + d); if (bow < 0) lim = Math.min(lim, Math.sqrt((GZ + grip) * Math.min(1, skill) / -bow + 2 * 320 * Math.max(0, d - 25))); if (a.hm && !a.hm.arc && a.lp < .5) lim = Math.min(lim, Math.sqrt(grip * a.g.rt * skill + 2 * GZ * (a.g.rb + a.g.rise - a.hm.z) + 2 * 430 * Math.max(0, d - 25))); if (!a.k || a.w) continue;
    const r = (a.b ? T.hold : 1) / Math.abs(a.k);
    lim = Math.min(lim, Math.sqrt(grip * r * skill + 2 * 430 * Math.max(0, d - 25)));
  }
  return c.v < lim;
}
//GEO-END
