// Starts the accounts server, on this machine only: Caddy receives the visitors.  node server/index.js
// Settings come from the environment, never from this repository: see server/README.md.
import { DatabaseSync } from 'node:sqlite';
import { createApp } from './app.js';
import { brevo } from './mail.js';

const { ORIGIN, SECRET, BREVO_API_KEY, MAIL_FROM, DATABASE, PORT = '8090' } = process.env;
for (const [name, value] of Object.entries({ ORIGIN, SECRET, BREVO_API_KEY, MAIL_FROM, DATABASE })) {
  if (!value) { console.error(`Missing setting: ${name}`); process.exit(1); }
}
const db = new DatabaseSync(DATABASE);
const app = createApp({ db, origin: ORIGIN, secret: SECRET, sendCode: brevo({ key: BREVO_API_KEY, from: MAIL_FROM }) });
const server = app.server().listen(Number(PORT), '127.0.0.1', () => console.log(`Accounts ready on port ${PORT}`));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(() => { app.close(); db.close(); process.exit(0); }));
