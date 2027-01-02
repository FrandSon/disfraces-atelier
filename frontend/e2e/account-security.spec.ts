import {test,expect,type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {createHmac} from 'node:crypto';
import {openPassword,signOut} from './navigation';

const base=process.env.ATELIER_E2E_USERNAME;
const password=process.env.ATELIER_E2E_PASSWORD;
const enabled=process.env.ATELIER_E2E_MFA==='1';
test.skip(!base||!password||!enabled,'Requiere laboratorio aislado con clave MFA y cuentas específicas');

function totp(secret:string,when=Date.now()){
 const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
 let bits='',decoded:number[]=[];
 for(const c of secret){const index=alphabet.indexOf(c);if(index<0)throw new Error('Secreto de laboratorio mal formado');bits+=index.toString(2).padStart(5,'0')}
 for(let i=0;i+8<=bits.length;i+=8)decoded.push(parseInt(bits.slice(i,i+8),2));
 const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(Math.floor(when/30000)));
 const result=createHmac('sha1',Buffer.from(decoded)).update(counter).digest(),offset=result[result.length-1]!&15;
 return String((result.readUInt32BE(offset)&0x7fffffff)%1000000).padStart(6,'0');
}
async function login(page:Page,username:string){
 await page.goto('/');
 await page.getByLabel('Usuario',{exact:true}).fill(username);
 await page.getByLabel('Contraseña',{exact:true}).fill(password!);
 await page.getByRole('button',{name:'Iniciar sesión',exact:true}).click();
}
test('MFA: QR local, alta real, rechazo replay, recuperación de un uso y baja @security-account',async({page,request},info)=>{
 const username=base!+(info.project.name.startsWith('mobile')?'-mfa-mobile':'-mfa-desktop');
 await login(page,username);
 await expect(page.getByRole('heading',{name:'Catálogo visual'})).toBeVisible();
 await openPassword(page);
 const card=page.getByRole('region',{name:'Verificación en dos pasos'});
 await expect(card.getByRole('button',{name:'Activar verificación en dos pasos'})).toBeEnabled();
 const tg=page.getByRole('region',{name:'Alertas por Telegram'});
 await expect(tg.getByText(/El servicio de Telegram no está disponible/)).toBeVisible();
 const accessibility=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze();
 expect(accessibility.violations.map(x=>x.id)).toEqual([]);
 await card.getByRole('button',{name:'Activar verificación en dos pasos'}).click();
 await card.getByLabel('Contraseña actual',{exact:true}).fill(password!);
 await card.getByRole('button',{name:'Generar clave'}).click();
 const qr=card.getByRole('img',{name:'Código QR para la aplicación autenticadora'});
 await expect(qr).toBeVisible();
 expect((await qr.getAttribute('src'))?.startsWith('data:image/')).toBe(true);
 // Synthetic secret is only retained in this ephemeral test process, never logged.
 const secret=(await card.locator('.security-secret').textContent())!;
 await card.getByLabel('Código de verificación',{exact:true}).fill(totp(secret));
 await card.getByRole('button',{name:'Confirmar activación'}).click();
 await expect(card.locator('.security-codes code')).toHaveCount(8);
 const codes=await card.locator('.security-codes code').allTextContents();
 // Don't include any code in failure diagnostics.
 expect(codes.length).toBe(8);
 expect(new Set(codes).size).toBe(8);
 await card.getByRole('button',{name:'Ya los he guardado'}).click();
 await expect(card.getByRole('button',{name:'Desactivar 2FA'})).toBeVisible();
 await expect(qr).toHaveCount(0);
 await signOut(page);
 await login(page,username);
 const verify=page.getByRole('heading',{name:'Verificación en dos pasos'});
 await expect(verify).toBeVisible();
 // Actual browser pre-session cannot access the protected resource.
 const unauthorized=await page.evaluate(async()=>(await fetch('/api/v1/auth/me',{cache:'no-store'})).status);
 expect(unauthorized).toBe(401);
 await page.getByRole('button',{name:'Usar código de recuperación'}).click();
 await page.getByLabel('Código de verificación',{exact:true}).fill(codes[0]!);
 await page.getByRole('button',{name:'Verificar código'}).click();
 await expect(page.getByRole('heading',{name:'Catálogo visual'})).toBeVisible();
 await signOut(page);
 await login(page,username);
 await expect(verify).toBeVisible();
 await page.getByRole('button',{name:'Usar código de recuperación'}).click();
 await page.getByLabel('Código de verificación',{exact:true}).fill(codes[0]!);
 const rejected=page.waitForResponse(r=>r.url().endsWith('/auth/login/verify'));
 await page.getByRole('button',{name:'Verificar código'}).click();
 expect((await rejected).status()).toBe(401);
 await expect(page.getByRole('button',{name:'Verificar código'})).toBeEnabled();
 await expect(verify).toBeVisible();
 await page.getByLabel('Código de verificación',{exact:true}).fill(codes[1]!);
 await page.getByRole('button',{name:'Verificar código'}).click();
 await expect(page.getByRole('heading',{name:'Catálogo visual'})).toBeVisible();
 await openPassword(page);
 await card.getByRole('button',{name:'Desactivar 2FA'}).click();
 await card.getByLabel('Contraseña actual',{exact:true}).fill(password!);
 await card.getByRole('button',{name:'Usar código de recuperación'}).click();
 await card.getByLabel('Código de verificación',{exact:true}).fill(codes[2]!);
 await card.getByRole('button',{name:'Confirmar desactivación'}).click();
 await expect(card.getByRole('button',{name:'Activar verificación en dos pasos'})).toBeVisible();
 expect((await request.get('/api/v1/models')).status()).toBe(401);
 await signOut(page);await login(page,username);
 await expect(page.getByRole('heading',{name:'Catálogo visual'})).toBeVisible();
});

test('Telegram: vincular chat privado, preferencias y revocar consentimiento @security-account @telegram-browser',async({page,request},info)=>{
 test.skip(process.env.ATELIER_E2E_TELEGRAM!=='1','Sólo adaptador Telegram sintético, nunca API externa');
 const webhookSecret=process.env.ATELIER_TELEGRAM_BROWSER_SECRET;
 if(!webhookSecret)throw new Error('Falta secreto de webhook sintético');
 const username=base!+(info.project.name.startsWith('mobile')?'-mfa-mobile':'-mfa-desktop');
 await login(page,username);await expect(page.getByRole('heading',{name:'Catálogo visual'})).toBeVisible();
 await openPassword(page);
 const tg=page.getByRole('region',{name:'Alertas por Telegram'});
 const proof=async()=>{
   const dialog=page.getByRole('dialog',{name:'Confirma tu identidad'});
   await expect(dialog).toBeVisible();
   await dialog.getByLabel('Contraseña actual',{exact:true}).fill(password!);
   await dialog.getByRole('button',{name:'Confirmar',exact:true}).click();
 };
 await tg.getByRole('button',{name:'Vincular Telegram'}).click();
 await proof();
 const link=tg.getByRole('link',{name:/Abrir chat de Telegram/});
 await expect(link).toBeVisible();
 const url=new URL((await link.getAttribute('href'))!);
 expect(url.origin).toBe('https://t.me');
 const nonce=url.searchParams.get('start');
 if(!nonce)throw new Error('No se generó enlace sintético');
 const chat=info.project.name.startsWith('mobile')?800001:800002;
 const update={update_id:1,message:{message_id:1,from:{id:chat,is_bot:false},
  chat:{id:chat,type:'private'},text:'/start '+nonce}};
 const denied=await request.post('/api/v1/telegram/webhook',{data:update});
 expect(denied.status()).toBe(403);
 const claimed=await request.post('/api/v1/telegram/webhook',{data:update,headers:{'X-Telegram-Bot-Api-Secret-Token':webhookSecret}});
 expect(claimed.status()).toBe(200);
 const result=await claimed.json(),code=String(result.text).match(/\b[0-9]{8}\b/)?.[0];
 if(!code)throw new Error('No se recibió prueba de vinculación de laboratorio');
 expect(result.allow_paid_broadcast).toBe(false);
 await tg.getByLabel('Código de vinculación',{exact:true}).fill(code);
 await tg.getByRole('button',{name:'Confirmar vinculación'}).click();
 await expect(tg.getByText('Telegram vinculado correctamente.')).toBeVisible();
 const loginPreference=tg.getByLabel('Inicio de sesión correcto',{exact:true});
 await loginPreference.uncheck();
 await tg.getByRole('button',{name:'Guardar preferencias'}).click();await proof();
 await expect(tg.getByText('Preferencias guardadas.')).toBeVisible();
 await expect(loginPreference).not.toBeChecked();
 const accessibility=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze();
 expect(accessibility.violations.map(x=>x.id)).toEqual([]);
 await tg.getByRole('button',{name:'Desvincular Telegram'}).click();
 await tg.getByRole('button',{name:'Confirmar desvinculación'}).click();await proof();
 await expect(tg.getByText('Telegram desvinculado.')).toBeVisible();
 await expect(tg.getByRole('button',{name:'Vincular Telegram'})).toBeVisible();
 await expect(link).toHaveCount(0);
 await signOut(page);
});
