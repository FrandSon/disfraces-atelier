"""MFA TOTP sin alterar cuentas existentes; reto y recuperación acotados."""
from alembic import op

revision = "0006_totp"
down_revision = "0005_audit_observability"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        ALTER TABLE atelier.users
          ADD COLUMN mfa_secret bytea,
          ADD COLUMN mfa_last_step bigint CHECK (mfa_last_step >= 0),
          ADD COLUMN mfa_recovery_hashes text[] NOT NULL DEFAULT '{}'::text[],
          ADD COLUMN mfa_pending_secret bytea,
          ADD COLUMN mfa_pending_session atelier.uuid_v4,
          ADD COLUMN mfa_pending_version bigint,
          ADD COLUMN mfa_pending_expires timestamptz,
          ADD CONSTRAINT mfa_state_consistent CHECK (
            (mfa_secret IS NULL AND mfa_last_step IS NULL AND cardinality(mfa_recovery_hashes)=0)
            OR (mfa_secret IS NOT NULL AND octet_length(mfa_secret)=60 AND mfa_last_step IS NOT NULL
                AND cardinality(mfa_recovery_hashes)<=8 AND array_position(mfa_recovery_hashes,NULL) IS NULL
                AND array_to_string(mfa_recovery_hashes,',') ~ '^([0-9a-f]{64}(,[0-9a-f]{64}){0,7})?$')),
          ADD CONSTRAINT mfa_pending_consistent CHECK (
            (mfa_pending_secret IS NULL AND mfa_pending_session IS NULL
              AND mfa_pending_version IS NULL AND mfa_pending_expires IS NULL)
            OR (mfa_pending_secret IS NOT NULL AND octet_length(mfa_pending_secret)=60 AND mfa_pending_session IS NOT NULL
              AND mfa_pending_version IS NOT NULL AND mfa_pending_expires IS NOT NULL))
    """)
    # Los datos técnicos de un OTP consumido no cambian la versión pública de
    # la cuenta (invalidaría otros retos/versiones). Se mantiene la guarda
    # original para identidad, rol, password, alta/baja y regeneración.
    op.execute("""
        DROP TRIGGER guard_user_version ON atelier.users;
        CREATE FUNCTION atelier.guard_user_mfa_version() RETURNS trigger
        LANGUAGE plpgsql SET search_path=pg_catalog,atelier AS $$
        BEGIN
          IF NEW.mfa_secret IS NOT DISTINCT FROM OLD.mfa_secret
             AND OLD.mfa_secret IS NOT NULL AND NEW.mfa_last_step<OLD.mfa_last_step
          THEN RAISE check_violation USING MESSAGE='MFA counter cannot decrease'; END IF;
          IF NEW.version = OLD.version+1 THEN RETURN NEW; END IF;
          IF NEW.version=OLD.version
             AND (NEW.id,NEW.created_at,NEW.username,NEW.password_hash,NEW.role,NEW.active,
                 NEW.must_reset,NEW.mfa_secret) IS NOT DISTINCT FROM
                 (OLD.id,OLD.created_at,OLD.username,OLD.password_hash,OLD.role,OLD.active,
                  OLD.must_reset,OLD.mfa_secret)
             AND (NEW.mfa_recovery_hashes IS NOT DISTINCT FROM OLD.mfa_recovery_hashes
                  OR (NEW.mfa_recovery_hashes <@ OLD.mfa_recovery_hashes
                      AND cardinality(NEW.mfa_recovery_hashes)=cardinality(OLD.mfa_recovery_hashes)-1))
             AND (NEW.mfa_last_step,NEW.mfa_recovery_hashes,NEW.mfa_pending_secret,
                  NEW.mfa_pending_session,NEW.mfa_pending_version,NEW.mfa_pending_expires)
                 IS DISTINCT FROM
                 (OLD.mfa_last_step,OLD.mfa_recovery_hashes,OLD.mfa_pending_secret,
                  OLD.mfa_pending_session,OLD.mfa_pending_version,OLD.mfa_pending_expires)
          THEN RETURN NEW; END IF;
          RAISE check_violation USING MESSAGE='version must increment';
        END $$;
        CREATE TRIGGER guard_user_version BEFORE UPDATE ON atelier.users
          FOR EACH ROW EXECUTE FUNCTION atelier.guard_user_mfa_version();
        REVOKE ALL ON FUNCTION atelier.guard_user_mfa_version() FROM PUBLIC,app_runtime
    """)
    # Un reto por cuenta y transporte, aun incluyendo expirados: cardinalidad acotada.
    op.execute("""
        CREATE TABLE atelier.mfa_login_challenges (
            id atelier.uuid_v4 PRIMARY KEY DEFAULT gen_random_uuid(),
            user_id atelier.uuid_v4 NOT NULL REFERENCES atelier.users(id),
            client atelier.client_type NOT NULL,
            challenge_digest atelier.digest NOT NULL UNIQUE,
            preauth_digest atelier.digest,
            user_version bigint NOT NULL CHECK (user_version>0),
            expires_at timestamptz NOT NULL,
            used boolean NOT NULL DEFAULT false,
            UNIQUE(user_id,client),
            CHECK ((client='web' AND preauth_digest IS NOT NULL)
                 OR (client='android' AND preauth_digest IS NULL))
        )
    """)
    op.execute("""
        REVOKE ALL ON atelier.mfa_login_challenges FROM PUBLIC,app_runtime;
        GRANT SELECT,INSERT ON atelier.mfa_login_challenges TO app_runtime;
        GRANT UPDATE(challenge_digest,preauth_digest,user_version,expires_at,used)
          ON atelier.mfa_login_challenges TO app_runtime;
        GRANT UPDATE(mfa_secret,mfa_last_step,mfa_recovery_hashes,mfa_pending_secret,
                     mfa_pending_session,mfa_pending_version,mfa_pending_expires)
          ON atelier.users TO app_runtime;
        ALTER TABLE atelier.sessions ADD COLUMN mfa_verified boolean NOT NULL DEFAULT false;
        ALTER TABLE atelier.reauth_tokens ADD COLUMN mfa_verified boolean NOT NULL DEFAULT false;
        GRANT UPDATE(mfa_verified) ON atelier.sessions TO app_runtime
    """)
    op.execute("""
        ALTER TABLE atelier.reauth_tokens DROP CONSTRAINT reauth_tokens_purpose_check;
        ALTER TABLE atelier.reauth_tokens ADD CONSTRAINT reauth_tokens_purpose_check
          CHECK(purpose IN ('createUser','updateUser','unlockUser','resetUser','updateModel',
                           'createUnit','updateUnit','createComponent','updateComponent',
                           'createTariff','settleReturn','reversePayment','manageTelegram'))
    """)
    # Defensa contra rollback accidental a binario anterior: los INSERT legacy
    # no aportan la marca de factor; esto no sustituye verificar prueba en backend.
    op.execute("""
        CREATE FUNCTION atelier.guard_mfa_session_insert() RETURNS trigger
        LANGUAGE plpgsql SET search_path=pg_catalog,atelier AS $$
        BEGIN
          IF EXISTS(SELECT 1 FROM atelier.users WHERE id=NEW.user_id AND mfa_secret IS NOT NULL)
             AND NOT NEW.mfa_verified THEN
             RAISE check_violation USING MESSAGE='MFA verification required';
          END IF;
          RETURN NEW;
        END $$;
        CREATE TRIGGER guard_mfa_session_insert BEFORE INSERT ON atelier.sessions
          FOR EACH ROW EXECUTE FUNCTION atelier.guard_mfa_session_insert();
        CREATE FUNCTION atelier.guard_mfa_reauth_insert() RETURNS trigger
        LANGUAGE plpgsql SET search_path=pg_catalog,atelier AS $$
        BEGIN
          IF EXISTS(SELECT 1 FROM atelier.sessions s JOIN atelier.users u ON u.id=s.user_id
                    WHERE s.id=NEW.session_id AND u.mfa_secret IS NOT NULL)
             AND NOT NEW.mfa_verified THEN
             RAISE check_violation USING MESSAGE='MFA step-up verification required';
          END IF;
          RETURN NEW;
        END $$;
        CREATE TRIGGER guard_mfa_reauth_insert BEFORE INSERT ON atelier.reauth_tokens
          FOR EACH ROW EXECUTE FUNCTION atelier.guard_mfa_reauth_insert();
        REVOKE ALL ON FUNCTION atelier.guard_mfa_session_insert(),atelier.guard_mfa_reauth_insert()
          FROM PUBLIC,app_runtime
    """)
    # Trigger invoker reads only tables already readable by app_runtime.
    # Trigger execution uses permissions checked at creation time in PostgreSQL.


def downgrade() -> None:
    raise RuntimeError("Downgrade eliminaría factores MFA; usar revisión correctiva")
