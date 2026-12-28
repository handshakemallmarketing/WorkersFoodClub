import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.mjs';

const at = (relative) => fileURLToPath(new URL(relative, import.meta.url));
const { rewrites, redirects = [] } = JSON.parse(readFileSync(at('../config/routes.json'), 'utf8'));
const port = Number(process.env.PORT) || 3000;

// The club site (ported Cloudflare Worker) is off unless CLUB_SITE_ENABLED=true; its code is not even loaded otherwise.
const extension = process.env.CLUB_SITE_ENABLED === 'true' ? await (await import('../worker-app/mount.mjs')).mountClub(process.env) : null;
createApp({ env: process.env, apiDir: at('../api'), publicDir: at('../public'), rewrites, redirects, extension })
  .listen(port, () => console.log(`listening on ${port}`));
