/* ---------- Cars from Blender (cars folder) ----------
   The origin is in the guide pin at the front, the car points along the X axis. Each car has a few shared surfaces
   (paint, matt, metal, glass…), the colours are stored in the vertices so that as few pieces as possible are drawn.
   The properties of all cars are known at once (MANIFEST), the models arrive in GARAGE one by one. */
const CARS = MANIFEST.cars, FLEET = Object.keys(CARS), has = id => !!GARAGE[id];
const EYE = {}, STATS = {}, VOICE = {}, REAR = {}, TALL = []; // meaning and values: see build.py; EYE = the cockpit camera, REAR = a tail light for cars whose model has none
for (const id of FLEET) { const {camera, speed = 1, grip = 1, tall, lamp, motor = 'racing8', tone = 1, open = 0} = CARS[id]; EYE[id] = camera || [-4, tall ? 16 : 13.5]; STATS[id] = [speed, grip]; VOICE[id] = [motor, tone, open]; if (lamp) REAR[id] = lamp; if (tall) TALL.push(id); }
/* Background work: small jobs (unpacking a model, a picture for the menu, a toy car by the track) are done one by one between frames in the menu.
   During a race they wait so that nothing stutters; downloading can go on all the time. */
const todo = []; let typed = false; // typed = the font is loaded, pictures with numbers are not drawn before that
const ready = () => ids.every(i => has(save.cars[i]));
function work() { if (phase !== 'menu' || !R) return; const t = performance.now(); while (todo.length && performance.now() - t < 10) todo.shift()(); }
function more() { let busy = FLEET.filter(id => asked[id] && !has(id)).length; for (const id of FLEET) if (busy < 3 && !asked[id]) { fetchCar(id); busy++; } }
const warm = new Set(); // cars that already have their toy version too
function unpack(id) { // a model has arrived: unpack it in pieces
  const col = CARS[id].colors.paint[0];
  todo.push(() => { geometry(id, col); garage(); }, () => hull(0, id), () => toyShape(id), () => { warm.add(id); park(id); });
}
function arrived(id) {
  unpack(id); more(); if (FLEET.every(has)) keep();
  if (ids.some(i => save.cars[i] === id)) { fleet(); garage(); $('start').textContent = eager && !ready() ? 'Loading…' : 'Start'; if (eager && ready()) race(); }
}
function keep() { // everything is downloaded: store the game in the browser, next time it starts from there and works offline too
  if (location.protocol !== 'https:' && !location.search.includes('sw')) return;
  navigator.serviceWorker?.register('sw.js').then(() => navigator.serviceWorker.ready).then(r => r.active.postMessage({keep: [...MANIFEST.files, ...FLEET.map(id => `cars/${id}.json?v=${CARS[id].v}`)]})).catch(() => {});
}
const stats = i => { const [kv, kg] = STATS[save.cars[i]]; return {kv, kg}; };
const taken = i => ids.some(j => j < i && save.cars[j] === save.cars[i] && !save.own[j]);
const paintOf = i => save.own[i] || taken(i) ? COL[i] : CARS[save.cars[i]].colors.paint[0]; // two identical cars would be confusing
// Compact model format (see pack() in models/cars.py): small numbers take one character, larger ones two to four; differences from the previous vertex are stored.
function digits(s) {
  const o = new Int32Array(s.length); let n = 0, i = 0; const d = () => { const c = s.charCodeAt(i++); return c - 32 - (c > 34) - (c > 92); };
  while (i < s.length) { const a = d(); if (a < 76) o[n++] = a; else if (a < 92) o[n++] = 76 + (a - 76) * 93 + d(); else { const b = d(), c = d(); o[n++] = 1564 + (b * 93 + c) * 93 + d(); } }
  return o.subarray(0, n);
}
function steps(s, w) { const q = digits(s), n = q.length / w, o = new Int32Array(q.length); for (let c = 0, k = 0; c < w; c++) for (let i = 0, v = 0; i < n; i++, k++) o[i * w + c] = v += q[k] & 1 ? -(q[k] + 1) / 2 : q[k] / 2; return o; }
function faces(s) { const q = digits(s); let top = 0; for (let i = 0; i < q.length; i++) if (!(q[i] = top - q[i], q[i] < top)) top++; return q; }
const raw = {}, built = {}; let SURF;
function surfaces() {
  // A simple "studio" reflected in the paint and chrome.
  const s = new THREE.Scene(), add = (c, x, y, z, a, b, d) => { const e = new THREE.Mesh(new THREE.BoxGeometry(a, b, d), new THREE.MeshBasicMaterial({color: c})); e.position.set(x, y, z); s.add(e); };
  s.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.MeshBasicMaterial({side: THREE.BackSide, map: tex(16, 256, (c, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#ffffff'); g.addColorStop(.42, '#cfe2f2'); g.addColorStop(.5, '#7b8a99'); g.addColorStop(.56, '#4a5a6c'); g.addColorStop(1, '#2f4558'); c.fillStyle = g; c.fillRect(0, 0, w, h); })})));
  const hot = new THREE.Color(4, 4, 3.8); add(hot, 0, 30, -18, 40, 1, 7); add(hot, 0, 30, 12, 40, 1, 5); add(new THREE.Color(2.4, 2.6, 3), -34, 12, 0, 1, 14, 26); add(new THREE.Color(.05, .06, .08), 30, 4, 10, 2, 12, 16);
  const p = new THREE.PMREMGenerator(R), env = p.fromScene(s, .015).texture;
  // The rails mirror a darker room with windows and lamps, which gives the shiny metal its sharp moving highlights.
  const s2 = new THREE.Scene(), pane = (yaw, el, w, h, f) => { const e = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({color: new THREE.Color(f, f, f * .96), side: THREE.DoubleSide})); e.position.setFromSphericalCoords(40, Math.PI / 2 - el, yaw); e.lookAt(0, 0, 0); s2.add(e); };
  s2.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.MeshBasicMaterial({side: THREE.BackSide, map: tex(16, 256, (c, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#8d99a6'); g.addColorStop(.3, '#6d7986'); g.addColorStop(.46, '#a9b5c0'); g.addColorStop(.5, '#59636e'); g.addColorStop(1, '#20262d'); c.fillStyle = g; c.fillRect(0, 0, w, h); })})));
  for (let i = 0; i < 8; i++) { pane(i * Math.PI / 4, .3, 9, 7, 5); pane(i * Math.PI / 4 + .4, .72, 12, 5, 6); } pane(0, Math.PI / 2 - .01, 16, 16, 5);
  const shine = p.fromScene(s2, .004).texture;
  // The rails of the track are polished too, but round: the sky gets evenly brighter upwards, which gives each of them one soft highlight along the middle; the sides stay light enough to stand out sharply from the black road.
  const s4 = new THREE.Scene(); s4.add(new THREE.Mesh(new THREE.SphereGeometry(50, 48, 32), new THREE.ShaderMaterial({side: THREE.BackSide, vertexShader: 'varying vec3 way; void main() { way = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'varying vec3 way; void main() { vec3 w = normalize(way); float a = atan(w.z, w.x), y = max(w.y, 0.); gl_FragColor = vec4(vec3(.4, .42, .46) + vec3(.62, .66, .7) * pow(y, 1.15) * (1. + .3 * sin(a * 3.) * (1. - y)), 1.); }'})));
  const band = p.fromScene(s4, .01).texture;
  // Plastic outdoors mirrors the sky, the horizon and the lawn, and softly the sun: by day a low golden one, at night the high moon.
  const open = (way, hot, stops) => { const o = new THREE.Scene(), spot = new THREE.Mesh(new THREE.SphereGeometry(7, 16, 12), new THREE.MeshBasicMaterial({color: new THREE.Color(...hot)})); spot.position.copy(way).setLength(40);
    o.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.MeshBasicMaterial({side: THREE.BackSide, map: tex(16, 256, (c, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); stops.forEach((e, i) => g.addColorStop([0, .3, .49, .52, 1][i], e)); c.fillStyle = g; c.fillRect(0, 0, w, h); })})), spot); return p.fromScene(o, .01).texture; };
  const sky = open(MOON, [9, 8.4, 7], ['#4f96dc', '#9cc8ee', '#eaf4fb', '#8ba377', '#4a6a3a']), gold = open(LOW_SUN, [11, 7.6, 4], ['#5f8fc6', '#a9c3dc', '#ffe3bd', '#8f9a62', '#46602f']); p.dispose();
  // One material for the whole car: each vertex carries the roughness, metalness and reflection strength (negative reflection = it glows).
  const one = new THREE.MeshStandardMaterial({vertexColors: true, envMap: env, side: THREE.DoubleSide, shadowSide: THREE.BackSide}); // double-sided: body panels and wheel discs are thin surfaces
  one.onBeforeCompile = q => {
    q.uniforms.coat = COAT;
    q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 surf; varying vec3 vSurf;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = surf;');
    q.fragmentShader = q.fragmentShader.replace('#include <common>', '#include <common>\nuniform float coat; varying vec3 vSurf; vec3 srf; float paint;').replace('#include <color_fragment>', 'srf = vSurf; paint = coat * (1. - smoothstep(.02, .05, abs(srf.x - .24)));\n#include <color_fragment>').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = srf.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = srf.y;')
      .replace('#include <envmap_physical_pars_fragment>', THREE.ShaderChunk.envmap_physical_pars_fragment.replaceAll('* envMapIntensity;', '* envMapIntensity * max(srf.z, 0.);'))
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        // Clear lacquer over the paint: one sharp reflection of the surroundings and of the sun. The full lacquer of three.js is computed for every light and slowed the game down.
        if (paint > .01) {
          float facing = max(dot(geometryNormal, geometryViewDir), 0.), gloss = paint * (.04 + .96 * pow(1. - facing, 5.)); vec3 glow = getIBLRadiance(geometryViewDir, geometryNormal, .05);
          #if NUM_DIR_LIGHTS > 0
            float hot = pow(max(dot(geometryNormal, normalize(directionalLights[0].direction + geometryViewDir)), 0.), 700.); glow += directionalLights[0].color * hot * 30. * smoothstep(.02, .08, max(reflectedLight.directDiffuse.r, max(reflectedLight.directDiffuse.g, reflectedLight.directDiffuse.b)));
          #endif
          reflectedLight.directDiffuse *= 1. - gloss; reflectedLight.indirectDiffuse *= 1. - gloss; reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, glow, gloss);
        }`)
      .replace('#include <emissivemap_fragment>', 'if (srf.z < 0.) { totalEmissiveRadiance = vColor.rgb; diffuseColor.rgb = vec3(0.); }');
  };
  const shell = one.clone(); shell.side = THREE.FrontSide; shell.onBeforeCompile = one.onBeforeCompile;
  SURF = {one, shell, s: new THREE.MeshStandardMaterial({vertexColors: true, envMap: env, roughness: .04, transparent: true, opacity: .32, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.5}), env, shine, band, sky, gold};
}
// The body of each car has its own copy of the material, it only knows where the rear axle is (see chassis.js).
const tubs = {};
const tub = id => tubs[id] ??= [SURF.one, SURF.shell].map(m => { const e = m.clone(), base = {value: -Math.min(...CARS[id].wheels.map(w => w[1]))}; e.envMapIntensity = m.envMapIntensity; e.customProgramCacheKey = () => 'underside'; e.onBeforeCompile = q => { m.onBeforeCompile(q); underside(q, base); }; return e; });
const SHINE = {l: [.24, 0, .75], m: [.85, 0, .5], k: [.17, 1, 1.25], g: [.06, 0, 1.1], e: [1, 0, -1]};
// Places of the decals on the shared sheet: [x, y, width, height]
const SHEET = {roundel: [0, 0, 256, 256], num: [256, 0, 256, 220]}, SW = 512, SH = 256; // the cars carry only start numbers, no lettering; other decals of the model are left out
function geometry(id, col) { // at most four meshes for each node (body, wheels): thin panels, closed parts, glass, decals
  const key = id + col; if (built[key]) return built[key];
  const A = CARS[id], src = raw[id] ??= GARAGE[id].map(q => ({n: q.n, m: q.m, c: q.c, p: steps(q.p, 3), k: steps(q.k, 3), i: faces(q.i), u: q.u && steps(q.u, 2)})), out = {}, c = new THREE.Color();
  for (const q of src) { if (q.m.startsWith('decal') && !SHEET[q.m.slice(6)]) continue; const cls = q.m.startsWith('decal') ? 'decal' : A.colors[q.m][1] === 's' ? 's' : q.m === 'tail' ? 'tail' : q.c ? 'shell' : 'one'; /* shell = closed parts, drawn from the outside only */ ((out[q.n] ??= {})[cls] ??= []).push(q); }
  for (const n in out) for (const cls in out[n]) {
    const l = out[n][cls], N = l.reduce((a, q) => a + q.p.length, 0), P = new Float32Array(N), K = new Float32Array(N), C = new Float32Array(N), Q = new Float32Array(N), I = [], U = cls === 'decal' && new Float32Array(N / 3 * 2); let o = 0;
    for (const q of l) {
      const v = q.p.length, sh = U ? null : SHINE[A.colors[q.m][1]] || [0, 0, 0], at = U && SHEET[q.m.slice(6)]; c.set(q.m === 'paint' ? col : (A.colors[q.m] || ['#fff'])[0]); const rgb = [c.r, c.g, c.b];
      for (let i = 0; i < v; i++) { P[o + i] = q.p[i] / 300; K[o + i] = q.k[i] / 127; C[o + i] = rgb[i % 3]; if (sh) Q[o + i] = sh[i % 3]; }
      if (U) for (let i = 0; i < v / 3; i++) { U[o / 3 * 2 + i * 2] = (at[0] + q.u[i * 2] / 65535 * at[2]) / SW; U[o / 3 * 2 + i * 2 + 1] = 1 - (at[1] + (1 - q.u[i * 2 + 1] / 65535) * at[3]) / SH; }
      for (const i of q.i) I.push(i + o / 3); o += v;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(K, 3)); if (U) g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); else { g.setAttribute('color', new THREE.BufferAttribute(C, 3)); if (cls === 'one' || cls === 'shell') g.setAttribute('surf', new THREE.BufferAttribute(Q, 3)); } g.setIndex(I); out[n][cls] = g;
  }
  if (!out.body.tail) out.body.tail = new THREE.BoxGeometry(.5, 1.2, 1.7).translate(...REAR[id] || [-38, 4.4, 0]);
  return built[key] = out;
}
// Brake lights: lit when the throttle is released, otherwise just dark red. Each car has its own material.
const STOP = ['#5e0a12', '#ff3a30'].map(c => new THREE.Color(c));
function halo(g) { // glow behind the lights: one quad for each, facing back and slightly up so that it can be seen from above too
  if (g.userData.halo) return g.userData.halo;
  const a = g.attributes.position, l = [], P = [], U = [];
  for (let i = 0; i < g.index.count; i += 3) { const b = new THREE.Box3(); for (let k = 0; k < 3; k++) b.expandByPoint(V(0, 0, 0).fromBufferAttribute(a, g.index.getX(i + k))); l.push(b); }
  const box = []; for (const b of l.sort((p, q) => p.min.z - q.min.z)) { const o = box.at(-1); if (o && b.min.z <= o.max.z + .05) o.union(b); else box.push(b); } // the triangles of one light overlap in width
  for (const b of box) {
    const c = b.getCenter(V(0, 0, 0)), s = b.getSize(V(0, 0, 0)), r = 2.6 + .8 * Math.max(s.y, s.z), at = (y, z) => [b.min.x - .25 + y * r * .45, c.y + y * r * .9, c.z + z * r];
    for (const [y, z] of [[-1, -1], [-1, 1], [1, 1], [-1, -1], [1, 1], [1, -1]]) { P.push(...at(y, z)); U.push(z / 2 + .5, y / 2 + .5); }
  }
  const tail = Math.min(...box.map(b => b.min.x)), w = Math.max(...box.map(b => b.max.z)) + 6; for (const [x, z] of [[-1, -1], [-1, 1], [1, 1], [-1, -1], [1, 1], [1, -1]]) { P.push(tail - 8 + x * 14, 1.3, z * w); U.push(z / 2 + .5, x / 2 + .5); } // reflection on the track behind the car, only for the view of the whole track
  const e = new THREE.BufferGeometry(); e.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); e.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); return g.userData.halo = e;
}
function brakes(m, c, dt) {
  const on = !c.off && (phase === 'count' ? !held[c.i].size : c.u < .5 && !(c.done && c.v < 4)); // at the start the car stands on its brakes
  m.stop.k += (on - m.stop.k) * Math.min(1, dt * 25); m.stop.lens.color.lerpColors(...STOP, m.stop.k); m.stop.glow.opacity = m.stop.k * (shared() ? 1 : save.comic ? .5 : night ? 1 : .85); m.stop.aura.setDrawRange(0, m.stop.aura.attributes.position.count - (shared() ? 0 : 6)); m.stop.glow.visible = m.stop.k > .02;
}
let stick = {};
function stickers(id) { // decals are drawn in the game so that they are sharp
  const x = CARS[id].txt, F = '"Barlow Condensed","Arial Narrow",sans-serif';
  const text = (c, t, w, h, col, f = .8, y = .54) => { c.fillStyle = col; c.font = `italic 800 ${h * f}px ${F}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t, w / 2, h * y, w * .93); };
  const draw = {
    roundel: [256, 256, (c, w) => { c.fillStyle = '#1b1f26'; c.beginPath(); c.arc(w / 2, w / 2, w / 2 - 4, 0, 7); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(w / 2, w / 2, w / 2 - 10, 0, 7); c.fill(); text(c, x.num, w * .96, w, x.numink || '#14171c', .68, .53); }],
    num: [256, 220, (c, w, h) => { text(c, x.num, w, h, x.ink, 1, .54); }],
  };
  return stick[id] ??= new THREE.MeshStandardMaterial({map: tex(SW, SH, c => { for (const k in SHEET) { const [px, py] = SHEET[k], [w, h, f] = draw[k]; c.save(); c.translate(px, py); c.beginPath(); c.rect(0, 0, w, h); c.clip(); f(c, w, h); c.restore(); } }), alphaTest: .45, roughness: .45, envMap: SURF.env, envMapIntensity: .4, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2});
}
// The guide under the nose: a pin, a holder, a flat blade sitting in the slot and two copper braids that pick up current from the rails.
let pin;
function guide() {
  if (pin) return pin;
  const P = [], K = [], C = [], Q = [], c = new THREE.Color(), add = (g, col, sh) => { g = g.index ? g.toNonIndexed() : g; g.computeVertexNormals(); c.set(col); P.push(...g.attributes.position.array); K.push(...g.attributes.normal.array); for (let i = 0; i < g.attributes.position.count; i++) { C.push(c.r, c.g, c.b); Q.push(...SHINE[sh]); } };
  const blade = new THREE.Shape([[-7, 1], [-6.4, -2.4], [-5, -3.3], [4.2, -3.3], [6, -2], [6.8, 1]].map(q => new THREE.Vector2(...q)));
  add(new THREE.ExtrudeGeometry(blade, {depth: 1.5, bevelEnabled: true, bevelSize: .25, bevelThickness: .25, bevelSegments: 1}).translate(0, 0, -.75), '#2b3038', 'l');
  add(new THREE.BoxGeometry(9, .8, 11).translate(1.2, 1.45, 0), '#2b3038', 'l'); add(new THREE.CylinderGeometry(1.8, 2.3, 2, 18).translate(0, 2.7, 0), '#9aa3ad', 'k');
  for (const z of [-4.2, 4.2]) { const b = new THREE.BoxGeometry(12, .35, 2.3, 12, 1, 1).translate(-3, 0, z), a = b.attributes.position; for (let i = 0; i < a.count; i++) { const t = (3 - a.getX(i)) / 12; a.setY(i, a.getY(i) + 1.25 - .45 * Math.sin(Math.min(1, t * 1.6) * Math.PI / 2) + Math.max(0, t - .8) * 2); } add(b, '#e08a45', 'k'); }
  pin = new THREE.BufferGeometry(); for (const [n, a] of [['position', P], ['normal', K], ['color', C], ['surf', Q]]) pin.setAttribute(n, new THREE.Float32BufferAttribute(a, 3)); return pin;
}
function body(id, col) { // group: the body and four wheels
  const A = CARS[id], G = geometry(id, col), g = new THREE.Group(), wheels = [];
  const fill = (to, set, low) => { for (const cls in set) { const e = new THREE.Mesh(set[cls], cls === 'decal' ? stickers(id) : low && cls === 'one' ? tub(id)[0] : low && cls === 'shell' ? tub(id)[1] : SURF[cls]); e.receiveShadow = cls !== 's'; to.add(e); } };
  const {tail, ...rest} = G.body; fill(g, rest, true);
  skin.flare ??= tex(128, 128, (c, w) => { const f = c.createRadialGradient(64, 64, 0, 64, 64, 64); for (const [p, q] of [[0, '#ff7a66e0'], [.22, '#ff3a30b0'], [.5, '#ff182450'], [1, '#ff102000']]) f.addColorStop(p, q); c.fillStyle = f; c.fillRect(0, 0, w, w); });
  const stop = {k: 0, aura: halo(tail), lens: new THREE.MeshBasicMaterial({color: STOP[0]}), glow: new THREE.MeshBasicMaterial({map: skin.flare, transparent: true, opacity: 0, visible: false, depthWrite: false, side: THREE.DoubleSide})}; g.add(new THREE.Mesh(tail, stop.lens), new THREE.Mesh(stop.aura, stop.glow));
  for (const [n, x, y, z] of A.wheels) { const w = new THREE.Group(), h = new THREE.Group(); w.position.set(x, y, z); w.rotation.order = 'YXZ'; if (z > 0) h.rotation.y = Math.PI; fill(h, G[n]); w.add(h); g.add(w); wheels.push({w, r: y, front: x > -12}); }
  const w = new THREE.Mesh(guide(), SURF.one); w.receiveShadow = true; g.add(w); wheels.push({w, r: Infinity, front: true}); // it turns with the slot but does not spin
  return {g, wheels, stop, fine: g.children.filter(e => e.material !== stop.lens && e.material !== stop.glow)}; // fine = everything that the simple shape can replace
}
function headlight(beam = [8, 14]) { const e = new THREE.SpotLight(0xfff0c0, 11, 380, .46, .7, 0); e.position.set(...beam, 0); e.castShadow = true; e.shadow.autoUpdate = false; e.shadow.mapSize.set(512, 512); e.shadow.camera.near = 10; e.shadow.radius = 0; e.shadow.bias = -.003; e.shadow.normalBias = 1; /* light does not pass through the track */ e.target.position.set(150, -6, 0); return e; }
function model(i) {
  const g = new THREE.Group(), b = new THREE.Group(), id = save.cars[i], car = body(id, paintOf(i)); b.add(car.g);
  const lamp = headlight(CARS[id].beam); b.add(lamp, lamp.target);
  const mark = new THREE.Mesh(new THREE.ConeGeometry(7, 13, 4).rotateX(Math.PI), new THREE.MeshBasicMaterial({color: COL[i]})); mark.position.set(-17, TALL.includes(id) ? 42 : 34, 0); b.add(mark);
  // The simplified car: it casts the shadow and stands in for the real one in the distant views of the other players.
  const plain = paintOf(i) === CARS[id].colors.paint[0], shade = new THREE.Mesh(toyShape(id), SURF.one), far = plain && new THREE.Mesh(toyShape(id), tub(id)[0]); shade.castShadow = true; shade.visible = false; b.add(shade); if (far) { far.receiveShadow = true; far.visible = false; b.add(far); }
  g.add(b); g.traverse(e => { e.renderOrder = -1; }); g.matrixAutoUpdate = false; scene.add(g); return {g, b, lamp, mark, id, shade, far, fine: car.fine, wheels: car.wheels, stop: car.stop};
}
let spare = []; // dark headlights for cars without a model: the number of lights stays the same, so the shaders are not compiled twice
const simplify = (m, on) => { if (m?.far && m.far.visible !== on) { m.far.visible = on; for (const e of m.fine) e.visible = !on; } };
function fleet() { // a car whose model has not arrived yet is not on the track
  for (const e of spare) { scene.remove(e); e.dispose(); } spare = ids.filter(i => !has(save.cars[i])).map(() => { const e = headlight(); e.intensity = 0; e.visible = night; scene.add(e); return e; });
  carM.forEach(c => { if (c) { scene.remove(c.g); c.lamp.dispose(); } }); carM = ids.map(i => has(save.cars[i]) ? model(i) : (fetchCar(save.cars[i]), null)); ids.forEach(i => carM[i] && hull(i)); carM.forEach(c => { if (c) c.lamp.visible = night; });
}
// Picture of a car for the player panel; drawn by the same renderer.
const pics = {};
function booth(id, col) { // a studio with one car on a turntable
  const s = new THREE.Scene(), c = new THREE.PerspectiveCamera(19.5, 2.1, 5, 900), l = new THREE.DirectionalLight(0xffffff, 2.6), f = new THREE.HemisphereLight(0xffffff, 0x8899aa, 1.5), tall = TALL.includes(id) ? 9 : 6, car = body(id, col).g, spin = new THREE.Group(); s.background = new THREE.Color('#dce7f0'); l.position.set(40, 90, 60); car.position.x = 17; spin.position.x = -17; spin.add(car); s.add(l, f, spin);
  const base = new THREE.Mesh(new THREE.CircleGeometry(42, 40).rotateX(-Math.PI / 2).scale(1, 1, .55), new THREE.MeshBasicMaterial({color: 0x000000, transparent: true, opacity: .16})); base.position.set(0, .1, 0); spin.add(base);
  c.position.set(52, 46 + tall, 96); c.lookAt(-16, tall, 0); return {s, c, spin};
}
function portrait(id, col) {
  const key = id + col + save.comic; if (pics[key]) return pics[key];
  const {s, c} = booth(id, col), auto = R.shadowMap.enabled; R.setScissorTest(false); R.setPixelRatio(1); R.setSize(420, 200, false); R.setViewport(0, 0, 420, 200); R.shadowMap.enabled = false; paint(s, c, 420, 200, 1.6); const url = cv.toDataURL('image/png');
  R.shadowMap.enabled = auto; R.setPixelRatio(ratio); R.setSize(view.w, view.h, false); return pics[key] = url;
}
// The chosen cars rotate in the menu. They are drawn into a corner of the main canvas, copied from there to the panel, and then the track covers them.
const shows = [], SPIN_ON = .8;
function showcase(dt) {
  if (!R || phase !== 'menu' || calm.matches) return;
  const f = Math.min(1, view.w / 420, view.h / 200), w = Math.floor(420 * f), h = Math.floor(200 * f), k = R.getPixelRatio(); R.setScissorTest(true); R.setViewport(0, view.h - h, w, h); R.setScissor(0, view.h - h, w, h); gleam(1);
  for (const i of ids) {
    const id = save.cars[i], key = id + paintOf(i), to = $('spin' + i), mini = $('mini' + i); if (!has(id)) { for (const e of [to, mini]) e?.getContext('2d').clearRect(0, 0, e.width, e.height); continue; } if (shows[i]?.key !== key) shows[i] = {...booth(id, paintOf(i)), key, a: 0};
    const b = shows[i]; if (b.c.fov !== 22) { b.c.fov = 22; b.c.lookAt(-17, 2, 0); b.c.updateProjectionMatrix(); } b.a += dt * SPIN_ON; // a slightly wider shot so that the car fits from all sides
    b.spin.rotation.y = b.a; paint(b.s, b.c, w, h, 1.6);
    for (const e of [to, mini]) if (e?.offsetParent) e.getContext('2d').drawImage(cv, 0, 0, w * k, h * k, 0, 0, e.width, e.height);
  }
  gleam(night ? .4 : 1);
}
const gleam = q => { for (const [m, v] of [[SURF.one, 1], [SURF.shell, 1], [SURF.s, 1.5], ...Object.values(tubs).flat().map(m => [m, 1])]) m.envMapIntensity = v * q; };
const asks = new Map();
function show(img, id, col, first) { // a picture from the cache, or a job for later
  if (!typed) return; const key = id + col + save.comic; img.style.visibility = has(id) ? '' : 'hidden'; if (!has(id) || img.key === key) return; img.key = key; if (pics[key]) { img.src = pics[key]; return; }
  if (asks.has(key)) { asks.get(key).push(img); return; } asks.set(key, [img]);
  todo[first ? 'unshift' : 'push'](() => { const l = asks.get(key).filter(e => e.key === key && e.isConnected); asks.delete(key); if (l.length) { const url = portrait(id, col); for (const e of l) e.src = url; } });
}
function garage() { // panels: picture, name and colour of the car
  if (!R) return;
  for (const i of ids) { show($('pic' + i), save.cars[i], paintOf(i), true); $('kv' + i).style.transform = `scaleX(${(STATS[save.cars[i]][0] - .9) / .18})`; $('kg' + i).style.transform = `scaleX(${(STATS[save.cars[i]][1] - .955) / .09})`;
    for (const id of FLEET) { const b = $('t' + i + id); if (b) { b.setAttribute('aria-pressed', id === save.cars[i]); show(b.firstChild, id, CARS[id].colors.paint[0]); if (id === save.cars[i]) { let e = $('mini' + i); if (!e) { e = document.createElement('canvas'); e.id = 'mini' + i; e.className = 'spin'; e.width = 210; e.height = 100; } if (e.parentNode !== b) b.append(e); } } }
     $('pic' + i).alt = $('car' + i).textContent = CARS[save.cars[i]].title; const o = $('own' + i), forced = !save.own[i] && taken(i); o.style.setProperty('--p', paintOf(i)); o.setAttribute('aria-pressed', save.own[i] || forced); o.title = forced ? 'Someone already has this car, so it runs in the player’s colour' : save.own[i] ? 'Restore original colour' : 'Paint in player’s colour'; }
}
function pick(i, d) { save.cars[i] = typeof d === 'string' ? d : FLEET[(FLEET.indexOf(save.cars[i]) + d + FLEET.length) % FLEET.length]; store(); if (cars[i]) Object.assign(cars[i], stats(i)); eager = false; $('start').textContent = 'Start'; fleet(); garage(); }
const isNight = () => { const th = document.documentElement.dataset.theme; return th ? th === 'dark' : matchMedia('(prefers-color-scheme:dark)').matches; };
function light() {
  skyTxt();
  if (!R) return;
  night = isNight();
  // The golden hour: warm light against a bluish shade. The sun is low, so the ground gets less than half of it; the comic needs a clearer difference between light and shade.
  hemi.intensity = night ? .95 : save.comic ? 1.75 : 1.02; hemi.color.set(night ? 0x8fb0ff : 0xd6e2ff); hemi.groundColor.set(night ? 0x20283c : 0xc9a882);
  sun.intensity = night ? 1.1 : save.comic ? 5.2 : 4.6; sun.color.set(night ? 0xa9c2ff : 0xffcf8c); big.floor.color.set(night ? 0x97a1b9 : 0xdce3ed).multiplyScalar(night ? 1 : 1.3); big.net.ink.value.set(night ? 0xb4bed6 : 0xc6d2e0);
  scene.background.set(night ? 0x2f4268 : 0xffe6c4); big.top.value.set(night ? 0x0b1326 : 0x4a8fd0); big.glow.value.set(night ? 0x000000 : 0xffdc9a);
  for (const e of big.lawn) { e.userData.own ??= e.material.color.clone(); e.material.color.copy(e.userData.own); if (!night) { const c = e.material.color; c.r *= save.comic ? 1.35 : 1.4; c.g *= save.comic ? 1.15 : 1.08; c.b *= .8; } } // low sun shines through the blades, the lawn turns yellowish
  if (world) aimSun();
  smoke.material.uniforms.lit.value.set(night ? 0x9fb0d2 : 0xfff3e0); smoke.material.uniforms.dim.value.set(night ? 0x4c5a7c : 0xb0b4c0);
  carM.forEach(c => { if (c) c.lamp.visible = night; }); for (const e of spare) e.visible = night;
  for (const m of Object.values(skin)) if (m.userData?.env) { m.envMapIntensity = m.userData.env * (night ? m.userData.night || .4 : 1); if (m.envMap === SURF.sky || m.envMap === SURF.gold) m.envMap = night ? SURF.sky : SURF.gold; }
  if (SURF) gleam(night ? .4 : 1);
}
