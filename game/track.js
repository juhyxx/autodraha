/* ---------- Track geometry ----------
   A track is a polygon with rounded corners: [x, y, radius, 1 = banked, 2 = wall ride].
   The physics works with the track centre line, so all lanes are equally fast
   and it does not matter who drives inside and who outside. */
//GEO-START
// Hammerhead: a 90° arc up to vertical, a 180° turn on the vertical face and a 90° arc back to level.
// Returns the position (f = forward, z = height, n = sideways) and the axes F = driving direction, E = across, U = away from the surface, all as [forward, up, sideways].
function hammerAt(g, t) {
  const B = g.rb * Math.PI / 2, C = Math.PI * g.rt, d = g.dir, end = t > g.len / 2, q = end ? g.len - t : t;
  if (q < B) { const w = q / g.rb, c = Math.cos(w), i = Math.sin(w), k = end ? -1 : 1; return {f: g.rb * i, z: g.rb * (1 - c), n: end ? 2 * d * g.rt : 0, F: [c * k, i * k, 0], E: [0, 0, k], U: [-i, c, 0]}; }
  if (q < B + g.rise) return {f: g.rb, z: g.rb + q - B, n: end ? 2 * d * g.rt : 0, F: [0, end ? -1 : 1, 0], E: [0, 0, end ? -1 : 1], U: [-1, 0, 0]};
  const a = (t - B - g.rise) / g.rt, c = Math.cos(a), i = Math.sin(a); return {f: g.rb, z: g.rb + g.rise + g.rt * i, n: d * g.rt * (1 - c), F: [0, c, d * i], E: [0, -d * i, c], U: [-1, 0, 0], arc: i};
}
// Barrel roll: the track winds once around a horizontal axis like a corkscrew, with its face towards the axis. r = distance from the axis,
// span = length along the axis, dir = side it rolls to. The roll starts and ends gently; the lift keeps the lower edge of the track above the ground.
// Returns the same as hammerAt, plus turn = part of the roll done so far and bend = curvature towards the axis. x = position along the axis, 0 to 1.
const EASE = .36, LIFT = 37, RISE = .28; // parts of the span in which the roll speeds up and the track lifts; both begin with no jump in curvature, or the entry would look broken
function barrelAt(g, x) {
  const e = EASE, m1 = Math.min(x, 1 - x), u = Math.min(1, m1 / e), w = Math.min(1, m1 / RISE), part = m1 < e ? e * u ** 3 * (1 - u / 2) : m1 - e / 2, q = x < .5 ? part : 1 - e - part, turn = q / (1 - e), a = turn * 2 * Math.PI, k = u * u * (3 - 2 * u) * 2 * Math.PI / (1 - e) / g.span;
  const c = Math.cos(a), i = Math.sin(a), up = LIFT * w ** 3 * (10 + w * (6 * w - 15)), dz = g.r * i * k + Math.sign(.5 - x) * LIFT * 30 * (w * (1 - w)) ** 2 / RISE / g.span, dn = g.dir * g.r * c * k, l = Math.hypot(1, dz, dn), F = [1 / l, dz / l, dn / l], R = [0, c, -g.dir * i];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], E = cross(F, R), m = Math.hypot(...E); for (let j = 0; j < 3; j++) E[j] /= m;
  return {f: x * g.span, z: g.r * (1 - c) + up, n: g.dir * g.r * i, F, E, U: cross(E, F), turn, bend: g.r * k * k / l / l};
}
function barrel(g) { // adds the length of the path and a table that converts it to x
  const n = 400, len = [0]; let p = barrelAt(g, 0); for (let i = 1; i <= n; i++) { const q = barrelAt(g, i / n); len.push(len[i - 1] + Math.hypot(q.f - p.f, q.z - p.z, q.n - p.n)); p = q; }
  const L = len[n]; let i = 0; return Object.assign(g, {len: L, x: t => { t = Math.min(L, Math.max(0, t)); while (i && len[i] > t) i--; while (i < n - 1 && len[i + 1] < t) i++; return (i + (t - len[i]) / (len[i + 1] - len[i])) / n; }});
}
// The loop is teardrop-shaped: curvature builds up smoothly from the flat (transition curve), the top is a circle. The table is for height 2, t = fraction of the length.
// w = track slope, f = forward, z = height, d = how much further on the loop ends than it began.
const DROP = (() => {
  const p = .95, A = 2 * p, U = 2 * Math.PI + A, n = 800, w = t => { const u = t * U; return u < A ? u * u / 2 / A : u < U - A ? p + u - A : 2 * Math.PI - (U - u) ** 2 / 2 / A; };
  const f = [0], z = [0]; for (let i = 0; i < n; i++) { const a = w((i + .5) / n); f.push(f[i] + Math.cos(a) * U / n); z.push(z[i] + Math.sin(a) * U / n); }
  const k = 2 / Math.max(...z), get = l => t => { const x = Math.min(n, Math.max(0, t * n)), i = Math.min(n - 1, Math.floor(x)); return k * (l[i] + (l[i + 1] - l[i]) * (x - i)); };
  return {len: U * k, ease: A / U, w, f: get(f), z: get(z), d: f[n] * k};
})();
const W = 1200, H = 710;
const TRACKS = MANIFEST.tracks; // files from the tracks folder, listed by build.py
function buildTrack(def) {
  const p = def.pts, n = p.length, corners = [], on = i => (def.loops || []).filter(q => q.i === i), side = i => on(i).reduce((a, q) => a + q.shift, 0);
  // Direction of the section leading to corner i. A loop shifts the track sideways, hence the correction for shift.
  const dir = i => { const a = p[(i + n - 1) % n], b = p[i % n], x = b[0] - a[0], y = b[1] - a[1]; return Math.atan2(y, x) - Math.asin(side(i % n) / Math.hypot(x, y)); };
  for (let i = 0; i < n; i++) {
    const b = p[i], h1 = dir(i), h2 = dir(i + 1);
    let th = h2 - h1; th = Math.atan2(Math.sin(th), Math.cos(th));
    const t = b[2] * Math.tan(Math.abs(th) / 2);
    corners.push({x1: b[0] - Math.cos(h1) * t, y1: b[1] - Math.sin(h1) * t, x2: b[0] + Math.cos(h2) * t, y2: b[1] + Math.sin(h2) * t, h1, th, r: b[2], t, b: b[3] === 1 ? Math.sign(th) : 0, w: b[3] === 2 ? Math.sign(th) : 0});
  }
  // Sections begin with the straight leading to the first corner; the start is on it.
  const seg = [], loops = [], barrels = []; let s = 0, helix = null, pinch = null, hammer = null, humps = null, gap = null, tunnel = null;
  for (let i = 0; i < n; i++) {
    const q = corners[(i + n - 1) % n], c = corners[i], v = p[i], u = p[(i + n - 1) % n];
    let len = Math.hypot(v[0] - u[0], v[1] - u[1]) - q.t - c.t;
    if (def.tunnel?.i === i) tunnel = {...def.tunnel, s: s + def.tunnel.at}; // a tube over the track: len = its length
    if (on(i).length) { // one or more loops in a row; run = the straight before each of them
      const X = Math.cos(c.h1), Y = Math.sin(c.h1), first = loops.length; let x = q.x2, y = q.y2, left = Math.sqrt((v[0] - u[0]) ** 2 + (v[1] - u[1]) ** 2 - side(i) ** 2) - q.t - c.t;
      let d = 0; for (const o of on(i)) { // run is measured to the centre of the loop
        const run = o.run - d - (d = DROP.d * o.r / 2); seg.push({s, len: run, x, y, h: c.h1, k: 0, b: 0}); s += run; left -= run + 2 * d; x += X * run; y += Y * run;
        const g = {s, len: DROP.len * o.r, r: o.r, shift: o.shift, ax: x, ay: y, h: c.h1, mid: d}; loops.push(g); g.head = loops[first]; seg.push({s, len: g.len, x, y, h: c.h1, k: 0, b: 0, g}); s += g.len; x += X * 2 * d - Y * o.shift; y += Y * 2 * d + X * o.shift;
      }
      seg.push({s, len: left, x, y, h: c.h1, k: 0, b: 0}); s += left; len = 0;
    }
    const rolls = (def.barrels || []).filter(q => q.i === i); if (rolls.length) { // one or more barrel rolls in a row; run = the straight before each of them
      const X = Math.cos(c.h1), Y = Math.sin(c.h1), first = barrels.length; let x = q.x2, y = q.y2;
      for (const o of rolls) {
        seg.push({s, len: o.run, x, y, h: c.h1, k: 0, b: 0}); s += o.run; x += X * o.run; y += Y * o.run;
        const g = barrel({...o, s, h: c.h1}); barrels.push(g); g.head = barrels[first]; seg.push({s, len: g.len, x, y, h: c.h1, k: 0, b: 0, br: g}); s += g.len; x += X * o.span; y += Y * o.span; len -= o.run + o.span;
      }
      seg.push({s, len, x, y, h: c.h1, k: 0, b: 0}); s += len; len = 0;
    }
    if (def.hammer?.i === i) { // the hammerhead replaces both corners of a hairpin, its entry and exit lie in the neighbouring corners
      hammer = {...def.hammer, s, ax: q.x2, ay: q.y2, h: q.h1, rt: len / 2, dir: Math.sign(q.th)}; hammer.len = Math.PI * (hammer.rb + hammer.rt) + 2 * hammer.rise; seg.push({s, len: hammer.len, x: q.x2, y: q.y2, h: q.h1, k: 0, b: 0, hm: hammer}); s += hammer.len; len = 0;
    }
    if (def.humps?.i === i) humps = {...def.humps, s: s + def.humps.at};
    if (helix && def.helix.down === i) helix.stay = s - helix.s - helix.len; // the track stays up until this straight
    if (def.gap?.i === i) gap = {...def.gap, s: s + def.gap.at}; // jump over a gap: up = length of the ramp on each side, len = the missing piece, h = height of the edges
    if (def.slim?.i === i) pinch = {s: s + def.slim.at, half: def.slim.half}; // squeeze: centre and half of the length
    if (def.helix?.i === i) { // helix: on a straight the track goes round several times and carries on in the same direction some levels lower (or higher, with up)
      const o = def.helix, x = q.x2 + Math.cos(c.h1) * o.at, y = q.y2 + Math.sin(c.h1) * o.at; seg.push({s, len: o.at, x: q.x2, y: q.y2, h: c.h1, k: 0, b: 0}); s += o.at;
      helix = {...o, s, len: 2 * Math.PI * o.r * o.turns, x: x - Math.sin(c.h1) * o.r * o.dir, y: y + Math.cos(c.h1) * o.r * o.dir}; seg.push({s, len: helix.len, x, y, h: c.h1, k: o.dir / o.r, b: 0}); s += helix.len;
      seg.push({s, len: len - o.at, x, y, h: c.h1, k: 0, b: 0}); s += len - o.at; len = 0;
    }
    if (len > 0) { seg.push({s, len, x: q.x2, y: q.y2, h: c.h1, k: 0, b: q.b && c.b && len < 260 ? c.b : 0}); s += len; }
    const al = c.r * Math.abs(c.th);
    if (al) seg.push({s, len: al, x: c.x1, y: c.y1, h: c.h1, k: Math.sign(c.th) / c.r, b: c.b, w: c.w}); s += al;
  }
  const L = s, s0 = seg[0].len * def.start;
  const at = d => {
    let z = (d + s0) % L; if (z < 0) z += L;
    let g = seg[seg.length - 1];
    for (const e of seg) if (z < e.s + e.len) { g = e; break; }
    const t = z - g.s, h = g.h + g.k * t;
    if (g.g) { const q = t / g.len, f = g.g.r * DROP.f(q), o = g.g.shift * q ** 3 * (10 + q * (6 * q - 15)); return {x: g.x + Math.cos(h) * f - Math.sin(h) * o, y: g.y + Math.sin(h) * f + Math.cos(h) * o, h, k: 0, b: 0, lp: DROP.w(q) / 2 / Math.PI, q, z: g.g.r * DROP.z(q), g: g.g}; } // lp = slope as a fraction of a full turn
    if (g.hm) { const m = hammerAt(g.hm, t); return {x: g.x + Math.cos(h) * m.f - Math.sin(h) * m.n, y: g.y + Math.sin(h) * m.f + Math.cos(h) * m.n, h: t > g.len / 2 ? h + Math.PI : h, k: 0, b: 0, lp: t / g.len, g: g.hm, hm: m}; }
    if (g.br) { const m = barrelAt(g.br, g.br.x(t)); return {x: g.x + Math.cos(h) * m.f - Math.sin(h) * m.n, y: g.y + Math.sin(h) * m.f + Math.cos(h) * m.n, h, k: 0, b: 0, lp: m.turn, g: g.br, br: m}; }
    return g.k ? {x: g.x + (Math.sin(h) - Math.sin(g.h)) / g.k, y: g.y - (Math.cos(h) - Math.cos(g.h)) / g.k, h, k: g.k, b: g.b, w: g.w}
               : {x: g.x + Math.cos(h) * t, y: g.y + Math.sin(h) * t, h, k: 0, b: g.b};
  };
  const pos = (d, o) => { const a = at(d); return {x: a.x - Math.sin(a.h) * o, y: a.y + Math.cos(a.h) * o, h: a.h, k: a.k}; };
  const line = []; for (let d = 0; d < L; d += 5) line.push({...at(d), s: d});
  // Crossings: every place where the track meets itself. The later branch goes on top unless def.over says otherwise (a = the earlier one, b = the later one, x = level crossroads).
  const cross = [], inside = (g, x, y) => { const c = Math.cos(g.h), i = Math.sin(g.h), dx = x - g.ax, dy = y - g.ay; return [dx * c + dy * i - g.mid, dy * c - dx * i]; };
  // Passage through a loop: another branch runs over a bridge across the eye of the loop.
  for (const g of loops) for (let j = 1; j < line.length; j++) {
    const p = line[j - 1], q = line[j]; if (p.lp !== undefined || q.lp !== undefined) continue;
    const [f, a] = inside(g, p.x, p.y), [, b] = inside(g, q.x, q.y), m = g.shift / 2; if (Math.abs(f) > 30 || (a - m) * (b - m) > 0 || a === b) continue;
    g.thru = true; cross.push({under: ((g.s - s0 + g.len / 2) % L + L) % L, bridge: p.s + 5 * (m - a) / (b - a), level: false, skew: 1, span: Math.abs(m), top: 90, ramp: 330});
  }
  const eyes = loops.filter(g => g.thru), plain = cross.length;
  for (let i = 0; i < line.length; i++) for (let j = i + 20; j < line.length; j++) {
    const p = line[i], q = line[j], x = q.x - p.x, y = q.y - p.y; if (x * x + y * y > 200 || line.length - j + i < 20 || p.lp !== undefined || q.lp !== undefined) continue;
    const D = Math.sin(q.h - p.h); if (Math.abs(D) < .1) continue;
    const u = (x * Math.sin(q.h) - y * Math.cos(q.h)) / D, v = (x * Math.sin(p.h) - y * Math.cos(p.h)) / D; if (u < 0 || u >= 5 || v < 0 || v >= 5) continue;
    if (eyes.some(g => { const [f, o] = inside(g, p.x, p.y); return Math.abs(f) < g.r && Math.abs(o - g.shift / 2) < Math.abs(g.shift) / 2 + 60; })) continue; // loop entry and exit under the bridge
    const m = def.over ? def.over[cross.length - plain] : def.level ? 'x' : 'b', s1 = p.s + u, s2 = q.s + v;
    cross.push({under: m === 'a' ? s2 : s1, bridge: m === 'a' ? s1 : s2, level: m === 'x', skew: (1 + Math.abs(Math.cos(q.h - p.h))) / Math.abs(D)});
  }
  const xs = line.map(q => q.x), ys = line.map(q => q.y), box = {x0: Math.min(0, Math.min(...xs) - 95), x1: Math.max(W, Math.max(...xs) + 95), y0: Math.min(0, Math.min(...ys) - 95), y1: Math.max(H, Math.max(...ys) + 95)};
  // Wall rides: continuous sections; the track rolls into them smoothly on the straight before the arc and after it.
  const walls = []; for (const g of seg) if (g.w) { const a = g.s - s0, w = walls.at(-1); if (w && Math.abs(a - w.b) < 5) w.b = a + g.len; else walls.push({a, b: a + g.len, dir: g.w, r: 1 / Math.abs(g.k)}); }
  const near = d => ((d + L / 2) % L + L) % L - L / 2, roll = d => { for (const w of walls) { const e = Math.min(near(d - w.a), near(w.b - d)); if (e > -290) { const q = Math.min(1, (e + 290) / 340); return -w.dir * Math.PI / 2 * q * q * (3 - 2 * q); } } return 0; };
  for (const g of [...loops, ...barrels, helix, pinch, hammer, humps, gap, tunnel]) if (g) g.d = ((g.s - s0) % L + L) % L;
  if (tunnel) for (const q of line) if (near(q.s - tunnel.d) > 0 && near(q.s - tunnel.d) < tunnel.len) q.roof = true;
  if (gap) { gap.a = gap.d + gap.up; gap.b = gap.a + gap.len; for (const q of line) if (q.s > gap.a && q.s < gap.b) q.gap = true; } // from a to b there is no track
  // How narrow the track is at a given place: 0 = not at all, 1 = lanes right next to each other.
  const slim = pinch && (d => { const q = Math.max(0, Math.min(1, 1 - (Math.abs(near(d - pinch.d)) - pinch.half) / 130)); return q * q * (3 - 2 * q); });
  return {L, at, pos, line, seg, s0, loops, barrels, walls, roll, helix, pinch, hammer, humps, gap, tunnel, slim, cross, box, hold: def.hold || BANK, back: def.back || 430, hug: def.hug || 1, turn: corners.reduce((a, c) => a + c.th, 0)};
}
