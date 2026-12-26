// Signing in and keeping the save in step with the server. The session itself is a cookie that no script can read.
import { merge } from './sync.js';

const KEY = 'kikvsgrip.account';
let memory = null; // used when the browser blocks localStorage

// { id, email, version, base, out }: out = the session has ended, the numbers are still here
export function loadAccount() {
  try { return JSON.parse(localStorage.getItem(KEY)) ?? memory; } catch { return memory; }
}
export function saveAccount(account) {
  memory = account;
  try { if (account) localStorage.setItem(KEY, JSON.stringify(account)); else localStorage.removeItem(KEY); } catch { /* private mode */ }
  return account;
}

export async function call(method, what, body) {
  let r;
  try {
    r = await fetch(`api/${what}`, { method, body: body && JSON.stringify(body), headers: method === 'GET' ? {} : { 'content-type': 'application/json' }, signal: AbortSignal.timeout(12000) });
  } catch { throw Object.assign(new Error('offline'), { code: 'offline' }); }
  const data = await r.json().catch(() => ({ error: 'server' }));
  if (!r.ok) throw Object.assign(new Error(data.error), { code: data.error, seconds: data.seconds });
  return data;
}

// Sends what is new, brings back what was played elsewhere. Returns the save and the account to keep.
// first: the answer of the sign-in, when there is one.
export async function exchange(local, account, first) {
  for (let go = 0; go < 4; go++) {
    const mine = first ?? await call('GET', 'me');
    first = null;
    const merged = merge(local, mine.save, account?.id === mine.id ? account.base : null);
    let { version } = mine;
    if (JSON.stringify(merged) !== JSON.stringify(mine.save)) {
      try { ({ version } = await call('PUT', 'save', { version, save: merged })); } catch (e) {
        if (e.code === 'newer') continue; // another device was faster: once more with its save
        throw e;
      }
    }
    return { merged, account: { id: mine.id, email: mine.email, version, base: merged } };
  }
  throw Object.assign(new Error('busy'), { code: 'busy' });
}
