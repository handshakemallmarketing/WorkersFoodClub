-- Integrity assertions run against a RESTORED copy only. Output: one "name|PASS|FAIL|detail" line per check; counts, never row data.
\set ON_ERROR_STOP on
WITH checks(name, ok, detail) AS (
  SELECT 'required_tables_present',
         (SELECT count(*) FROM unnest(ARRAY['application_participant','application_membership','application_authority_grant','application_access_audit','application_identity_binding','catalog_listing','schema_migration']) t WHERE to_regclass('public.'||t) IS NULL) = 0,
         'missing: ' || coalesce((SELECT string_agg(t, ',') FROM unnest(ARRAY['application_participant','application_membership','application_authority_grant','application_access_audit','application_identity_binding','catalog_listing','schema_migration']) t WHERE to_regclass('public.'||t) IS NULL), 'none')
  UNION ALL SELECT 'member_numbers_unique', (SELECT count(public_member_id) - count(DISTINCT public_member_id) FROM application_membership) = 0, 'duplicates: ' || (SELECT count(public_member_id) - count(DISTINCT public_member_id) FROM application_membership)
  UNION ALL SELECT 'memberships_have_participants', (SELECT count(*) FROM application_membership m WHERE NOT EXISTS (SELECT 1 FROM application_participant p WHERE p.participant_id=m.participant_id)) = 0, 'orphans: ' || (SELECT count(*) FROM application_membership m WHERE NOT EXISTS (SELECT 1 FROM application_participant p WHERE p.participant_id=m.participant_id))
  UNION ALL SELECT 'one_active_membership_per_participant', (SELECT count(*) FROM (SELECT participant_id FROM application_membership WHERE state='ACTIVE' GROUP BY 1 HAVING count(*)>1) x) = 0, 'violations: ' || (SELECT count(*) FROM (SELECT participant_id FROM application_membership WHERE state='ACTIVE' GROUP BY 1 HAVING count(*)>1) x)
  UNION ALL SELECT 'grants_time_order_valid', (SELECT count(*) FROM application_authority_grant WHERE (valid_until IS NOT NULL AND valid_until < valid_from) OR (revoked_at IS NOT NULL AND revoked_at < valid_from)) = 0, 'violations: ' || (SELECT count(*) FROM application_authority_grant WHERE (valid_until IS NOT NULL AND valid_until < valid_from) OR (revoked_at IS NOT NULL AND revoked_at < valid_from))
  UNION ALL SELECT 'grants_have_participants', (SELECT count(*) FROM application_authority_grant g WHERE NOT EXISTS (SELECT 1 FROM application_participant p WHERE p.participant_id=g.actor_id)) = 0, 'orphans: ' || (SELECT count(*) FROM application_authority_grant g WHERE NOT EXISTS (SELECT 1 FROM application_participant p WHERE p.participant_id=g.actor_id))
  UNION ALL SELECT 'migrations_recorded', (SELECT count(*) FROM schema_migration) > 0, 'applied: ' || (SELECT count(*) FROM schema_migration)
  UNION ALL SELECT 'participants_present', (SELECT count(*) FROM application_participant) > 0, 'participants: ' || (SELECT count(*) FROM application_participant)
)
SELECT name || '|' || CASE WHEN ok THEN 'PASS' ELSE 'FAIL' END || '|' || detail FROM checks;
