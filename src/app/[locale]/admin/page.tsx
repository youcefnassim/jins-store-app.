"use client";

import { useEffect } from "react";
import { useRouter } from "@/i18n/routing";

export default function AdminPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/admin/dashboard");
  }, [router]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#050810] text-slate-400">
      Chargement de l&apos;administration...
    </div>
  );
}
