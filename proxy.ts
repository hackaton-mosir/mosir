import { NextResponse, type NextRequest } from "next/server";

/** Optimistic navigation check; route handlers still verify signed sessions and roles. */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isDev = pathname === "/dev" || pathname.startsWith("/dev/")
    || pathname === "/api/v1/dev" || pathname.startsWith("/api/v1/dev/");

  if (isDev && process.env.DEV_MODULES !== "1") {
    return new NextResponse("Not Found", { status: 404 });
  }

  const isLogin = pathname === "/panel/logowanie" || pathname === "/panel/logowanie/";
  const needsSession = (pathname === "/panel" || pathname.startsWith("/panel/")) && !isLogin
    || pathname === "/dyspozytor" || pathname.startsWith("/dyspozytor/");

  if (needsSession && !request.cookies.get("session")?.value) {
    return NextResponse.redirect(new URL("/panel/logowanie", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/dev/:path*", "/api/v1/dev/:path*", "/panel/:path*", "/dyspozytor/:path*"],
};
