// Risk: context/foundation/test-plan.md §5, §6.4 — a saved purchase disappears,
// is duplicated or no longer agrees with the portfolio totals after SSR reload.
// Seed: tests/e2e/seed.spec.ts
import { expect, type Page } from "@playwright/test";
import { test } from "./purchase-fixture";

async function expectOnePurchaseAndMatchingTotals(page: Page) {
  const purchase = page.getByRole("list", { name: "Lista zakupów" }).getByRole("listitem");
  await expect(purchase).toHaveCount(1);
  await expect(purchase.getByText("EDO1124", { exact: true })).toBeVisible();
  await expect(purchase.getByText("15.11.2014", { exact: true })).toBeVisible();

  // Two matured bonds. September CPI 2015–2023 and the PRD rounding rule
  // give 175.55 PLN per bond at maturity, hence 2 × 75.55 PLN interest.
  const summary = page.getByRole("region", { name: "Podsumowanie portfela" });
  for (const section of [purchase, summary]) {
    await expect(section).toContainText(/Kapitał nominalny\s*200,00\s+PLN/, { useInnerText: true });
    await expect(section).toContainText(/Odsetki brutto\s*151,10\s+PLN/, { useInnerText: true });
  }
}

test.describe("§5 — purchase persistence and portfolio totals", () => {
  test("two EDO1124 bonds remain one purchase with matching capital and gross interest after reload", async ({
    page,
  }) => {
    // Start with the dedicated account's empty portfolio and the saved session.
    await page.goto("/dashboard");
    const saved = page.getByRole("region", { name: "Zapisane zakupy" });
    await expect(saved.getByText("Brak zapisanych zakupów.")).toBeVisible();

    // Opening the form is safe to retry while the React island hydrates.
    const form = page.getByRole("form", { name: "Nowy zakup" });
    await expect(async () => {
      if (!(await form.isVisible())) await page.getByRole("button", { name: "Dodaj nowe" }).click();
      await expect(form).toBeVisible({ timeout: 1_000 });
    }).toPass({ timeout: 5_000 });

    // The issue field becomes editable when the catalog is ready.
    await form.getByRole("combobox", { name: "Emisja" }).fill("EDO1124");
    await form.getByLabel("Data zakupu").fill("2014-11-15");
    await form.getByLabel("Liczba obligacji").fill("2");
    await form.getByLabel("Oprocentowanie pierwszego roku").fill("6,5");
    await form.getByLabel("Marża").fill("1,25");

    // Submit once. The fixture tracks the unique submissionId for verified teardown.
    const created = page.waitForResponse(
      (response) => response.request().method() === "POST" && new URL(response.url()).pathname === "/api/purchases",
    );
    await form.getByRole("button", { name: "Zapisz zakup" }).click();
    expect((await created).status()).toBe(201);
    await expect(page.getByText("Zakup zapisano.", { exact: true })).toBeVisible();
    await expectOnePurchaseAndMatchingTotals(page);

    // A fresh server-rendered dashboard must show that same single purchase.
    await page.reload();
    await expectOnePurchaseAndMatchingTotals(page);
  });
});
