(function () {
  'use strict';

  var params = new URLSearchParams(location.search);
  var $ = function (id) { return document.getElementById(id); };

  function webglAvailable() {
    try {
      var c = document.createElement('canvas');
      return !!(c.getContext('webgl2') || c.getContext('webgl'));
    } catch (e) { return false; }
  }

  function parseTable(raw) {
    if (!/^\d{1,2}$/.test(raw || '')) return null;
    var n = parseInt(raw, 10);
    return n >= 1 && n <= 99 ? n : null;
  }

  function show(el, text) { el.textContent = text; el.hidden = false; }

  function showFallback(msg) {
    $('status').hidden = true;
    show($('fallback'), msg);
  }

  function buildNav(dishes, currentId, table) {
    var nav = $('dish-nav');
    if (dishes.length < 2) return;
    dishes.forEach(function (d) {
      var a = document.createElement('a');
      var q = new URLSearchParams({ dish: d.id });
      if (table) q.set('table', String(table));
      a.href = '?' + q.toString();
      a.textContent = d.name;
      if (d.id === currentId) a.setAttribute('aria-current', 'true');
      nav.appendChild(a);
    });
    nav.hidden = false;
  }

  function loadViewerScript() {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.type = 'module';
      s.src = 'vendor/model-viewer.min.js';
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  // Resolves once the poster has loaded AND had a chance to paint (two frames),
  // so evaluating the 1 MB viewer script cannot delay the first meaningful paint.
  function afterPoster(img) {
    return new Promise(function (resolve) {
      function paint() { requestAnimationFrame(function () { requestAnimationFrame(function () { setTimeout(resolve, 0); }); }); }
      if (img.complete) return paint();
      img.addEventListener('load', paint, { once: true });
      img.addEventListener('error', paint, { once: true });
    });
  }

  function mountViewer(dish) {
    var status = $('status');
    var poster = $('poster');
    var mv = document.createElement('model-viewer');
    mv.setAttribute('src', dish.glb);
    if (dish.usdz) mv.setAttribute('ios-src', dish.usdz);
    mv.setAttribute('alt', dish.alt);
    mv.setAttribute('poster', dish.poster);
    mv.setAttribute('camera-controls', '');
    mv.setAttribute('touch-action', 'pan-y');
    mv.setAttribute('shadow-intensity', '1');
    mv.setAttribute('shadow-softness', '1');
    mv.setAttribute('environment-image', 'neutral');
    mv.setAttribute('interaction-prompt', 'auto');
    mv.setAttribute('ar', '');
    // Debug aid: ?ar=webxr or ?ar=scene-viewer forces one AR mode (whitelisted values only).
    var forced = params.get('ar');
    var modes = { 'webxr': 'webxr', 'scene-viewer': 'scene-viewer', 'quick-look': 'quick-look' };
    mv.setAttribute('ar-modes', modes[forced] || 'webxr scene-viewer quick-look');
    mv.setAttribute('ar-scale', 'fixed');
    mv.setAttribute('ar-placement', 'floor');
    mv.setAttribute('reveal', 'auto');
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      mv.setAttribute('auto-rotate', '');
    }

    var btn = document.createElement('button');
    btn.slot = 'ar-button';
    btn.type = 'button';
    btn.className = 'ar-button';
    btn.textContent = 'View on your table';
    btn.setAttribute('aria-label', 'View on your table: ' + dish.name + ' in augmented reality');
    mv.appendChild(btn);

    mv.addEventListener('load', function () {
      status.hidden = true;
      poster.hidden = true;
      if (!mv.canActivateAR) {
        show($('hint'), 'AR needs a phone or tablet. Scan the QR code on your table with your phone camera to place this dish on your table.');
      }
    });
    mv.addEventListener('error', function () {
      showFallback('The 3D model could not be loaded. You can still see the picture above.');
    });
    mv.addEventListener('ar-status', function (e) {
      if (e.detail.status === 'failed') {
        show($('hint'), 'AR could not start on this device. You can still rotate and zoom the 3D model.');
      }
    });
    $('viewer-wrap').insertBefore(mv, status);
    if (params.has('debug')) debugPanel(mv);
  }

  // ?debug shows what the browser reports about AR, plus the viewer's AR events and warnings.
  function debugPanel(mv) {
    var box = document.createElement('pre');
    box.id = 'debug';
    box.style.cssText = 'margin:1rem 0 0;padding:.75rem;background:#111;color:#9f9;font:12px/1.4 monospace;white-space:pre-wrap;word-break:break-all;border-radius:8px';
    $('hint').insertAdjacentElement('afterend', box);
    var log = function (t) { box.textContent += t + '\n'; };
    log('UA: ' + navigator.userAgent);
    log('ar-modes: ' + mv.getAttribute('ar-modes'));
    log('secure context: ' + window.isSecureContext);
    log('navigator.xr: ' + (navigator.xr ? 'yes' : 'no'));
    if (navigator.xr && navigator.xr.isSessionSupported) {
      navigator.xr.isSessionSupported('immersive-ar').then(function (ok) { log('immersive-ar supported: ' + ok); }, function (e) { log('immersive-ar check failed: ' + e); });
    }
    mv.addEventListener('load', function () { log('model loaded; canActivateAR=' + mv.canActivateAR); });
    mv.addEventListener('ar-status', function (e) { log('ar-status: ' + e.detail.status); });
    mv.addEventListener('ar-tracking', function (e) { log('ar-tracking: ' + e.detail.status); });
    ['warn', 'error'].forEach(function (k) {
      var orig = console[k];
      console[k] = function () { log(k + ': ' + Array.prototype.join.call(arguments, ' ')); orig.apply(console, arguments); };
    });
    window.addEventListener('hashchange', function () { log('hashchange: ' + location.hash); });
    mv.querySelector('button').addEventListener('click', function () { log('AR button tapped; arModes=' + mv.getAttribute('ar-modes')); });
  }

  function init(data) {
    var dishes = data.dishes;
    var id = params.get('dish');
    var dish = dishes.find(function (d) { return d.id === id; }) ||
               dishes.find(function (d) { return d.id === data.default; }) || dishes[0];
    var table = parseTable(params.get('table'));

    document.title = dish.name + ' | QR 3D Menu Demo';
    $('dish-name').textContent = dish.name;
    $('dish-desc').textContent = dish.description;
    if (table) show($('table-label'), 'Table ' + table);

    var poster = $('poster');
    poster.src = dish.poster;
    poster.alt = dish.alt + ' (preview picture)';

    buildNav(dishes, dish.id, table);

    if (!webglAvailable()) {
      showFallback('Your browser cannot show 3D models (WebGL is unavailable). Here is a picture of the dish instead. Try another browser or device to see it in 3D and AR.');
      return;
    }

    // Let the poster paint first so the 1 MB viewer script does not compete with it for bandwidth.
    afterPoster(poster).then(loadViewerScript).then(function () {
      mountViewer(dish);
    }).catch(function () {
      showFallback('The 3D viewer could not be loaded. Check your connection and try again.');
    });
  }

  fetch('dishes.json')
    .then(function (r) { if (!r.ok) throw new Error('dishes.json ' + r.status); return r.json(); })
    .then(init)
    .catch(function () {
      $('dish-name').textContent = 'Menu unavailable';
      showFallback('Sorry, the menu could not be loaded. Please try again.');
    });
})();
