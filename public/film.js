'use strict';
// The explainer film: one unbroken camera move along a git branch, following a coin's fees from launch to payout.
// draw() depends only on the time, so the same code plays on the site and renders the video file.
var Film = (function () {
  var W = 1280, H = 720, LEN = 27, LINE = 560;
  var STEPS = [
    [0, 'A coin launches', 'Someone launches a coin on Pump.fun and points its fees at a GitHub account. They don\u2019t need to ask.'],
    [5.4, 'People trade it', 'Every buy and sell pays a small creator fee.'],
    [10.8, 'The fees pile up', 'They collect in a vault tied to that GitHub account. Most devs never notice.'],
    [16.2, 'You check here', 'Type your GitHub name. We read the vault and show what you\u2019re owed.'],
    [21.2, 'You get paid', 'Claim on Pump.fun, then sell the SOL and withdraw to your bank.']];
  var G = '#22e36f', INK = '#ecf3ee', DIM = '#8ea197', PANEL = '#0c1510', EDGE = '#24392d';

  function clamp(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function ease(x) { x = clamp(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }
  function out(x) { return 1 - Math.pow(1 - clamp(x), 3); }
  function spring(x) { x = clamp(x); return 1 - Math.pow(2, -9 * x) * Math.cos(x * 9); }
  function mix(a, b, k) { return a + (b - a) * k; }

  function draw(c, t, w, h, captions) {
    c.save();
    c.setTransform(w / W, 0, 0, h / H, 0, 0);
    c.fillStyle = '#060a08'; c.fillRect(0, 0, W, H);
    // camera: rests on each stage, glides between them
    var cam = 0;
    for (var i = 1; i < 5; i++) cam += W * ease((t - (STEPS[i][0] - 0.55)) / 1.1);
    var glow = c.createRadialGradient(W * 0.72, 120, 20, W * 0.72, 120, 620);
    glow.addColorStop(0, 'rgba(34,227,111,.17)'); glow.addColorStop(1, 'rgba(34,227,111,0)');
    c.fillStyle = glow; c.fillRect(0, 0, W, H);
    dots(c, cam);
    c.save(); c.translate(-cam, 0);
    line(c, cam, t);
    if (cam < W) launch(c, 0, t);
    if (cam > 0 && cam < W * 2) trades(c, W, t - STEPS[1][0]);
    if (cam > W && cam < W * 3) vault(c, W * 2, t - STEPS[2][0]);
    if (cam > W * 2 && cam < W * 4) check(c, W * 3, t - STEPS[3][0]);
    if (cam > W * 3) paid(c, W * 4, t - STEPS[4][0]);
    c.restore();
    if (captions) caption(c, t);
    var f = Math.max(clamp(1 - t / 0.4), clamp((t - (LEN - 0.45)) / 0.45)); // soft loop point
    if (f > 0) { c.fillStyle = 'rgba(6,10,8,' + f + ')'; c.fillRect(0, 0, W, H); }
    c.restore();
  }

  function text(c, s, x, y, size, color, weight, align, mono) {
    c.font = (weight || 500) + ' ' + size + 'px ' + (mono ? '"DM Mono",ui-monospace,monospace' : '"DM Sans",system-ui,sans-serif');
    c.fillStyle = color || INK; c.textAlign = align || 'left'; c.textBaseline = 'middle'; c.fillText(s, x, y);
  }
  function box(c, x, y, w, h, r, fill, stroke, lw) {
    c.beginPath(); c.roundRect(x, y, w, h, r);
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw || 2; c.stroke(); }
  }
  function disc(c, x, y, r, fill) { c.beginPath(); c.arc(x, y, Math.max(0, r), 0, 7); c.fillStyle = fill; c.fill(); }
  function at(c, x, y, s, a, fn) { if (a <= 0 || s <= 0) return; c.save(); c.globalAlpha *= clamp(a); c.translate(x, y); c.scale(s, s); fn(); c.restore(); }
  function coin(c, x, y, r, spin) {
    c.save(); c.translate(x, y); c.scale(Math.max(0.12, Math.abs(Math.cos(spin || 0))), 1);
    disc(c, 0, 0, r, '#f4c64f'); disc(c, 0, 0, r * 0.76, '#ffdd7d');
    c.fillStyle = '#b8860f'; c.font = '700 ' + r * 1.05 + 'px "DM Sans",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('Q', 0, r * 0.06);
    c.restore();
  }
  function fee(c, x, y, r) { disc(c, x, y, r * 2.1, 'rgba(34,227,111,.16)'); disc(c, x, y, r, G); }
  function face(c, x, y, r, asleep) {
    disc(c, x, y, r, '#17291f'); c.lineWidth = 3; c.strokeStyle = '#3a6b50'; c.stroke();
    disc(c, x, y - r * 0.18, r * 0.34, '#8ff0b3');
    c.save(); c.beginPath(); c.arc(x, y, r - 3, 0, 7); c.clip(); disc(c, x, y + r * 0.86, r * 0.66, '#8ff0b3'); c.restore();
    if (asleep) for (var i = 0; i < 3; i++) { var k = (asleep * 0.6 + i / 3) % 1; c.globalAlpha = Math.sin(k * Math.PI); text(c, 'z', x + r * 0.8 + k * 34, y - r * 0.7 - k * 46, 16 + k * 16, DIM, 700); c.globalAlpha = 1; }
  }
  function logo(c, x, y, s, k) {
    c.save(); c.translate(x, y); c.scale(s / 64, s / 64); c.translate(-32, -32);
    c.lineWidth = 7; c.lineCap = c.lineJoin = 'round'; c.strokeStyle = G;
    c.beginPath(); c.arc(32, 32, 20, -1.257, -6.283, true); c.lineTo(35, 32); c.setLineDash([125 * k, 300]); if (k > 0) c.stroke(); c.setLineDash([]);
    disc(c, 48, 19.4, 5.6 * clamp(k * 4), G); disc(c, 33, 32, 7 * clamp((k - 0.8) * 5), '#f3f8f4'); c.restore();
  }
  function dots(c, cam) {
    c.fillStyle = 'rgba(143,240,179,.07)';
    for (var x = -((cam * 0.35) % 64); x < W; x += 64) for (var y = 40; y < H; y += 64) c.fillRect(x, y, 2.5, 2.5);
  }
  // the branch everything travels along
  function line(c, cam, t) {
    var end = Math.min(W * 5 - 230, cam + W * clamp(0.2 + t * 0.9));
    c.strokeStyle = '#1f4631'; c.lineWidth = 5; c.lineCap = 'round';
    c.beginPath(); c.moveTo(-40, LINE); c.lineTo(end, LINE); c.stroke();
    for (var s = 0; s < 5; s++) { var x = s * W + 90; if (x < end) { disc(c, x, LINE, 13, '#060a08'); c.lineWidth = 5; c.strokeStyle = s * W <= cam + 5 ? G : '#1f4631'; c.stroke(); } }
  }

  function launch(c, x, t) {
    var a = spring((t - 0.35) / 1.1);
    at(c, x + 640, mix(420, 300, out((t - 0.35) / 0.8)), 0.8 + 0.2 * a, out((t - 0.35) / 0.5), function () {
      box(c, -270, -150, 540, 300, 28, PANEL, EDGE, 3);
      coin(c, -180, -66, 50, (1 - out((t - 0.5) / 1.6)) * 12);
      text(c, 'QUEUE', -106, -84, 40, INK, 700); text(c, 'Tiny Queue', -106, -44, 24, DIM);
      c.fillStyle = EDGE; c.fillRect(-270, 16, 540, 3);
      text(c, 'Creator fees go to', -232, 56, 22, DIM);
      var k = out((t - 1.9) / 0.6);
      at(c, 0, 0, 1, k, function () {
        box(c, -232, 76 + (1 - k) * 18, 300, 52, 26, '#0b1f15', '#1f7a49', 2.5);
        face(c, -204, 102 + (1 - k) * 18, 17); text(c, '@sample-dev', -174, 103 + (1 - k) * 18, 24, '#8ff0b3', 600);
      });
      var p = clamp((t - 2.7) / 0.35);
      if (p > 0) at(c, 176, 102, spring((t - 2.7) / 0.7), p, function () { disc(c, 0, 0, 24, G); c.strokeStyle = '#04170b'; c.lineWidth = 5; c.lineCap = c.lineJoin = 'round'; c.beginPath(); c.moveTo(-10, 1); c.lineTo(-3, 8); c.lineTo(11, -8); c.stroke(); });
    });
    var go = (t - 3.4) / 1.6; // the coin drops onto the branch and rolls off to the market
    if (go > 0) { var d = clamp(go * 2.4), roll = ease((go - 0.35) / 0.65); coin(c, x + mix(460, 1380, roll), mix(230, LINE - 26, d * d), 26, roll * 9); }
  }

  var CANDLES = [[0, 34], [34, 22], [22, 70], [70, 104], [104, 88], [88, 142], [142, 176], [176, 150], [150, 214], [214, 262]];
  function trades(c, x, t) {
    at(c, x + 640, 300, 1, out((t + 0.2) / 0.5), function () {
      box(c, -400, -190, 800, 400, 28, PANEL, EDGE, 3);
      coin(c, -346, -140, 24, 0); text(c, 'QUEUE', -310, -139, 26, INK, 700);
      for (var g = 0; g < 4; g++) { c.fillStyle = 'rgba(143,240,179,.06)'; c.fillRect(-370, -70 + g * 72, 740, 2); }
    });
    CANDLES.forEach(function (k, i) {
      var s = (t - 0.5 - i * 0.36) / 0.34, cx = x + 316 + i * 72, base = 468, up = k[1] >= k[0];
      if (s <= 0) return;
      var now = mix(k[0], k[1], out(s)), top = base - Math.max(k[0], now), hh = Math.max(5, Math.abs(now - k[0])), col = up ? G : '#ff8a75';
      c.fillStyle = col; c.globalAlpha = 0.5; c.fillRect(cx - 1.5, top - 12, 3, hh + 24); c.globalAlpha = 1; box(c, cx - 17, top, 34, hh, 6, col);
      var f = (s - 0.8) / 2.1; // each trade sheds a fee that drops to the branch
      if (f > 0) { var d = clamp(f * 2.2), r = ease((f - 0.4) / 0.6); fee(c, cx + r * 900, mix(top + hh / 2, LINE, d * d), 9); }
      if (s > 0 && s < 2.4) { c.globalAlpha = clamp(2.4 - s); text(c, up ? 'buy' : 'sell', cx, top - 30 - out(s / 2) * 10, 17, col, 600, 'center'); c.globalAlpha = 1; }
    });
  }

  function vault(c, x, t) {
    var fill = clamp((t - 0.3) / 3.9), vx = x + 500, vy = 296;
    for (var i = 0; i < 16; i++) { // fees roll in along the branch and hop into the vault
      var s = (t + 0.5 - i * 0.27) / 1.25; if (s <= 0 || s >= 1) continue;
      var r = clamp(s / 0.6), j = clamp((s - 0.6) / 0.4);
      fee(c, mix(x - 90, vx, r), j ? mix(LINE, vy - 40, j) - Math.sin(j * Math.PI) * 60 * (1 - j) : LINE, 9 * (1 - j * 0.5));
    }
    var pulse = 1 + 0.012 * Math.sin(t * 11) * (fill < 1 ? 1 : 0);
    at(c, vx, vy, pulse, out((t + 0.4) / 0.5), function () {
      box(c, -190, -170, 380, 340, 40, '#0b1812', G, 5);
      c.save(); c.beginPath(); c.roundRect(-172, -152, 344, 304, 26); c.clip();
      var lv = 152 - 304 * 0.82 * out(fill);
      c.fillStyle = 'rgba(34,227,111,.20)'; c.beginPath(); c.moveTo(-172, 160); c.lineTo(-172, lv);
      for (var wx = -172; wx <= 186; wx += 14) c.lineTo(wx, lv + Math.sin(wx / 34 + t * 3.2) * 6);
      c.lineTo(186, 160); c.fill(); c.restore();
      text(c, 'Vault', 0, -106, 24, DIM, 600, 'center');
      text(c, (41.8 * out(fill)).toFixed(2), 0, -16, 78, INK, 700, 'center'); text(c, 'SOL', 0, 50, 30, G, 700, 'center');
    });
    at(c, x + 950, 296, 1, out((t - 1.3) / 0.6), function () { face(c, 0, -20, 74, t); text(c, '@sample-dev', 0, 88, 28, INK, 600, 'center'); text(c, 'hasn\u2019t noticed', 0, 124, 22, DIM, 500, 'center'); });
  }

  function check(c, x, t) {
    var name = '@sample-dev', n = Math.floor(clamp((t - 0.8) / 1.1) * name.length), found = (t - 2.35) / 0.7;
    at(c, x + 640, 300, 1, out((t + 0.3) / 0.5), function () {
      box(c, -390, -210, 780, 420, 28, PANEL, EDGE, 3);
      logo(c, -336, -156, 58, 1); text(c, 'Git', -296, -155, 36, INK, 700); text(c, 'pay', -244, -155, 36, G, 700);
      box(c, -350, -104, 700, 72, 16, '#060a08', t > 0.6 && found < 0 ? G : EDGE, 3);
      text(c, n ? name.slice(0, n) : 'Your GitHub name', -322, -67, 30, n ? INK : '#6f8378', 500);
      if (n && found < 0 && t % 0.7 < 0.4) { c.font = '500 30px "DM Sans",sans-serif'; c.fillStyle = G; c.fillRect(-316 + c.measureText(name.slice(0, n)).width, -84, 3, 34); }
      box(c, 210, -92, 128, 48, 12, G); text(c, 'Check', 274, -67, 23, '#04170b', 700, 'center');
      if (found > 0) at(c, 0, 86 + (1 - out(found)) * 30, 1, found, function () {
        box(c, -350, -84, 700, 168, 20, '#0b1f15', '#1f7a49', 3); face(c, -278, 0, 46);
        text(c, (41.8 * out((t - 2.4) / 1)).toFixed(2) + ' SOL', -206, -20, 46, INK, 700); text(c, 'waiting for you', -206, 28, 24, '#8ff0b3');
        var press = t > 4 && t < 4.25 ? 0.94 : 1; at(c, 236, 0, press, 1, function () { box(c, -84, -32, 168, 64, 16, G); text(c, 'Claim', 0, 1, 26, '#04170b', 700, 'center'); });
      });
    });
    var m = ease((t - 2.9) / 1.0); // the pointer finds the button
    if (t > 2.6) at(c, x + mix(1130, 890, m), mix(660, 404, m), t > 4 && t < 4.25 ? 0.88 : 1, (t - 2.6) / 0.3, function () { c.beginPath(); [[0, 0], [0, 40], [10, 31], [17, 46], [25, 42], [18, 28], [31, 27]].forEach(function (p, i) { if (i) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); }); c.closePath(); c.fillStyle = '#fff'; c.fill(); c.lineWidth = 3; c.strokeStyle = '#060a08'; c.stroke(); });
  }

  function paid(c, x, t) {
    var stops = [['Vault', 300], ['Your wallet', 640], ['Your bank', 980]], go = ease((t - 0.9) / 2.6) * 2;
    for (var i = 0; i < 3; i++) (function (i) {
      var on = go >= i - 0.02, k = on ? spring((go - i) * 1.6 + (i === 0 ? 1 : 0)) : 0;
      if (i < 2) { c.strokeStyle = EDGE; c.lineWidth = 5; c.beginPath(); c.moveTo(x + stops[i][1] + 86, 270); c.lineTo(x + stops[i + 1][1] - 86, 270); c.stroke(); var q = clamp(go - i); if (q > 0) { c.strokeStyle = G; c.beginPath(); c.moveTo(x + stops[i][1] + 86, 270); c.lineTo(x + mix(stops[i][1] + 86, stops[i + 1][1] - 86, q), 270); c.stroke(); } }
      at(c, x + stops[i][1], 270, 0.94 + 0.06 * k, out((t + 0.3 - i * 0.12) / 0.5), function () {
        box(c, -76, -76, 152, 152, 34, on ? '#0b1f15' : PANEL, on ? G : EDGE, 4); icon(c, i, on ? '#8ff0b3' : '#5d7568'); text(c, stops[i][0], 0, 112, 26, on ? INK : DIM, 600, 'center');
      });
    })(i);
    if (t > 0.9 && go < 2) for (var n = 0; n < 5; n++) { var g = go - n * 0.07; if (g > 0) fee(c, x + mix(stops[0][1], stops[2][1], g / 2), 270 + Math.sin(g * 9 + n) * 10, 11 - n); }
    var e = (t - 3.6) / 0.8;
    if (e > 0) {
      for (var b = 0; b < 18; b++) { var an = b / 18 * 6.283, rr = 90 + 130 * out(e); c.globalAlpha = clamp(1.6 - e * 1.4); fee(c, x + 980 + Math.cos(an) * rr, 270 + Math.sin(an) * rr, 6); c.globalAlpha = 1; }
      at(c, x + 640, 486, 1, e, function () { logo(c, -86, 0, 74, clamp(e)); text(c, 'Git', -36, 2, 50, INK, 700); text(c, 'pay', 36, 2, 50, G, 700); });
    }
  }
  function icon(c, i, col) {
    c.strokeStyle = col; c.fillStyle = col; c.lineWidth = 6; c.lineCap = c.lineJoin = 'round'; c.beginPath();
    if (i === 0) { c.roundRect(-32, -32, 64, 64, 14); c.stroke(); disc(c, 0, 0, 11, col); }
    if (i === 1) { c.roundRect(-36, -24, 72, 52, 12); c.stroke(); c.beginPath(); c.moveTo(-28, -24); c.lineTo(20, -38); c.stroke(); disc(c, 19, 2, 7, col); }
    if (i === 2) { c.moveTo(-36, -12); c.lineTo(0, -36); c.lineTo(36, -12); c.closePath(); c.stroke(); [-22, 0, 22].forEach(function (x) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, 20); c.stroke(); }); c.beginPath(); c.moveTo(-36, 34); c.lineTo(36, 34); c.stroke(); }
  }
  function stepAt(t) { var n = 0; STEPS.forEach(function (s, i) { if (t >= s[0] - 0.3) n = i; }); return n; }
  function caption(c, t) {
    var lines = ['Someone launches a coin and sends its fees to a dev', 'Every trade pays a small creator fee', 'It piles up in a vault. Most devs never notice', 'Check any GitHub name on Gitpay', 'Claim it on Pump.fun and cash out'];
    var n = stepAt(t), s = STEPS[n][0] - 0.3, e = n < 4 ? STEPS[n + 1][0] - 0.3 : LEN + 1;
    c.globalAlpha = Math.min(clamp((t - s) / 0.35), clamp((e - t) / 0.3));
    text(c, lines[n], W / 2, 652 + (1 - out((t - s) / 0.4)) * 14, 36, INK, 600, 'center'); c.globalAlpha = 1;
  }

  /** Player with chapters. Starts when it scrolls into view, unless the visitor prefers less motion. */
  function player(h) {
    var cv = h('canvas', { class: 'film', role: 'img', 'aria-label': 'Animated explainer: a coin launches, its trading fees collect in a vault for a GitHub dev, the dev checks Gitpay, claims on Pump.fun and gets paid.' });
    var ctx = cv.getContext('2d'), calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var t = calm ? 15.2 : 0, playing = false, wanted = !calm, seen = false, last = 0, step = -1;
    var btn = h('button', { type: 'button', class: 'filmbtn', onclick: function () { wanted = !playing; set(wanted); } });
    var steps = STEPS.map(function (s, i) {
      return h('li', null, h('button', { type: 'button', class: 'chap', onclick: function () { t = s[0] + (i ? 0.6 : 0.5); if (calm) t = s[0] + 4.2; frame(); cv.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' }); if (!calm) { wanted = true; set(true); } } },
        h('span', { class: 'bar', 'aria-hidden': 'true' }, h('i')), h('span', { class: 'chic' }, I(['rocket', 'repeat', 'vault', 'search', 'landmark'][i], 20)), h('b', { text: (i + 1) + '. ' + s[1] }), h('span', { text: s[2] })));
    });
    function size() { var r = Math.min(2, window.devicePixelRatio || 1), w = Math.round((cv.clientWidth || 640) * r); if (cv.width !== w) { cv.width = w; cv.height = Math.round(w * 9 / 16); } }
    function frame() {
      size(); draw(ctx, t, cv.width, cv.height, false);
      var n = stepAt(t);
      steps.forEach(function (li, i) {
        var end = i < 4 ? STEPS[i + 1][0] : LEN; li.querySelector('i').style.transform = 'scaleX(' + (i < n ? 1 : i > n ? 0 : clamp((t - STEPS[i][0]) / (end - STEPS[i][0]))) + ')';
        if (n !== step) { var b = li.firstChild; if (i === n) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); }
      });
      step = n;
    }
    function set(on) { on = on && seen; if (on === playing) { label(); return; } playing = on; label(); if (on) { last = 0; requestAnimationFrame(tick); } }
    function label() { btn.textContent = playing ? '❚❚' : '▶'; btn.setAttribute('aria-label', playing ? 'Pause the explainer' : 'Play the explainer'); }
    function tick(now) {
      if (!playing) return;
      if (!cv.isConnected) { playing = false; return; }
      if (last) t = (t + Math.min(0.1, (now - last) / 1000)) % LEN;
      last = now; frame(); requestAnimationFrame(tick);
    }
    label();
    if (window.IntersectionObserver) new IntersectionObserver(function (es) { seen = es[es.length - 1].isIntersecting; set(wanted); }, { threshold: 0.35 }).observe(cv); else seen = true;
    window.addEventListener('resize', function () { if (cv.isConnected) frame(); });
    setTimeout(frame, 0); if (document.fonts && document.fonts.ready) document.fonts.ready.then(frame);
    return { stage: h('div', { class: 'filmbox' }, cv, btn), steps: h.apply(null, ['ol', { class: 'chaps' }].concat(steps)) };
  }
  return { draw: draw, player: player, LEN: LEN };
})();
