/* ---------- Sound ----------
   Everything is computed in the browser, there are no recordings. The engine is a loop made of single
   cylinder firings; its speed follows the revs, which come from the car speed and the current gear. */
//SND-START
let ac, out, eng = [], noise, squeal;
const MOTORS = { // number of cylinders, spacing and strength of the firings, exhaust resonance (Hz), tuning
  v8: {at: [0, .11, .25, .39, .5, .61, .75, .86], amp: [1, .7, .95, .6, 1, .75, .9, .65], res: [92, 205, 470], pitch: 1, grit: .3}, // rumbling V8
  six: {at: [0, 1 / 6, 2 / 6, 3 / 6, 4 / 6, 5 / 6], amp: [1, .9, .96, .9, 1, .88], res: [140, 330, 820], pitch: 1.14, grit: .2}, // straight six
  boxer: {at: [0, .21, .5, .72], amp: [1, .8, .95, .7], res: [84, 180, 420], pitch: 1.22, grit: .42}, // burbling boxer
  v12: {at: Array.from({length: 12}, (_, i) => i / 12), amp: [1, .92, .97, .9, 1, .93, .96, .9, 1, .92, .97, .9], res: [210, 540, 1350], pitch: 1.2, grit: .14}, // screaming V12
  four: {at: [0, .25, .5, .75], amp: [1, .9, .97, .88], res: [96, 215, 490], pitch: 1.85, grit: .24}, // high-revving straight four
  racing8: {at: Array.from({length: 8}, (_, i) => i / 8), amp: [1, .9, .97, .88, 1, .92, .95, .9], res: [150, 360, 860], pitch: 1.16, grit: .2}, // racing V8 with even firing
  twin: {at: [0, .25, .5, .75], amp: [1, .5, .95, .45], res: [88, 200, 440], pitch: 1.85, grit: .4}, // sputtering twin
};
// Voice of a car (VOICE in game/cars.js): engine, pitch by body size (smaller car = higher tone), how exposed the engine is (0 = under the bonnet, 1 = open).
const DEEP = .88; // common tuning of all engines, a smaller number = a deeper sound
const ECHO = .85; // strength of the echo in the tunnel
const loops = new Map();
const TOPS = [140, 250, 370, 500, 690]; // where each gear ends
function motorLoop(m, open) {
  const sr = 44100, cyc = sr / 20 | 0, n = cyc * 32, d = new Float32Array(n), len = sr * .05 | 0; // 32 cycles at 2400 rpm
  for (let c = 0; c < 32; c++) m.at.forEach((a, k) => {
    const p = ((c + a) * cyc + (Math.random() - .5) * cyc * .006 | 0) + n, g = m.amp[k] * (.9 + Math.random() * .2);
    for (let i = 0; i < len; i++) { const t = i / sr; d[(p + i) % n] += g * (Math.exp(-t / .011) * Math.sin(6.283 * m.res[0] * t) + .7 * Math.exp(-t / .006) * Math.sin(6.283 * m.res[1] * t) + .45 * Math.exp(-t / .003) * Math.sin(6.283 * m.res[2] * t) + m.grit * (.7 + .6 * open) * Math.exp(-t / .0035) * (Math.random() * 2 - 1)); }
  });
  if (open) for (let k = 0; k < 32 * 16; k++) { const p = k * cyc / 16 + Math.random() * 60 | 0, a = .34 * open * (.6 + Math.random() * .8); for (let i = 0; i < 160; i++) d[(p + i) % n] += a * Math.exp(-i / 38) * (Math.random() * 2 - 1); } // with an exposed engine the valves can be heard
  let mean = 0, top = 0; for (const x of d) mean += x / n; for (let i = 0; i < n; i++) { d[i] = Math.tanh((d[i] - mean) * 1.5); top = Math.max(top, Math.abs(d[i])); } for (let i = 0; i < n; i++) d[i] /= top;
  const b = ac.createBuffer(1, n, sr); b.copyToChannel(d, 0); return b;
}
function madeLoop(sec, fn) { // a loop with a crossfaded end so that it does not click
  const sr = 44100, n = sr * sec | 0, x = sr * .1 | 0, d = new Float32Array(n + x), o = new Float32Array(n); for (let i = 0; i < n + x; i++) d[i] = fn(i / sr);
  for (let i = 0; i < n; i++) o[i] = i < x ? d[i] * Math.sqrt(i / x) + d[n + i] * Math.sqrt(1 - i / x) : d[i]; const b = ac.createBuffer(1, n, sr); b.copyToChannel(o, 0); return b;
}
function rig() {
  const comp = ac.createDynamicsCompressor(), wet = ac.createGain(), room = ac.createConvolver(); out = ac.createGain();
  comp.threshold.value = -16; comp.ratio.value = 6; comp.attack.value = .004; comp.release.value = .16; out.connect(comp);
  // Soft limiter: even several impacts at once do not overload the speakers.
  const soft = ac.createWaveShaper(), trim = ac.createGain(); trim.gain.value = .5; soft.curve = Float32Array.from({length: 1025}, (_, i) => Math.tanh((i / 512 - 1) * 2) * .95); comp.connect(trim).connect(soft).connect(ac.destination);
  const ir = ac.createBuffer(2, ac.sampleRate * .5 | 0, ac.sampleRate); for (const ch of [0, 1]) { const d = ir.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 4; }
  room.buffer = ir; wet.gain.value = .14; out.connect(room).connect(wet).connect(comp); // room echo
  // Tunnel: a hollow metal tube. The echo is made of the resonances of the tube and of dense reflections that lose their high tones, so it booms and does not ring.
  const tube = ac.createConvolver(), long = ac.createBuffer(2, ac.sampleRate * 1.1 | 0, ac.sampleRate), back = ac.createGain(); for (const ch of [0, 1]) {
    const d = long.getChannelData(ch), sr = ac.sampleRate; let soft = 0;
    for (let i = 0; i < d.length; i++) { const t = i / sr, end = 1 - i / d.length; soft += (Math.random() * 2 - 1 - soft) * (.1 + .28 * Math.exp(-t / .08)); let y = soft * 2.2 * Math.exp(-t / .24); [[104, .2, .3], [209, .16, .24], [331, .1, .17], [517, .06, .1]].forEach(([f, a, k], j) => { y += a * Math.exp(-t / k) * Math.sin(6.283 * f * (1 + ch * .006) * t + j); }); d[i] = y * Math.min(1, t / .004) * end; }
  }
  tube.buffer = long; back.gain.value = ECHO; tube.connect(back).connect(soft); // past the compressor, which would push the echo down
  noise = madeLoop(2, () => Math.random() * 2 - 1);
  // Tyre squeal: two wheels slightly out of tune, their pitch and strength waver slowly, plus a bit of hiss.
  const tyre = [[960, 0, 0, 0], [1105, 0, 0, 0]], sway = (y, b) => y + (Math.random() - .5) * 4.9 * Math.sqrt(b) - y * b; let hiss = 0;
  squeal = madeLoop(3.1, () => { let s = 0; for (const w of tyre) { w[2] = sway(w[2], .0009); w[3] = sway(w[3], .002); w[1] += 6.283 * w[0] * (1 + .035 * w[2]) / 44100; const p = w[1]; s += (Math.sin(p) + .5 * Math.sin(2 * p) + .32 * Math.sin(3 * p) + .16 * Math.sin(4 * p)) * clamp(.75 + .25 * w[3], .2, 1.3); } hiss += (Math.random() * 2 - 1 - hiss) * .35; return s * .26 + hiss * .3; });
  const loop = (buf, to, rate = 1) => { const s = ac.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate; s.connect(to); s.start(0, Math.random() * buf.duration); return s; };
  const filt = (type, f, q, to, gain = 0) => { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = gain; b.connect(to); return b; };
  const vol = to => { const g = ac.createGain(); g.gain.value = 0; g.connect(to); return g; };
  eng = [0, 1, 2, 3].map(i => {
    const pan = ac.createStereoPanner(); pan.connect(out); const send = ac.createGain(); send.gain.value = 0; pan.connect(send).connect(tube);
    const g = vol(pan), low = filt('lowshelf', 150, 1, g, 6), body = filt('peaking', 320, 1, low, 4), top = filt('highshelf', 2300, 1, body), lp = filt('lowpass', 900, .9, top);
    const sg = vol(pan), sq = loop(squeal, sg, .9 + i * .08), rg = vol(pan), rf = filt('bandpass', 700, .7, rg); loop(noise, rf);
    return {pan, send, inside: false, g, lp, body, top, loop, tone: 1, open: 0, sg, sq, rg, rf, gear: 0, rpm: 1100, next: 0, cut: 0, hot: false, pop: 0, piece: 0};
  });
}
// Engine by car: under the bonnet it sounds muffled and hollow, an exposed one is sharp and the valves can be heard.
function voice(e, i, id) {
  if (e.id === id) return; const [m, tone, open] = VOICE[id], k = m + ':' + open, t = ac.currentTime; e.id = id; if (!loops.has(k)) loops.set(k, motorLoop(MOTORS[m], open));
  e.src?.stop(); e.src = e.loop(loops.get(k), e.lp); e.tone = DEEP * MOTORS[m].pitch * tone * (1 + (i - 1.5) * .012); e.open = open;
  e.body.frequency.setValueAtTime(230 + 190 * open, t); e.body.gain.setValueAtTime(7 - 5 * open, t); e.top.gain.setValueAtTime(-8 + 14 * open, t);
}
// One sound step of one car: v speed, u throttle, slip skid, air flying, tube = how deep in the tunnel it is, 0 to 1.
function drive(e, i, t, dt, x) {
  let want;
  if (x.air) { want = 0; e.gear = 0; e.hot = false; } // off the track no current reaches the motor
  else {
    if (x.v > TOPS[e.gear] * .96 && e.gear < 4 && t > e.next) { e.gear++; e.next = t + .28; e.cut = t + .07; }
    else if (e.gear && x.v < TOPS[e.gear - 1] * .74 && t > e.next) { e.gear--; e.next = t + .13; e.rpm += 500; }
    want = 1100 + 6500 * x.v / TOPS[e.gear]; if (!e.gear) want = Math.max(want, 1100 + x.u * 3400);
  }
  e.rpm += (want - e.rpm) * (1 - Math.exp(-dt / (x.air ? .13 : .05)));
  const r = e.rpm / 7600, set = (p, v, k = .03) => p.setTargetAtTime(v, t, k);
  set(e.src.playbackRate, e.rpm / 2400 * e.tone * (1 + (Math.random() - .5) * .03 * (1 - r)), .02);
  set(e.lp.frequency, (420 + e.rpm * .28 + x.u * (1300 + e.rpm * .6)) * (.62 + .8 * e.open)); set(e.g.gain, x.air ? 0 : x.vol * (1.12 - .12 * e.open) * (.4 + .6 * x.u) * (.42 + .58 * r) * (t < e.cut ? .3 : 1), .025);
  set(e.sg.gain, x.air ? 0 : x.vol * 1.15 * smooth((x.slip - .03) / .36) * clamp(x.v / 160, 0, 1), .035); set(e.sq.playbackRate, .88 + i * .05 + x.slip * .2, .05);
  set(e.rg.gain, x.air ? x.vol * .5 * clamp((x.rub - 25) / 380, 0, 1) : x.vol * .3 * (x.v / 640) ** 1.6); set(e.rf.frequency, x.air ? (MATERIALS[x.on] || MATERIALS.road).rub : 350 + x.v * 1.5); set(e.pan.pan, x.pan, .06);
  set(e.send.gain, x.tube || 0, .04); if (x.tube > .5 !== e.inside) { e.inside = !e.inside; if (x.v > 120) burst(t, x.vol * .9 * Math.min(1, x.v / 520), .13, e.inside ? 210 : 330, e.pan); } // a whoosh of air at both mouths of the tunnel
  // When the throttle is released at high revs, the exhaust pops.
  if (x.u > .85) e.hot = true;
  if (e.hot && x.u < .4) { e.hot = false; if (e.rpm > 4300 && t > e.pop) { e.pop = t + .7; for (let k = 0, n = 2 + Math.random() * 3 | 0; k < n; k++) burst(t + .05 + k * .07 + Math.random() * .05, x.vol * (.9 - k * .15), .045, (260 + Math.random() * 420) * (.75 + .6 * e.open), e.pan); } }
  const piece = Math.floor(x.s / 78); if (piece !== e.piece) { e.piece = piece; if (x.v > 30 && !x.air) burst(t, x.vol * .1, .014, 2300, e.pan); } // click at a joint between pieces
}
function burst(t, vol, len, f, to) { // a short noise burst
  const s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = .8;
  g.gain.setValueAtTime(Math.max(.0002, vol), t); g.gain.exponentialRampToValueAtTime(.0001, t + len * 2.2); s.connect(b).connect(g).connect(to); s.start(t, Math.random() * 1.5); s.stop(t + len * 2.3);
}
function boom(t, vol, len, from, to, out) { // a deep thump with a falling tone
  const o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + len * .75); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + len); o.connect(g).connect(out); o.start(t); o.stop(t + len + .01);
}
// What a flying car can hit. Every material has its own sound: vol = balances how loud the materials are against each other, thump = [strength, length, from Hz, to Hz], tones = [Hz, strength, length] of the body that resonates,
// noise = [delay, strength, length, Hz] of the crunch, rub = tone of scraping along it. Everything is dull, high tones would tinkle.
const MATERIALS = {
  grass: {vol: 1.7, thump: [1, .17, 105, 42], noise: [[0, 1.3, .07, 310], [.01, .14, .1, 1500]], rub: 420}, // a soft thud and a rustle
  road: {vol: 2.3, thump: [.5, .09, 170, 80], tones: [[236, .3, .11], [388, .2, .08]], noise: [[0, 1.1, .03, 900]], rub: 850}, // a hollow plastic slab
  rail: {vol: 1.4, thump: [.4, .1, 190, 95], tones: [[287, .22, .3], [433, .24, .26], [691, .16, .2]], noise: [[0, 1.2, .04, 780], [.055, .7, .035, 1150], [.1, .45, .035, 980]], rub: 1300}, // a thin sheet that rattles on its posts
  metal: {vol: .75, tones: [[128, .34, .6], [207, .3, .85], [318, .36, .95], [461, .4, .85], [655, .36, .65], [905, .22, .4]], noise: [[0, 1.5, .04, 720], [.018, .6, .07, 1100]], rub: 880}, // the tunnel booms
  post: {vol: 1.9, thump: [.7, .07, 260, 150], tones: [[512, .5, .075], [1010, .12, .04]], noise: [[0, .8, .018, 1300]], rub: 700}, // a short knock on a hollow tube
  board: {vol: 1.6, thump: [.3, .06, 210, 120], tones: [[176, .3, .13]], noise: [[0, 1.9, .05, 800], [.03, .6, .06, 520]], rub: 1000}, // a flat slap
  car: {vol: 1.7, thump: [.7, .1, 150, 70], tones: [[330, .16, .06]], noise: [[0, 1.2, .03, 1050], [.022, 1.1, .035, 640], [.05, .8, .04, 900], [.085, .5, .05, 520]], rub: 950}, // crunching bodywork
};
function touch(i, t, f, on) { // f = strength, 0 to 1
  const to = eng[i].pan, m = MATERIALS[on] || MATERIALS.road, tune = .94 + Math.random() * .12; f *= m.vol; if (m.thump) { const [a, len, from, low] = m.thump; boom(t, a * f, len, from * tune, low * tune, to); }
  for (const [hz, a, len] of m.tones || []) {
    const o = ac.createOscillator(), g = ac.createGain(), end = t + len * (.55 + .45 * f / m.vol); o.type = 'triangle'; o.frequency.setValueAtTime(hz * tune * 1.05, t); o.frequency.exponentialRampToValueAtTime(hz * tune, t + .05);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(a * f, t + .003); g.gain.exponentialRampToValueAtTime(.0001, end); o.connect(g).connect(to); o.start(t); o.stop(end + .01);
  }
  for (const [wait, a, len, hz] of m.noise) burst(t + wait * (.8 + Math.random() * .4), a * f, len, hz * tune, to);
}
//SND-END
function audio() {
  if (ac) { ac.resume?.(); return; }
  try { ac = new (window.AudioContext || window.webkitAudioContext)(); rig(); } catch { ac = null; eng = []; }
}
const hush = () => { if (ac) eng.forEach(e => [e.g, e.sg, e.rg].forEach(g => g.gain.setTargetAtTime(0, ac.currentTime, .04))); };
let heard = 0;
function hum() {
  if (!ac || paused || !['count', 'race', 'end'].includes(phase)) return;
  if (!save.sound) { hush(); return; }
  const t = ac.currentTime, dt = clamp(t - heard, .001, .1), n = cars.length, one = shared(), q = one ? null : rects(); heard = t;
  for (const c of cars) {
    const x = one ? T.at(c.s).x / W * 2 - 1 : (q[c.i][0] + q[c.i][2] / 2) / view.w * 2 - 1;
    voice(eng[c.i], c.i, save.cars[c.i]); drive(eng[c.i], c.i, t, dt, {v: c.v, u: c.off || c.stall || c.air > PIN ? 0 : c.u, slip: c.slip, air: !!c.off || c.air > PIN, rub: c.off ? c.rub || 0 : 0, on: c.rubOn, s: c.s, tube: T.tunnel ? smooth((T.tunnel.len / 2 + 15 - offTo(c.s, T.tunnel.d + T.tunnel.len / 2)) / 45) : 0, vol: .62 / Math.sqrt(n), pan: clamp(x * .75, -.75, .75)});
  }
}
function beep(f, len) {
  if (!ac || !save.sound) return; const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime; o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(.22, t); g.gain.exponentialRampToValueAtTime(.001, t + len); o.connect(g).connect(out); o.start(t); o.stop(t + len);
}
const bounce = (i, v, on) => { if (ac && save.sound && v > 50) touch(i, ac.currentTime, Math.sqrt(Math.min(1, v / 420)), on); }; // the root keeps the weaker impacts audible
