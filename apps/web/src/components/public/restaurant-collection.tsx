import { ChevronLeft, Store } from "lucide-react";
import type { PublicCollection } from "@/lib/api";
import { preferredRestaurantUrl } from "@/lib/public-routes";
import styles from "./branch-selector.module.css";

export function RestaurantCollection({ collection }: { collection: PublicCollection }) {
  return (
    <main className={styles.page} dir="rtl">
      <div className={styles.container}>
        <header className={styles.cover}>
          {collection.heroImageUrl ? <img className={styles.coverImage} src={collection.heroImageUrl} alt="" /> : <div className={styles.coverFallback} />}
        </header>
        <div className={styles.identity}>
          {collection.logoUrl ? <img className={styles.logo} src={collection.logoUrl} alt={collection.name} /> : <div className={styles.logoFallback}><Store size={42} aria-hidden="true" /></div>}
          <h1>أهلاً وسهلاً في <bdi>{collection.name}</bdi></h1>
          <p>اختر المطعم لتصفح قائمة الطعام</p>
        </div>
        <section className={styles.branches} aria-label="اختر المطعم">
          {!collection.members.length ? <p className={styles.empty}>لا توجد مطاعم متاحة حالياً.</p> : collection.members.map(member => (
            <a key={member.branchId} className={styles.card} style={{ textDecoration: "none" }} aria-label={"تصفح منيو " + member.restaurantName + " - " + member.branchName} href={preferredRestaurantUrl(member.restaurantSlug, "/?selectedBranch=" + encodeURIComponent(member.branchId))}>
              <div className={styles.photo} style={member.imageUrl || member.logoUrl ? { backgroundImage: "url(" + JSON.stringify(member.imageUrl || member.logoUrl) + ")" } : undefined} aria-hidden="true">
                {!member.imageUrl && !member.logoUrl && <div className={styles.photoFallback}><Store size={48} aria-hidden="true" /></div>}
              </div>
              <div className={styles.cardInfo}>
                <h2>{member.restaurantName}</h2>
                <div className={styles.cardBottom}>
                  <span className={styles.address}>{[member.branchName, member.type].filter(Boolean).join("، ")}</span>
                  <span className={styles.view}>تصفح المنيو<ChevronLeft size={22} strokeWidth={2.3} aria-hidden="true" /></span>
                </div>
              </div>
            </a>
          ))}
        </section>
      </div>
    </main>
  );
}
