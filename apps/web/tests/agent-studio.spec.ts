import { expect, test } from "@playwright/test";

test("Agent Studio preview saves drafts, tests agents and preserves published versions", async ({
  page,
}) => {
  await page.goto("/dev/agents");
  await expect(
    page.getByRole("heading", { name: "Agent Studio", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Collapse sidebar" }).click();
  await expect(
    page.getByRole("navigation", { name: "Your agents" }),
  ).toBeHidden();
  await page.getByRole("button", { name: "Expand sidebar" }).click();
  await expect(
    page.getByRole("navigation", { name: "Your agents" }),
  ).toBeVisible();
  const actions = page.getByLabel("Agent actions");
  const existing = page
    .getByRole("navigation", { name: "Your agents" })
    .getByRole("button", { name: /Customer support/ });
  await expect(existing).not.toHaveAttribute("aria-current", "page");
  await expect(actions).toHaveCount(0);
  await existing.click();
  await expect(existing).toHaveAttribute("aria-current", "page");
  const knowledge = page.getByRole("tab", { name: "Business knowledge" });
  const continueToSetup = page.getByRole("button", {
    name: "Continue to agent setup",
  });
  await expect(knowledge).toHaveAttribute("aria-selected", "true");
  await continueToSetup.click();
  await existing.click();
  await expect(knowledge).toHaveAttribute("aria-selected", "true");
  await continueToSetup.click();
  const publish = page.getByRole("button", {
    name: "Publish Version",
    exact: true,
  });
  await actions.click();
  await expect(publish).toBeVisible();
  await expect(page.locator(".studio-action-list > button")).toHaveText([
    "Publish Version",
    "Pause",
    "Delete agent",
  ]);
  await page
    .getByRole("heading", { name: "Agent Studio", exact: true })
    .click();
  await expect(publish).toBeHidden();
  await page
    .getByRole("combobox", { name: "Personality" })
    .selectOption({ label: "Warm & patient" });
  const instructions = page.getByLabel("Instructions", { exact: true });
  await instructions.fill("Help visitors.");
  await page.getByRole("button", { name: "Improve with AI" }).click();
  await expect(page.getByText("Suggested instructions")).toBeVisible();
  await expect(instructions).toHaveValue("Help visitors.");
  await page.getByRole("button", { name: "Use suggestion" }).click();
  await expect(instructions).toHaveValue(/approved business knowledge/);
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
  await actions.click();
  await publish.click();
  await page
    .getByRole("button", { name: "Confirm publish", exact: true })
    .click();
  await expect(page.getByText("Published v1", { exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "Agent setup" }).click();
  await page
    .getByRole("combobox", { name: "Personality" })
    .selectOption({ label: "Direct & practical" });
  await page
    .getByRole("button", { name: "Save and test", exact: true })
    .click();
  await page.getByRole("tab", { name: "History", exact: true }).click();
  await page.getByText("Version 1", { exact: true }).click();
  await expect(
    page.getByText("Warm and patient with customers.", { exact: true }),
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
  await actions.click();
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await actions.click();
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
  await page.getByRole("button", { name: "Back to Agent Studio" }).click();
  await expect(
    page.getByRole("heading", { name: "Create your AI assistant" }),
  ).toBeVisible();
  await existing.click();
  await expect(knowledge).toHaveAttribute("aria-selected", "true");
  await continueToSetup.click();
  await expect(page.getByRole("combobox", { name: "Personality" })).toHaveValue(
    "Brief, practical and focused on next steps.",
  );
});
