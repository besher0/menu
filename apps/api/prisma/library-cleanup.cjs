/* Operator-only A2 maintenance. This CLI accepts only the explicitly identified disposable
 * PostgreSQL fixture. Rollout to a real database needs an environment-specific review. */
const { PrismaClient } = require("@prisma/client");
const fs = require("node:fs");
const crypto = require("node:crypto");
const assert = require("node:assert/strict");

const columns = { ingredients: "ingredientLibraryItem", nutrition: "mealDetailLibraryItem" };
const rowKeys = {
  ingredients: new Set(["libraryId","name","adminName","displayName","imageUrl","label","title","value"]),
  nutrition: new Set(["libraryId","adminName","displayName","label","name","title","value","amount","valueType","icon","iconUrl","imageUrl"])
};
const hash = data => crypto.createHash("sha256").update(data).digest("hex");
const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
function references(value, ids, path, hits) {
  if (Array.isArray(value)) value.forEach((child,i)=>references(child,ids,[...path,i],hits));
  else if (isObject(value)) {
    if (ids.has(value.libraryId)) hits.push({ path, id: value.libraryId });
    for (const [key,child] of Object.entries(value)) references(child,ids,[...path,key],hits);
  }
}

// Recognize only product-library rows. A matching string or an ID in configuration
// does not authorize deleting a parent object. All unclassified references block apply.
function project(value, column, ids) {
  const removed = [], local = [], unknown = [];
  function row(entry, path) {
    if (isObject(entry) && ids.has(entry.libraryId) &&
        Object.entries(entry).every(([k,v])=>rowKeys[column].has(k) && (v === null || typeof v !== "object"))) {
      removed.push({path, id:entry.libraryId});
      return [];
    }
    if (isObject(entry) && Object.hasOwn(entry,"libraryId")) unknown.push({path, id:entry.libraryId});
    else if (entry !== null) local.push(path);
    return [entry];
  }
  function list(input,path) {
    if (Array.isArray(input)) return input.flatMap((entry,i)=>row(entry,[...path,i]));
    if (!isObject(input)) { if (input != null) local.push(path); return input; }
    for (const key of ["items","data","values"]) {
      if (Array.isArray(input[key])) return {...input,[key]:list(input[key],[...path,key])};
    }
    const kept = row(input,path);
    return kept.length ? input : [];
  }
  let after;
  if (column === "nutrition" && isObject(value)) {
    after={...value};
    for (const key of ["details","items"]) if (Object.hasOwn(value,key)) after[key]=list(value[key],[key]);
    if (Object.keys(value).some(k=>!["details","items"].includes(k))) local.push([]);
  } else after=list(value,[]);
  return {after,removed,local,unknown};
}

async function identity(tx) {
  const [row] = await tx.$queryRaw`SELECT current_database() AS db, current_setting('data_directory') AS directory,
    (SELECT system_identifier::text FROM pg_control_system()) AS cluster`;
  return row;
}
async function definitions(tx,filter) {
  const result = {};
  for (const [key,model] of Object.entries(columns)) {
    result[key]=await tx[model].findMany({where:filter ? {id:{in:filter[key]}} : {marketId:null},orderBy:{id:"asc"}});
  }
  return JSON.parse(JSON.stringify(result));
}
async function inventory(tx, defs) {
  const products=await tx.product.findMany({select:{id:true,restaurantId:true,editVersion:true,ingredients:true,nutrition:true,configurationTree:true},orderBy:{id:"asc"}});
  const ids=Object.fromEntries(Object.keys(columns).map(k=>[k,new Set(defs[k].map(d=>d.id))]));
  const all=new Set([...ids.ingredients,...ids.nutrition]);
  const affected=[], blockers=[], localProducts=[], unclassifiedLinks=[];
  for(const product of products) {
    const fields={}, unresolved=[];
    let local=false;
    for(const key of Object.keys(columns)) {
      const input=product[key];
      const {after,removed,local:independent,unknown}=project(input,key,ids[key]);
      for (const row of unknown) unclassifiedLinks.push({productId:product.id,column:key,...row});
      if(independent.length) local=true;
      references(after,all,[key],unresolved);
      if(removed.length) fields[key]={before:input,after,links:removed};
    }
    references(product.configurationTree,all,["configurationTree"],unresolved);
    if(unresolved.length) blockers.push({productId:product.id,references:unresolved});
    if(local) localProducts.push(product.id);
    if(Object.keys(fields).length) affected.push({id:product.id,restaurantId:product.restaurantId,editVersion:product.editVersion,fields});
  }
  return {scanned:products.length,localProducts,unclassifiedLinks,affected,blockers};
}

async function run(client,action,file,digest) {
  if(action==="plan") {
    const manifest=await client.$transaction(async tx=>{
      const defs=await definitions(tx);
      return {format:2,scope:"legacy-unassigned",database:await identity(tx),definitions:defs,...await inventory(tx,defs)};
    },{isolationLevel:"RepeatableRead",timeout:120000});
    const bytes=JSON.stringify(manifest,null,2)+"\n";
    fs.writeFileSync(file,bytes,{flag:"wx",mode:0o600});
    return {digest:hash(bytes),products:manifest.affected.length,blockers:manifest.blockers.length};
  }
  const bytes=fs.readFileSync(file);
  assert.equal(hash(bytes),digest,"Manifest digest mismatch");
  const plan=JSON.parse(bytes);
  assert.equal(plan.format,2,"Generate a new plan for the market-aware schema");
  assert.equal(plan.scope,"legacy-unassigned");
  for (const key of Object.keys(columns)) {
    assert.ok(plan.definitions[key].every(def => def.marketId === null),"Market definitions cannot be cleanup targets");
  }
  assert.equal(plan.blockers.length,0,"Unclassified references need review");
  const keys=Object.keys(columns);
  const filter=Object.fromEntries(keys.map(k=>[k,plan.definitions[k].map(d=>d.id)]));
  return client.$transaction(async tx=>{
    await tx.$executeRaw`LOCK TABLE "Product","IngredientLibraryItem","MealDetailLibraryItem" IN SHARE ROW EXCLUSIVE MODE`;
    assert.deepEqual(await identity(tx),plan.database,"Different database");
    const defs=await definitions(tx,filter);
    for (const key of keys) assert.ok(defs[key].every(def=>def.marketId === null),"A target has since been assigned to a market");
    const current=await inventory(tx,plan.definitions);
    assert.equal(current.blockers.length,0,"Unexpected reference");
    const absent=keys.every(k=>defs[k].length===0) && !current.affected.length;
    async function checkAfter() {
      for(const p of plan.affected) {
        const now=await tx.product.findUniqueOrThrow({where:{id:p.id}});
        assert.equal(now.restaurantId,p.restaurantId);
        for(const [key,field] of Object.entries(p.fields)) assert.deepEqual(now[key],field.after);
      }
    }
    if(action==="verify" || (action==="apply" && absent)) {
      assert.ok(absent,"Targets or references remain"); await checkAfter(); return "clean";
    }
    if(action==="apply") {
      assert.deepEqual(defs,plan.definitions,"Definitions changed");
      assert.deepEqual(current.affected,plan.affected,"Product data or links changed");
    } else {
      assert.equal(action,"restore");
      if(!absent) {
        assert.deepEqual(defs,plan.definitions);
        // A second restore is a no-op only if the original links and values still match.
        const content=p=>({id:p.id,restaurantId:p.restaurantId,fields:p.fields});
        assert.deepEqual(current.affected.map(content),plan.affected.map(content));
        return "restored";
      }
      await checkAfter();
      for(const k of keys) if(plan.definitions[k].length)
        await tx[columns[k]].createMany({data:plan.definitions[k]});
    }
    for(const p of plan.affected) {
      const data={editVersion:{increment:1}};
      for(const [k,f] of Object.entries(p.fields)) data[k]=action==="apply"?f.after:f.before;
      await tx.product.update({where:{id:p.id,restaurantId:p.restaurantId,editVersion:p.editVersion+(action==="restore"?1:0)},data});
    }
    if(action==="apply") {
      for(const k of keys) await tx[columns[k]].deleteMany({where:{marketId:null,id:{in:filter[k]}}});
      const final=await inventory(tx,plan.definitions);
      assert.ok(!final.affected.length && !final.blockers.length);
      await checkAfter();
    }
    return action==="apply"?"clean":"restored";
  },{timeout:120000});
}

async function main() {
  const [action,file,digest]=process.argv.slice(2);
  assert.ok(["plan","apply","verify","restore"].includes(action) && file,"Expected action and manifest path");
  const url=new URL(process.env.UNIFIED_SAVE_TEST_DATABASE_URL);
  assert.ok(url.hostname==="127.0.0.1" && /^\/unified_save_[a-f0-9]+$/.test(url.pathname) && url.port===process.env.UNIFIED_SAVE_TEST_PORT,"Disposable loopback fixture required");
  const db=new PrismaClient({datasourceUrl:url.href});
  try {
    const {directory}=await identity(db);
    assert.equal(require("node:path").resolve(directory),require("node:path").resolve(process.env.UNIFIED_SAVE_TEST_DATA_DIRECTORY),"Wrong data directory");
    console.log(JSON.stringify(await run(db,action,file,digest)));
  } finally {await db.$disconnect();}
}
if(require.main===module) main().catch(err=>{console.error(err.message);process.exitCode=1;});
