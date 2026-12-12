// Run from the disposable editor fixture, after compiling the API.
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { historicalService } = require("./i1-historical-service.cjs");
const { PrismaClient } = require("@prisma/client");
const { FeatureFlagsService } = require("../dist/modules/feature-flags/feature-flags.service");
const { PublicMenuService } = require("../dist/modules/public-menu/public-menu.service");
const revisions = {baseline:"350459718b69b9aa12dd445c4394c860be0be31f", A4:"5e2133dc708a5bf8afd44e84d3f02524f25a1e32", B4:"b652bc6ea5257dbcb1275d161a214b7548b36ada"};

async function main() {
  const url = new URL(process.env.UNIFIED_SAVE_TEST_DATABASE_URL);
  assert.equal(url.hostname,"127.0.0.1");
  assert.equal(url.port,process.env.UNIFIED_SAVE_TEST_PORT);
  assert.match(url.pathname,/^\/unified_save_[a-f0-9]+$/);
  const db=new PrismaClient({datasourceUrl:url.href,log:[{emit:"event",level:"query"}]});
  let queries=0,sqlMs=0;
  db.$on("query",e=>{queries++;sqlMs+=e.duration;});
  const args=[db,new FeatureFlagsService(db),{get:()=>undefined}];
  const services = Object.fromEntries(Object.entries(revisions).map(([name,sha])=>[name,new (historicalService(sha,"public-menu/public-menu.service","PublicMenuService"))(...args)]));
  services.I1=new PublicMenuService(...args);
  const metrics = new PrismaClient({datasourceUrl:url.href});
  await metrics.$executeRawUnsafe("CREATE EXTENSION IF NOT EXISTS pg_stat_statements");
  const stats = () => metrics.$queryRawUnsafe("SELECT coalesce(sum(rows),0)::float8 AS rows,coalesce(sum(total_exec_time),0)::float8 AS ms FROM pg_stat_statements WHERE dbid=(SELECT oid FROM pg_database WHERE datname=current_database()) AND query NOT LIKE '%pg_stat_statements%'");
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
    const { remainingProducts } = require("../../../scripts/perf-catalog.cjs");
    assert.equal(await db.product.count({where:{restaurantId:tenant}}),500);
    await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
    const base="http://127.0.0.1:"+server.address().port;
    for(const n of [50,100,500]){
      remainingProducts(n, 0);
      await db.product.updateMany({where:{restaurantId:tenant,slug:{gte:String(n).padStart(3,"0")}},data:{isActive:false}});
      await db.product.updateMany({where:{restaurantId:tenant,slug:{lt:String(n).padStart(3,"0")}},data:{isActive:true}});
      const modes=Object.keys(services);
      const samples=Object.fromEntries(modes.map(mode=>[mode,[]]));
      for(let i=0;i<21;i++){
        for(const mode of [...modes.slice(i%4),...modes.slice(0,i%4)]){
          const [before]=await stats();
          sqlMs=queries=0;
          const cpu=process.cpuUsage(),start=performance.now();
          const response=await fetch(base+"/"+mode);
          const raw=await response.text();
          const elapsed=performance.now()-start,used=process.cpuUsage(cpu);
          const [after]=await stats();
          assert.equal(response.status,200,raw.slice(0,200));
          const rows=JSON.parse(raw);
          assert.equal(rows.length,n);
          assert.equal(rows.find(p=>p.slug==="000").ingredients[0].name,["baseline","B4"].includes(mode)?"Old":"Updated");
          if(i) samples[mode].push({queries,sqlMs,elapsed,postgresMs:after.ms-before.ms,dbRows:after.rows-before.rows,rss:process.memoryUsage().rss,bytes:Buffer.byteLength(raw),cpuMs:(used.user+used.system)/1000});
        }
      }
      for(const [mode,rows] of Object.entries(samples)){
        const counts=rows.map(r=>r.queries).sort((a,b)=>a-b);
        const elapsed=rows.map(r=>r.elapsed).sort((a,b)=>a-b);
        const mean=k=>rows.reduce((v,r)=>v+r[k],0)/rows.length;
        result.push({products:n,mode,samples:rows.length,queries:counts[Math.floor(counts.length/2)],queryRange:[counts[0],counts.at(-1)],meanPrismaMs:mean("sqlMs"),meanPostgresMs:mean("postgresMs"),meanDatabaseRows:mean("dbRows"),meanProcessRssBytes:mean("rss"),httpP50Ms:elapsed[9],
          httpP95Ms:elapsed[18],bytes:rows[0].bytes,meanProcessCpuMs:mean("cpuMs")});
      }
    }
    const deltas=[50,100,500].map(n=>{const arm=name=>result.find(r=>r.products===n && r.mode===name);return arm("I1").queries-arm("B4").queries;});
    assert.deepEqual(deltas,[2,2,2]);
    fs.writeFileSync(path.join(path.dirname(process.env.UNIFIED_SAVE_TEST_DATA_DIRECTORY),"full-library-performance.json"),JSON.stringify({
      revisions,scope:"Same local HTTP handler calls full PublicMenuService.products; three historical public menu services loaded from Git, I1 service from build, shared local dependencies, schema, data and client. Warm, rotating, sequential requests. Process CPU includes HTTP client. Both restaurant rows include the new marketId column.",result},null,2));
  } finally {server.closeAllConnections();if(server.listening) await new Promise(r=>server.close(r));await metrics.$disconnect();await db.$disconnect();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});