\set ON_ERROR_STOP on
BEGIN;
SET LOCAL ROLE migraciones;
REVOKE ALL ON ALL TABLES IN SCHEMA atelier FROM PUBLIC, app_runtime;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA atelier FROM PUBLIC, app_runtime;
GRANT USAGE ON TYPE atelier.uuid_v4,atelier.usd,atelier.pct,atelier.digest,atelier.user_role,atelier.client_type,atelier.physical_state,atelier.ticket_state,atelier.allocation_state,atelier.payment_kind,atelier.piece_condition,atelier.incident_kind TO app_runtime;
GRANT SELECT,INSERT ON atelier.users,atelier.sessions,atelier.login_limits,atelier.reset_tokens,atelier.reauth_tokens,atelier.customers,atelier.models,atelier.units,atelier.components,atelier.tickets,atelier.allocations,atelier.idempotency_keys TO app_runtime;
GRANT UPDATE(username,password_hash,role,active,must_reset,version) ON atelier.users TO app_runtime;
GRANT UPDATE(csrf_hash,last_seen,revoked_at) ON atelier.sessions TO app_runtime;
GRANT UPDATE(attempts,window_start,locked_until) ON atelier.login_limits TO app_runtime;
GRANT UPDATE(used_at) ON atelier.reset_tokens,atelier.reauth_tokens TO app_runtime;
GRANT UPDATE(name,phone,email,active) ON atelier.customers TO app_runtime;
GRANT UPDATE(name,category,description,active,version) ON atelier.models TO app_runtime;
GRANT UPDATE(size,physical_state,last_return_date,version) ON atelier.units TO app_runtime;
GRANT UPDATE(name,expected_qty,condition,replacement_cost,active) ON atelier.components TO app_runtime;
GRANT UPDATE(status,due_date,delivered_at,closed_at,version) ON atelier.tickets TO app_runtime;
GRANT UPDATE(period,status,agreed_price) ON atelier.allocations TO app_runtime;
GRANT UPDATE(result_id,result_status,result_snapshot) ON atelier.idempotency_keys TO app_runtime;
GRANT SELECT,INSERT ON atelier.tariff_versions,atelier.unit_events,atelier.ticket_components,atelier.extensions,atelier.returns,atelier.inspections,atelier.incidents,atelier.settlements,atelier.settlement_units,atelier.payment_receipts,atelier.payments TO app_runtime;
GRANT SELECT ON atelier.allocation_component_terms TO app_runtime; -- Solo trigger controlado puede crear términos.
-- No UPDATE/DELETE/TRUNCATE/SELECT en tabla cruda ni RETURNING. Consultar proyección.
GRANT INSERT ON atelier.audit_logs TO app_runtime;
GRANT SELECT ON atelier.audit_summary TO app_runtime;
GRANT EXECUTE ON FUNCTION atelier.expire_reservations(),atelier.revoke_user_sessions(uuid) TO app_runtime;
-- purge_expired_auth y propiedad de todos los objetos: migraciones.
COMMIT;
