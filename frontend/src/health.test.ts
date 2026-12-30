import {afterEach,expect,test,vi} from 'vitest';
import {checkHealth} from './health';
vi.mock('./nativeTransport',()=>({isNative:false,nativeRequest:vi.fn()}));
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks()});
test('diagnóstico voluntario tolera arranque frío sin repetir mutaciones',async()=>{
 const timeout=vi.spyOn(AbortSignal,'timeout');
 const fetcher=vi.fn().mockResolvedValue(new Response('{"status":"ok"}',{status:200}));
 vi.stubGlobal('fetch',fetcher);
 expect(await checkHealth()).toBe('ready');
 expect(timeout).toHaveBeenCalledWith(55000);
 expect(fetcher).toHaveBeenCalledOnce();
 expect(fetcher).toHaveBeenCalledWith('/api/v1/health',expect.objectContaining({method:'GET',redirect:'error',cache:'no-store'}));
});
