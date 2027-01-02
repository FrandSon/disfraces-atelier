"""Vinculación voluntaria y outbox acotada de alertas Telegram."""
from alembic import op

revision = "0007_telegram_alerts"
down_revision = "0006_totp"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""CREATE TABLE atelier.telegram_links (
        id atelier.uuid_v4 PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id atelier.uuid_v4 NOT NULL UNIQUE REFERENCES atelier.users(id) ON DELETE CASCADE,
        bot_id bigint NOT NULL CHECK (bot_id BETWEEN 1 AND 4503599627370495),
        chat_id bigint NOT NULL UNIQUE CHECK (chat_id BETWEEN 1 AND 4503599627370495),
        created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        login boolean NOT NULL DEFAULT true,
        suspicious boolean NOT NULL DEFAULT true,
        password boolean NOT NULL DEFAULT true,
        two_factor boolean NOT NULL DEFAULT true
    )""")
    op.execute("""CREATE TABLE atelier.telegram_link_pending (
        user_id atelier.uuid_v4 PRIMARY KEY REFERENCES atelier.users(id) ON DELETE CASCADE,
        session_id atelier.uuid_v4 NOT NULL REFERENCES atelier.sessions(id) ON DELETE CASCADE,
        nonce_digest atelier.digest NOT NULL UNIQUE,
        bot_id bigint NOT NULL CHECK (bot_id BETWEEN 1 AND 4503599627370495),
        created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        expires_at timestamptz NOT NULL,
        chat_id bigint CHECK (chat_id BETWEEN 1 AND 4503599627370495),
        proof_digest atelier.digest,
        attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
        CHECK (expires_at > created_at AND expires_at <= created_at + interval '10 minutes'),
        CHECK ((chat_id IS NULL) = (proof_digest IS NULL))
    )""")
    op.execute("""CREATE TABLE atelier.telegram_outbox (
        binding_id atelier.uuid_v4 NOT NULL REFERENCES atelier.telegram_links(id) ON DELETE CASCADE,
        event_type text NOT NULL CHECK (event_type IN ('login','suspicious','password_changed',
            'password_reset_requested','mfa_enabled','mfa_disabled')),
        occurred_at timestamptz NOT NULL,
        available_at timestamptz NOT NULL,
        attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 3),
        pending boolean NOT NULL DEFAULT true,
        lease atelier.uuid_v4,
        PRIMARY KEY(binding_id,event_type),
        CHECK (available_at >= occurred_at)
    )""")
    op.execute("""CREATE INDEX telegram_outbox_due ON atelier.telegram_outbox(available_at)
        WHERE pending""")
    op.execute("REVOKE ALL ON atelier.telegram_links,atelier.telegram_link_pending,atelier.telegram_outbox FROM PUBLIC,app_runtime")
    op.execute("GRANT SELECT,INSERT,DELETE ON atelier.telegram_links,atelier.telegram_link_pending,atelier.telegram_outbox TO app_runtime")
    op.execute("GRANT UPDATE(login,suspicious,password,two_factor) ON atelier.telegram_links TO app_runtime")
    op.execute("GRANT UPDATE(session_id,nonce_digest,bot_id,created_at,expires_at,chat_id,proof_digest,attempts) ON atelier.telegram_link_pending TO app_runtime")
    op.execute("GRANT UPDATE(occurred_at,available_at,attempts,pending,lease) ON atelier.telegram_outbox TO app_runtime")


def downgrade() -> None:
    raise RuntimeError("Downgrade eliminaría preferencias y evidencia de alertas; usar revisión correctiva")
