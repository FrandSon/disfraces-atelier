import {test,expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('health reached through real HTTP, keyboard and responsive layout',async({page})=>{
  const response=await page.goto('/');
  expect(response?.status()).toBe(200);
  await expect(page.getByLabel("Usuario")).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link',{name:'Saltar al contenido'})).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Usuario')).toBeFocused();
  const button=page.getByRole('button',{name:'Comprobar conexión'});
  for(let i=0;i<8;i++){
    if(await button.evaluate(e=>e===document.activeElement))break;
    await page.keyboard.press('Tab');
  }
  await expect(button).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status')).toContainText('Servidor y base de datos disponibles.');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  const results=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22a','wcag22aa']).analyze();
  expect(results.violations.filter(v=>v.impact==='critical'||v.impact==='serious')).toEqual([]);
});
