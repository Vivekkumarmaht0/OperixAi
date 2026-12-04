import { expect, test } from "@playwright/test";

test("local review dashboard explains the agent path without sample metrics", async ({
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
  const guide = page.getByRole("dialog");
  await expect(
    guide.getByRole("heading", { name: "Describe your business" }),
  ).toBeVisible();
  await guide.getByRole("button", { name: "Next" }).click();
  await expect(
    guide.getByRole("heading", { name: "Bring in business knowledge" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(guide).toBeHidden();
  await page.setViewportSize({ width: 360, height: 800 });
  await page.getByRole("button", { name: "Take the guided tour" }).click();
  await expect(guide).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
});
