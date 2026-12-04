// web build only: never run a mix of old and new files. The page knows its build id; version.json (never cached) knows the latest.
// If they differ (an old cached page), drop every cache and the service worker, then reload once. A new service worker taking
// control also reloads once.
(function () { var B = window.TH_BUILD, K = 'th-reloaded';
  function hard() { if (sessionStorage.getItem(K) === B) return; sessionStorage.setItem(K, B);
    var jobs = []; if (window.caches) jobs.push(caches.keys().then(function (ks) { return Promise.all(ks.map(function (k) { return caches.delete(k); })); }));
    if (navigator.serviceWorker) jobs.push(navigator.serviceWorker.getRegistrations().then(function (rs) { return Promise.all(rs.map(function (r) { return r.unregister(); })); }));
    Promise.all(jobs).then(function () { location.reload(); }, function () { location.reload(); }); }
  fetch('version.json?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) { if (j && j.v && j.v !== B) hard(); }).catch(function () {});
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    var had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', function () { if (had && sessionStorage.getItem(K + 'sw') !== B) { sessionStorage.setItem(K + 'sw', B); location.reload(); } });
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js?v=' + B).catch(function () {}); }); }
})();
