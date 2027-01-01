/* ---------- Realistic look ----------
   Without the comic drawing the scene goes off screen in full light range and is developed like a photograph: corners and places
   under things get darker, the distance is slightly out of focus and highlights roll off softly instead of being cut to white. */
let lab, rich = !PHONE, focus = [300, 1500, 0]; // rich = with corner shades and focus; focus = [sharp up to, fully blurred from, size of the blur as a part of the picture height]
const REACH = 20; // how far from a corner the shade reaches
const COAT = {value: 0}; // clear lacquer on the cars, 0 in the comic
const smoothness = () => ratio >= 1.25 || save.num > 2 ? 2 : 4; // samples for smoothing the edges; on fine displays two are enough
function film(s, cam, w, h, rush) {
  const k = R.getPixelRatio(), W1 = Math.max(1, Math.round(w * k)), H1 = Math.max(1, Math.round(h * k));
  if (!lab) {
    const to = new THREE.WebGLRenderTarget(W1, H1, {samples: smoothness(), type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(W1, H1, THREE.UnsignedIntType)}), dim = new THREE.WebGLRenderTarget(1, 1, {type: THREE.HalfFloatType, format: THREE.RGFormat, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter});
    const dim2 = dim.clone(), half2 = {value: new THREE.Vector2()}, both = {deep: {value: to.depthTexture}, px: {value: new THREE.Vector2()}, lens: {value: new THREE.Vector2()}, eye: {value: new THREE.Vector2()}};
    const head = 'uniform sampler2D deep; uniform vec2 px, lens, eye; varying vec2 at; float dist(vec2 p) { return 1. / mix(lens.x, lens.y, texture2D(deep, p).x); }\n', vertexShader = 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0., 1.); }', plan = {depthTest: false, depthWrite: false, vertexShader};
    // Shade: how much of the space above each point is taken by its surroundings. Half resolution; the pattern of 4 × 4 directions is averaged out in the last step.
    const shade = new THREE.ShaderMaterial({...plan, uniforms: both, fragmentShader: head + `
      vec3 spot(vec2 p) { p = (floor(p / px + .25) + .5) * px; float z = dist(p); // the exact centre of a pixel, otherwise flat walls would come out striped
        return vec3((p * 2. - 1.) * eye * z, -z); }
      void main() {
        vec3 p = spot(at); float z = -p.z, size = ${REACH.toFixed(1)} / (z * eye.y * 2.); gl_FragColor = vec4(1., z, 0., 1.); if (size < .003) return;
        vec3 a = p - spot(at - vec2(px.x, 0.)), b = spot(at + vec2(px.x, 0.)) - p, c = p - spot(at - vec2(0., px.y)), d = spot(at + vec2(0., px.y)) - p;
        vec3 n = normalize(cross(abs(a.z) < abs(b.z) ? a : b, abs(c.z) < abs(d.z) ? c : d)); size = min(size, .16);
        vec2 g = mod(floor(gl_FragCoord.xy), 4.); float turn = (mod(g.x + g.y * 2., 4.) * 4. + g.y + .5) / 16., sum = 0.;
        for (int i = 0; i < 12; i++) {
          float r = (float(i) + .3 + .7 * turn) / 12., f = float(i) * 2.39996 + turn * 6.28318; vec3 q = spot(at + vec2(cos(f) * eye.y / eye.x, sin(f)) * size * r * r) - p;
          float l = length(q) + .001, near = max(0., 1. - l / ${REACH.toFixed(1)}); sum += near * max(0., dot(q, n) / l - .1 - z * .00006);
        }
        gl_FragColor.x = max(0., 1. - sum / 12. * 2.6);
      }`});
    // The pattern is averaged in half resolution too; only points at a similar distance are mixed.
    const mild = new THREE.ShaderMaterial({...plan, uniforms: {dim: {value: dim.texture}, half2}, fragmentShader: `uniform sampler2D dim; uniform vec2 half2; varying vec2 at;
      void main() { float z = texture2D(dim, at).y, ao = 0., n = 0.; for (int y = -1; y < 3; y++) for (int x = -1; x < 3; x++) { vec2 e = texture2D(dim, at + vec2(x, y) * half2).xy; float w = max(.0001, 1. - smoothstep(1., 2., abs(e.y - z) / (z * .03 + 1.))); ao += e.x * w; n += w; } gl_FragColor = vec4(ao / n, z, 0., 1.); }`});
    const last = new THREE.ShaderMaterial({...plan, uniforms: {...both, pic: {value: to.texture}, dim: {value: dim2.texture}, half2, focus: {value: new THREE.Vector3()}, rush: {value: 0}, rich: {value: true}, tall: {value: 1}}, fragmentShader: head + `
      uniform sampler2D pic, dim; uniform vec2 half2; uniform vec3 focus; uniform bool rich; uniform float tall, rush;
      float soft(float z) { return smoothstep(focus.x, focus.y, z) * focus.z * tall; } // radius of the blur in pixels
      void main() {
        vec3 c = min(texture2D(pic, at).rgb, 8.); float noise = fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(.06711, .00584))));
        // Instead of the speed lines of the comic the edges are blurred towards the vanishing point; the player's own car at the bottom centre stays sharp.
        vec2 way = at - vec2(.5, .56); float fast = rush > .02 ? rush * .2 * smoothstep(.34, 1.05, length(way * vec2(2., way.y < 0. ? 1.1 : 1.7))) : 0.;
        if (fast > .002) { vec3 sum = vec3(0.); for (int i = 0; i < 12; i++) sum += min(texture2D(pic, at - way * fast * (float(i) + noise) / 12.).rgb, 4.); c = sum / 12.; }
        if (rich) {
          float z = dist(at), b = fast > .002 ? 0. : soft(z);
          if (b > .5) { // only what is itself out of focus spreads, so nothing sharp leaves a halo
            vec3 sum = c; float n = 1.;
            for (int i = 0; i < 12; i++) { float r = sqrt((float(i) + .5) / 12.) * b, f = float(i) * 2.39996 + noise * 6.28318; vec2 p = at + vec2(cos(f), sin(f)) * r * px; float w = clamp(soft(dist(p)) - r + 1., 0., 1.); sum += min(texture2D(pic, p).rgb, 4.) * w; n += w; }
            c = sum / n;
          }
          float ao = 0., n = 0.; vec2 q = floor(at / half2 - .5);
          vec2 f = at / half2 - .5 - q; for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) { vec2 e = texture2D(dim, (q + vec2(x, y) + .5) * half2).xy; float w = max(.0001, 1. - smoothstep(1., 2., abs(e.y - z) / (z * .03 + 1.))) * (.05 + (x == 0 ? 1. - f.x : f.x) * (y == 0 ? 1. - f.y : f.y)); ao += e.x * w; n += w; }
          c *= mix(1., ao / n, 1. - smoothstep(1.2, 3., max(c.r, max(c.g, c.b)))); // what shines by itself stays bright
        }
        // Up to a certain brightness the colours stay as they are, above it they approach white slowly; the hue is kept, so rich colours do not fade.
        float top = max(c.r, max(c.g, c.b)), knee = .55; if (top > knee) { float t = 1. - (1. - knee) * (1. - knee) / (top + 1. - 2. * knee); c = mix(c * t / top, vec3(t), 1. - 1. / (.12 * (top - t) + 1.)); }
        c = mix(c * 12.92, 1.055 * pow(max(c, 0.), vec3(1. / 2.4)) - .055, step(.0031308, c)); c = mix(c, c * c * (3. - 2. * c), .22);
        vec2 e = at - .5; c *= 1. - .1 * smoothstep(.2, .75, dot(e, e) * 1.6);
        gl_FragColor = vec4(c + (noise - .5) / 255., 1.);
      }`});
    const e = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), last), page = new THREE.Scene(); e.frustumCulled = false; page.add(e); lab = {to, dim, dim2, mild, both, shade, last, e, page, eye: new THREE.Camera()};
  }
  const {to, dim, dim2, mild, both, shade, last, e, page, eye} = lab, u = last.uniforms, tan = Math.tan(cam.fov * Math.PI / 360), W2 = Math.ceil(W1 / 2), H2 = Math.ceil(H1 / 2);
  if (to.width !== W1 || to.height !== H1) to.setSize(W1, H1); if (rich && (dim.width !== W2 || dim.height !== H2)) { dim.setSize(W2, H2); dim2.setSize(W2, H2); }
  both.px.value.set(1 / W1, 1 / H1); both.lens.value.set(1 / cam.near, 1 / cam.far); both.eye.value.set(tan * cam.aspect, tan); u.half2.value.set(1 / W2, 1 / H2); u.focus.value.set(...focus); u.rich.value = rich; u.rush.value = rush; u.tall.value = H1;
  if (to.samples !== smoothness()) { to.samples = smoothness(); to.dispose(); }
  R.setRenderTarget(to); R.render(s, cam);
  if (rich) { e.material = shade; R.setRenderTarget(dim); R.render(page, eye); e.material = mild; R.setRenderTarget(dim2); R.render(page, eye); }
  e.material = last; R.setRenderTarget(null); R.render(page, eye);
}
// The car pictures in the normal look: only smoothed edges, nothing is added.
let negative;
function proof(s, cam, w, h) {
  const k = R.getPixelRatio(), W1 = Math.max(1, Math.round(w * k)), H1 = Math.max(1, Math.round(h * k));
  if (!negative) { const to = new THREE.WebGLRenderTarget(W1, H1, {samples: 4, type: THREE.HalfFloatType}), e = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({depthTest: false, depthWrite: false, uniforms: {pic: {value: to.texture}}, vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'uniform sampler2D pic; varying vec2 at; void main() { gl_FragColor = vec4(min(texture2D(pic, at).rgb, 1.), 1.);\n#include <colorspace_fragment>\n}'})), page = new THREE.Scene(); e.frustumCulled = false; page.add(e); negative = {to, page, eye: new THREE.Camera()}; }
  if (negative.to.width !== W1 || negative.to.height !== H1) negative.to.setSize(W1, H1); R.setRenderTarget(negative.to); R.render(s, cam); R.setRenderTarget(null); R.render(negative.page, negative.eye);
}
// Soft shadows of the sun: sharp where a thing touches the ground, wider the farther it is from it. shadowRadius > 8 turns them on and says how fast they widen.
function softShadows() {
  // The points of the pattern are written into the shader as numbers, computing them for every pixel was the slowest part of the picture.
  const dots = (n, line, a = 0, b = n) => [...Array(n).keys()].slice(a, b).map(i => { const f = i * 2.39996, d = Math.sqrt((i + .5) / n); return line(`spin * vec2( ${(Math.cos(f) * d).toFixed(5)}, ${(Math.sin(f) * d).toFixed(5)} )`); }).join('\n');
  const look = (a, b) => dots(8, q => `o = ${q} * wide; d = unpackRGBAToDepth( texture2D( map, p.xy + o ) ) - dot( o, tilt ); if ( d < p.z ) { sum += d; n ++; }`, a, b);
  THREE.ShaderChunk.shadowmap_pars_fragment = THREE.ShaderChunk.shadowmap_pars_fragment.replace('float getShadow(', `
    float softShadow( sampler2D map, vec2 size, float widen, vec3 p, vec2 tilt ) { // tilt = slope of the lit surface, otherwise it would shade itself
      float turn = 6.28318 * fract( 52.9829 * fract( dot( gl_FragCoord.xy, vec2( .06711, .00584 ) ) ) ), sum = 0., n = 0., lit = 0., d; vec2 o, wide = 8. / size; mat2 spin = mat2( cos( turn ), sin( turn ), - sin( turn ), cos( turn ) );
      ${look(0, 6)}
      if ( n < .5 ) return 1.;
      ${look(6, 8)}
      if ( n > 7.5 ) return 0.; // only the edge of a shadow needs the fine step
      vec2 r = clamp( ( p.z - sum / n ) * widen, 1.1, 8. ) / size;
      ${dots(12, q => `o = ${q} * r; lit += step( p.z + dot( o, tilt ), unpackRGBAToDepth( texture2D( map, p.xy + o ) ) );`)}
      return lit / 12.;
    }
    float getShadow(`)
    .replace('bool inFrustum =', `vec3 sx = dFdx( shadowCoord.xyz ), sy = dFdy( shadowCoord.xyz ); float area = sx.x * sy.y - sx.y * sy.x;
		vec2 tilt = abs( area ) > 1e-14 ? clamp( vec2( sy.y * sx.z - sx.y * sy.z, sx.x * sy.z - sy.x * sx.z ) / area, -1.5, 1.5 ) : vec2( 0. );
		bool inFrustum =`)
    .replace('if ( frustumTest ) {', 'if ( frustumTest ) {\n if ( shadowRadius > 8. ) return softShadow( shadowMap, shadowMapSize, shadowRadius, shadowCoord.xyz, tilt );\n // the comic: four samples around decide whether the place is on the edge of a shadow at all\n vec2 px4 = 1.5 / shadowMapSize; float four = texture2DCompare( shadowMap, shadowCoord.xy + px4, shadowCoord.z ) + texture2DCompare( shadowMap, shadowCoord.xy - px4, shadowCoord.z ) + texture2DCompare( shadowMap, shadowCoord.xy + vec2( px4.x, - px4.y ), shadowCoord.z ) + texture2DCompare( shadowMap, shadowCoord.xy - vec2( px4.x, - px4.y ), shadowCoord.z );\n if ( four < .5 || four > 3.5 ) return four * .25;');
}
// Each look has its own materials for some parts: twin(comic material, realistic one). A material with "only" belongs to parts drawn in one look.
const twin = (m, real) => { m.userData.twin = real; m.userData.comic = true; real.userData.twin = m; real.userData.comic = false; return real; };
function dress() {
  if (!R || !world) return; tidy(); COAT.value = save.comic ? 0 : 1;
  if (skin.clear) skin.clear.depthWrite = !save.comic; // otherwise the clear plastic would go out of focus together with what is behind it
  still = null; world.traverse(e => { const d = e.isMesh && e.material.userData; if (!d) return; if (d.twin && d.comic !== !!save.comic) e.material = d.twin; if (d.only) e.visible = d.only === (save.comic ? 'comic' : 'real'); }); sift();
}
