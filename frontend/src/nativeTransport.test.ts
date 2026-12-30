import {beforeEach,describe,expect,it,vi} from 'vitest';

const calls = vi.hoisted(() => ({login:vi.fn(),request:vi.fn(),clear:vi.fn()}));
vi.mock('@capacitor/core',()=>({Capacitor:{isNativePlatform:()=>true},registerPlugin:()=>calls}));
import {nativeClear,nativeLogin,nativeRequest,NativeTransportError} from './nativeTransport';

beforeEach(()=>{vi.clearAllMocks()});
describe('transporte nativo estrecho',()=>{
  it('proyecta identidad sin credenciales incluso si llegan inesperadas del plugin',async()=>{
    calls.login.mockResolvedValue({status:200,body:{user_id:'11111111-1111-4111-8111-111111111111',
      role:'empleado',must_reset:false,expires_at:'2027-01-01T00:00:00Z',idle_seconds:1800,access_token:'no-devolver'}});
    const identity=await nativeLogin('empleado.demo','Contraseña ficticia');
    expect(identity).toEqual({user_id:'11111111-1111-4111-8111-111111111111',
      role:'empleado',must_reset:false,expires_at:'2027-01-01T00:00:00Z',idle_seconds:1800});
    expect(JSON.stringify(identity)).not.toContain('token');
  });
  it('normaliza ruta y preserva cabeceras de operación permitidas únicamente',async()=>{
    calls.request.mockResolvedValue({status:201,body:{id:'sintético'}});
    expect(await nativeRequest('/tickets',{method:'POST',body:{mode:'reservation'},
      headers:{Accept:'application/json','Content-Type':'application/json','Idempotency-Key':'11111111-1111-4111-8111-111111111111'}})).toEqual({id:'sintético'});
    expect(calls.request).toHaveBeenCalledWith({
      path:'/api/v1/tickets',method:'POST',bodyJson:'{"mode":"reservation"}',
      headers:{'Idempotency-Key':'11111111-1111-4111-8111-111111111111'}});
  });
  it('rechaza URL y Authorization arbitraria antes del plugin',async()=>{
    await expect(nativeRequest('https://external.invalid/api/v1/health')).rejects.toMatchObject({status:400});
    await expect(nativeRequest('/health',{headers:{Authorization:'Bearer ficticio'}})).rejects.toMatchObject({status:400});
    await expect(nativeRequest('//external.invalid')).rejects.toMatchObject({status:400});
    expect(calls.request).not.toHaveBeenCalled();
  });
  it('usa reset dedicado Android, reconoce 204 y borra nativo',async()=>{
    calls.request.mockResolvedValue({status:204,body:null});calls.clear.mockResolvedValue(undefined);
    expect(await nativeRequest('/auth/reset',{method:'POST',body:{token:'ficticio',new_password:'Prueba sintética larga'}})).toBeUndefined();
    expect(calls.request).toHaveBeenCalledWith(expect.objectContaining({path:'/api/v1/auth/android/reset'}));
    await nativeClear();expect(calls.clear).toHaveBeenCalledOnce();
  });
  it('no expone excepciones crudas y conserva el código público',async()=>{
    calls.request.mockResolvedValue({status:409,body:{code:'version_conflict',fields:[{field:'version',code:'stale'}]}});
    await expect(nativeRequest('/health')).rejects.toMatchObject({status:409,code:'version_conflict'});
    calls.request.mockRejectedValue(new Error('contenido privado'));
    await expect(nativeRequest('/health')).rejects.toBeInstanceOf(NativeTransportError);
    try {await nativeRequest('/health')}catch(error){expect(String(error)).not.toContain('contenido privado')}
  });
});
