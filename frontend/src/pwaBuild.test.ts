import {describe,expect,it,vi} from 'vitest';
import vm from 'node:vm';
import {workerSource} from '../pwaBuild';

type Handler=(event: Record<string,unknown>)=>void;
function setup() {
  const handlers=new Map<string,Handler>();
  const keys=['atelier-private-a','atelier-runtime-b','atelier-static-old','atelier-static-v1','other-app'];
  const put=vi.fn().mockResolvedValue(undefined);
  const match=vi.fn().mockResolvedValue({shell:true});
  const del=vi.fn().mockResolvedValue(true);
  const cache={put,match};
  const caches={keys:vi.fn().mockResolvedValue(keys),delete:del,open:vi.fn().mockResolvedValue(cache)};
  const fetch=vi.fn().mockResolvedValue({ok:true,redirected:false,type:'basic'});
  class RequestLite {
    constructor(public url:URL,public options:unknown){}
  }
  vm.runInNewContext(workerSource('v1',['assets/index-abcdefghi.js','assets/style-abcdefghi.css',
    'index.html','api/v1/tickets','assets/private.json']),{
    self:{location:{origin:'https://atelier.test'},addEventListener:(name:string,fn:Handler)=>handlers.set(name,fn),
      clients:{claim:vi.fn().mockResolvedValue(undefined)}},
    URL,Request:RequestLite,Response:{error:()=>({error:true})},fetch,caches
  });
  return {handlers,caches,put,match,del,fetch};
}
describe('service worker estático',()=>{
  it('instala exclusivamente shell fijo y hashed assets de build',async()=>{
    const {handlers,put,caches}=setup();
    let pending:Promise<unknown>|undefined;
    handlers.get('install')?.({waitUntil:(p:Promise<unknown>)=>{pending=p}});
    await pending;
    expect(put).toHaveBeenCalledTimes(3);
    expect(put.mock.calls.map(call=>String((call[0] as {url:URL}).url))).toEqual([
      'https://atelier.test/index.html','https://atelier.test/assets/index-abcdefghi.js','https://atelier.test/assets/style-abcdefghi.css']);
    expect(caches.open).toHaveBeenCalledWith('atelier-static-v1');
  });
  it('no intercepta API, consultas privadas, mutaciones ni otros orígenes',()=>{
    const {handlers,fetch}=setup();
    const respondWith=vi.fn();
    for(const req of [
      {method:'GET',url:'https://atelier.test/api/v1/tickets',mode:'navigate'},
      {method:'GET',url:'https://atelier.test/api%2Fv1/tickets',mode:'navigate'},
      {method:'POST',url:'https://atelier.test/api/v1/tickets'},
      {method:'GET',url:'https://external.invalid/assets/index-abcdefghi.js'},
      {method:'GET',url:'https://atelier.test/cliente?codigo=private',mode:'navigate'},
      {method:'GET',url:'https://atelier.test/assets/unlisted.js'},
    ]) handlers.get('fetch')?.({request:req,respondWith});
    expect(respondWith).not.toHaveBeenCalled(); expect(fetch).not.toHaveBeenCalled();
  });
  it('elimina cachés privadas propias y estáticas obsoletas al activar, nunca otras apps',async()=>{
    const {handlers,del}=setup();
    let pending:Promise<unknown>|undefined;
    handlers.get('activate')?.({waitUntil:(p:Promise<unknown>)=>{pending=p}});
    await pending;
    expect(del.mock.calls.map(call=>call[0]).sort()).toEqual(['atelier-private-a','atelier-runtime-b','atelier-static-old']);
  });
  it('offline navega al shell fijo sin almacenar la navegación',async()=>{
    const {handlers,put,fetch,match}=setup();
    fetch.mockRejectedValue(new Error('offline'));
    let pending:Promise<unknown>|undefined;
    handlers.get('fetch')?.({request:{method:'GET',url:'https://atelier.test/inventario',mode:'navigate'},
      respondWith:(p:Promise<unknown>)=>{pending=p}});
    expect(await pending).toEqual({shell:true});
    expect(match).toHaveBeenCalledWith('/index.html');expect(put).not.toHaveBeenCalled();
  });
});
