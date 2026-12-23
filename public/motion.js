'use strict';
// Page motion for Gitpay. Entrances play once per page view; background refreshes never replay them.
var Motion = (function () {
  var NS = 'http://www.w3.org/2000/svg';
  var calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  function s(tag, attrs, text) { var e = document.createElementNS(NS, tag); for (var k in attrs) e.setAttribute(k, attrs[k]); if (text) e.textContent = text; return e; }

  /** The logo with the coin travelling along the branch. */
  function loader(label) {
    var box = el('div', 'loading');
    var d = 'M38.18 12.98A20 20 0 1 0 52 32H35';
    var svg = s('svg', { class: 'loader', width: 72, height: 72, viewBox: '0 0 64 64', 'aria-hidden': 'true' });
    svg.append(s('path', { class: 'ld-track', d: d }), s('path', { class: 'ld-run', pathLength: 100, d: d }), s('circle', { class: 'ld-node', cx: 48, cy: 19.4, r: 5.6 }), s('circle', { class: 'ld-coin', r: 7 }));
    var p = el('p', '', label); p.setAttribute('role', 'status');
    box.append(svg, p);
    return box;
  }

  /** Coins branch into a dev's vault, then on to the dev: what the product shows, as a commit graph. */
  function graph() {
    var svg = s('svg', { class: 'graph', viewBox: '0 0 430 220', 'aria-hidden': 'true' });
    var wires = ['M40 40C130 40 130 105 222 105', 'M40 105H222', 'M40 170C130 170 130 105 222 105', 'M258 105H372'];
    wires.forEach(function (d) { svg.append(s('path', { class: 'wire', d: d })); });
    [[0, 0], [1, 0.7], [2, 1.4], [0, 1.9], [2, 2.7], [3, 0.4], [3, 2.2]].forEach(function (p) {
      svg.append(s('circle', { class: 'pulse', r: 5, style: "offset-path:path('" + wires[p[0]] + "');animation-delay:" + p[1] + 's' }));
    });
    [40, 105, 170].forEach(function (y) { svg.append(s('circle', { class: 'node', cx: 40, cy: y, r: 13 }), s('circle', { cx: 40, cy: y, r: 5, fill: '#22e36f' })); });
    svg.append(s('rect', { class: 'vault', x: 222, y: 87, width: 36, height: 36, rx: 10 }), s('circle', { cx: 240, cy: 105, r: 6, fill: '#f3f8f4' }));
    svg.append(s('circle', { class: 'node', cx: 388, cy: 105, r: 17 }), s('circle', { cx: 388, cy: 100, r: 5, fill: '#8ff0b3' }), s('path', { d: 'M379 113a9 7 0 0 1 18 0z', fill: '#8ff0b3' }));
    svg.append(s('text', { x: 40, y: 210 }, 'Coins'), s('text', { x: 240, y: 146 }, 'Vault'), s('text', { x: 388, y: 146 }, 'Dev'));
    return svg;
  }

  function skeleton() {
    var box = el('div', 'list');
    for (var i = 0; i < 7; i++) {
      var r = el('div', 'skrow');
      [['36px', '36px', '50%'], [(120 + (i * 37) % 70) + 'px', '14px', ''], ['70px', '14px', ''], ['90px', '14px', '']].forEach(function (d, n) {
        var b = el('span', 'sk'); b.style.width = d[0]; b.style.height = d[1]; if (d[2]) b.style.borderRadius = d[2]; if (n === 2) b.style.marginLeft = 'auto'; r.append(b);
      });
      box.append(r);
    }
    var t = el('div', 'sr', 'Loading the list'); t.setAttribute('role', 'status'); box.append(t);
    return box;
  }

  function stagger(nodes) {
    nodes.forEach(function (n, i) {
      n.style.setProperty('--i', i); n.classList.add('enter');
      n.addEventListener('animationend', function (e) { if (e.target === n) n.classList.remove('enter'); });
    });
  }

  /** Counts a figure up to its value, then restores the exact text. */
  function count(node) {
    var end = node.textContent, m = end.match(/^([\d,]+(?:\.\d+)?)(.*)$/);
    if (!m || calm.matches) return;
    var to = parseFloat(m[1].replace(/,/g, '')), dec = (m[1].split('.')[1] || '').length, t0 = null;
    if (!to) return;
    node.style.fontVariantNumeric = 'tabular-nums';
    requestAnimationFrame(function tick(t) {
      if (t0 === null) t0 = t;
      var k = Math.min(1, (t - t0) / 900);
      if (k >= 1 || calm.matches || !node.isConnected) { node.textContent = end; return; }
      node.textContent = (to * (1 - Math.pow(1 - k, 4))).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec }) + m[2];
      requestAnimationFrame(tick);
    });
    setTimeout(function () { node.textContent = end; }, 1500); // a hidden tab pauses frames
  }

  function enter(root) {
    stagger(Array.prototype.slice.call(root.querySelectorAll('.tile, .card')).slice(0, 12));
    root.querySelectorAll('.tile .v').forEach(count);
  }
  function rows(root, from) { stagger(Array.prototype.slice.call(root.querySelectorAll('.row')).slice(from || 0, (from || 0) + 12)); }
  function claimed(box) { box.classList.add('just'); setTimeout(function () { box.classList.remove('just'); }, 1600); }

  document.addEventListener('pointermove', function (e) {
    var c = e.target.closest && e.target.closest('.tile, .card');
    if (!c || e.pointerType === 'touch') return;
    var r = c.getBoundingClientRect();
    c.style.setProperty('--mx', (e.clientX - r.left) + 'px'); c.style.setProperty('--my', (e.clientY - r.top) + 'px');
  }, { passive: true });

  return { loader: loader, graph: graph, skeleton: skeleton, enter: enter, rows: rows, claimed: claimed };
})();
