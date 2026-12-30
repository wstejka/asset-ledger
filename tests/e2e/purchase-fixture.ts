import { expect, test as base, type BrowserContext } from "@playwright/test";
import { createServerClient } from "@supabase/ssr";
import { z } from "zod";
import { localSupabase } from "./local-supabase.ts";

// Use the browser owner's session and RLS. Verify application deletions independently of the HTTP response.
export async function createPurchaseCleanup(context: BrowserContext, baseURL: string | undefined) {
  const { url, key } = localSupabase(baseURL);
  const cookies = await context.cookies(baseURL);
  const db = createServerClient(url, key, { cookies: { getAll: () => cookies } });
  const { data, error } = await db.auth.getUser();
  if (error || !data.user.email || data.user.email !== process.env.E2E_USERNAME?.toLowerCase()) {
    throw new Error("Expected the dedicated local E2E account.");
  }
  const userId = data.user.id;

  return async (submissionId: string, expectedId?: string) => {
    const marker = { user_id: userId, submission_id: z.uuid().parse(submissionId) };
    const found = await db.from("purchases").select("id").match(marker).maybeSingle<{ id: string }>();
    expect(found.error, "Find the owner's submitted purchase").toBeNull();
    if (expectedId && !found.data) return;
    const id = z.uuid().parse(found.data?.id);
    if (expectedId) expect(id).toBe(expectedId);

    const deleted = await db
      .from("purchases")
      .delete()
      .match({ ...marker, id })
      .select("id");
    expect(deleted.error, "Delete the submitted purchase").toBeNull();
    expect(deleted.data).toEqual([{ id }]);

    const remaining = await db.from("purchases").select("id").match(marker);
    expect(remaining.error, "Verify cleanup").toBeNull();
    expect(remaining.data).toEqual([]);
    expect(expectedId, "Application should have already removed the purchase").toBeUndefined();
  };
}

// Only purchase-creating specs use this fixture. Capture the token before the
// response so a failed assertion or a lost response cannot hide a saved row.
export const test = base.extend<{ deletionIds: Map<string, string> }>({
  deletionIds: async ({ baseURL }, provide) => {
    localSupabase(baseURL);
    await provide(new Map());
  },
  page: async ({ page, context, baseURL, deletionIds }, runTest, testInfo) => {
    const removePurchase = await createPurchaseCleanup(context, baseURL);
    const submissions = new Set<string>();
    page.on("request", (request) => {
      if (request.method() !== "POST" || request.url() !== `${baseURL}/api/purchases`) return;
      const { submissionId } = z.object({ submissionId: z.uuid() }).parse(request.postDataJSON());
      submissions.add(submissionId);
      testInfo.annotations.push({ type: "test-data", description: submissionId });
    });

    await runTest(page);

    const failures: unknown[] = [];
    for (const submissionId of submissions) {
      try {
        const id = deletionIds.get(submissionId);
        await removePurchase(submissionId, id);
      } catch (error) {
        failures.push(error);
      }
    }
    if (failures.length) throw new AggregateError(failures, "Purchase cleanup or deletion verification failed");
    if (deletionIds.size) {
      expect([...submissions]).toEqual([...deletionIds.keys()]);
      return;
    }
    expect(submissions.size, "Capture exactly one purchase submission").toBe(1);
  },
});
