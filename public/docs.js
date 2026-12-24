'use strict';
// The docs page. Plain content, built with the page's own h() helper.
var Docs = (function () {
  var TOC = [['overview', 'Overview'], ['money', 'How the money moves'], ['numbers', 'Reading the numbers'], ['claim', 'Claiming your fees'], ['orgs', 'Organizations'], ['support', 'Direct support'], ['safety', 'Staying safe'], ['updates', 'How fresh it is'], ['api', 'API'], ['faq', 'Questions']];

  function page(h, S) {
    function p() { return h.apply(null, ['p', null].concat(Array.prototype.slice.call(arguments))); }
    function code(t) { return h('code', { text: t }); }
    function li() { return h.apply(null, ['li', null].concat(Array.prototype.slice.call(arguments))); }
    function list(tag, items) { return h.apply(null, [tag, null].concat(items)); }
    function sec(id) { return h.apply(null, ['section', { id: 'doc-' + id }, h('h2', { text: TOC.filter(function (t) { return t[0] === id; })[0][1] })].concat(Array.prototype.slice.call(arguments, 1))); }
    function table(head, rows) {
      return h('div', { class: 'scroll' }, h('table', null,
        h('thead', null, h.apply(null, ['tr', null].concat(head.map(function (t) { return h('th', { scope: 'col', text: t }); })))),
        h.apply(null, ['tbody', null].concat(rows.map(function (r) { return h.apply(null, ['tr', null].concat(r.map(function (c) { return h('td', null, c); }))); })))));
    }
    var origin = location.origin;

    var toc = h.apply(null, ['nav', { class: 'toc', 'aria-label': 'On this page' }].concat(TOC.map(function (t) { return h('a', { href: '#/docs/' + t[0], 'data-doc': t[0], text: t[1] }); })));
    var doc = h('article', { class: 'doc' },
      h('h1', { text: 'Gitpay docs' }),
      h('p', { class: 'lead', text: 'What Gitpay shows, where the numbers come from, and how a dev gets paid.' }),

      sec('overview',
        p('On Pump.fun, whoever launches a coin can send its creator fees to a GitHub account. The owner of that account often has no idea. Gitpay finds those accounts, shows what each one is owed, and walks the dev through collecting it.'),
        p('Gitpay is independent. It is not run by Pump.fun or GitHub, and a coin appearing here does not mean the dev launched it, knows about it or supports it.')),

      sec('money',
        list('ol', [
          li(h('b', { text: 'Someone trades a coin. ' }), 'Pump sets aside a creator fee.'),
          li(h('b', { text: 'The fee waits inside the coin. ' }), 'Gitpay calls this ', h('b', { text: 'On the way' }), '.'),
          li(h('b', { text: 'It is paid into the dev\u2019s vault. ' }), 'Pump keeps one vault per GitHub account, so fees from many coins land in the same place.'),
          li(h('b', { text: 'The dev claims it on Pump.fun ' }), 'and it goes to their own wallet.')]),
        p('A coin can split its fees between up to 10 recipients. The ', h('b', { text: 'Share' }), ' column is the part that goes to that dev.')),

      sec('numbers',
        table(['Label', 'What it means'], [
          ['Unclaimed', 'Everything the dev can still collect: ready to claim, plus on the way.'],
          ['Ready to claim now', 'Already in the dev\u2019s vault.'],
          ['On the way', 'Earned, but still inside the coins. n/a means not checked yet.'],
          ['Claimed', 'What has left the vault, from Pump\u2019s own on-chain counter. It may include SOL someone sent to the vault directly.'],
          ['Earned for dev', 'On a dev\u2019s page: what one coin has earned them in total, claimed or not.'],
          ['Market cap', 'What all of a coin\u2019s tokens are worth at its current price on Pump. A dash means there is no price to read.'],
          ['Community support', 'What coins have paid into the vault, month by month and coin by coin. It is counted from the vault\u2019s own transactions on Solana.'],
          ['Coin descriptions and links', 'Written by whoever launched the coin. Gitpay shows them as they are and doesn\u2019t check them.'],
          ['Split locked', 'The coin\u2019s fee split can no longer be changed.']]),
        p('Dollar amounts use the current SOL price, not the price on the day a fee was earned.')),

      sec('claim',
        list('ol', [
          li('Type your GitHub name into the box on the home page, or sign in with GitHub where that is switched on.'),
          li('Open Pump.fun and sign in.'),
          li('Under ', h('b', { text: 'Manage accounts for rewards' }), ', connect the same GitHub account.'),
          li('Claim. The SOL goes to your Pump.fun wallet.'),
          li('To turn it into cash, send it to an exchange you already use, sell it there and withdraw to your bank. Try a small amount first.')]),
        h('div', { class: 'callout' }, h('p', { text: 'Gitpay can\u2019t claim for you. Every claim needs a signature that only Pump can give, after it has checked your GitHub account. If you are signed in here, your page spots the claim on-chain and gives you a receipt.' })),
        h('h3', { text: 'Tax' }), p('Fees you claim may count as income where you live. Signed-in devs can download their claim history as a CSV. Ask an accountant how it applies to you.')),

      sec('orgs',
        p('Coins can also point at a GitHub organization. Pump\u2019s app asks for a ', h('b', { text: 'public member' }), ' of the organization to claim. Earlier versions of Pump\u2019s own docs said organizations were not supported and that fees sent to them could be lost for good.'),
        p('If your organization is owed fees, make your membership public on GitHub, then check with Pump before counting on the money.')),

      sec('support',
        p('A dev page marked \u201cTakes sponsorships\u201d belongs to someone with a GitHub Sponsors page. You can pay them by card there today. That money goes through GitHub, not Gitpay.'),
        p('Paying coin fees out as sponsorships is planned, not live. ', h('a', { href: '#/support', text: 'See how it will work' }), '.')),

      sec('safety',
        list('ul', [
          li('Gitpay never holds your money and never asks for a seed phrase, a password or a payment.'),
          li('GitHub sign-in asks for no permissions. We see your username and public organizations, and we do not keep GitHub\u2019s access token.'),
          li('Claiming does not endorse a coin, and unclaimed fees do not expire.'),
          li('Anyone who asks you to pay a fee or connect a wallet \u201cto unlock\u201d your rewards is running a scam.'),
          li('You can check any vault yourself: each dev page links to it on Solscan.')])),

      sec('updates',
        table(['Data', 'How often'], [
          ['Vault balances', 'About every 10 minutes. The hourly coin scan can stretch this to around 20.'],
          ['Which coins pay whom', 'About once an hour.'],
          ['Earnings per coin', 'When you open a dev\u2019s page. The first time can take several minutes.'],
          ['Usernames', 'Filled in gradually, biggest vaults first. Until then you see a GitHub id.']]),
        S && S.updatedAt ? p('Last update: ' + new Date(S.updatedAt).toUTCString() + '.') : null),

      sec('api',
        p('The same data as the site, as JSON. No key needed. Please cache what you fetch.'),
        h('h3', { text: 'Totals' }), h('pre', { tabindex: '0' }, code('GET ' + origin + '/api/summary')),
        h('h3', { text: 'Lists' }), h('pre', { tabindex: '0' }, code('GET ' + origin + '/api/list?tab=devs&min=1&sort=waiting')),
        table(['Parameter', 'Values'], [
          [code('tab'), 'devs or coins (default)'],
          [code('min'), 'Smallest unclaimed amount, in SOL'],
          [code('status'), 'all, unclaimed, never, claimed'],
          [code('sort'), 'devs: waiting, claimed, coins, last. coins: pending, waiting, claimed, share'],
          [code('q'), 'Ticker, username, GitHub id or address'],
          [code('offset, limit'), 'Paging, up to 100 rows at a time']]),
        h('h3', { text: 'One dev' }), h('pre', { tabindex: '0' }, code('GET ' + origin + '/api/dev/USERNAME?top=10')),
        p('Amounts are in SOL. ', code('unclaimedSol'), ' is what is in the vault, ', code('pendingSol'), ' is on the way, and ', code('totalSol'), ' is both. While ', code('payouts.state'), ' is ', code('queued'), ' or ', code('running'), ', the per-coin figures are still being added up.')),

      sec('faq',
        h('h3', { text: 'I never made a coin. Why am I here?' }), p('Somebody else launched one and pointed its fees at your GitHub account. You don\u2019t have to do anything.'),
        h('h3', { text: 'Can I refuse the money?' }), p('Just leave it. It stays in the vault.'),
        h('h3', { text: 'Why does a coin show 0 on the way?' }), p('Its fees have already been paid into the vault. Open the dev\u2019s page to see what it earned overall.'),
        h('h3', { text: 'Does Gitpay take a cut?' }), p('No. The claim is between you and Pump.')));
    return h('div', { class: 'docs' }, toc, doc);
  }

  function mark(id) {
    document.querySelectorAll('.toc a').forEach(function (a) { if (a.getAttribute('data-doc') === id) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
  }
  /** Scrolls to a section. go() resets the scroll first, so wait a beat. */
  function show(id) {
    mark(id || 'overview');
    var t = id && document.getElementById('doc-' + id);
    if (t) setTimeout(function () { t.scrollIntoView(); }, 0);
  }
  window.addEventListener('scroll', function () {
    var secs = document.querySelectorAll('.doc section');
    if (!secs.length) return;
    var now = secs[0];
    secs.forEach(function (x) { if (x.getBoundingClientRect().top < 160) now = x; });
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) now = secs[secs.length - 1];
    mark(now.id.slice(4));
  }, { passive: true });
  return { page: page, show: show };
})();
