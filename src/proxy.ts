import { NextRequest, NextResponse } from "next/server";
import { INSECURE_PAGE, hostnameFromHostHeader, isSecureEnough } from "@/lib/transport";

// Runs on every page request: adds a per-request CSP nonce and security headers.
export function proxy(request: NextRequest) {
  const isDev = process.env.NODE_ENV === "development";

  // Never serve logins or customer data over plain HTTP (except on the computer itself).
  if (!isSecureEnough({
    protocol: request.nextUrl.protocol,
    forwardedProto: request.headers.get("x-forwarded-proto"),
    hostname: hostnameFromHostHeader(request.headers.get("host")), // what the visitor typed, not what we are bound to
    production: process.env.NODE_ENV === "production",
    allowInsecure: process.env.CRM_ALLOW_INSECURE_HTTP === "1",
  })) {
    return new NextResponse(INSECURE_PAGE, {
      status: 403,
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
    });
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");

  const csp = `
    default-src 'self';
    script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""};
    style-src 'self' ${isDev ? "'unsafe-inline'" : `'nonce-${nonce}'`};
    img-src 'self' data:;
    font-src 'self';
    connect-src 'self';
    object-src 'none';
    base-uri 'self';
    form-action 'self';
    frame-ancestors 'none';
  `.replace(/\s{2,}/g, " ").trim();

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("X-Content-Type-Options", "nosniff");
  // "same-origin" (not "no-referrer"): no-referrer makes browsers send Origin: null on
  // form posts, which Next.js's CSRF check correctly rejects.
  response.headers.set("Referrer-Policy", "same-origin");
  response.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  response.headers.set("Cross-Origin-Opener-Policy", "same-origin");
  // Pages hold private customer data: never let a browser or proxy cache them.
  response.headers.set("Cache-Control", "no-store");
  if (!isDev) {
    response.headers.set("Strict-Transport-Security", "max-age=31536000");
  }
  return response;
}

export const config = {
  matcher: [
    {
      source: "/((?!_next/static|_next/image|favicon.ico).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
