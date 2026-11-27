"use client";

import { useState, useRef } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ArrowLeft, CheckCircle, UploadCloud, X, Loader2, Image as ImageIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { motion, AnimatePresence } from "framer-motion";
import { useTranslations } from "next-intl";

interface ProofUploadProps {
  onBack: () => void;
  onSubmit: (file: File, transactionRef: string) => void;
  isSubmitting: boolean;
}

export function ProofUpload({ onBack, onSubmit, isSubmitting }: ProofUploadProps) {
  const t = useTranslations("ProofUpload");
  const tPkg = useTranslations("PackageSelector");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [transactionRef, setTransactionRef] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    processFile(selected);
  };

  const processFile = (selected?: File) => {
    if (selected) {
      if (selected.size > 5 * 1024 * 1024) {
        alert(t("too_large"));
        return;
      }
      setFile(selected);
      const url = URL.createObjectURL(selected);
      setPreview(url);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const selected = e.dataTransfer.files?.[0];
    if (selected && selected.type.startsWith('image/')) {
      processFile(selected);
    }
  };

  const removeFile = () => {
    setFile(null);
    if (preview) URL.revokeObjectURL(preview);
    setPreview(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    
    onSubmit(file, transactionRef);
  };

  return (
    <Card className="glass-card border-slate-200 dark:border-white/10 relative overflow-hidden">
      {/* Decorative gradient */}
      <div className="absolute top-0 right-0 w-64 h-64 bg-emerald-500/10 rounded-full blur-3xl -z-10 translate-x-1/2 -translate-y-1/2" />
      
      <CardHeader>
        <CardTitle className="text-2xl text-slate-950 dark:text-white">{t("title")}</CardTitle>
        <CardDescription className="text-slate-700 dark:text-muted-foreground">
          {t("description")}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-8">
          
          <div 
            className={cn(
              "border-2 border-dashed rounded-xl transition-all duration-300 relative overflow-hidden group",
              preview 
                ? "border-primary/50 bg-slate-100 dark:bg-black/40" 
                : isDragging
                  ? "border-primary bg-primary/10 scale-[1.02]"
                  : "border-slate-300 bg-white/80 hover:bg-white hover:border-primary/50 dark:border-white/20 dark:bg-white/5 dark:hover:bg-white/10 dark:hover:border-white/40 cursor-pointer"
            )}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            onClick={() => !preview && fileInputRef.current?.click()}
          >
            <AnimatePresence mode="wait">
              {preview ? (
                <motion.div 
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  className="relative aspect-video max-h-[300px] w-full flex items-center justify-center p-2"
                >
                  <img src={preview} alt="Payment proof preview" className="max-h-full max-w-full object-contain rounded-lg shadow-xl" />
                  
                  {/* File Info Overlay */}
                  <div className="absolute bottom-4 left-4 right-4 bg-black/60 backdrop-blur-md rounded-lg p-3 border border-white/10 flex items-center justify-between">
                    <div className="flex items-center gap-3 overflow-hidden">
                      <div className="p-2 bg-white/10 rounded-md shrink-0">
                        <ImageIcon className="w-4 h-4 text-white" />
                      </div>
                      <div className="truncate">
                        <p className="text-sm font-medium text-white truncate">{file?.name}</p>
                        <p className="text-xs text-muted-foreground">{(((file?.size ?? 0) / 1024) / 1024).toFixed(2)} MB</p>
                      </div>
                    </div>
                  </div>

                  <Button 
                    type="button" 
                    variant="destructive" 
                    size="icon" 
                    className="absolute top-4 right-4 rounded-full w-8 h-8 shadow-[0_0_15px_rgba(239,68,68,0.5)] hover:scale-110 transition-transform"
                    onClick={(e) => { e.stopPropagation(); removeFile(); }}
                  >
                    <X className="w-4 h-4" />
                  </Button>
                </motion.div>
              ) : (
                <motion.div 
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="flex flex-col items-center justify-center py-16 px-4 text-center"
                >
                  <div className={cn(
                    "w-16 h-16 rounded-full flex items-center justify-center mb-4 transition-colors",
                    isDragging ? "bg-primary/20 text-primary" : "bg-slate-200/70 dark:bg-white/5 text-slate-700 dark:text-muted-foreground group-hover:bg-primary/10 group-hover:text-primary"
                  )}>
                    <UploadCloud className="w-8 h-8" />
                  </div>
                  <p className="text-lg font-medium text-slate-950 dark:text-white mb-1">
                    {isDragging ? t("drop_here") : t("click_or_drag")}
                  </p>
                  <p className="text-sm text-slate-700 dark:text-muted-foreground">{t("format_info")}</p>
                </motion.div>
              )}
            </AnimatePresence>
            <input 
              type="file" 
              ref={fileInputRef}
              onChange={handleFileChange}
              accept="image/jpeg,image/png,image/webp" 
              className="hidden" 
            />
          </div>

          <div className="space-y-3">
            <Label htmlFor="ref" className="text-slate-900 dark:text-white/80">{t("tx_ref")}</Label>
            <Input 
              id="ref"
              value={transactionRef}
              onChange={(e) => setTransactionRef(e.target.value)}
              placeholder={t("tx_ref_placeholder")}
              className="bg-white dark:bg-black/40 border-slate-300 dark:border-white/10 text-slate-950 dark:text-white placeholder:text-slate-500 dark:placeholder:text-muted-foreground/50 h-12 focus-visible:ring-emerald-500"
            />
          </div>

          <div className="flex items-center justify-between pt-4 border-t border-slate-200 dark:border-white/5">
            <Button type="button" variant="ghost" onClick={onBack} disabled={isSubmitting} className="text-slate-700 hover:text-slate-950 hover:bg-slate-100 dark:text-white/70 dark:hover:text-white dark:hover:bg-white/5">
              <ArrowLeft className="mr-2 w-4 h-4 rtl:rotate-180 rtl:ml-2 rtl:mr-0" />
              {tPkg("back")}
            </Button>
            
            <Button 
              type="submit" 
              disabled={!file || isSubmitting}
              className="bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white h-12 px-8 min-w-[160px] rounded-full shadow-[0_0_20px_rgba(16,185,129,0.3)] hover:shadow-[0_0_30px_rgba(16,185,129,0.5)] transition-all"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="mr-2 w-5 h-5 animate-spin" />
                  {t("submitting")}
                </>
              ) : (
                <>
                  <CheckCircle className="mr-2 w-5 h-5 rtl:ml-2 rtl:mr-0" />
                  {t("submit_order")}
                </>
              )}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
