import {Capacitor, registerPlugin} from '@capacitor/core';

export const isNative = Capacitor.isNativePlatform();

export interface NativeSafeSession {
  user_id: string;
  role: 'empleado' | 'administrador';
  must_reset: boolean;
  expires_at: string;
  idle_seconds: number;
  mfa_enabled?: boolean;
  mfa_enrollment_required?: boolean;
}

export interface NativeMfaChallenge {
  mfa_required: true;
  challenge: string; // opaque local marker; the server challenge remains in Java memory
  expires_at: string;
}

export interface NativeRequestOptions {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
}

type ErrorField = {field: string; code: string};
type Envelope = {status: number; body: unknown};
interface AtelierNative {
  login(options: {username: string; password: string}): Promise<Envelope>;
  verifyMfa(options: {challenge: string; code: string}): Promise<Envelope>;
  request(options: {path: string; method: string; bodyJson?: string; headers: Record<string,string>}): Promise<Envelope>;
  clear(): Promise<void>;
}

const plugin = registerPlugin<AtelierNative>('AtelierNative');

const messages: Record<string,string> = {
  offline: 'Sin conexión.',
  unavailable: 'Servicio temporalmente no disponible.',
  unconfigured: 'El APK no tiene un origen HTTPS configurado.',
  invalid_request: 'Solicitud inválida.',
  invalid_response: 'Respuesta inesperada del servicio.',
  unauthenticated: 'Sesión no disponible. Vuelve a iniciar sesión.',
  forbidden: 'Operación no permitida.',
  validation_error: 'Corrige los campos indicados.',
  rate_limited: 'Demasiados intentos. Intenta más tarde.',
  conflict: 'No se pudo completar. Actualiza y vuelve a confirmar.',
  reauthentication_required: 'Confirma nuevamente tu contraseña.',
  proof_failed: 'No se pudo confirmar tu contraseña actual.',
  mfa_required: 'Confirma el segundo factor.',
  mfa_enrollment_required: 'Activa la verificación en dos pasos para continuar.',
  password_policy: 'La nueva contraseña no cumple las reglas indicadas.',
};

export class NativeTransportError extends Error {
  readonly status: number;
  readonly code: string;
  readonly request_id?: string;
  readonly fields: ErrorField[];
  readonly retry_after?: number;
  constructor(status: number, code: string, requestId?: string, fields: ErrorField[] = [], retryAfter?:number) {
    super(messages[code] ?? (status === 409 ? messages.conflict : messages.unavailable));
    this.name = 'NativeTransportError';
    this.status = status;
    this.code = code;
    this.request_id = requestId;
    this.fields = fields;
    this.retry_after = retryAfter;
  }
}

function isObject(value: unknown): value is Record<string,unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function safeCode(value: unknown): string {
  return typeof value === 'string' && /^[a-z0-9_]{1,64}$/.test(value) ? value : 'unavailable';
}

function errorFrom(result: Envelope): NativeTransportError {
  const body = isObject(result.body) ? result.body : {};
  const fields: ErrorField[] = Array.isArray(body.fields) ? body.fields.flatMap((item: unknown) => {
    if (isObject(item) && typeof item.field === 'string' && typeof item.code === 'string') {
      return [{field:item.field,code:item.code}];
    }
    return [];
  }).slice(0,50) : [];
  return new NativeTransportError(result.status, safeCode(body.code),
    typeof body.request_id === 'string' ? body.request_id : undefined, fields,
    result.status===429 && typeof body.retry_after==='number' && Number.isSafeInteger(body.retry_after) && body.retry_after>0 && body.retry_after<=999999 ? body.retry_after : undefined);
}

function normalizePath(path: string): string {
  // El plugin vuelve a validar métodos, ruta exacta, query y cabeceras.
  if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\') || path.includes('#')) {
    throw new NativeTransportError(400,'invalid_request');
  }
  const full = path.startsWith('/api/v1/') ? path : '/api/v1' + path;
  if (['/api/v1/auth/login','/api/v1/auth/login/verify','/api/v1/auth/android/login','/api/v1/auth/android/login/verify','/api/v1/telegram/webhook'].includes(full.split('?')[0]!)) {
    throw new NativeTransportError(400,'invalid_request');
  }
  return full === '/api/v1/auth/reset' ? '/api/v1/auth/android/reset' : full;
}

function normalizeHeaders(headers: Record<string,string>): Record<string,string> {
  const safe: Record<string,string> = {};
  const seen = new Set<string>();
  for (const [key,value] of Object.entries(headers)) {
    const lower = key.toLowerCase();
    if (seen.has(lower)) throw new NativeTransportError(400,'invalid_request');
    seen.add(lower);
    if (lower === 'idempotency-key') safe['Idempotency-Key'] = value;
    else if (lower === 'x-reauth-token') safe['X-Reauth-Token'] = value;
    // Accept/Content-Type son fijadas en Java; no aceptar un valor arbitrario.
    else if (lower === 'accept' && value.toLowerCase() === 'application/json') continue;
    else if (lower === 'content-type' && /^application\/json(?:;\s*charset=utf-8)?$/i.test(value)) continue;
    else throw new NativeTransportError(400,'invalid_request');
  }
  return safe;
}

function unwrap<T>(result: Envelope): T {
  if (!Number.isInteger(result.status)) throw new NativeTransportError(502,'invalid_response');
  if (result.status < 200 || result.status >= 300) throw errorFrom(result);
  return (result.status === 204 ? undefined : result.body) as T;
}

function unknownFailure(): NativeTransportError {
  return new NativeTransportError(0, typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'unavailable');
}

const markerPattern = /^[A-Za-z0-9_-]{43}$/;
const mfaCodePattern = /^(?:[0-9]{6}|[0-9a-fA-F]{32}|[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{8}){3})$/;
function safeDate(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 40 && value.endsWith('Z') && Number.isFinite(Date.parse(value));
}

function safeSession(body: unknown): NativeSafeSession {
  if (!isObject(body) || typeof body.user_id !== 'string'
    || Object.hasOwn(body,'challenge') || body.mfa_required===true
    || (body.role !== 'empleado' && body.role !== 'administrador')
    || typeof body.must_reset !== 'boolean' || !safeDate(body.expires_at)
    || body.idle_seconds !== 1800
    || (Object.hasOwn(body,'mfa_enabled') && typeof body.mfa_enabled !== 'boolean')
    || (Object.hasOwn(body,'mfa_enrollment_required') && typeof body.mfa_enrollment_required !== 'boolean')) {
    throw new NativeTransportError(502,'invalid_response');
  }
  // Al WebView solo retorna la proyección mínima, incluso si el plugin cambia.
  return {user_id:body.user_id,role:body.role,must_reset:body.must_reset,
    expires_at:body.expires_at,idle_seconds:1800,
    ...(typeof body.mfa_enabled==='boolean'?{mfa_enabled:body.mfa_enabled}:{}),
    ...(typeof body.mfa_enrollment_required==='boolean'?{mfa_enrollment_required:body.mfa_enrollment_required}:{})};
}

export async function nativeLogin(username: string,password: string): Promise<NativeSafeSession|NativeMfaChallenge> {
  if (!isNative) throw new NativeTransportError(0,'unconfigured');
  try {
    const envelope = await plugin.login({username,password});
    const body = unwrap<unknown>(envelope);
    if (envelope.status === 202 && isObject(body) && body.mfa_required === true
      && !['access_token','user_id','token','reauth_token'].some(key=>Object.hasOwn(body,key))
      && typeof body.challenge === 'string' && markerPattern.test(body.challenge) && safeDate(body.expires_at)) {
      return {mfa_required:true,challenge:body.challenge,expires_at:body.expires_at};
    }
    if (envelope.status !== 200) throw new NativeTransportError(502,'invalid_response');
    return safeSession(body);
  } catch (error) {
    if (error instanceof NativeTransportError) throw error;
    throw unknownFailure();
  }
}

export async function nativeVerifyMfa(challenge: string,code: string): Promise<NativeSafeSession> {
  if (!isNative) throw new NativeTransportError(0,'unconfigured');
  if (!markerPattern.test(challenge) || !mfaCodePattern.test(code)) {
    throw new NativeTransportError(422,'validation_error');
  }
  try {
    const envelope = await plugin.verifyMfa({challenge,code});
    const body = unwrap<unknown>(envelope);
    if (envelope.status !== 200) throw new NativeTransportError(502,'invalid_response');
    return safeSession(body);
  } catch (error) {
    if (error instanceof NativeTransportError) throw error;
    throw unknownFailure();
  }
}

export async function nativeRequest<T>(path: string, options: NativeRequestOptions = {}): Promise<T> {
  if (!isNative) throw new NativeTransportError(0,'unconfigured');
  const full = normalizePath(path);
  const method = (options.method ?? 'GET').toUpperCase();
  if (!['GET','POST','PATCH'].includes(method)) throw new NativeTransportError(400,'invalid_request');
  const headers = normalizeHeaders(options.headers ?? {});
  let bodyJson: string | undefined;
  if (options.body !== undefined) {
    try { bodyJson = JSON.stringify(options.body); }
    catch { throw new NativeTransportError(400,'invalid_request'); }
    if (bodyJson === undefined || !isObject(options.body)) throw new NativeTransportError(422,'validation_error');
    if (new TextEncoder().encode(bodyJson).length > 1024*1024) throw new NativeTransportError(413,'payload_too_large');
  }
  try {
    return unwrap<T>(await plugin.request({path:full,method,bodyJson,headers}));
  } catch (error) {
    if (error instanceof NativeTransportError) throw error;
    throw unknownFailure();
  }
}

export async function nativeClear(): Promise<void> {
  if (!isNative) return;
  // Java purga referencias de memoria y rechaza respuestas de generaciones previas.
  await plugin.clear();
}
