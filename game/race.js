/* ---------- Game state ---------- */
let T, phase = 'menu', paused = false, time = 0, count = 0, cars = [], parts = [], endAt = 0, sayOff = 0, winner = null;
const newCar = i => ({i, ...stats(i), lane: lanes[i], s: -14, v: 0, u: 0, slip: 0, air: 0, rise: 0, tip: 0, land: 0, spin: 0, rush: 0, joint: 0, over: 0, gas: false, flash: 0, side: 1, off: 0, fx: 0, fy: 0, fz: 0, fvz: 0, q: null, w: [0, 0, 0], hitAt: 0, safe: 0, fh: 0, fvx: 0, fvy: 0, stall: 0, jump: false, lap: 0, lapAt: 0, best: 0, crashes: 0, done: 0});
const fmt = (t, d = 1) => { const u = 10 ** d, n = Math.floor(t * u + 1e-6), m = Math.floor(n / u / 60), r = n - m * 60 * u; return m + ':' + String(Math.floor(r / u)).padStart(2, '0') + '.' + String(r % u).padStart(d, '0'); };
const sec = t => t ? t.toFixed(2) + ' s' : '–';

function say(t) { $('msg').hidden = !t; $('msg').textContent = t || ''; }
function lamps(n, green) { $('lamps').hidden = n < 0; [...$('lamps').children].forEach((e, i) => e.className = green ? 'g' : i < n ? 'r' : ''); lampM.forEach((m, i) => { const on = green || i < n; m.color.set(on ? 0 : 0xffffff); m.emissive.set(on ? 0xffffff : 0x8a98ae); m.emissiveMap = !on ? skin.off : green ? skin.green : skin.red; m.glow.visible = on; m.glow.material.opacity = save.comic ? .55 : 1; m.glow.material.color.set(green ? 0x2eea6c : 0xff3040); }); }
function mode(p) {
  phase = p; const m = p === 'menu';
  $('setup').hidden = $('tracks').hidden = $('fMag').hidden = !m; $('run').hidden = $('where').hidden = m; document.body.classList.toggle('racing', !m);
  for (const i of ids) $('name' + i).disabled = !m;
  resize();
}
function demo() { cars = ids.map(newCar); parts = []; sparks = []; wipe(); if (!calm.matches) cars.forEach((c, i) => c.s = 150 - i * 75); cams.forEach(c => c.fresh = true); panels(); }
function toMenu() { if ($('dlg').open) $('dlg').close(); mode('menu'); paused = false; say(); lamps(-1); demo(); }
let eager = false; // the player has already pressed Start, but the model of some car is missing
function race() {
  if ($('dlg').open) $('dlg').close();
  audio(); document.activeElement?.blur(); eager = !ready(); $('start').textContent = eager ? 'Loading…' : 'Start'; if (eager) return;
  settle(); mode('count'); paused = false; $('pause').textContent = 'Pause';
  T.signs?.forEach(reset); T.toys?.forEach(putBack); cars = ids.map(newCar); parts = []; sparks = []; wipe(); time = 0; count = 0; winner = null; endAt = 0; sayOff = 0;
  say(); lamps(0); panels();
}
function setPause(p) {
  if (!['count', 'race', 'end'].includes(phase) || p === paused) return;
  paused = p; $('pause').textContent = p ? 'Resume' : 'Pause';
  held.forEach(h => h.clear()); say(p ? 'Paused' : ''); if (p) hush(); else heard = 0;
}
const order = () => [...cars].sort((a, b) => a.done && b.done ? a.done - b.done : a.done ? -1 : b.done ? 1 : b.s - a.s);
const ahead = (a, b) => a.done ? !b.done || a.done < b.done : !b.done && a.s > b.s;
const place = c => 1 + cars.filter(o => ahead(o, c)).length;
const esc = s => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
function results() {
  mode('done'); hush(); lamps(-1); say();
  const tie = winner.length > 1, w = winner[0];
  if (!tie) save.wins[w]++;
  const bests = cars.map(c => c.best).filter(Boolean), b = Math.min(...bests), old = save.rec[recKey()], rec = bests.length && (!old || b < old);
  if (rec) save.rec[recKey()] = b;
  store();
  $('win').style.cssText = tie ? 'background:#0c1f36;color:#fff' : `background:${BG[w]};color:${INK[w]}`;
  $('wName').textContent = tie ? 'It’s a tie!' : nm(w) + ' wins';
  $('wSub').textContent = `${TRACKS[save.track].name}: ${rec ? 'new lap record' : 'lap record'} ${sec(rec ? b : old)}`;
  $('rows').innerHTML = order().map(c => `<tr><td>${place(c)} <i style="background:${COL[c.i]}"></i>${esc(nm(c.i))}</td><td>${fmt(c.done, 2)}</td><td>${sec(c.best)}</td><td>${c.crashes}</td><td>${save.wins[c.i]}</td></tr>`).join('');
  panels(); $('dlg').showModal(); aside();
}

const nth = n => n + ['st', 'nd', 'rd', 'th'][n - 1];
const put = (id, t) => { if (lastTxt[id] !== t) { lastTxt[id] = t; $(id).innerHTML = t; } };
const DRUM = `<span><b>${[...'01234567890'].map(n => `<i>${n}</i>`).join('')}</b></span>`;
const wheel = [0, 0, 0, 0]; let rolled = 0, turnBy = 0;
// The drums roll to the lap number; the tens move only together with the 9 → 0 step, like in an old odometer.
function roll(c, menu) {
  const i = c.i, to = Math.min(save.laps, c.lap + 1); if (menu) { wheel[i] = 0; return; } 
  if (wheel[i] > to) wheel[i] = 0; wheel[i] = calm.matches ? to : Math.min(to, wheel[i] + turnBy);
  const x = wheel[i], n = Math.floor(x), f = x - n, e = n + f * f * (3 - 2 * f), ones = e % 10, tens = Math.floor(e / 10) + Math.max(0, ones - 9);
  [tens, ones].forEach((v, k) => { const b = $('lap' + i).firstChild.children[k].firstChild, s = `translateY(${(-v * 1.04).toFixed(3)}em)`; if (b.dataset.s !== s) b.dataset.s = b.style.transform = s; });
  const box = $('lap' + i), label = `Lap ${to} of ${save.laps}`; if (box.getAttribute('aria-label') !== label) box.setAttribute('aria-label', label);
}
let tock = 0;
function panels() {
  const m = phase === 'menu', now = performance.now(); turnBy = Math.min(.1, (now - rolled) / 1000) * 2.4; rolled = now;
  for (const c of cars) {
    const p = place(c);
    put('lap' + c.i, `<span class="odo" aria-hidden="true">${DRUM}${DRUM}</span>/${save.laps}`); roll(c, m);
    put('inf' + c.i, m ? 'Wins: ' + save.wins[c.i] : c.off ? 'Off track' : c.stall ? 'False start' : c.done ? 'Finished' : phase === 'count' ? 'Get ready' : c.best ? 'Best ' + sec(c.best) : '');
    put('pos' + c.i, m || phase === 'count' ? '' : `${p}<small>${nth(p).slice(1)}</small>`);
    $('gas' + c.i).classList.toggle('on', held[c.i].size > 0);
    const v = m || c.stall ? 0 : CMS * (c.off ? Math.hypot(c.fvx, c.fvy) : c.v), hand = $('hand' + c.i);
    $('spb' + c.i).style.transform = `scaleX(${Math.min(1, v / TOP)})`; if (hand) hand.style.transform = `rotate(${Math.min(1, v / TOP) * 270 - 135}deg)`;
    if (tock % 6 === 0) { put('kmh' + c.i, Math.round(v)); if (hand) put('num' + c.i, Math.round(v)); } // the number changes ten times a second so that it can be read
  }
  tock++;
  put('clock', fmt(time));
}
