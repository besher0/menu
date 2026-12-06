import { BadRequestException, ConflictException } from "@nestjs/common";
import { LibraryIconKind, Prisma } from "@prisma/client";

export const iconUsageSelect = {
  iconId: true, moodItemKey: true, icon: { select: { imageUrl: true, imageTransform: true } }
} satisfies Prisma.LibraryIconUsageSelect;
type Usage = Prisma.LibraryIconUsageGetPayload<{ select: typeof iconUsageSelect }>;
type Card = { label?: string; iconUrl?: string; libraryIconId?: string | null; libraryCardKey?: string; libraryImageTransform?: unknown };
type Settings = { moodItems?: Card[]; [key: string]: unknown };

export function moodSettings(settings: Settings, usages: Usage[] = [], editor = false): Settings {
  if (!Array.isArray(settings?.moodItems)) return settings;
  const byKey = new Map(usages.map(u => [u.moodItemKey, u]));
  return { ...settings, moodItems: settings.moodItems.map(item => {
    if (!item || typeof item !== "object") return item;
    const { libraryCardKey, libraryIconId: ignored, libraryImageTransform: ignoredTransform, ...original } = item;
    const binding = libraryCardKey ? byKey.get(libraryCardKey) : undefined;
    if (editor) return { ...original, ...(libraryCardKey && { libraryCardKey }),
      ...(binding && {libraryIconId: binding.iconId, libraryImageUrl: binding.icon.imageUrl, libraryImageTransform: binding.icon.imageTransform}) };
    return binding ? { ...original, iconUrl: binding.icon.imageUrl, libraryImageTransform: binding.icon.imageTransform } : original;
  }) };
}

async function newLink(tx: Prisma.TransactionClient, restaurantId: string, iconId: string, kind: LibraryIconKind) {
  const owner = await tx.restaurant.findUnique({where:{id:restaurantId},select:{marketId:true}});
  const marketId = owner?.marketId;
  if (!marketId || !await tx.libraryIcon.findFirst({where:{id:iconId,marketId,kind,isActive:true},select:{id:true}}))
    throw new ConflictException("الأيقونة غير متاحة للاختيار في مكتبة المطعم.");
  return { restaurantId, marketId, iconId, kind };
}

export async function assignCategoryIcon(tx: Prisma.TransactionClient, restaurantId: string, categoryId: string, iconId?: string | null) {
  if (iconId === undefined) return;
  const previous = await tx.libraryIconUsage.findUnique({where:{categoryId}});
  if (previous?.restaurantId && previous.restaurantId !== restaurantId) throw new ConflictException();
  if (previous?.iconId === iconId) return;
  if (previous) await tx.libraryIconUsage.delete({where:{id:previous.id}});
  if (iconId) await tx.libraryIconUsage.create({data:{...await newLink(tx,restaurantId,iconId,"CATEGORY"),categoryId}});
}

export async function syncMoodIcons(tx: Prisma.TransactionClient, restaurantId: string, sectionId: string, settings: Settings, expected?: string[]) {
  if (!Array.isArray(settings.moodItems)) throw new BadRequestException("قائمة المزاج غير صالحة.");
  const old = await tx.libraryIconUsage.findMany({where:{restaurantId,sectionId}});
  const before = old.map(row=>row.moodItemKey+"="+row.iconId).sort();
  if (JSON.stringify(before) !== JSON.stringify([...(expected ?? [])].sort()))
    throw new ConflictException("تغيّرت ارتباطات الأيقونات. أعد فتح منشئ الواجهة.");
  const previous = new Map(old.map(u=>[u.moodItemKey,u]));
  const keys = new Set<string>();
  const cleaned = [];
  for (const card of settings.moodItems) {
    if (!card || typeof card !== "object") throw new BadRequestException("كارد المزاج غير صالح.");
    const { libraryCardKey, libraryIconId, libraryImageUrl: ignored, libraryImageTransform: ignoredTransform, ...own } =
      card as Card & {libraryImageUrl?:string};
    if (libraryCardKey !== undefined) {
      if (typeof libraryCardKey !== "string" || !/^[\w-]{1,80}$/.test(libraryCardKey) || keys.has(libraryCardKey))
        throw new BadRequestException("معرّف كارد المزاج غير صالح أو مكرر.");
      keys.add(libraryCardKey);
    }
    const existing = previous.get(libraryCardKey ?? "");
    if (libraryIconId !== undefined && existing?.iconId !== libraryIconId) {
      if (existing) await tx.libraryIconUsage.delete({where:{id:existing.id}});
      if (libraryIconId !== null) {
        if (!libraryCardKey || typeof libraryIconId !== "string" || !libraryIconId) throw new BadRequestException("اختيار الأيقونة غير صالح.");
        await tx.libraryIconUsage.create({data:{...await newLink(tx,restaurantId,libraryIconId,"MOOD"),sectionId,moodItemKey:libraryCardKey}});
      }
    }
    cleaned.push({...own,...(libraryCardKey && {libraryCardKey})});
  }
  const removed = old.filter(u=>!keys.has(u.moodItemKey!)).map(u=>u.id);
  if (removed.length) await tx.libraryIconUsage.deleteMany({where:{id:{in:removed},restaurantId,sectionId}});
  return {...settings,moodItems:cleaned};
}
