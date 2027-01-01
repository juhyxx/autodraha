/* ---------- Track parts ----------
   A cross-section is a polyline [across, height] that is swept along the track. The points go from left to right,
   so the face points up; a wall going down faces right, a wall going up faces left. */
const frames = new Map(), SLOT = 1.7;
// Every piece of track has bevelled edges: SIDE = bevel along the sides, CUT = length of the bevel at both ends, DIP = its depth,
// GAP = half of the dark space left between two pieces. The bevel is shallow so that the space can be seen from the low chase camera too.
const SIDE = 1.6, CUT = .9, DIP = .5, GAP = .45;
// Side of a piece from the surface down; back = how far the outline is pulled inwards (at the very end of a piece by DIP).
const flank = (back = 0) => [[HALF - SIDE - .414 * back, -back], [HALF - back, -SIDE - .414 * back], [HALF - back, -5]];
function frameAt(s) { // centre, direction across, direction of height, and axes for the normals
  let q = frames.get(s); if (q) return q;
  const p = F0(s, 0), e = F0(s, 1).sub(p), v = F0(s, 0, 1).sub(p), f = F0(s + 1.5, 0).sub(F0(s - 1.5, 0)).normalize();
  const E = e.clone().addScaledVector(f, -e.dot(f)).normalize(), N = E.clone().cross(f); if (N.dot(v) < 0) N.negate();
  frames.set(s, q = {p, e, v, E, N}); return q;
}
const plain = s => { const q = T.at(s); return !q.k && q.lp === undefined && Math.abs(look(T.sl, s)) < 1e-4 && look(T.up, s) < 1e-3 && !T.roll(s) && !T.slim?.(s); };
function stations(a, b, step) { // densely in curves, sparsely on straights
  const out = [a]; let s = a; while (s < b - .01) { let d = step; if (plain(s) && plain(s + step)) while (d < 48 && plain(s + d + step)) d += step; s = Math.min(b, s + d); if (b - s < 1) s = b; out.push(s); } return out;
}
const seams = new Map();
function sweep(prof, ranges, m, {unit = 78, from = 0, step = 9, cast = false, soft = false, u = o => (o + HALF) / HALF / 2} = {}) {
  // The track is split into sections so that whatever is out of view is not drawn (and casts no shadow).
  const part = T.L / Math.ceil(T.L / 900), cut = ranges.flatMap(([a, b]) => { const out = []; for (let x = a; x < b - .01;) { let y = (Math.floor(x / part + 1e-6) + 1) * part; if (y > b - 8) y = b; out.push([x, y]); x = y; } return out; });
  for (const [a, b] of cut) {
    const key = m.uuid + cast + Math.floor(a / part + 1e-6), {P, K, U, I} = seams.get(key) || seams.set(key, {m, cast, P: [], K: [], U: [], I: []}).get(key);
    const fr = stations(a, b, step), n = fr.length - 1;
    for (const line of prof) for (let j = 1; j < line.length; j++) {
      const [o0, l0] = line[j - 1], [o1, l1] = line[j], base = P.length / 3;
      // Direction of a face; for round cross-sections (soft) it is averaged with its neighbour at the edges.
      const way = q => { const [a, b] = [line[q - 1], line[q]], d = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / d, (b[1] - a[1]) / d]; }, own = way(j), mix = q => soft && line[q] && q > 0 ? way(q).map((v, i) => v + own[i]) : own, dirs = [mix(j - 1), mix(j + 1)];
      fr.forEach((s, i) => {
        const {p, e, v, E, N} = frameAt(s);
        for (const [w, l, [x, y]] of [[o0, l0, dirs[0]], [o1, l1, dirs[1]]]) { const o = wide(s, w), k = V(0, 0, 0).addScaledVector(N, x).addScaledVector(E, -y).normalize(); P.push(p.x + e.x * o + v.x * l, p.y + e.y * o + v.y * l, p.z + e.z * o + v.z * l); K.push(k.x, k.y, k.z); U.push(u(w, l), (s - from) / unit); }
        if (i < n) { const q = base + i * 2; I.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
      });
    }
  }
}
// Caps at both ends of swept parts so that they are not hollow; shape = closed outline of the cross-section.
function caps(shapes, ranges, m, {unit = 78, from = 0, cast = false, u = o => (o + HALF) / HALF / 2} = {}) {
  const part = T.L / Math.ceil(T.L / 900);
  for (const [a, b] of ranges) for (const [s, d] of [[a, -1], [b, 1]]) for (const shape of shapes) {
    const key = m.uuid + cast + Math.floor((s - d) / part), {P, K, U, I} = seams.get(key) || seams.set(key, {m, cast, P: [], K: [], U: [], I: []}).get(key), base = P.length / 3, {p, e, v, E, N} = frameAt(s), k = N.clone().cross(E).multiplyScalar(d);
    const at = shape.map(([w, l]) => p.clone().addScaledVector(e, wide(s, w)).addScaledVector(v, l)); at.forEach((q, i) => { P.push(q.x, q.y, q.z); K.push(k.x, k.y, k.z); U.push(u(...shape[i]), (s - d - from) / unit); });
    for (const [x, y, z] of THREE.ShapeUtils.triangulateShape(shape.map(q => new THREE.Vector2(...q)), [])) { const out = at[y].clone().sub(at[x]).cross(at[z].clone().sub(at[x])).dot(k) > 0; I.push(base + x, base + (out ? y : z), base + (out ? z : y)); }
  }
}
// Bevelled ends of the pieces. from and to = the cross-section where the bevel begins and where it ends; list = [place of the joint, side of it on which the piece lies].
function bevel(from, to, list, m, unit, u = o => (o + HALF) / HALF / 2) {
  const part = T.L / Math.ceil(T.L / 900), n = V(0, 0, 0), x = V(0, 0, 0);
  for (const [s, d] of list) {
    const key = m.uuid + false + Math.floor((s + d) / part), {P, K, U, I} = seams.get(key) || seams.set(key, {m, cast: false, P: [], K: [], U: [], I: []}).get(key);
    from.forEach((line, i) => { for (let j = 1; j < line.length; j++) {
      const base = P.length / 3, at = [[line, GAP + CUT], [to[i], GAP]].flatMap(([l, a]) => [l[j - 1], l[j]].map(([w, h]) => { const z = s + d * a, {p, e, v} = frameAt(z); U.push(u(w, h), z / unit); return p.clone().addScaledVector(e, wide(z, w)).addScaledVector(v, h); }));
      n.subVectors(at[1], at[0]).cross(x.subVectors(at[2], at[0])).normalize().multiplyScalar(-d); for (const q of at) { P.push(q.x, q.y, q.z); K.push(n.x, n.y, n.z); }
      I.push(...(d > 0 ? [0, 2, 1, 1, 2, 3] : [0, 1, 2, 1, 3, 2]).map(q => base + q));
    } });
  }
}
function sew() { // turns the collected faces into one mesh per material
  for (const {m, cast, P, K, U, I} of seams.values()) {
    if (!I.length) continue;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(K, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I);
    const e = new THREE.Mesh(g, m); e.castShadow = cast; e.receiveShadow = true; world.add(e);
  }
  seams.clear();
}
const flip = (line, side) => side > 0 ? line : line.map(([o, l]) => [-o, l]).reverse(); // mirror for the left side
const bar4 = (a, b, lo, hi) => [[a, hi], [b, hi], [b, lo], [a, lo], [a, hi]]; // a beam with a rectangular cross-section
const std = (color, env, o = {}) => Object.assign(new THREE.MeshStandardMaterial({color, envMap: SURF.env, envMapIntensity: env, ...o}), {userData: {env}});
// Obstacles for flying cars: a solid post and a sign that can be toppled (m = its matrix, w = width, top = height).
const post = (x, z, r, top) => T.posts.push({x: x + W / 2, y: z + H / 2, r, top});
function stand(m, w, top, fn) { const e = m.elements, o = {x: e[12] + W / 2, y: e[14] + H / 2, nx: e[8], ny: e[10], w: w / 2, top, parts: []}; reset(o); T.signs.push(o); tag = o; fn(); tag = null; }
function beam(p, q, m, t = 2, h = t) { const d = q.clone().sub(p), L = d.length(), c = p.clone().add(q).multiplyScalar(.5); put3(G.box, m, c.x, c.y, c.z, L, h, t, new THREE.Quaternion().setFromUnitVectors(V(1, 0, 0), d.divideScalar(L))); }
// A leg stacked from equal segments like in a real set: they plug into each other, so from outside there is only a thin groove between them; the topmost is as long as needed. r = radius.
const PIECE = 24, SEAM = .35; // length of a segment, half of the groove
function stack(p, q, r) {
  const d = q.clone().sub(p), L = d.length(), turned = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.divideScalar(L)), put = (m, a, b, w) => { const c = p.clone().addScaledVector(d, (a + b) / 2); put3(ids.length > 2 ? G.leg8 : G.leg, m, c.x, c.y, c.z, w, b - a, w, turned); };
  for (let a = 0; a < L - .01;) { const b = L - a < PIECE * 1.35 ? L : a + PIECE; put(M(LEG), a ? a + SEAM : 0, b < L ? b - SEAM : L, r); if (a) put(M(0x5f594d), a - SEAM - .1, a + SEAM + .1, r * .88); a = b; }
}
// Top faces of the plastic between the slots, from edge to edge.
const tops = (a = -HALF + SIDE, b = HALF - SIDE, l = 0, dense = false) => { const c = [a, ...lanes.flatMap(o => [o - SLOT - .3, o + SLOT + .3]), b], out = []; for (let i = 0; i < c.length; i += 2) if (c[i + 1] > c[i]) out.push([c[i], ...(dense ? lanes.flatMap(o => [o - 9.4, o + 9.4]).filter(o => o > c[i] && o < c[i + 1]) : []), c[i + 1]].map(o => [o, l])); return out; };
const cutOut = (list, holes) => { for (const [x, y] of holes) list = list.flatMap(([a, b]) => y <= a || x >= b ? [[a, b]] : [[a, x], [y, b]].filter(q => q[1] - q[0] > .01)); return list; };
// The power box; finds a free spot as close to the start as possible.
function power() {
  const w = 84, h = 42, r = rng(7 + save.track), from = F(-30, 0); let best = null, far = 1e9;
  for (let n = 0; n < 1500; n++) {
    const X = T.box, x = X.x0 - 120 + r() * (X.x1 - X.x0 + 240), y = X.y0 - 120 + r() * (X.y1 - X.y0 + 240), d = Math.hypot(x - W / 2 - from.x, y - H / 2 - from.z); if (d >= far) continue;
    const P = []; for (let i = -2; i <= 2; i++) for (let j = -1; j <= 1; j++) P.push([x + i * w / 4, y + j * h / 2]);
    if (P.every(([X, Y]) => clear(X, Y, HALF + 26))) { best = {x, y}; far = d; }
  }
  T.kit = best; if (!best) return;
  const X = best.x - W / 2, Z = best.y - H / 2, m = new THREE.Matrix4().makeTranslation(X, 0, Z), dark = M(0x171b22, {shininess: 60}), wire = (pts, mt, t = 1.1) => { const e = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 28, t, 6), mt); e.castShadow = true; world.add(e); };
  for (const x of [-22, 0, 22]) post(X + x, Z, 15, 15); put3(G.box, dark, 0, 7, 0, 72, 14, 30, null, m); put3(G.box, M(0x2a313b), 0, 14.4, 0, 64, 1.6, 23, null, m); put3(G.plane, skin.box ??= label('SLOT RACING', '#d9102b', 512, 110), 0, 15.4, -1, 50, 11, 1, turn(-Math.PI / 2, 0, 0), m);
  put3(G.cyl, M(0x35d46a, {emissive: 0x1c8f45}), 29, 15.4, 8, 1.6, 1.4, 1.6, null, m);
  // Cable to the track: to the nearest point, so it never runs over another branch.
  const near = T.line.reduce((a, q) => Math.hypot(q.x - best.x, q.y - best.y) < Math.hypot(a.x - best.x, a.y - best.y) ? q : a), nx = near.x - W / 2 - X, nz = near.y - H / 2 - Z, nl = Math.hypot(nx, nz), stop = Math.max(0, (nl - HALF + 2) / nl);
  wire([V(X, 5, Z), V(X + nx * stop * .4 + 5, 2, Z + nz * stop * .4), V(X + nx * stop * .75 - 4, 2, Z + nz * stop * .75), V(X + nx * stop, 2.5, Z + nz * stop)], dark, 2);
}
// Toy cars lying around the track: each a different model, on its wheels, on its side or on its roof.
// Back of a sign: a moulded plastic board with a raised rim, ribs and sockets for the posts. One shape for all the signs.
const fuse = list => { const P = [], K = []; for (let g of list) { g = g.index ? g.toNonIndexed() : g; P.push(...g.attributes.position.array); K.push(...g.attributes.normal.array); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(K, 3)); return g; };
function signShapes() {
  if (G.signRim) return; const rr = (w, h, r, s = new THREE.Shape()) => { s.moveTo(r - w, -h); s.lineTo(w - r, -h); s.absarc(w - r, r - h, r, -Math.PI / 2, 0); s.lineTo(w, h - r); s.absarc(w - r, h - r, r, 0, Math.PI / 2); s.lineTo(r - w, h); s.absarc(r - w, h - r, r, Math.PI / 2, Math.PI); s.lineTo(-w, r - h); s.absarc(r - w, r - h, r, Math.PI, Math.PI * 1.5); return s; };
  const box = (x, y, z, w, h, d) => new THREE.BoxGeometry(w, h, d).translate(x, y, z), rod = (r, h, x, y, z, n = 10) => new THREE.CylinderGeometry(r, r, h, n).translate(x, y, z), rim = rr(21.1, 11.1, 1.3); rim.holes.push(rr(19.7, 9.7, .7, new THREE.Path()));
  G.signRim = fuse([new THREE.ExtrudeGeometry(rim, {depth: 3, bevelSize: .4, bevelThickness: .4, bevelSegments: 2, curveSegments: 4}).translate(0, 0, -2.1), // the rim, ribs, sockets
    ...[-5.2, 5.2].map(y => box(0, y, -.8, 39.6, .8, 1.6)), box(0, 0, -.8, .8, 19.6, 1.6), ...[-14, 14].flatMap(x => [rod(2.3, 15, x, -4, -.9), rod(2.9, 1.5, x, -10.6, -.9), new THREE.SphereGeometry(2.3, 10, 4, 0, 7, 0, Math.PI / 2).translate(x, 3.5, -.9)])]);
  G.signBack = box(0, 0, .5, 40, 20, 1.6);
  G.signScrew = fuse([-14, 14].flatMap(x => [-6.5, .5].flatMap(y => [box(x, y, -1.6, 7.4, 1.7, 3.6), ...[-2.9, 2.9].map(d => new THREE.CylinderGeometry(.6, .6, .5, 8).rotateX(Math.PI / 2).translate(x + d, y, -3.5))]))); // metal clips with screws
}
function toyShape(id, cell = .9) { // a simplified one-piece car for the distance: vertices are merged into a grid; cell = its step
  const key0 = 'toy' + cell + id; if (G[key0]) return G[key0];
  const A = CARS[id], set = geometry(id, A.colors.paint[0]), list = [[set.body.one, null, null, true], [set.body.shell, null, null, true], [set.body.tail, null, STOP[0]], [set.body.s, null, new THREE.Color(.03, .045, .06)]].filter(q => q[0]); // shape, position, colour, dark underside
  for (const [w, x, y, z] of A.wheels) for (const g of [set[w].one, set[w].shell]) if (g) list.push([g, new THREE.Matrix4().makeRotationY(z > 0 ? Math.PI : 0).setPosition(x, y, z)]);
  const spots = new Map(), corner = new Map(), P = [], K = [], C = [], Q = [], S = [], I = [], dark = [.125, .127, .132];
  for (const [g, m, tint, under] of list) {
    const a = g.attributes, p = a.position.array, k = a.normal.array, col = a.color?.array, sf = a.surf?.array, to = new Uint32Array(a.position.count), e4 = m?.elements;
    for (let i = 0; i < to.length; i++) {
      const j = i * 3; let x = p[j], y = p[j + 1], z = p[j + 2], u = k[j], v = k[j + 1], w = k[j + 2], c0, c1, c2, s0, s1, s2;
      if (tint) { c0 = tint.r; c1 = tint.g; c2 = tint.b; s0 = .3; s1 = 0; s2 = .6; } else if (under && v < -.5 && y < 5.6) { [c0, c1, c2] = dark; s0 = .36; s1 = 1; s2 = 1.15; } else { c0 = col[j]; c1 = col[j + 1]; c2 = col[j + 2]; s0 = sf[j]; s1 = sf[j + 1]; s2 = sf[j + 2]; }
      if (m) { const X = e4[0] * x + e4[4] * y + e4[8] * z + e4[12], Y = e4[1] * x + e4[5] * y + e4[9] * z + e4[13], Z = e4[2] * x + e4[6] * y + e4[10] * z + e4[14], U = e4[0] * u + e4[4] * v + e4[8] * w, L = e4[1] * u + e4[5] * v + e4[9] * w; w = e4[2] * u + e4[6] * v + e4[10] * w; x = X; y = Y; z = Z; u = U; v = L; }
      const spot = (Math.round(x / cell) + 500) * 262144 + (Math.round(y / cell) + 200) * 512 + Math.round(z / cell) + 256; let e = spots.get(spot); if (!e) spots.set(spot, e = [0, 0, 0, 0, spots.size]); e[0] += x; e[1] += y; e[2] += z; e[3]++;
      const key = (e[4] * 27 + (Math.round(u) + 1) * 9 + (Math.round(v) + 1) * 3 + Math.round(w) + 1) * 4096 + (c0 * 15 | 0) * 256 + (c1 * 15 | 0) * 16 + (c2 * 15 | 0); let n = corner.get(key);
      if (n === undefined) { corner.set(key, n = S.length); S.push(e); K.push(0, 0, 0); C.push(c0, c1, c2); Q.push(s0, s1, s2); } K[n * 3] += u; K[n * 3 + 1] += v; K[n * 3 + 2] += w; to[i] = n;
    }
    const q = g.index.array; for (let i = 0; i < q.length; i += 3) { const a0 = to[q[i]], b0 = to[q[i + 1]], d0 = to[q[i + 2]]; if (S[a0] !== S[b0] && S[b0] !== S[d0] && S[d0] !== S[a0]) I.push(a0, b0, d0); }
  }
  for (const e of S) P.push(e[0] / e[3], e[1] / e[3], e[2] / e[3]);
  const g = new THREE.BufferGeometry(); for (const [k, a] of [['position', P], ['normal', K], ['color', C], ['surf', Q]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, 3)); g.setIndex(I); g.normalizeNormals(); return G[key0] = g;
}
function lie(id, roll) { // the toy car tips over into the position where its centre of mass is lowest
  const P = hull(0, id), low = ([r, p]) => { const cr = Math.cos(r), sr = Math.sin(r), cp = Math.cos(p), sp = Math.sin(p); let m = 1e9; for (const [x, y, z] of P) m = Math.min(m, x * sp + (y * cr - z * sr) * cp); return -m; };
  let at = [roll, 0], h = low(at); for (let d = .16; d > .002; d /= 2) for (let k = 0, on = true; on && k < 40; k++) { on = false; for (const [a, b] of [[d, 0], [-d, 0], [0, d], [0, -d]]) { const q = [at[0] + a, at[1] + b], l = low(q); if (l < h - 1e-5) { h = l; at = q; on = true; } } }
  return {h, turn: new THREE.Matrix4().makeRotationZ(at[1]).multiply(new THREE.Matrix4().makeRotationX(at[0])).multiply(new THREE.Matrix4().makeTranslation(17, -CG, 0))};
}
function toys() {
  const heap = new THREE.Group(); heap.name = 'toys'; world.add(heap); T.heap = heap; T.toys = []; T.wait = []; const r = rng(41 + save.track * 17), n = clamp(Math.round(T.L / 420), 8, FLEET.length), mix = FLEET.map(id => [r(), id]).sort((a, b) => a[0] - b[0]).map(q => q[1]);
  const half = Math.max(915, (T.box.x1 - T.box.x0) / 2 + 30), mid = half > 915 ? (T.box.x0 + T.box.x1) / 2 : W / 2;
  for (let i = 0; i < n; i++) for (let k = 0; k < 60; k++) { // evenly along the track, alternating between both sides
    const s = (i + r()) / n * T.L, side = r() < .5 ? -1 : 1, e = T.at(s); if (e.lp !== undefined) continue; const o = side * (HALF + 34 + r() ** 1.6 * 95), x = e.x - Math.sin(e.h) * o, y = e.y + Math.cos(e.h) * o;
    if (Math.abs(x - mid) > half - 50 || Math.abs(y - H / 2) > 620 || !clear(x, y, HALF + 30) || T.posts.some(p => Math.hypot(p.x - x, p.y - y) < p.r + 32) || T.signs.some(p => Math.hypot(p.x - x, p.y - y) < 58) || T.wait.some(p => Math.hypot(p.at[0] - x, p.at[1] - y) < 75) || T.kit && Math.abs(T.kit.x - x) < 85 && Math.abs(T.kit.y - y) < 60) continue;
    const u = r(); T.wait.push({id: mix[i], roll: u < .5 ? 0 : u < .75 ? Math.PI : u < .875 ? 1.6 : -1.6, at: [x, y, r() * 6.283]}); break;
  }
  // A soft shadow right under the toy car, without it the car would seem to float above the grass.
  skin.blob ??= new THREE.MeshBasicMaterial({transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, map: tex(128, 128, c => { const g = c.createRadialGradient(64, 64, 8, 64, 64, 64); g.addColorStop(0, '#04140490'); g.addColorStop(.55, '#04140468'); g.addColorStop(1, '#04140400'); c.fillStyle = g; c.fillRect(0, 0, 128, 128); })});
  G.flat ??= new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2); T.blobs = new THREE.InstancedMesh(G.flat, skin.blob, Math.max(1, T.wait.length)); T.blobs.count = 0; T.blobs.frustumCulled = false; world.add(T.blobs);
  for (const id of warm) park(id);
}
function park(id) { // puts a toy car on the spot that toys() chose for it; the model may arrive later
  const o = T.wait?.find(q => q.id === id && !q.g); if (!o) return;
  const pose = lie(id, o.roll), far = new THREE.Mesh(toyShape(id), tub(id)[0]), tiny = new THREE.Mesh(toyShape(id, 2), tub(id)[0]); for (const e of [far, tiny]) e.castShadow = e.receiveShadow = true; still = null; o.g = new THREE.LOD();
  o.g.addLevel(body(id, CARS[id].colors.paint[0]).g, 0); o.g.addLevel(far, ids.length > 2 ? 110 : 290); o.g.addLevel(tiny, ids.length > 2 ? 380 : 620); o.g.matrixAutoUpdate = false; T.heap.add(o.g); T.toys.push(putBack({at: o.at, h: pose.h, turn: pose.turn, g: o.g})); T.blobs.count = T.toys.length;
}
function pillow(w, h, d, r, k = 2) { // a box with rounded edges and corners; r = their radius, k = how finely they are divided
  const n = 2 * k + 1, g = new THREE.BoxGeometry(n, n, n, n, n, n), p = g.attributes.position, m = g.attributes.normal, v = V(0, 0, 0), half = [w / 2 - r, h / 2 - r, d / 2 - r];
  for (let i = 0; i < p.count; i++) {
    const at = [p.getX(i), p.getY(i), p.getZ(i)]; v.fromArray(at.map(q => Math.sign(q) * Math.tan((Math.abs(q) - .5) / k * Math.PI / 4))).normalize(); // the middle strip stays flat, the rest bends round the edge
    m.setXYZ(i, v.x, v.y, v.z); p.setXYZ(i, ...at.map((q, j) => Math.sign(q) * half[j] + v.getComponent(j) * r));
  }
  return g;
}
/* The whole track is rebuilt when the circuit or the number of players changes. */
let skin = {};
function build() {
  if (!R) return;
  if (world) { scene.remove(world); world.getObjectByName('toys')?.removeFromParent(); /* the shapes are shared with the racing cars */ world.traverse(e => { if (e.isInstancedMesh) e.dispose(); else if (e.geometry && !Object.values(G).includes(e.geometry)) e.geometry.dispose(); }); }
  world = new THREE.Group(); scene.add(world); pile = new Map(); T.posts = []; T.signs = []; T.toys = []; profile(); frames.clear();
  const w2 = HALF * 2, pair = T.L / Math.round(T.L / 156), unit = pair / 2; skin.road?.map.dispose(); skin.road?.dispose();
  // Surface: plain plastic with a fine grain and coloured slot lines; the joints between pieces are real grooves. The grain gives both the bumps and a tiny difference in colour.
  skin.road = mat(0xffffff, {shininess: 22, specular: 0x30353c, bumpMap: skin.grain ??= tex(512, 1024, (c, w, h) => { const e = document.createElement('canvas'), r = rng(8); e.width = w / 2; e.height = h / 2; const g = e.getContext('2d'), q = g.createImageData(e.width, e.height); for (let i = 0; i < q.data.length; i += 4) { q.data[i] = q.data[i + 1] = q.data[i + 2] = 128 + (r() + r() - 1) * 90; q.data[i + 3] = 255; } g.putImageData(q, 0, 0); c.drawImage(e, 0, 0, w, h); }), bumpScale: save.comic ? 0 : .5, map: tex(1024, 1024, (c, w, h) => {
    const k = w / w2, bar = (o, q, f) => { c.fillStyle = f; c.fillRect((o + HALF - q / 2) * k, 0, q * k, h); };
    plastic(c, w, h, 1024);
    lanes.forEach((o, i) => { bar(o + 8.6, 1.5, COL[i]); bar(o - 8.6, 1.5, COL[i]); });
  })});
  skin.steel ??= std(0xf2f5f8, 1.25, {metalness: 1, roughness: .1, envMap: SURF.shine}); skin.steel.userData.night = .62; skin.tape ??= std(0xf2f5f8, 1.25, {metalness: 1, roughness: .12, envMap: SURF.band, map: tex(128, 4, (c, w, h) => { const g = c.createLinearGradient(0, 0, w, 0); g.addColorStop(0, '#949da8'); g.addColorStop(.855, '#a9b2bc'); g.addColorStop(.87, '#ffffff'); c.fillStyle = g; c.fillRect(0, 0, w, h); })}); // grey sides that stand out from the road, a bright line with sharp edges along the ridge
  skin.tape.map.wrapS = THREE.ClampToEdgeWrapping;  skin.tape.userData.night = .62; skin.slot ??= mat(0x07080a, {shininess: 4}); skin.body ??= mat(0x20252d, {shininess: 40}); skin.white ??= std(0xf4f7fa, .5, {roughness: .45});
  // The realistic look: plastic that is matt but mirrors a little of the sky. The comic keeps the simple materials.
  const real = (color, env, o) => std(color, env, {roughness: .5, envMap: SURF.sky, ...o}), plastics = {roughness: .5, bumpMap: skin.grain, bumpScale: .2};
  skin.roadReal?.dispose(); skin.roadReal = twin(skin.road, real(0xffffff, .26, {...plastics, map: skin.road.map}));
  skin.bodyReal ??= twin(skin.body, real(0x272d35, .3)); skin.plainReal ??= twin(M(0xffffff), real(0xffffff, .4));
  skin.flat ??= mat(0x20252d, {shininess: 40, userData: {only: 'comic'}}); skin.hollow ??= real(0x2c333c, .55); skin.hollow.userData.only = 'real';
  skin.rail ??= std(0xffffff, .45, {roughness: .4, map: tex(64, 128, (c, w, h) => { c.fillStyle = '#f7fafc'; c.fillRect(0, 0, w, h); c.fillStyle = '#d9102b'; c.fillRect(0, 0, w, h / 2); })});
  const wrap = s => (s % T.L + T.L) % T.L, holes = T.cross.filter(q => q.level).flatMap(q => [q.under, q.bridge]).map(s => [wrap(s) - HALF, wrap(s) + HALF]).concat(T.gap ? [[T.gap.a, T.gap.b]] : []), road = cutOut([[0, T.L]], holes), glass = g => [g.d + g.len * DROP.ease * .75, g.d + g.len * (1 - DROP.ease * .75)], airy = [...T.loops.map(glass), ...T.barrels.map(g => [turnAt(g, .22), turnAt(g, .78)])], solid = cutOut(road, airy);
  // Joints between the pieces, none right next to a crossroads or a gap; those begin and end with a joint of their own.
  const q = SLOT, joints = [...Array(Math.round(T.L / unit)).keys()].map(i => i * unit).filter(s => !holes.some(([a, b]) => s > a - 8 && s < b + 8)), ends = [...joints.flatMap(s => [[s, 1], [s || T.L, -1]]), ...holes.flatMap(([a, b]) => [[a, -1], [b, 1]])], tip = GAP + CUT;
  const thin = T.pinch ? [[T.pinch.d - T.pinch.half - 132, T.pinch.d + T.pinch.half + 132]] : [];
  const whole = cutOut(road, ends.map(([s]) => [s - tip, s + tip])), lips = l => lanes.flatMap(o => [[[o - q - .3, l], [o - q, l - .4]], [[o + q, l - .4], [o + q + .3, l]]]), shape = (dense, back) => { const f = flank(back), a = f[0][0]; return [flip(f, -1), ...tops(-a, a, -back, dense), ...lips(-back), f]; };
  const slim = s => thin.some(([a, b]) => s > a && s < b);
  const pieces = [cutOut(whole, thin), cutOut(whole, cutOut([[0, T.L]], thin))];
  for (const [list, dense] of [[pieces[0], false], [pieces[1], true]]) { sweep(shape(dense, 0), list, skin.road, {unit: pair}); bevel(shape(dense, 0), shape(dense, DIP), ends.filter(([s]) => slim(s) === dense), skin.road, pair); }
  sweep([[...flip(flank(DIP), -1), ...flank(DIP)]], ends.filter(([s, d]) => d > 0 || s < T.L && !joints.includes(s)).map(([s]) => [s - GAP, s + GAP]), skin.slot); // the dark bottom of the joints
  sweep(lanes.map(o => [[o - q, -.4], [o - q, -4], [o + q, -4], [o + q, -.4]]), [...pieces.flat(), ...cutOut(road, whole)], skin.slot); // cut in the same places as the surface, so that no gaps open between them in curves
  // Each piece has its own rails, their ends bend down into the joint.
  sweep(rails(0), whole, skin.tape, {soft: true, u: ridge}); bevel(rails(0), rails(DIP), ends, skin.tape, 78, ridge);
  // Where the track is up in the air its underside can be seen: a hollow panel with channels under the slots, cross ribs and latches at the joints.
  const high = runs(s => [0, 6].some(d => { const a = T.at(s + d); return a.lp !== undefined || look(T.up, s + d) > 2.5 || Math.abs(look(T.sl, s + d)) > .05 || Math.abs(T.roll(s + d)) > .1; })), low = cutOut([[0, T.L]], high), raised = cutOut(solid, low), rim = HALF - 1.4, wing = 3.2, deep = -3.2;
  sweep([[[HALF, -5], [-HALF, -5]]], cutOut(solid, high), skin.body, {cast: true}); sweep([[[HALF, -5], [-HALF, -5]]], raised, skin.flat, {cast: true});
  sweep([[[HALF, -5], [rim, -5], [rim, deep], ...[...lanes].reverse().flatMap(o => [[o + wing, deep], [o + wing, -5], [o - wing, -5], [o - wing, deep]]), [-rim, deep], [-rim, -5], [-HALF, -5]]], raised, skin.hollow);
  skin.shade ??= new THREE.MeshBasicMaterial({colorWrite: false, depthWrite: false, side: THREE.DoubleSide}); skin.plate ??= Object.assign(skin.shade.clone(), {userData: {only: 'real'}}); sweep([[[HALF, -2.6], [-HALF, -2.6]]], raised, skin.plate, {cast: true}); // its shadow is cast by one plain sheet, the ribs would only slow it down
  const bays = [-rim, ...lanes.flatMap(o => [o - wing, o + wing]), rim], ribs = [...Array(Math.round(T.L / unit) * 4).keys()].flatMap(i => i % 4 ? [i * unit / 4] : [i * unit / 4 - 1.3, i * unit / 4 + 1.3]).filter(s => raised.some(([a, b]) => s > a + 1 && s < b - 1)).map(s => [s - .45, s + .45]);
  for (let i = 0; i < bays.length; i += 2) { const [a, b] = [bays[i], bays[i + 1]]; sweep([[[b, -4.7], [a, -4.7]]], ribs, skin.hollow); caps([[[a, deep], [b, deep], [b, -4.7], [a, -4.7]]], ribs, skin.hollow); }
  G.latch ??= pillow(12, 1.6, 5.5, .6, 1); skin.latch ??= real(0x47505b, .5); skin.latch.userData.only = 'real';
  for (const s of joints) if (raised.some(([a, b]) => s > a + 8 && s < b - 8)) for (const o of [-1, 1]) put3(G.latch, skin.latch, 0, -4.9, 0, 1, 1, 1, null, basis(s, o * (HALF - 12.5)).m);
  for (const [a, b] of airy) { // From the outside loops and barrel rolls have clear plastic, so that the cars in them can be seen from above too.
    skin.clear ??= new THREE.MeshPhongMaterial({color: 0x2e3d4d, transparent: true, opacity: .62, depthWrite: false, shininess: 90, specular: 0x4a5562});
    sweep([[[HALF, -5], [-HALF, -5]]], [[a, b]], skin.clear); sweep([[[HALF, -2], [-HALF, -2]]], [[a, b]], skin.shade, {cast: true}); // the road itself casts a shadow
  }
  // A corner leading to or from a bridge has a barrier along its whole length.
  const climb = new Set(T.seg.filter(g => g.k && !g.b && !g.w && [...Array(21).keys()].some(i => look(T.up, g.s - T.s0 + g.len * i / 20) > 3))), rise = [...climb].map(g => [wrap(g.s - T.s0), g.len]), inRise = s => rise.some(([a, l]) => wrap(s - a) < l);
  const railed = (s, o) => { const a = T.at(s); return a.lp === undefined && Math.abs(T.roll(s)) < .15 && a.k * o < 0 && (look(T.sl, s) * o > .1 || look(T.up, s) > 20 || inRise(s)); }; // is there a barrier on side o?
  // Connectors of the pieces at the sides; under a barrier they cannot be seen, so they are not drawn.
  // They are moulded from soft white plastic, so everything on them is rounded: a pad with a raised grip.
  G.clip ??= pillow(13, 3.3, 3, 1.3, 1); G.grip ??= pillow(7.4, 1.5, 1.6, .7, 1); skin.soft ??= mat(0xf4f7fa, {shininess: 9, specular: 0x23272d}); skin.softReal ??= twin(skin.soft, real(0xf4f7fa, .4, {roughness: .58}));
  for (const s of joints) if (T.at(s).lp === undefined) for (const o of [-1, 1]) { if ([-8, 0, 8].some(d => railed(s + d, o))) continue; const m = basis(s, o * (HALF + .8)).m; put3(G.clip, skin.soft, 0, -3.3, 0, 1, 1, 1, null, m); put3(G.grip, skin.soft, 0, -2.9, o * 1.2, 1, 1, 1, null, m); }
  // Barriers only on the outer side of bankings and of corners high above the ground: sheet metal with two lengthwise ribs (cross-section ===U===U===), a handrail and posts.
  T.guard = []; // what a flying car hits, on = its material (MATERIALS in sound.js), a barrier when it is missing
  const sheet = (x, w) => [3.4, 8.8].flatMap(m => [-1, -.93, -.75, -.4, 0, .4, .75, .93, 1].map(k => [x + .95 * Math.sqrt(1 - k ** 4), m + k * w])), foot = [[HALF - .2, -SIDE], [HALF + .3, -SIDE]];
  const wall = [[[HALF + .3, -SIDE], ...sheet(HALF + .3, 1.5), [HALF + .3, 12]], [[HALF + .6, 12], ...sheet(HALF + .6, 1.8).reverse(), [HALF + .6, -5]]], grip = bar4(HALF, HALF + 1.2, 11.9, 12.9);
  for (const o of [-1, 1]) {
    const list = runs(s => railed(s, o)); if (!list.length) continue;
    for (const [a, b] of list) for (let s = a + 2; s < b; s += 6) { const lo = F(s, o * (HALF + 1), 0), h = T.at(s).h; T.guard.push({x: lo.x + W / 2, y: lo.z + H / 2, nx: -Math.sin(h), ny: Math.cos(h), low: lo.y, top: F(s, o * (HALF + 1), 13).y}); }
    const paint = {unit: 52, u: (_, l) => clamp(l / 12, .02, .98)}; sweep([flip(foot, o)], list, skin.rail, paint); sweep(wall.map(q => flip(q, o)), list, skin.rail, {...paint, soft: true}); sweep([flip(grip, o)], list, skin.rail, paint); caps([flip(wall.flat(), o), flip(grip.slice(1), o)], list, skin.rail, paint);
    // The posts on the outer side of the panel stand as upright as the panel (on a banking too) and end under the handrail.
    for (const [a, b] of list) for (let i = 0, n = Math.max(1, Math.round((b - a) / 26)); i <= n; i++) {
      const s = a + 1.5 + (b - a - 3) * i / n, lo = F(s, o * (HALF + 1.6), -5), hi = F(s, o * (HALF + 1.6), 11.6), h = T.at(s).h, f = V(Math.cos(h), 0, Math.sin(h)), u = hi.clone().sub(lo), l = u.length(); u.divideScalar(l);
      put3(G.box, skin.white, 0, 0, 0, 1.6, l, .5, null, new THREE.Matrix4().makeBasis(f, u, f.clone().cross(u)).setPosition(lo.add(hi).multiplyScalar(.5)));
    }
  }
  if (T.hammer) hammerhead(T.hammer);
  if (T.gap) brink(T.gap);
  if (T.tunnel) pipe(T.tunnel);
  T.barrels.forEach(cage);
  // Wall ride: slanted struts hold it from behind, and flying cars hit it from the front.
  for (const w of T.walls) {
    for (let s = w.a - 240; s <= w.b + 240; s += 6) if (Math.abs(T.roll(s)) > .9) { const p = T.pos(s, 0); T.guard.push({x: p.x, y: p.y, nx: -Math.sin(p.h), ny: Math.cos(p.h), in: w.dir, top: HALF * 2 + 12, on: 'road'}); }
    for (let i = 0, a = w.a - 110, n = Math.round((w.b - w.a + 220) / 62); i <= n; i++) {
      const s = a + (w.b - w.a + 220) * i / n, q = Math.abs(Math.sin(T.roll(s))), g = T.pos(s, -w.dir * (14 + HALF * .95)), foot = V(g.x - W / 2, 3, g.y - H / 2), hi = F(s, -w.dir * (HALF - 8), -6), mid = F(s, 0, -6), low = F(s, w.dir * (HALF - 5), -6); if (q < .8) continue;
      stack(foot, hi, 3.4); beam(foot, mid, M(LEG), 3, 3); beam(foot, low, M(LEG), 3, 3); beam(low, hi, M(LEG), 4, 4); put3(G.cyl, M(LEG), foot.x, 1.5, foot.z, 11, 3, 11);
    }
  }
  // Scaffolding of the helix: uprights inside and outside the circle, with a bracket under each level.
  if (T.helix) {
    const {d, r, dir, turns, len, x, y, h} = {...T.helix, h: T.at(T.helix.d).h}, own = z => ((z.s - d) % T.L + T.L) % T.L < len;
    for (let i = 0; i < 10; i++) for (const o of [-1, 1]) {
      const f = (i + .5) / 10, q = r + o * (HALF + 9), a = h + dir * (f * 2 * Math.PI - Math.PI / 2), px = x + Math.cos(a) * q, py = y + Math.sin(a) * q; if (q < 12 || !clear(px, py, HALF + 6, own)) continue;
      const X = px - W / 2, Z = py - H / 2, hi = Math.max(F(d + f * len / turns, 0).y, F(d + (f + turns - 1) * len / turns, 0).y) - 8;
      post(X, Z, 4, hi); stack(V(X, 0, Z), V(X, hi, Z), 3.5); put3(G.cyl, M(LEG), X, 1.5, Z, 10, 3, 10); put3(G.ball, M(LEG), X, hi, Z, 4.4, 4.4, 4.4);
      for (let k = 0; k < turns; k++) { const e = F(d + (f + k) * len / turns, -o * dir * (HALF - 9), -7); beam(V(X, e.y - 2, Z), e, M(LEG), 3.4, 3.4); }
    }
  }
  // Smooth beams along the sides of the bridge.
  const deck = runs(s => look(T.up, s) > 4.5 && !missing(T, s) && !missing(T, s + 6) && Math.abs(look(T.sl, s)) < .02), beams = [-1, 1].map(o => bar4(o * (HALF - 5) - 2, o * (HALF - 5) + 2, -10, -5)); if (deck.length) { sweep(beams, deck, M(LEG), {cast: true}); caps(beams.map(q => q.slice(1)), deck, M(LEG), {cast: true}); }
  // Supports; they never stand on the lower track. Where possible, a crossbar joins them.
  for (let i = 0, n = Math.round(T.L / 104); i < n; i++) {
    const legsAt = s => T.at(s).lp !== undefined || missing(T, s - 12) || missing(T, s + 12) || Math.abs(T.roll(s)) > .3 ? [] : [-1, 1].map(o => { const p = F(s, o * (HALF - 7)); return [p, p.y - 5]; }).filter(([p, h]) => h >= 9 && clear(p.x + W / 2, p.z + H / 2, HALF + (T.tunnel ? 24 : 14), z => { const d = Math.abs(z.s - wrap(s)); return Math.min(d, T.L - d) < 140; }));
    const legs = [0, 20, -20, 40, -40].map(d => legsAt(i * T.L / n + d)).reduce((a, b) => b.length > a.length ? b : a); // if it cannot stand here, it tries a bit further along
    for (const [p, h] of legs) { post(p.x, p.z, 5, h); stack(V(p.x, 0, p.z), V(p.x, h + 2, p.z), 3.8); /* sinks into the track even on a banking */ put3(G.cyl, M(LEG), p.x, 1.2, p.z, 10, 2.4, 10); }
    if (legs.length === 2) { const [[p, h], [r, i]] = legs, y = Math.min(h, i); if (y > 14) beam(V(p.x, h - 3, p.z), V(r.x, i - 3, r.z), M(LEG), 4, 5); }
  }
  // Arrows on the outer side of sharp corners.
  signShapes(); skin.arrow ??= [1, -1].map(d => mat(0xffffff, {map: tex(256, 128, (c, w, h) => { c.fillStyle = '#d9102b'; c.fillRect(0, 0, w, h); c.strokeStyle = '#fff'; c.lineWidth = 26; for (const x of [50, 128, 206]) { c.beginPath(); c.moveTo(x - 20 * d, 18); c.lineTo(x + 20 * d, 64); c.lineTo(x - 20 * d, 110); c.stroke(); } })}));
  for (const g of T.seg) if (g.k && !g.b && !g.w && Math.abs(g.k) > 1 / 152 && g.len > 80) for (const t of [.3, .6, .9]) {
    const s = g.s - T.s0 + g.len * t, d = Math.sign(g.k), q = F(s, -d * (HALF + 26)); if (climb.has(g) || look(T.up, s) > 3 || !clear(q.x + W / 2, q.z + H / 2, HALF + 20)) continue;
    const h = T.at(s - 45).h, m = new THREE.Matrix4().makeBasis(V(-Math.sin(h), 0, Math.cos(h)), V(0, 1, 0), V(-Math.cos(h), 0, -Math.sin(h))).setPosition(q.x, 0, q.z);
    stand(m, 43, 36.5, () => { put3(G.plane, skin.arrow[d > 0 ? 0 : 1], 0, 25, 1.6, 40, 20, 1, null, m); put3(G.signRim, M(0xf4f7fa), 0, 25, 0, 1, 1, 1, null, m); put3(G.signBack, M(0xb9c2cc), 0, 25, 0, 1, 1, 1, null, m); put3(G.signScrew, M(0x7f8a96), 0, 25, 0, 1, 1, 1, null, m); for (const x of [-14, 14]) { put3(G.cyl, M(0xf4f7fa), x, 6.75, 0, 1.6, 13.5, 1.6, null, m); put3(G.cyl, M(0xf4f7fa), x, .8, 0, FOOT, 1.6, FOOT, null, m); } });
  }
  tile(); T.cross.forEach(q => { if (q.level) crossing(q); });
  // The start line and the gate with lights.
  skin.flag ??= mat(0xffffff, {side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, map: tex(256, 64, (c, w, h) => { for (let x = 0; x < 16; x++) for (let y = 0; y < 4; y++) { c.fillStyle = (x + y) % 2 ? '#fff' : '#0c0f14'; c.fillRect(x * 16, y * 16, 16, 16); } })});
  sweep(tops(-HALF + 5, HALF - 5, .09), [[-4, 16]], skin.flag, {unit: 20});
  // Starting grid: white boxes behind the line.
  skin.paint ??= std(0xf4f7fa, .3, {roughness: .7, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2});
  sweep(lanes.flatMap(o => [[[o - 13.2, .08], [o - 11.8, .08]], [[o + 11.8, .08], [o + 13.2, .08]]]), [[-68, -8]], skin.paint); sweep(lanes.flatMap(o => [[[o - 13.2, .08], [o - 6, .08]], [[o + 6, .08], [o + 13.2, .08]]]), [[-68, -66], [-10, -8]], skin.paint);
  const b0 = basis(4, 0), gate = b0.m, w = HALF + 14, by = 86;
  for (const z of [-w, w]) { const q = V(0, 0, z).applyMatrix4(gate); post(q.x, q.z, 6, by); put3(G.cyl, M(0xf4f7fa), 0, by / 2 - 4, z, 3.6, by + 8, 3.6, null, gate); put3(G.cyl, M(0x0c1f36), 0, -3, z, 10, 4, 10, null, gate); }
  put3(G.box, M(0x0c1f36), 0, by, 0, 8, 26, w * 2 + 8, null, gate);
  skin.sign ??= mat(0xffffff, {map: tex(1024, 160, (c, w, h) => { for (let x = 0; x < 32; x++) for (let y = 0; y < 5; y++) { c.fillStyle = (x + y) % 2 ? '#fff' : '#0c0f14'; c.fillRect(x * 32, y * 32, 32, 32); } c.fillStyle = '#d9102b'; c.fillRect(232, 0, 560, h); c.fillStyle = '#fff'; c.font = 'italic 800 130px "Barlow Condensed","Arial Narrow",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('SLOT RACING', 512, 86, 530); })});
  for (const e of [-1, 1]) put3(G.plane, skin.sign, e * 4.3, by, 0, w * 2 + 4, 22, 1, turn(0, e * Math.PI / 2, 0), gate);
  // The bottom edge of the board must stay above the camera, which travels 46 above the track.
  lampM = startBoard(new THREE.Matrix4().compose(V(-6, by - 22.5, 0), turn(0, -Math.PI / 2, 0), V(1, 1, 1)).premultiply(gate));
  power(); toys(); sew(); flush(world); still = null;
  for (const e of big.lawn) { const half = (T.box.x1 - T.box.x0) / 2 + 30; e.scale.x = Math.max(1, half / 915); e.position.x = half > 915 ? (T.box.x0 + T.box.x1 - W) / 2 : 0; if (e === big.lawn[0]) big.net.mat.value.set(e.position.x, 915 * e.scale.x, 670); } // the lawn reaches under the whole track
  // Cars
  fleet(); rings.forEach(e => scene.remove(e)); rings = ids.map(i => { const e = new THREE.Mesh(new THREE.RingGeometry(9.5, 14, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({color: COL[i], side: THREE.DoubleSide})); e.matrixAutoUpdate = false; e.visible = false; scene.add(e); return e; });
  $('mini').innerHTML = `<svg viewBox="${frame2d(T.box)}" aria-hidden="true"><path d="M${T.line.filter((_, i) => i % 5 === 0).map(p => (p.x | 0) + ' ' + (p.y | 0)).join('L')}Z"/>${ids.map(i => `<circle id="m${i}" r="38" fill="${COL[i]}"/>`).join('')}</svg>`;
  dress(); light(); resize(); garage();
}
const label = (txt, bg, w = 512, h = 128) => mat(0xffffff, {map: tex(w, h, c => { c.fillStyle = bg; c.fillRect(0, 0, w, h); c.strokeStyle = '#fff'; c.lineWidth = 10; c.strokeRect(9, 9, w - 18, h - 18); c.fillStyle = '#fff'; c.font = `italic 800 ${h * .72}px "Barlow Condensed","Arial Narrow",sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(txt, w / 2, h * .54); })});
function hammerhead(g) { // scaffolding behind the vertical turn
  const m = new THREE.Matrix4().makeRotationY(-g.h).setPosition(g.ax - W / 2, 0, g.ay - H / 2), P = (f, y, z) => V(f, y, z).applyMatrix4(m), leg = M(LEG), mid = g.dir * g.rt, R = g.rt + HALF, z0 = g.rb + g.rise + BASE, back = g.rb + 9, posts = [-.86, -.45, 0, .45, .86].map(k => [mid + k * R, z0 + Math.sqrt(1 - k * k) * R - 7]);
  for (const [z, top] of posts) {
    stack(P(back, 0, z), P(back, top, z), 3.4); stack(P(back + 92, 2, z), P(back, top * .74, z), 2.9); beam(P(back, 2, z), P(back + 92, 2, z), leg, 4, 3);
    for (const f of [back, back + 92]) { const q = P(f, 0, z); post(q.x, q.z, 5, f > back ? 20 : top); } for (const f of [back, back + 92]) put3(G.cyl, leg, f, 1.5, z, 10, 3, 10, null, m);
  }
  for (let i = 1; i < posts.length; i++) { const [a, p] = posts[i - 1], [b, q] = posts[i]; beam(P(back, z0, a), P(back, z0, b), leg, 4, 4); beam(P(back, p, a), P(back, q, b), leg, 4, 4); beam(P(back, 12, i % 2 ? a : b), P(back, z0, i % 2 ? b : a), leg, 2.4); }
  // A fallen car slides from the ramp to the flat, it never stays inside the track.
  const co = Math.cos(g.h), si = Math.sin(g.h); for (let z = -HALF - 24; z <= 2 * g.rt + HALF + 24; z += 6) { const f = g.rb * .3, n = z * g.dir; T.guard.push({x: g.ax + co * f - si * n, y: g.ay + si * f + co * n, nx: -co, ny: -si, in: 1, top: g.rb + 10, on: 'road'}); }
}
function brink(g) { // both edges of the gap: a closed end of the track above a striped board that a car which falls short runs into; it reaches the ground or hangs under a high track
  caps([[...flip(flank(DIP), -1), ...flank(DIP)]], [[g.b + GAP, g.a - GAP]], skin.body);
  skin.stripes ??= mat(0xffffff, {map: tex(512, 128, (c, w, h) => { c.fillStyle = '#ffc71f'; c.fillRect(0, 0, w, h); c.fillStyle = '#14171c'; for (let x = -128; x < w; x += 128) { c.beginPath(); c.moveTo(x, h); c.lineTo(x + 64, h); c.lineTo(x + 192, 0); c.lineTo(x + 128, 0); c.fill(); } })});
  for (const [s, d] of [[g.a, 1], [g.b, -1]]) {
    const p = F(s, 0), h = T.at(s).h, c = Math.cos(h), i = Math.sin(h), top = p.y - 5, high = Math.min(top, 38), mid = top - high / 2, m = new THREE.Matrix4().makeRotationY(-h).setPosition(p.x, 0, p.z);
    put3(G.box, M(LEG), -d * 3, mid, 0, 4, high, HALF * 2 - 4, null, m); put3(G.plane, skin.stripes, -d * .9, mid, 0, HALF * 2 - 8, high - 5, 1, turn(0, d * Math.PI / 2, 0), m);
    for (let o = -HALF; o <= HALF; o += 6) T.guard.push({x: p.x + W / 2 - i * o, y: p.z + H / 2 + c * o, nx: c * d, ny: i * d, in: 1, low: top - high, top: p.y - 2, on: 'board'});
  }
}
function pipe(g) { // tunnel: a low tube of corrugated metal over the track
  const at = [[g.d, g.d + g.len]], arc = (e, n = 32) => Array.from({length: n + 1}, (_, i) => { const a = Math.PI * i / n; return [-Math.cos(a) * (HALF + 5 + e), Math.sin(a) * (ROOF + e)]; }), shell = [[-HALF - 8, -5], ...arc(3), [HALF + 8, -5]], lining = [[-HALF - 5, -5], ...arc(0), [HALF + 5, -5]].reverse(), far = {unit: g.len, from: g.d, u: () => .5};
  if (!skin.pipe) { // polished metal, duller inside
    skin.pipe = std(0xa3acb5, .8, {metalness: 1, roughness: .28, envMap: SURF.shine, shadowSide: THREE.DoubleSide}); 
    // Daylight reaches only a short way in from both ends: the walls and a shade lying over the road get darker towards the middle.
    const fade = f => tex(4, 512, (c, w, h) => { const q = c.createLinearGradient(0, 0, 0, h); for (const [p, k] of [[0, 0], [.07, .55], [.2, 1], [.8, 1], [.93, .55], [1, 0]]) q.addColorStop(p, f(k)); c.clearRect(0, 0, w, h); c.fillStyle = q; c.fillRect(0, 0, w, h); }); // k = how dark, 0 to 1
    skin.lining = std(0xd5dce2, 1.2, {metalness: 1, roughness: .24, envMap: SURF.shine, map: fade(k => { const v = 255 - 195 * k | 0; return `rgb(${v},${v},${v})`; })});
    skin.gloom = new THREE.MeshBasicMaterial({map: fade(k => `rgba(4,6,10,${.62 * k})`), transparent: true, depthWrite: false}); skin.pipe.userData.night = skin.lining.userData.night = .62;
  }
  // Corrugated sheet: the waves run around the tube, the same outside and inside. Both ends finish in a trough.
  const waves = Math.round(g.len / 17), rows = waves * 8, wave = i => 1.5 * (1 - Math.cos(i / 8 * 2 * Math.PI));
  for (const [e, m, out] of [[3, skin.pipe, true], [0, skin.lining, false]]) {
    const P = [], U = [], I = [], n = arc(0).length + 2;
    for (let i = 0; i <= rows; i++) { const s = g.d + g.len * i / rows, k = e + wave(i), {p, e: x, v: y} = frameAt(s); for (const [o, l] of [[-HALF - 5 - k, -5], ...arc(k), [HALF + 5 + k, -5]]) { const q = p.clone().addScaledVector(x, o).addScaledVector(y, l); P.push(q.x, q.y, q.z); U.push(.5, i / rows); } }
    for (let i = 0; i < rows; i++) for (let j = 1; j < n; j++) { const a = i * n + j - 1, b = a + 1, c = a + n, d = c + 1; I.push(...(out ? [a, b, c, b, d, c] : [a, c, b, b, c, d])); }
    const f = new THREE.BufferGeometry(); f.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); f.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); f.setIndex(I); f.computeVertexNormals(); const w = new THREE.Mesh(f, m); w.castShadow = out; w.receiveShadow = true; world.add(w);
  }
  sweep([[[-HALF - 4.9, .75], [HALF + 4.9, .75]]], at, skin.gloom, far); caps([[...shell, ...lining]], at, skin.pipe, far);
  for (let s = g.d + 3; s < g.d + g.len; s += 6) for (const o of [-1, 1]) { const q = T.pos(s, o * (HALF + 5)); T.guard.push({x: q.x, y: q.y, nx: -Math.sin(q.h), ny: Math.cos(q.h), top: BASE + ROOF * .7, on: 'metal'}); }
}
const turnAt = (g, turn) => { let a = 0, b = g.len; for (let i = 0; i < 24; i++) { const c = (a + b) / 2; if (T.at(g.d + c).br?.turn < turn) a = c; else b = c; } return g.d + a; }; // where a barrel roll has done the given part of its turn
function cage(g) { // hoops that carry the barrel roll, joined by three bars; the lower parts stand on simple posts
  const q = Math.hypot(g.r, HALF) + 9, y = BASE + LIFT + g.r, leg = M(LEG), o = T.pos(g.d, 0), m = new THREE.Matrix4().makeRotationY(-g.h).setPosition(o.x - W / 2, 0, o.y - H / 2), back = m.clone().invert(), P = (f, a) => V(f, y - Math.cos(a) * q, Math.sin(a) * q).applyMatrix4(m); // a = angle from the bottom
  const at = turn => turnAt(g, turn), hoops = [.22, .36, .5, .64, .78].map(at), f = hoops.map(s => T.at(s).br.f);
  hoops.forEach((s, i) => {
    const e = new THREE.Mesh(new THREE.TorusGeometry(q, 2.6, 8, 72).rotateY(Math.PI / 2), leg); e.position.set(f[i], y, 0).applyMatrix4(m); e.rotation.y = -g.h; e.castShadow = e.receiveShadow = true; world.add(e);
    for (const k of [-1, 1]) {
      let a = s - 90, b = s + 90; for (let j = 0; j < 20; j++) { const e = (a + b) / 2; if (F(e, k * (HALF - 9), -5).applyMatrix4(back).x < f[i]) a = e; else b = e; } // where the edge of the track passes through the hoop
      const p = F(a, k * (HALF - 9), -5).applyMatrix4(back), r = Math.hypot(p.y - y, p.z); beam(p.clone().applyMatrix4(m), V(f[i], y + (p.y - y) / r * q, p.z / r * q).applyMatrix4(m), leg, 3.4);
      const n = P(f[i], k * .75); stack(V(n.x, 0, n.z), n, 3.6); put3(G.cyl, leg, n.x, 1.5, n.z, 12, 3, 12); post(n.x, n.z, 5, n.y);
    }
    if (i) for (const a of [-2.1, 0, 2.1]) beam(P(f[i - 1], a), P(f[i], a), leg, 3);
  });
  for (const t of [.07, .13, .87, .93]) { const p = F(at(t), 0, -5); stack(V(p.x, 0, p.z), p, 4); put3(G.cyl, leg, p.x, 1.2, p.z, 10, 2.4, 10); post(p.x, p.z, 5, p.y); }
}
// Colour of the plastic with a fine grain; part = how large a piece of the pattern is used.
function plastic(c, w, h, part) { c.fillStyle = '#363d46'; c.fillRect(0, 0, w, h); if (save.comic) return; /* the comic drawing would turn the grain into noise */ c.globalCompositeOperation = 'overlay'; c.globalAlpha = .2; c.drawImage(skin.grain.image, 0, 0, 512, part, 0, 0, w, h); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; }
function tile() { // surface of the crossroads piece: the same plain plastic as the rest of the track
  skin.tile?.map.dispose(); skin.tile?.dispose();
  skin.tile = mat(0xffffff, {shininess: 22, specular: 0x30353c, map: tex(1024, 1024, (c, w) => {
    plastic(c, w, w, 480);
  })});
  skin.tileReal?.dispose(); skin.tileReal = twin(skin.tile, std(0xffffff, .26, {roughness: .5, envMap: SURF.sky, map: skin.tile.map}));
}
const ARCH = [0, .17, .34, .5, .66, .83, 1].map(t => [2.9 + 2.6 * t, .76 * (1 - (2 * t - 1) ** 2) - .06]); // a rail is one smooth arch, without flat faces
const ridge = (o, h) => clamp(h / .7, .01, .99); // place in the picture of the rail: 0 = its edge, 1 = its top
const rails = back => lanes.flatMap(o => [1, -1].map(d => ARCH.map(([a, l]) => [o + a * d, l - back])).map((l, i) => i ? l.reverse() : l)); // cross-section of the metal rails on both sides of each slot
function crossing(z) { // crossroads piece: plain plastic with slots and rails in both directions; the rails are interrupted where the other direction crosses
  const w2 = HALF * 2, b = basis(z.bridge, 0).m, edge = [-HALF, ...lanes.flatMap(o => [o - SLOT, o + SLOT]), HALF];
  const P = [], U = [], I = []; put3(G.box, skin.slot, 0, -4.5, 0, w2 + .4, 1, w2 + .4, null, b);
  for (let i = 0; i < edge.length; i += 2) for (let j = 0; j < edge.length; j += 2) {
    const [x0, x1, z0, z1] = [edge[i], edge[i + 1], edge[j], edge[j + 1]], k = P.length / 3, out = q => Math.abs(q) === HALF, low = q => out(q) ? q - Math.sign(q) * GAP : q, high = (q, d) => out(q) ? q + d * (GAP + CUT) : q + d * .3; // low = bottom of the bevel, high = top; d = direction into the piece
    const [a, c, e, f] = [low(x0), low(x1), low(z0), low(z1)], [A, C, E, D] = [high(x0, 1), high(x1, -1), high(z0, 1), high(z1, -1)]; put3(G.box, skin.body, (x0 + x1) / 2, -(DIP + 5.01) / 2, (z0 + z1) / 2, x1 - x0, 4.99 - DIP, z1 - z0, null, b); // reaches under the joint, or the grass would show through it
    const lo = [[a, e], [c, e], [c, f], [a, f]].map(([x, z]) => [x, -DIP, z]), hi = [[A, E], [C, E], [C, D], [A, D]].map(([x, z]) => [x, 0, z]);
    [hi, ...lo.map((_, i) => [lo[i], lo[(i + 1) % 4], hi[(i + 1) % 4], hi[i]])].forEach((face, i) => { for (const [x, y, z] of face) { const p = V(x, y, z).applyMatrix4(b); P.push(p.x, p.y, p.z); U.push((x + HALF) / w2, (z + HALF) / w2); } const n = k + i * 4; I.push(n, n + 2, n + 1, n, n + 3, n + 2); });
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); const top = new THREE.Mesh(g, skin.tile); top.receiveShadow = true; world.add(top);
  for (const s of [z.bridge, z.under]) {
    const stop = [-HALF + GAP + CUT, ...lanes.flatMap(o => [o - 6.4, o + 6.4]), HALF - GAP - CUT], list = []; for (let i = 0; i < stop.length; i += 2) list.push([s + stop[i], s + stop[i + 1]]);
    sweep(rails(0), list, skin.tape, {soft: true, u: ridge}); caps(rails(0), list, skin.tape, {u: ridge}); bevel(rails(0), rails(DIP), [[s - HALF, 1], [s + HALF, -1]], skin.tape, 78, ridge);
  }
}
