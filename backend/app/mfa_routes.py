"""Administración MFA de la propia cuenta, con contraseña y factor verificados."""
from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import text

from .auth import (
    DTO, PASSWORD, FACTOR_CODE, Principal, audit, clear_account_limit, db_now,
    factor_failure, fail, lock_limits, lock_principal, one, record_failure,
    require_user, retry_seconds, revoke_reset_tokens, service, utc, verified_factor,
)
from .mfa import (
    MFAUnavailable, decrypt_secret, encrypt_secret, match_totp,
    new_recovery_codes, new_secret,
)

router = APIRouter(prefix="/api/v1/auth/mfa")


class Enrollment(DTO):
    current_password: PASSWORD


class Confirmation(DTO):
    code: FACTOR_CODE


class FactorProof(Enrollment):
    code: FACTOR_CODE


async def _invalidate_other_access(conn, principal: Principal):
    # No queda sesión password-only ni token sensible anterior al cambio.
    await conn.execute(text("""
        UPDATE atelier.sessions SET revoked_at=GREATEST(clock_timestamp(),created_at)
        WHERE user_id=:u AND id<>:s AND revoked_at IS NULL
    """), {"u":principal.user_id,"s":principal.session_id})
    await conn.execute(text("""
        UPDATE atelier.reauth_tokens SET used_at=GREATEST(clock_timestamp(),created_at)
        WHERE session_id IN (SELECT id FROM atelier.sessions WHERE user_id=:u)
            AND used_at IS NULL AND expires_at>clock_timestamp()
    """), {"u":principal.user_id})
    await revoke_reset_tokens(conn,principal.user_id)


def _available(auth):
    if auth.mfa_key is None:
        fail(503)


@router.get("")
async def status(request: Request, principal: Principal=Depends(require_user)):
    auth=service(request)
    async with auth.ready().begin() as conn:
        user,_,_=await lock_principal(conn,principal,allow_mfa_enrollment=True)
        count=await one(conn,"""SELECT cardinality(mfa_recovery_hashes) AS remaining
           FROM atelier.users WHERE id=:u""",u=principal.user_id)
    return {"available":auth.mfa_key is not None,
            "enabled":user["mfa_enabled"],
            "required":auth.settings.mfa_require_admin and principal.role=="administrador",
            "remaining_recovery_codes":count["remaining"]}


@router.post("/enroll")
async def enroll(request: Request, body: Enrollment, principal: Principal=Depends(require_user)):
    auth=service(request)
    _available(auth)
    wait=0
    denied=False
    config=None
    async with auth.ready().begin() as conn:
        limits,now=await lock_limits(conn,auth,request,principal.username)
        wait=retry_seconds(limits,now)
        if not wait:
            user,_,_=await lock_principal(conn,principal,allow_mfa_enrollment=True)
            if not await auth.passwords.verify(user["password_hash"],body.current_password):
                denied=True
                wait=await record_failure(conn,limits,now)
                await audit(conn,request,action="auth.mfa_enroll_denied",actor_id=principal.user_id,result="failure")
            elif user["mfa_enabled"]:
                fail(409,"invalid_transition")
            else:
                secret,uri=new_secret(principal.username)
                encrypted=encrypt_secret(auth.mfa_key,principal.user_id,secret,purpose="pending")
                row=await one(conn,"""UPDATE atelier.users
                    SET mfa_pending_secret=:s,mfa_pending_session=:session,mfa_pending_version=version,
                        mfa_pending_expires=clock_timestamp()+interval '10 minutes'
                    WHERE id=:u RETURNING mfa_pending_expires""",
                    s=encrypted,session=principal.session_id,u=principal.user_id)
                # No restablecer los intentos anteriores hasta confirmar el factor.
                config={"secret":secret,"otpauth_uri":uri,"expires_at":utc(row["mfa_pending_expires"])}
    if wait:
        fail(429,retry=wait)
    if denied:
        fail(403,"proof_failed")
    return config


@router.post("/confirm")
async def confirm(request: Request, body: Confirmation, principal: Principal=Depends(require_user)):
    auth=service(request)
    _available(auth)
    wait=0
    denied=False
    codes=None
    async with auth.ready().begin() as conn:
        limits,now=await lock_limits(conn,auth,request,principal.username)
        wait=retry_seconds(limits,now)
        if not wait:
            user,_,_=await lock_principal(conn,principal,allow_mfa_enrollment=True)
            if user["mfa_enabled"]:
                fail(409,"invalid_transition")
            row=await one(conn,"""SELECT mfa_pending_secret FROM atelier.users
                WHERE id=:u AND mfa_pending_session=:session AND mfa_pending_expires>clock_timestamp()
                  AND mfa_pending_version=version""",u=principal.user_id,session=principal.session_id)
            if row is None:
                fail(409,"invalid_transition")
            try:
                secret=decrypt_secret(auth.mfa_key,principal.user_id,row["mfa_pending_secret"],purpose="pending")
            except MFAUnavailable:
                fail(503)
            step=match_totp(secret,body.code,await db_now(conn),None)
            if step is None:
                denied=True
                wait=await factor_failure(conn,request,user,limits,now,client=principal.client)
            else:
                encrypted=encrypt_secret(auth.mfa_key,principal.user_id,secret)
                codes, hashes = new_recovery_codes(principal.user_id)
                await conn.execute(text("""UPDATE atelier.users
                    SET mfa_secret=:secret,mfa_last_step=:step,mfa_recovery_hashes=CAST(:hashes AS text[]),
                        mfa_pending_secret=NULL,mfa_pending_session=NULL,mfa_pending_version=NULL,mfa_pending_expires=NULL,
                        version=version+1 WHERE id=:u"""),
                    {"secret":encrypted,"step":step,"hashes":hashes,"u":principal.user_id})
                await conn.execute(text("UPDATE atelier.sessions SET mfa_verified=true WHERE id=:id"),
                                   {"id":principal.session_id})
                await _invalidate_other_access(conn,principal)
                await clear_account_limit(conn,auth,principal.username)
                await audit(conn,request,action="auth.mfa_enabled",actor_id=principal.user_id)
    if wait:
        fail(429,retry=wait)
    if denied:
        fail(403,"proof_failed")
    return {"recovery_codes":codes}


async def _change_factor(request: Request, body: FactorProof, principal: Principal, *, disable: bool):
    auth=service(request)
    _available(auth)
    wait=0
    denied=False
    codes=None
    async with auth.ready().begin() as conn:
        limits,now=await lock_limits(conn,auth,request,principal.username)
        wait=retry_seconds(limits,now)
        if not wait:
            user,_,_=await lock_principal(conn,principal)
            if not user["mfa_enabled"]:
                fail(409,"invalid_transition")
            if disable and auth.settings.mfa_require_admin and user["role"]=="administrador":
                fail(403,"mfa_enrollment_required")
            if not await auth.passwords.verify(user["password_hash"],body.current_password):
                denied=True
                wait=await record_failure(conn,limits,now)
                await audit(conn,request,action="auth.mfa_change_denied",actor_id=principal.user_id,result="failure")
            elif not await verified_factor(conn,auth,request,user,body.code,await db_now(conn)):
                denied=True
                wait=await factor_failure(conn,request,user,limits,now,client=principal.client)
            else:
                if disable:
                    await conn.execute(text("""UPDATE atelier.users SET
                        mfa_secret=NULL,mfa_last_step=NULL,mfa_recovery_hashes='{}'::text[],
                        mfa_pending_secret=NULL,mfa_pending_session=NULL,mfa_pending_version=NULL,mfa_pending_expires=NULL,
                        version=version+1 WHERE id=:u"""),{"u":principal.user_id})
                else:
                    codes,hashes=new_recovery_codes(principal.user_id)
                    await conn.execute(text("""UPDATE atelier.users SET
                        mfa_recovery_hashes=CAST(:hashes AS text[]),version=version+1 WHERE id=:u"""),
                        {"u":principal.user_id,"hashes":hashes})
                await _invalidate_other_access(conn,principal)
                await clear_account_limit(conn,auth,principal.username)
                await audit(conn,request,action="auth.mfa_disabled" if disable else "auth.mfa_recovery_regenerated",
                            actor_id=principal.user_id)
    if wait:
        fail(429,retry=wait)
    if denied:
        fail(403,"proof_failed")
    return codes


@router.post("/disable",status_code=204)
async def disable_factor(request: Request, body: FactorProof, principal: Principal=Depends(require_user)):
    await _change_factor(request,body,principal,disable=True)
    return Response(status_code=204)


@router.post("/recovery-codes")
async def replace_recovery_codes(request: Request, body: FactorProof, principal: Principal=Depends(require_user)):
    codes=await _change_factor(request,body,principal,disable=False)
    return {"recovery_codes":codes}
