"""New PostgreSQL privilege boundary. Test exact SQL used for remote update."""
from pathlib import Path
from sqlalchemy import create_engine, text
from test_migrations import local_url


def test_security_acl_detects_broad_or_public_grants():
    path = Path(__file__).resolve().parents[2]/"scripts/check-security-acl.sql"
    query=text(path.read_text(encoding="utf-8"))
    engine=create_engine(local_url("MIGRATION_DATABASE_URL"),hide_parameters=True)
    try:
        with engine.connect() as conn:
            tx=conn.begin()
            try:
                assert conn.scalar(query) is True
                # Adversarial temporary privileges must fail the rollout check.
                for grant in (
                    "GRANT DELETE ON atelier.mfa_login_challenges TO app_runtime",
                    "GRANT UPDATE(chat_id) ON atelier.telegram_links TO app_runtime",
                    "GRANT SELECT ON atelier.telegram_outbox TO PUBLIC",
                    "GRANT EXECUTE ON FUNCTION atelier.guard_mfa_session_insert() TO app_runtime",
                ):
                    nested=conn.begin_nested()
                    try:
                        conn.execute(text(grant))
                        assert conn.scalar(query) is False
                    finally:
                        nested.rollback()
                assert conn.scalar(query) is True
            finally:
                tx.rollback()
    finally:
        engine.dispose()
