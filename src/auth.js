'use strict';
// Sign in with GitHub. Asks for no permissions, keeps no token: it only learns who the visitor is.
const crypto = require('crypto');

const WEEK = 7 * 24 * 3600;

function createAuth({ clientId, clientSecret, sessionSecret, publicUrl, fetchImpl = fetch }) {
  const enabled = !!(clientId && clientSecret && publicUrl);
  // Without SESSION_SECRET, derive a key from the app secret so a redeploy does not sign everyone out.
  const key = sessionSecret || (clientSecret ? crypto.createHmac('sha256', clientSecret).update('gitpay session').digest('hex') : crypto.randomBytes(32).toString('hex'));
  const secure = /^https:/.test(publicUrl || '') ? '; Secure' : '';
  const callback = `${String(publicUrl || '').replace(/\/$/, '')}/auth/callback`;

  const mac = (v) => crypto.createHmac('sha256', key).update(v).digest('base64url');
  function seal(obj, ttl) {
    const body = Buffer.from(JSON.stringify({ ...obj, exp: Math.floor(Date.now() / 1000) + ttl })).toString('base64url');
    return `${body}.${mac(body)}`;
  }
  function open(value) {
    const [body, sig] = String(value || '').split('.');
    if (!body || !sig) return null;
    const want = Buffer.from(mac(body)), got = Buffer.from(sig);
    if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return null;
    try {
      const obj = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
      return obj.exp > Date.now() / 1000 ? obj : null;
    } catch { return null; }
  }
  function cookie(req, name) {
    for (const part of String(req.headers.cookie || '').split(';')) {
      const i = part.indexOf('=');
      if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
    }
    return null;
  }
  const setCookie = (res, name, value, ttl) => res.append('Set-Cookie', `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${ttl}${secure}`);

  /** { id, login, orgs: [ids] } for a signed-in visitor, else null. */
  function user(req) {
    const s = open(cookie(req, 'gp_session'));
    return s && s.kind === 'session' ? { id: s.id, login: s.login, orgs: s.orgs || [] } : null;
  }

  function mount(app) {
    app.get('/auth/github', (req, res) => {
      if (!enabled) return res.redirect('/#/');
      const state = crypto.randomBytes(24).toString('base64url');
      setCookie(res, 'gp_state', seal({ kind: 'state', state }, 600), 600);
      const q = new URLSearchParams({ client_id: clientId, redirect_uri: callback, state, allow_signup: 'false' });
      res.redirect(`https://github.com/login/oauth/authorize?${q}`);
    });

    app.get('/auth/callback', async (req, res) => {
      const saved = open(cookie(req, 'gp_state'));
      setCookie(res, 'gp_state', '', 0);
      const { code, state } = req.query;
      if (!enabled || !saved || saved.kind !== 'state' || typeof code !== 'string' || state !== saved.state) return res.redirect('/#/signin-failed');
      try {
        const t = await fetchImpl('https://github.com/login/oauth/access_token', {
          method: 'POST', headers: { Accept: 'application/json', 'content-type': 'application/json' },
          body: JSON.stringify({ client_id: clientId, client_secret: clientSecret, code, redirect_uri: callback }),
          signal: AbortSignal.timeout(15000),
        }).then((r) => r.json());
        if (!t.access_token) throw new Error('no token');
        const headers = { Authorization: `Bearer ${t.access_token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'gitpay' };
        const get = (url) => fetchImpl(url, { headers, signal: AbortSignal.timeout(15000) }).then((r) => { if (!r.ok) throw new Error(`GitHub ${r.status}`); return r.json(); });
        const u = await get('https://api.github.com/user');
        // Public memberships only, which is also what Pump goes by for organization vaults.
        const orgs = await get(`https://api.github.com/users/${encodeURIComponent(u.login)}/orgs?per_page=30`).catch(() => []);
        setCookie(res, 'gp_session', seal({ kind: 'session', id: String(u.id), login: u.login, orgs: orgs.map((o) => String(o.id)) }, WEEK), WEEK);
        res.redirect('/#/me');
      } catch (err) {
        console.warn('[auth] sign-in failed:', err.message);
        res.redirect('/#/signin-failed');
      }
    });

    app.post('/auth/signout', (req, res) => { setCookie(res, 'gp_session', '', 0); res.json({ ok: true }); });
  }

  return { enabled, mount, user, seal };
}

module.exports = { createAuth };
