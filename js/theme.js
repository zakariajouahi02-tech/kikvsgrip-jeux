// Loaded first, before the page is drawn, so that the chosen look is there from the start.
(() => {
  let theme;
  try { theme = JSON.parse(localStorage.getItem('kikvsgrip.v1'))?.theme; } catch { /* no save, or a blocked one */ }
  document.documentElement.dataset.theme = ['day', 'night', 'street'].includes(theme) ? theme : 'day';
})();
