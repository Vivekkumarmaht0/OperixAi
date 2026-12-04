import { createSign, generateKeyPairSync } from "node:crypto";
import { expect, test } from "@playwright/test";
import { NextRequest } from "next/server";
import { proxy } from "../proxy";

test("a valid Supabase session keeps the user out of sign in and covers private APIs", async () => {
  const original = {
    mode: process.env.AUTH_MODE,
    url: process.env.SUPABASE_URL,
    key: process.env.SUPABASE_PUBLISHABLE_KEY,
    origin: process.env.WEB_ORIGIN,
    fetch: globalThis.fetch,
  };
  const { publicKey, privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });
  const jwk = publicKey.export({ format: "jwk" });
  const header = Buffer.from(
    JSON.stringify({ alg: "RS256", typ: "JWT", kid: "session-test" }),
  ).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      sub: "00000000-0000-4000-8000-000000000001",
      aud: "authenticated",
      role: "authenticated",
      exp: Math.floor(Date.now() / 1000) + 3600,
      iat: Math.floor(Date.now() / 1000),
    }),
  ).toString("base64url");
  const content = `${header}.${payload}`;
  const signature = createSign("RSA-SHA256")
    .update(content)
    .sign(privateKey)
    .toString("base64url");
  const accessToken = `${content}.${signature}`;
  const user = { id: "00000000-0000-4000-8000-000000000001" };
  const session = JSON.stringify({
    access_token: accessToken,
    refresh_token: "test-refresh-token",
    token_type: "bearer",
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    expires_in: 3600,
    user,
  });
  process.env.AUTH_MODE = "supabase";
  process.env.SUPABASE_URL = "https://auth.operix.test";
  process.env.SUPABASE_PUBLISHABLE_KEY = "test-publishable-key";
  process.env.WEB_ORIGIN = "https://operix.test";
  globalThis.fetch = async (input, init) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    if (url.endsWith("/auth/v1/.well-known/jwks.json")) {
      return Response.json({
        keys: [{ ...jwk, kid: "session-test", alg: "RS256", use: "sig" }],
      });
    }
    if (url.includes("/auth/v1/token?grant_type=refresh_token")) {
      return Response.json({
        access_token: accessToken,
        refresh_token: "rotated-refresh-token",
        token_type: "bearer",
        expires_in: 3600,
        user,
      });
    }
    if (url.startsWith("https://auth.operix.test"))
      throw new Error(`Unexpected auth request: ${new URL(url).pathname}`);
    return original.fetch(input, init);
  };
  try {
    const request = (path: string) => {
      const next = new NextRequest(`https://operix.test${path}`);
      next.cookies.set("operix-supabase", session);
      return next;
    };
    const login = await proxy(request("/login"));
    expect(login.status).toBe(307);
    expect(login.headers.get("location")).toBe("https://operix.test/app");
    const api = await proxy(request("/api/knowledge"));
    expect(api.headers.get("cache-control")).toBe("private, no-store");
    expect(api.headers.get("x-middleware-request-x-operix-authenticated")).toBe(
      "1",
    );

    const expired = new NextRequest("https://operix.test/api/knowledge");
    expired.cookies.set(
      "operix-supabase",
      JSON.stringify({
        ...JSON.parse(session),
        expires_at: Math.floor(Date.now() / 1000) - 60,
      }),
    );
    const refreshed = await proxy(expired);
    expect(refreshed.headers.get("cache-control")).toBe("private, no-store");
    const refreshedCookies = refreshed.cookies.getAll();
    expect(
      refreshedCookies.some(({ name }) => name.startsWith("operix-supabase")),
    ).toBe(true);
    const stored = refreshedCookies
      .filter(({ name }) => name.startsWith("operix-supabase"))
      .map(({ value }) => value)
      .join("");
    const decoded = stored.startsWith("base64-")
      ? Buffer.from(stored.slice(7), "base64url").toString()
      : stored;
    expect(decoded).toContain("rotated-refresh-token");

    const forged = new NextRequest("https://operix.test/login", {
      headers: { "x-operix-authenticated": "1" },
    });
    forged.cookies.set(
      "operix-supabase",
      session.replace(accessToken, `${content}.invalid`),
    );
    const denied = await proxy(forged);
    expect(denied.status).toBe(200);
    expect(
      denied.headers.get("x-middleware-request-x-operix-authenticated"),
    ).toBeNull();
  } finally {
    globalThis.fetch = original.fetch;
    for (const [key, value] of [
      ["AUTH_MODE", original.mode],
      ["SUPABASE_URL", original.url],
      ["SUPABASE_PUBLISHABLE_KEY", original.key],
      ["WEB_ORIGIN", original.origin],
    ] as const) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
