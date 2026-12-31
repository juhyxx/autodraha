/* ---------- Main loop ---------- */
let last = 0, beat = 1 / 60, gaps = [], odd = 0, held120 = 0, acc = 0, slow = 0, seen = 0;
function frame(t) {
  requestAnimationFrame(frame);
  let dt = Math.min(.1, (t - last) / 1000 || 0);
  if (dt > .003 && dt < .06) { gaps.push(dt); if (gaps.length > 60) gaps.shift(); if (gaps.length % 20 === 0) beat = [...gaps].sort((a, b) => a - b)[gaps.length >> 2]; }
  // On displays with 120 Hz and more every second frame is drawn: a steady 60 is better than a wavering 90.
  const every = Math.max(1, Math.round(1 / 62 / beat)); if (every > 1 && ++odd % every) { held120 += dt; last = t; return; }
  dt = Math.min(.1, dt + held120); held120 = 0; last = t;
  // The browser reports time a little imprecisely; it is rounded to whole display frames so that the picture does not shake.
  const k = Math.round(dt / beat); if (k && Math.abs(dt - k * beat) < beat * .3) dt = k * beat;
  if (!paused && phase !== 'done' && ready() && !(phase === 'menu' && calm.matches)) {
    acc += dt; while (acc >= STEP) { acc -= STEP; tick(STEP); if (phase === 'done') break; }
  }
  if (!paused) drift(dt);
  work(); hum(); panels(); showcase(dt); draw(paused ? 0 : dt);
  // When the computer cannot keep up and frames are dropped, the resolution goes down.
  if (dt < .1 && phase !== 'menu' && !paused) { seen++; if (dt > Math.max(beat, 1 / 62) * 1.5) slow++; if (seen === 60) { const least = Math.max(.8, Math.min(2, devicePixelRatio || 1) / 2); if (slow > 8 && ratio > least) { ratio = Math.max(least, ratio * .85); resize(); } else if (slow > 8) rich = false; /* the last resort: no corner shades and no blur */ seen = slow = 0; } }
}
function boot(d) {
  seats(); init3d(); setTrack(); viewTxt(); toMenu(); if (!R) say('3D graphics (WebGL) is turned off in this browser.');
  const g = d && d.g;
  if (g && Array.isArray(g.cars) && g.cars.length === save.num) { cars = g.cars; time = g.time; count = g.count; winner = g.winner; endAt = g.endAt; sayOff = 0; mode(g.phase); lamps(phase === 'count' ? Math.floor(count / .8) : -1); setPause(true); }
  const ro = new ResizeObserver(resize); ro.observe($('stage'));
  const mo = new MutationObserver(light); mo.observe(document.documentElement, {attributes: true, attributeFilter: ['data-theme']});
  matchMedia('(prefers-color-scheme:dark)').addEventListener('change', light);
  // The lettering on the gate and the car numbers are redrawn once the font has loaded; until then no car pictures are drawn for the menu.
  const fonts = () => { typed = true; for (const m of [skin.sign, skin.box, ...Object.values(stick)]) m?.map.redo(); for (const k in pics) delete pics[k]; for (const e of document.querySelectorAll('#pls img')) e.key = ''; garage(); };
  const css = $('fonts'), load = () => document.fonts?.load('italic 800 40px "Barlow Condensed"', 'Aa').then(fonts, fonts); if (css.media === 'all') load(); else css.addEventListener('load', load); setTimeout(() => { if (!typed) { typed = true; garage(); } }, 2500);
  carIn = arrived; for (const id of FLEET) if (has(id)) unpack(id); more();
  requestAnimationFrame(frame);
}
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({g: ['count', 'race', 'end'].includes(phase) ? {phase, cars, time, count, winner, endAt} : null}));
if (hot?.ready) hot.ready(boot); else boot(hot?.data ?? {});
