import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { ingredientColumns, readIngredientWorkbook } from "./ingredient-workbook";
import { ProductLibraryService } from "./product-library.service";
import type { PrismaService } from "../prisma/prisma.service";

const library = new ProductLibraryService({} as PrismaService);

async function sheet(rows: string[][]) {
  const workbook = new ExcelJS.Workbook();
  const tab = workbook.addWorksheet("المنيو");
  tab.addRow(["\n" + ingredientColumns[0], ...ingredientColumns.slice(1)]);
  rows.forEach(row => tab.addRow(row));
  tab.getCell("J60").numFmt = "0.00";
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

describe("central ingredient import", () => {
  it("uses the administrative name for identity and ignores formatting outside the table", async () => {
    const file = await sheet([["", "باستا Penne", "باستا"], ["", "باستا spaghetti", "باستا"], ["", "باستا penne", "باستا"]]);
    const result = await readIngredientWorkbook(file, library, true);
    expect(result.issues).toEqual([]);
    expect(result.rows.map(row => [row.rowNumber, row.duplicate])).toEqual([[2,false],[3,false],[4,true]]);
  });

  it("identifies each conflicting row and the missing required cell", async () => {
    const file = await sheet([["", "قهوة", "قهوة صغيرة"], ["", "قهوة", "قهوة كبيرة"], ["", "", "باستا"]]);
    const result = await readIngredientWorkbook(file, library, true);
    expect(result.issues.map(issue => issue.cell).sort()).toEqual(["B2","B3","B4"]);
  });
});
