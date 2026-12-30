import { describe, expect, it, vi } from "vitest";
import { createPurchaseHandlers } from "./purchase-api.ts";

const origin = "http://localhost:4321";
const id = crypto.randomUUID();
const expectedRevision = crypto.randomUUID();
const handler = createPurchaseHandlers({ origin });

function setup(data: unknown = [{ id }], error: { code: string } | null = null) {
  const select = vi.fn(() => Promise.resolve({ data, error }));
  const match = vi.fn(() => ({ select }));
  const from = vi.fn(() => ({ delete: () => ({ match }) }));
  const call = (body: unknown, path = id as string, search = "", user = true) =>
    handler.DELETE(
      {
        request: new Request(origin + "/api/purchases/" + path + search, {
          method: "DELETE",
          headers: { origin, "content-type": "application/json" },
          body: JSON.stringify(body),
        }),
        locals: { user, supabase: { from } },
      },
      path,
    );
  return { call, from, match, select };
}

describe("DELETE purchase", () => {
  it("only deletes the confirmed revision under the current session", async () => {
    const { call, from, match, select } = setup();
    const response = await call({ expectedRevision });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ purchaseId: id });
    expect(from).toHaveBeenCalledWith("purchases");
    expect(match).toHaveBeenCalledWith({ id, revision: expectedRevision });
    expect(select).toHaveBeenCalledWith("id");
  });
  it("rejects malformed or unauthenticated requests before touching storage", async () => {
    const { call, from } = setup();
    for (const body of [{}, { expectedRevision: "x" }, { expectedRevision, userId: id }])
      expect((await call(body)).status).toBe(400);
    expect((await call({ expectedRevision }, "bad")).status).toBe(400);
    expect((await call({ expectedRevision }, id, "?all=true")).status).toBe(400);
    expect((await call({ expectedRevision }, id, "", false)).status).toBe(401);
    expect(from).not.toHaveBeenCalled();
  });
  it("distinguishes hidden rows, expired sessions and unconfirmed results", async () => {
    expect((await setup([]).call({ expectedRevision })).status).toBe(404);
    expect((await setup(null, { code: "PGRST301" }).call({ expectedRevision })).status).toBe(401);
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      for (const data of [null, [{ id: crypto.randomUUID() }], [{ id }, { id }]]) {
        expect((await setup(data).call({ expectedRevision })).status).toBe(500);
      }
      const result = await setup([], { code: "XX000" }).call({ expectedRevision });
      expect(result.status).toBe(500);
      expect(await result.json()).toMatchObject({ error: "write_uncertain" });
      expect(log).toHaveBeenCalledTimes(4);
    } finally {
      log.mockRestore();
    }
  });
});

it("reports only safe causes for DELETE and GET", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const secret = "Cookie: session=private; Bearer private";
  try {
    const transport = { code: "", message: secret };
    await setup(null, transport).call({ expectedRevision });
    await setup([{ id: secret }]).call({ expectedRevision });
    const read = (code: string) =>
      handler.GET({
        request: new Request(origin + "/api/purchases", { headers: { cookie: secret } }),
        locals: {
          user: true,
          supabase: { rpc: () => Promise.resolve({ data: null, error: { code, message: secret } }) },
        },
      });
    expect((await read("23503")).status).toBe(500);
    expect((await read(secret)).status).toBe(500);
    expect((await read("PGRST301")).status).toBe(401);
    expect(log.mock.calls).toEqual([
      ["Purchase DELETE failed", "transport"],
      ["Purchase DELETE failed", "invalid_result"],
      ["Purchase GET failed", "23503"],
      ["Purchase GET failed", "database"],
    ]);
  } finally {
    log.mockRestore();
  }
});
