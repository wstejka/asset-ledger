import { expect, it, vi } from "vitest";
import { sendPurchaseDelete, deletionMessage } from "./portfolio-client.ts";

const purchase = { id: crypto.randomUUID(), revision: crypto.randomUUID() };

it("sends the displayed revision once and requires a matching ID", async () => {
  const request = vi.fn(() => Promise.resolve(Response.json({ purchaseId: purchase.id })));
  expect(await sendPurchaseDelete(purchase, request)).toBe("deleted");
  expect(request).toHaveBeenCalledExactlyOnceWith("/api/purchases/" + purchase.id, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ expectedRevision: purchase.revision }),
  });
});

it("checks uncertain outcomes without repeating the mutation", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  try {
    const lost = vi.fn(() => Promise.reject<Response>(new TypeError("network")));
    expect(await sendPurchaseDelete(purchase, lost)).toBe("uncertain");
    expect(lost).toHaveBeenCalledTimes(1);
    expect(await sendPurchaseDelete(purchase, () => Promise.resolve(Response.json({ purchaseId: "other" })))).toBe(
      "uncertain",
    );
    for (const [status, result] of [
      [401, "session"],
      [403, "rejected"],
      [404, "missing"],
      [500, "uncertain"],
    ] as const) {
      expect(await sendPurchaseDelete(purchase, () => Promise.resolve(new Response(null, { status })))).toBe(result);
    }
    expect(log).toHaveBeenCalled();
  } finally {
    log.mockRestore();
  }
});

it("does not mistake a failed read or concurrent edit for confirmed deletion", () => {
  expect(deletionMessage("deleted", purchase, null)).toBe("Zakup usunięto.");
  expect(deletionMessage("uncertain", purchase, null)).toContain("Nie udało się potwierdzić");
  expect(deletionMessage("uncertain", purchase, [])).toContain("nie ma");
  expect(deletionMessage("missing", purchase, [{ ...purchase, revision: crypto.randomUUID() }])).toContain(
    "zmienił się",
  );
  expect(deletionMessage("missing", purchase, [])).toContain("niedostępny");
  expect(deletionMessage("uncertain", purchase, [purchase])).toContain("nadal");
});
