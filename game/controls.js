/* ---------- Controls ---------- */
const typing = e => e.target.matches?.('input:not([type=radio])');
addEventListener('keydown', e => {
  if (typing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
  const live = phase !== 'menu' && phase !== 'done';
  KEYSET[save.num].forEach(([k], i) => { if (k.includes(e.code) && (live || !e.target.matches?.('input'))) { if (phase !== 'done') { held[i].add(e.code); e.preventDefault(); } } });
  if (e.repeat) return;
  if (live && ['Space', 'Escape', 'KeyP'].includes(e.code)) { if (e.code === 'Space' && e.target.matches?.('button')) return; e.preventDefault(); setPause(!paused); }
  if (e.code === 'KeyV' && phase !== 'done') setView((save.view + 1) % 3);
  if (e.code === 'KeyC') setLook();
  if (e.code === 'KeyN') setSky();
  if (phase === 'menu' && ['ArrowLeft', 'ArrowRight'].includes(e.code) && !e.target.matches?.('input')) { e.preventDefault(); turnTrack(e.code === 'ArrowLeft' ? -1 : 1); }
  if (e.code === 'Enter' && phase === 'menu' && !e.target.matches?.('button')) { e.preventDefault(); race(); }
});
addEventListener('contextmenu', e => { if (e.target.closest?.('.gas') || TOUCH && !typing(e)) e.preventDefault(); });
addEventListener('keyup', e => KEYSET[save.num].forEach(([k], i) => { if (k.includes(e.code)) held[i].delete(e.code); }));
const away = () => { held.forEach(h => h.clear()); setPause(true); };
addEventListener('blur', away); document.addEventListener('visibilitychange', () => { if (document.hidden) away(); });
$('cam').onclick = e => { setView((save.view + 1) % 3); e.currentTarget.blur(); };
$('start').onclick = $('again').onclick = race; $('quit').onclick = () => { hush(); toMenu(); };
$('pause').onclick = e => { setPause(!paused); e.currentTarget.blur(); }; $('back').onclick = toMenu; $('dlg').oncancel = e => { e.preventDefault(); toMenu(); };
const sndTxt = () => { $('snd').title = save.sound ? 'Sound on' : 'Sound off'; $('snd').setAttribute('aria-pressed', save.sound); };
$('snd').onclick = e => { save.sound = !save.sound; sndTxt(); store(); e.currentTarget.blur(); }; sndTxt();
const lookTxt = () => { $('look').setAttribute('aria-pressed', save.comic); document.body.classList.toggle('comic', save.comic); };
const setLook = () => { save.comic = !save.comic; lookTxt(); store(); $('pows').innerHTML = ''; if (skin.road) skin.road.bumpScale = save.comic ? 0 : .5; skin.road?.map.redo(); skin.tile?.map.redo(); skin.off?.redo(); dress(); light(); resize(); garage(); };
function skyTxt() { const n = isNight(); $('sky').title = n ? 'Night (N)' : 'Day (N)'; $('sky').setAttribute('aria-pressed', n); }
const setSky = () => { save.sky = document.documentElement.dataset.theme = isNight() ? 'light' : 'dark'; store(); }; // the MutationObserver switches the lights
if (['light', 'dark'].includes(save.sky)) document.documentElement.dataset.theme = save.sky;
$('sky').onclick = e => { setSky(); e.currentTarget.blur(); }; skyTxt();
$('look').onclick = e => { setLook(); e.currentTarget.blur(); }; lookTxt();
