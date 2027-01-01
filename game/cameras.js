/* ---------- Cameras ---------- */
const shared = () => save.view === 0 || phase === 'done'; // the demo in the menu uses the chosen view too
const BAR = 64; let strip = 0; // height of the player strip; strip = the strips lie right under the single views (3 and 4 players)
const across = () => { const {w, h} = view, n = ids.length; return n === 4 ? 2 : w > h * (n === 3 ? 1.3 : 1) ? n : 1; };
function rects() {
  const {w, h} = view, c = across(), r = Math.ceil(ids.length / c);
  return ids.map(i => [(i % c) * w / c, Math.floor(i / c) * h / r, w / c, h / r - strip]);
}
function fit() { // finds the distance from which the whole track can be seen
  const pts = []; for (let s = 0; s < T.L; s += 60) for (const o of [-1, 1]) pts.push(F(s, o * (HALF + 34))); if (T.hammer) { const g = T.hammer, f = g.rb + 20, y = BASE + g.rb + g.rise + g.rt + HALF + 10; for (const o of [-110, 110]) { const n = g.dir * g.rt + o; pts.push(V(g.ax + Math.cos(g.h) * f - Math.sin(g.h) * n - W / 2, y, g.ay + Math.sin(g.h) * f + Math.cos(g.h) * n - H / 2)); } } for (const o of [-1, 0, 1]) pts.push(F(4, o * (HALF + 18), 100)); // the start gate
  const pad = phase !== 'menu' && innerWidth > 620 ? 62 / view.h : 0; // the speedometer sticks out into the picture at the bottom
  const c = big, yaw = view.h > view.w * 1.1 ? Math.PI / 2 : 0, el = .98, t = V(0, 0, 0); let d = 1600; c.aspect = view.w / view.h; c.updateProjectionMatrix();
  const k = Math.tan(c.fov * Math.PI / 360), v = V(0, 0, 0);
  for (let i = 0; i < 40; i++) {
    aim(yaw, el, d, t); let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
    for (const p of pts) { v.copy(p).project(c); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
    const mx = (x0 + x1) / 2 * d * k * c.aspect * .8, my = ((y0 + y1) / 2 - pad) * d * k / Math.sin(el) * .8;
    t.x += Math.cos(yaw) * mx - Math.sin(yaw) * my; t.z += -Math.sin(yaw) * mx - Math.cos(yaw) * my;
    d *= 1 + (Math.max((x1 - x0) / 1.92, (y1 - y0) / (1.88 - 2 * pad)) - 1) * .7;
  }
  over = {yaw, el, d, t};
}
function aim(yaw, el, d, t) { big.position.set(t.x + Math.sin(yaw) * Math.cos(el) * d, t.y + Math.sin(el) * d, t.z + Math.cos(yaw) * Math.cos(el) * d); big.lookAt(t); big.updateMatrixWorld(); }
function resize() {
  if (!R) return; const st = $('stage'), own = ids.length > 2 && phase !== 'menu' && !shared(); document.body.classList.toggle('corners', own); strip = own ? BAR : 0;
  view = {w: Math.max(1, st.clientWidth), h: Math.max(1, st.clientHeight)}; $('pls').style.setProperty('--cols', across());
  ratio = sharp(); R.setPixelRatio(ratio); R.setSize(view.w, view.h, false); fit(); panes();
}
function panes() {
  const on = R && !shared(); $('mini').hidden = !on;
  $('panes').innerHTML = on ? rects().map(([x, y, w, h], i) => `<div style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;--c:${BG[i]};--t:${INK[i]}"><b>${esc(nm(i))}</b></div>`).join('') : '';
  cams.forEach(c => c.fresh = true);
}
