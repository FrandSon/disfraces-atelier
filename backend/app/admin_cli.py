"""Canal administrativo fuera de HTTP: alta inicial y recuperación de administrador.

No recibe contraseñas por argumentos ni expone credenciales. Requiere un login
SQL propietario limitado explícito, en proceso separado del servidor web.
"""
import argparse
import getpass
import os
import re
import sys
import warnings
from uuid import uuid4

from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.pool import NullPool

from .security import key_digest, password_hasher, password_policy

_USERNAME = re.compile(r"^[a-z0-9][a-z0-9._-]{2,63}$")
_MFA_RECOVERY_REASONS = ("device_and_codes_lost", "key_unavailable")


def admin_url(raw: str | None, mode: str):
    if not raw:
        raise RuntimeError("ADMIN_DATABASE_URL requerido (canal propietario separado)")
    try:
        url = make_url(raw)
    except (ValueError, TypeError, SQLAlchemyError):
        raise RuntimeError("URI administrativa inválida") from None
    if url.drivername not in {"postgres", "postgresql", "postgresql+psycopg"} or url.username != "migraciones":
        raise RuntimeError("Sólo login propietario PostgreSQL migraciones")
    if not url.host or not url.database or set(url.query) - {"sslmode", "sslrootcert"}:
        raise RuntimeError("Destino administrativo inválido")
    if mode == "local":
        if url.host not in {"localhost", "127.0.0.1", "::1", "db"} or not url.database.startswith("atelier_lab"):
            raise RuntimeError("Destino no pertenece al laboratorio local")
    elif mode == "production":
        if url.query.get("sslmode") != "verify-full":
            raise RuntimeError("Canal administrativo requiere TLS con verificación de servidor")
    else:
        raise RuntimeError("ATELIER_ADMIN_ENV debe ser local o production")
    return url.set(drivername="postgresql+psycopg")


def _assert_owner(conn):
    if conn.scalar(text("""
        SELECT session_user='migraciones' AND current_user='migraciones'
            AND NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole
            AND NOT rolreplication AND NOT rolbypassrls AND NOT rolinherit
        FROM pg_roles WHERE rolname=current_user
    """)) is not True:
        raise RuntimeError("Identidad SQL administrativa no autorizada")


def _audit(conn, action: str, user_id, *, reason: str | None = None):
    # Actor humano se autentica fuera de HTTP mediante el canal administrativo.
    # NULL = sistema/CLI, no inventar usuario actor; guardar sólo motivo enumerado.
    conn.execute(text("""
        INSERT INTO atelier.audit_logs(id, actor_id, action, entity_type, entity_id,
            result, request_id, safe_details)
        VALUES (gen_random_uuid(),NULL,:action,'user',:user_id,'success',:request_id,
            jsonb_build_object('source','admin_cli','reason_code',CAST(:reason_code AS text)))
    """), {"action": action, "user_id": user_id, "request_id": uuid4(),
             "reason_code": reason or ("first_admin" if action == "admin.bootstrap" else "lockout_recovery")})


def run_action(action: str, username: str, password: str, *, raw_url: str | None,
               mode: str = "local", auth_secret: str | None = None,
               confirmed_username: str | None = None, recovery_reason: str | None = None) -> None:
    """Seam de uso CLI (también permite prueba real sin terminal interactiva)."""
    if action not in {"bootstrap", "recover", "recover-mfa"} or not _USERNAME.fullmatch(username):
        raise RuntimeError("Operación o nombre de usuario inválido")
    if action == "recover-mfa" and (confirmed_username != username or recovery_reason not in _MFA_RECOVERY_REASONS):
        raise RuntimeError("Recuperación MFA exige confirmar cuenta exacta y motivo autorizado fuera de HTTP")
    if not password_policy(username, password):
        raise RuntimeError("La contraseña no cumple la política de seguridad")
    url = admin_url(raw_url, mode)
    if action in {"recover", "recover-mfa"} and (not auth_secret or len(auth_secret.encode("utf-8")) < 32):
        raise RuntimeError("APP_AUTH_SECRET existente requerido para desbloqueo de cuenta")
    # Hash costoso antes del lock; parámetros idénticos al servidor.
    encoded = password_hasher().hash(password)
    engine = create_engine(url, poolclass=NullPool, hide_parameters=True,
                           connect_args={"connect_timeout": 5})
    try:
        with engine.begin() as conn:
            _assert_owner(conn)
            conn.execute(text("SET LOCAL lock_timeout = '10s'"))
            conn.execute(text("SET LOCAL statement_timeout = '30s'"))
            if action == "bootstrap":
                # Sólo primera cuenta en DB vacía; bloquea dos inicializaciones
                # simultáneas y no permite promover/insertar si ya existe alguien.
                conn.execute(text("LOCK TABLE atelier.users IN SHARE ROW EXCLUSIVE MODE"))
                if conn.scalar(text("SELECT EXISTS(SELECT 1 FROM atelier.users)")):
                    raise RuntimeError("Ya existen cuentas: alta inicial no permitida")
                user_id = conn.scalar(text("""
                    INSERT INTO atelier.users(username,password_hash,role,active,must_reset)
                        VALUES (:username,:encoded,'administrador',true,false) RETURNING id
                """), {"username": username, "encoded": encoded})
                _audit(conn, "admin.bootstrap", user_id)
            else:
                # Cuenta antes que usuario/sesiones, igual orden que login. La
                # recuperación borra sólo bloqueo de cuenta; IP global se conserva.
                key = key_digest(auth_secret, "account", username)
                conn.execute(text("""
                    INSERT INTO atelier.login_limits(scope,key_hash) VALUES ('account',:key)
                    ON CONFLICT(scope,key_hash) DO NOTHING
                """), {"key": key})
                conn.execute(text("""
                    SELECT id FROM atelier.login_limits WHERE scope='account' AND key_hash=:key FOR UPDATE
                """), {"key": key})
                user = conn.execute(text("""
                    SELECT id,role FROM atelier.users WHERE username=:username FOR UPDATE
                """), {"username": username}).mappings().one_or_none()
                if user is None or str(user["role"]) != "administrador":
                    raise RuntimeError("La recuperación requiere un administrador existente; no eleva roles")
                user_id = user["id"]
                if action == "recover-mfa":
                    # Únicamente canal propietario TLS y cuenta admin existente.
                    # La identidad del solicitante se verifica fuera del sistema
                    # antes de habilitar login migraciones; no es proof HTTP.
                    result=conn.execute(text("""
                        UPDATE atelier.users SET password_hash=:encoded,active=true,must_reset=false,
                           mfa_secret=NULL,mfa_last_step=NULL,mfa_recovery_hashes='{}'::text[],
                           mfa_pending_secret=NULL,mfa_pending_session=NULL,mfa_pending_version=NULL,
                           mfa_pending_expires=NULL,version=version+1
                        WHERE id=:id AND mfa_secret IS NOT NULL
                    """), {"id":user_id,"encoded":encoded})
                    if result.rowcount!=1:
                        raise RuntimeError("Recuperación MFA requiere un factor previamente activo")
                    conn.execute(text("UPDATE atelier.mfa_login_challenges SET used=true WHERE user_id=:id"),
                                 {"id":user_id})
                else:
                    conn.execute(text("""
                        UPDATE atelier.users SET password_hash=:encoded,active=true,must_reset=false,
                            version=version+1 WHERE id=:id
                    """), {"id": user_id, "encoded": encoded})
                conn.execute(text("SELECT atelier.revoke_user_sessions(:id)"), {"id": user_id})
                conn.execute(text("""
                    UPDATE atelier.reset_tokens SET used_at=GREATEST(clock_timestamp(),created_at)
                    WHERE user_id=:id AND used_at IS NULL AND expires_at>clock_timestamp()
                """), {"id": user_id})
                conn.execute(text("""
                    UPDATE atelier.reauth_tokens SET used_at=GREATEST(clock_timestamp(),created_at)
                    WHERE session_id IN (SELECT id FROM atelier.sessions WHERE user_id=:id)
                    AND used_at IS NULL AND expires_at>clock_timestamp()
                """), {"id": user_id})
                conn.execute(text("""
                    UPDATE atelier.login_limits SET attempts=0,window_start=now(),locked_until=NULL
                    WHERE scope='account' AND key_hash=:key
                """), {"key": key})
                # This owner-only offline pathway may predate Telegram schema.
                # Break-glass assumes the device/channel may be compromised:
                # revoke old consent (cascade outbox) rather than contacting it.
                # Ordinary password recovery retains factor and confirmed consent;
                # enqueue a minimal event for the next worker wake, no bot key or network.
                if conn.scalar(text("SELECT to_regclass('atelier.telegram_links') IS NOT NULL")):
                    conn.execute(text("DELETE FROM atelier.telegram_link_pending WHERE user_id=:id"), {"id":user_id})
                    if action == "recover-mfa":
                        conn.execute(text("DELETE FROM atelier.telegram_links WHERE user_id=:id"), {"id":user_id})
                    else:
                        conn.execute(text("""
                            INSERT INTO atelier.telegram_outbox AS o
                                (binding_id,event_type,occurred_at,available_at)
                            SELECT id,'password_changed',clock_timestamp(),clock_timestamp()
                            FROM atelier.telegram_links WHERE user_id=:id AND password
                            ON CONFLICT(binding_id,event_type) DO UPDATE
                              SET occurred_at=EXCLUDED.occurred_at,available_at=EXCLUDED.available_at,
                                  attempts=0,pending=true,lease=NULL
                            WHERE (NOT o.pending OR o.occurred_at<=clock_timestamp()-interval '24 hours')
                              AND o.occurred_at<=clock_timestamp()-interval '60 seconds'
                        """), {"id":user_id})
                _audit(conn, "admin.mfa_recover" if action == "recover-mfa" else "admin.recover",
                       user_id, reason=recovery_reason if action == "recover-mfa" else None)
    finally:
        engine.dispose()


def purge_login_limits(limit: int, *, raw_url: str | None, mode: str = "local") -> int:
    """Una sola transacción de retención, nunca un borrado masivo sin límite."""
    if type(limit) is not int or not 1 <= limit <= 1000:
        raise RuntimeError("Límite de purga debe ser entero 1..1000")
    engine = create_engine(admin_url(raw_url, mode), poolclass=NullPool,
                           hide_parameters=True, connect_args={"connect_timeout": 5})
    try:
        with engine.begin() as conn:
            _assert_owner(conn)
            conn.execute(text("SET LOCAL lock_timeout = '5s'"))
            conn.execute(text("SET LOCAL statement_timeout = '30s'"))
            count = conn.scalar(text("SELECT atelier.purge_stale_login_limits(:limit)"), {"limit": limit})
            conn.execute(text("""
                INSERT INTO atelier.audit_logs(id, actor_id, action, entity_type, result, request_id, safe_details)
                VALUES (gen_random_uuid(),NULL,'admin.login_limits_purge','login_limits','success',:request_id,
                    jsonb_build_object('source','admin_cli','reason_code','retention','deleted_count',CAST(:count AS integer)))
            """), {"request_id": uuid4(), "count": count})
            return count
    finally:
        engine.dispose()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Administración offline de Atelier, sin API HTTP")
    parser.add_argument("action", choices=("bootstrap", "recover", "recover-mfa", "purge-login-limits"))
    parser.add_argument("--username", help="Cuenta administrativa; necesaria sólo para bootstrap/recover")
    parser.add_argument("--recovery-reason", choices=_MFA_RECOVERY_REASONS,
                        help="Sólo recover-mfa: motivo verificado por propietario")
    parser.add_argument("--limit", type=int, default=500, help="Límite 1..1000 de retención")
    args = parser.parse_args(argv)
    if args.action != "purge-login-limits" and not args.username:
        parser.error("--username requerido para alta/recuperación")
    if args.action == "recover-mfa" and args.recovery_reason is None:
        parser.error("--recovery-reason requerido para recuperación MFA")
    if args.action != "recover-mfa" and args.recovery_reason is not None:
        parser.error("--recovery-reason sólo se usa con recover-mfa")
    # Rechazar fallback visible, pipes o terminal no interactivo. Los secretos
    # se escriben sólo en prompt getpass, no argv, historial ni stdout.
    if not sys.stdin.isatty():
        print("Se requiere terminal interactivo autorizado", file=sys.stderr)
        return 2
    try:
        if args.action == "purge-login-limits":
            count = purge_login_limits(args.limit, raw_url=os.environ.get("ADMIN_DATABASE_URL"),
                                       mode=os.environ.get("ATELIER_ADMIN_ENV", "local"))
            print(f"Retención completada y auditada: {count} contadores antiguos")
            return 0
        confirmed_username = None
        if args.action == "recover-mfa":
            print("Después de verificar identidad y autorización del propietario fuera de Atelier, se retirará el factor y se cerrarán sus sesiones.")
            confirmed_username = input("Confirme escribiendo el nombre de la cuenta administrativa: ")
            if confirmed_username != args.username:
                print("Cuenta no confirmada", file=sys.stderr)
                return 2
        with warnings.catch_warnings():
            warnings.simplefilter("error", getpass.GetPassWarning)
            password = getpass.getpass("Nueva contraseña: ")
            confirmation = getpass.getpass("Repita contraseña: ")
        if password != confirmation:
            print("Las contraseñas no coinciden", file=sys.stderr)
            return 2
        run_action(args.action, args.username, password,
                   raw_url=os.environ.get("ADMIN_DATABASE_URL"),
                   mode=os.environ.get("ATELIER_ADMIN_ENV", "local"),
                   auth_secret=os.environ.get("APP_AUTH_SECRET"),
                   confirmed_username=confirmed_username, recovery_reason=args.recovery_reason)
    except (RuntimeError, SQLAlchemyError, OSError, ValueError, EOFError, getpass.GetPassWarning, KeyboardInterrupt):
        # Excepciones/SQL/parámetros pueden contener detalles sensibles. No mostrar.
        print("Operación administrativa rechazada o no completada; revise el canal autorizado", file=sys.stderr)
        return 1
    print("Operación administrativa completada y auditada")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
