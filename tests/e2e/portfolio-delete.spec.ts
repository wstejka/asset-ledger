import { expect, type Page } from "@playwright/test";
import { z } from "zod";
import { test } from "./purchase-fixture";

async function add(page: Page, ids: Map<string, string>, quantity: number, date = "2014-11-15") {
  const form = page.getByRole("form", { name: "Nowy zakup" });
  await expect(async () => {
    if (!(await form.isVisible())) await page.getByRole("button", { name: "Dodaj nowe" }).click();
    await expect(form).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 5000 });
  await form.getByRole("combobox", { name: "Emisja" }).fill("EDO1124");
  await form.getByLabel("Data zakupu").fill(date);
  await form.getByLabel("Liczba obligacji").fill(String(quantity));
  await form.getByLabel("Oprocentowanie pierwszego roku").fill("6,5");
  await form.getByLabel("Marża").fill("1,25");
  const pending = page.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/api/purchases"));
  await form.getByRole("button", { name: "Zapisz zakup" }).click();
  const response = await pending;
  expect(response.status()).toBe(201);
  const { submissionId } = z.object({ submissionId: z.uuid() }).parse(response.request().postDataJSON());
  const { purchase } = z.object({ purchase: z.object({ id: z.uuid() }) }).parse(await response.json());
  ids.set(submissionId, purchase.id);
  await expect(page.getByRole("list", { name: "Lista zakupów" }).getByRole("listitem")).toHaveCount(ids.size);
  return purchase.id;
}

async function totals(page: Page, capital: string, interest: string) {
  const summary = page.getByRole("region", { name: "Podsumowanie portfela" });
  await expect(summary).toContainText("Kapitał nominalny" + capital + " PLN");
  await expect(summary).toContainText("Odsetki brutto" + interest + " PLN");
}

const removeButton = (page: Page, capital: string) =>
  page
    .getByRole("listitem")
    .filter({ hasText: capital })
    .getByRole("button", { name: /Usuń zakup/ });
const confirm = (page: Page) => page.getByRole("dialog").getByRole("button", { name: "Usuń trwale" });

test("FR-009 cancels, deletes only the selected duplicate and persists empty totals", async ({ page, deletionIds }) => {
  await page.goto("/dashboard");
  await expect(page.getByText("Brak zapisanych zakupów.")).toBeVisible();
  const first = await add(page, deletionIds, 1);
  const second = await add(page, deletionIds, 2);
  await totals(page, "300,00", "226,65");
  const deletes: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "DELETE") deletes.push(new URL(r.url()).pathname);
  });
  const button = removeButton(page, "100,00");
  await expect(button).toBeVisible();
  await button.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Anuluj" })).toBeFocused();
  for (const detail of ["EDO1124", "15.11.2014", "1 szt.", "100,00 PLN", "nie można cofnąć"])
    await expect(dialog).toContainText(detail);
  await page.keyboard.press("Escape");
  await expect(button).toBeFocused();
  expect(deletes).toEqual([]);
  await button.click();
  await confirm(page).click();
  await totals(page, "200,00", "151,10");
  expect(deletes).toEqual(["/api/purchases/" + first]);
  await page.reload();
  await totals(page, "200,00", "151,10");
  await expect(page.getByRole("list", { name: "Lista zakupów" }).getByRole("listitem")).toHaveCount(1);
  await removeButton(page, "200,00").click();
  await confirm(page).click();
  await expect(page.getByText("Brak zapisanych zakupów.")).toBeVisible();
  expect(deletes).toEqual(["/api/purchases/" + first, "/api/purchases/" + second]);
  await page.reload();
  await totals(page, "0,00", "0,00");
  await expect(page.getByText("Brak zapisanych zakupów.")).toBeVisible();
});

test("FR-009 retains a date filter and requires fresh confirmation after another tab edits the purchase", async ({
  page,
  context,
  deletionIds,
}) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await page.goto("/dashboard");
  await add(page, deletionIds, 1);
  await add(page, deletionIds, 2, "2014-11-16");
  const from = page.getByLabel("Od", { exact: true });
  await from.fill("2014-11-16");
  await expect(page.getByText("Widoczne zakupy: 1 z 2.")).toBeVisible();
  await removeButton(page, "200,00").press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  const other = await context.newPage();
  await other.goto("/dashboard");
  await other.getByRole("button", { name: /Edytuj zakup EDO1124 z 16/ }).click();
  await other.getByLabel("Liczba obligacji").fill("20");
  await other.getByRole("button", { name: "Zapisz zmiany" }).click();
  await expect(other.getByText("Zmiany zapisano.")).toBeVisible();
  await other.close();
  await page.bringToFront();
  await expect(page.getByRole("dialog")).toContainText("2 szt.");
  await confirm(page).click();
  await expect(page.getByText(/Zakup zmienił się/)).toBeVisible();
  await page.getByRole("button", { name: /Usuń zakup .*20 szt/ }).click();
  await expect(page.getByRole("dialog")).toContainText("20 szt.");
  await confirm(page).press("Enter");
  await expect(from).toHaveValue("2014-11-16");
  await expect(page.getByText("Brak zakupów w wybranym zakresie.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Zapisane zakupy" })).toBeFocused();
  await totals(page, "100,00", "75,55");
  await page.getByRole("button", { name: "Wyczyść filtr" }).click();
  await removeButton(page, "100,00").click();
  await confirm(page).click();
  await totals(page, "0,00", "0,00");
});

test("FR-009 locks stale rows after confirmed deletion until a fresh read succeeds", async ({ page, deletionIds }) => {
  await page.goto("/dashboard");
  await add(page, deletionIds, 1);
  const trigger = removeButton(page, "100,00");
  await trigger.click();
  await page.route("**/api/purchases", (route) => route.fulfill({ status: 503 }), { times: 1 });
  await confirm(page).click();
  await expect(page.getByText("Zakup usunięto.")).toBeVisible();
  await expect(trigger).toBeDisabled();
  await page.getByRole("button", { name: "Ponów odczyt" }).click();
  await totals(page, "0,00", "0,00");
  await expect(trigger).toHaveCount(0);
});

test("FR-009 reconciles a lost response after a double click without sending a second DELETE", async ({
  page,
  deletionIds,
}) => {
  await page.goto("/dashboard");
  const id = await add(page, deletionIds, 1);
  let attempts = 0;
  await page.route("**/api/purchases/" + id, async (route) => {
    attempts++;
    const response = await route.fetch();
    expect(response.status()).toBe(200);
    await route.abort("failed");
  });
  await removeButton(page, "100,00").click();
  await confirm(page).dblclick();
  await expect(page.getByText("Na aktualnej liście nie ma tego zakupu.")).toBeVisible();
  await expect(page.getByText("Zakup usunięto.")).toHaveCount(0);
  await totals(page, "0,00", "0,00");
  expect(attempts).toBe(1);
});
