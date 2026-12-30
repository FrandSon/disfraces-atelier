import {defineConfig} from '@playwright/test';
const baseURL=process.env.ATELIER_E2E_URL ?? 'http://127.0.0.1:8000';
const parsed=new URL(baseURL);
if (parsed.protocol!=='http:' || parsed.hostname!=='127.0.0.1' || parsed.pathname!=='/' || parsed.username || parsed.password) throw new Error('E2E solo contra laboratorio loopback autorizado');
export default defineConfig({
  testDir:'e2e',workers:1,
  use:{baseURL,locale:'es-EC',headless:true,launchOptions:process.env.ATELIER_CHROMIUM?{executablePath:process.env.ATELIER_CHROMIUM}:{}},
  reporter:'list',
  projects:[{name:'mobile-320',use:{viewport:{width:320,height:900}}},{name:'desktop-1280',use:{viewport:{width:1280,height:900}}}]
});
