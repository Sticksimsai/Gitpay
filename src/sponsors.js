'use strict';
// Which GitHub accounts take sponsorships. With a personal token this asks GitHub's API in batches. Without one it
// looks at the public sponsors page, slowly: the page exists for accounts that take them and redirects for the rest.
const fs = require('fs');
const path = require('path');

const FILE = path.join(process.env.CACHE_DIR || path.join(__dirname, '..', '.cache'), 'sponsors.json');
const DAY = 86400000;
const okLogin = (s) => /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(s || '');

class Sponsors {
  constructor({ token = '', fetchImpl = fetch, file = FILE, gapMs = 4000 } = {}) {
    this.token = token.includes(':') ? '' : token; // sign-in app keys cannot use the GraphQL API
    this.fetch = fetchImpl; this.file = file; this.gapMs = gapMs; this.quietUntil = 0; this.running = false; this.queue = [];
    this.known = new Map(Object.entries(require('./known-sponsors.json')).map(([id, yes]) => [id, { yes, at: 0 }]));
    try { for (const [id, v] of Object.entries(JSON.parse(fs.readFileSync(file, 'utf8')))) this.known.set(id, v); } catch { /* first run */ }
  }

  /** true, false, or null when it has not been checked. */
  of(id) { const k = this.known.get(id); return k ? k.yes : null; }
  apply(devs) { for (const d of devs) d.sponsors = this.of(d.id); }
  stale(d) { const k = this.known.get(d.id); return okLogin(d.login) && (!k || Date.now() - k.at > 3 * DAY); }
  set(d, yes) { this.known.set(d.id, { yes, at: Date.now() }); d.sponsors = yes; }
  save() { try { fs.mkdirSync(path.dirname(this.file), { recursive: true }); fs.writeFileSync(this.file, JSON.stringify(Object.fromEntries(this.known))); } catch { /* cache only */ } }

  /** Checks these accounts in the background, most important first. */
  request(devs, front) {
    const add = devs.filter((d) => this.stale(d) && !this.queue.some((q) => q.id === d.id));
    this.queue = front ? [...add, ...this.queue] : [...this.queue, ...add];
    if (!this.running) { this.running = true; this.run().catch(() => {}).finally(() => { this.running = false; this.save(); }); }
  }

  async run() {
    while (this.queue.length && Date.now() > this.quietUntil) {
      try {
        if (this.token) await this.batch(this.queue.splice(0, 50));
        else await this.page(this.queue.shift());
      } catch { this.quietUntil = Date.now() + 30 * 60000; this.queue = []; return; }
      await new Promise((r) => setTimeout(r, this.gapMs));
    }
  }

  async batch(devs) {
    const query = `query{${devs.map((d, i) => `a${i}:repositoryOwner(login:"${d.login}"){...on Sponsorable{hasSponsorsListing}}`).join(' ')}}`;
    const res = await this.fetch('https://api.github.com/graphql', { method: 'POST', signal: AbortSignal.timeout(15000), headers: { Authorization: `Bearer ${this.token}`, 'User-Agent': 'gitpay', 'Content-Type': 'application/json' }, body: JSON.stringify({ query }) });
    if (!res.ok) throw new Error(String(res.status));
    const data = (await res.json()).data || {};
    devs.forEach((d, i) => { const v = data[`a${i}`]; if (v && typeof v.hasSponsorsListing === 'boolean') this.set(d, v.hasSponsorsListing); });
  }

  async page(d) {
    const res = await this.fetch(`https://github.com/sponsors/${d.login}`, { method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(10000), headers: { 'User-Agent': 'gitpay (sponsors check)' } });
    if (res.status === 200) this.set(d, true);
    else if ([301, 302, 303, 307, 404].includes(res.status)) this.set(d, false);
    else throw new Error(String(res.status)); // asked to slow down
  }
}
module.exports = { Sponsors };
