import { randomUUID } from "node:crypto";
import { testTarget, testUsers, client, check } from "./security-test-support.mjs";

if (process.argv.slice(2).some((arg) => arg !== "--preview")) throw new Error("Only --preview is supported");
const preview = process.argv.includes("--preview");
const target = testTarget(preview);
console.log(preview ? "Testing isolated Supabase preview" : "Testing local Supabase");

await testUsers(target, 2, async ([a, b]) => {
  const clients = [client(target), client(target)];
  for (const [index, user] of [a, b].entries()) {
    const { error } = await clients[index].auth.signInWithPassword({ email: user.email, password: user.password });
    check(!error, `test user ${index + 1} authenticates`);
  }
  const [owner, other] = clients;
  const fixture = {
    bond_type: "EDO",
    issue: "EDO0632",
    purchase_date: "2022-06-15",
    quantity: 2,
    first_year_rate: 6.5,
    margin: 1.25,
  };
  const aId = randomUUID();
  const bId = randomUUID();
  const revisions = new Map();
  for (const [c, id, user] of [
    [owner, aId, a],
    [other, bId, b],
  ]) {
    const { data, error } = await c
      .from("purchases")
      .insert({ ...fixture, id })
      .select();
    check(
      !error && data?.length === 1 && data[0].user_id === user.id,
      "owner inserts purchase with authenticated default ownership",
    );
    revisions.set(id, data[0].revision);
  }
  for (const [c, ownId, foreignId] of [
    [owner, aId, bId],
    [other, bId, aId],
  ]) {
    const ownRead = await c.from("purchases").select("id");
    check(
      !ownRead.error && ownRead.data?.length === 1 && ownRead.data[0].id === ownId,
      "list exposes only own purchase",
    );
    const foreignRead = await c.from("purchases").select("id").eq("id", foreignId);
    check(!foreignRead.error && foreignRead.data?.length === 0, "direct foreign ID read returns no rows");
    const update = await c
      .from("purchases")
      .update({ quantity: 3 })
      .eq("id", ownId)
      .select(preview ? "quantity" : "quantity,revision");
    check(!update.error && update.data?.[0]?.quantity === 3, "owner updates own purchase");
    if (!preview) {
      const revision = update.data[0].revision;
      check(
        revisions.get(ownId) && revision && revision !== revisions.get(ownId),
        "owner update advances row revision",
      );
      revisions.set(ownId, revision);
    }
    const foreignUpdate = await c.from("purchases").update({ quantity: 99 }).eq("id", foreignId).select();
    check(!foreignUpdate.error && foreignUpdate.data?.length === 0, "foreign update matches no rows");
    const foreignDelete = await c.from("purchases").delete().eq("id", foreignId).select();
    check(!foreignDelete.error && foreignDelete.data?.length === 0, "foreign delete matches no rows");
  }
  const forgedInsert = await other.from("purchases").insert({ ...fixture, user_id: a.id });
  check(forgedInsert.error?.code === "42501", "forged insert ownership is denied by RLS");
  const transfer = await owner.from("purchases").update({ user_id: b.id }).eq("id", aId);
  check(transfer.error?.code === "42501", "owner cannot reassign a purchase to another user");
  const takeover = await other.from("purchases").upsert({ ...fixture, id: aId, user_id: b.id });
  check(takeover.error?.code === "42501", "upsert cannot take over another user's purchase");
  const anon = client(target);
  for (const operation of [
    () => anon.from("purchases").select(),
    () => anon.from("purchases").insert({ ...fixture, user_id: a.id }),
    () => anon.from("purchases").update({ quantity: 99 }).eq("id", aId),
    () => anon.from("purchases").delete().eq("id", aId),
  ]) {
    const { error } = await operation();
    check(error?.code === "42501", "anonymous operation denied by database grants");
  }
  for (const [c, id, user] of [
    [owner, aId, a],
    [other, bId, b],
  ]) {
    const intact = await c
      .from("purchases")
      .select(preview ? "quantity,user_id" : "quantity,user_id,revision")
      .eq("id", id)
      .single();
    check(
      !intact.error &&
        intact.data?.quantity === 3 &&
        intact.data.user_id === user.id &&
        (preview || intact.data.revision === revisions.get(id)),
      "denied attacks leave owner's data intact",
    );
    const deletion = await c.from("purchases").delete().eq("id", id).select("id");
    check(!deletion.error && deletion.data?.length === 1, "owner deletes own purchase");
  }
});
console.log("RLS API checks passed; synthetic users and purchases removed.");
