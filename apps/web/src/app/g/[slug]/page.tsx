import { notFound } from "next/navigation";
import { getPublicCollection, isPublicMenuNotFoundError } from "@/lib/api";
import { preferredRestaurantUrl } from "@/lib/public-routes";
import styles from "./collection.module.css";

export const dynamic = "force-dynamic";
export default async function CollectionPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const collection = await getPublicCollection(slug).catch(error => {
    if (isPublicMenuNotFoundError(error)) notFound();
    throw error;
  });
  return <main className={styles.page} dir="rtl">
    <header className={styles.hero}>
      {collection.heroImageUrl && <img className={styles.cover} src={collection.heroImageUrl} alt="" />}
      <div className={styles.heading}>
        {collection.logoUrl && <img className={styles.logo} src={collection.logoUrl} alt="" />}
        <h1>{collection.name}</h1><p>اختر المطعم واستعرض قائمة الطعام</p>
      </div>
    </header>
    <section className={styles.grid} aria-label="المطاعم المشاركة">
      {collection.members.map(member => <a key={member.branchId} className={styles.card} href={preferredRestaurantUrl(member.restaurantSlug, "/?selectedBranch=" + encodeURIComponent(member.branchId))}>
        {member.imageUrl ? <img className={styles.image} src={member.imageUrl} alt="" /> : <div className={styles.placeholder}>☰</div>}
        <div className={styles.details}><h2>{member.restaurantName}</h2><p>{member.branchName}</p>{member.type && <p>{member.type}</p>}<span>عرض المنيو ←</span></div>
      </a>)}
      {!collection.members.length && <p>لا توجد مطاعم متاحة حالياً.</p>}
    </section>
    <footer className={styles.footer}>Powered by Ordersawa</footer>
  </main>;
}
