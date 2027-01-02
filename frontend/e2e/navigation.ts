import {expect,type Locator,type Page} from '@playwright/test';

const mainNav=(page:Page)=>page.getByRole('navigation',{name:'Navegación principal'});
export async function openNavigation(page:Page){
 const trigger=page.getByRole('button',{name:'Menú principal'});
 const top=page.getByRole('button',{name:'Volver al inicio de la página'});
 await expect(page.getByRole('button',{name:'Atelier · Inicio'})).toBeVisible();
 if(await trigger.isVisible()&&await trigger.getAttribute('aria-expanded')==='false')await trigger.click();
 if(!await mainNav(page).isVisible()){
  if(await top.isVisible())await top.click();
  else await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
 }
 await expect(mainNav(page)).toBeVisible();
}
export async function openMore(page:Page){
 await openNavigation(page);
 const more=mainNav(page).getByRole('button',{name:'Más',exact:true});
 await more.click();
 const dialog=page.getByRole('dialog',{name:'Más opciones'});
 await expect(dialog).toBeVisible();
 return dialog;
}
export async function navigationTarget(page:Page,name:string):Promise<Locator>{
 await openNavigation(page);
 const direct=mainNav(page).getByRole('button',{name,exact:true});
 if(await direct.count())return direct;
 return (await openMore(page)).getByRole('button',{name,exact:true});
}
export async function navigateTo(page:Page,name:string){
 const target=await navigationTarget(page,name);
 await target.click();
 await expect(page.getByRole('dialog',{name:'Más opciones'})).toHaveCount(0);
}
export async function openPassword(page:Page){
 await navigateTo(page,'Seguridad de la cuenta');
 await expect(page.getByRole('heading',{name:'Seguridad de la cuenta',level:1,exact:true})).toBeVisible();
 await expect(page.getByRole('heading',{name:'Cambiar contraseña',level:2,exact:true})).toBeVisible();
}
export async function signOut(page:Page){
 const logout=page.getByRole('button',{name:'Cerrar sesión',exact:true});
 const visible=await logout.isVisible();
 if(!visible)await openNavigation(page);
 await logout.click();
}
