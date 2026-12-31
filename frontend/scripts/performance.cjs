// Solo acceso público de laboratorios locales, sin credenciales y sin SW.
const {chromium}=require('@playwright/test');
const ports=process.argv.slice(2);
if(!ports.length||ports.some(s=>!/^\d{4,5}$/.test(s)||Number(s)>65535))throw Error('Indica uno o más puertos locales');
async function measure(browser,port,slow){
 const c=await browser.newContext({viewport:{width:390,height:844},locale:'es-EC',serviceWorkers:'block'});
 try{
  const p=await c.newPage(),cdp=await c.newCDPSession(p);
  await cdp.send('Performance.enable');
  if(slow){
   await cdp.send('Network.enable');
   await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:150,downloadThroughput:200000,uploadThroughput:90000});
   await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
  }
  await p.addInitScript(()=>{
   window.lab={lcp:0,shifts:0,slowEvent:0,longTasks:0};
   for(const type of ['largest-contentful-paint','layout-shift','event','longtask']){
    new PerformanceObserver(list=>{
     for(const e of list.getEntries()){
      if(type==='largest-contentful-paint')window.lab.lcp=Math.round(e.startTime);
      if(type==='layout-shift'&&!e.hadRecentInput)window.lab.shifts+=e.value;
      if(type==='event'&&e.interactionId)window.lab.slowEvent=Math.max(window.lab.slowEvent,e.duration);
      if(type==='longtask')window.lab.longTasks++;
     }
    }).observe({type,buffered:true,...(type==='event'?{durationThreshold:16}:{})});
   }
  });
  await p.goto('http://127.0.0.1:'+port);
  const explore=p.getByRole('button',{name:'Explorar catálogo'});
  await explore.waitFor();
  await p.evaluate(()=>document.fonts.ready);
  await p.waitForTimeout(600);
  const initial=await p.evaluate(()=>performance.getEntriesByType('resource').reduce((n,r)=>n+r.encodedBodySize,0));
  await explore.click();
  await p.getByRole('article').first().waitFor();
  await p.getByLabel('Buscar disfraz').pressSequentially('conde');
  await p.getByRole('button',{name:/Ver detalle de Conde/}).click();
  await p.locator('img').first().evaluate(img=>img.decode());
  await p.getByRole('button',{name:'Añadir al carrito'}).click();
  await p.getByText('Tu carrito',{exact:true}).waitFor();
  await p.waitForTimeout(500);
  const metrics=Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
  const result=await p.evaluate(()=>({...window.lab,images:performance.getEntriesByType('resource').filter(r=>r.name.includes('/coleccion/')).length}));
  console.log(JSON.stringify({port,slow,initial,...result,heapMB:+(metrics.JSHeapUsedSize/1e6).toFixed(2),taskMs:Math.round(metrics.TaskDuration*1000)}));
 }finally{await c.close()}
}
(async()=>{
 const b=await chromium.launch({executablePath:process.env.ATELIER_CHROMIUM});
 try{for(const slow of [false,true])for(let i=0;i<3;i++)for(const port of ports)await measure(b,port,slow)}
 finally{await b.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
