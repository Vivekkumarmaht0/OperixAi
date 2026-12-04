import { expect, test } from "@playwright/test";
import { businessServices } from "../app/routes";

const publicPages = [
  ["/", "Your business, ready to answer."],
  ["/features", "Features"],
  ["/solutions", "Solutions"],
  ["/integrations", "Integrations"],
  ["/pricing", "Pricing"],
  ["/about", "About Operix AI"],
  ["/contact", "Contact"],
  ["/docs", "Documentation"],
  ["/login", "Sign in to Operix AI"],
  ["/register", "Create an account"],
] as const;

test("public interior pages fit compact and desktop viewports and share resource links", async ({
  page,
}) => {
  for (const width of [320, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [path, heading] of publicPages.slice(1)) {
      await page.goto(path);
      await expect(
        page.getByRole("heading", { level: 1, name: heading }),
      ).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
        `${path} at ${width}px`,
      ).toBeLessThanOrEqual(width);
      await expect(
        page
          .getByRole("contentinfo")
          .getByRole("link", { name: "Product demo" }),
      ).toHaveAttribute("href", "/#product-demo");
    }
  }
  await page.goto("/contact");
  await page.getByRole("link", { name: "Open documentation" }).click();
  await page
    .getByRole("navigation", { name: "On this page" })
    .getByRole("link", { name: "Team access" })
    .click();
  await expect(page).toHaveURL(/\/docs#team-access$/);
  await expect(
    page.getByRole("heading", { name: "Team access" }),
  ).toBeVisible();
});

test("visitors can browse the public site and use the mobile menu", async ({
  page,
}) => {
  for (const [path, heading] of publicPages) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(200);
    await expect(
      page.getByRole("heading", { level: 1, name: heading }),
    ).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      path,
    ).toBeLessThanOrEqual(360);
  }
  await page.goto("/");
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page
    .getByRole("navigation", { name: "Product" })
    .getByRole("link", { name: "Pricing" })
    .click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Pricing" }),
  ).toBeVisible();
  await expect(
    page.getByText(/^(Subscriptions are|Checkout is) currently unavailable\.$/),
  ).toBeVisible();
  const periods = page.getByRole("navigation", { name: "Billing period" });
  await periods.getByRole("link", { name: "Yearly" }).click();
  await expect(page).toHaveURL(/\/pricing\?cycle=year$/);
  await expect(periods.getByRole("link", { name: "Yearly" })).toHaveAttribute(
    "aria-current",
    "page",
  );

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  const navigation = page.getByRole("navigation", { name: "Product" });
  await navigation.getByText("Product", { exact: true }).click();
  await navigation.getByRole("link", { name: "AI Agents" }).click();
  await expect(page).toHaveURL(/\/features#ai-agents$/);
  await expect(
    page.getByRole("heading", { name: "Planned AI agents" }),
  ).toBeVisible();
});

test("signed-out visitors are redirected from every private business route", async ({
  page,
  request,
}) => {
  const paths = [
    "/checkout",
    "/onboarding",
    "/app/settings",
    "/app/billing",
    ...Array.from(businessServices.keys(), (service) => `/app/${service}`),
  ];
  for (const path of paths) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status(), path).toBe(307);
    await page.goto(path);
    const current = new URL(page.url());
    expect(current.pathname, path).toBe("/login");
    expect(current.searchParams.get("next"), path).toBe(path);
  }
  expect((await page.goto("/admin"))?.status()).toBe(404);
});

test("sign-in accepts only internal destinations and blocks foreign form origins", async ({
  page,
  request,
}) => {
  await page.goto("/login?next=%2F%2Fexample.com");
  await expect(page.locator('input[name="next"]')).toHaveValue("/app/settings");
  const response = await request.post("/app/settings", {
    headers: { origin: "https://example.com" },
  });
  expect(response.status()).toBe(403);
});

test("a workspace owner can open billing but cannot access paid or admin services", async ({
  page,
}) => {
  const password = process.env.SANDBOX_OWNER_PASSWORD;
  if (!password) throw new Error("Missing sandbox owner password.");
  const selection = "/checkout?plan=9bccfeb0-9c33-49cb-924f-f8b1224c4be0";
  await page.goto(selection);
  expect(new URL(page.url()).searchParams.get("next")).toBe(selection);
  await page.getByLabel("Email address").fill("owner@example.com");
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(
    (url) => url.pathname + url.search === selection,
  );
  await expect(
    page.getByText("Checkout is currently unavailable."),
  ).toBeVisible();
  await expect(
    page.getByText(/The selected plan is unavailable/),
  ).toBeVisible();

  await page.goto("/app");
  await expect(
    page.getByRole("heading", { name: "Welcome to Operix AI" }),
  ).toBeVisible();
  await page.goto("/app/settings");
  await expect(
    page.getByRole("heading", { name: "Account settings" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Billing", exact: true }).click();
  await page.waitForURL("**/app/billing?workspace=*");
  const workspace = new URL(page.url()).searchParams.get("workspace");
  await expect(page).toHaveURL(
    (url) =>
      url.pathname === "/app/billing" &&
      url.searchParams.get("workspace") === workspace,
  );
  await expect(
    page.getByText("Subscription management is currently unavailable."),
  ).toBeVisible();
  await page.goto(`/app/dashboard?workspace=${workspace}`);
  await expect(page).toHaveURL(
    (url) =>
      url.pathname === "/app/billing" &&
      url.searchParams.get("workspace") === workspace,
  );
  for (const path of [
    ...Array.from(businessServices.keys())
      .filter(
        (service) =>
          !["dashboard", "business", "integrations"].includes(service),
      )
      .map((service) => `/app/${service}`),
  ]) {
    await page.goto(path);
    await expect(
      page.getByText("A verified subscription is required."),
    ).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      path,
    ).toBeLessThanOrEqual(360);
  }
  expect((await page.goto("/admin"))?.status()).toBe(404);
});

test("a cookie alone cannot unlock a protected route", async ({
  page,
  context,
  baseURL,
}) => {
  if (!baseURL) throw new Error("Missing sandbox URL.");
  await context.addCookies([
    { name: "operix_session", value: "invalid-session", url: baseURL },
  ]);
  await page.goto("/checkout");
  await expect(
    page.getByRole("heading", { name: "Sign in to Operix AI" }),
  ).toBeVisible();
});

test("published pricing shows nine matched plans and the correct quota cadence", async ({
  page,
}) => {
  await page.goto("/pricing");
  const periods = page.getByRole("navigation", { name: "Billing period" });
  await expect(periods.getByRole("link", { name: "Monthly" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  const matrix = [
    [
      "Monthly",
      [
        ["Starter", "499", "500", "1"],
        ["Growth", "1,499", "2,000", "3"],
        ["Professional", "3,999", "6,000", "10"],
      ],
    ],
    [
      "Weekly",
      [
        ["Starter", "129", "115", "1"],
        ["Growth", "379", "460", "3"],
        ["Professional", "999", "1,380", "10"],
      ],
    ],
    [
      "Yearly",
      [
        ["Starter", "4,790", "500", "1"],
        ["Growth", "14,390", "2,000", "3"],
        ["Professional", "38,390", "6,000", "10"],
      ],
    ],
  ] as const;
  for (const [period, plans] of matrix) {
    await periods.getByRole("link", { name: period }).click();
    for (const [name, price, replies, agents] of plans) {
      const card = page
        .getByRole("article")
        .filter({ has: page.getByRole("heading", { name, exact: true }) });
      await expect(card.getByText(`₹${price}`, { exact: true })).toBeVisible();
      await expect(
        card.getByText(
          `${replies} per ${period === "Weekly" ? "week" : "month"}`,
          { exact: true },
        ),
      ).toBeVisible();
      await expect(card.getByText(agents, { exact: true })).toBeVisible();
    }
  }
  await expect(
    page.getByText("Save ₹3,598 compared with 12 monthly payments."),
  ).toBeVisible();
  await expect(page.getByText(/per year, billed upfront/)).toHaveCount(3);
});

test("password reset requires a verified recovery callback", async ({
  page,
}) => {
  await page.goto("/forgot-password");
  await expect(
    page.getByRole("heading", { name: "Reset your password" }),
  ).toBeVisible();
  await page.goto("/reset-password");
  await expect(
    page.getByText("Open a valid password reset link to continue."),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Update password" }),
  ).toHaveCount(0);
  await page.goto(
    "/auth/callback?token_hash=invalid&type=recovery&next=//example.com",
  );
  await expect(page).toHaveURL(
    (url) =>
      url.pathname === "/login" && url.searchParams.get("error") === "callback",
  );
});
