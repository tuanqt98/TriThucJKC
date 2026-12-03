const fs=require('node:fs'),crypto=require('node:crypto');
const {chromium}=require('../../starter/apps/web/node_modules/@playwright/test');
const root='.local/perf-0',scale=Number(process.argv[2]||100),full=process.argv[3]==='full';
const env=Object.fromEntries(fs.readFileSync(root+'/.env','utf8').trim().split(/\r?\n/).map(l=>{const p=l.indexOf('=');return[l.slice(0,p),l.slice(p+1)]}));
function uid(s){const ns=Buffer.from('6ba7b8119dad11d180b400c04fd430c8','hex');const b=crypto.createHash('sha1').update(ns).update('jkc-demo/'+s).digest().subarray(0,16);b[6]=(b[6]&15)|80;b[8]=(b[8]&63)|128;const h=b.toString('hex');return`${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20)}`}
const routes=[['dashboard','/','employee'],['documents','/documents','employee'],['document-detail','/documents/'+uid('doc'),'employee'],['knowledge','/knowledge','employee'],['article-detail','/knowledge/'+uid('article'),'employee'],['incident-detail','/incidents/'+uid('incident'),'employee'],['knowledge-create','/knowledge/new','employee'],['learning','/learning','employee'],['approvals','/approvals','head'],['login','/login',null]];
(async()=>{
 const browser=await chromium.launch();const out={scale,baseline:'a7ae769',transport:'localhost HTTP; isolated audit stack',samples:[]};
 fs.mkdirSync(root+'/screens',{recursive:true});
 try{
  for(const [device,width,height,mobile] of [['desktop',1440,900,false],['tablet',768,1024,false],['mobile390',390,844,true],['mobile375',375,812,true]]){
   for(const [label,path,actor] of (full?routes:routes.filter(x=>x[0]==='knowledge'))){
    const context=await browser.newContext({viewport:{width,height},isMobile:mobile,hasTouch:mobile||device==='tablet',locale:'vi-VN',timezoneId:'Asia/Ho_Chi_Minh'});
    if(actor){const r=await context.request.post('http://localhost:18181/api/v1/auth/login',{data:{username:actor,password:env.DEMO_PASSWORD},headers:{Origin:'http://localhost:18181'}});if(r.status()!==200)throw Error('Synthetic authentication failed '+r.status());}
    await context.addInitScript(()=>{
      window.__audit={lcp:null,shifts:[],events:[]};
      try{new PerformanceObserver(l=>{for(const e of l.getEntries())window.__audit.lcp=e.startTime}).observe({type:'largest-contentful-paint',buffered:true})}catch{}
      try{new PerformanceObserver(l=>{for(const e of l.getEntries())if(!e.hadRecentInput)window.__audit.shifts.push({time:e.startTime,value:e.value})}).observe({type:'layout-shift',buffered:true})}catch{}
      try{new PerformanceObserver(l=>{for(const e of l.getEntries())if(e.interactionId)window.__audit.events.push({id:e.interactionId,type:e.name,duration:e.duration})}).observe({type:'event',durationThreshold:16,buffered:true})}catch{}
    });
    const page=await context.newPage(),cdp=await context.newCDPSession(page);
    await cdp.send('Network.enable');await cdp.send('Network.setCacheDisabled',{cacheDisabled:true});
    if(mobile){await cdp.send('Emulation.setCPUThrottlingRate',{rate:6});await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:150,downloadThroughput:200000,uploadThroughput:93750});}
    const repeats=label==='knowledge'?5:1;
    for(let attempt=0;attempt<repeats;attempt++){
      const jsErrors=[],apiErrors=[];const onError=e=>jsErrors.push(e.message);const onResponse=r=>{if(r.url().includes('/api/v1/')&&r.status()>=400)apiErrors.push({path:new URL(r.url()).pathname,status:r.status()})};
      page.on('pageerror',onError);page.on('response',onResponse);
      const sample={device,width,height,mobile,route:label,actor,attempt,cache:'disabled',cpu_slowdown:mobile?6:1,network:mobile?'1.6Mbps down / 0.75Mbps up / 150ms RTT':'unthrottled localhost'};
      try{
        await page.goto('http://localhost:18181'+path,{waitUntil:'domcontentloaded',timeout:20000});
        await page.waitForLoadState('networkidle',{timeout:15000});
        await page.waitForFunction(()=>document.querySelectorAll('main [aria-busy="true"]').length===0,{},{timeout:15000});
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        const nav=await page.evaluate(()=>{
          const a=window.__audit;let max=0,current=0,start=0,last=0;
          for(const shift of a.shifts){if(shift.time-last>1000||shift.time-start>5000){current=0;start=shift.time}current+=shift.value;last=shift.time;max=Math.max(max,current)}
          const entries=performance.getEntriesByType('resource').map(r=>({path:new URL(r.name).pathname,initiator:r.initiatorType,start_ms:r.startTime,end_ms:r.responseEnd,transfer:r.transferSize,encoded:r.encodedBodySize,decoded:r.decodedBodySize}));
          return {lcp_ms:a.lcp,cls:max,ready_ms:performance.now(),api_ready_ms:Math.max(0,...entries.filter(r=>r.path.startsWith('/api/')).map(r=>r.end_ms)),resources:entries,overflow:document.documentElement.scrollWidth>innerWidth,dom_nodes:document.querySelectorAll('*').length,heap_bytes:performance.memory?.usedJSHeapSize??null}
        });Object.assign(sample,nav);
        if(label==='knowledge'){
          const input=page.locator('main input').first();await input.fill('');await input.pressSequentially('DEMO',{delay:80});await input.press('Enter');
          await page.waitForLoadState('networkidle',{timeout:15000});
          sample.interactions=await page.evaluate(()=>window.__audit.events);
          sample.inp_lab_max_ms=sample.interactions.length?Math.max(...sample.interactions.map(e=>e.duration)):null;
        }
        if(attempt===0)await page.screenshot({path:`${root}/screens/${scale}-${device}-${label}.png`,fullPage:true});
        sample.ok=jsErrors.length===0&&apiErrors.length===0&&!sample.overflow;
      }catch(e){sample.ok=false;sample.error_type=e.name;sample.error=String(e.message).slice(0,200);}
      sample.js_errors=jsErrors;sample.api_errors=apiErrors;out.samples.push(sample);
      fs.writeFileSync(`${root}/browser-${scale}.json`,JSON.stringify(out,null,2));
      page.off('pageerror',onError);page.off('response',onResponse);
      console.log(`${scale} ${device} ${label} #${attempt+1}: ok=${sample.ok} LCP=${Math.round(sample.lcp_ms||0)}ms`);
      if(!sample.ok)break;
    }
    await context.close();
   }
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e.message);process.exit(1)});
