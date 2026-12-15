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
    var nav = $('dish-nav'), list = $('dish-list');
    if (dishes.length < 2) return;
    dishes.forEach(function (d) {
      var li = document.createElement('li');
      var a = document.createElement('a');
      var q = new URLSearchParams({ dish: d.id });
      if (table) q.set('table', String(table));
      a.className = 'md-list-item';
      a.href = '?' + q.toString();
      var text = document.createElement('span'); text.className = 'md-list-item__text';
      var headline = document.createElement('span'); headline.className = 'md-list-item__headline'; headline.textContent = d.name;
      text.appendChild(headline); a.appendChild(text);
      if (d.id === currentId) {
        a.setAttribute('aria-current', 'true');
        var now = document.createElement('span'); now.className = 'md-list-item__trailing'; now.textContent = 'Viewing';
        a.appendChild(now);
      }
      li.appendChild(a); list.appendChild(li);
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
    // Same framing as the poster (tools/make-posters.mjs), a little wider than "auto" so the AR button never covers the dish.
    mv.setAttribute('camera-orbit', '0deg 75deg 125%');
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
    btn.className = 'ar-button md-button md-button--filled';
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
        show($('hint'), 'AR could not start (WebXR session failed). You can still rotate and zoom the 3D model.');
      }
    });
    // model-viewer logs this warning when Scene Viewer (Android) cannot be opened.
    var warn = console.warn;
    console.warn = function () {
      if (/present in AR with Scene Viewer/.test(String(arguments[0]))) {
        show($('hint'), 'AR could not open on this phone (Scene Viewer failed). Check that Google Play Services for AR and the Google app are installed and up to date.');
      }
      return warn.apply(console, arguments);
    };
    $('viewer-wrap').insertBefore(mv, status);
    if (params.has('debug')) debugViewer(mv);
  }

  var APP_VERSION = 'app-5';

  // ?debug shows what the browser reports about AR, plus the viewer's AR events, warnings and errors.
  // It is created at page start so it also works when the viewer itself fails to load.
  var debugLog = function () {};
  function startDebug() {
    var box = document.createElement('pre');
    box.id = 'debug';
    box.style.cssText = 'margin:1rem;padding:.75rem;background:#111;color:#9f9;font:12px/1.4 monospace;white-space:pre-wrap;word-break:break-all;border-radius:8px';
    document.querySelector('main').appendChild(box);
    debugLog = function (t) { box.textContent += t + '\n'; };
    debugLog('version: ' + APP_VERSION);
    debugLog('UA: ' + navigator.userAgent);
    debugLog('secure context: ' + window.isSecureContext + '; navigator.xr: ' + (navigator.xr ? 'yes' : 'no'));
    if (navigator.xr && navigator.xr.isSessionSupported) {
      navigator.xr.isSessionSupported('immersive-ar').then(function (ok) { debugLog('immersive-ar supported: ' + ok); }, function (e) { debugLog('immersive-ar check failed: ' + e); });
    }
    ['warn', 'error'].forEach(function (k) {
      var orig = console[k];
      console[k] = function () { debugLog('console.' + k + ': ' + Array.prototype.join.call(arguments, ' ')); orig.apply(console, arguments); };
    });
    window.addEventListener('error', function (e) { debugLog('window error: ' + e.message + ' @' + (e.filename || '') + ':' + (e.lineno || '')); });
    window.addEventListener('unhandledrejection', function (e) { debugLog('unhandled rejection: ' + (e.reason && (e.reason.stack || e.reason.message) || e.reason)); });
    window.addEventListener('hashchange', function () { debugLog('hashchange: ' + location.hash); });
    window.addEventListener('pagehide', function () { debugLog('pagehide (page left)'); });
    document.addEventListener('visibilitychange', function () { debugLog('visibility: ' + document.visibilityState); });
  }

  function debugViewer(mv) {
    debugLog('ar-modes: ' + mv.getAttribute('ar-modes'));
    mv.addEventListener('load', function () { debugLog('model loaded; canActivateAR=' + mv.canActivateAR); });
    mv.addEventListener('ar-status', function (e) { debugLog('ar-status: ' + e.detail.status); });
    mv.addEventListener('ar-tracking', function (e) { debugLog('ar-tracking: ' + e.detail.status); });
    var btn = mv.querySelector('button');
    btn.addEventListener('click', function () {
      debugLog('AR button tapped; canActivateAR=' + mv.canActivateAR);
      setTimeout(function () {
        // The viewer keeps its Scene Viewer / Quick Look anchor behind a private symbol.
        var key = Object.getOwnPropertySymbols(mv).filter(function (s) { return s.description === 'arAnchor'; })[0];
        var a = key && mv[key];
        var href = a && a.getAttribute('href');
        debugLog(href ? 'anchor href: ' + decodeURIComponent(href) : 'no AR anchor href was set (WebXR mode or nothing launched)');
      }, 150);
    });
  }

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
    if (params.has('debug')) startDebug();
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
