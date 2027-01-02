-- Effective privilege check for exact 0007 schema, read-only as owner/runtime.
SELECT
  has_table_privilege('app_runtime','atelier.mfa_login_challenges','SELECT')
  AND has_table_privilege('app_runtime','atelier.mfa_login_challenges','INSERT')
  AND NOT has_table_privilege('app_runtime','atelier.mfa_login_challenges','DELETE,TRUNCATE,UPDATE')
  AND has_column_privilege('app_runtime','atelier.mfa_login_challenges','challenge_digest','UPDATE')
  AND has_column_privilege('app_runtime','atelier.mfa_login_challenges','used','UPDATE')
  AND NOT has_column_privilege('app_runtime','atelier.mfa_login_challenges','user_id','UPDATE')
  AND has_column_privilege('app_runtime','atelier.users','mfa_secret','UPDATE')
  AND has_column_privilege('app_runtime','atelier.users','mfa_last_step','UPDATE')
  AND has_column_privilege('app_runtime','atelier.users','mfa_recovery_hashes','UPDATE')
  AND has_column_privilege('app_runtime','atelier.users','mfa_pending_secret','UPDATE')
  AND has_column_privilege('app_runtime','atelier.sessions','mfa_verified','UPDATE')
  AND NOT has_function_privilege('app_runtime','atelier.guard_mfa_session_insert()','EXECUTE')
  AND NOT has_function_privilege('app_runtime','atelier.guard_mfa_reauth_insert()','EXECUTE')
  AND NOT has_function_privilege('app_runtime','atelier.guard_user_mfa_version()','EXECUTE')
  AND NOT has_schema_privilege('app_runtime','atelier','CREATE')
  AND NOT has_database_privilege('app_runtime',current_database(),'TEMP')
  AND NOT EXISTS (
    SELECT 1 FROM (VALUES ('telegram_links'),('telegram_link_pending'),('telegram_outbox')) AS t(name)
    WHERE NOT has_table_privilege('app_runtime','atelier.'||t.name,'SELECT')
       OR NOT has_table_privilege('app_runtime','atelier.'||t.name,'INSERT')
       OR NOT has_table_privilege('app_runtime','atelier.'||t.name,'DELETE')
       OR has_table_privilege('app_runtime','atelier.'||t.name,'TRUNCATE,UPDATE')
  )
  AND has_column_privilege('app_runtime','atelier.telegram_links','password','UPDATE')
  AND has_column_privilege('app_runtime','atelier.telegram_links','two_factor','UPDATE')
  AND NOT has_column_privilege('app_runtime','atelier.telegram_links','user_id','UPDATE')
  AND NOT has_column_privilege('app_runtime','atelier.telegram_links','chat_id','UPDATE')
  AND NOT has_column_privilege('app_runtime','atelier.telegram_links','bot_id','UPDATE')
  AND has_column_privilege('app_runtime','atelier.telegram_link_pending','proof_digest','UPDATE')
  AND has_column_privilege('app_runtime','atelier.telegram_outbox','pending','UPDATE')
  AND NOT EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace,
      LATERAL aclexplode(COALESCE(c.relacl,acldefault('r',c.relowner))) AS a
    WHERE n.nspname='atelier' AND c.relname IN ('mfa_login_challenges','telegram_links',
      'telegram_link_pending','telegram_outbox') AND a.grantee=0
  )
  AND NOT EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace,
      LATERAL aclexplode(COALESCE(p.proacl,acldefault('f',p.proowner))) AS a
    WHERE n.nspname='atelier' AND p.proname IN ('guard_mfa_session_insert','guard_mfa_reauth_insert',
      'guard_user_mfa_version') AND a.grantee=0
  ) AS security_acl_ok;
