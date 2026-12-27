/* Runs before ES modules. Minimal, feature-detected shims for legacy Android WebView.
   No effect in modern WebViews. Not a replacement for a modern JS engine. */
(function () {
  function define(target, key, value) {
    if (typeof target[key] === 'undefined') {
      try { Object.defineProperty(target, key, { value: value, writable: true, configurable: true }); } catch (_) { target[key] = value; }
    }
  }
  define(window, 'globalThis', window);
  define(Object, 'fromEntries', function (entries) {
    var result = {};
    Array.from(entries).forEach(function (pair) {
      Object.defineProperty(result, pair[0], { value: pair[1], configurable: true, enumerable: true, writable: true });
    });
    return result;
  });
  define(Promise, 'allSettled', function (values) {
    return Promise.all(Array.from(values).map(function (p) {
      return Promise.resolve(p).then(function (v) { return { status: 'fulfilled', value: v }; },
        function (e) { return { status: 'rejected', reason: e }; });
    }));
  });
  define(Promise.prototype, 'finally', function (handler) {
    if (typeof handler !== 'function') return this.then(handler, handler);
    var C = this.constructor || Promise;
    return this.then(function (v) { return C.resolve(handler()).then(function () { return v; }); },
      function (e) { return C.resolve(handler()).then(function () { throw e; }); });
  });
  define(Array.prototype, 'flatMap', function (fn, thisArg) {
    var result = [];
    this.forEach(function (x, i, array) {
      var out = fn.call(thisArg, x, i, array);
      if (Array.isArray(out)) out.forEach(function (v) { result.push(v); });
      else result.push(out);
    });
    return result;
  });
  define(String.prototype, 'matchAll', function (pattern) {
    if (!(pattern instanceof RegExp)) pattern = new RegExp(pattern, 'g');
    if (!pattern.global) throw new TypeError('Global regular expression required');
    var next = new RegExp(pattern.source, pattern.flags), text = String(this);
    next.lastIndex = pattern.lastIndex;
    var finished = false;
    var iterator = { next: function () {
      if (finished) return { done: true };
      var match = next.exec(text);
      if (!match) { finished = true; return { done: true }; }
      if (match[0] === '') next.lastIndex++;
      return { value: match, done: false };
    } };
    if (typeof Symbol !== 'undefined') iterator[Symbol.iterator] = function () { return this; };
    return iterator;
  });
  define(window, 'queueMicrotask', function (fn) { Promise.resolve().then(fn).catch(function (e) { setTimeout(function () { throw e; }, 0); }); });
  if (!window.ResizeObserver) {
    // Small polling fallback only while observed elements exist, never while hidden.
    window.ResizeObserver = function (callback) {
      var observer = this, nodes = [], timer = null;
      function tick() {
        if (document.hidden) return;
        var entries = [];
        nodes.forEach(function (item) {
          var w = item.node.clientWidth, h = item.node.clientHeight;
          if (w !== item.w || h !== item.h) {
            item.w = w; item.h = h;
            entries.push({ target: item.node, contentRect: { width: w, height: h } });
          }
        });
        if (entries.length) callback(entries, observer);
      }
      observer.observe = function (node) {
        if (!nodes.some(function (item) { return item.node === node; })) nodes.push({ node: node, w: -1, h: -1 });
        if (timer === null) timer = setInterval(tick, 400);
        tick();
      };
      observer.unobserve = function (node) {
        nodes = nodes.filter(function (item) { return item.node !== node; });
        if (!nodes.length) observer.disconnect();
      };
      observer.disconnect = function () { nodes = []; if (timer !== null) clearInterval(timer); timer = null; };
    };
  }
  // Inform native code on a WebView where module scripts cannot execute. Timeout also catches parse errors.
  if (!('noModule' in document.createElement('script'))) {
    document.documentElement.setAttribute('data-legacy-modules', 'unsupported');
  }
})();
