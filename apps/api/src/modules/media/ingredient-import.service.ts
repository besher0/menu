import { BadRequestException, ConflictException, Inject, Injectable, ServiceUnavailableException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { IngredientRow, ingredientColumns, readIngredientWorkbook } from "./ingredient-workbook";
import { ProductLibraryService } from "./product-library.service";
import { MediaStorageService, StoredUpload } from "./media-storage.service";

@Injectable()
export class IngredientImportService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ProductLibraryService) private readonly library: ProductLibraryService,
    @Inject(MediaStorageService) private readonly storage: MediaStorageService) {}

  private async market(expected: string) {
    const id = process.env.ORDERSAWA_LIBRARY_MARKET_ID?.trim();
    if (!id || !await this.prisma.market.findUnique({where:{id}, select:{id:true}}))
      throw new ServiceUnavailableException("المكتبة غير مهيأة.");
    if (expected !== id) throw new ConflictException("تغيّر سياق المكتبة. أعد فتح الصفحة.");
    return id;
  }

  private status(row: IngredientRow, existing?: {isActive:boolean;displayName:string;imageUrl:string|null}) {
    if (row.issues.length) return "INVALID";
    if (row.duplicate) return "DUPLICATE";
    if (!existing) return "CREATE";
    if (!existing.isActive) return "ARCHIVED";
    // Existing files without a recorded fingerprint cannot be confirmed identical.
    const fingerprint = existing.imageUrl?.match(/-sha256-([a-f0-9]{64})(?:\.[a-z0-9]+)?$/i)?.[1];
    if (existing.displayName !== row.cells[2] || (existing.imageUrl ? fingerprint !== row.digest : Boolean(row.digest))) return "DIFFERENT";
    return "EXISTS";
  }

  async preview(buffer: Buffer, expectedMarket: string) {
    const id = await this.market(expectedMarket);
    const parsed = await readIngredientWorkbook(buffer,this.library,true);
    const existing = await this.prisma.ingredientLibraryItem.findMany({where:{marketId:id, adminNameNormalized:{in:parsed.rows.map(r=>r.key)}},
      select:{adminNameNormalized:true,displayName:true,imageUrl:true,isActive:true}});
    const byName = new Map(existing.map(item=>[item.adminNameNormalized,item]));
    const invalid = new Set(parsed.issues.map(issue=>issue.row));
    const rows = parsed.rows.map(row => ({rowNumber:row.rowNumber,cells:row.cells,thumbnail:row.thumbnail,
      imagesCount:row.image ? 1 : 0,action:invalid.has(row.rowNumber) ? "INVALID" : this.status(row,byName.get(row.key))}));
    const wouldImport = rows.filter(r=>r.action==="CREATE").length;
    const invalidRows = rows.filter(r=>r.action==="INVALID").length;
    return {sheet:parsed.sheet, columns:ingredientColumns, rows, issues:parsed.issues,
      globalErrors:parsed.issues.filter(i=>i.row===1).map(i=>i.message),
      summary:{totalRows:rows.length, validRows:rows.length-invalidRows,invalidRows,wouldImport,
        skipped:rows.length-wouldImport-invalidRows,imagesCount:rows.filter(r=>r.imagesCount).length}};
  }

  async commit(buffer: Buffer, expectedMarket: string) {
    const marketId = await this.market(expectedMarket);
    const parsed = await readIngredientWorkbook(buffer,this.library,false);
    if (parsed.issues.length || !parsed.rows.length) throw new BadRequestException("صحّح أخطاء الملف قبل الاستيراد.");
    const candidates = parsed.rows.filter(row=>!row.duplicate);
    const existing = await this.prisma.ingredientLibraryItem.findMany({where:{marketId,adminNameNormalized:{in:candidates.map(r=>r.key)}},select:{adminNameNormalized:true}});
    const taken = new Set(existing.map(row=>row.adminNameNormalized));
    const pending = candidates.filter(row=>!taken.has(row.key)).sort((a,b)=>a.key < b.key ? -1 : 1);
    const uploads: StoredUpload[] = [];
    let importedCount = 0;
    if (pending.length) {
      try {
        importedCount = await this.prisma.$transaction(async tx => {
          let count = 0;
          for (const row of pending) {
            // Reserve the unique market/name before touching storage, also for concurrent imports.
            const reserve = await tx.ingredientLibraryItem.createMany({data:[{marketId, adminName:row.cells[1],
              adminNameNormalized:row.key,displayName:row.cells[2]}],skipDuplicates:true});
            if (!reserve.count) continue;
            if (row.image) {
              const stored = await this.storage.storeBuffer({buffer:row.image.buffer,originalFilename:"ingredient."+row.image.extension,
                mimeType:row.image.mimeType,type:"IMAGE",identifyContent:true});
              uploads.push(stored);
              await tx.ingredientLibraryItem.update({where:{marketId_adminNameNormalized:{marketId,adminNameNormalized:row.key}},data:{imageUrl:stored.url}});
            }
            count++;
          }
          return count;
        }, {timeout:120_000,maxWait:15_000});
      } catch (error) {
        // Verify absence before cleanup, including an ambiguous transaction acknowledgement.
        if (uploads.length) {
          const linked = await this.prisma.ingredientLibraryItem.findMany({where:{imageUrl:{in:uploads.map(u=>u.url)}},select:{imageUrl:true}});
          const referenced = new Set(linked.map(r=>r.imageUrl));
          await Promise.all(uploads.filter(u=>!referenced.has(u.url)).map(u=>this.storage.cleanupStoredUpload(u)));
        }
        throw error;
      }
    }
    return {importedCount, skipped:parsed.rows.length-importedCount};
  }
}
