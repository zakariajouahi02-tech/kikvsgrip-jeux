// The accounts: sign in with a code sent by email, one save per player. No dependency: Node 22 and its own SQLite.
// Kept: the email, the date of consent, the player's own save. Never kept: codes in clear, IP addresses, anything else.
import { createServer } from 'node:http';
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
export const LIMITS = {
  codeLife: 10 * MIN, tries: 5, // one code
  pause: MIN, perEmailHour: 5, perEmailDay: 10, perIpHour: 10, // codes asked for
  loginsPerIpHour: 40,
  mailsPerDay: 280, // Brevo's free plan stops at 300
  session: 180 * DAY, unused: 730 * DAY,
  save: 64 * 1024,
};
const COOKIE = '__Host-kikvsgrip';

export function prepare(db) {
  db.exec(`
    PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA secure_delete = ON;
    CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, consent INTEGER NOT NULL, seen INTEGER NOT NULL, version INTEGER NOT NULL DEFAULT 0, save TEXT);
    CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, player TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS sessions_player ON sessions(player);
    CREATE TABLE IF NOT EXISTS codes (email TEXT PRIMARY KEY, hash TEXT NOT NULL, expires INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0);
  `);
  return db;
}

export function cleanEmail(value) {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return email.length <= 254 && /^[^\s@<>"(),;:\\[\]]{1,64}@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,}$/.test(email) && !email.includes('..') ? email : null;
}

class Refusal extends Error {
  constructor(status, error, more = {}) { super(error); this.status = status; this.body = { error, ...more }; }
}

// origin: the address of the game. secret: 32 characters or more. sendCode(email, code): sends the email.
export function createApp({ db, origin, secret, sendCode, now = Date.now, limits = LIMITS }) {
  if (!secret || secret.length < 32) throw new Error('The secret must have at least 32 characters');
  prepare(db);
  const q = Object.fromEntries(Object.entries({
    code: 'SELECT * FROM codes WHERE email = ?',
    putCode: 'INSERT INTO codes (email, hash, expires, tries) VALUES (?, ?, ?, 0) ON CONFLICT(email) DO UPDATE SET hash = excluded.hash, expires = excluded.expires, tries = 0',
    tried: 'UPDATE codes SET tries = tries + 1 WHERE email = ?',
    dropCode: 'DELETE FROM codes WHERE email = ?',
    byEmail: 'SELECT * FROM players WHERE email = ?',
    addPlayer: 'INSERT INTO players (id, email, consent, seen) VALUES (?, ?, ?, ?)',
    seen: 'UPDATE players SET seen = ? WHERE id = ?',
    putSave: 'UPDATE players SET save = ?, version = version + 1, seen = ? WHERE id = ? AND version = ?',
    dropPlayer: 'DELETE FROM players WHERE id = ?',
    addSession: 'INSERT INTO sessions (token, player, expires) VALUES (?, ?, ?)',
    session: 'SELECT players.* FROM sessions JOIN players ON players.id = sessions.player WHERE token = ? AND expires > ?',
    renew: 'UPDATE sessions SET expires = ? WHERE token = ?',
    dropSession: 'DELETE FROM sessions WHERE token = ?',
    oldCodes: 'DELETE FROM codes WHERE expires <= ?',
    oldSessions: 'DELETE FROM sessions WHERE expires <= ?',
    oldPlayers: 'DELETE FROM players WHERE seen <= ?',
  }).map(([k, sql]) => [k, db.prepare(sql)]));

  const hashCode = (email, code) => createHmac('sha256', secret).update(`${email}\n${code}`).digest('hex');
  const hashToken = (token) => createHash('sha256').update(token).digest('hex');

  // Counters live in memory only, under a hashed name: they are gone after a day, or when the server restarts.
  const hits = new Map();
  const keyOf = (kind, who) => createHmac('sha256', secret).update(`${kind}\n${who}`).digest('base64');
  const recent = (kind, who, span) => (hits.get(keyOf(kind, who)) ?? []).filter((t) => t > now() - span);
  const hit = (kind, who) => { const k = keyOf(kind, who); hits.set(k, [...(hits.get(k) ?? []).filter((t) => t > now() - DAY), now()]); };
  const check = (kind, who, span, max) => {
    const list = recent(kind, who, span);
    if (list.length >= max) throw new Refusal(429, 'wait', { seconds: Math.ceil((list[list.length - max] + span - now()) / 1000) });
  };

  function sweep() {
    const t = now();
    q.oldCodes.run(t); q.oldSessions.run(t); q.oldPlayers.run(t - limits.unused);
    for (const [k, list] of hits) if (list.at(-1) <= t - DAY) hits.delete(k);
  }

  const cookie = (token, age) => `${COOKIE}=${token}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Strict`;
  const tokenOf = (req) => (req.headers.cookie ?? '').split(/; */).find((c) => c.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1) ?? '';
  const playerOf = (req) => {
    const token = tokenOf(req), player = token && q.session.get(hashToken(token), now());
    if (!player) throw new Refusal(401, 'signed-out');
    return { player, token };
  };
  const show = (p) => ({ id: p.id, email: p.email, version: p.version, save: p.save && JSON.parse(p.save) });

  const routes = {
    async 'POST /api/code'({ email: raw, age, consent }, req, ip) {
      const email = cleanEmail(raw);
      if (!email) throw new Refusal(400, 'email');
      if (age !== true || consent !== true) throw new Refusal(400, 'consent');
      check('email', email, limits.pause, 1);
      check('email', email, HOUR, limits.perEmailHour);
      check('email', email, DAY, limits.perEmailDay);
      check('ip', ip, HOUR, limits.perIpHour);
      if (recent('mails', '', DAY).length >= limits.mailsPerDay) throw new Refusal(503, 'busy');
      hit('email', email); hit('ip', ip); hit('mails', '');
      const code = String(randomInt(1_000_000)).padStart(6, '0');
      q.putCode.run(email, hashCode(email, code), now() + limits.codeLife);
      try { await sendCode(email, code); } catch (e) {
        console.error('Email not sent:', e.message); // never the address
        q.dropCode.run(email);
        hits.delete(keyOf('email', email));
        throw new Refusal(502, 'mail');
      }
      return { ok: true }; // the same answer whether the account exists or not
    },

    async 'POST /api/login'({ email: raw, code }, req, ip) {
      const email = cleanEmail(raw);
      check('login', ip, HOUR, limits.loginsPerIpHour);
      hit('login', ip);
      const row = email && q.code.get(email);
      if (!row || row.expires <= now() || row.tries >= limits.tries) throw new Refusal(400, 'expired');
      q.tried.run(email);
      if (!timingSafeEqual(Buffer.from(row.hash), Buffer.from(hashCode(email, String(code)))))
        throw new Refusal(400, row.tries + 1 >= limits.tries ? 'expired' : 'code');
      q.dropCode.run(email);
      let player = q.byEmail.get(email);
      if (!player) { q.addPlayer.run(randomBytes(12).toString('hex'), email, now(), now()); player = q.byEmail.get(email); }
      const token = randomBytes(32).toString('base64url');
      q.addSession.run(hashToken(token), player.id, now() + limits.session);
      return [show(player), cookie(token, limits.session / 1000)];
    },

    async 'GET /api/me'(_, req) {
      const { player, token } = playerOf(req);
      q.seen.run(now(), player.id);
      q.renew.run(now() + limits.session, hashToken(token));
      return [show(player), cookie(token, limits.session / 1000)];
    },

    async 'PUT /api/save'({ version, save }, req) {
      const { player } = playerOf(req);
      if (!Number.isInteger(version) || !save || typeof save !== 'object' || Array.isArray(save)) throw new Refusal(400, 'save');
      const text = JSON.stringify(save);
      if (Buffer.byteLength(text) > limits.save) throw new Refusal(413, 'save');
      // Another device saved in the meantime: the game merges, then tries again.
      if (!q.putSave.run(text, now(), player.id, version).changes) throw new Refusal(409, 'newer');
      return { version: version + 1 };
    },

    async 'POST /api/logout'(_, req) {
      q.dropSession.run(hashToken(tokenOf(req)));
      return [{ ok: true }, cookie('', 0)];
    },

    async 'DELETE /api/me'(_, req) {
      const { player } = playerOf(req);
      q.dropCode.run(player.email);
      q.dropPlayer.run(player.id); // its sessions go with it
      db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
      return [{ ok: true }, cookie('', 0)];
    },
  };

  async function body(req) {
    if (req.method === 'GET') return {};
    // Together with the SameSite cookie: no other site can act for the player.
    if (req.headers.origin !== origin) throw new Refusal(403, 'origin');
    if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) throw new Refusal(415, 'type');
    const parts = [];
    let size = 0;
    for await (const part of req) {
      if ((size += part.length) > limits.save + 1024) throw new Refusal(413, 'save');
      parts.push(part);
    }
    try {
      const value = JSON.parse(Buffer.concat(parts).toString() || '{}');
      if (value && typeof value === 'object') return value;
    } catch { /* below */ }
    throw new Refusal(400, 'json');
  }

  async function handler(req, res) {
    let status = 200, answer, setCookie;
    try {
      const route = routes[`${req.method} ${req.url.split('?')[0]}`];
      if (!route) throw new Refusal(404, 'not-found');
      // Caddy sits in front and adds the visitor's address at the end of this header.
      const ip = (req.headers['x-forwarded-for'] ?? '').split(',').pop().trim() || req.socket.remoteAddress;
      const out = await route(await body(req), req, ip);
      [answer, setCookie] = Array.isArray(out) ? out : [out];
    } catch (e) {
      if (!(e instanceof Refusal)) console.error(e);
      status = e.status ?? 500;
      answer = e.body ?? { error: 'server' };
    }
    if (!req.complete) res.setHeader('connection', 'close');
    res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...(setCookie && { 'set-cookie': setCookie }) });
    res.end(JSON.stringify(answer));
  }

  sweep();
  const timer = setInterval(sweep, HOUR);
  timer.unref();
  return { handler, sweep, server: () => createServer(handler), close: () => clearInterval(timer) };
}
