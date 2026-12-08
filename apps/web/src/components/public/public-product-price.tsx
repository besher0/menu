"use client";

import { createContext, useContext } from "react";
import { currencyDisplayLabel } from "@menu/shared";
import { displayCurrencyAmount } from "@/lib/currency-display";

export const MenuLanguageContext = createContext<"ar" | "en">("ar");

export function ProductPrice({
  price,
  currency,
  className = "",
  priceFirst = false,
  startingAt = false,
  startingAtLabel = "ابتداءً من"
}: {
  price: number | string | null;
  currency: string;
  className?: string;
  priceFirst?: boolean;
  startingAt?: boolean;
  startingAtLabel?: string;
}) {
  const locale = useContext(MenuLanguageContext);
  if (price === null) {
    return <strong className={`product-price ${className}`.trim()}><span>غير متاح</span></strong>;
  }
  const formatted = displayCurrencyAmount(price, currency, locale);
  const label = currencyDisplayLabel(currency, locale);
  const currencySuffix = ` ${label}`;
  const hasCurrency = formatted.endsWith(currencySuffix);
  const amount = hasCurrency ? formatted.slice(0, -currencySuffix.length) : formatted;
  return (
    <strong className={`product-price ${className}`.trim()} dir={startingAt ? /[\u0600-\u06ff]/.test(startingAtLabel) ? "rtl" : "ltr" : undefined}>
      {startingAt ? <em>{startingAtLabel}</em> : null}
      {priceFirst || startingAt ? (
        <>
          <span dir="ltr">{amount}</span>
          {hasCurrency ? <small>{label}</small> : null}
        </>
      ) : (
        <>
          {hasCurrency ? <small>{label}</small> : null}
          <span>{amount}</span>
        </>
      )}
    </strong>
  );
}
