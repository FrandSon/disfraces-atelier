import {Capacitor,CapacitorHttp} from '@capacitor/core';

export type HealthState = 'ready' | 'unavailable' | 'unconfigured' | 'offline';
function okPayload(data: unknown): boolean {
  return typeof data === 'object' && data !== null && 'status' in data && data.status === 'ok';
}
function nativeOrigin(raw: string | undefined): string | undefined {
  if (!raw) return;
  try {
    const url = new URL(raw);
    if (url.protocol === 'https:' && !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash) return url.origin;
  } catch { /* reject invalid configuration, never disclose details */ }
}
export async function checkHealth(): Promise<HealthState> {
  if (!navigator.onLine) return 'offline';
  try {
    if (Capacitor.isNativePlatform()) {
      const origin=nativeOrigin(import.meta.env.VITE_ATELIER_API_ORIGIN);
      if (!origin) return 'unconfigured';
      const result=await CapacitorHttp.get({url:origin+'/api/v1/health',connectTimeout:5000,readTimeout:5000,disableRedirects:true,headers:{Accept:'application/json'}});
      return result.status===200 && okPayload(result.data) ? 'ready' : 'unavailable';
    }
    const result=await fetch('/api/v1/health',{method:'GET',credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'},signal:AbortSignal.timeout(5000),redirect:'error'});
    return result.status === 200 && okPayload(await result.json()) ? 'ready':'unavailable';
  } catch { return 'unavailable'; }
}
