// Deterministic FAKE data shaped like the D1 export, for rehearsals and tests. Nothing here comes from a real person.
// All addresses are under example.test (reserved), the hashes are not valid for any password.
export function synthetic() {
  const iso = (d) => `2026-1${1 + (d % 2)}-${String(1 + (d % 27)).padStart(2, '0')} 10:00:00`;
  const users = [
    { id: 1, name: 'Ama Test', email: 'ama@example.test', verified: 1, admin: 1 },
    { id: 2, name: 'Kofi Test', email: 'kofi@example.test', verified: 1 },
    { id: 3, name: 'Esi Test', email: 'esi@example.test', verified: 0 },
    { id: 4, name: 'Household A', email: 'shared@example.test', verified: 1 },
    { id: 7, name: 'No Canonical', email: 'nobody@example.test', verified: 1, disabled: 1 },
  ].map((u) => ({ id: u.id, name: u.name, email: u.email, party_size: 2, notes: u.id === 2 ? 'no nuts' : null, pw_hash: 'x'.repeat(43) + u.id, pw_salt: 'y'.repeat(22) + u.id,
    failed_attempts: 0, locked_until: 0, created_at: iso(u.id), email_verified: u.verified, is_admin: u.admin || 0, pending_email: u.id === 2 ? 'kofi2@example.test' : null,
    disabled: u.disabled || 0, notify_announcements: u.id === 3 ? 0 : 1, unsub_key: `unsub-key-${u.id}` }));
  const items = [1, 2, 3].map((i) => ({ id: i, name: `Sample item ${i}`, unit: 'kg', benchmark_pesewas: 1000 * i, member_pesewas: 900 * i, available: 1, sort: i, created_at: iso(i), image_v: i === 2 ? 3 : 0 }));
  const votes = [{ item_id: 1, voter: 'u:2', ip_hash: 'h1', created_at: iso(1) }, { item_id: 2, voter: 'a:abc', ip_hash: 'h2', created_at: iso(2) }, { item_id: 2, voter: 'u:1', ip_hash: 'h3', created_at: iso(3) }];
  const announcements = [{ id: 1, title: 'Welcome', body: 'First post', published: 1, pinned: 1, author_email: 'ama@example.test', created_at: iso(1), updated_at: null, emailed_at: iso(1) }, { id: 5, title: 'Draft', body: 'Later', published: 0, pinned: 0, author_email: 'ama@example.test', created_at: iso(5), updated_at: iso(6), emailed_at: null }];
  const events = [{ id: 1, title: 'Pickup', starts_at: '2027-01-09 09:00', location: 'Hall', description: 'Bring bags', published: 1, created_at: iso(1) }];
  const audit_log = [{ id: 1, at: iso(1), actor_id: 1, actor_email: 'ama@example.test', action: 'item.create', target: 'item 1', detail: '' }, { id: 9, at: iso(2), actor_id: 1, actor_email: 'ama@example.test', action: 'announcement.create', target: 'announcement 1 Welcome', detail: 'published' }];
  const login_events = [{ id: 1, user_id: 2, at: iso(1), result: 'success', device: 'Chrome on Android', country: 'GH', net: 'a1b2c3' }, { id: 4, user_id: 2, at: iso(2), result: 'failed', device: 'Chrome on Android', country: 'GH', net: 'a1b2c3' }];
  return { users, items, votes, announcements, events, audit_log, login_events,
    sessions: [{ token_hash: 'never-migrated', user_id: 1, expires_at: 1 }], tokens: [{ token_hash: 'never-migrated', user_id: 3, purpose: 'verify', expires_at: 1, created_at: 1 }] };
}
