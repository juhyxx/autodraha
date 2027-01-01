/* ---------- 3D scene ----------
   The track is computed in the plane (x, y); in the scene X = x, Z = y and Y points up. */
const LEG = 0xd3ccbb; // the track supports are off-white
const cv = $('cv'), BASE = 5, EDGE = 4 /* the side of the track, slightly sloping so that cars slide off it */, DECK = 58, ROOF = 46, RAMP = 230, VIEWS = ['Whole track', 'Chase', 'Onboard'];
const V = (x, y, z) => new THREE.Vector3(x, y, z), clamp = (x, a, b) => Math.max(a, Math.min(b, x)), smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const rng = s => () => (s = (s * 16807) % 2147483647) / 2147483647;
let R, scene, sun, hemi, world, big, smoke, ratio = 1, night = false, carM = [], rings = [], cams = [], lampM = [], view = {w: 1, h: 1}, over = {yaw: 0, d: 1500, t: null};

// Height profile: ramps to bridges and the tilt of banked corners.
function profile() {
  const n = Math.ceil(T.L / 4), step = T.L / n, tilt = Math.tan((TRACKS[save.track].tilt || 0) * Math.PI / 180);
  T.cross.forEach(q => { q.bh = HALF * q.skew + 12 + (q.span || 0); }); T.up = [];
  const decks = T.cross.filter(q => !q.level); T.sl = []; T.step = step; T.n = n;
  for (let i = 0; i < n; i++) {
    const s = i * step;
    T.up.push(decks.reduce((u, q) => Math.max(u, (q.top || DECK) * (1 - smooth((offTo(s, q.bridge) - q.bh) / (q.ramp || RAMP)))), 0));
    T.sl.push(-T.at(s).b * tilt);
  }
  // Bridges between which the track would only drop and climb again are joined into one level viaduct.
  for (const p of decks) for (const q of decks) { const d = ((q.bridge - p.bridge) % T.L + T.L) % T.L; if (p === q || d >= p.bh + q.bh + (p.ramp || RAMP) + (q.ramp || RAMP)) continue; const a = p.top || DECK, b = q.top || DECK; T.up = T.up.map((u, i) => { const e = ((i * step - p.bridge) % T.L + T.L) % T.L; return e < d ? Math.max(u, a + (b - a) * smooth(e / d)) : u; }); }
  if (T.humps) { const {d, n: k, len, h} = T.humps; T.up = T.up.map((u, i) => { const e = ((i * step - d) % T.L + T.L) % T.L; return e < k * len ? Math.max(u, h * Math.sin(Math.PI * e / len) ** 2) : u; }); } // humps
  const lift = TRACKS[save.track].lift; if (lift) { // a banked corner stands on supports and the track goes from it straight onto a bridge
    const b = T.seg.filter(g => g.b), a = b[0].s - T.s0, len = T.cross[0].bridge - a;
    T.up = T.up.map((u, i) => { const e = ((i * step - a + 400) % T.L + T.L) % T.L - 400; return Math.max(u, e < 0 ? lift * smooth(1 + (e + 40) / 300) : e < len ? lift : 0); });
  }
  if (T.helix) { // from the bridge the track climbs to the top level and comes down the helix; with up it is the other way round: the climb begins that far ahead of the helix, goes on up the helix, and climb is the way down from the top, which begins after a level stretch (stay)
    const {d, len, rise, turns, climb, up, stay = 0} = T.helix, top = rise * turns;
    if (up) { const peak = top + rise * turns * up / len; T.up = T.up.map((u, i) => { const e = ((i * step - d + up) % T.L + T.L) % T.L - up; return Math.max(u, e < len ? peak * (e + up) / (len + up) : peak * (1 - smooth((e - len - stay) / climb))); }); }
    else T.up = T.up.map((u, i) => { const e = ((i * step - d + climb) % T.L + T.L) % T.L - climb; return Math.max(u, e < 0 ? DECK + (top - DECK) * (1 - smooth(-e / climb)) : e < len ? top * (1 - e / len) : 0); });
    for (let k = 0; k < 2; k++) { const a = T.up, m = 7; T.up = a.map((_, i) => { let q = 0; for (let j = -m; j <= m; j++) q += a[(i + j + n) % n]; return q / (2 * m + 1); }); }
  }
  if (T.gap) T.up = T.up.map((u, i) => u + (leap(T, i * step)?.[0] || 0)); // the ramps can also stand on a high part of the track
  // Smooth transition of the banking: three passes of a moving average.
  for (let k = 0; k < 3; k++) { const a = T.sl, m = 11; T.sl = a.map((_, i) => { let q = 0; for (let j = -m; j <= m; j++) q += a[(i + j + n) % n]; return q / (2 * m + 1); }); }
}
const look = (t, s) => { let z = s / T.step % T.n; if (z < 0) z += T.n; const i = Math.floor(z) % T.n, f = z - Math.floor(z); return t[i] * (1 - f) + t[(i + 1) % T.n] * f; };
// In a squeeze the slots come within 21 units of each other; the surroundings of each slot (rails, lines) keep their width, only the plastic between them shrinks.
function wide(s, o) {
  const t = T.slim ? T.slim(s) : 0; if (!t) return o;
  const n = lanes.length, gap = lanes[1] - lanes[0], g = 1 - t * (1 - 21 / gap), i = clamp(Math.round(o / gap + (n - 1) / 2), 0, n - 1), d = o - lanes[i], a = Math.abs(d), e = 9.4;
  return lanes[i] * g + (a <= e || i === 0 && d < 0 || i === n - 1 && d > 0 ? d : Math.sign(d) * (e + (a - e) * (gap * g / 2 - e) / (gap / 2 - e)));
}
const F = (s, o, lift = 0) => F0(s, wide(s, o), lift);
function F0(s, o, lift = 0) { // a point on the track surface: s along, o across
  const a = T.at(s);
  const m3 = a.hm || a.br; if (m3) { // vertical turn or barrel roll: the axes of the piece turn to the approach direction
    const {E, U} = m3, h = a.g.h, co = Math.cos(h), si = Math.sin(h), out = V(a.x - W / 2, BASE + m3.z, a.y - H / 2); for (const [q, m] of [[E, o], [U, lift]]) out.add(V((co * q[0] - si * q[2]) * m, q[1] * m, (si * q[0] + co * q[2]) * m)); return out;
  }
  if (a.lp !== undefined) { // in a loop "up" is towards the centre of the loop
    const g = a.g, w = a.lp * 2 * Math.PI, n = V(-Math.sin(a.h), 0, Math.cos(a.h)), f = V(Math.cos(a.h), 0, Math.sin(a.h)).multiplyScalar(Math.cos(w) * g.len).addScaledVector(n, g.shift * 30 * (a.q * (1 - a.q)) ** 2); f.y = Math.sin(w) * g.len; f.normalize();
    const e = n.clone().addScaledVector(f, -n.dot(f)).normalize(), u = e.clone().cross(f);
    return V(a.x - W / 2, BASE + a.z, a.y - H / 2).addScaledVector(e, o).addScaledVector(u, lift);
  }
  const ro = T.walls.length ? T.roll(s) : 0;
  if (ro) { const c = Math.cos(ro), q = Math.sin(ro), x = o * c - lift * q; return V(a.x - Math.sin(a.h) * x - W / 2, BASE + HALF * Math.abs(q) + o * q + lift * c, a.y + Math.cos(a.h) * x - H / 2); } // rolling into a wall ride
  const m = look(T.sl, s);
  return V(a.x - Math.sin(a.h) * o - W / 2, BASE + look(T.up, s) + HALF * Math.abs(m) + m * o + lift, a.y + Math.cos(a.h) * o - H / 2);
}
// Surface height under the point (x, y): lawn, road, banking or bridge. Only what the car is above counts.
function under(x, y, z, front, list = T.line) { // front = the car fell off a wall, so it is always in front of the tilted track, never under it
  let top = 0;
  for (const q of list) {
    const dx = x - q.x, dy = y - q.y; if (dx * dx + dy * dy > (HALF + 16) ** 2) continue;
    if (q.gap) continue;
    if (q.roof) { const e = Math.abs(dy * Math.cos(q.h) - dx * Math.sin(q.h)) / (HALF + 8), h = BASE + ROOF + 3; if (e < 1 && z > BASE + (ROOF + 3) * Math.sqrt(1 - e * e) - 4) { top = Math.max(top, h - (ROOF + 3) * (1 - Math.sqrt(1 - e * e))); continue; } } // on top of the tunnel
    const c = Math.cos(q.h), s = Math.sin(q.h), o = dy * c - dx * s, a = Math.abs(o) + HALF - wide(q.s, HALF); if (Math.abs(dx * c + dy * s) > 4 || a > HALF + EDGE) continue;
    if (q.br) { const {E, U} = q.br, h = BASE + q.br.z + o * E[1] / Math.max(.3, E[2]); if (U[1] > .5 && a < HALF * E[2] && h <= z + 9 && h > top) top = h; continue; }
    if (q.lp !== undefined) { const w = q.lp * 2 * Math.PI, e = q.hm ? q.hm.z : Math.cos(w) > .3 ? q.z : 99, h = BASE + e; if (e < 45 && a < HALF && h <= z + 9 && h > top) top = h; continue; } // the loop spreads out
    const ro = T.walls.length ? T.roll(q.s) : 0; if (ro) { const c = Math.cos(ro), h = BASE + HALF * Math.abs(Math.sin(ro)) + o * Math.tan(ro); if (Math.abs(ro) < .9 && a < HALF * c && (front || h <= z + 15) && h > top) top = h; continue; }
    const m = look(T.sl, q.s), up = look(T.up, q.s); if (a > HALF && (up > 1 || Math.abs(m) > .05)) continue;
    const h = a > HALF ? BASE * (1 - (a - HALF) / EDGE) : BASE + up + HALF * Math.abs(m) + m * o; if (h <= z + 9 && h > top) top = h;
  }
  return top;
}
// One step of a car that has flown off: falling, rotating and impacts of the body points against the ground, the track and the barriers.
function tumble(c, dt) {
  if (!c.q || !c.w) { c.off = 0; return; }
  const v = V(c.fvx, c.fvz, c.fvy), w = V(...c.w), q = new THREE.Quaternion().fromArray(c.q), turn = w.length() * dt;
  v.y -= FALL * dt; v.multiplyScalar(Math.exp(-.12 * dt)); w.multiplyScalar(Math.exp(-.35 * dt)).clampLength(0, 28);
  c.fx += v.x * dt; c.fz += v.y * dt; c.fy += v.z * dt; if (turn > 1e-6) q.premultiply(new THREE.Quaternion().setFromAxisAngle(w.clone().normalize(), turn));
  const iq = q.clone().invert(), inv = x => { x.applyQuaternion(iq); x.set(x.x * SPIN[0], x.y * SPIN[1], x.z * SPIN[2]); return x.applyQuaternion(q); }, nose = V(1, 0, 0).applyQuaternion(q);
  let knockUp = 0; if (v.y > 0 && c.fz > BASE + ROOF - 14 && c.fz < BASE + ROOF && T.line.some(e => e.roof && Math.hypot(e.x - c.fx, e.y - c.fy) < HALF)) { knockUp = v.y; v.y *= -.3; } // the ceiling of the tunnel
  const line = T.line.filter(e => Math.abs(e.x - c.fx) < 90 && Math.abs(e.y - c.fy) < 90), guard = T.guard.filter(g => Math.abs(g.x - c.fx) < 40 && Math.abs(g.y - c.fy) < 40), hits = []; let sink = 0, bang = knockUp, grounded = 0, on = knockUp ? 'metal' : '', rub = ''; const tin = line.some(e => e.roof); // is the tunnel near?
  const add = (r0, n, deep, mf, ms, what) => {
    const f = nose.clone().addScaledVector(n, -nose.dot(n)); if (f.lengthSq() < .01) f.set(n.y, -n.x, 0).lengthSq() < .01 && f.set(1, 0, 0); f.normalize();
    const e = {j: 0, axes: [[n, 0], [f, mf], [n.clone().cross(f), ms]].map(([d, mu]) => { const arm = r0.clone().cross(d), t = inv(arm.clone()); return {d, mu, arm, t, K: 1 + arm.dot(t), j: 0}; })}, vn = v.dot(n) + w.dot(e.axes[0].arm);
    e.aim = vn < -70 ? -.3 * vn : 0; if (-vn > bang) { bang = -vn; on = what; } if (!rub || rub === 'grass' || rub === 'road') rub = what; hits.push(e);
  };
  for (const [x, y, z, wheel] of hull(c.i)) {
    const r0 = V(x, y, z).applyQuaternion(q), X = c.fx + r0.x, Y = c.fy + r0.z, Z = c.fz + r0.y, h = under(X, Y, Z, c.front, line), deep = h - Z;
    if (deep > -.3) { // surface slope; an edge the car falls from has no slope
      const g = (a, b) => { const d = under(X + a, Y + b, Z + 2, c.front, line) - under(X - a, Y - b, Z + 2, c.front, line); return Math.abs(d) > 7 ? 0 : d / 4; }, n = V(-g(2, 0), 1, -g(0, 2)).normalize();
      add(r0, n, deep, wheel ? .24 : .45, wheel ? .62 : .45, h < 2 ? 'grass' : tin && h > BASE + 3 && h < BASE + ROOF + 4 ? 'metal' : 'road'); sink = Math.max(sink, deep); grounded++; // the wheels roll along the driving direction and scrape across it
    }
    let best = null, far = 1e9; for (const g of guard) { const d = (X - g.x) ** 2 + (Y - g.y) ** 2; if (d < far && Z < g.top && Z > (g.low || 0) - 3) { far = d; best = g; } }
    if (best) {
      const e = best.in || Math.sign((c.fx - best.x) * best.nx + (c.fy - best.y) * best.ny) || 1, deep = -e * ((X - best.x) * best.nx + (Y - best.y) * best.ny), along = Math.abs((X - best.x) * best.ny - (Y - best.y) * best.nx);
      if (deep > 0 && deep < 30 && along < 8) { add(r0, V(best.nx * e, 0, best.ny * e), deep, .3, .3, best.on || 'rail'); c.fx += best.nx * e * Math.min(2, deep * .3); c.fy += best.ny * e * Math.min(2, deep * .3); }
    }
  }
  for (let k = 0; k < 5; k++) for (const e of hits) for (const [i, a] of e.axes.entries()) {
    const s = v.dot(a.d) + w.dot(a.arm), was = a.j, top = i ? a.mu * e.axes[0].j : 1e9; a.j = clamp(was + ((i ? 0 : e.aim) - s) / a.K, i ? -top : 0, top); v.addScaledVector(a.d, a.j - was); w.addScaledVector(a.t, a.j - was);
  }
  // Solid posts and stands.
  const co = Math.cos(c.fh), si = Math.sin(c.fh), push = (n, arm, m, e, what) => { // impact with an obstacle that weighs as much as m cars
    const k = arm.clone().cross(n), t = inv(k.clone()), vn = v.dot(n) + w.dot(k); if (vn >= 0) return 0; const j = -(1 + e) * vn / (1 + k.dot(t) + 1 / m); v.addScaledVector(n, j); w.addScaledVector(t, j); if (-vn > bang) { bang = -vn; on = what; } return -vn; };
  for (const o of T.posts) {
    const dx = o.x - c.fx, dy = o.y - c.fy; if (Math.abs(dx) > 50 || Math.abs(dy) > 50 || c.fz - 2 > o.top) continue;
    const lx = dx * co + dy * si, lz = dy * co - dx * si, px = clamp(lx, -23, 23), pz = clamp(lz, -10, 10); let ex = px - lx, ez = pz - lz, d = Math.hypot(ex, ez); if (d >= o.r) continue;
    if (d < .01) { if (23 - Math.abs(lx) < 10 - Math.abs(lz)) { ex = -Math.sign(lx) || 1; ez = 0; } else { ex = 0; ez = -Math.sign(lz) || 1; } d = 1; }
    const n = V((ex * co - ez * si) / d, 0, (ex * si + ez * co) / d), deep = Math.min(3, o.r - Math.hypot(px - lx, pz - lz)); c.fx += n.x * deep; c.fy += n.z * deep; push(n, V(px * co - pz * si, 0, px * si + pz * co), 1e6, .25, 'post');
  }
  // Signs and boards are light: the car slows down and turns, they topple over and slide a little.
  for (const o of T.signs) {
    const dx = c.fx - o.x, dy = c.fy - o.y; if (o.hit || Math.abs(dx) > 75 || Math.abs(dy) > 75 || c.fz - 4 > o.top) continue;
    const dn = dx * o.nx + dy * o.ny, dt2 = dy * o.nx - dx * o.ny, a = reach(c.fh, o.nx, o.ny) + 1.5 - Math.abs(dn), b = reach(c.fh, -o.ny, o.nx) + o.w - Math.abs(dt2); if (a <= 0 || b <= 0) continue;
    const e = a < b ? Math.sign(dn) || 1 : Math.sign(dt2) || 1, n = a < b ? V(o.nx * e, 0, o.ny * e) : V(-o.ny * e, 0, o.nx * e), at = clamp(dt2, -o.w, o.w) - dt2, was = v.clone(), hit = push(n, V(-o.nx * dn - o.ny * at, 2, -o.ny * dn + o.nx * at), .5, .15, 'board');
    if (hit > 25) { const way = Math.sign(was.x * o.nx + was.z * o.ny) || 1; Object.assign(o, {hit: 1e-6, way, a: .01, va: clamp(hit / 24, 2.5, 15), vx: was.x * .4, vy: was.z * .4, end: LEAN - Math.asin(clamp(under(o.x + o.nx * way * o.top * .8, o.y + o.ny * way * o.top * .8, 12) / o.top, 0, .6))}); }
  }
  c.fz += Math.max(0, sink - .2) * .35;
  if (grounded > 2 && v.lengthSq() < 900 && w.lengthSq() < 4) { v.multiplyScalar(.9); w.multiplyScalar(.85); }
  c.rub = Math.max((c.rub || 0) * Math.exp(-14 * dt), rub ? v.length() : 0); if (rub) c.rubOn = rub; // sliding over the surface, for the scraping sound
  if (bang > 50 && (!c.hitAt || c.off < c.hitAt - (on === c.hitOn ? .07 : .035))) { c.hitAt = c.off; c.hitOn = on; thud(c, bang, on); if (bang > 160) puff(c, 4); }
  c.q = q.normalize().toArray(); c.w = w.toArray(); [c.fvx, c.fvz, c.fvy] = v.toArray(); c.fh = Math.atan2(nose.z, nose.x);
}
function thud(c, v, on = 'car') { // impact in flight; on = what it hit; the first hard landing after a fall raises the dust
  const first = c.drop && v > 150; if (first) { c.drop = false; c.pow = WORDS[c.crashes % 5]; puff(c, 10); }
  if (phase !== 'menu') bounce(c.i, v, on);
}
const FOOT = 5, LEAN = Math.PI / 2 + .1; // radius of the round bases of a sign; a toppled sign lies on their edge and on the top of the board, so it tips a little past level
function topple(dt) { // a toppled sign stays down until the next race
  for (const o of T.signs) {
    if (!o.hit || o.still) continue; o.hit += dt; o.moved = true;
    const q = Math.exp(-4.5 * dt), nx = o.nx * o.way, ny = o.ny * o.way; o.px += o.vx * dt; o.py += o.vy * dt; o.vx *= q; o.vy *= q;
    // It must not lie across the track where cars drive: it slides off next to it.
    const over = (px, py) => { // deepest overlap with the track: direction out, or null
      let near = null, far = (HALF + 4) ** 2; for (const [a, b] of [[0, 0], [0, 1], [0, -1], [.5, 1], [.5, -1], [1, 0], [1, 1], [1, -1]]) {
        const x = o.x + px + nx * a * o.top - o.ny * b * o.w, y = o.y + py + ny * a * o.top + o.nx * b * o.w; for (const e of T.line) { const d = (x - e.x) ** 2 + (y - e.y) ** 2; if (d < far) { far = d; near = [x - e.x, y - e.y]; } } } return near; };
    const near = over(o.px, o.py);
    if (near && o.hit > 1.2 && !o.goal) search: for (let r = 6; r < 200; r += 6) for (let k = 0; k < 16; k++) { const x = o.px + Math.cos(k * Math.PI / 8) * r, y = o.py + Math.sin(k * Math.PI / 8) * r; if (!over(x, y)) { o.goal = [x, y]; break search; } } // stuck between branches: the nearest free place
    if (o.goal) { const e = 1 - Math.exp(-5 * dt); o.px += (o.goal[0] - o.px) * e; o.py += (o.goal[1] - o.py) * e; }
    else if (near) { const d = Math.hypot(...near) || 1; o.px += near[0] / d * 90 * dt; o.py += near[1] / d * 90 * dt; }
    o.end = LEAN - Math.asin(clamp(under(o.x + o.px + nx * o.top * .8, o.y + o.py + ny * o.top * .8, 12) / o.top, 0, .6));
    o.va += FALL * Math.sin(o.a) * 1.3 / o.top * dt; o.a += o.va * dt; if (o.a > o.end) { o.a = o.end; o.va = o.va > 2 ? -o.va * .25 : 0; }
    if (!o.va && !near && Math.hypot(o.vx, o.vy) < 2 || o.hit > 4) o.still = true;
  }
}
const reset = o => Object.assign(o, {hit: 0, still: false, goal: null, way: 1, a: 0, va: 0, px: 0, py: 0, vx: 0, vy: 0, moved: true});
// A flying car hits the others. A car in the slot slows down or gets a push; a hard hit from the side knocks it out of the slot.
function shove(c) {
  for (const b of cars) {
    if (b === c || b.safe || b.off && b.i > c.i) continue;
    const p = b.off ? null : T.pos(b.s - 17, b.lane), bz = p ? F(b.s - 17, b.lane).y + CG + b.air : b.fz; if (Math.abs(bz - c.fz) > 13) continue;
    const me = {x: c.fx, y: c.fy, h: c.fh, vx: c.fvx, vy: c.fvy, w: -c.w[1]}, it = p ? {x: p.x, y: p.y, h: p.h, vx: Math.cos(p.h) * b.v, vy: Math.sin(p.h) * b.v, w: p.k * b.v} : {x: b.fx, y: b.fy, h: b.fh, vx: b.fvx, vy: b.fvy, w: -b.w[1]}, k = clash(me, it); let out = !p; if (!k) continue;
    if (p) {
      const co = Math.cos(p.h), si = Math.sin(p.h), side = k.b[1] * co - k.b[0] * si;
      if (Math.abs(side) > 110 && !b.done) { knock(b, 7, phase === 'menu', k.b); out = true; if (phase === 'race') { say('Collision!'); sayOff = time + 1.2; } }
      else if (!b.done) b.v = clamp(b.v + k.b[0] * co + k.b[1] * si, 0, VMAX);
    }
    const m = Math.min(k.deep, 4) * (out ? .5 : 1);
    for (const [e, d, sign] of p || !out ? [[c, k.a, -1]] : [[c, k.a, -1], [b, k.b, 1]]) { e.fx += sign * k.nx * m; e.fy += sign * k.ny * m; e.fvx += d[0]; e.fvy += d[1]; e.w[1] -= d[2]; e.fvz += d[3]; }
    if (k.hit > 60) thud(c, k.hit);
  }
  for (const o of T.toys) { // a car lying around can be pushed away
    if (Math.abs(o.x - c.fx) > 50 || Math.abs(o.y - c.fy) > 50 || Math.abs(c.fz - o.h) > 11) continue;
    const k = clash({x: c.fx, y: c.fy, h: c.fh, vx: c.fvx, vy: c.fvy, w: -c.w[1]}, {x: o.x, y: o.y, h: o.a, vx: o.vx, vy: o.vy, w: o.w}); if (!k) continue;
    const m = Math.min(k.deep, 4) * .5; c.fx -= k.nx * m; c.fy -= k.ny * m; c.fvx += k.a[0]; c.fvy += k.a[1]; c.w[1] -= k.a[2]; c.fvz += k.a[3]; o.x += k.nx * m; o.y += k.ny * m; o.vx += k.b[0]; o.vy += k.b[1]; o.w += k.b[2]; o.live = true; if (k.hit > 60) thud(c, k.hit);
  }
}
// A pushed toy car slides on the grass until it stops. It must not get onto the track, it bounces off its edge.
function slide(dt) {
  for (const o of T.toys) {
    if (!o.live) continue; const q = Math.exp(-2.6 * dt), min = HALF + 16; o.x += o.vx * dt; o.y += o.vy * dt; o.a += o.w * dt; o.vx *= q; o.vy *= q; o.w *= q; o.moved = true;
    let near = null, far = min * min; for (const e of T.line) { const d = (o.x - e.x) ** 2 + (o.y - e.y) ** 2; if (d < far) { far = d; near = e; } }
    if (near) { const d = Math.sqrt(far) || 1, nx = (o.x - near.x) / d, ny = (o.y - near.y) / d, v = o.vx * nx + o.vy * ny, m = Math.min(min - d, 200 * dt); o.x += nx * m; o.y += ny * m; if (v < 0) { o.vx -= 1.3 * v * nx; o.vy -= 1.3 * v * ny; } }
    else if (Math.hypot(o.vx, o.vy) < 2 && Math.abs(o.w) < .05) o.live = false;
  }
}
const putBack = o => Object.assign(o, {x: o.at[0], y: o.at[1], a: o.at[2], vx: 0, vy: 0, w: 0, live: false, moved: true});
function basis(s, o) {
  const p = F(s, o), f = F(s + 3, o).sub(F(s - 3, o)).normalize(), r = F0(s, o + 1).sub(F0(s, o - 1)).normalize(), u = r.clone().cross(f).normalize();
  r.crossVectors(f, u); return {p, f, r, u, m: new THREE.Matrix4().makeBasis(f, u, r).setPosition(p)};
}

const tex = (w, h, fn, rx = 1, ry = 1) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const t = new THREE.CanvasTexture(c); (t.redo = () => { fn(c.getContext('2d'), w, h); t.needsUpdate = true; })(); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8; return t; };
const mat = (color, o = {}) => new THREE.MeshPhongMaterial({color, shininess: 25, specular: 0x222222, ...o});
const MATS = {}; const M = (c, o) => MATS[c + JSON.stringify(o || '')] ??= Object.assign(mat(c, o), {plain: !o});
const G = {}; // shared shapes
function shapes() {
  Object.assign(G, {box: new THREE.BoxGeometry(1, 1, 1), cyl: new THREE.CylinderGeometry(1, 1, 1, 20), leg: new THREE.CylinderGeometry(1, 1, 1, 14), leg8: new THREE.CylinderGeometry(1, 1, 1, 9), ball: new THREE.SphereGeometry(1, 14, 10), plane: new THREE.PlaneGeometry(1, 1)});
}
// Identical objects are drawn at once (InstancedMesh) so that a mobile can cope too.
let pile, tag = null;
const put3 = (g, m, x, y, z, sx, sy, sz, q, parent, color) => {
  const a = new THREE.Matrix4().compose(V(x, y, z), q || new THREE.Quaternion(), V(sx, sy, sz)); if (parent) a.premultiply(parent);
  if (m.plain && !color) { color = m.color; m = M(0xffffff); }
  if (m.plain && color && m !== M(0xffffff)) m = M(0xffffff);
  const k = g.uuid + m.uuid; (pile.get(k) || pile.set(k, {g, m, l: []}).get(k)).l.push([a, color, tag]);
};
function flush(to, shadow = true) {
  const lots = []; for (const {g, m, l} of pile.values()) { // many small parts are divided by place, so that those out of view are not drawn
    if (l.length < 60) { lots.push({g, m, l}); continue; }
    const cells = new Map(); for (const q of l) { const e = q[0].elements, k = Math.floor(e[12] / 650) + '/' + Math.floor(e[14] / 650); (cells.get(k) || cells.set(k, []).get(k)).push(q); } for (const c of cells.values()) lots.push({g, m, l: c});
  }
  for (const {g, m, l} of lots) {
    const e = new THREE.InstancedMesh(g, m, l.length); l.forEach(([a, c, o], i) => { e.setMatrixAt(i, a); o?.parts.push([e, i, a]); if (c) e.setColorAt(i, c.isColor ? c : new THREE.Color(c)); });
    e.castShadow = shadow; e.receiveShadow = true; e.computeBoundingSphere(); to.add(e);
  }
  pile = new Map();
}
// Start board: a 3D version of #lamps from the CSS, 4 px = 1 unit before m makes it smaller, the same colours as there. The front faces +z.
function startBoard(m) {
  const flat = (g, w, h) => { const p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / w + .5, p.getY(i) / h + .5); return g; };
  const lathe = (pts, n = 48) => new THREE.LatheGeometry(pts.reverse().map(([x, y]) => new THREE.Vector2(x, y)), n).rotateX(Math.PI / 2);
  const stops = (g, l) => { l.forEach(([p, c]) => g.addColorStop(p, c)); return g; };
  const disc = l => tex(256, 256, (c, w) => { c.fillStyle = stops(c.createRadialGradient(128, 128, 0, 128, 128, 128), l); c.fillRect(0, 0, w, w); });
  if (!G.board) {
    const w = 34.4, h = 11.65, r = 2.4, s = new THREE.Shape(); // a bevel of .6 adds the rest up to 70 × 24.5
    s.moveTo(r - w, -h); s.lineTo(w - r, -h); s.absarc(w - r, r - h, r, -Math.PI / 2, 0); s.lineTo(w, h - r); s.absarc(w - r, h - r, r, 0, Math.PI / 2); s.lineTo(r - w, h); s.absarc(r - w, h - r, r, Math.PI / 2, Math.PI); s.lineTo(-w, r - h); s.absarc(r - w, r - h, r, Math.PI, Math.PI * 1.5);
    G.board = flat(new THREE.ExtrudeGeometry(s, {depth: 6.8, bevelSize: .6, bevelThickness: .6, bevelSegments: 4, curveSegments: 10}).translate(0, 0, -7.4), 70, 24.5);
    G.bezel = lathe([[6.4, .2], [6.5, 1], [6.8, 1.4], [7.2, 1.4], [7.6, 1], [7.75, .4], [7.75, -.2]]);
    { const u = G.bezel.attributes.uv; for (let i = 0; i < u.count; i++) u.setX(i, .4167 - u.getX(i)); } // the gradient starts 30° from vertical, clockwise
    G.led = flat(lathe([...[...Array(13).keys()].map(i => [6 * Math.sin(i * Math.PI / 24), .3 + 3.9 * Math.cos(i * Math.PI / 24)]), [6.5, .3]]), 13, 13);
    G.screw = flat(lathe([[0, .5], [.5, .42], [.85, .2], [1, -.1]], 20), 2.5, 2.5);
  }
  const own = (map, o) => mat(0xffffff, {map, emissiveMap: map, emissive: 0x8a98ae, ...o}); // the front is in the shade of the beam, a little light of its own keeps the CSS colours
  // A domed LED: colour, darker rim, soft highlight on top across the full width and a faint reflection below. #lamps in the CSS has the same layers.
  const face = (a, b, c, ring, shine) => tex(256, 256, (g, w) => {
    const d = w * 12 / 13, o = (w - d) / 2, oval = (rx, ry, y, l) => { g.save(); g.translate(w / 2, o + y * d); g.scale(rx * d, ry * d); g.fillStyle = stops(g.createRadialGradient(0, 0, 0, 0, 0, 1), l); g.beginPath(); g.arc(0, 0, 1, 0, 7); g.fill(); g.restore(); }, white = k => `rgba(255,255,255,${k})`;
    const dull = shine < .5 && save.comic, hi = dull ? 0 : shine; // the comic drawing would turn a soft highlight on a dark LED into a blot, so it gets a drawn arc
    g.fillStyle = ring; g.fillRect(0, 0, w, w); g.save(); g.beginPath(); g.arc(w / 2, w / 2, d / 2, 0, 7); g.clip();
    g.fillStyle = stops(g.createRadialGradient(w / 2, o + d * .6, 0, w / 2, o + d * .6, d * .78), dull ? [[0, c], [1, c]] : [[0, a], [.32, b], [.7, c]]); g.fillRect(0, 0, w, w);
    oval(.5, .5, .5, [[0, '#0000'], [.5, '#0000'], [.72, '#0002'], [1, '#0009']]); oval(.38, .13, .91, [[0, white(hi * .4)], [1, white(0)]]); oval(.37, .25, .23, [[0, white(hi)], [.45, white(hi * .55)], [1, white(0)]]);
    if (dull) { g.strokeStyle = '#8b97a6'; g.lineWidth = d * .07; g.lineCap = 'round'; g.beginPath(); g.arc(w / 2, w / 2, d * .36, Math.PI * 1.17, Math.PI * 1.6); g.stroke(); } g.restore();
  });
  skin.board ??= own(tex(8, 256, (c, w, h) => { c.fillStyle = stops(c.createLinearGradient(0, 0, 0, h), [[0, '#3a4049'], [.12, '#1d2127'], [.88, '#14171c'], [1, '#0a0c0f']]); c.fillRect(0, 0, w, h); }), {shininess: 30});
  skin.chrome ??= own(tex(512, 8, (c, w, h) => { c.fillStyle = stops(c.createLinearGradient(0, 0, w, 0), [[0, '#f4f7fa'], [.14, '#7d8792'], [.27, '#dfe5ea'], [.42, '#59626c'], [.55, '#cdd5dc'], [.7, '#6d7782'], [.84, '#eef2f5'], [.93, '#808a95'], [1, '#f4f7fa']]); c.fillRect(0, 0, w, h); }), {shininess: 60, specular: 0x333333});
  skin.screw ??= own(disc([[0, '#d3dae1'], [.6, '#79828d'], [.8, '#2a2f36'], [1, '#2a2f36']]));
  skin.off ??= face('#525a64', '#3a414a', '#23282e', '#0b0d10', .34);
  skin.red ??= face('#ff7a68', '#ff3b3c', '#f5182a', '#3a0207', .8); skin.green ??= face('#86ffa2', '#3aec6c', '#12cf50', '#022e12', .8);
  // The glow lies only around the LED, on its front it would make a blot.
  skin.glow ??= tex(256, 256, (c, w) => { c.fillStyle = stops(c.createRadialGradient(128, 128, 0, 128, 128, 128), [[0, '#fff0'], [.46, '#fff0'], [.48, '#ffffff80'], [.6, '#ffffff40'], [.78, '#ffffff14'], [1, '#fff0']]); c.fillRect(0, 0, w, w); });
  put3(G.board, skin.board, 0, 0, 0, 1, 1, 1, null, m); for (const x of [-32, 32]) for (const y of [-9.25, 9.25]) put3(G.screw, skin.screw, x, y, 0, 1, 1, 1, null, m);
  return [-19.5, 0, 19.5].map(x => {
    const l = own(skin.off, {specular: 0}); put3(G.bezel, skin.chrome, x, 0, 0, 1, 1, 1, null, m); put3(G.led, l, x, 0, 0, 1, 1, 1, null, m);
    const e = l.glow = new THREE.Mesh(G.plane, new THREE.MeshBasicMaterial({map: skin.glow, transparent: true, depthWrite: false})); e.applyMatrix4(new THREE.Matrix4().compose(V(x, 0, 1.6), new THREE.Quaternion(), V(27, 27, 1)).premultiply(m)); e.visible = false; e.renderOrder = 4; world.add(e); return l;
  });
}
const turn = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));

function ribbon(fa, fb, a, b, m, unit = 78, cast = true) {
  const n = Math.max(2, Math.ceil((b - a) / 6)), P = [], U = [], I = [];
  for (let i = 0; i <= n; i++) { const s = a + (b - a) * i / n, p = fa(s), q = fb(s); P.push(p.x, p.y, p.z, q.x, q.y, q.z); U.push(0, s / unit, 1, s / unit); if (i < n) { const k = i * 2; I.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals();
  const e = new THREE.Mesh(g, m); e.castShadow = cast; e.receiveShadow = true; world.add(e); return e;
}
function runs(test) { const out = []; let a = null; for (let s = 0; s <= T.L; s += 6) { const ok = s + 6 <= T.L && test(s); if (ok && a === null) a = s; if (!ok && a !== null) { out.push([a, Math.min(T.L, s)]); a = null; } } return out; }

/* Surroundings: the lawn lies on a light grey tablecloth with crossing stripes that runs to the horizon, with a blue sky above. */
function room() {
  const g = new THREE.Group(); scene.add(g);
  const ground = big.floor = new THREE.MeshLambertMaterial(); big.net = {far: {value: scene.background}, ink: {value: new THREE.Color()}, mat: {value: new THREE.Vector3(0, 915, 670)}};
  ground.onBeforeCompile = q => {
    Object.assign(q.uniforms, big.net);
    q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vNet;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvNet = (modelMatrix * vec4(position, 1.)).xz;');
    // The stripes are averaged over the area of a pixel: the edges are smooth and merge into one colour in the distance, so nothing flickers.
    q.fragmentShader = q.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vNet; uniform vec3 far, ink, mat;
      vec2 area(vec2 x) { return floor(x) * .5 + min(fract(x), .5); }
      float cloth(vec2 p) { vec2 d = max(fwidth(p), 1e-4), s = (area(p + d * .5) - area(p - d * .5)) / d; return (s.x + s.y) * .5; } // 0 = cloth, .5 = stripe, 1 = crossing`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      vec2 e = abs(vNet - vec2(mat.x + 8., 5.)) - mat.yz + 90.; diffuseColor.rgb *= 1. - .3 * exp(-max(length(max(e, 0.)) - 90., 0.) / 16.); // soft shadow under the edge of the lawn`)
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n gl_FragColor.rgb = mix(min(gl_FragColor.rgb, 1.) * mix(vec3(1.), ink, cloth(vNet / 200.)), far, smoothstep(2500., 11000., length(vNet - cameraPosition.xz)));');
  };
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(32000, 32000), ground); floor.rotation.x = -Math.PI / 2; floor.position.y = -2; floor.receiveShadow = true; g.add(floor);
  // The sky is infinitely far away: a sphere around each camera, from a light horizon to blue at the top, by day with a glow around the low sun.
  const sky = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 24), new THREE.ShaderMaterial({side: THREE.BackSide, depthWrite: false, uniforms: {far: big.net.far, top: big.top = {value: new THREE.Color()}, glow: big.glow = {value: new THREE.Color()}, sunny: {value: LOW_SUN}},
    vertexShader: 'varying vec3 way; void main() { way = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position.z = gl_Position.w * .999999; }',
    fragmentShader: 'uniform vec3 far, top, glow, sunny; varying vec3 way; void main() { vec3 w = normalize(way); float a = max(dot(w, sunny), 0.); vec3 c = mix(far, top, pow(smoothstep(-.02, .42, w.y), .6)); if (glow.r > 0.) c = mix(c, glow, .5 * pow(a, 6.) + .45 * pow(a, 70.)) + vec3(7., 5.6, 3.4) * smoothstep(.9989, .9995, a); gl_FragColor = vec4(c, 1.);\n#include <colorspace_fragment>\n}'})); sky.frustumCulled = false; g.add(sky);
  const rr = (w, h, r) => { const s = new THREE.Shape(); s.moveTo(-w + r, -h); s.lineTo(w - r, -h); s.quadraticCurveTo(w, -h, w, -h + r); s.lineTo(w, h - r); s.quadraticCurveTo(w, h, w - r, h); s.lineTo(-w + r, h); s.quadraticCurveTo(-w, h, -w, h - r); s.lineTo(-w, -h + r); s.quadraticCurveTo(-w, -h, -w + r, -h); return new THREE.ShapeGeometry(s, 10); };
  // Lawn: mown stripes and single blades; they are drawn over the edge too, so that the texture tiles.
  const lawn = tex(1024, 1024, (c, w) => {
    const r = rng(9), q = ['#4f9434', '#5ca63c', '#6cb548', '#458a30', '#7cc053', '#3f7f2c']; c.fillStyle = '#56a039'; c.fillRect(0, 0, w, w); c.lineCap = 'round';
    for (let i = 0; i < 26000; i++) { const x = r() * w, y = r() * w, a = r() * 6.28, l = 5 + r() * 9, dx = Math.cos(a) * l, dy = Math.sin(a) * l; c.strokeStyle = q[r() * 6 | 0]; c.globalAlpha = .55; c.lineWidth = 1.2 + r() * 1.4; c.beginPath(); for (const X of x < 16 ? [x, x + w] : x > w - 16 ? [x, x - w] : [x]) for (const Y of y < 16 ? [y, y + w] : y > w - 16 ? [y, y - w] : [y]) { c.moveTo(X, Y); c.lineTo(X + dx, Y + dy); } c.stroke(); }
    c.globalAlpha = 1; c.fillStyle = '#ffffff16'; c.fillRect(0, 0, w / 2, w); c.fillStyle = '#00200018'; c.fillRect(w / 2, 0, w / 2, w);
  }, 1 / 260, 1 / 260);
  big.lawn = [];
  for (const [w, h, y, m] of [[915, 670, -1, mat(0x2c5a22, {shininess: 4})], [903, 658, 0, mat(0xffffff, {map: lawn, shininess: 2})]]) { const e = new THREE.Mesh(rr(w, h, 90), m); e.rotation.x = -Math.PI / 2; e.position.y = y; e.receiveShadow = true; g.add(e); big.lawn.push(e); }
  g.traverse(e => { e.renderOrder = 2; }); // the surroundings are drawn after the track and the cars, so hidden places are not computed twice
}

const clear = (X, Y, d, skip) => !T.line.some(q => (q.x - X) ** 2 + (q.y - Y) ** 2 < d * d && !(skip && skip(q)));
