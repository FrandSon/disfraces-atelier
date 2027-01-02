import {isNative} from './nativeTransport';

const PRIVATE_PREFIXES = ['atelier-private-', 'atelier-runtime-'];
function ownPrivateCache(name: string): boolean {
  return PRIVATE_PREFIXES.some(prefix => name.startsWith(prefix));
}

/** Ninguna caché privada debería existir. Purga defensiva de nombres propios. */
export async function clearPwaPrivateCaches(): Promise<void> {
  if (isNative) return;
  if (typeof caches !== 'undefined') {
    try {
      await Promise.all((await caches.keys()).filter(ownPrivateCache).map(name => caches.delete(name)));
    } catch { /* almacenamiento no disponible: ninguna información se guarda aquí */ }
  }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.controller?.postMessage({type:'ATELIER_CLEAR_PRIVATE_CACHES'});
  }
}

/** Solo web. En APK los recursos vienen empaquetados, sin service worker. */
export async function registerPwa(): Promise<void> {
  if (isNative) return;
  await clearPwaPrivateCaches();
  if (!document.querySelector('link[rel="manifest"]')) {
    const link = document.createElement('link');
    link.rel = 'manifest';
    link.href = '/manifest.webmanifest';
    document.head.appendChild(link);
  }
  if (!import.meta.env.PROD || !window.isSecureContext || !('serviceWorker' in navigator)) return;
  try { await navigator.serviceWorker.register('/sw.js', {scope:'/',updateViaCache:'none'}); }
  catch { /* PWA no disponible; web normal sigue operativa */ }
}
