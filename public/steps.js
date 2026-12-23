'use strict';
// "How it works": five small scenes joined by one branch line, played in turn while they are on screen.
// The markup is each scene's finished picture. Motion is added in steps.css, only on the active card.
var Steps = (function () {
  var EACH = 5200;
  function coin(x, y, r, cls) { return '<g transform="translate(' + x + ' ' + y + ')"><g class="' + (cls || '') + '"><circle r="' + r + '" fill="#f4c64f"/><circle r="' + r * 0.76 + '" fill="#ffdd7d"/><text y="' + r * 0.36 + '" font-size="' + r + '" font-weight="700" fill="#a87608" text-anchor="middle">Q</text></g></g>'; }
  function face(x, y, r, cls) { return '<g transform="translate(' + x + ' ' + y + ')"><g class="' + (cls || '') + '"><circle r="' + r + '" fill="#17291f" stroke="#3a6b50" stroke-width="2"/><circle cy="' + -r * 0.2 + '" r="' + r * 0.32 + '" fill="#8ff0b3"/><path d="M' + -r * 0.54 + ' ' + r * 0.66 + 'a' + r * 0.54 + ' ' + r * 0.5 + ' 0 0 1 ' + r * 1.08 + ' 0z" fill="#8ff0b3"/></g></g>'; }
  function tick(x, y, r, cls) { return '<g transform="translate(' + x + ' ' + y + ')"><g class="' + (cls || '') + '"><circle r="' + r + '" fill="#22e36f"/><path d="M' + -r * 0.42 + ' 0l' + r * 0.3 + ' ' + r * 0.34 + 'l' + r * 0.56 + ' ' + -r * 0.66 + '" fill="none" stroke="#04170b" stroke-width="' + r * 0.24 + '" stroke-linecap="round" stroke-linejoin="round"/></g></g>'; }
  function dots(path, n, cls) { var s = ''; for (var i = 0; i < n; i++) s += '<circle class="fee ' + (cls || '') + '" r="4" style="offset-path:path(\'' + path + '\');--n:' + i + '"/>'; return s; }
  function tile(x, y, icon, cls) { return '<g transform="translate(' + x + ' ' + y + ')"><g class="' + cls + '"><rect x="-27" y="-27" width="54" height="54" rx="14" fill="#0b1f15" stroke="#22e36f" stroke-width="2"/><g transform="translate(-13 -13) scale(1.083)" fill="none" stroke="#8ff0b3" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + ICONS[icon] + '</g></g></g>'; }

  var bars = [[34, 16], [30, 14], [38, 26], [50, 18], [44, 14], [60, 24], [74, 28]].map(function (b, i) {
    var x = 44 + i * 26, down = i === 1 || i === 4;
    return '<g class="candle" style="--n:' + i + '"><path d="M' + x + ' ' + (92 - b[0] - 6) + 'v' + (b[1] + 12) + '" stroke="' + (down ? '#ff8a75' : '#22e36f') + '" stroke-width="2" opacity=".5"/><rect x="' + (x - 7) + '" y="' + (92 - b[0]) + '" width="14" height="' + b[1] + '" rx="3" fill="' + (down ? '#ff8a75' : '#22e36f') + '"/></g>' +
      '<circle class="fee drop" r="4" style="offset-path:path(\'M' + x + ' ' + (92 - b[0] + b[1]) + 'V112H240\');--n:' + i + '"/>';
  }).join('');
  var burst = ''; for (var i = 0; i < 10; i++) { var a = i / 10 * 6.283; burst += '<circle class="spark" r="3" fill="#22e36f" style="--x:' + (Math.cos(a) * 46).toFixed(1) + 'px;--y:' + (Math.sin(a) * 46).toFixed(1) + 'px"/>'; }

  var LIST = [
    ['A coin launches', 'Someone launches a coin on Pump.fun and points its fees at a GitHub account. They don\u2019t need to ask.',
      '<path class="link" d="M92 52H148" pathLength="100"/>' + coin(62, 52, 26, 's-spin') + face(178, 52, 26, 's-in') + tick(199, 33, 10, 's-tick') + dots('M92 52H148', 3, 'hop')],
    ['People trade it', 'Every buy and sell pays a small creator fee.', bars],
    ['The fees pile up', 'They collect in a vault tied to that GitHub account. Most devs never notice.',
      '<rect x="44" y="10" width="88" height="84" rx="16" fill="#0b1812" stroke="#22e36f" stroke-width="2.5"/><clipPath id="stepvault"><rect x="49" y="15" width="78" height="74" rx="11"/></clipPath><g clip-path="url(#stepvault)"><path class="level" d="M29 34q10 -6 20 0t20 0 20 0 20 0 20 0 20 0V100H29z" fill="#22e36f" fill-opacity=".28"/></g><text x="88" y="62" font-size="21" font-weight="700" fill="#ecf3ee" text-anchor="middle">SOL</text>' +
      dots('M0 112H76Q88 112 88 100V76', 5, 'into') + face(186, 54, 24) + '<g fill="#8ea197" font-weight="700"><text class="zed" x="208" y="34" font-size="11" style="--n:0">z</text><text class="zed" x="216" y="24" font-size="14" style="--n:1">z</text></g>'],
    ['You check here', 'Type your GitHub name. We read the vault and show what you\u2019re owed.',
      '<rect class="field" x="22" y="8" width="196" height="34" rx="10" fill="#060a08" stroke="#22e36f" stroke-width="2"/><g transform="translate(32 17) scale(.68)" fill="none" stroke="#8ff0b3" stroke-width="2.6" stroke-linecap="round">' + ICONS.search + '</g><text class="typed" x="56" y="30" font-size="14" font-weight="500" fill="#ecf3ee">@your-name</text><rect class="caret" x="136" y="17" width="2" height="16" fill="#22e36f"/>' +
      '<g class="found"><rect x="22" y="52" width="196" height="42" rx="10" fill="#0b1f15" stroke="#1f7a49" stroke-width="2"/>' + face(46, 73, 13) + '<text x="68" y="78" font-size="16" font-weight="700" fill="#ecf3ee">41.80 SOL</text></g>' + tick(197, 73, 10, 's-tick late')],
    ['You get paid', 'Claim on Pump.fun, then sell the SOL and withdraw to your bank.',
      '<path class="link" d="M88 50H152" pathLength="100"/>' + tile(60, 50, 'wallet', 's-in') + tile(180, 50, 'landmark', 's-bank') + coin(0, 0, 9, 'ride').replace('transform="translate(0 0)"', '') + coin(0, 0, 9, 'ride two').replace('transform="translate(0 0)"', '') + '<g transform="translate(180 50)">' + burst + '</g>' + tick(203, 27, 10, 's-tick late')]];

  function scene(inner, n) {
    var last = n === 5, box = document.createElement('div');
    box.className = 'scene'; box.setAttribute('aria-hidden', 'true');
    box.innerHTML = '<svg viewBox="0 0 240 132"><path class="rail" d="M' + (n === 1 ? 24 : 0) + ' 112H' + (last ? 214 : 240) + '"/><path class="rail lit" pathLength="100" d="M' + (n === 1 ? 24 : 0) + ' 112H' + (last ? 214 : 240) + '"/>' + inner +
      '<g class="commit"><circle cx="24" cy="112" r="12"/><text x="24" y="116.5" font-size="13" font-weight="700" text-anchor="middle">' + n + '</text></g></svg>';
    return box;
  }

  /** The row of steps, plus its own play and pause button. */
  function row() {
    var calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var at = 0, t = 0, last = 0, wanted = !calm, seen = false, running = false;
    var items = LIST.map(function (s, i) {
      return h('li', null, h('button', { type: 'button', class: 'step', onclick: function () { pick(i); if (!calm) { wanted = true; run(); } } }, scene(s[2], i + 1),
        h('span', { class: 'words' }, h('b', { text: s[0] }), h('span', { text: s[1] })), h('span', { class: 'time', 'aria-hidden': 'true' }, h('i'))));
    });
    var btn = h('button', { type: 'button', class: 'btn stepplay', onclick: function () { wanted = !wanted; run(); } });
    function label() { btn.textContent = wanted ? 'Pause' : 'Play'; btn.setAttribute('aria-label', (wanted ? 'Pause' : 'Play') + ' the steps'); }
    function pick(i) {
      at = i; t = 0;
      items.forEach(function (li, n) {
        li.classList.remove('on'); li.classList.toggle('done', n < i);
        if (n === i) { void li.offsetWidth; li.classList.add('on'); li.firstChild.setAttribute('aria-current', 'step'); } else li.firstChild.removeAttribute('aria-current');
        li.querySelector('.time i').style.transform = 'scaleX(' + (n < i ? 1 : 0) + ')';
      });
    }
    function run() { label(); list.classList.toggle('held', !wanted); if (wanted && seen && !running) { running = true; last = 0; requestAnimationFrame(tock); } }
    function tock(now) {
      if (!wanted || !seen || !list.isConnected) { running = false; return; }
      if (last) t += Math.min(100, now - last);
      last = now;
      if (t >= EACH) pick((at + 1) % LIST.length);
      items[at].querySelector('.time i').style.transform = 'scaleX(' + Math.min(1, t / EACH) + ')';
      requestAnimationFrame(tock);
    }
    var list = h.apply(null, ['ol', { class: 'steprow' }].concat(items));
    pick(0); label();
    if (window.IntersectionObserver) new IntersectionObserver(function (es) {
      var now = es[es.length - 1].isIntersecting;
      if (now && !seen && !calm) pick(at); // start the scene from the top, not half way through
      seen = now; run();
    }, { threshold: 0.3 }).observe(list); else { seen = true; run(); }
    return { list: list, button: calm ? null : btn };
  }

  /** Pictures for the two "which one are you" cards. */
  function art(kind) {
    var box = document.createElement('div'); box.className = 'pathart'; box.setAttribute('aria-hidden', 'true');
    var lines = ['M44 26H78Q96 26 96 44V54Q96 68 112 68H128', 'M44 68H128', 'M44 110H78Q96 110 96 92V82Q96 68 112 68H128'];
    box.innerHTML = '<svg viewBox="0 0 200 136">' + (kind === 'dev'
      ? lines.map(function (d) { return '<path class="rail" d="' + d + '"/>'; }).join('') + lines.map(function (d, i) { return '<circle class="fee loop" r="4" style="offset-path:path(\'' + d + '\');--n:' + i + '"/><circle class="fee loop" r="4" style="offset-path:path(\'' + d + '\');--n:' + (i + 3) + '"/>'; }).join('') + coin(28, 26, 15) + coin(28, 68, 15) + coin(28, 110, 15) + '<g transform="translate(156 68)"><circle class="halo" r="28"/></g>' + face(156, 68, 28)
      : '<path class="rail" d="M52 92H142"/>' + coin(30, 92, 20) + face(166, 92, 22) + dots('M52 92H142', 2, 'loop slow') + '<g class="note1"><rect x="116" y="14" width="74" height="36" rx="10" fill="#0b1f15" stroke="#1f7a49" stroke-width="2"/><path d="M158 49l8 10 5 -10z" fill="#1f7a49"/><path d="M128 27h50M128 37h30" stroke="#8ff0b3" stroke-width="4" stroke-linecap="round"/></g><g class="plane" fill="#22e36f"><path d="M-11 -7L12 0L-11 7L-6 0Z"/></g>') + '</svg>';
    return box;
  }
  return { row: row, art: art };
})();
