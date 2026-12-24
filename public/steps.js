'use strict';
// The filmed parts of the site: short looping clips, and the five-shot film with its steps beside it.
var Reel = (function () {
  var SHOT = 4; // seconds per shot in film.mp4
  var STEPS = [
    ['A coin launches', 'Someone launches a coin on Pump.fun and points its fees at a GitHub account. They don\u2019t need to ask.'],
    ['People trade it', 'Every buy and sell pays a small creator fee.'],
    ['The fees pile up', 'They collect in a vault tied to that GitHub account. Most devs never notice.'],
    ['You check here', 'Type your GitHub name. We read the vault and show what you\u2019re owed.'],
    ['You get paid', 'Claim on Pump.fun, then sell the SOL and withdraw to your bank.']];
  var calm = window.matchMedia('(prefers-reduced-motion: reduce)');

  function video(name, label) {
    var v = h('video', { class: 'reel', src: 'video/' + name + '.mp4', poster: 'video/' + name + '.jpg', preload: 'metadata', playsinline: '', muted: '', loop: '', disablepictureinpicture: '', tabindex: '-1', 'aria-label': label });
    v.muted = true; v.loop = true; // the attribute alone does not mute a video made by script
    return v;
  }
  /** Plays while on screen, unless the visitor paused it or prefers less motion. */
  function control(v, changed) {
    var wanted = !calm.matches, seen = false;
    function sync() { if (wanted && seen) { var p = v.play(); if (p) p.catch(function () { /* the poster stays up */ }); } else v.pause(); changed(wanted); }
    if (window.IntersectionObserver) new IntersectionObserver(function (es) { seen = es[es.length - 1].isIntersecting; sync(); }, { threshold: 0.25 }).observe(v); else { seen = true; setTimeout(sync, 0); }
    changed(wanted);
    return { toggle: function () { wanted = !wanted; sync(); }, play: function () { wanted = true; sync(); } };
  }
  function button(what) {
    var b = h('button', { type: 'button', class: 'reelbtn' });
    b.show = function (on) { b.replaceChildren(I(on ? 'pause' : 'play', 18)); b.setAttribute('aria-label', (on ? 'Pause ' : 'Play ') + what); };
    return b;
  }

  function clip(name, label) {
    var v = video(name, label), b = button('the clip'), c = control(v, b.show);
    b.addEventListener('click', c.toggle);
    return h('div', { class: 'reelbox' }, v, b);
  }

  function film() {
    var v = video('film', 'A film in five shots: a gold coin lands beside a developer\u2019s nameplate, stacks of coins grow, coins pour into a glass vault, a phone shows 41.80 SOL waiting, and the coins end up beside a bank card. The names and amounts are examples.');
    var b = button('the film'), c = control(v, b.show), at = -1;
    b.addEventListener('click', c.toggle);
    var rows = STEPS.map(function (s, i) {
      return h('li', null, h('button', { type: 'button', onclick: function () { seek(i); if (!calm.matches) c.play(); } },
        h('span', { class: 'n', 'aria-hidden': 'true', text: String(i + 1) }), h('span', { class: 'w' }, h('b', { text: s[0] }), h('span', { text: s[1] })), h('span', { class: 'run', 'aria-hidden': 'true' }, h('i'))));
    });
    function seek(i) { v.currentTime = i * SHOT + (calm.matches ? SHOT * 0.8 : 0.02); draw(); }
    function draw() {
      var n = Math.min(4, Math.floor(v.currentTime / SHOT));
      rows[n].querySelector('.run i').style.transform = 'scaleX(' + Math.min(1, (v.currentTime - n * SHOT) / SHOT) + ')';
      if (n === at) return;
      at = n;
      rows.forEach(function (li, i) { li.classList.toggle('on', i === n); if (i === n) li.firstChild.setAttribute('aria-current', 'step'); else li.firstChild.removeAttribute('aria-current'); });
    }
    function tick() { if (!v.isConnected || v.paused) return; draw(); requestAnimationFrame(tick); }
    v.addEventListener('play', function () { requestAnimationFrame(tick); }); v.addEventListener('seeked', draw);
    draw();
    return h('div', { class: 'cinema' }, h('div', { class: 'reelbox' }, v, b), h.apply(null, ['ol', { class: 'shots' }].concat(rows)));
  }
  return { clip: clip, film: film };
})();
