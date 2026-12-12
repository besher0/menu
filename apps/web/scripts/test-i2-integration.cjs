// Production Chrome + disposable authenticated API. The common runner checks DB identity.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { Workbook } = require("exceljs");
const { runMenuBrowser } = require("./test-i1-integration.cjs");

const baseline = process.env.I2_BASELINE_WEB_DIR;
async function journey({browser, host, db, out, publicJourney, catalogs}) {
  const evidence = [];
  const save = () => fs.writeFileSync(path.join(out, "scroll.json"), JSON.stringify(evidence, null, 2));
  if (!baseline) await publicJourney(browser,host);
  await catalogs(browser,host);
  const dataset = async (size,width) => {
    const id = "i2-" + size + "-" + width;
    await db.restaurant.create({data:{id,slug:id,name:"DEMO "+size}});
    await db.restaurantMember.create({data:{restaurantId:id,userId:"editor-owner",role:"OWNER"}});
    await db.category.createMany({data:["a","b"].map((key,i)=>({id:id+key,restaurantId:id,slug:key,name:"DEMO "+key,sortOrder:i}))});
    await db.product.createMany({data:Array.from({length:size},(_,i)=>({id:id+"-"+i,restaurantId:id,categoryId:id+"a",name:"Dish "+i,slug:"dish-"+i,basePrice:100,sortOrder:i}))});
    return id;
  };
  const expected = async tenant => (await db.product.findMany({
    where:{restaurantId:tenant,deletedAt:null},select:{id:true},orderBy:[{category:{sortOrder:"asc"}},{sortOrder:"asc"},{createdAt:"desc"},{id:"asc"}]
  })).map(p=>p.id);
  const viewports = baseline ? [[20,390],[100,1280]] : [[20,390],[100,1280],[100,390]];
  for (const [size,width] of viewports) {
    const tenant=await dataset(size,width);
    const context=await browser.newContext({viewport:{width,height:790},isMobile:width<600,hasTouch:width<600});
    await context.addInitScript(({token,tenant})=>{
      localStorage.setItem("menu-builder-session",JSON.stringify({accessToken:token,user:{id:"editor-admin",role:"SUPER_ADMIN"},memberships:[]}));
      localStorage.setItem("menu-builder-restaurant",JSON.stringify({id:tenant,slug:tenant,name:"DEMO"}));
    },{token:process.env.UNIFIED_V62_ADMIN_TOKEN,tenant});
    const page=await context.newPage();
    const writer=await browser.newContext({extraHTTPHeaders:{authorization:"Bearer "+process.env.UNIFIED_V62_OWNER_TOKEN,"x-restaurant-id":tenant}});
    const url=host+"/dashboard/products?restaurantId="+tenant;
    const selector="[data-product-row]", sentinel="[data-product-pagination-sentinel]";
    const count=n=>page.waitForFunction(({selector,n})=>document.querySelectorAll(selector).length===n,{selector,n});
    const ids=()=>page.locator(selector).evaluateAll(rows=>rows.map(r=>r.dataset.productRow));
    const pageRequests=[];
    page.on("request",r=>{const u=new URL(r.url());if(u.searchParams.get("view")==="page")pageRequests.push(Number(u.searchParams.get("page")));});
    const loadMore=async()=>{await page.locator(sentinel).evaluate(el=>el.scrollIntoView({block:"end"}));};
    const scenarios=["stable"];
    if(size===100)scenarios.push(...(baseline?["equal count"]:["equal count","delete before","delete after","insert","reorder","category","edit","Excel","second session","late response","change during resync"]));
    for(const scenario of scenarios){
      pageRequests.length=0;
      const timed=size===100 && scenario==="stable";
      const start=timed ? performance.now() : 0;
      await page.goto(url);await count(20);
      const firstMs=timed ? performance.now()-start : null;
      const navigationStart=await page.evaluate(()=>{
        window.scrollTestEmpty=false;
        new MutationObserver(()=>{if(!document.querySelector("[data-product-row]"))window.scrollTestEmpty=true;})
          .observe(document.querySelector(".product-groups"),{childList:true,subtree:true});
        return performance.timeOrigin;
      });
      const prior=await expected(tenant);
      const add=()=>db.product.create({data:{id:tenant+"-"+scenario,restaurantId:tenant,categoryId:tenant+"a",name:"Added "+scenario,slug:"add-"+scenario.replaceAll(" ","-"),basePrice:100,sortOrder:1000+scenarios.indexOf(scenario)}});
      const remove=id=>db.product.update({where:{id},data:{deletedAt:new Date()}});
      if(scenario==="equal count"){await remove(prior[2]);await add();}
      if(scenario==="delete before" || scenario==="delete after")await remove(prior[scenario==="delete before"?3:25]);
      if(scenario==="insert")await add();
      if(scenario==="reorder")await db.product.update({where:{id:prior[56]},data:{sortOrder:-10}});
      if(scenario==="category")await db.product.update({where:{id:prior[2]},data:{categoryId:tenant+"b"}});
      if(scenario==="edit")await db.product.update({where:{id:prior[3]},data:{name:"Edited in place"}});
      if(scenario==="second session"){
        const response=await writer.request.delete(host+"/api/dashboard/products/"+prior[5]);
        assert.equal(response.status(),200,await response.text());
      }
      if(scenario==="Excel"){
        const template=await writer.request.get(host+"/api/dashboard/products/import/template");
        assert.equal(template.status(),200);
        const book=new Workbook();await book.xlsx.load(await template.body());
        for(let i=0;i<4;i++)book.getWorksheet("Products").getRow(2+i).values=["","Imported dish "+i,"DEMO a",120,"",false,false,"","","","key"+i];
        const response=await writer.request.post(host+"/api/dashboard/products/import",{multipart:{file:{name:"catalog.xlsx",mimeType:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",buffer:Buffer.from(await book.xlsx.writeBuffer())}}});
        assert.equal(response.status(),201,await response.text());
        assert.equal((await expected(tenant)).length,prior.length+4);
      }
      if(scenario==="late response"){
        let release,arrived;
        const held=new Promise(resolve=>{arrived=resolve;});
        const resume=new Promise(resolve=>{release=resolve;});
        await page.route(/view=page/,async route=>{
          const u=new URL(route.request().url());
          if(u.searchParams.get("page")!=="2" || u.searchParams.has("search"))return route.continue();
          const response=await route.fetch();arrived();await resume;
          try{await route.fulfill({response});}catch{/* The superseded browser request can already be aborted. */}
        });
        await loadMore();await held;
        await page.locator("input.search").fill("Edited in place");await count(1);
        release();await page.unrouteAll({behavior:"wait"});
        const filtered=await db.product.findMany({where:{restaurantId:tenant,name:"Edited in place"},select:{id:true}});
        assert.equal(filtered.length,1);assert.deepEqual(await ids(),filtered.map(row=>row.id));
        await page.locator("input.search").fill("");await count(20);
      }
      if(scenario==="change during resync"){
        await remove(prior[1]);await add();let changed=false;
        await page.route(/view=page/,async route=>{
          const r=await route.fetch();
          if(!changed && new URL(route.request().url()).searchParams.get("page")==="1"){changed=true;await db.product.update({where:{id:prior[6]},data:{sortOrder:-30}});}
          await route.fulfill({response:r});
        });
      }
      const afterMutation=timed ? performance.now() : 0;
      const total=(await expected(tenant)).length;
      for(let n=40;n-20<total;n+=20){await loadMore();await count(Math.min(n,total));}
      const actual=await ids(),wanted=await expected(tenant);
      const matches=JSON.stringify(actual)===JSON.stringify(wanted);
      const rendering=await page.evaluate(()=>({navigationStart:performance.timeOrigin,emptyWindow:window.scrollTestEmpty}));
      assert.equal(rendering.navigationStart,navigationStart);
      if(scenario!=="late response")assert.equal(rendering.emptyWindow,false);
      evidence.push({scenario,size,width,rendering,...(timed ? {firstMs,scrollMs:performance.now()-afterMutation} : {}),pageRequests:[...pageRequests],rows:actual.length,unique:new Set(actual).size,orderedIdsMatch:matches,missing:wanted.filter(id=>!actual.includes(id)),extra:actual.filter(id=>!wanted.includes(id))});save();
      assert.equal(matches,!(baseline&&scenario==="equal count"),scenario);
      if(scenario==="edit")assert.equal(await page.getByRole("textbox",{name:"اسم Edited in place",exact:true}).inputValue(),"Edited in place");
      if(scenario==="equal count")await page.screenshot({path:path.join(out,"equal-count-"+(baseline?"before":"after")+"-"+width+".png")});
      if(scenario==="change during resync")await page.unrouteAll({behavior:"wait"});
    }
    if(!baseline && size===100){
      const ordered=await expected(tenant);
      const subset=[ordered[3],ordered[25],ordered.at(-1)];
      await db.product.updateMany({where:{restaurantId:tenant,id:{in:subset}},data:{isAvailable:false}});
      await page.goto(url+"&review=unavailable");
      await count(subset.length);assert.deepEqual(await ids(),subset);
      evidence.push({scenario:"server review filter across full catalog",width,orderedIdsMatch:true,rows:subset.length});save();
    }
    await writer.close();await context.close();
  }
}
runMenuBrowser({webDirectory:baseline,journey}).catch(error=>{console.error(error);process.exitCode=1;});
