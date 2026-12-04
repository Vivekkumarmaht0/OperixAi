import { expect, test } from "@playwright/test";

test("mobile navigation traps focus, closes on Escape, and follows pricing", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/");
  const menu = page.getByRole("button", { name: "Menu", exact: true });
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
  await field.fill("local-form-probe");
  await page.getByRole("button", { name: "Show characters" }).click();
  await expect(field).toHaveAttribute("type", "text");
  await expect(field).toHaveValue("local-form-probe");
  await page.getByRole("button", { name: "Hide characters" }).click();
  await expect(field).toHaveAttribute("type", "password");
});
