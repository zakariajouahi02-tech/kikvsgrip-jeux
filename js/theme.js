// Loaded first, before the page is drawn, so that the chosen look is there from the start.
(() => {
  let theme, motion;
  try { ({ theme, motion } = JSON.parse(localStorage.getItem('kikvsgrip.v1')) ?? {}); } catch { /* no save, or a blocked one */ }
  if (motion === false) document.documentElement.dataset.motion = 'off';
  document.documentElement.dataset.theme = ['day', 'night', 'street'].includes(theme) ? theme : 'day';
})();
