'use strict';
// The launch film, and the page about paying devs in ordinary money. What works today and what is planned are kept apart.
var Support = (function () {
  var READY = false; // the launch film is still rendering
  function film() {
    if (!READY) return Reel.clip('vault', 'Gold coins pouring into a glass vault labelled @sample-dev, with a dark laptop behind it.');
    return h('div', { class: 'reelbox launch' }, h('video', { class: 'reel', src: 'video/launch.mp4', poster: 'video/launch.jpg', controls: '', playsinline: '', preload: 'none', 'aria-label': 'The Gitpay launch film, with sound and on-screen captions. Gold coins sink to the bottom of dark water, a phone ignores messages from strangers, then the coins are lifted out and arrive as a sponsorship. The payment shown is an example.' }));
  }
  function owed() { var t = S.totals, n = (t.unclaimedSol + t.pendingSol) * (S.solUsd || 0); return n >= 1e6 ? '$' + (n / 1e6).toFixed(1) + ' million' : usd(t.unclaimedSol + t.pendingSol) || sol(t.unclaimedSol + t.pendingSol) + ' SOL'; }

  function band() {
    return h('section', { class: 'abyss' }, h('div', { class: 'words' },
      h('h2', { text: owed() + ' is sitting in the abyss' }),
      h('p', { text: 'Communities raised it for developers. Most of those developers haven\u2019t noticed, or don\u2019t trust a stranger telling them to claim crypto.' }),
      h('p', { text: 'We\u2019re building a way to pay them where they already get paid.' }),
      h('div', { class: 'btns' }, h('a', { class: 'btn go', href: '#/support' }, 'See direct support', I('arrow-right')))), film());
  }

  function badge(live) { return h('span', { class: 'when' + (live ? ' live' : '') }, live ? 'Works today' : 'Coming next'); }
  function reason(icon, t, p) { return h('div', { class: 'reason' }, I(icon, 24), h('h3', { text: t }), h('p', { text: p })); }

  /** An example payout. The names and amounts are made up, and it says so. */
  function example() {
    var row = function (k, v, cls) { return h('div', { class: 'xrow ' + (cls || '') }, h('span', { text: k }), h('b', { text: v })); };
    var left = h('div'), right = h('div'), box = h('div', { class: 'xcols' }, left, right), on = [];
    function show(yes) {
      on.forEach(function (b, i) { b.setAttribute('aria-pressed', String((i === 0) === yes)); });
      left.replaceChildren(h('h3', { text: 'On Gitpay, everyone sees' }), row('Fees this month', '41.80 SOL'), row('Sold for', '$2,450'), row(yes ? 'GitHub\u2019s fee, up to 6%' : 'Payment company\u2019s fee', yes ? '\u2212$147' : 'Set by them'), row('Dev gets', yes ? '$2,303' : 'Up to $2,450', 'sum'));
      right.replaceChildren.apply(right, yes ? [h('h3', { text: 'On GitHub, the dev gets' }), h('p', { class: 'xbig' }, I('heart', 22), '$2,303 sponsorship'), h('p', { text: '\u201cFrom the QUEUE community, for your work on tiny-queue. You don\u2019t need to do anything, and it doesn\u2019t mean you back the coin.\u201d' }), h('p', { class: 'note', text: 'It goes to the bank account they already set up with GitHub.' })]
        : [h('h3', { text: 'From one link, the dev chooses' }), h('ul', { class: 'choices' }, h('li', null, I('landmark', 18), 'Pay my bank'), h('li', null, I('git-branch', 18), 'Give it to another project'), h('li', null, I('bell-off', 18), 'No thanks')), h('p', { class: 'note', text: 'If they don\u2019t answer in 90 days, it goes to the projects chosen when the coin launched.' })]);
    }
    ['Dev takes sponsorships', 'Dev doesn\u2019t'].forEach(function (t, i) { on.push(h('button', { type: 'button', text: t, onclick: function () { show(i === 0); } })); });
    show(true);
    return h('div', { class: 'example' }, h('div', { class: 'xhead' }, h('span', { class: 'when', text: 'Example, not a real payment' }), h('div', { class: 'seg', role: 'group', 'aria-label': 'Example' }, on[0], on[1])), box);
  }

  function ready(box) {
    fetch('api/list?tab=devs&status=sponsors&min=1&limit=12').then(function (r) { if (!r.ok) throw new Error('list'); return r.json(); }).then(function (j) {
      if (!j.rows.length) { box.replaceChildren(h('p', { class: 'empty', text: 'Still checking which devs take sponsorships. Look again in a few minutes.' })); return; }
      box.replaceChildren.apply(box, j.rows.map(function (d) {
        return h('article', { class: 'giver' }, avatar(d.avatar, 'gh'), h('div', { class: 't' }, h('a', { class: 'a', href: devHref(d), text: d.name || devName(d) }), h('span', { text: sol(d.totalSol) + ' SOL unclaimed' })),
          h('a', { class: 'btn', href: 'https://github.com/sponsors/' + d.login, target: '_blank', rel: 'noopener noreferrer', 'aria-label': 'Sponsor ' + devName(d) + ' on GitHub' }, I('heart', 15), 'Sponsor'));
      }));
    }).catch(function () { box.replaceChildren(h('p', { class: 'empty', text: 'Could not load these right now.' })); });
  }

  function page() {
    var t = S.totals, frag = document.createDocumentFragment(), box = h('div', { class: 'givers' }, h('p', { class: 'empty', text: 'Loading\u2026' }));
    frag.appendChild(h('section', { class: 'supporthero' }, h('h1', { text: 'Pay developers where they already get paid' }),
      h('p', { text: 'Coins on Pump.fun have raised ' + owed() + ' that developers haven\u2019t collected. Direct support turns that kind of money into something they already use and trust: a sponsorship on GitHub.' }), film()));
    frag.appendChild(title('Why the money never arrives', t.devsClaimed.toLocaleString('en-US') + ' of ' + t.devs.toLocaleString('en-US') + ' GitHub accounts with a fee vault have ever claimed.'));
    frag.appendChild(h('div', { class: 'reasons' }, reason('bell-off', 'They don\u2019t notice', 'Nobody tells a developer that a coin is paying them. The money lands in a vault they\u2019ve never heard of.'),
      reason('shield-check', 'They don\u2019t trust it', '\u201cYou have crypto waiting, connect your wallet\u201d is what a scam sounds like. Ignoring it is the sensible thing to do.'),
      reason('wallet', 'It\u2019s too much work', 'Make a wallet, link an account, claim, find an exchange, pass its checks, sell, withdraw.')));
    frag.appendChild(title('How direct support works', 'One part works now. The other is what we\u2019re building.'));
    frag.appendChild(h('div', { class: 'cols two' },
      h('section', { class: 'card' }, badge(true), h('h2', { text: 'Sponsor a dev yourself' }), h('p', { text: 'Gitpay shows which devs take GitHub Sponsors. Pay them by card and GitHub sends it to their bank. We never touch the money and take nothing.' })),
      h('section', { class: 'card' }, badge(false), h('h2', { text: 'Coin fees, paid as a sponsorship' }), h('p', { text: 'A coin sends its creator fees to Gitpay. We sell them for dollars each month and sponsor the dev on GitHub. If they don\u2019t take sponsorships, they get a link to be paid to their bank.' }))));
    frag.appendChild(example());
    frag.appendChild(title('Devs you can support today', 'They have unclaimed coin fees, and they take GitHub Sponsors.' + (t.sponsorsChecked ? ' Found ' + t.sponsorsYes.toLocaleString('en-US') + ' so far, from ' + t.sponsorsChecked.toLocaleString('en-US') + ' checked.' : '')));
    frag.appendChild(box); ready(box);
    frag.appendChild(title('Before we switch it on', 'Paying out coin fees isn\u2019t live yet. This is what has to be in place first.'));
    frag.appendChild(h('ul', { class: 'must' }, h('li', null, I('hourglass', 18), h('span', { text: 'GitHub and a payment company agree, in writing, to money that comes from coin fees.' })), h('li', null, I('hourglass', 18), h('span', { text: 'The fees sit in a locked on-chain vault that has been audited.' })), h('li', null, I('hourglass', 18), h('span', { text: 'Every payout is published: what came in, what it sold for, the costs, and what the dev received.' })), h('li', null, I('hourglass', 18), h('span', { text: 'Any dev can say no, and we stop.' }))));
    frag.appendChild(h('p', { class: 'note', text: 'Direct support will only cover fees sent to Gitpay. Money already in a Pump.fun vault can only be claimed by the dev, through Pump.fun. Gitpay isn\u2019t part of GitHub or Pump.fun.' }));
    return frag;
  }
  return { band: band, page: page };
})();
