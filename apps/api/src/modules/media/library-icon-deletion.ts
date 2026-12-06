import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import { LibraryIconKind, Prisma } from "@prisma/client";
import { createHash } from "node:crypto";
import { PrismaService } from "../prisma/prisma.service";

export async function inspectOrDeleteIcon(db: PrismaService, marketId: string, kind: LibraryIconKind, id: string, confirmation?: {token: unknown}) {
  if (confirmation && (typeof confirmation.token !== "string" || !/^[a-f0-9]{64}$/.test(confirmation.token)))
    throw new BadRequestException("عاين ارتباطات الأيقونة أولًا.");
  try {
    return await db.$transaction(async tx => {
      const icon = await tx.libraryIcon.findFirst({
        where:{id,marketId,kind},select:{name:true,updatedAt:true,usages:{orderBy:{id:"asc"},select:{
          id:true, moodItemKey:true, category:{select:{name:true}},
          restaurant:{select:{id:true,name:true,branches:{where:{deletedAt:null},select:{id:true,name:true},orderBy:{id:"asc"}}}},
          section:{select:{settings:true,page:{select:{menu:{select:{branch:{select:{id:true,name:true}}}}}}}}
        }}}
      });
      if (!icon) throw new NotFoundException("الأيقونة غير موجودة.");
      type Branch = {id:string;name:string};
      type Group = {id:string; name:string; branches:Branch[]; links:{id:string;name:string;branch:Branch|null}[]};
      const grouped = new Map<string,Group>();
      for (const use of icon.usages) {
        const {restaurant,section} = use;
        const group = grouped.get(restaurant.id) ?? {...restaurant,links:[]};
        const cards = (section?.settings as {moodItems?:{libraryCardKey?:string;label?:string}[]})?.moodItems;
        const name = use.category?.name ?? cards?.find(card=>card.libraryCardKey === use.moodItemKey)?.label;
        group.links.push({id:use.id,name:name ?? "اسم الكارد غير متاح",branch:section?.page.menu.branch ?? null});
        grouped.set(restaurant.id,group);
      }
      const restaurants = [...grouped.values()];
      const token = createHash("sha256").update(JSON.stringify([id,kind,marketId,icon.updatedAt,restaurants])).digest("hex");
      if (!confirmation) return {name:icon.name,token,usageCount:icon.usages.length,restaurantCount:restaurants.length,restaurants};
      if (icon.usages.length || confirmation.token !== token) throw new ConflictException("تغيّر التعريف أو توجد ارتباطات. راجع القائمة قبل الحذف.");
      await tx.libraryIcon.delete({where:{id,marketId,kind,updatedAt:icon.updatedAt}});
      return {deleted:true};
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
  } catch(error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2034","P2025","P2003"].includes(error.code))
      throw new ConflictException("تغيّرت الارتباطات. أعد فتح المعاينة.");
    throw error;
  }
}
