// Compare the historical service implementations over identical isolated fixtures.
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),http=require("node:http");
const {PrismaClient}=require("@prisma/client");
const {historicalService}=require("./i1-historical-service.cjs");
const {FeatureFlagsService}=require("../dist/modules/feature-flags/feature-flags.service");
const {ProductLibraryService}=require("../dist/modules/media/product-library.service");
const {ProductsService}=require("../dist/modules/products/products.service");
const {PublicMenuService}=require("../dist/modules/public-menu/public-menu.service");
const output=path.dirname(process.env.UNIFIED_SAVE_TEST_DATA_DIRECTORY);
const versions={baseline:"350459718b69b9aa12dd445c4394c860be0be31f",A4:"5e2133dc708a5bf8afd44e84d3f02524f25a1e32",B4:"b652bc6ea5257dbcb1275d161a214b7548b36ada",I1:null};
async function main(){
 const uri=process.env.UNIFIED_SAVE_TEST_DATABASE_URL;
 assert.match(uri,/@127\.0\.0\.1:\d+\/unified_save_[a-f0-9]+$/);
 const db=new PrismaClient({datasourceUrl:uri,log:[{emit:"event",level:"query"}]});
 const metrics=new PrismaClient({datasourceUrl:uri});
 const [dir]=await db.$queryRaw`SHOW data_directory`;
 assert.equal(path.resolve(dir.data_directory).toLowerCase(),path.resolve(process.env.UNIFIED_SAVE_TEST_DATA_DIRECTORY).toLowerCase());
 let count=0;db.$on("query",()=>count++);
 const results=[],quoteHashes=new Set();
 const flags=new FeatureFlagsService(db),config={get:()=>undefined};
 const arms=Object.fromEntries(Object.entries(versions).map(([name,sha])=>{
   const P=sha?historicalService(sha,"products/products.service","ProductsService"):ProductsService;
   const M=sha?historicalService(sha,"public-menu/public-menu.service","PublicMenuService"):PublicMenuService;
   return [name,{products:new P(db,flags,new ProductLibraryService(db),config),menu:new M(db,flags,config)}];
 }));
 const stats=async()=>{const [r]=await metrics.$queryRawUnsafe("SELECT coalesce(sum(rows),0)::float8 AS rows,coalesce(sum(total_exec_time),0)::float8 AS ms FROM pg_stat_statements WHERE dbid=(SELECT oid FROM pg_database WHERE datname=current_database()) AND query NOT LIKE '%pg_stat_statements%'");return r};
 const express=require("express"),app=express();let operation;
 app.get("/",async(req,res)=>{try{res.set("Cache-Control","no-cache");res.json(await operation());}catch(e){res.status(500).send(JSON.stringify(e.getResponse?.()??String(e)))}});
 const server=http.createServer(app);await new Promise(r=>server.listen(0,"127.0.0.1",r));const host="http://127.0.0.1:"+server.address().port;
 try{
  await metrics.$executeRawUnsafe("CREATE EXTENSION IF NOT EXISTS pg_stat_statements");
  for(const n of [10,20,100,500]){
    const tenant="i1ops"+n, categoryId=tenant+"-category",id=tenant+"-000";
    await db.restaurant.create({data:{id:tenant,slug:tenant,name:"Demo "+n,currency:"SYP",marketId:"market-a"}});
    await db.category.create({data:{id:categoryId,restaurantId:tenant,slug:"demo",name:"Demo"}});
    await db.restaurantSubscription.create({data:{restaurantId:tenant,planId:"editor-plan",status:"ACTIVE",startsAt:new Date()}});
    await db.product.createMany({data:Array.from({length:n},(_,i)=>({id:tenant+"-"+String(i).padStart(3,"0"),slug:String(i).padStart(3,"0"),restaurantId:tenant,categoryId,name:"Demo "+i,currency:"SYP",basePrice:100,sortOrder:i,ingredients:[{libraryId:"editor-ingredient",name:"Old"}],nutrition:{details:[{libraryId:"editor-detail",label:"Weight",value:i%2?"200 g":"350 g"}]}}))});
    const group={type:"SIZE",id:"sizes",label:"Sizes",sizes:[{id:"s",label:"Small",price:"100"}],children:[{type:"OPTIONS",id:"extras",label:"Extras",min:0,max:1,includedQuantity:0,options:[{id:"a",label:"Extra",price:"20",maxQuantity:1}]}]};
    await db.product.update({where:{id},data:{basePrice:null,configurationVersion:1,configurationTree:{schemaVersion:2,productId:id,basePrice:null,revision:1,groups:[group]}}});
    const selection={schemaVersion:2,productId:id,configurationRevision:1,groups:[{type:"SIZE",groupId:"sizes",sizeChoiceId:"s",children:[{type:"OPTIONS",groupId:"extras",instances:[{optionId:"a",instanceId:"1"}]}]}]};
    for(const action of (n===10?["reorder"]:["firstPage","snapshot200","snapshot304","reorder","quote"])){
     const rows={};
     for(let iteration=0;iteration<7;iteration++){
      const modes=Object.keys(arms);const ordered=modes.slice(iteration%4).concat(modes.slice(0,iteration%4));
      for(const name of ordered){
       const {products,menu}=arms[name],compact=["B4","I1"].includes(name);
       let validator;
       if(action==="firstPage")operation=()=>products.list(tenant,compact?{view:"page",limit:20,page:1,sort:"sortOrder"}:{sort:"sortOrder"});
       if(action.startsWith("snapshot"))operation=()=>menu.menu(tenant,undefined,false);
       if(action==="snapshot304"){const prior=await fetch(host);assert.equal(prior.status,200);await prior.arrayBuffer();validator=prior.headers.get("etag");assert(validator);}
       if(action==="quote")operation=()=>menu.productQuote(tenant,id,{selection});
       if(action==="reorder"){
        const current=await metrics.product.findMany({where:{restaurantId:tenant},select:{id:true,sortOrder:true,editVersion:true},orderBy:{sortOrder:"asc"}});
        const items=current.map((p,i)=>({id:p.id,sortOrder:n-1-i,expectedSortOrder:p.sortOrder,expectedEditVersion:p.editVersion}));
        operation=()=>products.reorder(tenant,items,compact?{response:"ack",categoryId}:{});
       }
       const [startStats,startCpu]=[await stats(),process.cpuUsage()];count=0;const start=performance.now();
       const response=await fetch(host,validator?{headers:{"if-none-match":validator,"cache-control":"max-age=0"}}:{});
       const body=await response.text(),ms=performance.now()-start,used=process.cpuUsage(startCpu),calls=count,end=await stats();
       assert.equal(response.status,validator?304:200,action+"/"+name+": "+body.slice(0,300));
       if(action==="quote"){const quote=JSON.parse(body);assert(quote.snapshot?.createdAt);delete quote.snapshot.createdAt;quoteHashes.add(JSON.stringify(quote));}
       (rows[name]??=[]);if(iteration)rows[name].push({ms,calls,postgresMs:end.ms-startStats.ms,rows:end.rows-startStats.rows,bytes:Buffer.byteLength(body),cpuMs:(used.user+used.system)/1000,rss:process.memoryUsage().rss});
      }
     }
     if(action==="quote"){assert.equal(quoteHashes.size,1,"historical quote parity");quoteHashes.clear();}
     for(const [arm,samples] of Object.entries(rows)){
      const latencies=samples.map(s=>s.ms).sort((a,b)=>a-b),avg=k=>samples.reduce((a,s)=>a+s[k],0)/samples.length;
      results.push({action,n,arm,samples:samples.length,p50Ms:latencies[2],p95Ms:latencies[5],queries:avg("calls"),dbMs:avg("postgresMs"),dbRows:avg("rows"),bytes:avg("bytes"),cpuMs:avg("cpuMs"),rssBytes:avg("rss")});
     }
     fs.writeFileSync(path.join(output,"operations.json"),JSON.stringify(results,null,2));
    }
  }

 }finally{server.closeAllConnections();server.close();await db.$disconnect();await metrics.$disconnect();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
