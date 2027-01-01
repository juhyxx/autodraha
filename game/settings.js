const $ = id => document.getElementById(id);
const COL = ['#e0132f', '#ffc71f', '#17a356', '#8a5cf0'], BG = ['#d9102b', '#ffc71f', '#0f7a3f', '#6236c4'], INK = ['#fff', '#0c1f36', '#fff', '#fff'], NAMES = ['Red', 'Yellow', 'Green', 'Purple'];
// Keys by number of players: [codes, label, second option]
const KA = [['KeyA', 'KeyW'], 'A', 'or W'], KL = [['KeyL', 'ArrowUp'], 'L', 'or ↑'];
const KEYSET = {2: [KA, KL], 3: [KA, [['KeyG'], 'G', ''], KL], 4: [KA, [['KeyG'], 'G', ''], [['KeyL'], 'L', ''], [['ArrowUp'], '↑', 'arrow']]};
const LAPS = [5, 10, 20], MAGS = ['Weak', 'Medium', 'Strong'];
const calm = matchMedia('(prefers-reduced-motion:reduce)');
// Touch screen without a mouse: keys are not shown. A phone (unlike a tablet) has room for two players only.
const TOUCH = matchMedia('(hover:none) and (pointer:coarse)').matches, PHONE = TOUCH && Math.min(screen.width, screen.height) < 600;
document.body.classList.toggle('touch', TOUCH); document.body.classList.toggle('phone', PHONE);

/* ---------- Saved settings ---------- */
const save = {num: 2, view: 1, track: 0, laps: 5, mag: 1, names: [...NAMES], wins: [0, 0, 0, 0], cars: [...FIRST], own: [false, false, false, false], rec: {}, sound: true, comic: true, look: 2, sky: '', ease: {}}; // sky: 'light' = day, 'dark' = night, empty = follow the system
try {
  const d = JSON.parse(localStorage.getItem('autodraha') || '{}');
  for (const k in save) if (d[k] !== undefined && typeof d[k] === typeof save[k]) save[k] = d[k];
  if (!d.look) save.comic = true; // comic mode is the default since version 2; an older saved "off" was only the default of that time
  // The game used to be in Czech: converts saved records and default names.
  const old = {'Osmička': 'Figure Eight', 'Klopený ovál': 'Banked Oval', 'Smyčka': 'Switchback', 'Looping': 'Loop', 'Kobercring': 'Garden Ring', 'Zahradní ring': 'Garden Ring'};
  for (const k of Object.keys(save.rec)) { const [a, m] = k.split('/'), n = old[a]; if (n) { save.rec[n + '/' + m] = Math.min(save.rec[k], save.rec[n + '/' + m] ?? 1e9); delete save.rec[k]; } }
  save.names = [...save.names].map((n, i) => n === ['Červený', 'Žlutý', 'Zelený', 'Fialový'][i] ? NAMES[i] : n);
  if (!TRACKS[save.track]) save.track = 0;
  if (!LAPS.includes(save.laps)) save.laps = 5;
  if (!GRIP[save.mag]) save.mag = 1;
  if (!KEYSET[save.num] || PHONE) save.num = 2;
  if (![0, 1, 2].includes(save.view)) save.view = 1;
  save.names = NAMES.map((n, i) => String(save.names[i] ?? n).slice(0, 12)); save.wins = NAMES.map((_, i) => +save.wins[i] || 0);
  save.cars = FIRST.map((d, i) => MANIFEST.cars[save.cars[i]] ? save.cars[i] : d); save.own = NAMES.map((_, i) => save.own[i] === true);
} catch {}
const store = () => { try { localStorage.setItem('autodraha', JSON.stringify(save)); } catch {} };
const recKey = () => TRACKS[save.track].name + (TRACKS[save.track].ver || '') + '/' + save.mag; // ver = the track has changed, old records do not count on it
