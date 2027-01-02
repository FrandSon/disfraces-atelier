import {createHash} from 'node:crypto';
import {readFile,readdir,writeFile} from 'node:fs/promises';
import {resolve,relative} from 'node:path';
import type {Plugin,ResolvedConfig} from 'vite';

const hashedAsset = /^assets\/[A-Za-z0-9_.-]+-[A-Za-z0-9_-]{8,}\.[A-Za-z0-9]+$/;

/** Lista exacta producida en build. No hay cache dinámico ni runtime de API. */
export function workerSource(version:string, assetPaths:string[]):string {
  const assets = [...new Set(assetPaths)].filter(path => hashedAsset.test(path)).sort();
  const entries = ['/index.html',...assets.map(path => '/'+path)];
  return `/* Atelier: shell versionado y assets build. JAMÁS guardar API/PII. */
const CACHE = 'atelier-static-${version}';
const STATIC = new Set(${JSON.stringify(entries)});
function ownPrivate(name) { return name.startsWith('atelier-private-') || name.startsWith('atelier-runtime-'); }
async function clearPrivate() {
  await Promise.all((await caches.keys()).filter(ownPrivate).map(key => caches.delete(key)));
}
self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  try {
    for (const path of STATIC) {
      const request = new Request(new URL(path, self.location.origin), {
        credentials: 'omit', cache:'reload', redirect:'error'
      });
      const response = await fetch(request);
      if (!response.ok || response.redirected || response.type !== 'basic') throw new Error('static build unavailable');
      await cache.put(request, response);
    }
  } catch (error) { await caches.delete(CACHE); throw error; }
})()));
self.addEventListener('activate', event => event.waitUntil((async () => {
  await clearPrivate();
  await Promise.all((await caches.keys()).filter(name => name.startsWith('atelier-static-') && name !== CACHE).map(name => caches.delete(name)));
  await self.clients.claim();
})()));
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'ATELIER_CLEAR_PRIVATE_CACHES') event.waitUntil(clearPrivate());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin ||
      url.pathname === '/api' || url.pathname.startsWith('/api/') || url.pathname.includes('%')) return;
  // Allowlist de paths estáticos exactos, sin parámetros ni guardar nuevos datos.
  if (!url.search && STATIC.has(url.pathname) && url.pathname !== '/index.html') {
    event.respondWith((async () => {
      const cached = await (await caches.open(CACHE)).match(url.pathname);
      return cached || fetch(request, {cache:'no-store',redirect:'error'});
    })());
  } else if (request.mode === 'navigate' && !url.search && (url.pathname === '/index.html' || !url.pathname.includes('.'))) {
    // Preferir red. Offline solo HTML de shell fijo, no resultado de navegación.
    event.respondWith((async () => {
      try {
        const network = await fetch(request, {cache:'no-store',redirect:'error'});
        if (network.ok) return network;
        if (network.status < 500) return network;
      } catch { /* offline */ }
      return (await (await caches.open(CACHE)).match('/index.html')) || Response.error();
    })());
  }
});
`;
}

async function files(dir:string):Promise<string[]> {
  const out:string[]=[];
  for (const entry of await readdir(dir,{withFileTypes:true})) {
    const path=resolve(dir,entry.name);
    if (entry.isDirectory()) out.push(...await files(path));
    else if (entry.isFile()) out.push(path);
  }
  return out;
}

/** No dependencia adicional. El hash del HTML y assets determina caché estática única. */
export function atelierPwaBuild():Plugin {
  let config:ResolvedConfig;
  return {
    name:'atelier-pwa-static',
    apply:'build',
    enforce:'post',
    configResolved(value){config=value;},
    transformIndexHtml(){
      return [{tag:'meta',attrs:{'http-equiv':'Content-Security-Policy',
        content:"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'"},injectTo:'head-prepend'}];
    },
    async closeBundle(){
      const dir=resolve(config.root,config.build.outDir);
      const assets=(await files(dir)).map(file=>relative(dir,file).replaceAll('\\','/')).filter(path=>hashedAsset.test(path)).sort();
      const hash=createHash('sha256');
      for (const path of ['index.html',...assets]){
        hash.update(path);
        hash.update(await readFile(resolve(dir,path)));
      }
      await writeFile(resolve(dir,'sw.js'),workerSource(hash.digest('hex').slice(0,20),assets));
    },
  };
}
