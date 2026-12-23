// Lightweight flag, kept separate from the Supabase browser client so that
// importing it does not pull the Supabase SDK into the initial bundle.
export const isSupabaseConfigured =
  !!process.env.NEXT_PUBLIC_SUPABASE_URL && !!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
