import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import createMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing";

const intlMiddleware = createMiddleware(routing);

const PROTECTED_ROUTE_RE =
  /^\/(en|km)\/(admin|instructor|student|change-password)(\/|$)/;

export default function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const protectedMatch = pathname.match(PROTECTED_ROUTE_RE);

  if (protectedMatch && !request.cookies.has("sbu_access")) {
    const locale = protectedMatch[1];
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = `/${locale}/login`;
    loginUrl.search = "";
    return NextResponse.redirect(loginUrl, 307);
  }

  return intlMiddleware(request);
}

export const config = {
  matcher: ["/((?!api|_next|_vercel|.*\\..*).*)"],
};
