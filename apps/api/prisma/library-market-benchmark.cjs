// Run from the disposable editor fixture, after compiling the API.
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const { execFileSync } = require("node:child_process");
const ts = require("typescript");
const { PrismaClient } = require("@prisma/client");
const { FeatureFlagsService } = require("../dist/modules/feature-flags/feature-flags.service");
const { PublicMenuService } = require("../dist/modules/public-menu/public-menu.service");
const baseline = "f79e09e233db9bf67bf9ebf431bd92081f00c658";

function baselineService() {
  const root = path.resolve(__dirname,"../../..");
  const source = execFileSync("git",["-c","safe.directory="+root.replaceAll("\\","/"),"-C",root,"show",
    baseline+":apps/api/src/modules/public-menu/public-menu.service.ts"],{encoding:"utf8"});
  const js = ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,
    experimentalDecorators:true,emitDecoratorMetadata:true}}).outputText;
  const filename = require.resolve("../dist/modules/public-menu/public-menu.service");
  const prior = new Module(filename,module);
  prior.filename=filename;
  prior.paths=Module._nodeModulePaths(path.dirname(filename));
  prior._compile(js,filename);
  return prior.exports.PublicMenuService;
}

async function main() {
  const url = new URL(process.env.UNIFIED_SAVE_TEST_DATABASE_URL);
  assert.equal(url.hostname,"127.0.0.1");
  assert.equal(url.port,process.env.UNIFIED_SAVE_TEST_PORT);
  assert.match(url.pathname,/^\/unified_save_[a-f0-9]+$/);
  const db=new PrismaClient({datasourceUrl:url.href,log:[{emit:"event",level:"query"}]});
  let queries=0,sqlMs=0;
  db.$on("query",e=>{queries++;sqlMs+=e.duration;});
  const args=[db,new FeatureFlagsService(db),{get:()=>undefined}];
  const services={before:new (baselineService())(...args),after:new PublicMenuService(...args)};
  const tenant="bench-alfa";
  const server=http.createServer(async(req,res)=>{
    try {const service=services[req.url.slice(1)];
      res.end(JSON.stringify(await service.products(tenant)));}
    catch(e){res.statusCode=500;res.end(String(e));}
  });
  const result=[];
  try {
    const [pg]=await db.$queryRaw`SHOW data_directory`;
    assert.equal(path.resolve(pg.data_directory).toLowerCase(),path.resolve(process.env.UNIFIED_SAVE_TEST_DATA_DIRECTORY).toLowerCase());
    assert.equal(await db.product.count({where:{restaurantId:tenant}}),500);
    await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
    const base="http://127.0.0.1:"+server.address().port;
    for(const n of [20,100,500]){
      await db.product.updateMany({where:{restaurantId:tenant,slug:{gte:String(n).padStart(3,"0")}},data:{isActive:false}});
      await db.product.updateMany({where:{restaurantId:tenant,slug:{lt:String(n).padStart(3,"0")}},data:{isActive:true}});
      const samples={before:[],after:[]};
      for(let i=0;i<21;i++){
        for(const mode of (i%2?["after","before"]:["before","after"])){
          sqlMs=queries=0;
          const cpu=process.cpuUsage(),start=performance.now();
          const response=await fetch(base+"/"+mode);
          const raw=await response.text();
          const elapsed=performance.now()-start,used=process.cpuUsage(cpu);
          assert.equal(response.status,200,raw.slice(0,200));
          const rows=JSON.parse(raw);
          assert.equal(rows.length,n);
          assert.equal(rows.find(p=>p.slug==="000").ingredients[0].name,mode==="before"?"Old":"Updated");
          if(i) samples[mode].push({queries,sqlMs,elapsed,bytes:Buffer.byteLength(raw),cpuMs:(used.user+used.system)/1000});
        }
      }
      for(const [mode,rows] of Object.entries(samples)){
        const counts=[...new Set(rows.map(r=>r.queries))];assert.equal(counts.length,1);
        const elapsed=rows.map(r=>r.elapsed).sort((a,b)=>a-b);
        const mean=k=>rows.reduce((v,r)=>v+r[k],0)/rows.length;
        result.push({products:n,mode,samples:rows.length,queries:counts[0],meanSqlMs:mean("sqlMs"),httpP50Ms:elapsed[9],
          httpP95Ms:elapsed[18],bytes:rows[0].bytes,meanProcessCpuMs:mean("cpuMs")});
      }
    }
    const deltas=[20,100,500].map(n=>{const [before,after]=result.filter(r=>r.products===n);return after.queries-before.queries;});
    assert.deepEqual(deltas,[2,2,2]);
    fs.writeFileSync(path.join(path.dirname(process.env.UNIFIED_SAVE_TEST_DATA_DIRECTORY),"full-library-performance.json"),JSON.stringify({
      baseline,scope:"Same local HTTP handler calls full PublicMenuService.products; A3.1 service loaded from Git and A4 service from build, shared local dependencies, schema, data and client. Warm, alternating, sequential requests. Process CPU includes HTTP client. Both restaurant rows include the new marketId column.",result},null,2));
  } finally {server.closeAllConnections();if(server.listening) await new Promise(r=>server.close(r));await db.$disconnect();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});