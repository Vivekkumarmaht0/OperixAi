import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("local AI Workspace preview supports conversations, report download and mobile history", async ({
  page,
}) => {
  const response = await page.goto("/dev/ai-workspace");
  expect(response?.status()).toBe(200);
  await expect(
    page.getByRole("heading", { name: "Erix", exact: true }),
  ).toBeVisible();
  await page.setViewportSize({ width: 1200, height: 800 });
  const sidebar = page.getByRole("navigation", {
    name: "Conversation history",
  });
  await page.getByRole("button", { name: "Collapse sidebar" }).click();
  await expect(sidebar).toBeHidden();
  await page.getByRole("button", { name: "Expand sidebar" }).click();
  await expect(sidebar).toBeVisible();
  await page.setViewportSize({ width: 360, height: 800 });
  await page.getByRole("button", { name: /Build an AI agent/ }).click();
  await expect(page.getByLabel("Message your business assistant")).toHaveValue(
    /Help me build an AI agent/,
  );
  await page.getByRole("button", { name: /Workspace report/ }).click();
  await expect(page.getByLabel("Message your business assistant")).toHaveValue(
    /Generate a report/,
  );
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByLabel("Message your business assistant")).toHaveValue(
    "",
  );
  await expect(page.getByText(/Sample response ·/)).toBeVisible();
  const messages = page.getByRole("region", { name: "Conversation messages" });
  await expect(
    messages.getByRole("heading", { name: "Where to start" }),
  ).toBeVisible();
  await expect(messages.locator("ul > li")).toHaveCount(3);
  await expect(messages.locator("ol > li")).toHaveCount(3);
  await expect(messages.locator("time")).toHaveCount(0);
  const download = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Download response as report" })
    .click();
  const report = await download;
  expect(report.suggestedFilename()).toBe("operix-report.txt");
  const reportPath = await report.path();
  expect(await readFile(reportPath, "utf8")).not.toMatch(
    /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/,
  );
  await page.getByRole("button", { name: "Open conversation history" }).click();
  const savedConversation = page
    .getByRole("navigation", { name: "Conversation history" })
    .getByRole("button")
    .first();
  expect((await savedConversation.boundingBox())?.height).toBeLessThan(80);
  await page.getByRole("button", { name: "New conversation" }).click();
  await expect(
    page.getByRole("heading", { name: /What would you like/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Open conversation history" }).click();
  await page
    .getByRole("navigation", { name: "Conversation history" })
    .getByRole("button")
    .first()
    .click();
  await expect(page.getByText(/Sample response ·/)).toBeVisible();
  await page.getByRole("button", { name: "Open conversation history" }).click();
  const history = page.getByRole("navigation", {
    name: "Conversation history",
  });
  await history.locator("summary").click();
  await expect(history.getByRole("button", { name: "Rename" })).toBeVisible();
  await page
    .getByRole("dialog", { name: "Conversation history" })
    .getByRole("heading", { name: "Recent chats" })
    .click();
  await expect(history.getByRole("button", { name: "Rename" })).toBeHidden();
  await history.locator("summary").click();
  await history.getByRole("button", { name: "Rename" }).click();
  const rename = page.getByRole("dialog", { name: "Rename chat" });
  await rename.getByLabel("Conversation name").fill("Setup notes");
  await rename.getByRole("button", { name: "Save name" }).click();
  await expect(
    history.getByRole("button", { name: "Setup notes" }),
  ).toBeVisible();
  await history.locator("summary").click();
  const transcript = page.waitForEvent("download");
  await history.getByRole("button", { name: "Download chat" }).click();
  expect((await transcript).suggestedFilename()).toBe("erix-conversation.txt");
  await history.locator("summary").click();
  await history.getByRole("button", { name: "Delete", exact: true }).click();
  const deletion = page.getByRole("dialog", { name: "Delete chat?" });
  await deletion.getByRole("button", { name: "Delete chat" }).click();
  await expect(
    history.getByText("Your conversations will appear here."),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Close conversation history" })
    .click();
  await expect(
    page.getByRole("heading", { name: /What would you like/ }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
});
