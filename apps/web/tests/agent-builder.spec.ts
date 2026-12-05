import { expect, test } from "@playwright/test";

test("Agent Studio groups knowledge, setup, and testing", async ({ page }) => {
  const response = await page.goto("/dev/agents");
  test.skip(response?.status() === 404, "Local developer preview is disabled.");

  await expect(
    page.getByRole("heading", { name: "Create your AI assistant" }),
  ).toBeVisible();
  await expect(page.getByRole("tablist", { name: "Agent editor" })).toHaveCount(
    0,
  );
  await page.getByRole("button", { name: "Create an assistant" }).click();
  const create = page.getByRole("form", { name: "Create an AI assistant" });
  const name = create.getByLabel("Agent name");
  await expect(name).toBeFocused();
  await name.fill("Booking assistant");
  await create.getByRole("button", { name: "Create agent" }).click();
  await expect(
    page
      .getByRole("navigation", { name: "Your agents" })
      .getByRole("button", { name: /Booking assistant/ }),
  ).toHaveAttribute("aria-current", "page");
  await expect(
    page.getByRole("tab", { name: "Business knowledge" }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(page.getByLabel("Website URL")).toBeVisible();
  await expect(
    page.getByRole("checkbox", { name: /Share scanned pages/ }),
  ).not.toBeChecked();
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
  await expect(page.getByLabel("AI model")).toBeVisible();
  await expect(
    page.getByRole("combobox", { name: "Personality" }),
  ).toBeVisible();
  await expect(page.getByText("Business context", { exact: true })).toHaveCount(
    0,
  );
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

test("creating an assistant starts a fresh draft", async ({ page }) => {
  const response = await page.goto("/dev/agents");
  test.skip(response?.status() === 404, "Local developer preview is disabled.");

  const original = page
    .getByRole("navigation", { name: "Your agents" })
    .getByRole("button", { name: /Customer support/i });
  const continueSetup = page.getByRole("button", {
    name: "Continue to agent setup",
  });
  const instructions = page.getByLabel("Instructions", { exact: true });
  const customerMessage = page.getByRole("textbox", {
    name: "Customer message",
  });
  const originalInstructions = "Follow the original assistant's policy.";

  await original.click();
  await continueSetup.click();
  await instructions.fill(originalInstructions);
  await page.getByRole("button", { name: "Save and test" }).click();
  await customerMessage.fill("An unsent message for the original assistant");

  const newAgent = page.getByRole("button", { name: "New agent", exact: true });
  const create = page.getByRole("form", { name: "Create an AI assistant" });
  const name = create.getByLabel("Agent name");
  await newAgent.click();
  await expect(customerMessage).toBeHidden();
  await name.fill("Cancelled assistant");
  await create.getByRole("button", { name: "Close new agent form" }).click();
  await expect(customerMessage).toHaveValue(
    "An unsent message for the original assistant",
  );

  await newAgent.click();
  await expect(name).toHaveValue("");
  await name.fill("Fresh assistant");
  await create.getByRole("button", { name: "Create agent" }).click();
  await expect(
    page.getByRole("tab", { name: "Business knowledge" }),
  ).toHaveAttribute("aria-selected", "true");
  await continueSetup.click();
  await expect(page.getByLabel("Agent name")).toHaveValue("Fresh assistant");
  await expect(instructions).toHaveValue("");
  await page.getByRole("tab", { name: "Playground" }).click();
  await expect(customerMessage).toHaveValue("");

  await original.click();
  await continueSetup.click();
  await expect(instructions).toHaveValue(originalInstructions);
});
