import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// The wording is chosen when the application starts (PRIVACY_STATE is deployment configuration), so each state is rendered by a fresh process.
const harness = fileURLToPath(new URL('./club-harness.mjs', import.meta.url));
const render = (state) => {
  const env = { ...process.env }; delete env.PRIVACY_STATE; if (state !== undefined) env.PRIVACY_STATE = state;
  const code = `import { startHarness } from ${JSON.stringify(harness)}; const h = await startHarness(); const r = await h.send('/privacy'); process.stdout.write(String(r.status) + '\\n' + (await r.text()).replace(/^[\\s\\S]*?<h3>Services we use<\\/h3>/, '').replace(/<h3>Cookies[\\s\\S]*$/, '')); await h.close();`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { env, encoding: 'utf8', timeout: 60000 });
  assert.equal(r.status, 0, r.stderr.slice(-400)); const [status, ...rest] = r.stdout.split('\n'); assert.equal(status, '200'); return rest.join('\n');
};

test('the privacy page describes today by default and the Railway state only when the cutover switch is exactly "cutover"', () => {
  const today = render(undefined);
  assert.match(today, /The site runs on Cloudflare, which hosts the code, stores our database/); assert.doesNotMatch(today, /run on Railway/, 'planned infrastructure is not presented as fact');
  assert.match(render('something-else'), /runs on Cloudflare/);
  const after = render('cutover');
  assert.match(after, /The site and its database run on Railway/); assert.doesNotMatch(after, /The site runs on Cloudflare, which hosts the code, stores our database/);
});
