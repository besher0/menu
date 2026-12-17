// Drives the production Next build and the authenticated HTTP fixture in the editor test.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const {spawn} = require("node:child_process");
const {randomBytes} = require("node:crypto");
const {once} = require("node:events");
const {PrismaClient} = require("@prisma/client");
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const root = path.resolve(__dirname,"../../.."), out = process.env.UNIFIED_V62_BROWSER_OUTPUT;
const api = process.env.UNIFIED_V62_API_ORIGIN, uri = process.env.UNIFIED_SAVE_TEST_DATABASE_URL;
assert.match(api,/^http:\/\/127\.0\.0\.1:\d+$/);
assert.match(uri,/@127\.0\.0\.1:\d+\/unified_save_[a-f0-9]+$/);
const db = new PrismaClient({datasourceUrl:uri});
const pause = ms => new Promise(resolve=>setTimeout(resolve,ms));
const headers = {authorization:"Bearer "+process.env.UNIFIED_V62_ADMIN_TOKEN,"content-type":"application/json"};
const events=[],checks=[];
const previousBodies=new Map();
const save = () => fs.writeFileSync(path.join(out,"journeys.json"),JSON.stringify({events,checks},null,2));
async function seed(){
  const [server]=await db.$queryRaw`SHOW data_directory`;
  assert.equal(path.resolve(server.data_directory).toLowerCase(),path.resolve(process.env.UNIFIED_SAVE_TEST_DATA_DIRECTORY).toLowerCase());
  const plan=await db.subscriptionPlan.create({data:{name:"I1 public",key:"i1-public",features:{create:["CART_ORDERING","WHATSAPP_ORDERING","PRODUCT_CONFIGURATION"].map(key=>({key,enabled:true}))}}});
  for(const [index,n] of [500,507,2].entries()){
    const id="i1-"+n, categoryId=id+"-c";
    await db.restaurant.create({data:{id,slug:id,name:"DEMO "+n,whatsappPhone:"12025550123",currency:"SYP",marketId:index===2?"market-b":"market-a"}});
    await db.restaurantThemeSettings.create({data:{restaurantId:id,settings:{...require("@menu/shared").ABO_MALEK_THEME,layout:{...require("@menu/shared").ABO_MALEK_THEME.layout,categoryProductListLayout:"single"}}}});
    await db.category.create({data:{id:categoryId,restaurantId:id,name:"DEMO",slug:"demo"}});
    await db.restaurantSubscription.create({data:{restaurantId:id,planId:plan.id,status:"ACTIVE",startsAt:new Date()}});
    await db.product.createMany({data:Array.from({length:n},(_,i)=>({id:id+"-"+i,restaurantId:id,categoryId,slug:"item-"+i,name:"DEMO Meal "+i,basePrice:100,sortOrder:i,
      ingredients:i===0&&index!==2?[{libraryId:"editor-ingredient",name:"Stored"}]:[],nutrition:{details:[]}}))});
  }
  const archived=await db.ingredientLibraryItem.create({data:{marketId:"market-a",adminName:"DEMO retired",adminNameNormalized:"demo retired",displayName:"Retired herb",isActive:false}});
  const tail="i1-507-506";
  await db.product.update({where:{id:tail},data:{ingredients:[{libraryId:archived.id,name:"Retired herb"}],configurationVersion:1,configurationTree:{schemaVersion:2,productId:tail,revision:1,basePrice:"100",groups:[]}}});
  const id="i1-500-1";
  await db.product.update({where:{id},data:{basePrice:null,currency:"SYP",ingredients:[{libraryId:"editor-ingredient",name:"Stored"}],configurationVersion:1,configurationTree:{schemaVersion:2,productId:id,revision:1,basePrice:null,groups:[{type:"SIZE",id:"sizes",label:"Size",sizes:[{id:"s",label:"I1 Original size",price:"125"},{id:"l",label:"I1 Large",price:"155"}]}]}}});
}
async function publicJourney(browser,host){
  const entries=[];
  for(const n of [500,507,2]){
    const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block"});
    await context.addInitScript(()=>{window.i1Offset=0;const now=Date.now.bind(Date);Date.now=()=>now()+window.i1Offset});
    const page=await context.newPage();page.setDefaultTimeout(12000);
    const target=host+"/m/i1-"+n+"/product/item-0";
    const response=await page.goto(target,{waitUntil:"domcontentloaded"});
    page.on("pageerror",e=>{checks.push({tenant:n,pageError:e.message});save()});
    if(!await page.locator("[data-restaurant-shell]").count()){checks.push({tenant:n,initialStatus:response.status(),url:page.url(),body:(await page.locator("body").innerText()).slice(0,350)});save();}
    await page.locator("[data-restaurant-shell]").waitFor({state:"attached"});
    await page.getByText("DEMO Meal 0",{exact:true}).first().waitFor();
    entries.push({n,context,page});
  }
  const first=entries[0].page;
  async function quote(){
    const id="i1-500-1";
    const selection={schemaVersion:2,productId:id,configurationRevision:1,groups:[{type:"SIZE",groupId:"sizes",sizeChoiceId:"s"}]};
    const response=await fetch(api+"/public/menus/i1-500/products/"+id+"/quote",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({selection})});
    assert.equal(response.status,200,await response.clone().text());
    const quote=(await response.json()).data;assert(quote.selectionKey);assert.equal(quote.trustedTotal,"125");
    delete quote.snapshot.createdAt;return quote;
  }
  const initialQuote=await quote();
  const refresh=async(entry,natural=false)=>{
    const {page,n}=entry;
    const pending=page.waitForResponse(r=>r.url().includes("/api/public/menus/i1-"+n+"?track=0"),{timeout:145000});
    if(!natural) await page.evaluate(()=>{window.i1Offset+=61000;window.dispatchEvent(new Event("focus"));});
    const response=await pending;await response.finished();await pause(150);
    return response.status();
  };
  // Establish validators with the ordinary focus listener, then wait for the real interval.
  const cycle=async(natural)=>Promise.all(entries.map(e=>refresh(e,natural)));
  const verify=async(name,status,natural=false)=>{assert.deepEqual(await cycle(natural),status,name);checks.push({name,status});save()};
  await verify("first validation",[200,200,200]);
  const start=Date.now();await verify("natural unchanged interval",[304,304,304],true);
  checks.push({naturalIntervalMs:Date.now()-start});
  await first.screenshot({path:path.join(out,"public-before.png")});
  async function edit(fields){
    const row=await db.ingredientLibraryItem.findUniqueOrThrow({where:{id:"editor-ingredient"}});
    const response=await fetch(api+"/admin/library/ingredients/editor-ingredient?marketId=market-a",{method:"PATCH",headers,body:JSON.stringify({...fields,expectedUpdatedAt:row.updatedAt})});
    assert.equal(response.status,200,await response.text());
  }
  await edit({displayName:"I1 Demo Herb"});
  await verify("central name, two consumers and independent market",[200,200,304]);
  for(const {page} of entries.slice(0,2))await page.getByText("I1 Demo Herb",{exact:true}).first().waitFor();
  await edit({imageUrl:"/assets/public/demo-pizza-cheese.jpg"});
  await verify("central image",[200,200,304]);
  for(const {page} of entries.slice(0,2))await page.waitForFunction(()=>Array.from(document.images).some(img=>decodeURIComponent(img.currentSrc||img.src).includes("demo-pizza-cheese.jpg")));
  assert.deepEqual(await quote(),initialQuote);checks.push({name:"Same trusted quote after central name and image edits",status:"PASS"});save();
  await first.screenshot({path:path.join(out,"public-after.png")});
  await first.goto(host+"/m/i1-500/menu?category=all&display=list");
  const opener=first.getByRole("button",{name:"+ DEMO Meal 1",exact:true});
  if(!await opener.count()){checks.push({stage:"menu detail entry",url:first.url(),controls:(await first.getByRole("button").allTextContents()).slice(0,14),modes:await first.locator("[data-cart-mode]").count()});save();}
  await opener.click();const modal=first.locator(".menu-network-modal-new");
  const radio=modal.getByRole("radio",{name:/I1 Original size/});await radio.click();
  assert.equal(await refresh(entries[0]),200);assert.equal(await refresh(entries[0]),304);
  const id="i1-500-1", product=await db.product.findUniqueOrThrow({where:{id}});
  const tree=product.configurationTree;tree.groups[0].sizes[0].label="I1 Updated size";
  await db.product.update({where:{id},data:{configurationTree:tree}});
  assert.equal(await refresh(entries[0]),304);assert.equal(await radio.getAttribute("aria-checked"),"true");
  await first.keyboard.press("Escape");await modal.waitFor({state:"hidden"});await opener.click();
  await modal.getByRole("radio",{name:/I1 Updated size/}).waitFor();checks.push({name:"Detail refreshed after unchanged snapshot",status:"PASS"});save();
  await Promise.all(entries.map(e=>e.context.close()));
}
async function catalogs(browser,host){
 for (const [n,width] of [[500,390],[507,1280]]){
  const tenant="i1-"+n,context=await browser.newContext({viewport:{width,height:800},hasTouch:width<600,isMobile:width<600});
  await context.addInitScript(({token,tenant})=>{localStorage.setItem("menu-builder-session",JSON.stringify({accessToken:token,user:{id:"editor-admin",role:"SUPER_ADMIN"},memberships:[]}));localStorage.setItem("menu-builder-restaurant",JSON.stringify({id:tenant,slug:tenant,name:"DEMO"}));},{token:process.env.UNIFIED_V62_ADMIN_TOKEN,tenant});
  const page=await context.newPage();await page.goto(host+"/dashboard/products");
  const count=target=>page.waitForFunction(t=>document.querySelectorAll("[data-product-row]").length===t,target);
  await count(20);
  for(let target=40;target-20<n;target+=20){
   await page.locator("[data-product-pagination-sentinel]").evaluate(el=>el.scrollIntoView({block:"end"}));await count(Math.min(n,target));
   if (target === 60) {
    const belowViewport = await page.locator("[data-product-pagination-sentinel]").evaluate(el => el.getBoundingClientRect().top - innerHeight);
    assert(belowViewport > 240, "loading a full page must move the sentinel outside the prefetch margin");
   }
  }
  const rows=page.locator("[data-product-row]"),ids=await rows.evaluateAll(rr=>rr.map(r=>r.dataset.productRow));
  assert.equal(new Set(ids).size,n);assert.equal(ids.length,n);
  const stored=await db.product.findMany({where:{restaurantId:tenant,deletedAt:null},select:{id:true},orderBy:[{category:{sortOrder:"asc"}},{sortOrder:"asc"},{createdAt:"desc"},{id:"asc"}]});
  assert.deepEqual(ids,stored.map(row=>row.id));
  const row=rows.nth(n-8),id=await row.getAttribute("data-product-row");
  await row.evaluate(el=>el.scrollIntoView({block:"center"}));const y=await page.evaluate(()=>scrollY);
  await page.screenshot({path:path.join(out,"deep-list-"+n+".png")});
  await row.getByRole("link",{name:"تعديل",exact:true}).click();await page.getByLabel("اسم المنتج",{exact:true}).waitFor();
  await page.getByRole("button",{name:"اختيار المكونات من المكتبة",exact:true}).click();
  await page.locator(".library-choice").first().click();await page.screenshot({path:path.join(out,"deep-editor-"+n+".png")});
  const restoreStart=n===500 ? performance.now() : null;
  const written=page.waitForResponse(r=>r.request().method()==="PUT"&&r.url().endsWith("/editor"));
  await page.getByRole("button",{name:"حفظ المنتج",exact:true}).click();assert.equal((await written).status(),200);
  const dialog=page.getByRole("dialog").first();await dialog.getByRole("button",{name:/إغلاق|إلغاء/}).first().click();await dialog.waitFor({state:"hidden"});
  await count(n);const after=await page.evaluate(()=>scrollY);
  assert(Math.abs(after-y)<110,"deep return scroll "+y+" -> "+after);
  const persisted=await db.product.findUniqueOrThrow({where:{id}});assert(persisted.ingredients.some(x=>x.libraryId));
  checks.push({name:"deep edit and library save",n,width,unique:ids.length,scrollBefore:y,scrollAfter:after,...(restoreStart===null ? {} : {saveToListMs:performance.now()-restoreStart})});save();
  const search=page.getByRole("textbox",{name:"ابحث عن صنف",exact:true});await search.fill("DEMO Meal "+(n-1));await count(1);assert.equal(await rows.first().getAttribute("data-product-row"),tenant+"-"+(n-1));
  if(n===507){
   const seen=[];page.on("request",r=>{const url=new URL(r.url());if(url.searchParams.get("view")==="choices")seen.push(url.searchParams.get("page"));});
   const note=name=>{checks.push({name,status:"PASS"});save()};
   await page.goto(host+'/dashboard/builder?restaurantId=i1-507&section=CATEGORY_GRID',{waitUntil:'networkidle'});
   assert.equal(seen.length,0);
   await page.goto(host+'/dashboard/builder?restaurantId=i1-507&section=HERO',{waitUntil:'networkidle'});
   await page.getByRole('button',{name:'إضافة بنر',exact:true}).click();
   const selector=page.locator('.builder-ad-banner-item select').last();await selector.selectOption('i1-507-506');
   assert.equal(await selector.inputValue(),'i1-507-506');assert.equal(await selector.locator('option').count(),508);
   assert.deepEqual([...new Set(seen)].sort(),['1','2','3','4','5','6']);note('HERO picker selects item 507; other section sends zero catalog requests');
   seen.length=0;
   await page.goto(host+'/dashboard/products/new',{waitUntil:'networkidle'});assert.equal(seen.length,0);
   await page.locator('.config-section-head').getByRole('button',{name:'+ خيارات',exact:true}).click();
   await page.locator('.kind-group').last().getByRole('button',{name:'+ خيار',exact:true}).click();
   const toggle=page.getByLabel('نوع الخيار',{exact:true});
   if(!await toggle.isVisible()){const close=page.getByRole('button',{name:'إغلاق لوحة الخصائص',exact:true});if(await close.isVisible())await close.click();await page.locator('.config-option-main').filter({hasText:'خيار جديد'}).first().click();}
   await toggle.selectOption('linked');const linked=page.getByLabel('المنتج المرتبط',{exact:true});await linked.selectOption('i1-507-506');
   await page.waitForFunction(()=>document.querySelector('select[aria-label="المنتج المرتبط"]')?.value==='i1-507-506');
   assert.equal(await linked.locator('option').count(),508);assert.equal(await page.getByLabel('طريقة استخدام خيارات المنتج',{exact:true}).inputValue(),'ORIGINAL');note('V2 selects network item 507 and reads original source');
   const choiceSearch=page.getByRole('searchbox',{name:'بحث في المنتج المرتبط'});
   await choiceSearch.fill('FR1-MISSING');
   assert.equal(await linked.inputValue(),'i1-507-506');
   assert.equal(await linked.locator('option:not(:disabled)').count(),2);
   await choiceSearch.fill('');const lateName=await linked.locator('option[value="i1-507-504"]').textContent();
   await choiceSearch.fill(lateName.split(' — ')[0].trim());
   assert.equal(await linked.locator('option[value="i1-507-504"]').count(),1);
   assert.equal(await linked.inputValue(),'i1-507-506');
   await choiceSearch.fill('');
   await linked.selectOption('i1-507-504');await page.waitForFunction(()=>document.querySelector('select[aria-label="المنتج المرتبط"]')?.value==='i1-507-504');
   assert.equal(await page.getByLabel('طريقة استخدام خيارات المنتج',{exact:true}).inputValue(),'CUSTOM');
   note('legacy item beyond page one retains CUSTOM; no page exceptions');
  }
  await context.close();
 }
}
async function main({webDirectory=path.join(root,"apps/web"),journey}={}){
 fs.mkdirSync(out,{recursive:true});await seed();
 const secret=randomBytes(32).toString("hex");
 const reservation=http.createServer();reservation.listen(0,"127.0.0.1");await once(reservation,"listening");
 const port=reservation.address().port;await new Promise(r=>reservation.close(r));
 const web="http://127.0.0.1:"+port;
 const next=spawn(process.execPath,[path.join(root,"node_modules/next/dist/bin/next"),"start","-H","127.0.0.1","-p",String(port)],{cwd:webDirectory,env:{...process.env,NEXT_TELEMETRY_DISABLED:"1",ORDERSAWA_PREVIEW_INTERNAL_API_URL:api,INTERNAL_RESTAURANT_REWRITE_SECRET:secret},windowsHide:true,stdio:"ignore"});
 const proxy=http.createServer((req,res)=>{
  const isApi=req.url.startsWith("/api/"),url=new URL(isApi?api:web), match=req.url.match(/^\/m\/(i1-\d+)(?:[/?]|$)/);
  const upstream=http.request({hostname:url.hostname,port:url.port,path:isApi?req.url.slice(4):req.url,method:req.method,headers:{...req.headers,host:url.host,...(match?{"x-ordersawa-internal-restaurant-rewrite":secret,"x-ordersawa-internal-restaurant-slug":match[1]}:{})}},reply=>{
    if(isApi&&req.url.includes("track=0")){
      const event={path:req.url,status:reply.statusCode,ifNoneMatch:req.headers["if-none-match"]||null,etag:reply.headers.etag||null,bodyBytes:Number(reply.headers["content-length"]||0)};
      events.push(event);save();
      if(reply.statusCode===200){
        const chunks=[];reply.on("data",chunk=>chunks.push(chunk));
        reply.on("end",()=>{const current=JSON.parse(Buffer.concat(chunks).toString()).data;
          const previous=previousBodies.get(req.url);
          if(previous)event.changedFields=Object.keys(current).filter(k=>JSON.stringify(current[k])!==JSON.stringify(previous[k]));
          previousBodies.set(req.url,current);save();
        });
      }
    }
    res.writeHead(reply.statusCode,reply.headers);reply.pipe(res);
  });upstream.on("error",()=>{if(!res.headersSent)res.writeHead(502);res.end()});req.pipe(upstream);
 });
 let browser;proxy.listen(0,"127.0.0.1");await once(proxy,"listening");
 try{
  const host="http://127.0.0.1:"+proxy.address().port;
  for(let i=0;i<100;i++){if(await fetch(web+"/offline").then(r=>r.ok).catch(()=>false))break;await pause(200);}
  browser=await chromium.launch({executablePath:process.env.V62_BROWSER_EXECUTABLE,args:["--no-proxy-server","--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1"]});
  // Keep the catalog stable while asserting an unchanged public representation.
  if(journey) await journey({browser,host,db,api,out,headers,publicJourney,catalogs});
  else {
   await publicJourney(browser,host);
   await catalogs(browser,host);
  }
  console.log("V62_BROWSER_PASS");
 }finally{if(browser)await browser.close();next.kill();proxy.closeAllConnections();proxy.close();await db.$disconnect();}
}
module.exports = {runMenuBrowser:main};
if(require.main===module) main().catch(e=>{checks.push({error:String(e)});save();console.error(e);process.exitCode=1;});
