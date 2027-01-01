/* ---------- Underside of the cars ----------
   A chassis pressed from black sheet metal, after an old ITES slot car: windows with the motor and the front arm, long slots at the sides,
   steel axles with nylon hubs. It is a picture with relief on the underbody of the model, so it adds no shapes to draw. It has two layers,
   the sheet and what lies deeper in the car; the deeper one shifts with the direction of view, so it really seems to be inside.
   Coordinates: x = along the car with the front axle at 0 and the rear one at -30 (the shader stretches it to each car), y = across. */
let plates;
function pressed() {
  if (plates) return plates;
  const N = 1024, M2 = 512, k = N / 60, layer = draw => {
    const c = [0, 1, 2].map(() => { const e = document.createElement('canvas'); e.width = N; e.height = M2; const g = e.getContext('2d', {willReadFrequently: true}); g.setTransform(k, 0, 0, k, 46 * k, 15 * k); return g; });
    // One part: its outline, colour, height 0–1, metalness, roughness and whether it covers the layer below.
    const part = (path, col, h, metal, rough, cover = 1, line = 0) => { const p = new Path2D(); path(p); [col, `rgb(${h * 255},0,0)`, `rgb(${metal * 255},${rough * 255},${cover * 255})`].forEach((f, i) => { if (line) { c[i].lineWidth = line; c[i].lineCap = c[i].lineJoin = 'round'; c[i].strokeStyle = f; c[i].stroke(p); } else { c[i].fillStyle = f; c[i].fill(p, 'evenodd'); } }); };
    draw(part); return c.map(g => g.getImageData(0, 0, N, M2).data);
  };
  const box = (x0, x1, y0, y1, r = .15) => p => p.roundRect(x0, y0, x1 - x0, y1 - y0, r), both = f => { f(1); f(-1); }, span = (s, a, b) => s > 0 ? [a, b] : [-b, -a];
  const sheet = layer(part => {
    part(box(-46, 14, -15, 15), '#646567', .45, 1, .36); part(box(-38.5, 3.4, -9.3, 9.3, 2.5), '#0d0f12', .3, 0, .9, 0);
    const steel = '#2b2e36', edge = '#626874', plate = p => {
      const o = [[-24, 10.4], [-4.6, 10.4], [-4.2, 7], [-4.2, 4], [-8.9, 4], [-8.9, -4], [-4.2, -4], [-4.2, -7], [-4.6, -10.4], [-24, -10.4], [-24, -6.2], [-27.8, -5.9], [-27.8, 5.9], [-24, 6.2]]; o.forEach(([x, y], i) => i ? p.lineTo(x, y) : p.moveTo(x, y)); p.closePath();
      p.roundRect(-25.3, -4.4, 12.3, 8.8, .2); both(s => { const [a, b] = span(s, 7.4, 9.1); p.roundRect(-22.9, a, 14.7, b - a, .85); const [e, f] = span(s, 4.9, 6.9); p.roundRect(-23.4, e, 2.4, f - e, .15); });
    };
    part(plate, steel, .75, .6, .42); part(plate, edge, .72, .9, .35, 1, .14);
    both(s => { part(box(-23.8, -4.8, ...span(s, 9.75, 10.4), .1), '#3b3f49', .5, .7, .36); part(p => { p.moveTo(-23.6, 9.6 * s); p.lineTo(-4.9, 9.6 * s); }, '#7b8290', .8, .9, .3, 1, .12); }); // the sides are rolled up
    for (const x of [-11.9, -10.2]) part(p => { p.moveTo(x, -5.6); p.lineTo(x, 5.6); }, '#363a44', 1, .7, .36, 1, .75); // pressed ribs
    both(s => { part(p => { p.moveTo(-20, 5.8 * s); p.lineTo(-14, 5.8 * s); }, '#363a44', 1, .7, .36, 1, .7); for (const x of [-26, -6.6]) { part(p => { p.moveTo(x - .8, 5.3 * s); p.lineTo(x + .8, 5.1 * s); }, '#0b0c0f', .4, 0, .8, 1, .5); part(p => { p.moveTo(x - .35, 4.9 * s); p.lineTo(x + .35, 5.5 * s); }, '#8a909b', .95, 1, .4, 1, .32); } }); // twisted tabs hold the body
  });
  const deep = layer(part => {
    const cream = '#cbc9a6', bar = '#9aa1aa'; part(box(-46, 14, -15, 15), '#0c0e11', .1, 0, .9); for (let x = -37; x < 4; x += 3.4) part(p => { p.moveTo(x, -10); p.lineTo(x, 10); }, '#14171b', .16, 0, .85, 1, .5);
    both(s => part(p => { p.moveTo(-13.4, 3.4 * s); p.bezierCurveTo(-9, 8.6 * s, -6, 8.4 * s, -1, 3.2 * s); }, s > 0 ? '#1f5a40' : '#6b3a1e', .4, 0, .6, 1, .55)); // wires to the brushes
    part(box(-15.4, -12.6, -4.2, 4.2), '#5c2b1b', .6, 0, .5); both(s => part(box(-15, -13.4, ...span(s, 1.6, 2.9)), '#b98a3d', .8, 1, .35));
    part(box(-24.4, -15.4, -4.3, 4.3, .5), '#625c56', .85, .95, .5); part(box(-24.4, -15.4, -4.3, 4.3, .5), '#4d4640', .5, .8, .5, 1, .16); part(box(-23.4, -22.6, -2.6, -1.2, .1), '#0b0c0e', .3, 0, .9); part(box(-16.6, -15.9, .9, 2.4, .1), '#0b0c0e', .3, 0, .9); // the motor in its steel case
    for (const x of [-30, 0]) { both(s => part(box(x - 2.4, x + 2.4, ...span(s, 5.2, 5.6)), '#3a3e47', .7, .6, .45)); part(box(x - .6, x + .6, -11, 11), bar, .55, 1, .28); part(p => { p.moveTo(x, -11); p.lineTo(x, 11); }, '#d4d9de', .75, 1, .25, 1, .45); both(s => { part(box(x - 1.5, x + 1.5, ...span(s, 6.2, 9), .3), cream, .8, 0, .5); part(box(x - .8, x + .8, ...span(s, 4.2, 5.1)), '#b98a3d', .75, 1, .35); }); }
    part(p => { [[-8.4, 3.4], [-1.6, 3.2], [2.8, 1.8], [2.8, -1.8], [-1.6, -3.2], [-8.4, -3.4]].forEach(([x, y], i) => i ? p.lineTo(x, y) : p.moveTo(x, y)); p.closePath(); }, '#292c34', .7, .6, .42); both(s => part(p => { p.moveTo(-8, 3 * s); p.lineTo(-1.8, 2.8 * s); }, '#565c67', .9, .9, .35, 1, .22)); // the arm with the guide
  });
  const A = new Uint8Array(N * N * 4), B = new Uint8Array(N * N * 4), H = new Float32Array(N * M2), S = new Float32Array(N * M2);
  [sheet, deep].forEach(([col, high, m], n) => {
    for (let i = 0; i < H.length; i++) H[i] = high[i * 4] / 255 * 2; // height in units of the scene
    for (let r = 0; r < 2; r++) { for (let y = 0, i = 0; y < M2; y++) for (let x = 0; x < N; x++, i++) S[i] = (H[i] * 2 + H[x ? i - 1 : i] + H[x < N - 1 ? i + 1 : i]) / 4; for (let y = 0, i = 0; y < M2; y++) for (let x = 0; x < N; x++, i++) H[i] = (S[i] * 2 + S[y ? i - N : i] + S[y < M2 - 1 ? i + N : i]) / 4; } // rounded edges, sheet metal never bends sharply
    for (let y = 0, i = 0, o = n * N * M2 * 4; y < M2; y++) for (let x = 0; x < N; x++, i++, o += 4) {
      const q = i * 4, slope = d => clamp(128 - d * k * 32, 0, 255); A[o] = col[q]; A[o + 1] = col[q + 1]; A[o + 2] = col[q + 2]; A[o + 3] = m[q + 2];
      B[o] = slope(H[x < N - 1 ? i + 1 : i] - H[x ? i - 1 : i]); B[o + 1] = slope(H[y < M2 - 1 ? i + N : i] - H[y ? i - N : i]); B[o + 2] = m[q]; B[o + 3] = m[q + 1];
    }
  });
  return plates = [A, B].map((d, i) => { const t = new THREE.DataTexture(d, N, N); if (!i) t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; });
}
// Changes to the car material: whatever faces down and is low belongs to the underside. The rim stays dark silver.
function underside(q, base) {
  const [plate, relief] = pressed(); Object.assign(q.uniforms, {plate: {value: plate}, relief: {value: relief}, base});
  q.vertexShader = q.vertexShader.replace('varying vec3 vSurf;', 'varying vec3 vSurf, vBase, vEye, vAx, vAz; varying float vUp;')
    .replace('vSurf = surf;', 'vSurf = surf; vBase = position; vUp = normal.y; vEye = transpose(mat3(modelMatrix)) * (cameraPosition - (modelMatrix * vec4(position, 1.)).xyz); vAx = normalMatrix * vec3(1., 0., 0.); vAz = normalMatrix * vec3(0., 0., 1.);');
  q.fragmentShader = q.fragmentShader.replace('varying vec3 vSurf;', 'varying vec3 vSurf, vBase, vEye, vAx, vAz; varying float vUp; uniform sampler2D plate, relief; uniform float base; vec2 bump;')
    .replace('#include <color_fragment>', `#include <color_fragment>
      float edge = max(fwidth(vUp), .002), belly = step(0., vSurf.z) * step(vBase.y, 5.6) * (1. - smoothstep(-edge, edge, vUp + .5)); bump = vec2(0.);
      if (belly > 0.) {
        float x = vBase.x > 0. ? vBase.x : vBase.x > -base ? vBase.x / base * 30. : vBase.x + base - 30.; vec2 p = vec2(x + 46., vBase.z + 15.) / vec2(60., 60.), dx = dFdx(p), dy = dFdy(p); vec3 low = vec3(.125, .127, .132), how = vec3(.36, 1., 1.15);
        if (vUp < -.86 && vBase.y < 3.7 && !(abs(vBase.z) > 6.3 && min(abs(x), abs(x + 30.)) < 4.6)) { // a flat part, but not a wheel of the simplified car
          vec4 top = textureGrad(plate, p, dx, dy); float far = textureGrad(plate, p, dx * 14. + vec2(.006, 0.), dy * 14. + vec2(0., .006)).a; vec2 at = p; low = top.rgb;
          if (top.a < .99) { at = p + vEye.xz * 1.7 / min(vEye.y, -.35 * length(vEye)) / 60.; at.y = clamp(at.y, .01, .49) + .5; low = mix(textureGrad(plate, at, dx, dy).rgb * (1.15 - .75 * far), top.rgb, top.a); if (top.a > .5) at = p; }
          vec4 r = textureGrad(relief, at, dx, dy); bump = (r.xy * 255. - 128.) / 64.; how = vec3(r.w, r.z, mix(.25, 1.05, r.z));
        }
        srf = mix(vSurf, how, belly); diffuseColor.rgb = mix(diffuseColor.rgb, low, belly); bump *= belly; paint *= 1. - belly; // no lacquer down here
      }
      float thin = fwidth(vBase.z); diffuseColor.rgb *= 1. - .3 * paint * (1. - smoothstep(.04, .04 + thin, abs(vBase.z))) * (1. - smoothstep(.08, .4, thin)); // a faint seam left by the mould along the middle`)
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + vAx * bump.x + vAz * bump.y);');
}
