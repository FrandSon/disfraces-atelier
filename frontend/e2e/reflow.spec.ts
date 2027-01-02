import {navigationTarget,navigateTo,signOut} from './navigation';
import {test,expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

// This context models user styles only. The other browser tests retain CSP.
test.use({bypassCSP:true});
test('admin views at 320px support enlarged text and user spacing',async({page},info)=>{
  test.skip(info.project.name!=='mobile-320','320 CSS px verification');
  const username=process.env.ATELIER_E2E_USERNAME,password=process.env.ATELIER_E2E_PASSWORD;
  test.skip(!username||!password,'Only disposable seeded lab');
  await page.goto('/');
  await page.getByLabel('Usuario').fill(username!+'-admin');
  await page.getByLabel('Contraseña',{exact:true}).fill(password!);
  await page.getByRole('button',{name:'Iniciar sesión',exact:true}).click();
  await expect(page.getByRole('button',{name:'Atelier · Inicio'})).toBeVisible();
  const names=['Inventario','Tickets','Devoluciones','Tablero y auditoría','Administración'];
  for(const css of [
    ':root{font-size:200%!important}',
    '*{line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}p{margin-block-end:2em!important}',
    ':root{font-size:200%!important}*{line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}p{margin-block-end:2em!important}',
  ]){
    const stylesheet=await page.addStyleTag({content:css});
    for(const name of names){
      const target=await navigationTarget(page,name);
      const overflow=await target.evaluate(node=>{const parent=node.closest('dialog,nav');return Array.from(parent?.querySelectorAll('button')??[]).filter(n=>n.scrollWidth>n.clientWidth+1).length});
      expect(overflow,name).toBe(0);
      await target.click();
      await expect(page.getByRole('dialog',{name:'Más opciones'})).toHaveCount(0);
      await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBe(320);
    }
    await stylesheet.evaluate(el=>el.remove());
  }
  for(const name of names){
    await navigateTo(page,name);
    const results=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22a','wcag22aa']).analyze();
    expect(results.violations.filter(v=>v.impact==='critical'||v.impact==='serious'),name).toEqual([]);
  }
  await signOut(page);
});
