// Runs inside the authenticated disposable editor browser suite.
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const Excel = require("exceljs");
const { PrismaClient } = require("@prisma/client");

module.exports = async function verifyPreview({ page, api, headers, out, root }) {
  const url = new URL(process.env.UNIFIED_SAVE_TEST_DATABASE_URL);
  assert.equal(url.hostname, "127.0.0.1");
  assert.match(url.pathname, /^\/unified_save_[a-f0-9]+$/);
  const db = new PrismaClient({ datasourceUrl: url.href });
  const results = [], manual = [];
  const dir = path.join(out, "excel");
  await fs.mkdir(dir, {recursive:true});
  const columns = ["الصور","اسم الوجبة","القسم","السعر","الوصف","الأكثر طلباً","جديدنا","شو مزاجك اليوم","المكونات","تفاصيل الوجبة"];
  const description = "وصف الوجبة ومكوناتها بالتفصيل ".repeat(8);
  const photo = await fs.readFile(path.join(root,"apps/web/public/assets/public/demo-pizza-cheese.jpg"));
  const mediaType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  async function save(book,name) {
    const buffer = Buffer.from(await book.xlsx.writeBuffer());
    await fs.writeFile(path.join(dir,name+".xlsx"),buffer);
    return {name:name+".xlsx",mimeType:mediaType,buffer};
  }
  function makeManual(count, invalid=false) {
    const book = new Excel.Workbook();
    const sheet = book.addWorksheet("وجبات يدوية");
    sheet.addRow(columns);
    for (let i=0;i<count;i++) {
      const number = i+2+(count===10 && i>0 ? 1 : 0);
      sheet.getRow(number).values = ["",`Manual ${count} - ${i}`,i%2 ? "Excel second" : "One",12500,
        i===0 ? description : "", i===3 ? null : i%2 ? false : "TRUE", i===2 ? null : i%2 ? true : "FALSE", i===0 ? "true,,true" : i===1 ? "عشاق الجبنة" : "", "", ""];
    }
    if (invalid) {
      sheet.getCell("F2").value = "خطأ منطقي؟";
      sheet.getCell("D27").value = "١٢؟";
      sheet.getCell("J"+(count+1)).value = "تعريف غير معروف";
    }
    if (invalid || count===1) {
      const image = book.addImage({buffer:photo,extension:"jpeg"});
      for (let i=0;i<(invalid?9:1);i++) sheet.addImage(image,{tl:{col:i*0.02,row:1},ext:{width:32,height:32}});
    }
    return book;
  }
  const snapshot = async () => Promise.all([
    db.product.findMany({where:{restaurantId:"editor-r1"},select:{id:true,updatedAt:true},orderBy:{id:"asc"}}),
    db.ingredientLibraryItem.count(),db.mealDetailLibraryItem.count(),db.mediaAsset.count()
  ]);
  async function open(file) {
    const response = page.waitForResponse(r => r.url().endsWith("/products/import/preview"));
    await page.locator('input[type=file]').setInputFiles(file);
    const r = await response;
    assert.equal(r.status(),201);
    const preview = (await r.json()).data;
    await page.locator(".excel-preview-grid tbody tr").last().waitFor();
    return preview;
  }
  try {
    await db.category.create({data:{restaurantId:"editor-r1",name:"Excel second",slug:"excel-second"}});
    const one=await save(makeManual(1),"manual-single-image"), ten=await save(makeManual(10),"manual-true-false");
    const before=await snapshot();
    const samples = [[10,ten],[50,await save(makeManual(50,true),"manual-errors")],
      [100,await save(makeManual(100),"manual-100")],[500,await save(makeManual(500,true),"manual-500")]];
    await page.getByRole("button",{name:"استيراد من Excel",exact:true}).click();
    for(const width of [1280,390]) {
      await page.setViewportSize({width,height:900});
      for(const [count,file] of samples) {
        const t=Date.now(),data=await open(file);
        const grid=page.getByRole("region",{name:"معاينة خلايا Excel"});
        assert.equal(data.rows.length,count);
        assert.deepEqual(data.columns,columns);
        const last=count===10?12:count+1;
        await page.waitForFunction(n=>document.querySelectorAll(".excel-preview-grid tbody tr").length===n,count);
        assert.equal(data.sheet,"وجبات يدوية");
        assert.equal(await grid.locator('[data-excel-cell="E2"] bdi').first().textContent(),description);
        assert.equal(await grid.locator('[data-excel-cell="G2"] bdi').first().textContent(),"FALSE");
        assert.equal(data.rows[1].cells[5],"FALSE");
        assert.equal(data.rows[2].cells[6],"");
        assert.equal(data.rows[3].cells[5],"");
        if(count===50 || count===500) {
          assert.equal(data.summary.invalidRows,3);
          for(const address of ["A2","F2","D27","J"+last]) {
            assert(data.issues.some(x=>x.sheet==="وجبات يدوية" && x.cell===address && x.fix));
            assert.equal(await grid.locator(`[data-excel-cell="${address}"][data-invalid=true]`).count(),1);
          }
          assert.equal(data.issues.find(x=>x.cell==="D27").value,"١٢؟");
          assert.equal(await page.getByRole("button",{name:"استيراد المنتجات",exact:true}).isDisabled(),true);
          const cursor=page.locator(".excel-issue");
          assert((await cursor.innerText()).includes(data.issues[0].cell));
          await page.getByRole("button",{name:"التالي",exact:true}).click();
          assert((await cursor.innerText()).includes(data.issues[1].cell));
          await page.getByRole("button",{name:"السابق",exact:true}).click();
        } else assert.equal(data.summary.wouldImport,count);
        const dimensions=await grid.evaluate(el=>[el.scrollWidth,el.clientWidth,el.scrollHeight,el.clientHeight]);
        assert(dimensions[0]>dimensions[1]);
        if(count>=50) assert(dimensions[2]>dimensions[3]);
        if(width===390 || count===500) {
          const overflow=await page.locator(".product-import-modal").evaluate(el=>el.scrollWidth-el.clientWidth);
          assert(overflow<2,"Dialog clips the preview: "+overflow);
        }
        await grid.locator('[data-excel-cell="A2"]').scrollIntoViewIfNeeded();
        if(count===10 || count===50) await page.screenshot({path:path.join(dir,`preview-${count}-${width}.png`)});
        const finalCell=grid.locator(`[data-excel-cell="J${last}"]`);
        if (count===500) {
          const next=page.getByRole("button",{name:"التالي",exact:true});
          for(let n=1; n<data.issues.length; n++) await next.click();
          assert(await next.isDisabled());
          assert((await page.locator(".excel-issue").innerText()).includes("J"+last));
        } else await finalCell.scrollIntoViewIfNeeded();
        const visible=await finalCell.evaluate(el=>{
          const r=el.getBoundingClientRect(),v=el.closest(".excel-preview-scroll").getBoundingClientRect();
          return r.left < v.right && r.right > v.left && r.top < v.bottom && r.bottom > v.top;
        });
        assert(visible);
        if (count===500) {
          const clear=await finalCell.evaluate(el=>{
            const rect=el.getBoundingClientRect();
            const number=el.parentElement.querySelector("th").getBoundingClientRect();
            const viewport=el.closest(".excel-preview-scroll").getBoundingClientRect();
            return rect.right<=number.left+1 && rect.left>=viewport.left-1;
          });
          assert(clear,"The row number must not obscure the selected error cell");
        }
        if(count===500) await page.screenshot({path:path.join(dir,`last-row-horizontal-${width}.png`)});
        results.push({width,rows:count,columns:"A–J",lastCell:"J"+last,invalid:data.summary.invalidRows,elapsedMs:Date.now()-t,scroll:dimensions});
      }
    }
    const auth={authorization:headers.authorization,"x-restaurant-id":"editor-r1"};
    const template=await fetch(api+"/dashboard/products/import/template",{headers:auth});
    assert(template.ok);
    const advanced=new Excel.Workbook();await advanced.xlsx.load(Buffer.from(await template.arrayBuffer()));
    const products=advanced.getWorksheet("Products"),sel=advanced.getWorksheet("Selections");
    products.getRow(2).values=["","Manual advanced","One",500,"",false,false,"","","","manual-advanced"];
    sel.addRows([["manual-advanced","VALUE","editor-detail","200 غرام"],["manual-advanced","PRESENCE","editor-presence"]]);
    const good=await save(advanced,"v2-values-presence");
    assert.equal((await open(good)).summary.wouldImport,1);
    sel.getCell("D2").value="";
    sel.getCell("A3").value="unknown-key";
    products.getRow(3).values=["","No revision","One",500,"",false,false,"","","","id:missing"];
    const bad=await open(await save(advanced,"v2-selection-errors"));
    assert.equal(bad.columns.length,12);
    for(const [sheet,cell] of [["Selections","D2"],["Selections","A3"],["Products","L3"],["Products","K3"]])
      assert(bad.issues.some(x=>x.sheet===sheet && x.cell===cell));
    assert.equal(bad.issues.find(x=>x.sheet==="Selections"&&x.cell==="D2").productRow,2);
    assert.equal(bad.issues.find(x=>x.sheet==="Selections"&&x.cell==="A3").productRow,undefined);
    for (const [index,issue] of bad.issues.entries()) {
      const cursor=page.locator(".excel-issue");
      assert((await cursor.innerText()).includes(issue.sheet+" · "+issue.cell));
      if(index+1<bad.issues.length) await cursor.getByRole("button",{name:"التالي",exact:true}).click();
    }
    const lastColumn=page.locator('[data-excel-cell="L3"]');
    await lastColumn.scrollIntoViewIfNeeded();
    await page.screenshot({path:path.join(dir,"v2-column-L.png")});
    results.push({v2:true,verified:["Selections!D2","Selections!A3","Products!L3","Products!K3"]});
    assert.deepEqual(await snapshot(),before);
    manual.push({previewWrites:0,scope:"products+updatedAt, media, library definitions"});
    for(const file of [one,ten]) {
      const data=await open(file);
      const imported=page.waitForResponse(r=>r.url().endsWith("/dashboard/products/import") && r.request().method()==="POST");
      await page.getByRole("button",{name:"استيراد المنتجات",exact:true}).click();
      assert.equal((await imported).status(),201);
      await page.getByRole("dialog").waitFor({state:"hidden"});
      const saved=await db.product.findMany({where:{restaurantId:"editor-r1",name:{startsWith:"Manual "+data.rows.length+" - "}},include:{images:true}});
      assert.equal(saved.length,data.rows.length);
      for(const p of saved) {
        const i=Number(p.name.split(" - ")[1]);assert.equal(p.isPopular,i%2===0);assert.equal(p.isNew,i%2!==0);
        assert.equal(p.moodKey, i===0 ? JSON.stringify(["cheese-lovers","BBQ"]) : i===1 ? "cheese-lovers" : null);
        assert.equal(p.basePrice.toString(),"12500");assert.equal(p.description??"",i===0?description.trim():"");
      }
      if(file===one) assert.equal(saved[0].images.length,1);
      else assert.equal(new Set(saved.map(p=>p.categoryId)).size,2);
      await page.getByRole("button",{name:"استيراد من Excel",exact:true}).click();
      assert.equal((await open(file)).summary.wouldImport,0);
      manual.push({file:file.name,sections:new Set(saved.map(p=>p.categoryId)).size,dbRows:saved.length,duplicateBlocked:true,flagsVerified:true,images:saved.reduce((n,p)=>n+p.images.length,0)});
    }
    await fs.writeFile(path.join(dir,"ORDERSAWA_EXCEL_PREVIEW_BROWSER_RESULTS.json"),JSON.stringify(results,null,2));
    await fs.writeFile(path.join(dir,"ORDERSAWA_EXCEL_MANUAL_WORKBOOK_TEST_RESULTS.json"),JSON.stringify(manual,null,2));
    await page.getByRole("button",{name:"إلغاء",exact:true}).click();
  } finally { await db.$disconnect(); }
};
