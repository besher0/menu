import { createElement, type CSSProperties } from "react";
import type { PublicMenuData } from "@/lib/api";
import { safePublicImageSource } from "./public-image-model";
import { splashRuntime } from "./splash-runtime";

export function SplashBootstrap() {
  return <script dangerouslySetInnerHTML={{ __html: splashRuntime }} />;
}

export function PublicSplash({ restaurant, primary }: { restaurant: PublicMenuData["restaurant"]; primary: string }) {
  const settings = restaurant.splashScreen;
  const logo = safePublicImageSource(settings?.logoUrl || restaurant.logoUrl);
  const background = settings?.backgroundType === "IMAGE" && safePublicImageSource(settings.backgroundImageUrl);
  const sessionKey = `splash:${restaurant.slug}`;
  return <>{createElement("ordersawa-splash", { "data-session-key": sessionKey },
    <dialog className="public-splash" aria-label={restaurant.name} suppressHydrationWarning style={{
      "--splash-bg-color": settings?.backgroundColor || primary,
      "--splash-bg-overlay": background ? "linear-gradient(180deg, rgb(0 0 0 / 46%), rgb(0 0 0 / 18%) 42%, rgb(0 0 0 / 58%))" : "none",
      "--splash-bg-image": background ? `url(${JSON.stringify(background)})` : "none",
      "--splash-logo-x": `${settings?.logoX ?? 50}%`, "--splash-logo-y": `${settings?.logoY ?? 50}%`
    } as CSSProperties}>
      <button type="button" aria-label={restaurant.name}>
        {logo && <img data-src={logo} alt="" suppressHydrationWarning />}
        <span className="public-logo-fallback" hidden={!!logo} suppressHydrationWarning />
      </button>
    </dialog>)}
    <SplashBootstrap />
  </>;
}
