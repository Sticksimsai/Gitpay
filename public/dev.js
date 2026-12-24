'use strict';
// The cards for one GitHub account: the front-page card, the profile, and the communities paying it.
var NS = 'http://www.w3.org/2000/svg';
var ROW = 58, TOP = 14;
var told = {}; // mint -> what its creator wrote, kept so refreshes do not ask twice

function out(href, attrs) { var a = { href: href, target: '_blank', rel: 'noopener noreferrer nofollow' }; for (var k in attrs || {}) a[k] = attrs[k]; return h.apply(null, ['a', a].concat(Array.prototype.slice.call(arguments, 2))); }
function big(n) { return n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'K' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : String(n); }
function fact(icon, text, title) { return h('span', { class: 'fact', title: title || null }, I(icon, 14), h('span', { text: text })); }
function dateText(ts, withDay) { return new Date(ts * 1000).toLocaleDateString('en-GB', withDay ? { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' } : { month: 'short', year: 'numeric', timeZone: 'UTC' }); }

/** Coins drawn as branches merging up into the dev. */
function branches(coins) {
  var s = document.createElementNS(NS, 'svg'), H = TOP + coins.length * ROW;
  s.setAttribute('class', 'wires'); s.setAttribute('width', 58); s.setAttribute('height', H); s.setAttribute('viewBox', '0 0 58 ' + H); s.setAttribute('aria-hidden', 'true');
  coins.map(function (c, i) {
    var y = TOP + i * ROW + ROW / 2 - 4;
    return 'M56 ' + y + 'H38Q26 ' + y + ' 26 ' + (y - 12) + 'V0';
  }).reverse().forEach(function (d, i) {
    var p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); p.setAttribute('pathLength', 100); p.style.setProperty('--n', i); s.appendChild(p);
    var c = document.createElementNS(NS, 'circle'); c.setAttribute('r', 3.5); c.setAttribute('class', 'pulse'); c.style.offsetPath = 'path("' + d + '")'; c.style.setProperty('--n', i); s.appendChild(c);
  });
  return s;
}

function featCard(f) {
  var d = f.dev, cs = f.coins, left = d.coinCount - cs.length, repo = d.repos[0];
  var facts = h('div', { class: 'facts' }, fact(d.org ? 'building-2' : 'user', d.org ? 'Organization' : 'Developer'),
    d.followers ? fact('users', big(d.followers) + ' followers') : null,
    d.sponsors ? h('span', { class: 'fact heart' }, I('heart', 14), h('span', { text: 'Takes sponsorships' })) : null,
    repo && repo.stars >= 10 ? fact('star', big(repo.stars) + ' on ' + repo.name, 'Most-starred project: ' + repo.name) : null);
  var list = h('ul', { class: 'merge' });
  cs.forEach(function (c) {
    list.appendChild(h('li', null, coinPic(c.mint, c.symbol), h('span', { class: 't' }, h('b', { text: c.symbol || short(c.mint) }), h('small', { text: cap(c.capUsd) + ' market cap' })),
      h('span', { class: 'amt' }, h('b', { text: sol(c.earnedSol) + ' SOL' }), h('small', { text: c.part ? (c.part < 0.01 ? 'under 1%' : Math.round(c.part * 100) + '%') : 'sent so far' }))));
  });
  return h('article', { class: 'card fcard tilt' }, 
    h('div', { class: 'who' }, avatar(d.avatar, 'gh'), h('div', { class: 't' }, h('a', { class: 'a', href: devHref(d), text: d.name || devName(d) }), h('div', { class: 'b', text: d.name ? devName(d) : 'GitHub account' }))),
    h('div', { class: 'fbody' }, cs.length ? h('span', { class: 'trunk', 'aria-hidden': 'true', style: 'bottom:' + (TOP + cs.length * ROW - 1) + 'px' }) : null, h('div', { class: 'owed' }, h('b', { class: 'v', text: sol(d.totalSol) + ' SOL' }), h('span', { text: (usd(d.totalSol) ? usd(d.totalSol) + ' ' : '') + 'unclaimed' })),
    d.bio ? h('p', { class: 'bio', text: d.bio }) : null, facts,
    h('div', { class: 'graph' }, cs.length ? branches(cs) : null, list)),
    h('div', { class: 'cardfoot' }, h('span', { text: left > 0 ? '+ ' + left.toLocaleString('en-US') + (left === 1 ? ' more coin' : ' more coins') : S.coinsState === 'loading' ? 'Coins still loading' : '' }),
      h('a', { class: 'btn', href: devHref(d), 'aria-label': 'Open ' + devName(d) }, 'Open', I('arrow-right'))));
}

/** The profile card on a dev's page. */
function idCard(d) {
  var stats = h('dl', { class: 'idstats' });
  [['users', 'Followers', d.followers && big(d.followers)], ['folder-git-2', 'Repos', d.repoCount && big(d.repoCount)], ['coins', 'Coins', d.coinCount && big(d.coinCount)]].forEach(function (x) {
    if (x[2]) stats.appendChild(h('div', null, h('dt', null, I(x[0], 14), x[1]), h('dd', { text: x[2] })));
  });
  var card = h('aside', { class: 'card idcard tilt' },
    h('div', { class: 'cover', 'aria-hidden': 'true' }), avatar(d.avatar ? d.avatar.replace('s=96', 's=200') : null, 'gh'),
    h('h1', { text: d.name || devName(d) }),
    out('https://github.com/' + (d.login || ''), { class: 'handle' }, I('git-branch', 15), d.name ? devName(d) : 'GitHub profile', I('external-link', 13)),
    d.bio ? h('p', { class: 'bio', text: d.bio }) : null,
    h('div', { class: 'facts' }, fact(d.org ? 'building-2' : 'user', d.org ? 'Organization' : 'Developer'), d.since ? fact('calendar', 'Joined ' + d.since) : null, d.x ? h('span', { class: 'fact' }, out('https://x.com/' + d.x, null, '@' + d.x + ' on X')) : null), stats);
  var repos = d.repos.filter(function (r) { return r.stars >= 1; });
  if (repos.length) {
    card.appendChild(h('h2', { text: 'Top projects' }));
    card.appendChild(h.apply(null, ['ul', { class: 'repos' }].concat(repos.map(function (r) {
      return h('li', null, out('https://github.com/' + d.login + '/' + r.name, null, I('book-open', 15), h('b', { text: r.name })), r.about ? h('p', { text: r.about }) : null,
        h('span', { class: 'facts' }, fact('star', big(r.stars)), r.lang ? fact('code-xml', r.lang) : null));
    }))));
  }
  return card;
}

/** Support in ordinary money, which works today for anyone with a GitHub Sponsors page. */
function directCard(d) {
  var who = d.name || devName(d);
  if (!d.login) return null;
  if (d.sponsors === true) return h('section', { class: 'card direct yes' }, h('div', null, h('h2', null, I('heart', 20), 'Support ' + who + ' directly'),
    h('p', { text: 'They take GitHub Sponsors. Pay by card, and GitHub sends it to the bank account they\u2019ve already set up. No crypto, and nothing for them to claim.' }),
    h('p', { class: 'note', text: 'This goes from you to them through GitHub. Gitpay never touches it and takes nothing.' })),
    h('a', { class: 'btn go', href: 'https://github.com/sponsors/' + d.login, target: '_blank', rel: 'noopener noreferrer' }, 'Sponsor on GitHub', I('external-link')));
  return h('section', { class: 'card direct' }, h('div', null, h('h2', null, I('heart', 20), 'Direct support'),
    h('p', { text: d.sponsors === false ? who + ' doesn\u2019t have a GitHub Sponsors page. If this is you, setting one up lets people pay you by card, straight to your bank.' : 'We haven\u2019t checked yet whether ' + who + ' takes GitHub Sponsors.' })),
    d.sponsors === false ? h('a', { class: 'btn big', href: 'https://github.com/sponsors', target: '_blank', rel: 'noopener noreferrer' }, 'Set up Sponsors', I('external-link')) : h('a', { class: 'btn big', href: 'https://github.com/sponsors/' + d.login, target: '_blank', rel: 'noopener noreferrer' }, 'Look on GitHub', I('external-link')));
}

/** The money: one total, and what it is made of. */
function moneyCard(d, top, part) {
  var parts = [['Ready to claim', d.unclaimedSol, 'ready', 'In the vault now'], ['On the way', d.pendingSol, 'way', 'Earned, not in the vault yet'], ['Claimed', d.claimedSol, 'got', d.lastClaimed ? 'Last on ' + dateText(d.lastClaimed, true) : 'Never claimed']];
  var all = d.totalSol + d.claimedSol, bar = h('div', { class: 'split3', 'aria-hidden': 'true' }), key = h('dl', { class: 'key3' });
  parts.forEach(function (p) {
    if (p[1] > 0 && all) bar.appendChild(h('i', { class: p[2], style: 'flex-grow:' + Math.max(0.006, p[1] / all) }));
    key.appendChild(h('div', null, h('dt', null, h('i', { class: p[2] }), p[0]), h('dd', { text: sol(p[1]) + ' SOL' }), h('dd', { class: 's', text: p[3] })));
  });
  return h('section', { class: 'card money' }, h('div', { class: 'moneytop' }, h('div', null, h('div', { class: 'k', text: 'Unclaimed' }), h('div', { class: 'huge v', text: sol(d.totalSol) + ' SOL' }), usd(d.totalSol) ? h('div', { class: 'usd', text: usd(d.totalSol) }) : null), pill(d.status)),
    all ? bar : null, key, d.stableUnclaimed ? h('p', { class: 'why', text: 'Plus ' + d.stableUnclaimed.toFixed(2) + ' USDC waiting.' }) : null, h('p', { class: 'why', text: because(d, top, part) }));
}

/** SOL paid in by month. One series, so one colour and no legend. */
function monthChart(months) {
  var max = Math.max.apply(null, months.map(function (m) { return m.sol; })) || 1;
  var name = function (m, long) { return new Date(m.month + '-15').toLocaleDateString('en-GB', long ? { month: 'long', year: 'numeric', timeZone: 'UTC' } : { month: 'short', timeZone: 'UTC' }); };
  var tip = h('div', { class: 'tip', hidden: '' }), plot = h('div', { class: 'plot', role: 'group', 'aria-label': 'SOL paid in by coins, by month' }), peak = false;
  months.forEach(function (m, i) {
    var label = !peak && m.sol === max; if (label) peak = true;
    var col = h('div', { class: 'col', tabindex: '0', role: 'img', 'aria-label': name(m, true) + ': ' + sol(m.sol) + ' SOL' }, h('div', { class: 'track' }, label ? h('span', { class: 'peak', text: sol(m.sol) }) : null, h('i', { style: 'height:' + (m.sol ? Math.max(1.5, m.sol / max * 100) : 0) + '%;--i:' + i })), h('span', { class: 'mon', text: name(m) }));
    var show = function () { tip.replaceChildren(h('b', { text: sol(m.sol) + ' SOL' }), h('span', { text: name(m, true) })); tip.hidden = false; tip.style.left = Math.min(Math.max(col.offsetLeft + col.offsetWidth / 2, 60), plot.offsetWidth - 60) + 'px'; };
    col.addEventListener('pointerenter', show); col.addEventListener('focus', show);
    col.addEventListener('pointerleave', function () { tip.hidden = true; }); col.addEventListener('blur', function () { tip.hidden = true; });
    plot.appendChild(col);
  });
  plot.appendChild(tip);
  var table = h('table', null, h('tr', null, h('th', { text: 'Month' }), h('th', { text: 'SOL' })));
  months.forEach(function (m) { table.appendChild(h('tr', null, h('td', { text: name(m, true) }), h('td', { text: sol(m.sol) }))); });
  return h('section', { class: 'card chart' }, h('h2', { text: 'SOL paid in, by month' }), plot, h('details', null, h('summary', { text: 'Show as a table' }), table));
}

function commCard(c, all, done) {
  var p = c.paidStats, share = done && all ? Math.min(1, c.earnedSol / all) : 0;
  var words = h('p', { class: 'says' }), links = h('div', { class: 'links' });
  var fill = function () {
    var t = told[c.mint];
    words.className = 'says' + (t === undefined ? ' wait' : '');
    words.textContent = t && t.about ? t.about : t === undefined ? 'Loading what they say\u2026' : t.failed ? 'Couldn\u2019t load this coin\u2019s description.' : 'No description from this coin\u2019s creator.';
    links.replaceChildren(out('https://pump.fun/coin/' + c.mint, { class: 'btn' }, I('chart-column'), 'Pump.fun'));
    if (t && t.x) links.appendChild(out(t.x, { class: 'btn' }, 'X', I('external-link', 13)));
    if (t && t.telegram) links.appendChild(out(t.telegram, { class: 'btn' }, I('send'), 'Telegram'));
    if (t && t.website) links.appendChild(out(t.website, { class: 'btn site', title: t.website }, I('globe'), new URL(t.website).hostname.replace(/^www\./, '')));
  };
  fill();
  var card = h('article', { class: 'card comm tilt' },
    h('div', { class: 'who' }, coinPic(c.mint, c.symbol), h('div', { class: 't' }, h('h3', { class: 'a', text: c.symbol || short(c.mint) }), h('div', { class: 'b', text: c.name || 'Unnamed coin' }))),
    h('div', { class: 'gave' }, h('b', { text: sol(c.earnedSol) + ' SOL' }), h('span', { text: (usd(c.earnedSol) ? usd(c.earnedSol) + ' ' : '') + (done ? 'for this dev' : 'counted so far') })),
    share ? h('div', { class: 'meter' }, h('div', { class: 'mt', 'aria-hidden': 'true' }, h('i', { style: 'width:' + Math.max(1, share * 100) + '%' })), h('span', { text: (share < 0.01 ? 'Under 1%' : Math.round(share * 100) + '%') + ' of everything they\u2019ve earned' })) : null,
    words,
    h('ul', { class: 'facts col2' }, h('li', null, fact('trending-up', cap(c.capUsd) + ' market cap')), h('li', null, fact(c.locked ? 'lock' : 'lock-open', c.past ? 'No longer pays them' : c.locked ? 'Split is locked' : 'Split can change')),
      p && p.n ? h('li', null, fact('repeat', p.n.toLocaleString('en-US') + (p.n === 1 ? ' payout' : ' payouts'))) : null, p && p.last ? h('li', null, fact('clock', 'Last paid ' + dateText(p.last, true))) : null,
      p && p.first ? h('li', null, fact('calendar', 'First paid ' + dateText(p.first))) : null, c.shareBps !== null ? h('li', null, fact('hand-coins', c.shareBps / 100 + '% of its creator fees')) : null), links);
  card.fill = fill;
  return card;
}

/** Asks for the creators' own words, and asks again for slow ones. */
function hear(mints, cards, tries) {
  var ask = mints.filter(function (m) { return told[m] === undefined; });
  if (!ask.length) return;
  fetch('api/community?mints=' + ask.join(',')).then(function (r) { return r.ok ? r.json() : {}; }, function () { return {}; }).then(function (j) {
    ask.forEach(function (m) { if (j[m]) told[m] = j[m]; else if (tries <= 1) told[m] = { failed: true }; });
    cards.forEach(function (c) { c.fill(); });
    if (tries > 1) setTimeout(function () { if (cards[0].isConnected) hear(mints, cards, tries - 1); }, 4000);
  });
}

function support(d, coins, pay, done) {
  var frag = document.createDocumentFragment(), all = d.totalSol + d.claimedSol, live = coins.filter(function (c) { return c.earnedSol > 0; }).slice(0, 6);
  frag.appendChild(title('Community support', 'The coins sending ' + (d.name || devName(d)) + ' money, what they say about themselves, and how much each has paid.'));
  if (!done) frag.appendChild(h('p', { class: 'banner', style: 'margin:0 0 14px', text: pay.state === 'failed' ? 'Reading this vault\u2019s payouts stopped part way, so the amounts below are too low. It will retry shortly.' : pay.found ? 'Adding up every payout: ' + pay.read.toLocaleString('en-US') + ' of ' + pay.found.toLocaleString('en-US') + ' read. Amounts rise until it finishes.' : 'Adding up every payout. This starts in a moment.' }));
  if (done && pay.payments) {
    frag.appendChild(h('div', { class: 'supgrid' }, monthChart(pay.months), h('div', { class: 'tiles' },
      tile('Paid by communities', sol(pay.paidSol) + ' SOL', usd(pay.paidSol), false, 'heart-handshake'),
      tile('Coins that have paid', pay.coinsPaid.toLocaleString('en-US'), 'of ' + Math.max(d.coinCount, pay.coinsPaid).toLocaleString('en-US') + ' pointing here', false, 'coins'),
      tile('Payouts', pay.payments.toLocaleString('en-US'), pay.capped ? 'most recent only' : 'since the first one', false, 'repeat'),
      tile('Last payout', pay.lastPaid ? dateText(pay.lastPaid, true) : 'Unknown', null, false, 'clock'))));
  }
  if (live.length) {
    var cards = live.map(function (c) { return commCard(c, all, done); });
    frag.appendChild(h.apply(null, ['div', { class: 'comms' }].concat(cards)));
    hear(live.map(function (c) { return c.mint; }), cards, 4);
    frag.appendChild(h('p', { class: 'note warn' }, I('shield-check', 18), h('span', { text: 'Descriptions and links are written by each coin\u2019s creator, and Gitpay doesn\u2019t check them. Don\u2019t connect a wallet on a site you don\u2019t trust. Anyone can launch a coin, so being listed here doesn\u2019t mean the dev is involved.' })));
  }
  return { node: frag, shown: live.length };
}
