import { createServerClient, type CookieMethodsServer } from "@supabase/ssr";
import type { Database } from "@/types/database";

type CookieToSet = Parameters<NonNullable<CookieMethodsServer["setAll"]>>[0];
type CookieHeaders = Parameters<NonNullable<CookieMethodsServer["setAll"]>>[1];
import { NextResponse, type NextRequest } from "next/server";

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  // Keep middleware and the server/browser clients aligned. If the deployment
  // uses the legacy anon-key variable, auth refresh must still run here.
  if (!supabaseUrl || !supabaseKey) {
    return response;
  }

  const supabase = createServerClient<Database, "eschool">(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: CookieToSet, headersToSet: CookieHeaders) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options)
        );
        Object.entries(headersToSet).forEach(([name, value]) =>
          response.headers.set(name, value)
        );
      }
    }
  });

  try {
    await Promise.race([
      supabase.auth.getUser(),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("Auth middleware refresh timed out")), 3000)
      )
    ]);
  } catch (error) {
    console.error("E-School middleware auth refresh failed:", error);
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map|woff|woff2|ttf)$).*)"
  ]
};
