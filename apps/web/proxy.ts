import { createServerClient } from "@supabase/ssr";
import { NextRequest, NextResponse } from "next/server";
import { loginPath, requiresSession, sessionName } from "./app/routes";
import { supabaseConfig } from "./app/supabase-config";

export async function proxy(request: NextRequest) {
  if (["POST", "PATCH", "PUT", "DELETE"].includes(request.method)) {
    const origin = request.headers.get("origin");
    if (!origin || origin !== process.env.WEB_ORIGIN) {
      return new NextResponse("Request origin is unavailable.", {
        status: 403,
      });
    }
  }

  const { pathname, search } = request.nextUrl;
  const protectedPage = requiresSession(pathname);
  const authPage = pathname === "/login" || pathname === "/register";
  const config = supabaseConfig();
  const hasSupabaseCookie = Boolean(
    config &&
    request.cookies
      .getAll()
      .some(
        ({ name }) =>
          name === config.cookieOptions.name ||
          name.startsWith(`${config.cookieOptions.name}.`),
      ),
  );
  const refreshed = NextResponse.next();
  const sessionRoute =
    protectedPage ||
    authPage ||
    hasSupabaseCookie ||
    pathname === "/reset-password" ||
    pathname.startsWith("/api/");
  let authenticated = false;
  if (sessionRoute) {
    let hasSession = Boolean(request.cookies.get(sessionName)?.value);
    if (config) {
      const client = createServerClient(config.url, config.key, {
        cookieOptions: config.cookieOptions,
        cookies: {
          getAll: () => request.cookies.getAll(),
          setAll: (values) => {
            for (const { name, value, options } of values) {
              request.cookies.set(name, value);
              refreshed.cookies.set(name, value, options);
            }
          },
        },
      });
      const { data, error } = await client.auth.getClaims();
      hasSession = !error && Boolean(data?.claims?.sub);
      authenticated = hasSession;
    }
    if (
      !hasSession &&
      protectedPage &&
      (request.method === "GET" || request.method === "HEAD")
    ) {
      const target = new URL(
        loginPath(pathname + search),
        process.env.WEB_ORIGIN ?? request.url,
      );
      const response = NextResponse.redirect(target);
      response.headers.set("Cache-Control", "private, no-store");
      refreshed.cookies
        .getAll()
        .forEach((cookie) => response.cookies.set(cookie));
      return response;
    }
    if (authPage && authenticated) {
      const response = NextResponse.redirect(
        new URL("/app", process.env.WEB_ORIGIN ?? request.url),
      );
      response.headers.set("Cache-Control", "private, no-store");
      refreshed.cookies
        .getAll()
        .forEach((cookie) => response.cookies.set(cookie));
      return response;
    }
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const script = ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'"];
  if (process.env.NODE_ENV === "development") script.push("'unsafe-eval'");
  const razorpay = "https://razorpay.com https://*.razorpay.com";
  const policy = [
    "default-src 'self'",
    `script-src ${script.join(" ")}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: ${razorpay}`,
    `connect-src 'self' ${razorpay}`,
    `frame-src ${razorpay}`,
    "object-src 'none'",
    "base-uri 'none'",
    pathname.startsWith("/widget/")
      ? "frame-ancestors https: http:"
      : "frame-ancestors 'none'",
    "form-action 'self'",
  ].join("; ");
  const headers = new Headers(request.headers);
  headers.delete("x-operix-authenticated");
  if (authenticated) headers.set("x-operix-authenticated", "1");
  headers.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers } });
  refreshed.cookies.getAll().forEach((cookie) => response.cookies.set(cookie));
  if (sessionRoute) response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Content-Security-Policy", policy);
  if (process.env.WEB_ORIGIN?.startsWith("https://")) {
    response.headers.set("Strict-Transport-Security", "max-age=31536000");
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
