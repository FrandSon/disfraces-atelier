"""CAPA UX-07: señales agregadas de seguridad, separadas de bitácora append-only."""
from alembic import op

revision = "0005_audit_observability"
down_revision = "0004_login_limit_retention"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # 31 días * 8 particiones lógicas: cardinalidad fija, no se almacena
    # identidad, origen, credencial, huella ni clave proveniente del atacante.
    op.execute("""
        CREATE TABLE atelier.audit_security_counts (
            id atelier.uuid_v4 PRIMARY KEY DEFAULT gen_random_uuid(),
            created_at timestamptz NOT NULL DEFAULT now(),
            slot integer NOT NULL CHECK (slot BETWEEN 0 AND 30),
            shard integer NOT NULL CHECK (shard BETWEEN 0 AND 7),
            event_day date NOT NULL,
            blocked_requests bigint NOT NULL DEFAULT 0 CHECK (blocked_requests BETWEEN 0 AND 2147483647),
            suppressed_events bigint NOT NULL DEFAULT 0 CHECK (suppressed_events BETWEEN 0 AND 2147483647),
            CHECK (slot = mod((event_day - DATE '2000-01-01'),31)),
            UNIQUE(slot,shard)
        )
    """)
    op.execute("""
        CREATE TABLE atelier.audit_security_tracking (
            id atelier.uuid_v4 PRIMARY KEY DEFAULT gen_random_uuid(),
            created_at timestamptz NOT NULL DEFAULT now(),
            singleton boolean NOT NULL DEFAULT true UNIQUE CHECK (singleton),
            started_day date NOT NULL
        )
    """)
    op.execute("""
        INSERT INTO atelier.audit_security_tracking(started_day)
        VALUES ((clock_timestamp() AT TIME ZONE 'America/Guayaquil')::date)
    """)
    op.execute("""
        CREATE VIEW atelier.audit_security_daily AS
        SELECT event_day,sum(blocked_requests)::bigint AS blocked_requests,
               sum(suppressed_events)::bigint AS suppressed_events
        FROM atelier.audit_security_counts GROUP BY event_day
    """)
    op.execute("""
        CREATE VIEW atelier.audit_security_coverage AS
        SELECT started_day FROM atelier.audit_security_tracking
    """)
    op.execute("""
        CREATE FUNCTION atelier.add_audit_security_counts(p_day date, p_shard integer,
            p_blocked integer, p_suppressed integer)
        RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,atelier AS $$
        DECLARE local_day date := (clock_timestamp() AT TIME ZONE 'America/Guayaquil')::date;
        BEGIN
            IF p_day IS NULL OR p_day < local_day-30 OR p_day > local_day
               OR p_shard IS NULL OR p_shard NOT BETWEEN 0 AND 7
               OR p_blocked IS NULL OR p_blocked < 0
               OR p_suppressed IS NULL OR p_suppressed < 0
               OR (p_blocked=0 AND p_suppressed=0)
            THEN RAISE invalid_parameter_value USING MESSAGE='invalid aggregate increment'; END IF;
            INSERT INTO atelier.audit_security_counts AS stored
                  (slot,shard,event_day,blocked_requests,suppressed_events)
            VALUES (mod((p_day-DATE '2000-01-01'),31),p_shard,p_day,p_blocked,p_suppressed)
            ON CONFLICT(slot,shard) DO UPDATE
            SET event_day=EXCLUDED.event_day,
                blocked_requests=least(2147483647,
                    CASE WHEN stored.event_day=EXCLUDED.event_day
                       THEN stored.blocked_requests+EXCLUDED.blocked_requests
                       ELSE EXCLUDED.blocked_requests END),
                suppressed_events=least(2147483647,
                    CASE WHEN stored.event_day=EXCLUDED.event_day
                       THEN stored.suppressed_events+EXCLUDED.suppressed_events
                       ELSE EXCLUDED.suppressed_events END)
            WHERE stored.event_day <= EXCLUDED.event_day;
        END $$
    """)
    op.execute("""
        REVOKE ALL ON atelier.audit_security_counts,atelier.audit_security_tracking,
            atelier.audit_security_daily,atelier.audit_security_coverage FROM PUBLIC,app_runtime
    """)
    op.execute("REVOKE ALL ON FUNCTION atelier.add_audit_security_counts(date,integer,integer,integer) FROM PUBLIC,app_runtime")
    op.execute("GRANT EXECUTE ON FUNCTION atelier.add_audit_security_counts(date,integer,integer,integer) TO app_runtime")
    op.execute("GRANT SELECT ON atelier.audit_security_daily,atelier.audit_security_coverage TO app_runtime")


def downgrade() -> None:
    raise RuntimeError("Downgrade eliminaría señales de seguridad; usar revisión correctiva")
