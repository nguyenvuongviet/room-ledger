import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

let browserClient: SupabaseClient | null = null;

export function createClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const key = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)!;

  const options = {
    cookieOptions: {
      maxAge: ONE_YEAR_SECONDS,
      path: "/",
      sameSite: "lax" as const,
    },
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  };

  if (typeof window === "undefined") {
    return createBrowserClient(url, key, options);
  }

  if (!browserClient) {
    browserClient = createBrowserClient(url, key, options);
  }

  return browserClient;
}
