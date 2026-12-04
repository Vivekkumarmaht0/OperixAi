import { expect, test } from "@playwright/test";

test("Agent Studio groups knowledge, setup, and testing", async ({ page }) => {
  const response = await page.goto("/dev/agents");
  test.skip(response?.status() === 404, "Local developer preview is disabled.");

  await expect(
    page.getByRole("tab", { name: "Business knowledge" }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(page.getByLabel("Website URL")).toBeVisible();
  await expect(page.getByRole("button", { name: "Upload file" })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Add manually" }),
  ).toBeVisible();
  await expect(
    page.getByText("Saved sources will appear here after you add them."),
  ).toBeVisible();
  await expect(page.getByLabel("Page limit")).toHaveCount(0);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
  await page.getByRole("button", { name: "Continue to agent setup" }).click();
  await expect(page.getByRole("tab", { name: "Agent setup" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.getByRole("tab", { name: "Agent setup" })).toBeFocused();
  await expect(page.getByLabel("AI model")).toBeHidden();
  await page.getByText("Advanced settings", { exact: true }).click();
  await expect(page.getByLabel("AI model")).toBeVisible();
  await page
    .getByLabel("Instructions", { exact: true })
    .fill("Help visitors find opening hours.");
  await page.getByRole("button", { name: "Save and test" }).click();
  await expect(page.getByRole("tab", { name: "Playground" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(
    page.getByRole("textbox", { name: "Customer message" }),
  ).toBeVisible();
});
