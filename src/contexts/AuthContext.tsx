'use client';

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { isSupabaseConfigured } from '@/lib/supabase/configured';
import type { Profile } from '@/types/domain';

interface AuthContextType {
  userId: string | null;
  email: string | null;
  profile: Profile | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  signOut: () => Promise<void>;
  isSigningOut: boolean;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);
const SIGNOUT_STORAGE_EVENT = 'ctg-one:signout';

// The Supabase SDK is loaded on demand (after hydration) so public marketing
// pages do not ship it in their critical JavaScript.
const loadSupabaseClient = () => import('@/lib/supabase/client').then((m) => m.createClient());

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [userId, setUserId] = useState<string | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState(false);
  const signingOut = React.useRef(false);

  const fetchProfile = useCallback(async (uid: string) => {
    if (!isSupabaseConfigured) return null;
    const supabase = await loadSupabaseClient();
    const { data, error } = await supabase.from('profiles').select('*').eq('id', uid).maybeSingle();
    if (error) return null;
    return (data as Profile | null) ?? null;
  }, []);

  const clearIdentity = useCallback(() => {
    setUserId(null);
    setEmail(null);
    setProfile(null);
  }, []);

  useEffect(() => {
    // Marketing routes must remain renderable before Supabase environment
    // variables are provisioned. In that case Auth behaves as signed out.
    if (!isSupabaseConfigured) {
      setIsLoading(false);
      return;
    }

    let mounted = true;
    let unsubscribe: (() => void) | undefined;

    const onOtherTabSignOut = (event: StorageEvent) => {
      if (event.key !== SIGNOUT_STORAGE_EVENT || !event.newValue) return;
      mounted = false;
      clearIdentity();
      window.location.replace('/iniciar-sesion?closed=1');
    };
    window.addEventListener('storage', onOtherTabSignOut);

    const start = async () => {
      const supabase = await loadSupabaseClient();
      if (!mounted) return;

      const bootstrapValidatedIdentity = async () => {
        // getUser() validates the access token with Supabase Auth. Do not use the
        // locally cached session as the initial source of authenticated identity.
        const { data, error } = await supabase.auth.getUser();
        if (!mounted) return;

        if (error || !data.user) {
          clearIdentity();
          setIsLoading(false);
          return;
        }

        setUserId(data.user.id);
        setEmail(data.user.email ?? null);
        const nextProfile = await fetchProfile(data.user.id);
        if (!mounted) return;
        setProfile(nextProfile);
        setIsLoading(false);
      };

      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((event, session) => {
        if (!mounted) return;

        if (event === 'SIGNED_OUT' || !session?.user) {
          clearIdentity();
          setIsLoading(false);
          return;
        }

        // Auth events are emitted by the Supabase client after a session change.
        // Use them for responsive client UI, while protected server routes and the
        // initial bootstrap continue to validate identity independently.
        setUserId(session.user.id);
        setEmail(session.user.email ?? null);
        setIsLoading(false);
        void fetchProfile(session.user.id).then((nextProfile) => {
          if (mounted) setProfile(nextProfile);
        });
      });
      unsubscribe = () => subscription.unsubscribe();

      void bootstrapValidatedIdentity();
    };

    void start().catch(() => {
      if (mounted) {
        clearIdentity();
        setIsLoading(false);
      }
    });

    return () => {
      mounted = false;
      unsubscribe?.();
      window.removeEventListener('storage', onOtherTabSignOut);
    };
  }, [clearIdentity, fetchProfile]);

  const signOut = async () => {
    if (signingOut.current) return;
    signingOut.current = true;
    setIsSigningOut(true);
    setSignOutError(false);
    try {
      if (isSupabaseConfigured) {
        const response = await fetch('/api/auth/signout', {
          method: 'POST', credentials: 'same-origin', cache: 'no-store',
        });
        if (!response.ok) throw new Error('SIGNOUT_FAILED');
      }
      clearIdentity();
      // Notify other tabs without storing credentials or identity data.
      try { window.localStorage.setItem(SIGNOUT_STORAGE_EVENT, String(Date.now()) + ':' + Math.random()); } catch {}
      // A full navigation discards cached protected routes and in-memory auth.
      window.location.replace('/iniciar-sesion?closed=1');
    } catch {
      signingOut.current = false;
      setIsSigningOut(false);
      setSignOutError(true);
    }
  };

  const refreshProfile = async () => {
    if (!userId) return;
    setProfile(await fetchProfile(userId));
  };

  return (
    <AuthContext.Provider
      value={{
        userId,
        email,
        profile,
        isAuthenticated: !!userId,
        isLoading,
        signOut,
        isSigningOut,
        refreshProfile,
      }}
    >
      {children}
      {signOutError && <div role="alert" className="fixed bottom-4 right-4 z-[100] max-w-sm rounded-xl border border-amber-400/40 bg-slate-950 p-4 text-sm text-white">
        No se pudo cerrar la sesión. Comprueba tu conexión y vuelve a intentarlo.
        <button type="button" onClick={() => void signOut()} className="ml-2 underline">Reintentar</button>
      </div>}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
