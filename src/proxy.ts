import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

function getSafeNext(raw: string | null): string | null {
  if (!raw) return null;
  if (raw.startsWith("/") && !raw.startsWith("//")) {
    return raw;
  }
  return null;
}

const DEAD_SESSION_ERROR_CODES = new Set([
  "refresh_token_not_found",
  "refresh_token_already_used",
  "session_expired",
  "session_not_found",
  "bad_jwt",
]);

function isDeadSessionError(
  error: { status?: number; code?: string } | null | undefined,
): boolean {
  if (!error) return false;
  if (error.code && DEAD_SESSION_ERROR_CODES.has(error.code)) {
    return true;
  }
  return error.status === 400 || error.status === 401 || error.status === 403;
}

function expireStaleSupabaseCookies(
  request: NextRequest,
  response: NextResponse,
): void {
  for (const cookie of request.cookies.getAll()) {
    if (cookie.name.startsWith("sb-")) {
      response.cookies.set(cookie.name, "", {
        path: "/",
        maxAge: 0,
        sameSite: "lax",
      });
    }
  }
}

export async function proxy(request: NextRequest) {
  // Skip auth roundtrip for Next.js router prefetch requests
  if (
    request.headers.get("next-router-prefetch") === "1" ||
    request.headers.get("purpose") === "prefetch"
  ) {
    return NextResponse.next();
  }

  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          const oneYear = 60 * 60 * 24 * 365;
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          supabaseResponse = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) => {
            const isDelete = value === "" || options?.maxAge === 0;
            supabaseResponse.cookies.set(name, value, {
              ...options,
              path: options?.path ?? "/",
              sameSite: options?.sameSite ?? "lax",
              maxAge: isDelete
                ? 0
                : Math.max(options?.maxAge ?? 0, oneYear),
            });
          });
        },
      },
    },
  );

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  const deadSession = isDeadSessionError(userError);

  // Only fall back to cached session on genuine transient/network errors (5xx / timeout),
  // NEVER on invalid/expired/missing refresh tokens (400/401/403).
  let effectiveUser = user;
  if (!effectiveUser && userError && !deadSession) {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    effectiveUser = session?.user ?? null;
  }

  if (!effectiveUser && deadSession) {
    expireStaleSupabaseCookies(request, supabaseResponse);
  }

  const { pathname, search } = request.nextUrl;

  if (!effectiveUser && pathname !== "/login") {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    const target = `${pathname}${search}`;
    if (target && target !== "/") {
      url.searchParams.set("next", target);
    }
    const redirectResponse = NextResponse.redirect(url);
    for (const cookie of supabaseResponse.cookies.getAll()) {
      redirectResponse.cookies.set(cookie);
    }
    if (deadSession) {
      expireStaleSupabaseCookies(request, redirectResponse);
    }
    return redirectResponse;
  }

  if (effectiveUser && pathname === "/login") {
    const safeNext = getSafeNext(request.nextUrl.searchParams.get("next"));
    const url = new URL(safeNext ?? "/", request.url);
    const redirectResponse = NextResponse.redirect(url);
    for (const cookie of supabaseResponse.cookies.getAll()) {
      redirectResponse.cookies.set(cookie);
    }
    return redirectResponse;
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for:
     * - api/ (API routes handle their own auth)
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico, sw.js, manifest.webmanifest
     * - common static image/font assets
     */
    "/((?!api/|music/|_next/static|_next/image|favicon\\.ico|sw\\.js|manifest\\.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2?|mp3|ogg|wav|m4a)$).*)",
  ],
};
