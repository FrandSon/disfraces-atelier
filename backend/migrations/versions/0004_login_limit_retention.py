"""CAPA F7: retención acotada de contadores HMAC de autenticación."""
from alembic import op

revision = "0004_login_limit_retention"
down_revision = "0003_snapshot_and_revocation"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("CREATE INDEX login_limits_retention ON atelier.login_limits(window_start,id)")
    op.execute("""
        CREATE FUNCTION atelier.purge_stale_login_limits(p_limit integer DEFAULT 500)
        RETURNS integer LANGUAGE plpgsql SET search_path=pg_catalog,atelier AS $$
        DECLARE n integer; cutoff timestamptz := statement_timestamp() - interval '7 days';
        BEGIN
            IF p_limit IS NULL OR p_limit < 1 OR p_limit > 1000 THEN
                RAISE invalid_parameter_value USING MESSAGE='purge limit must be between 1 and 1000';
            END IF;
            -- Conservar ventanas recientes y locks aún activos o recién vencidos.
            -- SKIP LOCKED evita interferir con login/reset/lockout concurrentes.
            WITH doomed AS (
                SELECT id FROM atelier.login_limits
                WHERE window_start < cutoff AND (locked_until IS NULL OR locked_until < cutoff)
                ORDER BY window_start,id LIMIT p_limit FOR UPDATE SKIP LOCKED
            )
            DELETE FROM atelier.login_limits AS counters USING doomed
                WHERE counters.id=doomed.id;
            GET DIAGNOSTICS n=ROW_COUNT;
            RETURN n;
        END $$
    """)
    op.execute("REVOKE ALL ON FUNCTION atelier.purge_stale_login_limits(integer) FROM PUBLIC, app_runtime")
    # No grant DELETE ni ejecución al runtime; el canal propietario invoca explícitamente.


def downgrade() -> None:
    raise RuntimeError("Downgrade eliminaría control de retención; usar revisión correctiva")
