import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.mjs';

const at = (relative) => fileURLToPath(new URL(relative, import.meta.url));
const { rewrites } = JSON.parse(readFileSync(at('../vercel.json'), 'utf8'));
const port = Number(process.env.PORT) || 3000;

createApp({ env: process.env, apiDir: at('../api'), publicDir: at('../public'), rewrites })
  .listen(port, () => console.log(`listening on ${port}`));
