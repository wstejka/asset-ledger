import { randomUUID } from "node:crypto";
import { check, client } from "./security-test-support.mjs";

export async function verifyPurchaseRpcs(target, users) {
  const [owner, other] = users.map(() => client(target));
  for (const [index, [account, user]] of [
    [owner, users[0]],
    [other, users[1]],
  ].entries()) {
    const { error } = await account.auth.signInWithPassword({ email: user.email, password: user.password });
    check(!error, `synthetic user ${index + 1} signs in to Supabase`);
  }

  const input = {
    submissionId: randomUUID(),
    bondType: "EDO",
    issue: "EDO0632",
    purchaseDate: "2022-06-15",
    quantity: 2,
    firstYearRate: "6.5",
    margin: "1.25",
  };
  const valuation = {
    valuationDate: "2025-01-01",
    status: "available",
    interestPln: "50.12",
    engineVersion: "preview-fixture-engine",
    datasetVersion: "preview-fixture-cpi",
  };
  const save = (account, params = input, snapshot = valuation) =>
    account.rpc("create_purchase_with_valuation", { p_input: params, p_valuation: snapshot });
  const read = (account) => account.rpc("get_own_purchases");

  const anonymous = client(target);
  check((await save(anonymous)).error?.code === "42501", "anonymous create RPC is denied");
  check((await read(anonymous)).error?.code === "42501", "anonymous list RPC is denied");

  const empty = await read(owner);
  check(!empty.error && empty.data?.purchases?.length === 0, "new authenticated owner receives an empty list");
  const invalid = await save(owner, input, { ...valuation, interestPln: "50.123" });
  const afterInvalid = await read(owner);
  check(
    invalid.error?.code === "22023" && !afterInvalid.error && afterInvalid.data?.purchases?.length === 0,
    "invalid snapshot is rejected without leaving a purchase",
  );

  const responses = await Promise.all([save(owner), save(owner)]);
  check(
    responses.every(({ data, error }) => !error && data?.purchase?.id),
    "both concurrent RPC calls succeed",
  );
  const created = responses.find(({ data }) => data.created === true)?.data;
  const replay = responses.find(({ data }) => data.created === false)?.data;
  check(created && replay?.purchase.id === created.purchase.id, "one insert and one replay return the same purchase");
  const { id, valuation: stored } = created.purchase;
  check(
    stored?.status === "available" &&
      stored?.capitalPln === "200.00" &&
      stored.interestPln === valuation.interestPln &&
      stored.valuationDate === valuation.valuationDate &&
      stored.engineVersion === valuation.engineVersion &&
      stored.datasetVersion === valuation.datasetVersion,
    "created purchase returns the complete first valuation as decimal strings",
  );

  const lateReplay = await save(
    owner,
    { ...input, firstYearRate: "6.500000" },
    {
      ...valuation,
      valuationDate: "2025-01-02",
      interestPln: "50.13",
      datasetVersion: "preview-fixture-cpi-updated",
    },
  );
  const matchesFirstSnapshot = ({ valuation: snapshot }) =>
    snapshot?.valuationDate === stored.valuationDate &&
    snapshot?.interestPln === stored.interestPln &&
    snapshot?.datasetVersion === stored.datasetVersion;
  check(
    !lateReplay.error &&
      lateReplay.data?.created === false &&
      lateReplay.data?.purchase?.id === id &&
      matchesFirstSnapshot(lateReplay.data.purchase),
    "retry with equivalent input and a different valuation preserves the first snapshot",
  );
  const conflict = await save(owner, { ...input, quantity: 3 });
  check(
    conflict.error?.code === "P0001" && conflict.error.message === "submission_id_conflict",
    "changed purchase parameters conflict on the same key",
  );

  const foreign = await save(other, input, {
    ...valuation,
    status: "unavailable",
    interestPln: null,
    unavailableReason: "missing_cpi",
  });
  const foreignPurchase = foreign.data?.purchase;
  check(
    !foreign.error && foreign.data?.created === true && foreignPurchase?.id && foreignPurchase.id !== id,
    "a second owner can use the same key and receives a distinct purchase",
  );
  check(
    foreignPurchase.valuation?.status === "unavailable" &&
      foreignPurchase.valuation?.capitalPln === "200.00" &&
      foreignPurchase.valuation?.interestPln === null &&
      foreignPurchase.valuation?.unavailableReason === "missing_cpi",
    "missing CPI stores the known capital and null interest",
  );
  const [ownList, foreignList] = await Promise.all([read(owner), read(other)]);
  check(
    !ownList.error &&
      ownList.data?.purchases?.length === 1 &&
      ownList.data.purchases[0].id === id &&
      matchesFirstSnapshot(ownList.data.purchases[0]) &&
      !foreignList.error &&
      foreignList.data?.purchases?.length === 1 &&
      foreignList.data.purchases[0].id === foreignPurchase.id &&
      foreignList.data.purchases[0].valuation?.unavailableReason === "missing_cpi",
    "list RPC isolates owners and returns the persisted first snapshots",
  );
}
