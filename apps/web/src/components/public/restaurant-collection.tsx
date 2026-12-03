import type { PublicCollection } from "@/lib/api";
import { preferredRestaurantUrl } from "@/lib/public-routes";
import styles from "@/app/g/[slug]/collection.module.css";

export function RestaurantCollection({ collection }: { collection: PublicCollection }) {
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
