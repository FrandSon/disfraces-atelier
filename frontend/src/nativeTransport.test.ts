import {beforeEach,describe,expect,it,vi} from 'vitest';

const calls = vi.hoisted(() => ({login:vi.fn(),request:vi.fn(),clear:vi.fn(),verifyMfa:vi.fn()}));
vi.mock('@capacitor/core',()=>({Capacitor:{isNativePlatform:()=>true},registerPlugin:()=>calls}));
import {nativeClear,nativeLogin,nativeVerifyMfa,nativeRequest,NativeTransportError} from './nativeTransport';
import {AtelierApi} from './api';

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
  it('proyecta desafío sin credencial y verifica segundo factor con el método dedicado',async()=>{
    const marker='m'.repeat(43),expires='2027-01-01T00:00:00Z';
    calls.login.mockResolvedValue({status:202,body:{mfa_required:true,challenge:marker,expires_at:expires,
      internal_challenge:'no-devolver'}});
    expect(await nativeLogin('empleado.demo','Contraseña ficticia')).toEqual({
      mfa_required:true,challenge:marker,expires_at:expires});
    const identity={user_id:'11111111-1111-4111-8111-111111111111',role:'empleado',
      must_reset:false,expires_at:expires,idle_seconds:1800,mfa_enabled:true};
    calls.verifyMfa.mockResolvedValue({status:200,body:{...identity,access_token:'no-devolver'}});
    expect(await nativeVerifyMfa(marker,'012345')).toEqual(identity);
    expect(calls.verifyMfa).toHaveBeenCalledWith({challenge:marker,code:'012345'});
    expect(calls.request).not.toHaveBeenCalled();
  });
  it('rechaza desafíos y pruebas fuera del contrato sin tocar el puente',async()=>{
    const marker='m'.repeat(43);
    await expect(nativeVerifyMfa('incorrecto','012345')).rejects.toMatchObject({status:422});
    await expect(nativeVerifyMfa(marker,'esto-no-es-un-código')).rejects.toMatchObject({status:422});
    expect(calls.verifyMfa).not.toHaveBeenCalled();
    calls.login.mockResolvedValue({status:202,body:{mfa_required:true,challenge:marker,expires_at:'2027-01-01T00:00:00Z',access_token:'unexpected'}});
    await expect(nativeLogin('empleado.demo','Contraseña ficticia')).rejects.toMatchObject({status:502});
    calls.login.mockResolvedValue({status:202,body:{mfa_required:true,challenge:marker,expires_at:'no-fecha'}});
    await expect(nativeLogin('empleado.demo','Contraseña ficticia')).rejects.toMatchObject({status:502});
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
    await expect(nativeRequest('/auth/android/login/verify',{method:'POST',body:{challenge:'marker',code:'012345'}})).rejects.toMatchObject({status:400});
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

it('transporta prueba fallida y espera segura, sin perder sesión ante 403',async()=>{
 const api=new AtelierApi(),lost=vi.fn();api.setSessionLost(lost);api.setReauthPrompt(async()=>'Frase de prueba');
 calls.request.mockResolvedValue({status:403,body:{code:'proof_failed'}});
 await expect(api.request('/users',{method:'POST',body:{username:'sintetico',role:'empleado'},reauthPurpose:'createUser'})).rejects.toMatchObject({status:403,code:'proof_failed'});
 expect(calls.request).toHaveBeenCalledTimes(1);
 expect(calls.request.mock.calls[0]?.[0]?.path).toBe('/api/v1/auth/reauthenticate');
 expect(lost).not.toHaveBeenCalled();expect(calls.clear).not.toHaveBeenCalled();
 const id='11111111-1111-4111-8111-111111111111';
 calls.request.mockResolvedValue({status:429,body:{code:'rate_limited',retry_after:17,request_id:id}});
 await expect(api.request('/auth/password',{method:'POST',body:{}})).rejects.toMatchObject({status:429,retryAfter:17,requestId:id});
 calls.request.mockResolvedValue({status:401,body:{code:'unauthenticated'}});
 await expect(api.request('/auth/me')).rejects.toMatchObject({status:401});
 expect(lost).toHaveBeenCalledOnce();expect(calls.clear).toHaveBeenCalledOnce();
});
