(function () {
  var path = window.location.pathname;
  if (!path.endsWith("/index.html") && path !== "/index.html") return;

  var clean = path.slice(0, -"index.html".length) || "/";
  history.replaceState(null, "", clean + window.location.search + window.location.hash);
})();
