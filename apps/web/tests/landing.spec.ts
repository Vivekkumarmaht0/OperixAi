import { expect, test } from "@playwright/test";

test("dashboard, chat, pricing and disclosures work with reduced motion", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const failures: string[] = [];
  page.on("pageerror", (error) => failures.push(error.message));
  await page.goto("/");
  await expect(page).toHaveTitle("Operix AI · AI for business operations");
  const integrations = page.getByRole("region", { name: "Integrations" });
  await expect(integrations.getByRole("listitem")).toHaveText([
    "WhatsApp Business",
    "Website chat",
    "Razorpay",
    "Shopify",
    "Google Workspace",
  ]);
  await expect(integrations.getByRole("heading")).toHaveCount(0);
  await expect(integrations.getByRole("link")).toHaveCount(0);
  await page.getByRole("link", { name: "Try the demo" }).click();
  await expect(page).toHaveURL(/#product-demo$/);
  const dashboard = page.getByRole("region", {
    name: "Interactive dashboard demo",
  });
  await dashboard.getByLabel("Activity period").selectOption("month");
  await expect(dashboard.getByText("486")).toBeVisible();
  await dashboard.getByRole("tab", { name: "Overview" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(dashboard.getByRole("tab", { name: "Inbox" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(dashboard.getByText("AI reply drafted")).toBeVisible();
  await dashboard.getByRole("tab", { name: "Orders" }).click();
  await expect(dashboard.getByText("Payment verified")).toBeVisible();
  await page.getByText("View automation example", { exact: true }).click();
  await expect(page.getByText(/workflow waits for approval/)).toBeVisible();
  const chat = page.getByRole("region", {
    name: "See how an agent could answer your customers.",
  });
  const chatLog = chat.getByRole("log", { name: "Sample conversation" });
  await chatLog.scrollIntoViewIfNeeded();
  await expect(
    chatLog.getByText(/This preview hasn’t contacted/),
  ).toBeVisible();
  await expect(chatLog).toHaveCSS("animation-name", "none");
  await expect(chatLog.getByText("Preparing a reply…")).toHaveCount(0);
  await chat.getByRole("button", { name: "Black shirt in XL?" }).click();
  await expect(chat.getByText("Sample product catalogue")).toBeVisible();
  await chat
    .getByRole("textbox", { name: "Ask the sample assistant" })
    .fill("Can you book a flight?");
  await chat.getByRole("button", { name: "Send sample message" }).click();
  await expect(chat.getByText(/I don’t have that information/)).toBeVisible();
  await chat.getByRole("button", { name: "Reset sample conversation" }).click();
  await expect(chat.getByText("Sample product catalogue")).toHaveCount(0);
  const pricing = page.getByRole("region", {
    name: "Find the right billing period.",
  });
  for (const [tab, cycle] of [
    ["Weekly", "week"],
    ["Monthly", "month"],
    ["Yearly", "year"],
  ]) {
    await pricing.getByRole("tab", { name: tab }).click();
    await expect(
      pricing.getByRole("link", { name: "View pricing details" }),
    ).toHaveAttribute("href", `/pricing?cycle=${cycle}`);
  }
  await page.getByText("What can I use today?", { exact: true }).click();
  await expect(
    page.getByRole("link", { name: "Read the workspace guide" }),
  ).toBeVisible();
  await page
    .getByText("Can I buy a subscription now?", { exact: true })
    .click();
  await expect(
    page.getByRole("link", { name: "Read the workspace guide" }),
  ).toBeHidden();
  expect(failures).toEqual([]);
});

test("landing chat animates and loops until the visitor takes over", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  const log = page.getByRole("log", { name: "Sample conversation" });
  await expect(log.getByText("Sample product catalogue")).toHaveCount(0);
  await log.scrollIntoViewIfNeeded();
  await expect(log).toHaveCSS("animation-name", "op-sample-chat-in");
  await expect(log.getByText("Preparing a reply…")).toBeVisible();
  const catalogue = log.getByText("Sample product catalogue");
  await expect(catalogue).toBeVisible();
  await expect(log.getByText("Sample returns policy")).toBeVisible();
  await expect(log.getByText(/This preview hasn’t contacted/)).toBeVisible();
  await expect(catalogue).toHaveCount(0, { timeout: 6000 });
  await expect(catalogue).toBeVisible();
  const input = page.getByRole("textbox", { name: "Ask the sample assistant" });
  await input.fill("Do you sell books?");
  await input.press("Enter");
  await expect(input).toHaveValue("");
  await expect(log.getByText(/I don’t have that information/)).toBeVisible();
  await expect(log.getByText("Sample product catalogue")).toHaveCount(0);
  await expect(log).toHaveAttribute("aria-live", "polite");
});

test("landing fits narrow, tablet and desktop screens", async ({ page }) => {
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      `${width}px viewport`,
    ).toBeLessThanOrEqual(width);
    await expect(
      page.getByRole("link", { name: "Try the demo" }),
    ).toBeVisible();
    await expect(
      page
        .getByRole("main")
        .getByRole("link", { name: "Explore plans" })
        .first(),
    ).toHaveAttribute("href", "/pricing");
  }
});

test("public page content starts close to the navbar", async ({ page }) => {
  for (const width of [360, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ["/", "/pricing", "/docs", "/login", "/register"]) {
      await page.goto(path);
      const header = page.getByRole("banner");
      const heading = page.getByRole("heading", { level: 1 });
      await expect(heading).toBeVisible();
      const [nav, title] = await Promise.all([
        header.boundingBox(),
        heading.boundingBox(),
      ]);
      const gap = title!.y - (nav!.y + nav!.height);
      expect(gap, `${path} at ${width}px`).toBeGreaterThanOrEqual(0);
      expect(gap, `${path} at ${width}px`).toBeLessThanOrEqual(92);
    }
  }
});

test("hero phrases hold for two seconds and loop without moving the pricing link", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const phrases = page.locator(".op-hero-phrases");
  const pricing = page.getByRole("link", { name: "Explore plans" });
  const initial = await pricing.boundingBox();
  const expected = [
    [50, "ready to answer."],
    [1990, "ready to answer."],
    [2290, "here to guide."],
    [4530, "built to connect."],
    [6770, "ready to grow."],
    [9010, "ready to answer."],
  ] as const;

  for (const [time, phrase] of expected) {
    await phrases.evaluate((node, time) => {
      for (const animation of node.getAnimations({ subtree: true })) {
        animation.pause();
        animation.currentTime = time;
      }
    }, time);
    await expect(phrases.getByText(phrase, { exact: true })).toHaveCSS(
      "opacity",
      "1",
    );
    const visible = await phrases
      .locator("span")
      .evaluateAll(
        (items) =>
          items.filter((item) => getComputedStyle(item).opacity === "1").length,
      );
    expect(visible).toBe(1);
    expect(await pricing.boundingBox()).toEqual(initial);
  }

  await expect(
    page.getByRole("checkbox", { name: "Pause headline animation" }),
  ).toHaveCount(0);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(phrases.getByText("ready to answer.")).toHaveCSS("opacity", "1");
  await expect(phrases.getByText("ready to grow.")).toHaveCSS("opacity", "0");
  await expect(
    page.getByRole("heading", { name: "Your business, ready to answer." }),
  ).toBeVisible();
});
