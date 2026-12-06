import { BadRequestException } from "@nestjs/common";
import sharp from "sharp";
import { cellIssue, CellIssue, cellText, loadImportWorkbook, mapWorksheetImages, normalizeHeader,
  PRODUCT_IMPORT_LIMITS as limits, ProductImportParsedImage, workbookImageDigest } from "../products/import/product-import-parser";
import { ProductLibraryService } from "./product-library.service";

export const ingredientColumns = ["صورة المكون", "اسم الإدارة", "الاسم الظاهر للزبون"];
export type IngredientRow = {
  rowNumber: number; cells: string[]; key: string; image?: ProductImportParsedImage;
  digest: string; thumbnail?: string; issues: CellIssue[]; duplicate: boolean;
};

export async function readIngredientWorkbook(bytes: Buffer, library: ProductLibraryService, thumbnails: boolean) {
  const book = await loadImportWorkbook(bytes).catch(error => { throw new BadRequestException(error.message); });
  const sheets = book.worksheets.filter(sheet => sheet.state === "visible" || !sheet.state);
  const matches = sheets.filter(sheet => ingredientColumns.every((name, i) =>
    normalizeHeader(cellText(sheet.getRow(1).getCell(i + 1))) === name));
  const sheet = matches.length === 1 ? matches[0] : sheets.length === 1 ? sheets[0] : undefined;
  if (!sheet) throw new BadRequestException("تعذّر تحديد ورقة المكونات.");
  const issues: CellIssue[] = [];
  ingredientColumns.forEach((name, i) => {
    const value = cellText(sheet.getRow(1).getCell(i + 1));
    if (normalizeHeader(value) !== name) issues.push(cellIssue(sheet.name, 1, String.fromCharCode(65+i), value, "عنوان العمود غير صحيح.", name));
  });
  if (sheet.getImages().length > limits.maxTotalImages) throw new BadRequestException("عدد الصور يتجاوز الحد المسموح.");
  const pictures = mapWorksheetImages(book, sheet);
  const numbers = new Set(pictures.keys());
  sheet.eachRow(row => {
    let used = false;
    row.eachCell(cell => {
      if (!cellText(cell) && !cell.formula) return;
      used = true;
      if (Number(cell.col) > 3) issues.push(cellIssue(sheet.name, row.number, cell.address.replace(/\d+$/, ""), cell.text, "قيمة خارج الأعمدة الثلاثة.", "صحّح موضع الخلية."));
    });
    if (used && row.number > 1) numbers.add(row.number);
  });
  for (const drawing of sheet.getImages()) {
    const {nativeCol, nativeRow} = drawing.range.tl;
    if (nativeCol === 0 && nativeRow >= 1 && !book.getImage(Number(drawing.imageId))?.buffer) {
      issues.push(cellIssue(sheet.name, nativeRow + 1, "A", "صورة", "تعذّرت قراءة الصورة المضمّنة.", "أعد إدراج الصورة في Excel."));
      numbers.add(nativeRow + 1);
    } else if (nativeCol !== 0 || nativeRow < 1) {
      const row = nativeRow + 1;
      issues.push(cellIssue(sheet.name, row, sheet.getColumn(nativeCol+1).letter, "صورة", "الصورة خارج خلية المكوّن.", "ضع الصورة في العمود A في صف المكوّن."));
      if (row > 1) numbers.add(row);
    }
  }
  if (numbers.size > limits.maxRows) throw new BadRequestException("عدد الصفوف يتجاوز الحد المسموح.");
  const rows: IngredientRow[] = [];
  const groups = new Map<string, IngredientRow[]>();
  for (const number of [...numbers].sort((a,b) => a-b)) {
    const line = sheet.getRow(number);
    const cells = ingredientColumns.map((_, i) => cellText(line.getCell(i+1)));
    const images = pictures.get(number) ?? [];
    const key = library.normalizeAdminName(cells[1]);
    const row: IngredientRow = {rowNumber:number, cells, key, digest:workbookImageDigest(images), issues:[], duplicate:false};
    const problem = (column:string, value:string, reason:string) => row.issues.push(cellIssue(sheet.name, number, column, value, reason, "صحّح الخلية في Excel."));
    if (cells[0]) problem("A",cells[0],"تتطلب خلية الصورة صورة مضمّنة أو خلية فارغة.");
    try { library.adminName(cells[1]); } catch (e) { problem("B",cells[1],(e as Error).message); }
    if (!cells[2]) problem("C",cells[2],"الاسم الظاهر للزبون مطلوب.");
    if (images.length > 1) problem("A", String(images.length), "توجد عدة صور في الصف نفسه.");
    else if (images.length) {
      const image = images[0];
      try {
        if (image.size > limits.maxImageBytes) throw Error();
        const raster = sharp(image.buffer, { failOn:"warning" });
        const { format } = await raster.metadata();
        if (!["jpeg","png","webp","gif"].includes(format ?? "") || "image/"+format !== image.mimeType) throw Error();
        const thumb = await raster.resize({width:72,height:72,fit:"inside",withoutEnlargement:true}).png().toBuffer();
        row.image = image;
        if (thumbnails) row.thumbnail = "data:image/png;base64," + thumb.toString("base64");
      } catch { problem("A", image.extension+" · "+image.size+" B","الصورة تالفة أو تتجاوز الحجم المدعوم أو نوعها غير مطابق."); }
    }
    rows.push(row);
    if (key) groups.set(key,[...(groups.get(key) ?? []),row]);
  }
  for (const group of groups.values()) {
    const [first] = group;
    const conflict = group.some(r => r.cells[2] !== first.cells[2] || r.digest !== first.digest);
    for (const row of group) {
      if (conflict) row.issues.push(cellIssue(sheet.name,row.rowNumber,"B",row.cells[1],"اسم إداري مكرر ببيانات متعارضة في الصفوف "+group.map(r=>r.rowNumber).join("، ")+".","وحّد البيانات أو غيّر الاسم الإداري."));
      else row.duplicate = row !== first;
    }
  }
  return {sheet:sheet.name, rows, issues:issues.concat(rows.flatMap(r => r.issues))};
}
