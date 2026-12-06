"use client";

import { useState, useEffect } from "react";
import { OrderData } from "./RechargeStepper";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { siteConfig } from "@/config/site";
import { Separator } from "@/components/ui/separator";
import { useLocale, useTranslations } from "next-intl";
import { useCurrencyStore } from "@/store/useCurrencyStore";
import {
  calculateFlexyTotal,
  DEFAULT_PAYMENT_SETTINGS,
  isFlexyMethod,
} from "@/lib/payment-settings";
import { CACHE_KEYS, PublicPaymentsResponse, fetchPaymentSettingsClient, getCachedSync } from "@/lib/clientCache";

interface OrderSummaryProps {
  data: OrderData & { promoCode?: string; promoDiscount?: number };
  step: number;
  gameName?: string;
}

export function OrderSummary({ data, gameName }: OrderSummaryProps) {
  const t = useTranslations("OrderSummary");
  const locale = useLocale();
  const isAr = locale === "ar";
  const { formatPrice, currentCurrency } = useCurrencyStore();
  const [flexyFeePercent, setFlexyFeePercent] = useState<number>(() => {
    const cached = getCachedSync<PublicPaymentsResponse>(CACHE_KEYS.payments);
    return cached?.settings?.flexy?.feePercent ?? cached?.flexy?.feePercent ?? DEFAULT_PAYMENT_SETTINGS.flexy.feePercent;
  });

  useEffect(() => {
    let cancelled = false;
    fetchPaymentSettingsClient()
      .then((d) => {
        if (cancelled) return;
        const fee = d?.settings?.flexy?.feePercent ?? d?.flexy?.feePercent;
        if (typeof fee === "number") {
          setFlexyFeePercent(fee);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const quantity = data.quantity || 1;
  const unitPrice = data.package
    ? parseInt(String(data.package.price).replace(/[^0-9]/g, "")) || 0
    : 0;
  const baseTotal = unitPrice * quantity;
  const discountedTotal = data.promoDiscount
    ? Math.round(baseTotal * (1 - data.promoDiscount / 100))
    : baseTotal;

  const isFlexy = isFlexyMethod(data.paymentMethod?.id, data.paymentMethod?.name);
  const flexyCalc = calculateFlexyTotal(discountedTotal, flexyFeePercent);
  const flexyFee = isFlexy ? flexyCalc.totalFee : 0;
  const finalTotal = isFlexy ? flexyCalc.finalTotal : discountedTotal;

  return (
    <Card className="glass-card border-slate-200 dark:border-white/10 shadow-xl overflow-hidden">
      <div className="h-1.5 bg-gradient-to-r from-primary to-pink-500 w-full" />
      <CardHeader className="bg-slate-100/80 dark:bg-black/20 py-3.5 px-5">
        <CardTitle className="text-base sm:text-lg text-slate-950 dark:text-white font-bold">{t("title")}</CardTitle>
      </CardHeader>
      
      <CardContent className="p-0">
        <div className="p-4 sm:p-5 space-y-3">
          <div className="flex justify-between items-center text-xs sm:text-sm">
            <span className="text-muted-foreground">{t("game")}</span>
            <span className="font-medium text-slate-950 dark:text-white">{gameName || 'Mobile Legends'}</span>
          </div>
          
          <div className="flex justify-between items-center text-xs sm:text-sm">
            <span className="text-muted-foreground">{t("player")}</span>
            <span className={data.playerId ? "font-mono text-slate-950 dark:text-white text-xs" : "text-muted-foreground text-xs"}>
              {data.playerId ? `${data.playerId} (${data.zoneId || "-"})` : "—"}
            </span>
          </div>
          
          <div className="flex justify-between items-center text-xs sm:text-sm">
            <span className="text-muted-foreground">{t("package")}</span>
            <span className={data.package ? "font-semibold text-primary text-xs" : "text-muted-foreground text-xs"}>
              {data.package ? `${data.package.amount} (x${quantity})` : "En attente"}
            </span>
          </div>

          {data.paymentMethod && (
            <div className="flex justify-between items-center text-xs sm:text-sm">
              <span className="text-muted-foreground">{t("payment_method")}</span>
              <div className="flex items-center gap-1.5">
                <span className="font-medium text-slate-950 dark:text-white">
                  {data.paymentMethod.name}
                </span>
                {isFlexy && (
                  <span className="text-[10px] font-bold text-amber-800 dark:text-amber-400 bg-amber-500/15 border border-amber-500/30 px-1.5 py-0.2 rounded">
                    +{flexyFeePercent}%
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        {data.package && (
          <>
            <Separator className="bg-slate-200 dark:bg-white/10" />
            <div className="p-4 sm:p-5 bg-slate-100/90 dark:bg-black/40 flex flex-col gap-2">
              
              {data.promoDiscount ? (
                <div className="flex justify-between items-center text-emerald-700 dark:text-emerald-400 text-xs sm:text-sm">
                  <span>Code Promo ({data.promoCode})</span>
                  <span>-{data.promoDiscount}%</span>
                </div>
              ) : null}

              {isFlexy && (
                <div className="flex justify-between items-center text-amber-800 dark:text-amber-400 text-xs sm:text-sm font-medium">
                  <span>{isAr ? `رسوم فليكسي (+${flexyFeePercent}%)` : `Frais Flexy (+${flexyFeePercent}%)`}</span>
                  <span>+{flexyFee.toLocaleString()} DZD</span>
                </div>
              )}

              <div className="flex justify-between items-end mt-1">
                <span className="text-slate-800 dark:text-white/80 font-medium text-xs sm:text-sm">
                  {isFlexy ? (isAr ? "المجموع (فليكسي)" : "Total à payer (Flexy)") : t("total_amount")}
                </span>
                <div className="text-right">
                  <div className="flex flex-col items-end">
                    {(data.promoDiscount || isFlexy) && (
                      <span className="text-xs text-slate-600 dark:text-slate-400 line-through mb-0.5">
                        {isFlexy || currentCurrency === "DZD"
                          ? `${baseTotal.toLocaleString()} DZD`
                          : formatPrice(baseTotal)}
                      </span>
                    )}
                    <span className="text-xl sm:text-2xl font-bold text-slate-950 dark:text-white block leading-none mb-1 font-mono">
                      {isFlexy
                        ? finalTotal.toLocaleString()
                        : currentCurrency === "DZD"
                        ? finalTotal.toLocaleString()
                        : formatPrice(finalTotal)}
                    </span>
                  </div>
                  {(isFlexy || currentCurrency === "DZD") && (
                    <span className="text-[10px] sm:text-xs text-muted-foreground font-medium uppercase tracking-wider">
                      {siteConfig.currency}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
