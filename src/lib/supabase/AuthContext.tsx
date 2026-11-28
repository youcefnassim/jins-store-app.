"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { User } from "@supabase/supabase-js";
import { useRouter } from "next/navigation";

interface Profile {
  name?: string;
  email?: string;
  role: string;
  points: number;
}

interface AuthContextType {
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  refreshAuth: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  profile: null,
  loading: true,
  refreshAuth: async () => {},
  logout: async () => {},
});

export const useAuth = () => useContext(AuthContext);

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  const loadAuthState = useCallback(async () => {
    const res = await fetch('/api/auth/me', { cache: 'no-store' });
    return (await res.json()) as { user?: User | null; profile?: Profile | null };
  }, []);

  const refreshAuth = useCallback(async () => {
    try {
      const data = await loadAuthState();
      setUser(data.user ?? null);
      setProfile(data.profile ?? null);
    } catch {
      setUser(null);
      setProfile(null);
    } finally {
      setLoading(false);
    }
  }, [loadAuthState]);

  useEffect(() => {
    let cancelled = false;
    loadAuthState()
      .then((data) => {
        if (!cancelled) {
          setUser(data.user ?? null);
          setProfile(data.profile ?? null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setUser(null);
          setProfile(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [loadAuthState]);

  const logout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    setUser(null);
    setProfile(null);
    const match = typeof window !== 'undefined' ? window.location.pathname.match(/^\/(fr|ar|en)/) : null;
    const currentLocale = match ? match[1] : 'fr';
    router.push(`/${currentLocale}/auth/login`);
    router.refresh();
  };

  return (
    <AuthContext.Provider value={{ user, profile, loading, refreshAuth, logout }}>
      {children}
    </AuthContext.Provider>
  );
};
