"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, Store } from "lucide-react";
import type { PublicBranchesData } from "@/lib/api";
import { PublicImage } from "./public-image";
import styles from "./branch-selector.module.css";

type Restaurant = PublicBranchesData["restaurant"];

export function BranchSelectorClient({ restaurant, destination }: { restaurant: Restaurant; destination: string }) {
  const router = useRouter();
  const search = useSearchParams();
  const branches = restaurant.branches ?? [];
  const [openingBranch, setOpeningBranch] = useState<string | null>(null);

  function selectBranch(id: string) {
    if (openingBranch) return;
    setOpeningBranch(id);
    try {
      window.localStorage.setItem(`ordersawa:last-branch:${restaurant.slug}`, id);
    } catch {
      // Branch selection works when browser storage is unavailable.
    }
    const query = new URLSearchParams(window.location.search);
    query.delete("branch");
    query.set("selectedBranch", id);
    router.push(destination + "?" + query + window.location.hash);
  }

  return (
    <main className={styles.page} dir="rtl">
      <div className={styles.container}>
        <header className={styles.cover}>
          {restaurant.heroImageUrl ? (
            <PublicImage sizes="(max-width: 720px) 100vw, 720px" fetchPriority="high" className={styles.coverImage} src={restaurant.heroImageUrl} alt="" />
          ) : (
            <div className={styles.coverFallback} />
          )}
        </header>
        <div className={styles.identity}>
          {restaurant.logoUrl ? (
            <PublicImage sizes="150px" className={styles.logo} src={restaurant.logoUrl} alt={restaurant.name} />
          ) : (
            <div className={styles.logoFallback}><Store size={42} aria-hidden="true" /></div>
          )}
          <h1>أهلاً وسهلاً في <bdi>{restaurant.name}</bdi></h1>
          <p>اختر الفرع الأقرب إليك لتصفح القائمة</p>
        </div>
        <form className={styles.branches} aria-label="اختر فرع المطعم" action={destination} method="get"
          onSubmit={event => {
            const button = (event.nativeEvent as SubmitEvent).submitter;
            if (!(button instanceof HTMLButtonElement)) return;
            event.preventDefault();
            selectBranch(button.value);
          }}>
          {Array.from(search.entries()).filter(([key]) => key !== "branch" && key !== "selectedBranch").map(([key, value], index) =>
            <input key={index} type="hidden" name={key} value={value} />)}
          {branches.length === 0 ? (
            <p className={styles.empty}>لا توجد فروع متاحة حالياً.</p>
          ) : branches.map((branch) => (
            <button
              key={branch.id}
              type="submit" name="selectedBranch" value={branch.id}
              className={styles.card}
              disabled={openingBranch !== null}
              aria-label={`تصفح منيو ${branch.name}`}
            >
              <div className={styles.photo} aria-hidden="true">
                {branch.imageUrl || restaurant.heroImageUrl ? <PublicImage src={branch.imageUrl || restaurant.heroImageUrl}
                  className={styles.coverImage} alt="" decorative loading="lazy" sizes="(max-width: 720px) 94vw, 672px" />
                  : <div className={styles.photoFallback}><Store size={48} aria-hidden="true" /></div>}
              </div>
              <div className={styles.cardInfo}>
                <h2>{branch.name}</h2>
                <div className={styles.cardBottom}>
                  <span className={styles.address}>{[branch.address, branch.city].filter(Boolean).join("، ") || "تصفح قائمة الفرع"}</span>
                  <span className={styles.view}>
                    {openingBranch === branch.id ? "جاري الفتح..." : "تصفح المنيو"}
                    <ChevronLeft size={22} strokeWidth={2.3} aria-hidden="true" />
                  </span>
                </div>
              </div>
            </button>
          ))}
        </form>
      </div>
    </main>
  );
}
