/** Compatibility redirects for replaced routes. Rules come from config/routes.json "redirects" and are exact-path, GET/HEAD only.
 * Never applied to the API, to links people hold in email (unsubscribe, verify, reset, confirm), to calendar downloads or to sign-in callbacks.
 * A destination must be a same-origin absolute path; anything else is dropped, so the table cannot become an open redirect.
 */
export const NEVER_REDIRECT = [/^\/api\//, /^\/unsubscribe$/, /^\/verify$/, /^\/confirm-email$/, /^\/reset$/, /^\/forgot$/, /^\/events\.ics$/, /^\/events\/\d+\.ics$/, /^\/img\/\d+$/, /^\/auth\//, /^\/callback/];

export function safeDestination(d) {
  return typeof d === 'string' && /^\/(?![/\\])[^\s]*$/.test(d) && !d.includes('\\') && !/[\u0000-\u001f]/.test(d);
}

export function compileRedirects(rules = []) {
  const table = new Map();
  for (const r of rules) {
    if (!r || typeof r.source !== 'string' || !r.source.startsWith('/') || !safeDestination(r.destination)) continue;
    if (NEVER_REDIRECT.some((re) => re.test(r.source)) || r.source === r.destination) continue;
    table.set(r.source, { destination: r.destination, status: r.permanent === false ? 307 : 308 });
  }
  return table;
}

/** Returns {status, location} or null. Safe query parameters are carried over; the destination's own query wins on a clash. */
export function resolveRedirect(table, method, pathname, search = '') {
  if (!table || (method !== 'GET' && method !== 'HEAD')) return null;
  const hit = table.get(pathname);
  if (!hit) return null;
  const to = new URL(hit.destination, 'http://localhost');
  const from = new URLSearchParams(search);
  for (const [k, val] of from) if (!to.searchParams.has(k) && /^[A-Za-z0-9_.\-]{1,64}$/.test(k) && String(val).length <= 512) to.searchParams.append(k, val);
  return { status: hit.status, location: to.pathname + (to.search || '') + (to.hash || '') };
}
