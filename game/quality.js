/* ---------- Smooth running ----------
   Smoothness comes first: when the computer cannot keep up, the picture gets simpler step by step. The step is remembered for the next race. */
const STEPS = [[1, true], [.86, true], [.74, true], [.74, false], [.64, false], [.56, false]]; // sharpness, and whether there are corner shades and blur; the grass always stays
/* Small parts are drawn only up to a certain distance, farther away they would be smaller than a pixel. Sheets that only cast a shadow are not drawn at all.
   The list is made by dress(); before the shadows are drawn everything is shown again. */
let trifles = [];
function sift() {
  const far = new Map([[skin.latch, 350], [skin.soft, 800], [skin.softReal, 800], [skin.plate, 0], [skin.shade, 0]]); trifles = [];
  world.traverse(e => { if (e.isMesh && e.visible && far.has(e.material)) { if (!e.isInstancedMesh && !e.geometry.boundingSphere) e.geometry.computeBoundingSphere(); trifles.push([e, far.get(e.material), e.isInstancedMesh ? e.boundingSphere : e.geometry.boundingSphere]); } });
}
function tidy(cam) { // cam = the camera of the view; without it (shadows) everything is shown, in the view of the whole track all but the sheets for shadows
  const k = ids.length > 2 ? 1 : 1.8; for (const [e, d, ball] of trifles) e.visible = !cam || d > 0 && (cam === big || ball.center.distanceTo(cam.position) - ball.radius < d * k);
}
let step = 0, seen = 0, slow = 0, sum = 0, probe = null, capped = 0, calmRace = true; const failed = {};
const sharp = () => { const d = devicePixelRatio || 1; return Math.max(Math.min(.8, d), Math.min(2, d, Math.sqrt((save.num > 2 ? night ? 1.35e6 : 1.6e6 : 2.6e6) / (innerWidth * innerHeight * .9))) * STEPS[step][0]); }; // drawn pixels for each pixel of the page
const kind = () => [save.num, save.view, +save.comic, +night, Math.round(innerWidth / 100), 'b'].join('/'); // b = steps remembered by older versions do not count
function ease(n) { step = clamp(n, 0, STEPS.length - 1); rich = STEPS[step][1] && !PHONE; if (R && Math.abs(sharp() - ratio) > .01) resize(); seen = -14; slow = sum = 0; } // the first frames after a change do not count
function settle() { // at the start of a race: the step that worked last time; if it ran without a hitch, one better is tried
  const k = kind(), last = save.ease[k] || 0; probe = null; ease(calmRace && last && !failed[k + (last - 1)] ? last - 1 : last); calmRace = true;
}
function watch(dt, now) {
  if (dt >= .1 || phase === 'menu' || paused || document.hidden) return; if (++seen <= 0) return; sum += dt; if (dt > 1.5 / 62) slow++; if (seen < 40) return;
  const mean = sum / seen, bad = slow > 5, worse = n => { for (let i = 0; i < n; i++) failed[kind() + i] = true; calmRace = false; ease(n); save.ease[kind()] = step; store(); };
  if (probe !== null) { // was a steady 30 the fault of the picture, or does the browser itself limit the frames (weak battery)?
    if (mean > 1 / 45) { capped = now + 60000; ease(probe); } else worse(Math.min(probe + 2, STEPS.length - 1)); probe = null; return;
  }
  if (bad && step < STEPS.length - 1) { if (slow > 34 && mean < 1 / 26 && now > capped) { probe = step; ease(STEPS.length - 1); return; } if (now > capped) { worse(step + (mean > 1 / 26 ? 2 : 1)); return; } }
  seen = slow = sum = 0;
}
