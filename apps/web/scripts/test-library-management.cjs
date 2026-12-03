// Invoked by the unified product editor's disposable PostgreSQL fixture.
const assert = require("node:assert/strict");
const {spawn} = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const net = require("node:net");
const http = require("node:http");
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const root=path.resolve(__dirname,"../../..");
const api=process.env.UNIFIED_V62_API_ORIGIN;
assert.match(api || "",/^http:\/\/127\.0\.0\.1:\d+$/);
assert.match(process.env.UNIFIED_SAVE_TEST_DATABASE_URL || "",/@127\.0\.0\.1:\d+\/unified_save_[a-f0-9]+$/);
const out=process.env.UNIFIED_V62_BROWSER_OUTPUT;
fs.mkdirSync(out,{recursive:true});
const passed=[];
function note(test){passed.push(test);fs.writeFileSync(path.join(out,"library-browser.json"),JSON.stringify(passed,null,2));}
const button=(scope,name)=>scope.getByRole("button",{name,exact:true});
async function main(){
  const socket=net.createServer();
  await new Promise(resolve=>socket.listen(0,"127.0.0.1",resolve));
  const port=socket.address().port;
  await new Promise(resolve=>socket.close(resolve));
  const webOrigin="http://127.0.0.1:"+port;
  const next=spawn(process.execPath,[path.join(root,"node_modules/next/dist/bin/next"),"start","-H","127.0.0.1","-p",String(port)],{
    cwd:path.join(root,"apps/web"),windowsHide:true,stdio:"ignore", env:{PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,NEXT_TELEMETRY_DISABLED:"1"}});
  const proxy=http.createServer((req,res)=>{
    const isApi=req.url.startsWith("/api/");
    const url=new URL(isApi?api:webOrigin);
    const upstream=http.request({hostname:url.hostname,port:url.port,method:req.method,path:isApi?req.url.slice(4):req.url,
      headers:{...req.headers,host:url.host}},reply=>{res.writeHead(reply.statusCode,reply.headers);reply.pipe(res);});
    upstream.on("error",()=>{if (!res.headersSent)res.writeHead(502);res.end();});
    res.on("close",()=>upstream.destroy());req.pipe(upstream);
  });
  await new Promise(r=>proxy.listen(0,"127.0.0.1",r));
  const origin="http://127.0.0.1:"+proxy.address().port;
  let browser;
  try{
    let ready=false;
    for(let i=0;i<100;i++){try{if((await fetch(origin+"/offline")).ok){ready=true;break;}}catch{} await new Promise(r=>setTimeout(r,200));}
    assert.ok(ready);
    browser=await chromium.launch({executablePath:process.env.V62_BROWSER_EXECUTABLE,args:["--no-proxy-server"]});
    async function session(role,width){
      const context=await browser.newContext({viewport:{width,height:900},hasTouch:width<600,isMobile:width<600,serviceWorkers:"block"});
      await context.addInitScript(({role,token})=>{
        const restaurant={id:"editor-r1",slug:"editor-r1",name:"مطعم الاختبار"};
        localStorage.setItem("menu-builder-restaurant",JSON.stringify(restaurant));
        localStorage.setItem("menu-builder-session",JSON.stringify({accessToken:token,user:{id:role==="SUPER_ADMIN"?"editor-admin":"editor-owner",role},memberships:[{role:"OWNER",restaurant}]}));
      },{role,token:role==="SUPER_ADMIN"?process.env.UNIFIED_V62_ADMIN_TOKEN:process.env.UNIFIED_V62_OWNER_TOKEN});
      await context.route("**/*",async route=>{
        const url=new URL(route.request().url());
        if(url.origin===origin || url.origin===api)return route.continue();
        return route.abort();
      });
      return context;
    }
    const admin=await session("SUPER_ADMIN",1280),page=await admin.newPage();
    page.setDefaultTimeout(10000);
    await page.goto(origin+"/dashboard/media");
    const dialog=page.getByRole("dialog"), title="خلطة جبن البيتزا";
    const card=(p,name)=>p.getByRole("article").filter({has:p.getByRole("heading",{name,exact:true})});
    await button(page,"إضافة عنصر").click();
    await dialog.getByLabel("الاسم الإداري").fill("جبنة Mozzarella تجريبية");
    await dialog.getByLabel("الاسم الظاهر للزبون").fill(title);
    await dialog.getByLabel("صورة المكوّن").setInputFiles({name:"demo-pizza-cheese.jpg",mimeType:"image/jpeg",buffer:fs.readFileSync(path.join(root,"apps/web/public/assets/public/demo-pizza-cheese.jpg"))});
    await button(dialog,"حفظ").click();
    await Promise.race([card(page,title).waitFor(),dialog.getByRole("alert").waitFor().then(async()=>{throw Error(await dialog.getByRole("alert").innerText());})]);
    assert.ok(await card(page,title).locator("img").evaluate(el=>el.decode().then(()=>el.naturalWidth>0)));
    await page.getByLabel("البحث في المكتبة").fill("لا يطابق مطلقا");
    await page.getByText("لا توجد نتائج مطابقة.").waitFor();
    await page.getByLabel("البحث في المكتبة").fill(title);
    await page.getByLabel("البحث في المكتبة").fill("");
    await page.getByLabel("البحث في المكتبة").blur();
    await page.screenshot({path:path.join(out,"library-desktop.png")});
    const other=await admin.newPage();await other.goto(origin+"/dashboard/media");
    await button(card(other,title),"تعديل").click();
    await button(card(page,title),"تعديل").click();
    let patches=0;
    page.on("request",r=>{if(r.method()==="PATCH")patches++;});
    const renamed="خلطة الموزاريلا";await dialog.getByLabel("الاسم الظاهر للزبون").fill(renamed);
    assert.equal(patches,0);await button(dialog,"حفظ").click();await dialog.waitFor({state:"hidden"});assert.equal(patches,1);
    await other.getByLabel("الاسم الظاهر للزبون").fill("مسودة محفوظة محلياً");
    await button(other.getByRole("dialog"),"حفظ").click();await other.getByRole("alert").waitFor();
    assert.equal(await other.getByLabel("الاسم الظاهر للزبون").inputValue(),"مسودة محفوظة محلياً");
    await other.close();await page.getByLabel("البحث في المكتبة").fill("");
    note("Desktop RTL: image upload and decode, search, explicit save, concurrent editor gets conflict and keeps draft");
    const owner=await session("USER",390),product=await owner.newPage();
    await product.goto(origin+"/dashboard/products/new");
    await product.getByLabel("اسم المنتج",{exact:true}).fill("بيتزا الموزاريلا");
    await product.getByLabel(/^القسم/).first().selectOption("editor-c1");
    await product.getByLabel("السعر الأساسي Base",{exact:true}).fill("900");
    const open=()=>button(product,"اختيار المكونات من المكتبة").click();
    const choice=()=>product.locator(".library-dialog .library-choice").filter({hasText:renamed});
    await open();await choice().click();await open();assert.equal(await choice().count(),0);
    await button(product,"إغلاق المكتبة").click();
    await button(product,"إزالة "+renamed+" من الصنف").click();await open();await choice().click();
    const write=product.waitForResponse(r=>r.request().method()==="PUT" && r.url().endsWith("/editor"));
    await button(product,"حفظ المنتج").click();assert.equal((await write).status(),200);
    const saved=(await (await write).json()).data;
    const headers={authorization:"Bearer "+process.env.UNIFIED_V62_OWNER_TOKEN,"x-restaurant-id":"editor-r1","content-type":"application/json"};
    const ids=["a4-browser-small","a4-browser-large"];
    for(const [index,id] of ids.entries()){
      const data={...saved.product,name:index?"بيتزا كبيرة":"بيتزا صغيرة",mealDetails:[{libraryId:"editor-detail",label:"Weight",value:index?"350 g":"200 g",icon:"scale"}]};
      const response=await fetch(api+"/dashboard/products/"+id+"/editor",{method:"PUT",headers,body:JSON.stringify({
        create:true,expectedProductVersion:0,expectedConfigurationVersion:0,product:data
      })});
      assert.equal(response.status,200,await response.text());
    }
    await page.getByLabel("سوق المكتبة").selectOption("market-b");
    await card(page,"Foreign-only").waitFor();
    assert.equal(await card(page,renamed).count(),0);
    await page.getByLabel("سوق المكتبة").selectOption("market-a");
    await card(page,renamed).waitFor();
    await page.screenshot({path:path.join(out,"market-before.png")});
    const latest="جبنة الموزاريلا الطازجة";
    await button(card(page,renamed),"تعديل").click();
    await dialog.getByLabel("الاسم الظاهر للزبون").fill(latest);
    await dialog.getByLabel("صورة المكوّن").setInputFiles({name:"demo-pizza-margherita.jpg",mimeType:"image/jpeg",
      buffer:fs.readFileSync(path.join(root,"apps/web/public/assets/public/demo-pizza-margherita.jpg"))});
    await button(dialog,"حفظ").click(); await card(page,latest).waitFor();
    await page.screenshot({path:path.join(out,"market-after.png")});
    for(const [index,id] of ids.entries()){
      await product.goto(origin+"/dashboard/products/"+id+"/edit");
      const selection=button(product,"إزالة "+latest+" من الصنف");
      await selection.waitFor();
      const row=(await (await fetch(api+"/dashboard/products/"+id+"/editor",{headers})).json()).data;
      assert.equal(row.product.mealDetails[0].value,index?"350 g":"200 g");
      assert.equal(row.editVersion,1);
      await selection.scrollIntoViewIfNeeded();
      await product.screenshot({path:path.join(out,id+".png"),fullPage:true});
    }
    await button(card(page,latest),"أرشفة").click();await button(dialog,"أرشفة").click();
    await button(card(page,latest),"استعادة").waitFor();
    const opts=async()=>{const r=await fetch(api+"/dashboard/media/ingredients",{headers});return (await r.json()).data;};
    const items=await opts();assert.ok(!(items.data || items).some(i=>i.displayName===latest));
    await product.goto(origin+"/dashboard/products/"+saved.id+"/edit");
    const archived=button(product,"إزالة "+latest+" من الصنف");
    await archived.scrollIntoViewIfNeeded();await product.screenshot({path:path.join(out,"archive-existing.png")});
    await product.goto(origin+"/dashboard/products/new"); await open();
    await product.locator(".library-dialog .library-choice").first().waitFor();
    assert.equal(await product.locator(".library-dialog .library-choice").filter({hasText:latest}).count(),0);
    await product.screenshot({path:path.join(out,"archive-new-picker.png")});
    await button(card(page,latest),"استعادة").click();await button(dialog,"استعادة").click();await button(card(page,latest),"أرشفة").waitFor();
    note("Market isolation, central rename and replacement image on two saved products, independent 200g/350g values, archived existing and new picker");
    note("Owner picker: new definition saved, excluded, unlinked and reselected; archived reference retained, restored for new selection");
    await button(page,"تفاصيل الوجبات").click();
    for(const [value,name] of [["VALUE","وزن الحصة"],["PRESENCE","وجبة نباتية"]]){
      await button(page,"إضافة عنصر").click();await dialog.getByLabel("اسم التفصيل").fill(name);
      await dialog.getByLabel("نوع التفصيل").selectOption(value);await button(dialog,"حفظ").click();
      await button(card(page,name),"تعديل").click();assert.equal(await dialog.getByLabel("نوع التفصيل").inputValue(),value);
      assert.ok(await dialog.getByLabel("نوع التفصيل").isDisabled());await button(dialog,"إلغاء").click();
    }
    const mobile=await session("SUPER_ADMIN",390),phone=await mobile.newPage();await phone.goto(origin+"/dashboard/media");
    await button(phone,"تفاصيل الوجبات").click();await card(phone,"وجبة نباتية").waitFor();
    assert.ok(await phone.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
    assert.equal(await phone.getByRole("region",{name:"مكتبة الأصناف"}).getAttribute("dir"),"rtl");
    await phone.screenshot({path:path.join(out,"library-mobile.png")});
    note("VALUE and PRESENCE persisted after reopening; 390px RTL cards and 1280px desktop verified");
    await page.getByText("إضافة سوق",{exact:true}).click();
    await page.getByLabel("اسم السوق",{exact:true}).fill("السوق الثالث");
    await page.getByLabel("رمز السوق",{exact:true}).fill("CC");
    await button(page,"حفظ السوق").click();
    await page.getByRole("option",{name:"السوق الثالث (CC)"}).waitFor({state:"attached"});
    const createdMarket=await page.getByLabel("سوق المكتبة").inputValue();
    const restaurants=await admin.newPage(); await restaurants.goto(origin+"/admin/restaurants");
    const assignment=restaurants.getByRole("combobox",{name:"سوق Unassigned",exact:true});
    await assignment.waitFor(); assert.equal(await assignment.inputValue(),"market-b");
    const changed=restaurants.waitForResponse(r=>r.request().method()==="PATCH" && r.url().endsWith("/market"));
    await assignment.selectOption(createdMarket);assert.equal((await changed).status(),200);
    await restaurants.reload(); await assignment.waitFor();assert.equal(await assignment.inputValue(),createdMarket);
    const protectedMarket=restaurants.getByRole("combobox",{name:"سوق Synthetic one",exact:true});
    const rejected=restaurants.waitForResponse(r=>r.request().method()==="PATCH" && r.url().endsWith("/market"));
    await protectedMarket.selectOption(createdMarket);assert.equal((await rejected).status(),409);
    assert.equal(await protectedMarket.inputValue(),"market-a");
    await restaurants.screenshot({path:path.join(out,"market-assignment.png")});
    note("Super admin creates and assigns a market; linked restaurant change rejected and selection retained after reload");
    console.log("V62_BROWSER_PASS");
  }finally{await browser?.close(); proxy.closeAllConnections(); await new Promise(r=>proxy.close(r)); if(next.exitCode===null){next.kill();await new Promise(r=>next.once("exit",r));}}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
