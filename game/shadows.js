/* ---------- Shadows of the sun ----------
   The track, its supports, the signs and the toy cars hardly ever move, so their shadow is drawn once and kept. In every frame it is only copied
   (the "cover" writes the kept depths) and the racing cars are added to it. When something falls over, the picture is made again. */
let still = null, kept = null, cover = null; // still = things that do not move, null = they have to be collected and drawn again
// By day the sun of the golden hour: low and from the side, so everything throws a long shadow. At night the moon stands high.
const LOW_SUN = new THREE.Vector3(-.84, .385, -.46).normalize(), MOON = new THREE.Vector3(-520, 1100, -330).normalize();
function aimSun() { // the picture of the shadows is fitted to the track as seen from the sun, so none of it is wasted
  const way = night ? MOON : LOW_SUN, c = sun.shadow.camera, b = new THREE.Box3().setFromObject(world), side = V(0, 1, 0).cross(way).normalize(), up = way.clone().cross(side), lim = [1e9, -1e9, 1e9, -1e9, 1e9, -1e9]; b.expandByVector(V(110, 0, 110)); b.max.y += 40;
  for (const x of [b.min.x, b.max.x]) for (const z of [b.min.z, b.max.z]) for (const y of [b.min.y, b.max.y]) { const p = V(x, y, z), ends = p.clone().addScaledVector(way, -(y + 5) / way.y); [side, up, way, way].forEach((a, i) => { const d = (i === 3 ? ends : p).dot(a), k = Math.min(i, 2) * 2; lim[k] = Math.min(lim[k], d); lim[k + 1] = Math.max(lim[k + 1], d); }); } // ends = where the shadow falls on the lawn
  const far = lim[5] + 50; sun.position.copy(way).multiplyScalar(far); Object.assign(c, {left: lim[0], right: lim[1], bottom: lim[2], top: lim[3], near: 10, far: far - lim[4] + 20}); c.updateProjectionMatrix();
  sun.shadow.bias = -.9 / (c.far - c.near); sun.shadow.radius = save.comic || PHONE ? 1 : .075 * (c.far - c.near) / (c.right - c.left) * sun.shadow.mapSize.x; still = null;
}
function keepShadows() {
  const cast = R.shadowMap.render.bind(R.shadowMap), sunny = [sun];
  kept = new THREE.WebGLRenderTarget(2048, 2048, {minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter});
  cover = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({shadowSide: THREE.DoubleSide})); cover.frustumCulled = cover.visible = false; cover.castShadow = true; scene.add(cover);
  cover.customDepthMaterial = new THREE.ShaderMaterial({uniforms: {kept: {value: kept.texture}}, vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: '#include <packing>\nuniform sampler2D kept; varying vec2 at; void main() { gl_FragColor = texture2D(kept, at); gl_FragDepth = unpackRGBAToDepth(gl_FragColor); }'});
  R.shadowMap.render = (lights, s, cam) => {
    if (s !== scene || !R.shadowMap.enabled || !R.shadowMap.needsUpdate || !lights.length) return cast(lights, s, cam);
    const racers = carM.filter(Boolean), others = lights.filter(l => l !== sun), plain = () => { for (const o of T.toys) o.g.levels.forEach((l, i) => { l.object.visible = i === 1; }); tidy(); }; // toy cars cast the shadow of their simplified shape
    if (!still) {
      still = []; world.traverse(e => { if (e.isMesh && (e.castShadow || e.userData.cast)) { e.userData.cast = true; still.push(e); } });
      plain(); for (const e of still) e.castShadow = true; for (const c of racers) c.shade.visible = false;
      const live = sun.shadow.map; sun.shadow.map = kept; cast(sunny, s, cam); sun.shadow.map = live; for (const e of still) e.castShadow = false;
    }
    cover.visible = true; for (const c of racers) c.shade.visible = true; R.shadowMap.needsUpdate = true; cast(sunny, s, cam); cover.visible = false;
    if (others.some(l => l.shadow.needsUpdate || !l.shadow.map)) { plain(); for (const e of still) e.castShadow = true; R.shadowMap.needsUpdate = true; cast(others, s, cam); for (const e of still) e.castShadow = false; }
    for (const c of racers) c.shade.visible = false; R.shadowMap.needsUpdate = false;
  };
}
