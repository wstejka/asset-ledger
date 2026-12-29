import { expect, test as setup } from "@playwright/test";
import { localSupabase } from "./local-supabase";

setup("sign in with the local account and save the session", async ({ page, baseURL }) => {
  localSupabase(baseURL);
  const { E2E_USERNAME: username, E2E_PASSWORD: password } = process.env;
  if (!username || !password) {
    throw new Error("Set E2E_USERNAME and E2E_PASSWORD in .env (see context/foundation/test-stack.md).");
  }

  await page.goto("/auth/signin");
  await expect(page).toHaveURL("/auth/signin");
  const emailField = page.getByRole("textbox", { name: "Email" });
  const passwordField = page.getByLabel("Password", { exact: true });

  // React can drop input during hydration. Only retry this idempotent sign-in.
  await expect(async () => {
    await emailField.clear();
    await emailField.fill(username);
    await passwordField.clear();
    await passwordField.fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.waitForURL("/", { timeout: 5_000 });
  }).toPass({ timeout: 15_000 });

  await expect(page.getByRole("link", { name: "Dashboard" })).toBeVisible();
  await page.context().storageState({ path: "playwright/.auth/user.json" });
});
