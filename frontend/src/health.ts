import {isNative,nativeRequest} from './nativeTransport';

export type HealthState = 'ready' | 'unavailable' | 'unconfigured' | 'offline';
function okPayload(data: unknown): boolean {
  return typeof data === 'object' && data !== null && 'status' in data && data.status === 'ok';
}
export async function checkHealth(): Promise<HealthState> {
  if (!navigator.onLine) return 'offline';
  try {
    if (isNative) return okPayload(await nativeRequest('/health')) ? 'ready' : 'unavailable';
    const result=await fetch('/api/v1/health',{method:'GET',credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'},signal:AbortSignal.timeout(55000),redirect:'error'});
    return result.status === 200 && okPayload(await result.json()) ? 'ready':'unavailable';
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'unconfigured') return 'unconfigured';
    return 'unavailable';
  }
}
