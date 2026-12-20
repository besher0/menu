/* Isolated acceptance runner. Requires the JWT/API supplied by the disposable PostgreSQL fixture. */
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),cp=require('node:child_process'),assert=require('node:assert/strict'),{randomInt}=require('node:crypto');
const root=path.resolve(__dirname,'../../..'),api=process.env.UNIFIED_V62_API_ORIGIN,token=process.env.UNIFIED_V62_OWNER_TOKEN;
assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(api||''),'Loopback API required');
assert(/^postgresql:\/\/[^@]+@127\.0\.0\.1:\d+\/unified_save_[a-f0-9]+$/.test(process.env.UNIFIED_SAVE_TEST_DATABASE_URL||''),'Disposable database fixture required');
assert(token,'Ephemeral fixture JWT required');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const out=path.resolve(process.env.UNIFIED_V62_BROWSER_OUTPUT||path.join(root,'dist/v62-browser'));
fs.mkdirSync(out,{recursive:true});
const traffic=[];const rows=[];const note=(flow,details={})=>{rows.push({flow,status:'PASS',...details});fs.writeFileSync(path.join(out,'fields-browser-results.json'),JSON.stringify(rows,null,2));console.log('PASS '+flow)};
let next,proxy,browser,log,currentPage;const navigationEvidence=[];
const headers={'content-type':'application/json',authorization:'Bearer '+token,'x-restaurant-id':'editor-r1'};
async function request(p,init={}){const r=await fetch(api+p,{...init,headers:{...headers,...init.headers}});const body=await r.json();assert(r.ok,JSON.stringify(body));return body.data??body}
async function listen(server){for(let i=0;i<30;i++){try{await new Promise((r,j)=>{server.once('error',j);server.listen(randomInt(20000,60000),'127.0.0.1',r)});server.removeAllListeners('error');return server.address().port}catch{server.removeAllListeners('error')}}throw Error('No available test port')}

async function main(){
 const reservation=http.createServer();const webPort=await listen(reservation);await new Promise(r=>reservation.close(r));
 log=fs.openSync(path.join(out,'next-production.log'),'w');
 const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(PATH|SYSTEMROOT|WINDIR|COMSPEC|PATHEXT|USERPROFILE|APPDATA|LOCALAPPDATA|TEMP|TMP)$/i.test(k)));
 env.NEXT_TELEMETRY_DISABLED='1';
 next=cp.spawn(process.execPath,[path.join(root,'node_modules/next/dist/bin/next'),'start','-H','127.0.0.1','-p',String(webPort)],{cwd:path.join(root,'apps/web'),env,windowsHide:true,stdio:['ignore',log,log]});
 let ready=false;for(let i=0;i<120;i++){try{if((await fetch('http://127.0.0.1:'+webPort+'/offline')).ok){ready=true;break}}catch{}await new Promise(r=>setTimeout(r,200))}assert(ready,'Next Production readiness');
 proxy=http.createServer((req,res)=>{
  const isApi=req.url.startsWith('/api/'),base=new URL(isApi?api:'http://127.0.0.1:'+webPort);
  const upstream=http.request({hostname:base.hostname,port:base.port,path:isApi?req.url.slice(4):req.url,method:req.method,headers:{...req.headers,host:base.host}},r=>{res.writeHead(r.statusCode,r.headers);r.pipe(res)});
  upstream.on('error',()=>{if(res.destroyed||res.writableEnded)return;if(res.headersSent){res.destroy();return}res.writeHead(502);res.end('Isolated upstream unavailable')});
  res.on('close',()=>upstream.destroy());req.pipe(upstream);
 });
 const origin='http://127.0.0.1:'+await listen(proxy);
 const executable=[process.env.V62_BROWSER_EXECUTABLE,'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>p&&fs.existsSync(p));

 const excel=require(path.join(root,'node_modules/exceljs'));
 const ownerAccount={accessToken:token,user:{id:'editor-owner',email:'owner@editor.invalid',role:'USER'},memberships:[{role:'OWNER',restaurant:{id:'editor-r1',slug:'editor-r1',name:'Synthetic one'}}]};
 const adminAccount={...ownerAccount,accessToken:process.env.UNIFIED_V62_ADMIN_TOKEN,user:{id:'editor-admin',role:'SUPER_ADMIN'}};
 async function createPage(width,admin=false){const context=await browser.newContext({viewport:{width,height:1000},isMobile:width<600,hasTouch:width<600,serviceWorkers:'block'});await context.addInitScript(session=>{localStorage.setItem('menu-builder-session',JSON.stringify(session));localStorage.setItem('menu-builder-restaurant',JSON.stringify(session.memberships[0].restaurant))},admin?adminAccount:ownerAccount);return {context,page:await context.newPage()}}
 const searchFor=async(page,search,value)=>{const done=page.waitForResponse(r=>r.url().includes('/api/dashboard/products?')&&new URL(r.url()).searchParams.get('search')===value&&new URL(r.url()).searchParams.get('page')==='1');await search.fill(value);const response=await done;assert(response.ok());const data=(await response.json()).data;await page.waitForFunction(ids=>{const current=[...document.querySelectorAll('[data-product-row]')].map(x=>x.dataset.productRow);return ids.length?JSON.stringify(current.slice(0,ids.length))===JSON.stringify(ids):current.length===0},data.data.map(x=>x.id))};
 const waitCount=async(page,n)=>{try{await page.waitForFunction(n=>document.querySelectorAll('[data-product-row]').length>=n,n)}catch(e){fs.writeFileSync(path.join(out,'pagination-traffic.json'),JSON.stringify(traffic,null,2));fs.writeFileSync(path.join(out,'pagination-debug.json'),JSON.stringify(await page.evaluate(()=>{const el=document.querySelector('[data-product-pagination-sentinel]');const r=el?.getBoundingClientRect();const parents=[];for(let p=el;p;p=p.parentElement){const c=getComputedStyle(p);parents.push({tag:p.tagName,cls:p.className,overflow:c.overflow,position:c.position,style:p.getAttribute('style'),touchAction:c.touchAction,scrollBehavior:c.scrollBehavior,scrollTop:p.scrollTop,height:p.clientHeight,scrollHeight:p.scrollHeight,rect:p.getBoundingClientRect().toJSON()})}return{viewport:{innerWidth,innerHeight,scrollY,visualWidth:visualViewport.width,visualHeight:visualViewport.height,scale:visualViewport.scale,scrollingElement:document.scrollingElement.tagName,scrollWidth:document.documentElement.scrollWidth},count:document.querySelectorAll('[data-product-row]').length,body:document.body.innerText.slice(-600),sentinel:r?.toJSON(),parents}}),null,2));throw e}};
 browser=await chromium.launch({...(executable?{executablePath:executable}:{channel:'chrome'}),args:['--no-proxy-server']});
 const fixtures={};new Function('exports',require(path.join(root,'node_modules/typescript')).transpileModule(fs.readFileSync(path.join(root,'apps/web/src/components/dashboard/product-configuration/v62-fixtures.ts'),'utf8'),{compilerOptions:{module:1,target:9}}).outputText)(fixtures);
 for(const config of [fixtures.demoDrink(),fixtures.demoPizza(),fixtures.demoCombo()]){await request('/dashboard/products/'+config.productId+'/editor',{method:'PUT',body:JSON.stringify({create:true,expectedProductVersion:0,expectedConfigurationVersion:0,product:{name:'QA '+config.productId,description:'Isolated draft fixture',categoryId:'editor-c1',basePrice:config.basePrice,isNew:false,isPopular:false,isFeatured:false,moodKeys:[],images:[],ingredients:[],mealDetails:[]},configuration:config})});await request('/dashboard/products/'+config.productId+'/toggle-availability',{method:'PATCH'})}
 for(const width of [1440,1280,430,390,360]){
  const {context,page}=await createPage(width);currentPage=page;page.on('request',r=>{if(r.url().includes('/api/dashboard/products?'))traffic.push({type:'request',url:r.url(),time:Date.now()})});page.on('response',async r=>{if(r.url().includes('/api/dashboard/products?')){try{const d=(await r.json()).data;traffic.push({type:'response',url:r.url(),meta:d?.meta,ids:d?.data?.map(x=>x.id),time:Date.now()})}catch{}}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/dashboard/products',{waitUntil:'domcontentloaded'});const management=page.getByRole('region',{name:'إدارة الأصناف',exact:true});await management.waitFor();
  await management.getByRole('link',{name:'إضافة صنف',exact:true}).waitFor();assert.equal(await management.getByText('عرض المزيد',{exact:true}).count(),0);assert.equal(await management.getByText('استيراد من Excel',{exact:true}).count(),0);
  const availabilityTitle='التوفر والتشغيل';
  const labels=management.getByText(availabilityTitle,{exact:true});
  // AV1 adds one column per table. Compact controls must never repeat its heading.
  assert.equal(await labels.evaluateAll(nodes=>nodes.filter(n=>!n.matches('.product-table table > thead > tr > th')).length),0);
  const search=page.getByRole('textbox',{name:'ابحث عن صنف',exact:true});await searchFor(page,search,'QA Catalog50');await waitCount(page,20);
  const tables=management.locator('.product-table table');
  assert.ok(await tables.count()>0);
  for(const table of await tables.all()){
   assert.equal(await table.locator('thead').getByText(availabilityTitle,{exact:true}).count(),1);
  }
  assert.equal(await labels.count(),await tables.count());
  const controls=await management.locator('[data-product-row]').evaluateAll(rows=>rows.map(row=>{
   const groups=row.querySelectorAll('section[aria-label^="التوفر والتشغيل "]');
   const buttons=Array.from(row.querySelectorAll('section[aria-label^="التوفر والتشغيل "] button'));
   return [groups.length,...buttons.filter(b=>b.hasAttribute('aria-pressed')).map(b=>b.textContent.trim()),
    buttons.filter(b=>/^(إظهار|إخفاء)$/.test(b.textContent.trim())).length];
  }));
  assert.ok(controls.length>=20);
  for(const rowControls of controls)assert.deepEqual(rowControls,[1,'غير متاح','غير متاح مؤقتاً',1]);
  await search.blur();let prior=[];for(const n of [40,50]){await page.mouse.move(width-30,800);await page.mouse.wheel(0,1600);await page.locator('[data-product-pagination-sentinel]').evaluate(e=>e.scrollIntoView({block:'end'}));fs.writeFileSync(path.join(out,'immediate-scroll.json'),JSON.stringify(await page.evaluate(()=>{const before=scrollY;window.scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'});document.documentElement.scrollTop=document.documentElement.scrollHeight;return{before,after:scrollY,scrollTop:document.documentElement.scrollTop,focus:document.activeElement.outerHTML.slice(0,200),overflow:getComputedStyle(document.documentElement).overflow}}),null,2));await waitCount(page,n);const ids=await page.locator('[data-product-row]').evaluateAll(xs=>xs.map(x=>x.dataset.productRow));assert.deepEqual(ids.slice(0,prior.length),prior);prior=ids;assert.equal(new Set(ids).size,ids.length);assert(ids.length>=n)}
  await page.getByText('نهاية الأصناف',{exact:true}).waitFor();await page.screenshot({path:path.join(out,'list-50-'+width+'.png')});note(width+' 50-item automatic pagination 20/40/50, stable rows and end-of-results');
  if(process.env.V62_REFERENCE_HTML)await require('./compare-product-management.cjs')(page,width,out);
  if(width===1440){
   const row=page.locator('[data-product-row="management-50-0"]');const name=row.locator('.quick-input').first();await name.fill('QA Catalog50 000 عربي معدل');let saved=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith('/management-50-0/editor'));await name.press('Enter');assert((await saved).ok());await row.locator('input[aria-label="اسم QA Catalog50 000 عربي معدل"]').waitFor();
   saved=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith('/management-50-0/editor'));await row.locator('.quick-price').fill('125');await row.locator('.quick-price').press('Enter');assert((await saved).ok());await row.locator('.quick-price:not(:disabled)').waitFor();
   for(const label of ['جديدنا','الأكثر طلبًا']){saved=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith('/management-50-0/editor'));await row.getByRole('checkbox',{name:label+' QA Catalog50 000 عربي معدل',exact:true}).check();assert((await saved).ok());await row.locator('.quick-price:not(:disabled)').waitFor()}
   // Settle the automation's scroll before opening a popover that intentionally dismisses on scroll.
   await row.locator('.quick-mood-trigger').evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   await row.locator('.quick-mood-trigger').click();const mood=page.getByRole('dialog',{name:'شو مزاجك اليوم',exact:true});await mood.getByRole('checkbox').first().check();saved=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith('/management-50-0/editor'));await mood.getByRole('button',{name:'تطبيق',exact:true}).click();assert((await saved).ok());await row.locator('.quick-price:not(:disabled)').waitFor();await row.locator('.quick-mood-trigger').click();await search.click();assert.equal(await mood.count(),0);
   for(const category of ['editor-c1','management-category']){saved=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith('/management-50-0/editor'));await row.locator('.compact-select').selectOption(category);assert((await saved).ok());await searchFor(page,search,category==='editor-c1'?'000 عربي معدل':'QA Catalog50 000 عربي معدل');await row.locator('.quick-price:not(:disabled)').waitFor()}
   const persisted=await request('/dashboard/products/management-50-0/editor');assert.equal(persisted.product.name,'QA Catalog50 000 عربي معدل');assert.equal(Number(persisted.product.basePrice),125);assert.equal(persisted.product.isNew,true);assert.equal(persisted.product.isPopular,true);assert.equal(persisted.product.isFeatured,false);assert(persisted.product.moodKeys.length>0);assert.equal(persisted.product.categoryId,'management-category');note('inline name/category/price/Mood/New/Popular use versioned aggregate save and preserve independent Featured; Mood dismisses outside');
   await searchFor(page,search,'QA Catalog120');await waitCount(page,20);for(let n=40;n<=120;n+=20){await page.locator('[data-product-pagination-sentinel]').scrollIntoViewIfNeeded();await waitCount(page,n)}await page.getByText('نهاية الأصناف',{exact:true}).waitFor();note('120-item catalog: all six pages, 100 boundary, no duplicate or page-one loop');
   await searchFor(page,search,'119 عربي');await waitCount(page,1);assert.equal(await page.locator('[data-product-row]').getAttribute('data-product-row'),'management-120-119');
   await searchFor(page,search,'NO MATCH xyz');await page.getByText('لا توجد أصناف مطابقة.',{exact:true}).waitFor();
   let delayed=false;await page.route('**/api/dashboard/products?**',async route=>{if(new URL(route.request().url()).searchParams.get('search')==='QA Catalog50'&&!delayed){delayed=true;await new Promise(r=>setTimeout(r,650))}await route.continue().catch(()=>{})});
   await search.fill('QA Catalog50');await page.waitForTimeout(300);await searchFor(page,search,'119 عربي');await waitCount(page,1);await page.waitForTimeout(700);assert.equal(await page.locator('[data-product-row]').getAttribute('data-product-row'),'management-120-119');await page.unroute('**/api/dashboard/products?**');note('server-side Arabic search beyond page one, empty search and cancellation of delayed old response');
   let failed=false;await page.route('**/api/dashboard/products?**',route=>{if(new URL(route.request().url()).searchParams.get('page')==='2'&&!failed){failed=true;return route.abort('failed')}return route.continue()});await searchFor(page,search,'QA Catalog50');await waitCount(page,20);await page.locator('[data-product-pagination-sentinel]').scrollIntoViewIfNeeded();await page.getByRole('button',{name:'إعادة المحاولة',exact:true}).click();await waitCount(page,40);await page.unroute('**/api/dashboard/products?**');note('network page failure retains rows and explicit retry without automatic request loop');
  }
  await page.goto(origin+'/dashboard/products/new',{waitUntil:'domcontentloaded'});await page.getByRole('dialog').waitFor();await page.getByLabel('اسم المنتج',{exact:true}).fill('Management draft '+width);await page.getByLabel('القسم',{exact:true}).selectOption('editor-c1');
  assert.equal(await page.getByLabel('عملة المطعم',{exact:true}).count(),0);
  const currencyLabel=page.locator('.price-currency').filter({hasText:'ل.س'});await currencyLabel.waitFor();assert.equal(await currencyLabel.innerText(),'ل.س');
  const price=page.getByLabel('السعر الأساسي Base',{exact:true});await price.fill('9000');const geometry=await page.locator('.price-frame').evaluate(el=>{const r=el.getBoundingClientRect(),c=el.querySelector('.price-currency').getBoundingClientRect();return {left:r.left,right:r.right,currencyLeft:c.left,currencyRight:c.right}});assert(geometry.currencyLeft>=geometry.left&&geometry.currencyRight<geometry.right);
  await page.getByRole('button',{name:'+ أحجام',exact:true}).click();await page.getByRole('button',{name:'إغلاق لوحة الخصائص',exact:true}).click();await page.getByRole('button',{name:'+ حجم',exact:true}).click();await page.getByLabel('اسم الحجم',{exact:true}).fill('كبير');await page.getByLabel('السعر',{exact:true}).fill('21000');await page.getByRole('button',{name:'إغلاق لوحة الخصائص',exact:true}).click();
  const preview=page.getByRole('region',{name:'معاينة الشبكة كما يراها الزبون',exact:true});await preview.getByText('21000').first().waitFor();assert(await price.isDisabled());
  const writes=[];page.on('request',r=>{if(['POST','PUT','PATCH'].includes(r.method()))writes.push(r.url())});
  await page.locator('.kind-size .config-option-main').first().click();await page.getByLabel('اسم الحجم',{exact:true}).fill('كبير معدل');await page.getByLabel('السعر',{exact:true}).fill('21500');await preview.getByText('كبير معدل',{exact:true}).waitFor();await preview.getByText('21500').first().waitFor();
  await page.getByRole('button',{name:'إغلاق لوحة الخصائص',exact:true}).click();assert.equal(writes.length,0);assert.equal(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('cart:')).length),0);
  await page.screenshot({path:path.join(out,'draft-preview-'+width+'.png')});
  await page.getByRole('button',{name:'+ خيارات',exact:true}).first().click();await page.getByRole('button',{name:'إغلاق لوحة الخصائص',exact:true}).click();await page.getByRole('button',{name:'حفظ المنتج',exact:true}).click();const alerts=(await page.getByRole('alert').allTextContents()).join('\n');assert(!/configuration\.|Saved groups|\$configuration/.test(alerts));assert(alerts.includes('فارغة'));assert.equal(writes.length,0);
  const issue=page.getByRole('button').filter({hasText:'مجموعة الخيارات فارغة'}).first();await issue.click();await page.getByRole('button',{name:'إغلاق لوحة الخصائص',exact:true}).waitFor();assert.deepEqual(errors,[]);note(width+' fixed in-frame currency, grey base retained, live unsaved customer renderer, actionable Arabic node errors, no cart or save side effects');
  page.removeAllListeners('request');
  if(width===1440){await page.goto(origin+'/dashboard/products/demo-v62-combo/edit',{waitUntil:'networkidle'});const savedPreview=page.getByRole('region',{name:'معاينة الشبكة كما يراها الزبون',exact:true});const before=await request('/dashboard/products/demo-v62-combo/editor');const changes=[];page.on('request',r=>{if(['POST','PUT','PATCH'].includes(r.method()))changes.push(r.url())});
   await savedPreview.scrollIntoViewIfNeeded();fs.writeFileSync(path.join(out,'linked-preview-before.txt'),await savedPreview.innerText());
   for(const id of ['demo-original','demo-custom']){const article=savedPreview.locator('[data-option-id="'+id+'"]');await article.waitFor({state:'attached'});if(!await article.locator('[data-branch="linked"]').count())await article.locator('button').first().click();await article.locator('[data-branch="linked"]').waitFor()}
   await savedPreview.getByText('فرع خاص بالوحدة',{exact:true}).waitFor();await savedPreview.getByText('فرع مشترك للعرض',{exact:true}).waitFor();assert.equal(changes.length,0);assert.deepEqual(await request('/dashboard/products/demo-v62-combo/editor'),before);await page.screenshot({path:path.join(out,'saved-linked-preview-1440.png')});note('saved combo draft reuses ORIGINAL/CUSTOM, linked sizes and shared/private branch renderer without persistence or Cart side effects');page.removeAllListeners('request');
  }
  await context.close();
 }
 {
  const {context,page}=await createPage(1440);currentPage=page;await page.goto(origin+'/dashboard/products',{waitUntil:'networkidle'});const total=(await request('/dashboard/products?limit=1&page=1')).meta.total;
  await waitCount(page,20);assert(await page.locator('[data-product-row]').count()<total,'Ordering must work before full catalog mounts');
  const snapshot=await request('/dashboard/products?sort=sortOrder&limit=1000');
  const body=page.locator('.product-table tbody').first();const order=()=>body.locator('tr').evaluateAll(rows=>rows.map(x=>x.dataset.productRow));const originalOrder=await order();assert(originalOrder.length>=2);
  // Regression: second→first must displace the first BEFORE pointer release.
  const upHandle=body.locator('tr').nth(1).locator('.product-order-grip');await upHandle.scrollIntoViewIfNeeded();let upBox=await upHandle.boundingBox();
  await page.mouse.move(upBox.x+upBox.width/2,upBox.y+upBox.height/2);await page.mouse.down();await page.mouse.move(upBox.x+upBox.width/2,upBox.y-140,{steps:12});
  assert.equal((await order())[0],originalOrder[1]);await page.screenshot({path:path.join(out,'upward-during.png')});
  let committed=page.waitForResponse(r=>r.url().endsWith('/dashboard/products/reorder')&&r.request().method()==='PATCH');await page.mouse.up();assert((await committed).ok());
  await page.locator('.product-order-grip:not(:disabled)').first().waitFor();assert.equal((await order())[0],originalOrder[1]);const refreshed=await request('/dashboard/products?sort=sortOrder&limit=1000');assert(refreshed.data.findIndex(x=>x.id===originalOrder[1])<refreshed.data.findIndex(x=>x.id===originalOrder[0]));
  note('second→first upward pointer drag displaces first before release and persists after release');
  const before=await order();assert(before.length>=2);const grip=body.locator('.product-order-grip').first();assert(await grip.isEnabled());const reordered=page.waitForResponse(r=>r.url().endsWith('/dashboard/products/reorder')&&r.request().method()==='PATCH');await grip.press('Alt+ArrowDown');assert((await reordered).ok());await page.waitForFunction(id=>document.querySelector('.product-table tbody tr').dataset.productRow===id,before[1]);
  // The row height depends on the availability controls. Cross the next row's
  // midpoint and verify the live order before cancelling or committing the drag.
  const stable=await order(),handle=body.locator('.product-order-grip').first();
  async function dragFirstDown(){
   await handle.scrollIntoViewIfNeeded();
   const box=await handle.boundingBox(),next=await body.locator('tr').nth(1).boundingBox();
   const x=box.x+box.width/2;
   await page.mouse.move(x,box.y+box.height/2);
   await page.mouse.down();
   await page.mouse.move(x,next.y+next.height*0.75,{steps:5});
   assert.equal((await order())[0],stable[1]);
  }
  await dragFirstDown();await page.keyboard.press('Escape');await page.mouse.up();assert.deepEqual(await order(),stable);
  await dragFirstDown();
  const dropped=page.waitForResponse(r=>r.url().endsWith('/dashboard/products/reorder')&&r.request().method()==='PATCH');
  await page.mouse.up();assert((await dropped).ok());await page.waitForFunction(id=>document.querySelector('.product-table tbody tr').dataset.productRow===id,stable[1]);
  await page.setViewportSize({width:390,height:1000});
  const touchHandle=body.locator('.product-order-grip').first();await touchHandle.scrollIntoViewIfNeeded();
  const box=await touchHandle.boundingBox(),nextRow=await body.locator('tr').nth(1).boundingBox();
  const touchBefore=await order();assert.equal(await touchHandle.evaluate(e=>getComputedStyle(e).touchAction),'none');
  await touchHandle.dispatchEvent('pointerdown',{pointerType:'touch',pointerId:19,button:0,clientX:box.x+10,clientY:box.y+10});
  await page.evaluate(point=>window.dispatchEvent(new PointerEvent('pointermove',{pointerType:'touch',pointerId:19,button:0,clientX:point.x,clientY:point.y})),{x:box.x+10,y:nextRow.y+nextRow.height*0.75});
  assert.equal((await order())[0],touchBefore[1]);
  await page.evaluate(()=>window.dispatchEvent(new PointerEvent('pointercancel',{pointerType:'touch',pointerId:19,button:0})));
  assert.deepEqual(await order(),touchBefore);
  await page.screenshot({path:path.join(out,'partial-reorder-390.png')});assert(await page.locator('[data-product-row]').count()<total);const after=await request('/dashboard/products?sort=sortOrder&limit=1000');const movedCategory=snapshot.data.find(x=>x.id===before[0]).category.id;assert.deepEqual(after.data.filter(x=>x.category?.id!==movedCategory).map(x=>[x.id,x.sortOrder]),snapshot.data.filter(x=>x.category?.id!==movedCategory).map(x=>[x.id,x.sortOrder]));const hidden=snapshot.data.filter(x=>x.category?.id===movedCategory&&!before.includes(x.id)).map(x=>x.id);assert.deepEqual(after.data.filter(x=>hidden.includes(x.id)).map(x=>x.id),hidden);note('partial-catalog ordering: real keyboard and mouse-drop saves, Escape and mobile touch-pointer cancellation preserve rows');await context.close();
 }
 for(const width of [1440,430,390,360]){
  const {context,page}=await createPage(width);currentPage=page;await page.goto(origin+'/dashboard/products',{waitUntil:'networkidle'});
  const search=page.getByRole('textbox',{name:'ابحث عن صنف',exact:true});await searchFor(page,search,'QA Table');
  for(const kind of ['empty','optional']){
   const id='table-'+kind,row=page.locator('[data-product-row="'+id+'"]'),field=row.locator('.quick-price');
   assert.equal(await field.count(),1);assert(await field.isEnabled());const previous=await request('/dashboard/products/'+id+'/editor'),price=String(300+width);
   const saved=page.waitForResponse(r=>r.url().endsWith('/'+id+'/editor')&&r.request().method()==='PUT');await field.fill(price);await field.press('Enter');assert((await saved).ok());await row.locator('.quick-price:not(:disabled)').waitFor();
   const current=await request('/dashboard/products/'+id+'/editor');assert.equal(current.product.basePrice,price);assert.equal(current.configuration.basePrice,price);assert.equal(current.configurationVersion,previous.configurationVersion+1);assert.deepEqual(current.configuration.groups,previous.configuration.groups);
   await page.reload({waitUntil:'networkidle'});await searchFor(page,page.getByRole('textbox',{name:'ابحث عن صنف',exact:true}),'QA Table');assert.equal(await row.locator('.quick-price').inputValue(),price);
  }
  for(const kind of ['size','original-size','custom-size']){const row=page.locator('[data-product-row="table-'+kind+'"]');assert.equal(await row.locator('.quick-price').count(),0);assert.equal(await row.locator('.price-derived').count(),1)}
  await page.screenshot({path:path.join(out,'network-base-edit-'+width+'.png')});note(width+' empty and optional Network inline Base saved/reloaded atomically; SIZE/ORIGINAL/CUSTOM derived prices remain protected');await context.close();
 }
 {
  const {context,page}=await createPage(1440);currentPage=page;
  await page.goto(origin+'/dashboard/products/new',{waitUntil:'networkidle'});await page.getByRole('dialog').waitFor();await page.getByLabel('اسم المنتج',{exact:true}).fill('QA Tail browser-created');await page.getByLabel('القسم',{exact:true}).selectOption('order-destination');await page.getByLabel('السعر الأساسي Base',{exact:true}).fill('35');
  let write=page.waitForResponse(r=>r.url().includes('/dashboard/products/')&&r.url().endsWith('/editor')&&r.request().method()==='PUT');await page.getByRole('button',{name:'حفظ المنتج',exact:true}).click();const created=await write;assert(created.ok());const aggregate=(await created.json()).data;assert(aggregate.id);
  let list=await request('/dashboard/products?categoryId=order-destination&sort=sortOrder&limit=1000');assert.equal(list.data.at(-1).id,aggregate.id);
  await page.goto(origin+'/dashboard/products',{waitUntil:'networkidle'});const search=page.getByRole('textbox',{name:'ابحث عن صنف',exact:true});await searchFor(page,search,'QA Tail');
  const row=page.locator('[data-product-row="'+aggregate.id+'"]');
  for(const category of ['order-empty','order-destination']){
   write=page.waitForResponse(r=>r.url().endsWith('/'+aggregate.id+'/editor')&&r.request().method()==='PUT');await row.locator('.compact-select').selectOption(category);assert((await write).ok());
   await page.waitForResponse(r=>r.url().includes('/api/dashboard/products?')&&new URL(r.url()).searchParams.get('page')==='1');
   await row.waitFor();list=await request('/dashboard/products?categoryId='+category+'&sort=sortOrder&limit=1000');assert.equal(list.data.at(-1).id,aggregate.id);
  }
  const section=row.locator('..').locator('..');const ids=await section.locator('[data-product-row]').evaluateAll(xs=>xs.map(x=>x.dataset.productRow));assert.equal(ids.at(-1),aggregate.id);
  await page.screenshot({path:path.join(out,'new-and-moved-tail.png')});note('new product saved from real editor and table category changes append at destination tail in database and rendered table');await context.close();
 }
 const {context,page}=await createPage(1440,true);currentPage=page;await page.goto(origin+'/dashboard/products',{waitUntil:'networkidle'});const region=page.getByRole('region',{name:'إدارة الأصناف',exact:true});
 for(const name of ['استيراد من Excel','تصدير'])assert.equal(await region.getByRole('button',{name,exact:true}).count(),1);await page.screenshot({path:path.join(out,'admin-toolbar-1440.png')});
 const downloadPromise=page.waitForEvent('download');await page.getByRole('button',{name:'تصدير',exact:true}).click();const download=await downloadPromise;assert.equal(download.suggestedFilename(),'products-export.xlsx');await download.saveAs(path.join(out,'products-export.xlsx'));const exported=new excel.Workbook();await exported.xlsx.readFile(path.join(out,'products-export.xlsx'));assert.equal(exported.getWorksheet('Products').getRow(1).getCell(2).text,'اسم الوجبة');
 await page.getByRole('button',{name:'استيراد من Excel',exact:true}).click();await page.locator('input[type=file]').waitFor({state:'attached'});assert((await page.locator('input[type=file]').getAttribute('accept')).includes('.xlsx'));
 const template=await fetch(api+'/dashboard/products/import/template',{headers:{...headers,authorization:'Bearer '+process.env.UNIFIED_V62_ADMIN_TOKEN}});assert(template.ok);const uploadBook=new excel.Workbook();await uploadBook.xlsx.load(Buffer.from(await template.arrayBuffer()));uploadBook.getWorksheet('Products').getRow(2).values=['','QA Browser Imported','One',650,'Browser import fixture',false,true,'','',''];const buffer=Buffer.from(await uploadBook.xlsx.writeBuffer());
 const previewed=page.waitForResponse(r=>r.url().endsWith('/dashboard/products/import/preview'));await page.locator('input[type=file]').setInputFiles({name:'isolated-browser.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer});assert((await previewed).ok());const imported=page.waitForResponse(r=>r.url().endsWith('/dashboard/products/import')&&r.request().method()==='POST');await page.getByRole('button',{name:'استيراد المنتجات',exact:true}).click();assert((await imported).ok());await page.getByText('تم استيراد 1 منتج بنجاح',{exact:true}).waitFor();note('Existing admin import modal/file picker, actual isolated XLSX import and export download filename/columns preserved');
 for(const width of [430,390,360]){await page.setViewportSize({width,height:1000});for(const name of ['إضافة صنف','استيراد من Excel','تصدير']){const action=region.getByRole(name==='إضافة صنف'?'link':'button',{name,exact:true});await action.scrollIntoViewIfNeeded();const box=await action.boundingBox();assert(box.x>=0&&box.x+box.width<=width)}await page.screenshot({path:path.join(out,'admin-toolbar-'+width+'.png')})}note('all three admin toolbar actions remain accessible on 430/390/360px');await context.close();
 const admin=await createPage(1280,true);currentPage=admin.page;
 await admin.page.goto(origin+'/dashboard/products',{waitUntil:'networkidle'});
 await require('./test-excel-preview.cjs')({page:admin.page,api,headers:{...headers,authorization:'Bearer '+adminAccount.accessToken},out,root});
 await admin.context.close();console.log('V62_BROWSER_PASS');
}
main().catch(async error=>{fs.writeFileSync(path.join(out,'failure.txt'),String(error.stack||error));if(currentPage)await currentPage.screenshot({path:path.join(out,'failure.png')}).catch(()=>{});console.error(error);process.exitCode=1}).finally(async()=>{if(browser)await browser.close();if(proxy)await new Promise(r=>proxy.close(r));if(next){next.kill();await new Promise(r=>next.once('exit',r))}if(log)fs.closeSync(log)});
