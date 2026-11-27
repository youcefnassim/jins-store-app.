"use client";

import { useState, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Search, Loader2, Package as PackageIcon, AlertCircle, CheckCircle2, Clock } from "lucide-react";
import { siteConfig } from "@/config/site";
import { cn } from "@/lib/utils";
import { useTranslations } from "next-intl";

type OrderStatus = "pending" | "processing" | "completed" | "rejected";

type SupabaseOrder = {
  id: string;
  game: string;
  package: string;
  player_id: string;
  zone_id?: string;
  phone?: string;
  payment_method?: string;
  price: string;
  status: OrderStatus;
  created_at: string;
  receipt_url?: string;
};

function TrackOrderContent() {
  const t = useTranslations("TrackOrder");
  const searchParams = useSearchParams();
  const initialUrlId = searchParams.get("id") || "";
  const [orderId, setOrderId] = useState(initialUrlId);
  const [loading, setLoading] = useState(Boolean(initialUrlId.trim()));
  const [order, setOrder] = useState<SupabaseOrder | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const id = searchParams.get("id");
    if (!id?.trim()) return;
    let cancelled = false;
    fetch(`/api/orders/track?id=${encodeURIComponent(id.trim())}`)
      .then(async (res) => ({ ok: res.ok, payload: await res.json() }))
      .then(({ ok, payload }) => {
        if (cancelled) return;
        setOrderId(id);
        if (!ok || !payload.order) {
          setOrder(null);
          setError(t("error_not_found"));
        } else {
          setError("");
          setOrder(payload.order as SupabaseOrder);
        }
      })
      .catch(() => {
        if (!cancelled) setError(t("error_generic"));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [searchParams, t]);

  const handleSearch = async (idToSearch: string = orderId) => {
    if (!idToSearch.trim()) return;

    setLoading(true);
    setError("");
    setOrder(null);

    try {
      const res = await fetch(`/api/orders/track?id=${encodeURIComponent(idToSearch.trim())}`);
      const payload = await res.json();

      if (!res.ok || !payload.order) {
        setError(t("error_not_found"));
      } else {
        setOrder(payload.order as SupabaseOrder);
      }
    } catch {
      setError(t("error_generic"));
    } finally {
      setLoading(false);
    }
  };

  const getStatusIndex = (status: string) => {
    switch (status) {
      case "pending": return 1;
      case "processing": return 2;
      case "completed": return 3;
      case "rejected": return -1;
      default: return 0;
    }
  };

  const timeline = [
    { label: t("timeline.created"), index: 0 },
    { label: t("timeline.verification"), index: 1 },
    { label: t("timeline.processing"), index: 2 },
    { label: t("timeline.completed"), index: 3 },
  ];

  return (
    <div className="container mx-auto px-4 md:px-6 py-12 md:py-20">
      <div className="max-w-3xl mx-auto">
        <div className="text-center mb-10">
          <h1 className="text-3xl md:text-4xl font-bold tracking-tight text-slate-900 dark:text-white mb-4">
            {t("title")}
          </h1>
          <p className="text-muted-foreground text-lg">
            {t("description")}
          </p>
        </div>

        <Card className="glass-card mb-8 border-white/10">
          <CardContent className="p-6">
            <form
              onSubmit={(e) => { e.preventDefault(); handleSearch(); }}
              className="flex flex-col sm:flex-row gap-4"
            >
              <div className="relative flex-1">
                <Search className="absolute left-3 rtl:left-auto rtl:right-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                <Input
                  id="track-order-input"
                  aria-label={t("placeholder")}
                  value={orderId}
                  onChange={(e) => setOrderId(e.target.value)}
                  placeholder={t("placeholder")}
                  className="pl-11 rtl:pl-4 rtl:pr-11 h-14 bg-black/5 dark:bg-black/40 border-black/10 dark:border-white/10 text-lg text-slate-900 dark:text-white placeholder:text-muted-foreground/50"
                />
              </div>
              <Button type="submit" disabled={loading} className="h-14 px-8 text-base bg-slate-900 text-white dark:bg-primary dark:text-primary-foreground hover:bg-slate-800 dark:hover:bg-primary/90">
                {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : t("button")}
              </Button>
            </form>
          </CardContent>
        </Card>

        {error && (
          <div className="p-6 bg-destructive/10 border border-destructive/20 rounded-xl flex items-start gap-4 text-destructive-foreground rtl:text-right">
            <AlertCircle className="w-6 h-6 text-destructive shrink-0" />
            <div className="text-left rtl:text-right">
              <h3 className="font-bold text-destructive text-lg mb-1">{t("not_found_title")}</h3>
              <p className="text-destructive/80">{error}</p>
            </div>
          </div>
        )}

        {order && (
          <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
            {/* Order Details Card */}
            <Card className="glass-card border-black/10 dark:border-white/10 overflow-hidden">
              <div className="bg-black/5 dark:bg-black/20 p-4 border-b border-black/10 dark:border-white/5 flex flex-wrap justify-between items-center gap-4 text-left rtl:text-right">
                <div>
                  <p className="text-sm text-muted-foreground">{t("order_number")}</p>
                  <p className="font-bold text-slate-900 dark:text-white font-mono text-sm">{order.id}</p>
                </div>
                <div className="text-right rtl:text-left">
                  <p className="text-sm text-muted-foreground">{t("date")}</p>
                  <p className="font-medium text-slate-900 dark:text-white">{new Date(order.created_at).toLocaleDateString()}</p>
                </div>
              </div>
              <CardContent className="p-6 grid grid-cols-2 md:grid-cols-4 gap-6 text-left rtl:text-right">
                <div>
                  <p className="text-sm text-muted-foreground mb-1">{t("game")}</p>
                  <p className="font-medium text-slate-900 dark:text-white flex items-center gap-2">
                    <PackageIcon className="w-4 h-4 text-primary" />
                    {order.game}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground mb-1">{t("player_id")}</p>
                  <p className="font-medium text-slate-900 dark:text-white font-mono">
                    {order.player_id}
                    {order.zone_id && <span className="text-muted-foreground"> ({order.zone_id})</span>}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground mb-1">{t("amount")}</p>
                  <p className="font-medium text-primary">{order.price} {siteConfig.currency}</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground mb-1">{t("status")}</p>
                  <span className={cn(
                    "px-2.5 py-1 rounded-full text-xs font-bold uppercase",
                    order.status === "completed" ? "bg-green-500/20 text-green-400" :
                    order.status === "rejected"  ? "bg-red-500/20 text-red-400" :
                    order.status === "processing" ? "bg-blue-500/20 text-blue-400" :
                    "bg-amber-500/20 text-amber-400"
                  )}>
                    {order.status}
                  </span>
                </div>
              </CardContent>

              {/* Package detail */}
              {order.package && (
                <div className="px-6 pb-6">
                  <p className="text-sm text-muted-foreground mb-1">Pack</p>
                  <p className="font-medium text-slate-900 dark:text-white">{order.package}</p>
                  {order.payment_method && (
                    <p className="text-sm text-muted-foreground mt-2">
                      Paiement : <span className="text-slate-900 dark:text-white font-medium">{order.payment_method}</span>
                    </p>
                  )}
                </div>
              )}
            </Card>

            {/* Timeline Card */}
            <Card className="glass-card border-black/10 dark:border-white/10">
              <CardContent className="p-6 md:p-10">
                {order.status === "rejected" ? (
                  <div className="text-center py-8">
                    <div className="w-16 h-16 bg-red-500/10 rounded-full flex items-center justify-center mx-auto mb-4">
                      <AlertCircle className="w-8 h-8 text-red-500" />
                    </div>
                    <h3 className="text-2xl font-bold text-red-500 mb-2">{t("payment_rejected")}</h3>
                    <p className="text-muted-foreground max-w-md mx-auto mb-6">
                      {t("rejected_desc")}
                    </p>
                    <Button asChild className="bg-[#25D366] hover:bg-[#25D366]/90 text-white border-none">
                      <a href={`https://wa.me/${siteConfig.supportWhatsApp.replace("+", "")}`} target="_blank" rel="noopener noreferrer">
                        {t("contact_support")}
                      </a>
                    </Button>
                  </div>
                ) : (
                  <div className="relative">
                    {/* Vertical line for mobile */}
                    <div className="md:hidden absolute left-[19px] top-4 bottom-4 w-0.5 bg-white/10" />
                    {/* Horizontal line for desktop */}
                    <div className="hidden md:block absolute top-[19px] left-8 right-8 h-0.5 bg-white/10" />

                    <div className="flex flex-col md:flex-row justify-between gap-8 md:gap-4 relative z-10">
                      {timeline.map((step, index) => {
                        const statusIdx = getStatusIndex(order.status);
                        const isCompleted = statusIdx >= step.index;
                        const isCurrent = statusIdx === step.index;

                        return (
                          <div key={index} className="flex md:flex-col items-center gap-4 md:text-center">
                            <div className={cn(
                              "w-10 h-10 rounded-full flex items-center justify-center shrink-0 border-2 transition-colors",
                              isCompleted
                                ? "bg-primary border-primary text-white"
                                : "bg-slate-100 border-slate-200 dark:bg-black dark:border-white/20 text-muted-foreground"
                            )}>
                              {isCompleted
                                ? <CheckCircle2 className="w-5 h-5" />
                                : isCurrent
                                  ? <Clock className="w-4 h-4 animate-pulse text-primary" />
                                  : <div className="w-2.5 h-2.5 rounded-full bg-muted-foreground" />}
                            </div>
                            <div>
                              <p className={cn(
                                "font-semibold text-sm md:text-base",
                                isCompleted ? "text-slate-900 dark:text-white" : "text-muted-foreground"
                              )}>{step.label}</p>
                              {isCurrent && (
                                <p className="text-xs text-primary font-medium mt-1">{t("in_progress")}</p>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}

export default function TrackOrderPage() {
  return (
    <Suspense fallback={<div className="flex justify-center p-20"><div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin"></div></div>}>
      <TrackOrderContent />
    </Suspense>
  );
}
