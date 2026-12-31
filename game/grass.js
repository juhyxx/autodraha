/* ---------- Blades of grass ----------
   Only in the realistic look and only near the camera, farther away the drawn lawn is enough. One square of tufts travels with the camera:
   a tuft that leaves it on one side comes back on the other, so every blade stands still on the lawn. Colour, stripes, light and shadows
   are taken from the lawn at the root of the blade, so the blades never differ from the ground they grow from. */
const TURF = 560, TUFTS = 42000; // side of the square and the number of tufts for one or two views
let turf = null;
function sow() {
  const P = [], I = [], S = [], r = rng(77);
  for (let i = 0; i < 4; i++) { // a tuft: four blades of two parts, bent outwards; x = across the blade, y = height, z = lean, w = direction
    const a = i * 1.571 + r() * 1.2, tall = .7 + r() * .5, lean = .5 + r() * 1.1, off = .6 + r() * 1.5, n = P.length / 6;
    for (const [side, h] of [[-1, 0], [1, 0], [-.8, .5], [.8, .5], [0, 1]]) P.push(side, h * tall, h * h * lean, a, off, h); I.push(n, n + 1, n + 2, n + 1, n + 3, n + 2, n + 2, n + 3, n + 4);
  }
  for (let i = 0; i < TUFTS; i++) S.push(r(), r(), r(), r());
  const g = new THREE.InstancedBufferGeometry(), b = new THREE.InterleavedBuffer(new Float32Array(P), 6); g.setIndex(I);
  g.setAttribute('position', new THREE.InterleavedBufferAttribute(b, 3, 0)); g.setAttribute('grow', new THREE.InterleavedBufferAttribute(b, 3, 3)); g.setAttribute('seed', new THREE.InstancedBufferAttribute(new Float32Array(S), 4));
  const u = {mid: {value: new THREE.Vector2()}, bare: {value: null}, size: {value: new THREE.Vector2(1, 1)}, lawn: {value: new THREE.Vector2(0, 1)}}, m = mat(0xffffff, {map: big.lawn[1].material.map, shininess: 2, side: THREE.DoubleSide});
  m.onBeforeCompile = q => {
    Object.assign(q.uniforms, u);
    q.vertexShader = q.vertexShader.replace('#include <common>', `#include <common>
      attribute vec3 grow; attribute vec4 seed; uniform vec2 mid, size, lawn; uniform sampler2D bare; varying float vTip; vec3 root;`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0., 1., 0.);')
      .replace('#include <begin_vertex>', `
      vec2 at = mid + mod(seed.xy * ${TURF}. - mid + ${TURF / 2}., ${TURF}.) - ${TURF / 2}.; root = vec3(at.x, 0., at.y);
      float turn = seed.z * 6.28318 + grow.x, away = distance(root, cameraPosition), tall = (2.6 + 2.2 * seed.w) * (1. - smoothstep(.55, 1., away / ${TURF * .86} + .25 * (seed.w - .5)));
      vec2 way = vec2(cos(turn), sin(turn)), foot = at + way * grow.y, hold = vec2(foot.x - lawn.x, -foot.y);
      vec2 edge = max(abs(vec2(hold.x / lawn.y, hold.y)) - vec2(813., 568.), 0.); float free = step(length(edge), 88.);
      for (int i = 0; i < 5; i ++) { vec2 o = i == 4 ? vec2(0.) : vec2(i < 2 ? 1.4 : -1.4, i % 2 == 0 ? 1.4 : -1.4); free *= step(texture2D(bare, (hold + o) / size + .5).r, .3); }
      if (free * tall < .4) tall = 0.;
      vec2 p = foot + way * position.z * tall * .55 + vec2(-way.y, way.x) * position.x * (.26 + away * .0011) * step(.01, tall);
      vec3 transformed = vec3(p.x, position.y * tall, p.y); vTip = grow.z; root.xz = foot;
      vMapUv = (mapTransform * vec3(hold.x / lawn.y, hold.y, 1.)).xy;`)
      .replace('#include <worldpos_vertex>', 'vec4 worldPosition = vec4(root, 1.); // light and shadow come from the root');
    q.fragmentShader = q.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vTip;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(.62, 1.32, vTip);')
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
  };
  const e = new THREE.Mesh(g, m); e.frustumCulled = false; e.receiveShadow = true; e.renderOrder = 3; scene.add(e); turf = {e, u, of: null, map: new THREE.WebGLRenderTarget(2048, 1536, {depthBuffer: true}), eye: new THREE.OrthographicCamera()};
  u.bare.value = turf.map.texture;
}
// Where nothing may grow: a picture from above of everything that stands on the lawn or lies just above it.
function mow() {
  const l = big.lawn[1], half = 903 * l.scale.x + 10, high = 668, {eye, map, u} = turf, s = new THREE.Scene(), hid = [T.heap, T.blobs].filter(e => e?.visible); s.background = new THREE.Color(0); s.overrideMaterial = new THREE.MeshBasicMaterial({color: 0xffffff, side: THREE.DoubleSide});
  Object.assign(eye, {left: -half, right: half, top: high, bottom: -high, near: 0, far: 6}); eye.position.set(l.position.x, 5.5, 0); eye.rotation.set(-Math.PI / 2, 0, 0); eye.updateProjectionMatrix();
  hid.forEach(e => { e.visible = false; }); s.add(world); R.setRenderTarget(map); R.render(s, eye); R.setRenderTarget(null); scene.add(world); hid.forEach(e => { e.visible = true; }); s.overrideMaterial.dispose();
  u.size.value.set(half * 2, high * 2); u.lawn.value.set(l.position.x, l.scale.x); turf.of = world;
}
function grass(cam) { // before each view; without a camera there are no blades
  const on = !!cam && rich && !save.comic; if (!on) { if (turf) turf.e.visible = false; return; }
  if (!turf) sow(); if (turf.of !== world) mow();
  const f = cam.getWorldDirection(V(0, 0, 0)), n = Math.hypot(f.x, f.z) || 1, far = TURF * .4; turf.e.visible = true; turf.e.geometry.instanceCount = save.num > 2 ? TUFTS / 2 : TUFTS;
  turf.u.mid.value.set(cam.position.x + f.x / n * far, cam.position.z + f.z / n * far);
}
