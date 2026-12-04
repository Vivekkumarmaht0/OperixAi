import { expect, test } from "@playwright/test";

test("Ori answers common questions and offers a route to support", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await page.goto("/");
  const launcher = page.getByRole("button", { name: "Ask Ori" });
  await launcher.focus();
  await page.keyboard.press("Enter");
  const chat = page.getByRole("dialog", { name: "Ori", exact: true });
  await expect(chat).toBeVisible();
  const box = await chat.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(320);

  await chat.getByRole("button", { name: "What plans are available?" }).click();
  await expect(
    chat.getByRole("status").filter({ hasText: "Thinking" }),
  ).toBeVisible();
  await expect(
    chat.getByRole("link", { name: "Compare plans" }),
  ).toHaveAttribute("href", "/pricing");
  const question = chat.getByRole("textbox", { name: "Ask about Operix" });
  await expect(question).toBeFocused();
  await expect(chat.getByText(/refreshes its reply allowance/)).toBeVisible();
  await expect(chat.getByText(/public help topics/)).toHaveCount(0);
  await question.fill("I forgot my password");
  await question.press("Enter");
  await expect(
    chat.getByRole("link", { name: "Reset your password" }),
  ).toBeVisible();
  await expect(question).toHaveValue("");

  await question.fill("What is the weather today?");
  await chat.getByRole("button", { name: "Send question to Ori" }).click();
  await expect(chat.getByRole("link", { name: "Get more help" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(chat).toBeHidden();
  await expect(launcher).toBeFocused();

  await launcher.click();
  await expect(chat.getByText("What is the weather today?")).toBeVisible();
  await chat.getByRole("button", { name: "Clear Ori conversation" }).click();
  await expect(chat.getByText("What is the weather today?")).toHaveCount(0);
  await chat.getByRole("button", { name: "How do I build an agent?" }).click();
  await chat.getByRole("link", { name: "Read the agent setup guide" }).click();
  await expect(page).toHaveURL(/\/docs#first-agent$/);
  await expect(chat).toBeHidden();
});
