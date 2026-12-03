import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)!,
    {
      cookieOptions: {
        maxAge: ONE_YEAR_SECONDS,
        path: "/",
        sameSite: "lax",
      },
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => {
              const isDelete = value === "" || options?.maxAge === 0;
              cookieStore.set(name, value, {
                ...options,
                path: options?.path ?? "/",
                sameSite: options?.sameSite ?? "lax",
                maxAge: isDelete
                  ? 0
                  : Math.max(options?.maxAge ?? 0, ONE_YEAR_SECONDS),
              });
            });
          } catch {
            // Ignore when called from a Server Component where cookies cannot be mutated.
          }
        },
      },
    },
  );
}
