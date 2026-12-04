import { expect, test } from "@playwright/test";

test("local review dashboard opens directly to workspace metrics", async ({
  page,
}) => {
  const response = await page.goto("/dev/dashboard");
  test.skip(response?.status() === 404, "Local developer preview is disabled.");
  await expect(
    page.getByRole("heading", { name: "Welcome to My Business" }),
  ).toBeVisible();
  await expect(page.getByText("Show sample data")).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Orders", exact: true }),
  ).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("Take the guided tour")).toHaveCount(0);
  await expect(
    page.getByRole("region", { name: "Live workspace counts" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Open Agent Studio" }),
  ).toBeVisible();
  await page.setViewportSize({ width: 360, height: 800 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
  const menu = page.getByRole("button", { name: "Workspace menu" });
  await expect(menu).toHaveText("");
  await expect(menu.locator("svg")).toBeVisible();
  await menu.click();
  const drawer = page.getByRole("dialog", { name: "Business workspace" });
  await expect(drawer).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await expect(menu).toBeFocused();
});
