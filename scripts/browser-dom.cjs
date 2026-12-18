const fs = require('node:fs/promises');
const path = require('node:path');
const { setTimeout: sleep } = require('node:timers/promises');

async function check() {
  const [profile, url] = process.argv.slice(2);
  // The initial tab belongs to Chrome startup. Discover only the loopback
  // endpoint here, then create exactly one test target and navigate it once.
  let endpoint;
  for (let attempt=0; attempt<100 && !endpoint; attempt++) {
    await sleep(100);
    try {
      const data = await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8');
      const [port, route] = data.trim().split(/\r?\n/);
      if (/^\d+$/.test(port) && /^\/devtools\/browser\/[a-f0-9-]+$/i.test(route))
        endpoint = 'ws://127.0.0.1:'+port+route;
    } catch { /* Chrome is still starting. */ }
  }
  if (!endpoint) throw Error('Chrome endpoint did not open');
  let sessionId;
  const ws = new WebSocket(endpoint);
  await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=()=>reject(Error('Chrome debugging connection failed'));});
  let id=0, phase='fixture setup', pageState='about:blank';
  const pending=new Map();
  function diagnostic(method, reason) {
    return Error(`${reason}: method=${method} phase=${phase} page=${pageState} socket=${ws.readyState}`);
  }
  ws.addEventListener('message', event => {
    const message=JSON.parse(event.data);
    if(message.method==='Page.frameNavigated' && !message.params.frame.parentId) {
      const current=new URL(message.params.frame.url);
      pageState=current.protocol==='about:' ? 'about:blank' : current.pathname;
    }
    const request=pending.get(message.id);
    if(!request)return;
    pending.delete(message.id);
    clearTimeout(request.timer);
    if(message.error)request.reject(diagnostic(request.method,'CDP error '+message.error.code));
    else request.resolve(message.result);
  });
  ws.addEventListener('close', () => {
    for(const request of pending.values()){
      clearTimeout(request.timer);
      request.reject(diagnostic(request.method,'Chrome disconnected'));
    }
    pending.clear();
  });
  function send(method,params={}) {
    const requestId=++id;
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{
        pending.delete(requestId);
        reject(diagnostic(method,'CDP timeout'));
      },5000);
      pending.set(requestId,{method,timer,resolve,reject});
      ws.send(JSON.stringify({id:requestId,method,params,sessionId}));
    });
  }
  try {
    const {browserContextId}=await send('Target.createBrowserContext',{disposeOnDetach:true});
    const {targetId}=await send('Target.createTarget',{url:'about:blank',browserContextId});
    ({sessionId}=await send('Target.attachToTarget',{targetId,flatten:true}));
    await send('Page.enable');
    if(process.env.BROWSER_SMOKE_REWRITE_SECRET){
      const target=new URL(url);
      if(target.hostname!=='127.0.0.1'||!target.pathname.startsWith('/m/preview-ordersawa/'))throw Error('Owned loopback fixture required');
      await send('Network.enable');
      await send('Network.setExtraHTTPHeaders',{headers:{'x-ordersawa-internal-restaurant-rewrite':process.env.BROWSER_SMOKE_REWRITE_SECRET,'x-ordersawa-internal-restaurant-slug':'preview-ordersawa'}});
    }
    phase='navigation';
    const navigation=await send('Page.navigate',{url});
    if(navigation.errorText)throw diagnostic('Page.navigate',navigation.errorText);
    phase='product and quantity check';
    for(let i=0;i<200;i++) {
      const r=await send('Runtime.evaluate',{expression:`Array.from(document.querySelectorAll('article')).some(c=>c.textContent.includes('QA-Meal-Only') && c.querySelector('button[data-menu-increase]'))`,returnByValue:true});
      if(r.result.value===true)return;
      await sleep(100);
    }
    const snapshot=await send('Runtime.evaluate',{expression: `JSON.stringify({title:document.title,location:location.href,articles:document.querySelectorAll('article').length,quantityActions:document.querySelectorAll('button[data-menu-increase]').length,fixturePresent:document.body.textContent.includes('QA-Meal-Only'),screen:document.querySelector('.public-screen')?.className,card:document.querySelector('article')?.className})`,returnByValue:true});
    throw Error('Menu product and quantity action missing in Chrome: '+snapshot.result.value);
  } finally {
    // Python owns this Chrome process. Close its browser gracefully, without waiting
    // for a protocol response from a process that is already shutting down.
    if(ws.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:++id,method:'Browser.close'}));ws.close();}
  }
}
check().catch(e=>{console.error(e.message);process.exitCode=1;});
