/* ---------- Comic look ----------
   The scene is drawn off screen and transferred to the picture as a drawing: flat colours, a dotted screen in the shadows
   and ink on the edges. Edges are found in the inverse depth 1/z: it changes linearly on a flat surface, so a line
   appears only where a surface bends or ends. */
let ink;
function paint(s, cam, w, h, u, pen = u, rush = 0) { // w, h = size of the view, u = scale of the dot screen, pen = line thickness in pixels
  if (!save.comic) { if (s === scene) film(s, cam, w, h, rush); else proof(s, cam, w, h); return; }
  const k = R.getPixelRatio(), W1 = Math.max(1, Math.round(w * k)), H1 = Math.max(1, Math.round(h * k));
  if (!ink) {
    const to = new THREE.WebGLRenderTarget(W1, H1, {samples: smoothness(), type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(W1, H1, THREE.UnsignedIntType)});
    const m = new THREE.ShaderMaterial({depthTest: false, depthWrite: false, uniforms: {pic: {value: to.texture}, deep: {value: to.depthTexture}, px: {value: new THREE.Vector2()}, lens: {value: new THREE.Vector2()}, rush: {value: new THREE.Vector3()}, u: {value: 1}, pen: {value: 1}, lift: {value: 1}},
      vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `uniform sampler2D pic, deep; uniform vec2 px, lens; uniform vec3 rush; uniform float u, pen, lift; varying vec2 at;
        float dice(float n) { return fract(sin(n * 127.1 + rush.y * 311.7) * 43758.545); }
        // Speed lines: wedges of ink from the picture edges to the vanishing point; rush = strength, number of the drawing, light at night.
        float dash(vec2 p, float n, float o) { float f = (atan(p.y, p.x) / 6.28318 + .5) * n, i = floor(f), h = dice(i + o), far = length(p) - 1.5 + rush.x * (.15 + .6 * dice(i + o + 50.)), w = max(0., far) * (.25 + .5 * h), e = fwidth(length(p)) * n * .4; return h < .55 * rush.x ? (1. - smoothstep(w - e, w + e, abs(fract(f) - .5))) * smoothstep(0., .12, far) : 0.; }
        float iz(vec2 o) { return mix(lens.x, lens.y, texture2D(deep, (floor(at / px) + .5 + o) * px).x); }
        float bend(vec2 o, float i) { return abs(iz(o) + iz(-o) - 2. * i) / i; }
        void main() {
          vec3 c = pow(clamp(texture2D(pic, at).rgb, 0., 1.), vec3(lift / 2.2)); float v = max(max(c.r, c.g), max(c.b, .001)), f = v * 5., q = (floor(f) + smoothstep(.38, .62, fract(f))) / 5.;
          float i = iz(vec2(0.)); c *= mix(v, q, 1. / i > 9000. ? 0. : .85) / v; float l = dot(c, vec3(.3, .59, .11)); c = clamp(mix(vec3(l), c, 1.35), 0., 1.);
          vec2 g = mat2(.7071, .7071, -.7071, .7071) * gl_FragCoord.xy / (u * 4.6); float dark = 1. - smoothstep(.1, .52, l), r = length(fract(g) - .5), e = .16 / u;
          c *= 1. - .34 * step(.02, dark) * (1. - smoothstep(-e, e, r - .43 * sqrt(dark)));
          float w = max(1., floor(pen * .8 + .5)), k = max(1., floor(w * .75 + .5)), d = max(max(bend(vec2(w, 0.), i), bend(vec2(0., w), i)), max(bend(vec2(k, k), i), bend(vec2(k, -k), i))); // whole pixels, otherwise a slanted plane would look like an edge
          c = mix(c, vec3(.043, .039, .07), smoothstep(.005, .016, d) * min(1., .55 + pen * .3) * (1. - .65 * smoothstep(1400., 4200., 1. / i)) * (1. - smoothstep(5000., 9000., 1. / i)));
          if (rush.x > .02) { vec2 p = (at - vec2(.5, .56)) * 2.2; c = mix(c, mix(vec3(.043, .039, .07), vec3(.8, .88, 1.), rush.z), min(1., max(dash(p, 61., 0.), dash(p, 37., 200.))) * mix(.85, .5, rush.z)); }
          gl_FragColor = vec4(c, 1.);
        }`});
    const e = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m), page = new THREE.Scene(); e.frustumCulled = false; page.add(e); ink = {big: to, m, page, eye: new THREE.Camera()};
  }
  // The car pictures have their own canvas so that the large one does not have to change every frame.
  if (s === scene) ink.to = ink.big; else ink.to = ink.small ??= new THREE.WebGLRenderTarget(W1, H1, {samples: 4, type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(W1, H1, THREE.UnsignedIntType)});
  ink.m.uniforms.pic.value = ink.to.texture; ink.m.uniforms.deep.value = ink.to.depthTexture;
  if (s === scene && ink.to.samples !== smoothness()) { ink.to.samples = smoothness(); ink.to.dispose(); }
  if (ink.to.width !== W1 || ink.to.height !== H1) ink.to.setSize(W1, H1);
  const q = ink.m.uniforms; q.px.value.set(1 / W1, 1 / H1); q.lens.value.set(1 / cam.near, 1 / cam.far); q.u.value = u; q.pen.value = pen; q.rush.value.set(Math.max(0, rush * 1.25 - .25), Math.floor(flick * 14) % 97, night ? 1 : 0); q.lift.value = s === scene && night ? .8 : .95;
  R.setRenderTarget(ink.to); R.render(s, cam); R.setRenderTarget(null); R.render(ink.page, ink.eye);
}
// A sound word at the place of impact; c.pow is set by the impact, it is drawn in the view of that player.
function pow(c, cam, x, y, w, h) {
  const t = c.pow; if (!t) return; c.pow = ''; if (!save.comic || phase === 'menu') return;
  const p = V(c.fx - W / 2, c.fz + 40, c.fy - H / 2).project(cam), ok = p.z < 1, n = 13, a = Array.from({length: n * 2}, (_, i) => { const r = i % 2 ? .66 : 1 + .16 * Math.sin(i * 2.7), f = i * Math.PI / n; return (120 + 116 * r * Math.cos(f)).toFixed(0) + ' ' + (70 + 74 * r * Math.sin(f)).toFixed(0); });
  $('pows').insertAdjacentHTML('beforeend', `<svg viewBox="0 0 240 140" style="left:${x + w * clamp(ok ? p.x / 2 + .5 : .5, .22, .78)}px;top:${y + h * clamp(ok ? .5 - p.y / 2 : .5, .2, .7)}px"><path d="M${a.join('L')}Z" fill="${c.i === 1 ? '#e0132f' : '#ffc71f'}"/><text x="120" y="88">${t}</text></svg>`);
  const e = $('pows').lastChild; setTimeout(() => e.remove(), 950);
}
let flick = 0; // time for redrawing the speed lines
const WORDS = ['CRASH!', 'BAM!', 'POW!', 'WHAM!', 'BOOM!'];
let orbit = 0, turnLamp = 0;
// Position for the picture: the physics runs in fixed steps, the rest of the time up to the frame is extrapolated.
const duck = s => { const g = T.tunnel; return Math.max(smooth(1 - (offTo(s, 4) - 15) / 150), g ? smooth(1 - (offTo(s, g.d + g.len / 2) - g.len / 2 - 15) / 150) : 0); }; // the chase camera goes down so that it fits under the start gate and into the tunnel
const shown = c => c.off ? c.s : c.s + c.v * acc;
function seat(s, o) { // the car rests on the track with the guide pin at the front and the rear axle
  const p = F(s, o), f = p.clone().sub(F(s - 34, o)).normalize(), r = F0(s - 17, o + 1).sub(F0(s - 17, o - 1)).normalize(), u = r.clone().cross(f).normalize();
  r.crossVectors(f, u); return {p, f, r, u, m: new THREE.Matrix4().makeBasis(f, u, r).setPosition(p)};
}
// A twisted piece of track is not a plane: each wheel follows the surface under it by itself, as on a suspension, and the body settles in between. Returns how much the car is raised.
const TRAVEL = 1.5; // how far a wheel can move up or down against the body
function perch(m, s, o, {p, f, r, u, m: at}) {
  const k = F(s - 34, o).distanceTo(p) / 34 || 1, turned = at.clone().multiply(new THREE.Matrix4().makeRotationFromEuler(m.b.rotation)), list = m.wheels.filter(q => isFinite(q.r)).map(q => {
    const foot = V(q.w.position.x, 0, q.w.position.z), way = foot.clone().applyEuler(m.b.rotation), low = foot.applyMatrix4(turned); let a = s + way.x / k, b = o + way.z, top;
    for (let i = 0; i < 2; i++) { top = F(a, clamp(b, -HALF, HALF)).sub(low); a -= top.dot(f) / k; b -= top.dot(r); } return [q, top.dot(u)];
  });
  const h = list.map(q => q[1]), hi = Math.max(...h), lo = Math.min(...h), lift = Math.max(0, (hi + lo) / 2, hi - TRAVEL); for (const [q, y] of list) q.w.position.y = q.r + clamp(y - lift, -TRAVEL, TRAVEL); return lift;
}
// The cockpit camera of cars with open wheels: in a corner it turns its head only so far that both front wheels stay in the picture. half = half of the width of the picture as an angle.
function glance(at, to, {f, r, u}, id, half) {
  const [, x0, , z0] = CARS[id].wheels[0], far = x0 - EYE[id][0]; if (far < 10) return; // covered wheels cannot be seen from the seat anyway
  const d = to.clone().sub(at), x = d.dot(f), y = d.dot(r), l = Math.hypot(x, y), top = clamp(half - Math.atan((Math.abs(z0) - 1) / (far + 2)), .01, .2), a = top * Math.tanh(Math.atan2(y, x) / top); to.copy(at).addScaledVector(f, l * Math.cos(a)).addScaledVector(r, l * Math.sin(a)).addScaledVector(u, d.dot(u));
}
// A jumping car: it rises above the track and its nose follows the flight. If the nose is higher than the track, the rear wheels rest on it.
function hop(c, m) {
  if (c.air || c.tip) { m.elements[13] += c.air < 0 ? c.air : Math.max(c.air, 34 * Math.sin(c.tip)); m.multiply(new THREE.Matrix4().makeRotationZ(c.tip)); } return m;
}
function draw(dt) {
  if (!R) return; flick += dt; flash();
  for (const c of cars) {
    const cs = shown(c), left = c.off ? acc : 0, m = carM[c.i], ring = rings[c.i]; if (!m) continue; ring.visible = !!c.off;
    if (c.off) {
      const q = new THREE.Quaternion().fromArray(c.q || [0, 0, 0, 1]), w = V(...c.w), t = w.length() * left; if (t > 1e-6) q.premultiply(new THREE.Quaternion().setFromAxisAngle(w.normalize(), t));
      m.g.matrix.makeRotationFromQuaternion(q).setPosition(c.fx + c.fvx * left - W / 2, c.fz + c.fvz * left, c.fy + c.fvy * left - H / 2).multiply(new THREE.Matrix4().makeTranslation(17, -CG, 0)); m.b.rotation.set(0, 0, 0);
      const b = basis(c.s, c.lane); ring.matrix.copy(b.m).setPosition(b.p.addScaledVector(b.u, 2.4)); ring.geometry.setDrawRange(0, Math.floor(48 * (1 - c.off / 1.7)) * 6);
      for (const q of m.wheels) if (isFinite(q.r)) q.w.position.y = q.r;
    } else { const b = seat(cs, c.lane); m.b.rotation.set(c.side * c.slip * -.1, -c.side * c.slip * .55, 0); c.lift = perch(m, cs, c.lane, b); hop(c, m.g.matrix.copy(b.m).multiply(new THREE.Matrix4().makeTranslation(0, c.lift, 0))); }
    // The wheels turn with the distance driven and the front ones steer.
    const bend = c.off ? 0 : clamp(-(T.at(cs).hm?.arc ? T.hammer.dir / T.hammer.rt : T.at(cs).k) * 17 - c.side * c.slip * -.4, -.55, .55);
    for (const q of m.wheels) q.w.rotation.set(0, q.front ? bend : 0, -(cs / q.r) % 6.2832);
    m.mark.visible = shared(); brakes(m, c, dt);
    m.g.visible = !c.safe || !!c.off || Math.floor(c.safe * 9) % 2 === 0;
    m.g.matrixWorldNeedsUpdate = ring.matrixWorldNeedsUpdate = true;
    const p = c.off ? {x: c.fx, y: c.fy} : T.at(cs), e = $('m' + c.i); e.setAttribute('cx', p.x); e.setAttribute('cy', p.y);
  }
  if (T.toys.some(o => o.moved) || T.signs.some(o => o.moved)) still = null; // their shadow has to be drawn again
  for (const [i, o] of T.toys.entries()) if (o.moved) { o.moved = false; if (turf) turf.stale = true; T.blobs.setMatrixAt(i, new THREE.Matrix4().makeRotationY(-o.a).setPosition(o.x - W / 2, .15, o.y - H / 2).scale(V(56, 1, 29))); T.blobs.instanceMatrix.needsUpdate = true; o.g.matrix.makeRotationY(-o.a).setPosition(o.x - W / 2, o.h, o.y - H / 2).multiply(o.turn); o.g.matrixWorldNeedsUpdate = true; }
  for (const o of T.signs) if (o.moved) {
    o.moved = false; const x = o.x - W / 2, z = o.y - H / 2, t = new THREE.Matrix4().makeTranslation(x + o.px, FOOT * Math.sin(o.a), z + o.py).multiply(new THREE.Matrix4().makeRotationAxis(V(o.ny * o.way || 0, 0, -o.nx * o.way || 0).normalize(), o.a)).multiply(new THREE.Matrix4().makeTranslation(-x, 0, -z));
    for (const [e, i, m] of o.parts) { e.setMatrixAt(i, t.clone().multiply(m)); e.instanceMatrix.needsUpdate = true; }
  }
  const {at, look: how} = smoke.geometry.attributes, mist = smoke.material; smoke.geometry.instanceCount = parts.length; mist.uniforms.comic.value = mist.depthWrite = !!save.comic;
  parts.forEach((p, i) => { const q = p.t / p.life; at.setXYZW(i, p.x - W / 2, p.z, p.y - H / 2, p.r0 + (p.r1 - p.r0) * (1 - (1 - q) ** 2.2)); how.setXYZ(i, p.rot, p.a * Math.min(1, .4 + q * 10) * (1 - q) ** 1.4, p.tile); }); at.needsUpdate = how.needsUpdate = true;
  R.shadowMap.needsUpdate = true; if (night && carM.length) { const m = carM[turnLamp = (turnLamp + 1) % carM.length]; if (m) m.lamp.shadow.needsUpdate = true; } // headlight shadows: only one car per frame, it saves performance
  scene.updateMatrixWorld(); // once for all views
  if (shared()) {
    grass(null); tidy(big); for (const m of carM) simplify(m, false); focus = [over.d * 1.25, over.d * 2.6, .006];
    if (phase === 'menu' && !calm.matches) { orbit += dt; aim(over.yaw + Math.sin(orbit * .22) * .32, over.el - .1 + Math.cos(orbit * .17) * .1, over.d * 1.04, over.t); } else aim(over.yaw, over.el, over.d, over.t);
    R.setScissorTest(false); R.setViewport(0, 0, view.w, view.h); paint(scene, big, view.w, view.h, ratio, ratio * .35); for (const c of cars) pow(c, big, 0, 0, view.w, view.h); return;
  }
  R.setScissorTest(true);
  // Cars that have flown off come last: shadows are drawn with the first view, which must contain all cars.
  const lone = star() ? winner[0] : -1; rects().map((q, i) => [q, i]).filter(q => lone < 0 || q[1] === lone).sort((a, b) => !!cars[a[1]]?.off - !!cars[b[1]]?.off).forEach(([[x, y, w, h], i]) => {
    const c = cars[i], k = cams[i], tour = c && c.done && !c.off && !calm.matches, near = save.view === 2 && !tour; if (!c) return; const cs = shown(c), ride = near && c.off && carM[i] && !calm.matches; let bare = false;
    if (k.ride && !ride) k.fresh = true; k.ride = ride; // the return to the slot is a cut
    if (tour && !c.tour && save.view === 2) k.fresh = true; if (tour) c.tour = (c.tour || 0) + dt; // so is leaving the cockpit
    const b = near ? seat(cs, c.lane) : basis(cs, c.lane), at = near ? b.p.clone().addScaledVector(b.f, EYE[save.cars[i]][0]).addScaledVector(b.u, EYE[save.cars[i]][1] + (c.lift || 0)) : F(cs - 112, c.lane, 46 - 21 * duck(cs - 112)), to = near ? F(cs + 95, c.lane, 12) : F(cs + 62, c.lane, 6);
    if (near) glance(at, to, b, save.cars[i], Math.atan(Math.tan(k.fov * Math.PI / 360) * k.aspect)); if (c.air) { at.y += c.air * (near ? 1 : .5); to.y += c.air * (near ? 1 : .7); } // the camera follows the car when it jumps
    // The camera watches a loop from below at the entry and moves smoothly to the exit.
    const [z, g] = T.loops.map(q => [((cs - q.d) % T.L + T.L) % T.L, q]).sort((a, b) => a[0] - b[0])[0] || [1e9], inLoop = g && z < g.len;
    if (!near && g && z < g.len + 112) {
      const q = Math.min(1, z / g.len), b0 = Math.sin(Math.PI * q), f = z > g.len ? z - g.len - 112 + 2 * g.mid : -112 - 70 * b0 + 2 * g.mid * q ** 4, o = g.shift * smooth(q) + c.lane, co = Math.cos(g.h), si = Math.sin(g.h);
      at.set(g.ax - W / 2 + co * f - si * o, BASE + 46 + 22 * b0, g.ay - H / 2 + si * f + co * o); if (inLoop) to.copy(F(cs + 14, c.lane, 8));
    }
    if (tour) { const [p, q] = circle(cs, c.lane, c.tour); at.copy(p); to.copy(q); }
    if (c.off) { const f = V(c.fx + c.fvx * acc - W / 2, c.fz + c.fvz * acc, c.fy + c.fvy * acc - H / 2); to.lerp(f, .75); if (near) at.copy(F(cs - 80, c.lane, 46)); }
    if (ride) { // the camera flies and tumbles with the car
      const m = carM[i].g.matrix, [f, u, r] = [0, 1, 2].map(n => V(0, 0, 0).setFromMatrixColumn(m, n)); at.set(...EYE[save.cars[i]], 0).applyMatrix4(m); to.copy(at).addScaledVector(f, 95);
      const low = under(at.x + W / 2, at.z + H / 2, c.fz, c.front) + 4; if (at.y < low) { at.y = low; bare = true; } // car on its roof: the camera stays above the ground and the player's own car is not shown
      k.position.copy(at); k.to.copy(to); k.quaternion.slerp(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, u, f.negate())), 1 - Math.exp(-dt * 22));
    } else {
    const q = k.fresh ? 1 : 1 - Math.exp(-dt * (c.off ? 6 : near ? 40 : 14)); k.fresh = false;
    if (near && !c.off) k.position.copy(at); else k.position.lerp(at, q); k.to.lerp(to, q); // in the cockpit the camera is fixed, otherwise at speed it would lag into the roof
    k.up.set(0, 1, 0).lerp(b.u, tour ? 0 : near ? 1 : inLoop ? 0 : T.at(cs).br ? 1 : T.at(cs).hm ? .75 : .45).normalize(); k.lookAt(k.to);
    }
    const s = w / h; k.aspect = s; k.fov = s > 1 ? 60 : clamp(2 * Math.atan(Math.tan(.5) / s) * 180 / Math.PI, 60, 88);
    if (lone >= 0) { const t = Math.tan(k.fov * Math.PI / 360); k.rotateY(Math.atan(beside[0] * t * s)); k.rotateX(-Math.atan(beside[1] * t)); } // the car is beside the results window, not under it
    // At full throttle and full speed the picture widens and lines run in from the edges.
    const full = c.off || c.done || calm.matches || phase === 'count' ? 0 : smooth((c.v / c.kv - 390) / 110) * smooth((c.u - .8) / .2); c.rush += (full - c.rush) * (1 - Math.exp(-dt * (full > c.rush ? 4 : 8))); k.fov += 9 * c.rush; k.updateProjectionMatrix();
    k.updateMatrixWorld(); carM.forEach((m, j) => simplify(m, j !== i && k.position.distanceTo(V(m ? m.g.matrix.elements[12] : 0, m ? m.g.matrix.elements[13] : 0, m ? m.g.matrix.elements[14] : 0)) > (ids.length > 2 ? 60 : 230)));
    grass(k); tidy(k); focus = near ? [420, 2400, .004] : [290, 1500, ids.length > 2 ? 0 : phase === 'menu' ? .009 : .006]; // the small views of three and four players stay sharp
    R.setViewport(x, view.h - y - h, w, h); R.setScissor(x, view.h - y - h, w, h); const own = carM[i]?.g, seen = own?.visible; if (bare) own.visible = false; paint(scene, k, w, h, ratio, ratio * clamp(h / 480, .4, 1), c.rush); if (bare) own.visible = seen; pow(c, k, x, y, w, h);
  });
}
// Smoke puffs are quads facing the camera with one of four tufts. In comic mode they have a sharp edge and write depth, so the ink outlines them.
function haze() {
  const N = 128, d = new Uint8Array(N * N * 8), rnd = rng(11);
  const map = new THREE.DataTexture(d, N * 2, N * 2, THREE.RGFormat); map.magFilter = THREE.LinearFilter; map.minFilter = THREE.LinearMipmapLinearFilter; map.generateMipmaps = true; map.needsUpdate = true;
  for (let n = 0; n < 4; n++) todo.push(() => { // this takes a while, so it is done after the first frame
    const l = Array.from({length: 34}, (_, i) => { const r = i < 7 ? .34 + rnd() * .16 : .12 + rnd() * .16, f = rnd() * 6.283, q = Math.sqrt(rnd()) * (.88 - r); return [Math.cos(f) * q, Math.sin(f) * q, r, i < 7 ? .62 : .4]; });
    const f0 = rnd() * 6.283, ball = [[0, 0, .6], ...Array.from({length: 7}, (_, i) => { const r = .27 + rnd() * .13, f = f0 + (i + rnd() * .35) * .898; return [Math.cos(f) * (.93 - r), Math.sin(f) * (.93 - r), r]; })]; // a round puff for comic mode
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x / (N - 1) * 2 - 1, v = y / (N - 1) * 2 - 1; let o = 1; for (const [a, b, r, k] of l) { const e = 1 - ((u - a) ** 2 + (v - b) ** 2) / r / r; if (e > 0) o *= 1 - k * e * e; } const at = (((n >> 1) * N + y) * N * 2 + (n & 1) * N + x) * 2; d[at] = 255 * (1 - o); d[at + 1] = 255 * Math.max(0, ...ball.map(([a, b, r]) => 1 - Math.hypot(u - a, v - b) / r)); }
    map.needsUpdate = true;
  });
  const g = new THREE.InstancedBufferGeometry(), p = new THREE.PlaneGeometry(2, 2); g.index = p.index; g.attributes.position = p.attributes.position; g.attributes.uv = p.attributes.uv; g.instanceCount = 0;
  for (const [k, n] of [['at', 4], ['look', 3]]) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(PUFFS * n), n).setUsage(THREE.DynamicDrawUsage));
  const m = new THREE.ShaderMaterial({transparent: true, depthWrite: false, uniforms: {map: {value: map}, lit: {value: new THREE.Color()}, dim: {value: new THREE.Color()}, comic: {value: false}},
    vertexShader: `uniform bool comic; attribute vec4 at; attribute vec3 look; varying vec2 st, q; varying float a;
      void main() {
        vec4 p = viewMatrix * vec4(at.xyz, 1.); float d = -p.z, s = sin(look.x), c = cos(look.x);
        q = mat2(c, s, -s, c) * position.xy; st = (uv + vec2(mod(look.z, 2.), floor(look.z / 2.))) / 2.; p.xy += q * at.w * (comic ? .8 : 1.);
        a = look.y * smoothstep(14., 70., d); // it dissolves right in front of the camera so that it does not block the view
        gl_Position = projectionMatrix * p; vec4 n = projectionMatrix * vec4(p.xy, p.z + min(at.w, d * .3), 1.); gl_Position.z = n.z / n.w * gl_Position.w; if (a < .012) gl_Position = vec4(2., 2., 2., 1.); // depth closer by the radius, otherwise the track would cut the quad
      }`,
    fragmentShader: `uniform sampler2D map; uniform vec3 lit, dim; uniform bool comic; varying vec2 st, q; varying float a;
      void main() {
        vec2 t = texture2D(map, st).rg; float k = t.x, up = q.y * .5 + q.x * -.2;
        if (comic) { if (t.y < mix(.6, .03, min(1., a * 3.))) discard; gl_FragColor = vec4(mix(dim, lit, step(-.1, up + t.y * .25)), 1.); }
        else gl_FragColor = vec4(mix(dim, lit, clamp(.5 + up + (k - .5) * .5, 0., 1.)), k * a);
        #include <colorspace_fragment>
      }`});
  const e = new THREE.Mesh(g, m); e.frustumCulled = false; e.renderOrder = 5; return e;
}
function init3d() {
  // A shadow with radius 0 (the car headlights) is read with one sample instead of seventeen.
  THREE.ShaderChunk.shadowmap_pars_fragment = THREE.ShaderChunk.shadowmap_pars_fragment.replace('if ( frustumTest ) {', 'if ( frustumTest ) {\n if ( shadowRadius == 0. ) return texture2DCompare( shadowMap, shadowCoord.xy, shadowCoord.z );');
  softShadows();
  // Headlights are computed only where they shine.
  THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replace(/(i < NUM_SPOT_LIGHTS;[^]*?)RE_Direct\(/, '$1if ( directLight.visible ) RE_Direct(');
  try {
    R = new THREE.WebGLRenderer({canvas: cv, antialias: false, stencil: false, powerPreference: 'high-performance'}); // edges are smoothed off screen, in film() and paint()
  } catch { say('3D graphics (WebGL) is turned off in this browser.'); $('start').disabled = true; return; }
  ratio = sharp(); R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap; R.shadowMap.autoUpdate = false;
  scene = new THREE.Scene(); scene.matrixWorldAutoUpdate = false; scene.background = new THREE.Color(); shapes();
  big = new THREE.PerspectiveCamera(36, 1, 40, 16000); cams = ids.length && [0, 1, 2, 3].map(() => Object.assign(new THREE.PerspectiveCamera(60, 1, 3, 13000), {to: V(0, 0, 0), fresh: true}));
  hemi = new THREE.HemisphereLight(); sun = new THREE.DirectionalLight(); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = 1.2; scene.add(hemi, sun); // aimed in aimSun()
  smoke = haze(); marks = tread(); arc = arcs(); shine = gloss(); scene.add(smoke, marks, shine, arc);
  room(); surfaces(); keepShadows();
}
function setTrack() { T = buildTrack(TRACKS[save.track]); const pos = T.pos; T.pos = (d, o) => pos(d, wide(d, o)); $('note').textContent = TRACKS[save.track].note; $('tName').textContent = $('where').textContent = TRACKS[save.track].name; $('tNum').textContent = `${save.track + 1} / ${TRACKS.length}`; $('tMap').innerHTML = thumb(TRACKS[save.track]); build(); }
const viewTxt = () => { $('cam').textContent = $('vName').textContent = VIEWS[save.view]; };
function setView(v) { save.view = v; store(); viewTxt(); resize(); }
