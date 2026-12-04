import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";

async function signIn(page: Page, account: "owner" | "staff") {
  const password = process.env[`SANDBOX_${account.toUpperCase()}_PASSWORD`];
  if (!password) throw new Error(`Missing sandbox password for ${account}.`);
  await page.goto("/login?next=%2Fapp%2Fsettings");
  await expect(page.getByText("Local sandbox", { exact: true })).toBeVisible();
  await page.getByLabel("Email address").fill(`${account}@example.com`);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Account settings", exact: true }),
  ).toBeVisible();
}

async function createWorkspace(page: Page, name: string) {
  const session = (await page.context().cookies()).find(
    (cookie) => cookie.name === "operix_session",
  );
  if (!session) throw new Error("Missing sandbox session");
  const response = await page.request.post(
    "http://api:8100/api/v1/workspaces",
    {
      headers: {
        Authorization: `Bearer ${session.value}`,
        "Idempotency-Key": randomUUID(),
      },
      data: { name },
    },
  );
  expect(response.status()).toBe(201);
  await page.goto(`/app/settings?workspace=${(await response.json()).id}`);
  await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  return page.url();
}

test("unpaid customers can complete onboarding before choosing a plan", async ({
  page,
}) => {
  await signIn(page, "owner");
  const url = await createWorkspace(
    page,
    "Onboarding " + randomUUID().slice(0, 8),
  );
  const workspaceId = new URL(url).searchParams.get("workspace");
  await page.goto(`/onboarding?workspace=${workspaceId}`);
  await expect(
    page.getByRole("heading", { name: "Tell Operix about your business." }),
  ).toBeVisible();
  await page.getByLabel("Business name").fill("Corner Shop");
  await page.getByRole("button", { name: "Save and continue" }).click();
  await expect(page.getByRole("heading", { name: "Offerings" })).toBeVisible();
  await page.getByRole("button", { name: "Skip this step" }).click();
  await page.getByRole("button", { name: "Skip this step" }).click();
  await page.getByRole("button", { name: "Finish and choose a plan" }).click();
  await expect(page).toHaveURL(/\/pricing$/);
});

test("sandbox sign-in form fits a narrow viewport", async ({ page }) => {
  await page.goto("/login");
  await expect(
    page.getByRole("heading", { name: "Sign in", exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("Email address")).toBeVisible();
  await expect(page.getByLabel("Password")).toHaveAttribute("type", "password");
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "Skip to content" }),
  ).toBeFocused();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
});

test("owner signs in, creates and renames a workspace, reloads and signs out", async ({
  page,
}) => {
  await signIn(page, "owner");
  const name = "Studio " + randomUUID().slice(0, 8);
  await createWorkspace(page, name);
  await page.getByText("Workspace settings", { exact: true }).click();
  await page.getByLabel("Workspace name", { exact: true }).fill(name + " East");
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(
    page.getByRole("heading", { name: name + " East", exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: name + " East", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByLabel("Password")).toBeVisible();
});

test("an invitation grants scoped access until the owner removes it", async ({
  page,
  browser,
}) => {
  const suffix = randomUUID().slice(0, 8);
  const shared = `Shared ${suffix}`;
  const privateName = `Private ${suffix}`;
  await signIn(page, "owner");
  const privateUrl = await createWorkspace(page, privateName);
  const sharedUrl = await createWorkspace(page, shared);

  const staffContext = await browser.newContext();
  try {
    const staff = await staffContext.newPage();
    await signIn(staff, "staff");
    await staff.goto(sharedUrl);
    await expect(
      staff.getByRole("heading", { name: "Workspace unavailable" }),
    ).toBeVisible();

    await page.getByText("Invite a team member", { exact: true }).click();
    await page.getByLabel("Staff email").fill("staff@example.com");
    await page.getByRole("button", { name: "Create invitation" }).click();
    const issuedCode = page.locator("textarea[readonly]");
    await expect(issuedCode).toBeVisible();
    const code = await issuedCode.inputValue();

    await staff.getByRole("link", { name: "Return to settings" }).click();
    await staff.getByText("Join with an invitation", { exact: true }).click();
    await staff.getByLabel("Invitation code").fill(code);
    await staff.getByRole("button", { name: "Join workspace" }).click();
    await expect(
      staff.getByRole("heading", { name: shared, exact: true }),
    ).toBeVisible();
    await expect(staff.getByText("viewer", { exact: true })).toBeVisible();
    await expect(
      staff.getByRole("heading", { name: "Team members" }),
    ).toHaveCount(0);
    await expect(
      staff.getByRole("link", { name: privateName, exact: true }),
    ).toHaveCount(0);
    const sharedId = new URL(sharedUrl).searchParams.get("workspace");
    await staff.goto(`/app/billing?workspace=${sharedId}`);
    await expect(
      staff.getByText("Billing requires workspace owner access."),
    ).toBeVisible();
    await staff.goto(privateUrl);
    await expect(
      staff.getByRole("heading", { name: "Workspace unavailable" }),
    ).toBeVisible();

    await page.reload();
    const remove = page.getByRole("button", { name: "Remove", exact: true });
    await remove.click();
    // The button label changes while the request is in flight. Wait for the
    // refreshed membership list before checking revocation in the other session.
    await expect(page.locator(".members li")).toHaveCount(1);
    await staff.goto(sharedUrl);
    await expect(
      staff.getByRole("heading", { name: "Workspace unavailable" }),
    ).toBeVisible();
  } finally {
    await staffContext.close();
  }
});
