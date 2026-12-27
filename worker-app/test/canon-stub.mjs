// Minimal stand-ins for the main app's canonical tables, so the standalone club tests can exercise canonical admin authority.
// (The mounted-app tests in tests/node/club-bridge.test.mjs use the real migrated schema.)
export async function setupCanonStub(pool) {
  for (const t of ['employee_session', 'application_authority_grant', 'application_identity_binding', 'application_membership', 'application_participant', 'member_session', 'membership_application']) await pool.query(`DROP TABLE IF EXISTS public.${t} CASCADE`);
  await pool.query(`CREATE TABLE public.application_participant(participant_id text primary key)`);
  await pool.query(`CREATE TABLE public.application_membership(membership_id text primary key, participant_id text, state text, standing text)`);
  await pool.query(`CREATE TABLE public.application_identity_binding(participant_id text, state text)`);
  await pool.query(`CREATE TABLE public.application_authority_grant(grant_id text primary key, actor_id text, actions text[], target_prefix text, valid_from timestamptz, valid_until timestamptz, revoked_at timestamptz)`);
  await pool.query(`CREATE TABLE public.employee_session(session_id text primary key, participant_id text, expires_at timestamptz, revoked_at timestamptz)`);
  await pool.query(`CREATE TABLE public.member_session(session_id text primary key, membership_id text, participant_id text, state text, expires_at timestamptz, revoked_at timestamptz)`);
}

/** Gives the club account (by email) a CONFIRMED link to an active membership plus a live canonical grant and employee session. */
export async function grantCanonicalAdmin(pool, email, { actions = ['authority:owner'] } = {}) {
  const id = (await pool.query('SELECT id FROM club.users WHERE email=$1', [email])).rows[0].id;
  const p = 'p-' + id, m = 'm-' + id;
  await pool.query('INSERT INTO public.application_participant VALUES($1)', [p]);
  await pool.query(`INSERT INTO public.application_membership VALUES($1,$2,'ACTIVE','ACTIVE')`, [m, p]);
  await pool.query(`INSERT INTO public.application_identity_binding VALUES($1,'ACTIVE')`, [p]);
  await pool.query(`INSERT INTO public.application_authority_grant VALUES($1,$2,$3,NULL,now()-interval '1 day',NULL,NULL)`, ['g-' + id, p, actions]);
  await pool.query(`INSERT INTO public.employee_session VALUES($1,$2,now()+interval '1 hour',NULL)`, ['e-' + id, p]);
  await pool.query(`INSERT INTO club.identity_crosswalk(account_id,state,canonical_membership_id,reason,reviewed_by,reviewed_at) VALUES($1,'CONFIRMED',$2,'test',$3,now())`, [id, m, 'test-reviewer']);
  return { id, participant: p, membership: m };
}

/** Marks the account's current club sessions as opened from a member session (the only kind that may administer). */
export async function markBridged(pool, id) { await pool.query(`UPDATE club.sessions SET member_session_id='member-session:test' WHERE user_id=$1`, [id]); }
