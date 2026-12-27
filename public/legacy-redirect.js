// Old Next.js routes (/login, /signup, /reset-password) -> hash routes of the SPA.
(function () {
  var parts = location.pathname.split('/').filter(Boolean);
  var page = parts.pop() || '';
  var base = '/' + parts.join('/') + (parts.length ? '/' : '');
  location.replace(base + '#/' + page + location.search);
})();
