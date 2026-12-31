import {expect,type Page} from '@playwright/test';

export async function openNavigation(page:Page){
 const trigger=page.getByRole('button',{name:'Menú principal'});
 await expect(trigger).toBeVisible();
 if(await trigger.getAttribute('aria-expanded')==='false')await trigger.click();
 await expect(page.getByRole('navigation',{name:'Navegación principal'})).toBeVisible();
}
