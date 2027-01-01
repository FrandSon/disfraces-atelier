import {openNavigation,openMore,signOut} from './navigation';
import {test,expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('real employee login, accessible inventory, no admin access, logout and reload',async({page})=>{
  const username=process.env.ATELIER_E2E_USERNAME;
  const password=process.env.ATELIER_E2E_PASSWORD;
  test.skip(!username||!password,'Only an explicitly seeded synthetic PostgreSQL lab user');
  await page.goto('/');
  await page.getByLabel('Usuario').fill(username!);
  await page.getByLabel('Contraseña',{exact:true}).fill(password!);
  await page.getByRole('button',{name:'Iniciar sesión',exact:true}).click();
  await expect(page.getByRole('button',{name:'Atelier · Inicio'})).toBeVisible();
  await openNavigation(page);
  await expect(page.getByRole('navigation').getByRole('button',{name:'Inventario',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Administración',exact:true})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Tablero y auditoría'})).toHaveCount(0);
  const more=page.getByRole('button',{name:'Más',exact:true});
  if(await more.isVisible()){const sheet=await openMore(page);await expect(sheet.getByRole('button',{name:'Administración'})).toHaveCount(0);await expect(sheet.getByRole('button',{name:'Tablero y auditoría'})).toHaveCount(0);await sheet.getByRole('button',{name:'Cerrar menú'}).click();await expect(sheet).toHaveCount(0)}
  const denied=await page.request.get('/api/v1/audit');
  expect(denied.status()).toBe(403);
  const results=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22a','wcag22aa']).analyze();
  expect(results.violations.filter(v=>v.impact==='critical'||v.impact==='serious')).toEqual([]);
  await signOut(page);
  await expect(page.getByRole('button',{name:'Iniciar sesión',exact:true})).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button',{name:'Iniciar sesión',exact:true})).toBeVisible();
  await expect(page.getByRole('navigation',{name:'Navegación principal'})).toHaveCount(0);
  expect((await page.request.get('/api/v1/auth/me')).status()).toBe(401);
});

test('offline signout purges local UI and does not restore old session after reload',async({page,context})=>{
  const username=process.env.ATELIER_E2E_USERNAME;
  const password=process.env.ATELIER_E2E_PASSWORD;
  test.skip(!username||!password,'Only an explicitly seeded synthetic PostgreSQL lab user');
  await page.goto('/');
  await page.getByLabel('Usuario').fill(username!);
  await page.getByLabel('Contraseña',{exact:true}).fill(password!);
  await page.getByRole('button',{name:'Iniciar sesión',exact:true}).click();
  await expect(page.getByRole('button',{name:'Atelier · Inicio'})).toBeVisible();
  await page.evaluate(async()=>{await navigator.serviceWorker.ready});
  await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller))).toBe(true);
  expect(await page.evaluate(async()=>{
    const keys=await caches.keys();
    const entries=(await Promise.all(keys.map(async key=>(await(await caches.open(key)).keys()).map(r=>new URL(r.url).pathname)))).flat();
    return entries.some(path=>path==='/api'||path.startsWith('/api/'));
  })).toBe(false);
  await context.setOffline(true);
  await expect(page.getByText('Sin conexión. No puedes registrar cambios.')).toBeVisible();
  await signOut(page);
  await expect(page.getByRole('button',{name:'Iniciar sesión',exact:true})).toBeVisible();
  await expect(page.getByRole('navigation',{name:'Navegación principal'})).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('button',{name:'Iniciar sesión',exact:true})).toBeDisabled();
  await context.setOffline(false);
  await expect(page.getByRole('button',{name:'Iniciar sesión',exact:true})).toBeEnabled();
  await page.reload();
  await expect(page.getByRole('button',{name:'Iniciar sesión',exact:true})).toBeVisible();
  await expect(page.getByRole('navigation',{name:'Navegación principal'})).toHaveCount(0);
  // Login after offline logout must explicitly revoke the previous cookie session first.
  await page.getByLabel('Usuario').fill(username!);await page.getByLabel('Contraseña',{exact:true}).fill(password!);
  await page.getByRole('button',{name:'Iniciar sesión',exact:true}).click();
  await expect(page.getByRole('button',{name:'Atelier · Inicio'})).toBeVisible();
  await signOut(page);
});

test('local idle expiry hides all private screens and does not silently reauthenticate',async({page})=>{
  const username=process.env.ATELIER_E2E_USERNAME,password=process.env.ATELIER_E2E_PASSWORD;
  test.skip(!username||!password,'Only disposable seeded lab');
  await page.clock.install();
  await page.goto('/');
  await page.getByLabel('Usuario').fill(username!);
  await page.getByLabel('Contraseña',{exact:true}).fill(password!);
  await page.getByRole('button',{name:'Iniciar sesión',exact:true}).click();
  await expect(page.getByRole('button',{name:'Atelier · Inicio'})).toBeVisible();
  // Let the initial real API reads finish before moving the client clock.
  await page.getByRole('group',{name:'Apartados del catálogo'}).getByRole('button',{name:'Inventario',exact:true}).click();
  await expect(page.getByRole('list',{name:'Unidades del inventario'})).toBeVisible();
  await page.waitForLoadState('networkidle');
  await page.clock.fastForward(29*60*1000);
  await expect(page.getByRole('button',{name:'Continuar sesión'})).toBeVisible();
  await page.clock.fastForward(2*60*1000);
  await expect(page.getByRole('button',{name:'Iniciar sesión',exact:true})).toBeVisible();
  await expect(page.getByRole('navigation')).toHaveCount(0);
});

test('restored page masks data until valid online session check',async({page,context})=>{
  const username=process.env.ATELIER_E2E_USERNAME,password=process.env.ATELIER_E2E_PASSWORD;
  test.skip(!username||!password,'Only disposable seeded lab');
  await page.goto('/');
  await page.getByLabel('Usuario').fill(username!);
  await page.getByLabel('Contraseña',{exact:true}).fill(password!);
  await page.getByRole('button',{name:'Iniciar sesión',exact:true}).click();
  await expect(page.getByRole('button',{name:'Atelier · Inicio'})).toBeVisible();
  // Exercise BFCache event handlers explicitly; not a claim that Chromium
  // actually used its back/forward cache in this headless context.
  await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
  await context.setOffline(true);
  await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
  await expect(page.getByRole('heading',{name:'Sesión protegida'})).toBeVisible();
  await expect(page.getByRole('navigation')).not.toBeVisible();
  await context.setOffline(false);
  await expect(page.getByRole('button',{name:'Atelier · Inicio'})).toBeVisible();
  await signOut(page);
  await expect(page.getByRole('navigation')).toHaveCount(0);
});

test('a tab cannot use a different account session created in another tab',async({page,context})=>{
  const username=process.env.ATELIER_E2E_USERNAME,password=process.env.ATELIER_E2E_PASSWORD;
  test.skip(!username||!password,'Only disposable seeded lab');
  await page.goto('/');
  await page.getByLabel('Usuario').fill(username!);
  await page.getByLabel('Contraseña',{exact:true}).fill(password!);
  await page.getByRole('button',{name:'Iniciar sesión',exact:true}).click();
  await page.getByRole('group',{name:'Apartados del catálogo'}).getByRole('button',{name:'Inventario',exact:true}).click();
  await expect(page.getByRole('list',{name:'Unidades del inventario'})).toBeVisible();
  // Explicit sign-out of the first session in a second tab, then new account
  // login: its shared cookie must not allow stale UI to read or mutate as admin.
  const other=await context.newPage();
  await other.goto('/');
  await expect(other.getByRole('button',{name:'Atelier · Inicio'})).toBeVisible();
  await signOut(other);
  await other.getByLabel('Usuario').fill(username!+'-admin');
  await other.getByLabel('Contraseña',{exact:true}).fill(password!);
  await other.getByRole('button',{name:'Iniciar sesión',exact:true}).click();
  await openNavigation(other);
  if(await other.getByRole('button',{name:'Más',exact:true}).isVisible())await openMore(other);
  await expect(other.getByRole('button',{name:'Administración'})).toBeVisible();
  await page.bringToFront();
  // Emulate the restore signal when headless Chromium reports both tabs visible.
  await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
  await expect(page.getByRole('button',{name:'Iniciar sesión',exact:true})).toBeVisible();
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await other.close();
});

test('an in-flight session check cannot reveal a newer concealed page',async({page},info)=>{
  test.skip(info.project.name!=='desktop-1280','Race regression exercised once');
  const username=process.env.ATELIER_E2E_USERNAME,password=process.env.ATELIER_E2E_PASSWORD;
  test.skip(!username||!password,'Only disposable seeded lab');
  await page.goto('/');
  await page.getByLabel('Usuario').fill(username!);
  await page.getByLabel('Contraseña',{exact:true}).fill(password!);
  await page.getByRole('button',{name:'Iniciar sesión',exact:true}).click();
  await page.getByRole('group',{name:'Apartados del catálogo'}).getByRole('button',{name:'Inventario',exact:true}).click();
  await expect(page.getByRole('list',{name:'Unidades del inventario'})).toBeVisible();
  let release!:()=>void,started!:()=>void;
  const delayed=new Promise<void>(resolve=>{release=resolve});
  const requested=new Promise<void>(resolve=>{started=resolve});
  await page.route('**/api/v1/auth/me',async route=>{
    const response=await route.fetch();started();await delayed;await route.fulfill({response});
  });
  await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
  await requested;
  await expect(page.getByRole('heading',{name:'Sesión protegida'})).toBeVisible();
  await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
  const response=page.waitForResponse(r=>r.url().endsWith('/api/v1/auth/me'));
  release();await response;
  await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  await expect(page.getByRole('navigation')).not.toBeVisible();
  await page.unrouteAll({behavior:'wait'});
  await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
  await expect(page.getByRole('button',{name:'Atelier · Inicio'})).toBeVisible();
  await signOut(page);
});
