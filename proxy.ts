import { NextResponse, type NextRequest } from "next/server";
import { requireStaff } from "@/src/server/session";
import { DomainError } from "@/src/core/errors";
import { sanitizeNext } from "@/lib/auth-next";

/** Optimistic navigation check; route handlers still verify signed sessions and roles. */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isDev = pathname === "/dev" || pathname.startsWith("/dev/")
    || pathname === "/api/v1/dev" || pathname.startsWith("/api/v1/dev/");

  if (isDev && process.env.DEV_MODULES !== "1") {
    return new NextResponse("Not Found", { status: 404 });
  }

  const isLogin = pathname === "/panel/logowanie" || pathname === "/panel/logowanie/";
  const isPasswordPage = pathname.startsWith("/panel/haslo/") || pathname === "/panel/logowanie/reset" || pathname === "/panel/logowanie/reset/";
  const needsSession = (pathname === "/panel" || pathname.startsWith("/panel/")) && !isLogin && !isPasswordPage
    || pathname === "/dyspozytor" || pathname.startsWith("/dyspozytor/");

  if (isLogin && request.cookies.get("session")?.value) {
    // Only the login navigation needs a DB check, so a revoked cookie cannot trap the user.
    try {
      await requireStaff(request);
      return NextResponse.redirect(new URL(sanitizeNext(request.nextUrl.searchParams.get("next")), request.url));
    } catch (error) {
      if (!(error instanceof DomainError) || error.code !== "unauthorized") throw error;
      const response = NextResponse.next();
      response.cookies.delete("session");
      return response;
    }
  }
  if (needsSession && !request.cookies.get("session")?.value) {
    const login = new URL("/panel/logowanie", request.url);
    login.searchParams.set("next", sanitizeNext(pathname + request.nextUrl.search));
    return NextResponse.redirect(login);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/dev/:path*", "/api/v1/dev/:path*", "/panel/:path*", "/dyspozytor/:path*"],
};
