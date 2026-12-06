"use client";

import { useState, useEffect } from "react";
import { useRouter } from "@/i18n/routing";
import { useCartStore } from "@/store/useCartStore";
import { useCurrencyStore } from "@/store/useCurrencyStore";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/supabase/AuthContext";
import { PaymentSelector } from "@/components/recharge/PaymentSelector";
import { PaymentMethod } from "@/lib/mock-data";
import {
  calculateFlexyTotal,
  DEFAULT_PAYMENT_SETTINGS,
  isFlexyMethod,
} from "@/lib/payment-settings";
import { toast } from "sonner";
import { ArrowLeft, ShoppingBag } from "lucide-react";
import { useTranslations } from "next-intl";
import { CACHE_KEYS, PublicPaymentsResponse, fetchPaymentSettingsClient, getCachedSync } from "@/lib/clientCache";

export default function CheckoutPage() {
  const t = useTranslations("Checkout");
  const router = useRouter();
  const { items, getTotalPrice, clearCart } = useCartStore();
  const { formatPrice } = useCurrencyStore();
  const { user } = useAuth();

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | undefined>();
  const [promoCode, setPromoCode] = useState<string>("");
  const [promoDiscount, setPromoDiscount] = useState<number>(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [flexyFeePercent, setFlexyFeePercent] = useState<number>(() => {
    const cached = getCachedSync<PublicPaymentsResponse>(CACHE_KEYS.payments);
    return cached?.settings?.flexy?.feePercent ?? DEFAULT_PAYMENT_SETTINGS.flexy.feePercent;
  });

  useEffect(() => {
    let cancelled = false;
    fetchPaymentSettingsClient()
      .then((data) => {
        if (cancelled) return;
        const s = data.settings || data;
        if (typeof s.flexy?.feePercent === "number") {
          setFlexyFeePercent(s.flexy.feePercent);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const baseTotal = getTotalPrice();
  const discountedTotal = promoDiscount
    ? Math.round(baseTotal * (1 - promoDiscount / 100))
    : baseTotal;

  const isFlexy = isFlexyMethod(paymentMethod?.id, paymentMethod?.name);
  const flexyCalc = calculateFlexyTotal(discountedTotal, flexyFeePercent);
  const flexyFee = isFlexy ? flexyCalc.totalFee : 0;
  const finalPayPrice = isFlexy ? flexyCalc.finalTotal : discountedTotal;

  if (items.length === 0) {
    return (
      <div className="container mx-auto px-4 py-20 text-center">
        <ShoppingBag className="w-16 h-16 mx-auto text-slate-300 dark:text-slate-600 mb-4" />
        <h1 className="text-2xl font-bold mb-4">{t("empty_title")}</h1>
        <Button onClick={() => router.push("/games")} variant="outline">
          {t("browse_games")}
        </Button>
      </div>
    );
  }

  const handleSubmit = async (file: File, transactionRef: string) => {
    if (!paymentMethod) {
      toast.error("Veuillez sélectionner une méthode de paiement.");
      return;
    }

    if (!user?.id) {
      toast.error("Vous devez être connecté pour passer commande.");
      router.push("/auth/login");
      return;
    }

    setIsSubmitting(true);

    try {
      const formData = new FormData();
      formData.append("game", "Cart Multiple Items");
      formData.append("packageId", "cart-" + Date.now());
      formData.append("packageName", `${items.length} items from Cart`);
      const itemsList = items
        .map(
          (i) =>
            `${i.gameName}: ${i.name}${i.playerId ? ` (ID: ${i.playerId}${i.zoneId ? `/${i.zoneId}` : ""})` : ""} x${i.quantity}`
        )
        .join(" | ");
      formData.append("playerId", itemsList);
      formData.append(
        "cartItems",
        JSON.stringify(items.map((i) => ({ packageId: i.packageId, quantity: i.quantity })))
      );
      formData.append("paymentMethod", paymentMethod.name);
      if (promoCode) formData.append("promoCode", promoCode);
      if (transactionRef) formData.append("transactionRef", transactionRef);
      formData.append("receiptFile", file);

      const res = await fetch("/api/orders/create", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();

      if (!res.ok) throw new Error(data.error || "Failed to submit order");

      toast.success(t("order_success"));
      clearCart();
      router.push(`/order/success?id=${data.orderId}`);
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : "Échec de l'envoi de la commande. Veuillez réessayer.";
      console.error(error);
      toast.error(message);
      setIsSubmitting(false);
    }
  };

  return (
    <div className="container mx-auto px-4 md:px-6 py-12 md:py-20">
      <div className="max-w-5xl mx-auto">
        <div className="mb-8">
          <Button variant="ghost" onClick={() => router.back()} className="mb-4">
            <ArrowLeft className="w-4 h-4 mr-2 rtl:mr-0 rtl:ml-2 rtl:rotate-180" /> {t("back")}
          </Button>
          <h1 className="text-3xl font-bold">{t("title")}</h1>
          <p className="text-muted-foreground">{t("subtitle", { count: items.length })}</p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-6">
            <PaymentSelector
              selectedPayment={paymentMethod}
              onSelect={setPaymentMethod}
              onBack={() => router.back()}
              onSubmit={handleSubmit}
              isSubmitting={isSubmitting}
              amount={discountedTotal}
              promoCode={promoCode}
              onPromoApply={(code, discount) => {
                setPromoCode(code);
                setPromoDiscount(discount);
              }}
            />
          </div>

          <div>
            <Card className="glass-card sticky top-24">
              <CardHeader>
                <CardTitle>{t("order_summary")}</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-4 max-h-[40vh] overflow-y-auto pr-2">
                  {items.map((item) => (
                    <div
                      key={item.id}
                      className="flex justify-between items-start text-sm border-b border-slate-200 dark:border-white/5 pb-2"
                    >
                      <div>
                        <p className="font-semibold text-slate-950 dark:text-white">
                          {item.quantity}x {item.name}
                        </p>
                        <p className="text-xs text-slate-700 dark:text-muted-foreground">{item.gameName}</p>
                        {item.playerId && (
                          <p className="text-xs font-mono text-primary">
                            ID: {item.playerId}
                            {item.zoneId ? ` (${item.zoneId})` : ""}
                          </p>
                        )}
                      </div>
                      <span className="font-medium text-slate-950 dark:text-white whitespace-nowrap ml-2 rtl:ml-0 rtl:mr-2 font-mono">
                        {formatPrice(item.price * item.quantity)}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="mt-4 pt-4 border-t border-slate-200 dark:border-white/10 space-y-1.5">
                  {promoDiscount > 0 && (
                    <div className="flex justify-between items-center text-xs text-emerald-700 dark:text-emerald-400">
                      <span>Code Promo ({promoCode})</span>
                      <span className="font-mono">-{promoDiscount}%</span>
                    </div>
                  )}
                  {isFlexy && (
                    <div className="flex justify-between items-center text-xs text-amber-800 dark:text-amber-400">
                      <span>{t("flexy_fee", { fee: flexyFeePercent })}</span>
                      <span className="font-mono">+{flexyFee.toLocaleString()} DZD</span>
                    </div>
                  )}
                  <div className="flex justify-between items-center text-lg font-bold text-slate-950 dark:text-white">
                    <span>{isFlexy ? t("total_flexy") : t("total")}</span>
                    <span className="text-primary font-mono">
                      {isFlexy ? `${finalPayPrice.toLocaleString()} DZD` : formatPrice(finalPayPrice)}
                    </span>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
