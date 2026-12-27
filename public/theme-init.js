// Runs before first paint (external file => compatible with a strict CSP): no theme flash.
(function () {
  try {
    var raw = localStorage.getItem('teleeye_settings');
    var pref = raw ? (JSON.parse(raw).state || JSON.parse(raw) || {}).theme : null;
    if (!pref) pref = localStorage.getItem('teleeye_theme');
    var dark =
      pref === 'dark' ||
      ((pref === 'system' || !pref) && window.matchMedia('(prefers-color-scheme: dark)').matches);
    var root = document.documentElement;
    root.setAttribute('data-theme', dark ? 'dark' : 'light');
    root.style.colorScheme = dark ? 'dark' : 'light';
  } catch {
    /* ignore */
  }
})();
