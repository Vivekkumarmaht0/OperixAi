import { expect, test } from "@playwright/test";

test("Agent Studio preview saves drafts, tests agents and preserves published versions", async ({
  page,
}) => {
  await page.goto("/dev/agents");
  await expect(
    page.getByRole("heading", { name: "Agent Studio", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Continue to agent setup" }).click();
  await page.getByText("Advanced settings", { exact: true }).click();
  await page
    .getByLabel("Personality", { exact: true })
    .fill("Warm and patient");
  await page
    .getByLabel("Instructions", { exact: true })
    .fill("Answer questions about shop hours.");
  await page.getByLabel("Communication language").selectOption("Telugu");
  await page
    .getByRole("button", { name: "Save and test", exact: true })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: "Draft saved." }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Publish version", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirm publish", exact: true })
    .click();
  await expect(page.getByText("Published v1", { exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "Agent setup" }).click();
  await page.getByText("Advanced settings", { exact: true }).click();
  await page
    .getByLabel("Personality", { exact: true })
    .fill("Brief and practical");
  await page
    .getByRole("button", { name: "Save and test", exact: true })
    .click();
  await page.getByRole("tab", { name: "History", exact: true }).click();
  await page.getByText("Version 1", { exact: true }).click();
  await expect(
    page.getByText("Warm and patient", { exact: true }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Playground", exact: true }).click();
  await page
    .getByLabel("Customer message", { exact: true })
    .fill("What time do you open?");
  await page.getByRole("button", { name: "Test agent", exact: true }).click();
  await expect(page.getByText(/Sample response ·/)).toBeVisible();
  await page.getByRole("tab", { name: "History", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Successful tests", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Activate", exact: true }),
  ).toBeVisible();
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 950 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      String(width),
    ).toBeLessThanOrEqual(width);
  }
});
