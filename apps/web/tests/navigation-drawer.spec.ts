import { expect, test } from "@playwright/test";

test("public navigation returns on upward scroll on desktop and mobile", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    const header = page.getByRole("banner");
    await expect(header).toBeInViewport();
    await page.evaluate(() => window.scrollTo(0, 640));
    await expect(header).toHaveAttribute("data-hidden", "true");
    await expect(header).not.toBeInViewport();
    await page.evaluate(() => window.scrollTo(0, 420));
    await expect(header).toHaveAttribute("data-hidden", "false");
    await expect(header).toBeInViewport();
  }
});

test("desktop navigation is centered and hover leaves links free of underlines", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  const header = page.getByRole("banner");
  const nav = header.getByRole("navigation", { name: "Product" });
  const bar = await header.boundingBox();
  const menu = await nav.boundingBox();
  expect(menu!.x + menu!.width / 2).toBeCloseTo(bar!.x + bar!.width / 2, 0);
  const labels = await nav
    .locator(":scope > a, :scope > details > summary")
    .evaluateAll((items) =>
      items.map((item) => {
        const bounds = item.getBoundingClientRect();
        return bounds.y + bounds.height / 2;
      }),
    );
  expect(labels).toHaveLength(5);
  expect(Math.max(...labels) - Math.min(...labels)).toBeLessThan(1);

  for (const link of [
    nav.getByRole("link", { name: "Pricing" }),
    header.getByRole("link", { name: "Sign in" }),
    page.getByRole("link", { name: "Explore plans" }),
    page.getByRole("contentinfo").getByRole("link", { name: "Pricing" }),
  ]) {
    await link.hover();
    await expect(link).toHaveCSS("text-decoration-line", "none");
  }
});

test("mobile navigation traps focus, closes on Escape, and follows pricing", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/");
  const menu = page.getByRole("button", { name: "Menu", exact: true });
  await expect(menu).toHaveText("");
  await expect(menu.locator("svg")).toBeVisible();
  await menu.focus();
  await page.keyboard.press("Enter");
  const drawer = page.getByRole("dialog", { name: "Explore Operix AI" });
  await expect(drawer).toBeVisible();
  await expect(
    drawer.getByRole("button", { name: "Close explore operix ai" }),
  ).toBeFocused();
  await expect(page.locator("html")).toHaveCSS("overflow-y", "hidden");
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await expect(menu).toBeFocused();
  await menu.click();
  await drawer.getByRole("link", { name: "Pricing", exact: true }).click();
  await expect(page).toHaveURL(/\/pricing$/);
  await expect(drawer).toBeHidden();
});

test("password visibility preserves the field value", async ({ page }) => {
  await page.goto("/login");
  const field = page.getByLabel("Password", { exact: true });
  await field.click();
  await expect(field).toHaveCSS("outline-style", "none");
  await page.keyboard.press("Shift+Tab");
  const email = page.getByLabel("Email address");
  await expect(email).toBeFocused();
  await expect(email).toHaveCSS("outline-style", "solid");
  await field.fill("local-form-probe");
  await page.getByRole("button", { name: "Show characters" }).click();
  await expect(field).toHaveAttribute("type", "text");
  await expect(field).toHaveValue("local-form-probe");
  await page.getByRole("button", { name: "Hide characters" }).click();
  await expect(field).toHaveAttribute("type", "password");
});
