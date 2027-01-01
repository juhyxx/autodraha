/* ---------- Blades of grass ----------
   Only in the realistic look and only near the camera, farther away the drawn lawn is enough. The lawn is divided into square cells that share
   one patch of tufts, turned four ways; only the cells in the picture are drawn and those farther away get fewer and simpler blades.
   Colour, stripes, light and shadow are computed once at the root of each blade, so painting the blades themselves costs almost nothing. */
const CELL = 70, TUFTS = 640, NEAR = 250, FAR = 480, LONG = 2; // size of a cell, tufts in it, where the simpler blades begin and where the grass ends; LONG = length of the blades, 1 = a short-cut lawn
let turf = null;
function sow() {
  const r = rng(77), spots = [...Array(TUFTS).keys()].map(i => { // every other tuft is thin on the ground in the distance, there it shrinks to nothing
    const blades = [0, 1, 2, 3].map(k => [k * 1.571 + r() * 1.2, .7 + r() * .5, .5 + r() * 1.1, .6 + r() * 1.5]); return {x: (r() - .5) * CELL, z: (r() - .5) * CELL, turn: r() * 6.283, big: r(), extra: i % 2, blades}; });
  const make = (list, parts) => { // parts = points of a blade: [side, height]
    const A = [], B = [], C = [], I = [], n = parts.length;
    for (const s of list) for (const [a, tall, lean, off] of s.blades) { const t = s.turn + a, o = A.length / 4; for (const [side, h] of parts) { A.push(s.x, s.z, Math.cos(t), Math.sin(t)); B.push(side, h * tall, h * h * lean, off); C.push(h, s.big, s.extra); } I.push(...n === 5 ? [0, 1, 2, 1, 3, 2, 2, 3, 4].map(q => q + o) : [o, o + 1, o + 2]); }
    const g = new THREE.InstancedBufferGeometry(); g.setIndex(I); for (const [k, a, w] of [['spot', A, 4], ['blade', B, 4], ['kind', C, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, w)); g.setAttribute('cell', new THREE.InstancedBufferAttribute(new Float32Array(4 * 160), 4).setUsage(THREE.DynamicDrawUsage)); g.userData.all = I.length; return g;
  };
  const u = {bare: {value: null}, trod: {value: null}, size: {value: new THREE.Vector2(1, 1)}, lawn: {value: new THREE.Vector2(0, 1)}, map: {value: null}, near: {value: 1}, grown: {value: LONG}, tint: {value: big.lawn[1].material.color}}; // near = how many times sooner the grass ends (small views)
  const m = new THREE.ShaderMaterial({side: THREE.DoubleSide, lights: true, uniforms: {...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...u}, vertexShader: `
    #include <common>
    #include <packing>
    #include <lights_pars_begin>
    attribute vec4 spot, blade, cell; attribute vec3 kind; uniform sampler2D bare, trod, map; uniform vec2 size, lawn; uniform vec3 tint; uniform float near, grown; varying vec3 vCol;
    #if NUM_DIR_LIGHT_SHADOWS > 0
      uniform sampler2D directionalShadowMap[ NUM_DIR_LIGHT_SHADOWS ]; uniform mat4 directionalShadowMatrix[ NUM_DIR_LIGHT_SHADOWS ];
    #endif
    #if NUM_SPOT_LIGHT_SHADOWS > 0
      uniform sampler2D spotShadowMap[ NUM_SPOT_LIGHT_SHADOWS ]; uniform mat4 spotLightMatrix[ NUM_SPOT_LIGHT_COORDS ];
    #endif
    float open(sampler2D s, vec3 p) { return step(p.z, unpackRGBAToDepth(texture2D(s, p.xy))); }
    void main() {
      mat2 spin = mat2(cell.z, cell.w, -cell.w, cell.z); vec2 way = spin * spot.zw, foot = cell.xy + spin * spot.xy + way * blade.w; vec3 root = vec3(foot.x, 0., foot.y);
      float away = distance(root, cameraPosition), far = away * near, thin = smoothstep(${NEAR - 90}., ${NEAR}., far), tall = grown * (2.6 + 2.2 * kind.y) * (1. - smoothstep(.55, 1., far / ${FAR}. + .25 * (kind.y - .5))) * (1. - thin * kind.z);
      vec2 hold = vec2(foot.x - lawn.x, -foot.y), edge = max(abs(vec2(hold.x / lawn.y, hold.y)) - vec2(813., 568.), 0.);
      if (tall < .4 || length(edge) > 88. || texture2D(bare, hold / size + .5).r > .02) { gl_Position = vec4(0., 0., 2., 1.); vCol = vec3(0.); return; } // nothing grows here
      tall *= 1. - .86 * texture2D(trod, hold / size + .5).r; // flattened under a toy car
      vec2 p = foot + way * blade.z * tall * .55 + vec2(-way.y, way.x) * blade.x * (.26 + away * .0011) * (1. + .5 * thin);
      vec3 up = normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz), at = (viewMatrix * vec4(root, 1.)).xyz, light = ambientLightColor;
      #if NUM_HEMI_LIGHTS > 0
        light += getHemisphereLightIrradiance(hemisphereLights[0], up);
      #endif
      #if NUM_DIR_LIGHTS > 0
        float lit = 1.;
        #if NUM_DIR_LIGHT_SHADOWS > 0
          vec4 q = directionalShadowMatrix[0] * vec4(root, 1.); vec2 o = vec2(1.6 / 2048., 0.); lit = (open(directionalShadowMap[0], q.xyz) + open(directionalShadowMap[0], q.xyz + o.xyy) + open(directionalShadowMap[0], q.xyz - o.xyy) + open(directionalShadowMap[0], q.xyz + o.yxy) + open(directionalShadowMap[0], q.xyz - o.yxy)) / 5.;
        #endif
        light += max(0., dot(up, directionalLights[0].direction)) * directionalLights[0].color * lit;
      #endif
      #if NUM_SPOT_LIGHTS > 0
        IncidentLight ray; vec4 s;
        #pragma unroll_loop_start
        for (int i = 0; i < NUM_SPOT_LIGHTS; i ++) {
          getSpotLightInfo(spotLights[i], at, ray);
          #if (UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS)
            s = spotLightMatrix[i] * vec4(root + vec3(0., 1., 0.), 1.); s.xyz /= s.w; if (ray.visible) ray.color *= open(spotShadowMap[i], s.xyz);
          #endif
          light += max(0., dot(up, ray.direction)) * ray.color;
        }
        #pragma unroll_loop_end
      #endif
      vCol = texture2D(map, vec2(hold.x / lawn.y, hold.y) / 260.).rgb * tint * light * RECIPROCAL_PI * mix(.62, 1.32, kind.x);
      gl_Position = projectionMatrix * viewMatrix * vec4(p.x, blade.y * tall, p.y, 1.);
    }`, fragmentShader: 'varying vec3 vCol; void main() { gl_FragColor = vec4(vCol, 1.); }'});
  const geo = [make(spots, [[-1, 0], [1, 0], [-.8, .5], [.8, .5], [0, 1]]), make(spots.filter(s => !s.extra), [[-1, 0], [1, 0], [0, 1]])];
  const e = geo.map(g => { const e = new THREE.Mesh(g, m); e.frustumCulled = false; e.renderOrder = 1; scene.add(e); return e; }); // drawn before the lawn, which is then not computed under the blades
  // The cars lying around press the grass down. Without that they would stand on the lawn from afar and sink into the blades from close by.
  const foot = new THREE.InstancedMesh(G.flat, new THREE.ShaderMaterial({depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, // where two of them meet, the deeper one counts
    vertexShader: 'varying vec2 at; void main() { at = position.xz * 2.; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position.x * 1.3, 0., position.z * 1.45, 1.); }',
    fragmentShader: 'varying vec2 at; void main() { vec2 q = max(abs(at) - vec2(.62, .5), 0.) / vec2(.38, .5); gl_FragColor = vec4(1. - smoothstep(.15, 1., length(q))); }'}), 1); foot.frustumCulled = false;
  const page = new THREE.Scene(); page.background = new THREE.Color(0); page.add(foot);
  turf = {foot, page, trod: new THREE.WebGLRenderTarget(1024, 768), stale: true, e, u: m.uniforms, of: null, map: new THREE.WebGLRenderTarget(2048, 1536), eye: new THREE.OrthographicCamera(), cone: new THREE.Frustum(), ball: new THREE.Sphere(V(0, 2, 0), CELL * .75)};
  turf.u.bare.value = turf.map.texture; turf.u.trod.value = turf.trod.texture; turf.u.map.value = big.lawn[1].material.map;
}
// Where nothing may grow: a picture from above of everything that stands on the lawn or lies just above it.
function mow() {
  const l = big.lawn[1], half = 903 * l.scale.x + 10, high = 668, {eye, map, u} = turf, s = new THREE.Scene(), hid = [T.heap, T.blobs].filter(e => e?.visible); s.background = new THREE.Color(0); s.overrideMaterial = new THREE.MeshBasicMaterial({color: 0xffffff, side: THREE.DoubleSide});
  Object.assign(eye, {left: -half, right: half, top: high, bottom: -high, near: 0, far: 6}); eye.position.set(l.position.x, 5.5, 0); eye.rotation.set(-Math.PI / 2, 0, 0); eye.updateProjectionMatrix();
  hid.forEach(e => { e.visible = false; }); s.add(world); R.setRenderTarget(map); R.render(s, eye); R.setRenderTarget(null); scene.add(world); hid.forEach(e => { e.visible = true; }); s.overrideMaterial.dispose();
  u.size.value.set(half * 2, high * 2); u.lawn.value.set(l.position.x, l.scale.x); turf.of = world; turf.stale = true;
}
function trample() { // a picture from above of where the toy cars lie; made again only when one of them has moved
  const {foot, page, trod, eye} = turf; turf.stale = false; if (foot.instanceMatrix !== T.blobs.instanceMatrix) foot.instanceMatrix = T.blobs.instanceMatrix; foot.count = T.blobs.count;
  R.setRenderTarget(trod); R.render(page, eye); R.setRenderTarget(null);
}
function grass(cam) { // before each view; without a camera there are no blades
  const on = !!cam && !PHONE && !save.comic; /* never switched off to save time: it must not come and go between races */ if (!on) { if (turf) for (const e of turf.e) e.visible = false; return; }
  if (!turf) sow(); if (turf.of !== world) mow(); if (turf.stale) trample();
  cam.updateMatrixWorld(); const {cone, ball, e} = turf, sooner = turf.u.near.value = save.num > 2 ? 1.9 : 1, reach = FAR / sooner, {x, z} = cam.position, n = [0, 0], w = 903 * big.lawn[1].scale.x, mid = big.lawn[1].position.x, cells = e.map(q => q.geometry.attributes.cell);
  cone.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  for (let i = Math.floor((x - reach) / CELL); i * CELL < x + reach; i++) for (let j = Math.floor((z - reach) / CELL); j * CELL < z + reach; j++) {
    const X = (i + .5) * CELL, Z = (j + .5) * CELL, d = Math.hypot(X - x, Z - z) - CELL * .72; if (d > reach || Math.abs(X - mid) > w + CELL || Math.abs(Z) > 658 + CELL) continue;
    ball.center.set(X, 2, Z); if (!cone.intersectsSphere(ball)) continue; const k = +(d > NEAR / sooner), turn = (i * 7 + j * 13 & 3) * Math.PI / 2; if (n[k] < 160) cells[k].setXYZW(n[k]++, X, Z, Math.cos(turn), Math.sin(turn));
  }
  e.forEach((q, k) => { q.visible = n[k] > 0; q.geometry.instanceCount = n[k]; cells[k].needsUpdate = true; q.geometry.setDrawRange(0, save.num > 2 ? Math.floor(q.geometry.userData.all / 24) * 12 : q.geometry.userData.all); });
}
