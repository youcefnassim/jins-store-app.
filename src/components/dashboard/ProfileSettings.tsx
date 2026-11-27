"use client";

import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { User, Lock, Loader2, Save, Award, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/supabase/AuthContext";

export function ProfileSettings() {
  const { user, profile } = useAuth();
  const [name, setName] = useState(profile?.name || "");
  const [loading, setLoading] = useState(false);

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return toast.error("Le nom ne peut pas être vide");

    setLoading(true);
    try {
      const res = await fetch('/api/user/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Échec de la mise à jour");

      toast.success("Profil mis à jour avec succès !");
      // Trigger instant UI update by reloading window state smoothly
      setTimeout(() => {
        window.location.reload();
      }, 600);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erreur lors de la mise à jour");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Edit Profile Info Form */}
      <Card className="glass-card border-black/10 dark:border-white/10 shadow-md">
        <CardHeader>
          <CardTitle className="text-xl text-slate-900 dark:text-white flex items-center gap-2">
            <User className="w-5 h-5 text-primary" />
            Informations du Profil
          </CardTitle>
          <CardDescription>
            Gérez vos coordonnées et votre nom d&apos;affichage public sur la boutique.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleUpdateProfile} className="space-y-4 max-w-lg">
            <div>
              <label className="text-xs font-semibold text-slate-800 dark:text-slate-400 mb-1.5 block">Adresse E-mail (Identifiant)</label>
              <Input value={user?.email || ""} disabled className="opacity-70 bg-slate-100 dark:bg-black/30 cursor-not-allowed text-slate-900 dark:text-white" />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-900 dark:text-slate-300 mb-1.5 block">Nom complet / Pseudo</label>
              <Input 
                value={name} 
                onChange={(e) => setName(e.target.value)} 
                placeholder="Entrez votre nom" 
                className="bg-white dark:bg-black/40"
              />
            </div>
            <Button 
              type="submit" 
              disabled={loading || name === profile?.name} 
              className="w-full sm:w-auto bg-primary hover:bg-primary/90 font-bold rounded-xl flex items-center gap-2"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>Enregistrer les modifications</span>
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
