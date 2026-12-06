"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowUpDown,
  Check,
  ChevronDown,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from "lucide-react";

export type SortOptionValue = "recommended" | "price_asc" | "price_desc";

interface SortDropdownProps {
  label: string;
  value: SortOptionValue;
  onChange: (value: SortOptionValue) => void;
  options: Record<SortOptionValue, string>;
  variant?: "default" | "pill";
  align?: "end" | "center";
}

const OPTION_META: Record<
  SortOptionValue,
  { icon: typeof Sparkles; accent: string }
> = {
  recommended: {
    icon: Sparkles,
    accent: "text-[#0097F4]",
  },
  price_asc: {
    icon: TrendingUp,
    accent: "text-emerald-500 dark:text-emerald-400",
  },
  price_desc: {
    icon: TrendingDown,
    accent: "text-amber-500 dark:text-amber-400",
  },
};

const OPTION_ORDER: SortOptionValue[] = ["recommended", "price_asc", "price_desc"];

/**
 * Custom styled sort dropdown replacing the native OS <select> menu
 * with Jin's Store glassmorphism aesthetic, icons, and keyboard support.
 */
export function SortDropdown({
  label,
  value,
  onChange,
  options,
  variant = "default",
  align = "end",
}: SortDropdownProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsOpen(false);
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const ActiveIcon = OPTION_META[value].icon;
  const triggerRadius = variant === "pill" ? "rounded-full" : "rounded-lg";
  const cleanLabel = label.replace(/[:：\s]+$/, "");
  const menuAlignClass =
    align === "center"
      ? "left-1/2 -translate-x-1/2"
      : "left-1/2 -translate-x-1/2 sm:left-auto sm:translate-x-0 sm:right-0 rtl:sm:right-auto rtl:sm:left-0";

  return (
    <div ref={containerRef} className="relative inline-flex items-center gap-2 shrink-0">
      <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5 select-none">
        <ArrowUpDown className="w-3.5 h-3.5 text-[#0097F4]" />
        <span>{label}</span>
      </span>

      <div className="relative">
        <button
          type="button"
          aria-haspopup="listbox"
          aria-expanded={isOpen}
          aria-label={`${cleanLabel}: ${options[value]}`}
          onClick={() => setIsOpen((prev) => !prev)}
          className={`group h-9 pl-2 pr-3 rtl:pl-3 rtl:pr-2 ${triggerRadius} inline-flex items-center gap-2 text-xs font-bold border transition-all duration-200 cursor-pointer backdrop-blur-md ${
            isOpen
              ? "bg-white dark:bg-[#0e1529] border-[#0097F4] text-slate-900 dark:text-white ring-2 ring-[#0097F4]/25 shadow-[0_0_20px_rgba(0,151,244,0.22)]"
              : "bg-white/90 dark:bg-[#0d1222]/90 border-slate-200 dark:border-white/15 text-slate-800 dark:text-slate-100 hover:border-[#0097F4]/60 hover:bg-white dark:hover:bg-[#111830] shadow-sm"
          }`}
        >
          <span className="w-5 h-5 rounded-md bg-[#0097F4]/12 dark:bg-[#0097F4]/15 flex items-center justify-center shrink-0">
            <ActiveIcon className={`w-3 h-3 ${OPTION_META[value].accent}`} />
          </span>
          <span className="whitespace-nowrap">{options[value]}</span>
          <ChevronDown
            className={`w-3.5 h-3.5 text-slate-400 group-hover:text-[#0097F4] transition-transform duration-200 shrink-0 ${
              isOpen ? "rotate-180 text-[#0097F4]" : ""
            }`}
          />
        </button>

        <AnimatePresence>
          {isOpen && (
            <motion.div
              role="listbox"
              aria-label={cleanLabel}
              initial={{ opacity: 0, y: 6, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.96 }}
              transition={{ duration: 0.14, ease: "easeOut" }}
              className={`absolute top-full mt-2 w-56 ${menuAlignClass} bg-white/95 dark:bg-[#0c1122]/95 backdrop-blur-xl border border-slate-200/90 dark:border-white/15 rounded-xl shadow-[0_18px_45px_rgba(0,0,0,0.4)] overflow-hidden z-50 p-1.5`}
            >
              <div className="px-2.5 py-1.5 mb-1 border-b border-slate-100 dark:border-white/10 text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <ArrowUpDown className="w-3 h-3 text-[#0097F4]" />
                <span>{cleanLabel}</span>
              </div>

              <div className="space-y-0.5">
                {OPTION_ORDER.map((optionKey) => {
                  const isSelected = value === optionKey;
                  const OptionIcon = OPTION_META[optionKey].icon;

                  return (
                    <button
                      key={optionKey}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => {
                        onChange(optionKey);
                        setIsOpen(false);
                      }}
                      className={`group/opt w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg text-xs text-left rtl:text-right transition-all duration-150 cursor-pointer ${
                        isSelected
                          ? "bg-[#0097F4]/12 dark:bg-[#0097F4]/18 text-[#0072F4] dark:text-sky-300 font-bold border border-[#0097F4]/30"
                          : "text-slate-700 dark:text-slate-200 font-medium border border-transparent hover:bg-slate-100 dark:hover:bg-white/10 hover:text-slate-950 dark:hover:text-white"
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 transition-colors ${
                            isSelected
                              ? "bg-[#0097F4] text-white shadow-sm shadow-sky-500/30"
                              : "bg-slate-100 dark:bg-white/5 text-slate-500 dark:text-slate-400 group-hover/opt:text-[#0097F4]"
                          }`}
                        >
                          <OptionIcon className="w-3.5 h-3.5" />
                        </span>
                        <span className="truncate">{options[optionKey]}</span>
                      </span>

                      {isSelected && (
                        <Check className="w-3.5 h-3.5 text-[#0097F4] dark:text-sky-300 shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

