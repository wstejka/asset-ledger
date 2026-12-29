import { expect, test } from "@playwright/test";

// context/foundation/test-plan.md, risk #5 — anonymous access to purchases.
test.use({ storageState: { cookies: [], origins: [] } });

test("#5 signed-out visitors must sign in to view purchases", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL("/auth/signin");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();

  // A redirect alone would still allow a direct read through the API.
  const purchases = await page.request.get("/api/purchases");
  expect(purchases.status()).toBe(401);
  expect(await purchases.json()).toEqual({ error: "unauthorized", message: "Zaloguj się ponownie." });

  // Read-only scenario. The isolated browser context owns no data to clean up.
});
