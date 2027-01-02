"""Challenge pre-auth de un uso: invalida nonce en servidor incluso tras éxito."""
from alembic import op

revision = "0002_preauth_nonces"
down_revision = "0001_baseline"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        CREATE TABLE atelier.preauth_nonces (
            id atelier.uuid_v4 PRIMARY KEY DEFAULT gen_random_uuid(),
            nonce_digest atelier.digest NOT NULL UNIQUE,
            created_at timestamptz NOT NULL DEFAULT now(),
            expires_at timestamptz NOT NULL CHECK (
                expires_at > created_at AND expires_at <= created_at + interval '10 minutes'
            ),
            used_at timestamptz CHECK (used_at IS NULL OR used_at BETWEEN created_at AND expires_at)
        )
    """)
    op.execute("CREATE INDEX preauth_nonces_expiry ON atelier.preauth_nonces(expires_at)")
    op.execute("""
        CREATE TRIGGER guard_preauth_token BEFORE UPDATE ON atelier.preauth_nonces
        FOR EACH ROW EXECUTE FUNCTION atelier.guard_used_token()
    """)
    op.execute("REVOKE ALL ON atelier.preauth_nonces FROM PUBLIC, app_runtime")
    op.execute("GRANT SELECT, INSERT ON atelier.preauth_nonces TO app_runtime")
    op.execute("GRANT UPDATE(used_at) ON atelier.preauth_nonces TO app_runtime")
    op.execute("""
        CREATE OR REPLACE FUNCTION atelier.purge_expired_auth() RETURNS integer
        LANGUAGE plpgsql SET search_path=pg_catalog,atelier AS $$
        DECLARE n integer;
        BEGIN
            DELETE FROM atelier.preauth_nonces WHERE expires_at < now() - interval '7 days';
            DELETE FROM atelier.reauth_tokens WHERE expires_at<now()-interval '7 days'
                OR session_id IN(SELECT id FROM atelier.sessions WHERE expires_at<now()-interval '7 days'
                OR revoked_at<now()-interval '7 days');
            DELETE FROM atelier.reset_tokens WHERE expires_at<now()-interval '7 days';
            DELETE FROM atelier.sessions WHERE expires_at<now()-interval '7 days' OR revoked_at<now()-interval '7 days';
            GET DIAGNOSTICS n=ROW_COUNT; RETURN n;
        END $$
    """)
    op.execute("REVOKE ALL ON FUNCTION atelier.purge_expired_auth() FROM PUBLIC, app_runtime")


def downgrade() -> None:
    raise RuntimeError("Downgrade bloquearía protección contra replay; usar revisión correctiva")
