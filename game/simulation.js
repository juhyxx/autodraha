/* ---------- Simulation step ---------- */
function tick(dt) {
  if (phase === 'count') {
    const was = Math.floor(count / .8); count += dt; const now = Math.floor(count / .8);
    cars.forEach(c => { if (held[c.i].size && count > .8 && !c.jump) { c.jump = true; say('False start: ' + nm(c.i)); } });
    if (now !== was && now <= 3) { lamps(now); beep(330, .15); }
    if (count > 3.1) { phase = 'race'; lamps(3, true); beep(880, .45); say(); cars.forEach(c => { if (c.jump) c.stall = 1.2; }); }
    return;
  }
  const isDemo = phase === 'menu'; topple(dt); slide(dt);
  if (phase === 'race' || phase === 'end') { const o = time; time += dt; if (o < .9 && time >= .9) lamps(-1); }
  for (const c of cars) {
    if (c.off) {
      c.off -= dt; tumble(c, dt);
      const X = T.box; if (c.fx < X.x0 - 330 || c.fx > X.x1 + 330) { c.fvx *= -.4; c.fx = clamp(c.fx, X.x0 - 330, X.x1 + 330); }
      if (c.fy < X.y0 - 330 || c.fy > X.y1 + 330) { c.fvy *= -.4; c.fy = clamp(c.fy, X.y0 - 330, X.y1 + 330); }
      shove(c);
      if (c.off <= 0) { c.off = 0; c.v = 0; c.u = 0; c.slip = c.air = c.rise = c.tip = 0; }
      continue;
    }
    if (c.safe) c.safe = Math.max(0, c.safe - dt);
    if (c.stall) { c.stall = Math.max(0, c.stall - dt); continue; }
    const g = GRIP[save.mag], gas = isDemo ? botGas(c, T, g * c.kg, [1.05, 1, 1.03, .96][c.i]) : c.done ? false : held[c.i].size > 0;
    const before = c.s, fly = stepCar(c, gas, T, g, dt);
    fume(c, dt); if (!fly) contact(c, dt);
    if (c.land > 60 && !fly) { const p = F(c.s - 17, c.lane); c.fx = p.x + W / 2; c.fy = p.z + H / 2; c.fz = p.y; c.fvx = c.fvy = 0; puff(c, 4); if (!isDemo) bounce(c.i, c.land, 'road'); } // landing after a jump
    if (!isDemo && !c.done) {
      const lap = Math.floor(c.s / T.L);
      if (c.s >= 0 && lap > c.lap || before < 0 && c.s >= 0) {
        const t = time - dt * (c.s - Math.max(0, lap) * T.L) / Math.max(1e-6, c.s - before);
        if (lap > c.lap) { const l = t - c.lapAt; if (!c.best || l < c.best) c.best = l; c.lap = lap; beep(560 + c.i * 90, .07); c.lapAt = t; }
        if (lap >= save.laps) { c.done = t; c.lap = save.laps; }
      }
    }
    if (fly && !c.done) knock(c, fly, isDemo);
  }
  for (const z of T.cross) if (z.level) for (const a of cars) for (const b of cars) if (free(a) && free(b) && offTo(a.s, z.under) < z.bh + 60 && offTo(b.s, z.bridge) < z.bh + 60) {
    // Both cars are in the crossroads, each on a different branch: do their bodies overlap?
    const [p, q] = [a, b].map(c => { const e = T.pos(c.s - 17, c.lane); return {x: e.x, y: e.y, h: e.h, vx: Math.cos(e.h) * c.v, vy: Math.sin(e.h) * c.v, w: e.k * c.v}; }), k = clash(p, q);
    if (k) { knock(a, 3, isDemo, k.a); knock(b, 3, isDemo, k.b); if (!isDemo && phase === 'race') { say('Collision!'); sayOff = time + 1.2; } }
  }
  // Squeeze: two neighbouring cars do not fit side by side. The one behind flies off; if they are exactly side by side, both do.
  if (T.pinch) for (let i = 1; i < cars.length; i++) {
    const a = cars[i - 1], b = cars[i]; if (!free(a) || !free(b) || T.slim(a.s - 17) < .8 || T.slim(b.s - 17) < .8) continue;
    const d = ((a.s - b.s) % T.L + T.L * 1.5) % T.L - T.L / 2; if (Math.abs(d) > 44) continue;
    const h = T.at(a.s).h, push = [-Math.sin(h) * 150, Math.cos(h) * 150, 2.5]; // how much the neighbour pushes it out and spins it
    if (d < 8) knock(a, 5, isDemo, push.map(v => -v)); if (d > -8) knock(b, 5, isDemo, push);
    if (!isDemo && phase === 'race') { say('Squeezed out!'); sayOff = time + 1.2; }
  }
  if (sayOff && time > sayOff && (phase === 'race' || phase === 'end')) { sayOff = 0; say(); }
  if (phase === 'race') {
    const f = cars.filter(c => c.done);
    if (f.length) {
      const t0 = Math.min(...f.map(c => c.done)); winner = f.filter(c => c.done === t0).map(c => c.i);
      phase = 'end'; endAt = 0; beep(1040, .5);
    }
  } else if (phase === 'end') {
    // The race ends only when everyone has finished.
    if (!endAt && cars.every(c => c.done)) endAt = time + 1.4;
    if (endAt && time >= endAt) results();
  }
}
const free = c => !c.off && !c.done && !c.safe, offTo = (s, z) => { const d = Math.abs(((s - z) % T.L + T.L) % T.L); return Math.min(d, T.L - d); };
/* A car that has flown off is a rigid body: it has the exact speed, direction and rotation of the moment it left the slot, and from then on only gravity, friction and impacts drive it.
   fx, fy, fz = centre of mass, fvx, fvy, fvz = velocity, q = orientation, w = rotation around the scene axes. */
const CG = 5, FALL = 950, SPIN = [1 / 39, 1 / 203, 1 / 188]; // height of the centre of mass, gravity, inverse moments of inertia (roll, yaw, pitch)
// Points where the car touches its surroundings: the farthest places of the real model (with wheels) in all directions, measured from the centre of mass.
const shells = {};
function hull(i, id = save.cars[i]) {
  if (shells[id]) return shells[id];
  const set = geometry(id, CARS[id].colors.paint[0]), all = [], out = [];
  for (const g of Object.values(set.body)) { const a = g.attributes.position; for (let k = 0; k < a.count; k++) all.push([a.getX(k) + 17, a.getY(k) - CG, a.getZ(k), 0]); }
  for (const [n, x, y, z] of CARS[id].wheels) { const t = Math.max(...Object.values(set[n]).map(g => { g.computeBoundingBox(); return Math.max(-g.boundingBox.min.z, g.boundingBox.max.z); })); for (const e of [-t, t]) for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6; all.push([x + 17 + Math.sin(a) * y, y - Math.cos(a) * y - CG, z + e, k === 0 ? 1 : 0]); } }
  for (let a = -3; a < 4; a++) for (let b = -3; b < 4; b++) for (let c = -3; c < 4; c++) {
    if (Math.max(Math.abs(a), Math.abs(b), Math.abs(c)) < 3) continue; let best = null, far = -1e9;
    for (const q of all) { const d = q[0] * a / 23 + q[1] * b / 6 + q[2] * c / 10; if (d > far) { far = d; best = q; } }
    if (!out.some(q => Math.hypot(q[0] - best[0], q[1] - best[1], q[2] - best[2]) < 1.2)) out.push(best);
  }
  for (const q of all) if (q[3] && !out.includes(q) && !out.some(e => e[3] && Math.hypot(e[0] - q[0], e[2] - q[2]) < 3)) out.push(q); // all wheels stand on the ground
  return shells[id] = out;
}
// Collision of two bodies (rectangles seen from above). Returns the direction, depth and velocity change of both cars; b.fixed = a car guided by the slot.
const reach = (h, nx, ny) => { const d = Math.abs(Math.cos(h) * nx + Math.sin(h) * ny); return 23 * d + 10 * Math.sqrt(Math.max(0, 1 - d * d)); };
function clash(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y; let deep = 1e9, nx = 0, ny = 0;
  for (const h of [a.h, a.h + Math.PI / 2, b.h, b.h + Math.PI / 2]) {
    let x = Math.cos(h), y = Math.sin(h), d = dx * x + dy * y; if (d < 0) { x = -x; y = -y; d = -d; }
    const q = reach(a.h, x, y) + reach(b.h, x, y) - d; if (q <= 0) return null; if (q < deep) { deep = q; nx = x; ny = y; }
  }
  const t = clamp((dy * nx - dx * ny) / 2, -18, 18), n = reach(a.h, nx, ny) - deep / 2, ax = nx * n - ny * t, ay = ny * n + nx * t, bx = ax - dx, by = ay - dy;
  const ux = a.vx - a.w * ay - b.vx + b.w * by, uy = a.vy + a.w * ax - b.vy - b.w * bx, hit = ux * nx + uy * ny, la = ax * ny - ay * nx, lb = bx * ny - by * nx;
  const K = 1 + la * la * SPIN[1] + (b.fixed ? 0 : 1 + lb * lb * SPIN[1]), j = Math.max(0, hit) * 1.25 / K, f = clamp((uy * nx - ux * ny) / K, -.3 * j, .3 * j), jx = nx * j - ny * f, jy = ny * j + nx * f;
  return {nx, ny, deep, hit, a: [-jx, -jy, -(ax * jy - ay * jx) * SPIN[1], j * .15], b: [jx, jy, (bx * jy - by * jx) * SPIN[1], j * .15]};
}
// The car leaves the track: 1 = skid in a corner, 2 = fall from a loop or a barrel roll, 3 = collision, 4 = fall from a wall, 5 = pushed out in a squeeze, 6 = hammerhead not climbed, 7 = knocked out by a flying car, 8 = botched jump on a hump, 9 = fell into the gap. hit = velocity change from the other car [x, y, yaw, up].
function knock(c, why, quiet, hit = [0, 0, 0]) {
  const a = T.at(c.s), b = seat(c.s, c.lane), m = hop(c, b.m.clone()).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(c.side * c.slip * -.1, -c.side * c.slip * .55, 0))), p = V(-17, CG, 0).applyMatrix4(m);
  // It flies along the tangent at full speed and rotates just as it was rotating with the track (corner, loop, wall) and in the skid.
  const v = b.f.clone().multiplyScalar(c.v), w = seat(c.s - 5, c.lane).f.cross(seat(c.s + 5, c.lane).f).multiplyScalar(c.v / 10);
  if (why === 1) w.addScaledVector(b.u, -c.side * .55 * Math.min(6, c.rate));
  if (why === 1) { const tip = b.f.clone().multiplyScalar(-c.side * Math.min(12, c.rate * 1.9)); w.add(tip); v.add(tip.cross(b.u.clone().multiplyScalar(CG).addScaledVector(b.r, c.side * 8.5))); } // the more excess speed, the more the centrifugal force tips it over the outer wheels
  if (a.hm || why === 4) v.addScaledVector(b.u, 80); // it comes off the vertical face
  if (why === 8) w.multiplyScalar(.3); // a lifted car no longer follows the slope of the hump, its nose drops only slowly
  v.y += c.rise; c.air = c.rise = c.tip = 0;
  v.x += hit[0]; v.z += hit[1]; w.y -= hit[2]; v.y += hit[3] || 0;
  c.front = why === 4; c.crashes++; c.off = 1.7; c.fx = p.x + W / 2; c.fy = p.z + H / 2; c.fz = p.y; c.q = new THREE.Quaternion().setFromRotationMatrix(m).toArray(); c.w = w.toArray(); c.fh = a.h; c.hitAt = c.rub = 0; c.hitOn = ''; [c.fvx, c.fvz, c.fvy] = v.toArray();
  c.drop = why === 2 || why === 4 || why === 6 || why === 8 || why === 9; // it falls from a height: the dust comes when it lands
  if (!c.drop) { c.pow = why === 1 ? 'WHOOSH!' : WORDS[c.crashes % 5]; puff(c, 14); }
  if (!quiet && (why === 3 || why === 5)) bounce(c.i, Math.hypot(hit[0], hit[1]), 'car'); // otherwise nothing has been hit yet, the sound comes with the first impact
  const back = to => { c.s -= ((c.s - to) % T.L + T.L) % T.L; };
  if (why === 2) back(a.g.head.d - T.back); // back for a new run-up before the first loop or barrel roll in the row
  if (a.hm) { c.slip = 0; back(a.g.d - 270); }
  if (why === 4) back(T.walls.reduce((a, w) => offTo(c.s, w.a) < offTo(c.s, a.a) ? w : a).a - 340);
  if (T.gap && offTo(c.s, (T.gap.d + T.gap.b) / 2) < (T.gap.b - T.gap.d) / 2 + 20) back(T.gap.d - 230); // from the ramp it would not gain enough speed
  if (why === 7) c.safe = 2.6;
  if (why === 5) { back(T.pinch.d - T.pinch.half - 190); c.safe = 2.6; }
  if (why === 3) { const [, to] = T.cross.filter(q => q.level).flatMap(q => [q.under, q.bridge].map(z => [offTo(c.s, z), z - q.bh - 45])).sort((x, y) => x[0] - y[0])[0]; back(to); c.safe = 2.6; }
}
// Smoke and dust: puffs that expand, rise and thin out. r0, r1 = radius at the beginning and at the end, a = density, life = duration.
const PUFFS = 320;
function cloud(p, v, r0, r1, a, life) {
  parts.push({x: p.x + W / 2, y: p.z + H / 2, z: p.y, vx: v.x, vy: v.z, vz: v.y, t: 0, life: life * (.8 + Math.random() * .4), r0, r1: r1 * (.8 + Math.random() * .4), a, rot: Math.random() * 6.283, spin: Math.random() * 1.6 - .8, tile: Math.random() * 4 | 0});
  if (parts.length > PUFFS) parts.shift();
}
function fume(c, dt) { // skid: both rear wheels smoke, the more the car slides, the more smoke; when starting from rest the wheels spin
  if (c.v < 4) c.spin = 1; else if (c.v > 190) c.spin = 0;
  const go = c.spin && c.u > .3 ? .5 * c.u * (1 - c.v / 190) : 0, skid = clamp((c.slip - .05) / .5, 0, 1) * clamp(c.v / 220, .2, 1), k = Math.max(skid, go); rubber(c, k); if (k < .01) return;
  c.fume = (c.fume || 0) + dt * (80 + 120 * k); if (c.fume < 1) return;
  const b = seat(c.s, c.lane), m = b.m.clone().multiply(new THREE.Matrix4().makeRotationY(-c.side * c.slip * .55)), rear = carM[c.i]?.wheels.filter(q => !q.front) || [], any = n => Math.random() * n - n / 2;
  for (; c.fume >= 1; c.fume--) {
    const e = rear[(c.tyre = 1 - (c.tyre || 0)) % rear.length]?.w.position || {x: -34, z: c.tyre ? 8 : -8};
    const v = b.f.clone().multiplyScalar(go > skid ? any(24) - 45 * go : c.v * .3 + any(40)).addScaledVector(b.r, -c.side * c.slip * 45 + any(26)).addScaledVector(b.u, 10 + Math.random() * 14); // the car drags it along for a while and the tail throws it outwards
    cloud(V(e.x - 3 + any(4), 2.5, e.z + any(3)).applyMatrix4(m), v, 4 + 2 * k, 15 + 13 * k, .28 + .32 * k, .8 + .6 * k);
  }
}
// Tyre marks: the rear wheels leave strips just above the track surface. The oldest are overwritten, everything is wiped before each race.
const MARKS = 9000; let marks, used = 0, next = 0, fresh = null;
function rubber(c, k) {
  if (!marks || k < .06 || c.air || phase !== 'race' && phase !== 'end') { c.trail = null; return; }
  if (c.trail && Math.abs(c.s - c.trail.s) < 5) return;
  const y = -c.side * c.slip * .55, co = Math.cos(y), si = Math.sin(y), a = Math.min(1, .45 + k) * .5;
  const now = (carM[c.i]?.wheels || []).filter(q => !q.front).map(({w: {position: {x, z}}}) => { const o = c.lane - x * si + z * co, s = c.s + x * co + z * si, q = Math.abs(z) * .2; return Math.abs(o) + q > HALF - 1 ? null : [F(s, o - q, .14), F(s, o + q, .14)]; });
  if (c.trail && c.s - c.trail.s < 30 && c.s > c.trail.s) now.forEach((e, i) => {
    const b = c.trail.now[i]; if (!e || !b) return; const {position: p, color: q} = marks.geometry.attributes, n = next * 4;
    [b[0], b[1], e[0], e[1]].forEach((v, j) => { p.setXYZ(n + j, v.x, v.y, v.z); q.setW(n + j, j < 2 ? c.trail.a : a); });
    (fresh ??= []).push(next); next = (next + 1) % MARKS; used = Math.max(used, next || MARKS);
  });
  c.trail = {s: c.s, now, a};
}
const wipe = () => { used = next = 0; fresh = null; marks?.geometry.setDrawRange(0, 0); cars.forEach(c => c.trail = null); };
function tread() {
  const g = new THREE.BufferGeometry(), I = new Uint32Array(MARKS * 6); for (let i = 0; i < MARKS; i++) I.set([0, 1, 2, 2, 1, 3].map(q => q + i * 4), i * 6);
  g.setIndex(new THREE.BufferAttribute(I, 1)); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MARKS * 12), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(MARKS * 16), 4).setUsage(THREE.DynamicDrawUsage)); g.setDrawRange(0, 0);
  const e = new THREE.Mesh(g, new THREE.MeshBasicMaterial({vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2})); e.frustumCulled = false; e.renderOrder = 1; return e;
}
// Sparks from the braids under the nose: blue streaks to the sides and a short flash. way = velocity, r = thickness or flash radius.
const SPARKS = 200; let sparks = [], arc;
function spark(c, n, wild = 1) {
  const b = seat(c.s, c.lane), rail = Math.random() < .5 ? -4.2 : 4.2, p = b.p.clone().addScaledVector(b.r, rail).addScaledVector(b.u, 1.2 + c.air), any = q => (Math.random() - .5) * q;
  sparks.push({p: p.clone().addScaledVector(b.u, .2), v: b.f.clone().multiplyScalar(c.v), r: 1.9 + .8 * wild + any(.6), /* low and small, so that it does not shine through a flat nose */ t: 0, life: .07 + .03 * wild, glow: true, spin: Math.random() * 6.283});
  for (let i = 0; i < n; i++) { const d = Math.random() < .7 ? Math.sign(rail) : -Math.sign(rail); sparks.push({c, p: p.clone(), v: b.f.clone().multiplyScalar(c.v * (.45 + Math.random() * .4)).addScaledVector(b.r, d * (45 + Math.random() * 90 * wild)).addScaledVector(b.u, 35 + Math.random() * 80 * wild), r: .42 + Math.random() * .36, t: 0, life: .16 + Math.random() * .26, spin: 0}); }
  if (sparks.length > SPARKS) sparks.splice(0, sparks.length - SPARKS);
  c.flash = Math.max(c.flash, Math.min(1, .35 + .45 * wild));
}
// Sparks fly out from under the car: until they are past its outline they stay below the floor, otherwise they would go through the bonnet.
function tuck() {
  for (const c of cars) {
    const own = sparks.filter(e => e.c === c); if (!own.length || c.off) continue; const b = seat(c.s, c.lane), a = -c.side * c.slip * .55, co = Math.cos(a), si = Math.sin(a), d = V(0, 0, 0);
    for (const e of own) { d.subVectors(e.p, b.p); const x = d.dot(b.f), z = d.dot(b.r), y = d.dot(b.u) - 1.3 - Math.max(0, c.air); if (y > 0 && Math.abs(x * co - z * si + 16) < 32 && Math.abs(x * si + z * co) < 12.5) e.p.addScaledVector(b.u, -y); else if (y > 0) e.c = null; } // once out, it flies freely
  }
}
// How weakly the braids press down: 0 = full weight of the car, 1 = weightless. In a loop or barrel roll, on the crest of a hump, on a wall ride and in the hammerhead.
function loose(c) {
  const a = T.at(c.s), v2 = c.v * c.v; if (c.air) return 1;
  if (a.hm) return a.hm.z > 12 ? .6 : 0;
  if (a.lp !== undefined) { const up = a.br ? -a.br.U[1] : -Math.cos(a.lp * 2 * Math.PI); return clamp(Math.max((up + .3) * .6, 1 - (v2 * (a.br ? a.br.bend : 1 / a.g.r) - GZ * up) / GZ), 0, 1); }
  if (T.walls.length && Math.abs(T.roll(c.s)) > .9) return .5;
  return clamp(-v2 * crest(T, c.s) / GZ, 0, 1);
}
// When it sparks: at track joints, in a skid, when adding throttle, on the other slots of a crossroads, on weak contact, and most of all after landing from a jump.
// The faster the car goes, the more dust the braids pick up and the more it sparks.
function contact(c, dt) {
  const j = Math.floor(c.s / 78), hop = j !== c.joint, dust = clamp(c.v / 480, 0, 1.1) ** 2, wild = .6 + .6 * dust, some = q => Math.round(q * (.6 + Math.random() * .8)); c.joint = j;
  const press = c.u > .5 && !c.gas; c.gas = c.u > .5 || c.gas && c.u > .15; // a tiny twitch of the throttle does not spark
  if (c.land > 60) { spark(c, 2 + some(8 * dust), 1 + .6 * dust); return; }
  if (c.air > PIN || missing(T, c.s)) return;
  let slot = 0; for (const z of T.cross) if (z.level) for (const m of [z.under, z.bridge]) { const d = ((c.s - m + T.L / 2) % T.L + T.L) % T.L - T.L / 2; if (Math.abs(d) < HALF + 15) slot = 1 + lanes.filter(l => d > l).length; }
  const cut = slot > 1 && slot !== c.over; c.over = slot; if (cut && c.v > 20) { spark(c, 1 + some(1 + 4 * dust), .8 + .4 * dust); return; }
  const pull = c.u * (1 - c.v / VMAX / c.kv); // current draw: highest when pulling away, almost none at full speed
  if (press) { spark(c, 1 + some(3 * pull), .7 + .3 * pull); return; }
  const odd = 3 * clamp(pull - .4, 0, 1) + (c.v < 60 ? 0 : .3 * dust + (1 + 7 * dust) * clamp(c.slip - .08, 0, .6) + (2.5 + 3 * dust) * loose(c));
  if (hop && c.v > 60 && Math.random() < .04 + .24 * dust || Math.random() < dt * odd) spark(c, 1 + some(6 * dust + 2 * clamp(pull - .4, 0, 1)), wild + c.slip * .4);
}
function arcs() {
  const g = new THREE.InstancedBufferGeometry(), p = new THREE.PlaneGeometry(2, 2); g.index = p.index; g.attributes.position = p.attributes.position; g.instanceCount = 0;
  for (const [k, n] of [['at', 3], ['way', 3], ['look', 4]]) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(SPARKS * n), n).setUsage(THREE.DynamicDrawUsage));
  const m = new THREE.ShaderMaterial({transparent: true, depthWrite: false, uniforms: {comic: {value: false}},
    vertexShader: `uniform bool comic; attribute vec3 at, way; attribute vec4 look; varying vec2 q; varying vec4 l;
      void main() {
        vec4 a = viewMatrix * vec4(at, 1.); q = position.xy; l = look;
        if (look.z > .5) { a.xy += q * look.x * (comic ? 1. : 1.1); gl_Position = projectionMatrix * a; vec4 n = projectionMatrix * vec4(a.xy, a.z + .6, 1.); gl_Position.z = n.z / n.w * gl_Position.w; }
        else { vec4 b = viewMatrix * vec4(at - way, 1.); vec2 d = a.xy / a.z - b.xy / b.z; d = dot(d, d) > 1e-10 ? normalize(d) : vec2(0., 1.); a = mix(b, a, q.x * .5 + .5); a.xy += vec2(-d.y, d.x) * q.y * max(look.x, -a.z * .0011) * (comic ? 1. : 1.9); gl_Position = projectionMatrix * a; }
      }`,
    fragmentShader: `uniform bool comic; varying vec2 q; varying vec4 l;
      void main() {
        float k, a; if (l.z > .5) { float r = length(q), f = atan(q.y, q.x) + l.w; k = 1. - r / mix(.42, 1., pow(abs(cos(f * 3.)), 5.)); if (comic) { if (k < 0.) discard; a = 1.; k = step(.38, k); } else { a = max(0., k); a = min(1., 1.5 * a + .9 * pow(max(0., 1. - r), 2.)); k = 1.3 * a - .45; } }
        else { k = 1. - abs(q.y); a = comic ? 1. : smoothstep(0., .45, k) * (.55 + .45 * (q.x * .5 + .5)); k = comic ? step(.45, k) : smoothstep(.4, .8, k); }
        gl_FragColor = vec4(mix(vec3(.05, .42, 1.), vec3(1.), clamp(k, 0., 1.)), comic ? a : a * l.y);
        #include <colorspace_fragment>
      }`});
  const e = new THREE.Mesh(g, m); e.frustumCulled = false; e.renderOrder = 6; return e;
}
// The flash lights up the track: a translucent blue glow lies on the surface and follows it even in a loop. It is drawn only under the cars that are sparking right now.
const GLINT = [10, 6]; let shine;
function gloss() {
  const [A, B] = GLINT, n = (A + 1) * (B + 1), g = new THREE.BufferGeometry(), I = [];
  for (let c = 0; c < 4; c++) for (let i = 0; i < A; i++) for (let j = 0; j < B; j++) { const o = c * n + i * (B + 1) + j; I.push(o, o + 1, o + B + 1, o + B + 1, o + 1, o + B + 2); }
  for (const k of ['position', 'look']) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(4 * n * 3), 3).setUsage(THREE.DynamicDrawUsage)); g.setIndex(I); g.setDrawRange(0, 0);
  const m = new THREE.ShaderMaterial({transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
    vertexShader: 'attribute vec3 look; varying vec3 l; void main() { l = look; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 l;
      void main() {
        float k = max(0., 1. - length(l.xy)); gl_FragColor = vec4(mix(vec3(.03, .25, 1.), vec3(.35, .7, 1.), k * k), k * k * (3. - 2. * k) * l.z);
        #include <colorspace_fragment>
      }`});
  const e = new THREE.Mesh(g, m); e.frustumCulled = false; e.renderOrder = 2; return e;
}
function shed() {
  const [A, B] = GLINT, g = shine.geometry, {position: p, look: q} = g.attributes; let i = 0, n = 0;
  if (!calm.matches) for (const c of cars) if (c.flash > .03 && !c.off && !missing(T, c.s)) {
    const s = shown(c), k = c.flash * (night ? .75 : .5); n++;
    for (let a = 0; a <= A; a++) for (let b = 0; b <= B; b++, i++) { const x = (a / A * 2 - 1) * 36, o = clamp(c.lane + (b / B * 2 - 1) * 28, 1 - HALF, HALF - 1), e = F(s + 3 + x, o, .75); p.setXYZ(i, e.x, e.y, e.z); q.setXYZ(i, x / 36, (o - c.lane) / 28, k); }
  }
  g.setDrawRange(0, n * A * B * 6); if (n) p.needsUpdate = q.needsUpdate = true;
}
function flash() { // sparks and new tyre marks go to the graphics card
  const {at, way, look: how} = arc.geometry.attributes; arc.geometry.instanceCount = sparks.length; arc.material.uniforms.comic.value = !!save.comic;
  shed(); sparks.forEach((e, i) => { const q = e.t / e.life; at.setXYZ(i, e.p.x, e.p.y, e.p.z); way.setXYZ(i, e.v.x * .026, e.v.y * .026, e.v.z * .026); how.setXYZW(i, e.r * (e.glow ? 1 - q * .5 : 1 - q * .7), 1 - q ** 3, e.glow ? 1 : 0, e.spin); });
  if (sparks.length) at.needsUpdate = way.needsUpdate = how.needsUpdate = true;
  if (fresh) { // only the added piece is sent; the whole strip after wrapping to the start
    const g = marks.geometry, a = Math.min(...fresh), n = Math.max(...fresh) - a + 1; for (const q of [g.attributes.position, g.attributes.color]) { q.updateRange.offset = a * 4 * q.itemSize; q.updateRange.count = n * 4 * q.itemSize; q.needsUpdate = true; } g.setDrawRange(0, used * 6); fresh = null;
  }
}
function puff(c, n) { // impact and landing: dust spreads in a ring
  const big = n > 5, p = V(c.fx - W / 2, c.fz, c.fy - H / 2);
  for (let i = 0; i < n; i++) { const f = Math.random() * 6.283, q = (big ? 75 : 40) * (.35 + Math.random() * .65); cloud(V(Math.cos(f) * 7, Math.random() * 4 - 2, Math.sin(f) * 7).add(p), V(Math.cos(f) * q + c.fvx * .15, 8 + Math.random() * 26, Math.sin(f) * q + c.fvy * .15), big ? 6 : 4, big ? 25 : 14, big ? .55 : .4, big ? 1.1 : .7); }
}
function drift(dt) {
  const q = Math.exp(-2.4 * dt); for (const p of parts) { p.t += dt; p.vx *= q; p.vy *= q; p.vz = 15 + (p.vz - 15) * q; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.spin * dt; }
  parts = parts.filter(p => p.t < p.life);
  for (const e of sparks) { e.t += dt; if (!e.glow) e.v.y -= 520 * dt; e.p.addScaledVector(e.v, dt); } tuck(); sparks = sparks.filter(e => e.t < e.life);
  const f = Math.exp(-13 * dt); for (const c of cars) c.flash *= f;
}
