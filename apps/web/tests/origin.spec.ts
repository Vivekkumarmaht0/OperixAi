import { expect, test } from "@playwright/test";
import { NextRequest } from "next/server";
import { proxy } from "../proxy";

test("workspace mutations require the exact configured browser origin", async () => {
  const origin = "https://operix.example.com";
  const previous = process.env.WEB_ORIGIN;
  process.env.WEB_ORIGIN = origin;
  try {
    for (const method of ["POST", "PATCH", "DELETE"]) {
      for (const value of [undefined, "https://other.example.com", "null"]) {
        const headers = new Headers();
        if (value) headers.set("origin", value);
        expect(
          (await proxy(new NextRequest(origin, { method, headers }))).status,
        ).toBe(403);
      }
    }
    const accepted = await proxy(
      new NextRequest(origin, { method: "POST", headers: { origin } }),
    );
    expect(accepted.status).toBe(200);
    expect(accepted.headers.get("strict-transport-security")).toContain(
      "max-age",
    );
    const first = accepted.headers.get("content-security-policy");
    expect(first).toContain("'nonce-");
    expect(first).toContain("frame-ancestors 'none'");
    const widget = await proxy(new NextRequest(`${origin}/widget/123`));
    expect(widget.headers.get("content-security-policy")).toContain(
      "frame-ancestors https: http:",
    );
    expect(
      (await proxy(new NextRequest(origin))).headers.get(
        "content-security-policy",
      ),
    ).not.toBe(first);
  } finally {
    if (previous === undefined) delete process.env.WEB_ORIGIN;
    else process.env.WEB_ORIGIN = previous;
  }
});
