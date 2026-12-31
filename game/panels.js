/* ---------- Player panels ---------- */
const held = [0, 1, 2, 3].map(() => new Set());
let HALF = 42, lanes = [], ids = [], lastTxt = {};
// Speedometer dial: 0 at the lower left, 160 at the lower right. Shows the real speed of a 1:43 car on a table; one track unit = 0.2 cm.
const TOP = 160, CMS = .2, spot = (v, r) => { const a = (v / TOP * 270 - 225) * Math.PI / 180; return `${(60 + Math.cos(a) * r).toFixed(1)} ${(60 + Math.sin(a) * r).toFixed(1)}`; };
const dial = i => `<svg class="dial" viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="58" fill="#0c1f36" stroke="#fff" stroke-width="3"/>
    <path d="M${spot(130, 50)}A50 50 0 0 1 ${spot(160, 50)}" fill="none" stroke="#ff2b45" stroke-width="5"/>
    <path d="${[...Array(17).keys()].map(k => `M${spot(k * 10, 53)}L${spot(k * 10, k % 2 ? 49 : 45)}`).join('')}" stroke="#fff" stroke-width="2"/>
    ${[40, 80, 120].map(v => { const [x, y] = spot(v, 35).split(' '); return `<text x="${x}" y="${+y + 4}" font-size="12">${v}</text>`; }).join('')}
    <g id="hand${i}" class="hand"><path d="M58 66L59.2 14h1.6L62 66z" fill="#ffc71f"/></g><circle cx="60" cy="60" r="6" fill="#ffc71f"/>
    <text id="num${i}" x="60" y="94" font-size="30">0</text><text x="60" y="107" font-size="11">cm/s</text></svg>`;
function seats() {
  const n = save.num, gap = n > 2 ? 32 : 40; ids = [...Array(n).keys()];
  lanes = ids.map(i => (i - (n - 1) / 2) * gap); HALF = (n - 1) / 2 * gap + 21;
  held.forEach(h => h.clear()); lastTxt = {};
  $('pls').className = n > 3 ? 'many four' : n > 2 ? 'many' : '';
  $('pls').innerHTML = ids.map(i => { const [, key, alt] = KEYSET[n][i], dk = i === 1, body = dk ? '#0c1f36' : '#fff', tx = dk ? '#fff' : '#0c1f36', knob = dk ? '#d9102b' : '#ffc71f';
    return `<section class="pl${n === 2 ? ' duo' : ''}" style="--c:${BG[i]};--t:${INK[i]}" aria-label="Player ${i + 1}"><div>
    <input id="name${i}" maxlength="12" aria-label="Name of player ${i + 1}" autocomplete="off" spellcheck="false">
    <div class="pick"><button id="prev${i}" aria-label="Previous car">‹</button><img id="pic${i}" alt="" width="420" height="200"><canvas id="spin${i}" class="spin" width="420" height="200" aria-hidden="true"></canvas><button id="next${i}" aria-label="Next car">›</button></div>
    <div class="pick2"><span id="car${i}"></span><button id="own${i}" aria-label="Player colour"></button></div>
    <div class="stat"><span>Speed</span><div class="bar"><b id="kv${i}"></b></div><span>Grip</span><div class="bar"><b id="kg${i}"></b></div></div>
    ${n === 2 ? `<div class="thumbs">${FLEET.map(id => `<button id="t${i}${id}" title="${CARS[id].title}" aria-label="${CARS[id].title}"><img alt="" width="420" height="200"></button>`).join('')}</div>` : ''}
    <div class="lap big" id="lap${i}" role="group"></div>
    <div class="inf" id="inf${i}"></div>
    <div class="inf spd"><span id="kmh${i}">0</span> cm/s<div class="bar"><b id="spb${i}"></b></div></div>
    <div class="pos big" id="pos${i}"></div></div>
  ${dial(i)}<button class="gas" id="gas${i}" aria-label="Throttle of player ${i + 1}${TOUCH ? '' : ', key ' + key}">
    <svg viewBox="0 0 104 142"><g><rect x="46" y="16" width="12" height="40" fill="#9fb0c0"/><rect x="46" y="16" width="4" height="40" fill="#dfe8f0"/><path d="M26 18q0-14 26-14t26 14q0 7-6 7H32q-6 0-6-7z" fill="${knob}"/><path d="M33 13q6-5 18-5" stroke="#fff9" stroke-width="3" fill="none" stroke-linecap="round"/></g>
    <path d="M24 52q0-8 8-8h40q8 0 8 8l4 58q0 22-32 22t-32-22z" fill="${body}"/><path d="M66 44h6q8 0 8 8l4 58q0 20-26 22 14-6 14-24z" fill="#0002"/>
    ${TOUCH ? '' : `<text x="52" y="${alt ? 92 : 100}" text-anchor="middle" font-family="Barlow Condensed,Arial Narrow,sans-serif" font-weight="800" font-size="40" fill="${tx}">${key}</text>
    <text x="52" y="113" text-anchor="middle" font-family="Barlow,sans-serif" font-weight="700" font-size="14" fill="${tx}">${alt}</text>`}</svg></button></section>`; }).join('');
  for (const i of ids) {
    const e = $('name' + i); e.value = save.names[i]; e.oninput = () => { save.names[i] = e.value; store(); const b = $('panes').children[i]; if (b) b.firstChild.textContent = nm(i); };
    $('prev' + i).onclick = () => pick(i, -1); $('next' + i).onclick = () => pick(i, 1); for (const id of FLEET) if ($('t' + i + id)) $('t' + i + id).onclick = () => pick(i, id); $('own' + i).onclick = () => { save.own[i] = !save.own[i]; store(); fleet(); garage(); };
    const b = $('gas' + i), up = ev => held[i].delete('p' + ev.pointerId);
    b.onpointerdown = ev => { ev.preventDefault(); try { b.setPointerCapture(ev.pointerId); } catch {} held[i].add('p' + ev.pointerId); };
    b.onpointerup = b.onpointercancel = b.onlostpointercapture = up; b.addEventListener('touchstart', ev => ev.preventDefault(), {passive: false}); // otherwise iOS would select text and show the magnifier after a short hold
  }
}
const nm = i => save.names[i].trim() || NAMES[i];

const radios = (id, list, val, cb) => {
  $(id).insertAdjacentHTML('beforeend', list.map(([v, t]) => `<label><input type="radio" id="${id}${v}" name="${id}" value="${v}"${v === val ? ' checked' : ''}>${t}</label>`).join(''));
  $(id).onchange = e => { cb(+e.target.value); store(); };
};
const frame2d = b => [b.x0 + 35, b.y0 + 25, b.x1 - b.x0 - 70, b.y1 - b.y0 - 50].join(' ');
const thumb = d => { const q = buildTrack(d); return `<svg viewBox="${frame2d(q.box)}" aria-hidden="true"><path d="M${q.line.filter((_, i) => i % 5 === 0).map(p => (p.x | 0) + ' ' + (p.y | 0)).join('L')}Z"/></svg>`; };
const turnTrack = d => { save.track = (save.track + d + TRACKS.length) % TRACKS.length; store(); setTrack(); demo(); };
$('tPrev').onclick = () => turnTrack(-1); $('tNext').onclick = () => turnTrack(1);
radios('fNum', [2, 3, 4].map(n => [n, n]), save.num, v => { save.num = v; seats(); build(); demo(); });
$('vPrev').onclick = () => setView((save.view + 2) % 3); $('vNext').onclick = () => setView((save.view + 1) % 3);
radios('fLaps', LAPS.map(n => [n, n]), save.laps, v => { save.laps = v; panels(); });
const turnMag = d => { save.mag = (save.mag + d + MAGS.length) % MAGS.length; $('mName').textContent = MAGS[save.mag]; };
$('mPrev').onclick = () => { turnMag(-1); store(); demo(); }; $('mNext').onclick = () => { turnMag(1); store(); demo(); }; turnMag(0);
