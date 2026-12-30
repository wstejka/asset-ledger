import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { summarizePortfolio } from "../src/lib/portfolio-summary.ts";

const purchase = {
  bondType: "EDO",
  issue: "EDO0632",
  purchaseDate: "2022-06-15",
  quantity: 2,
  firstYearRate: "3.65",
  margin: "1.25",
};

export async function verifyPurchaseEditHttp({ scenario, owner, request, requireThat, pass }) {
  const amountScenario = scenario === "amounts";
  const valuationDate = amountScenario ? "2022-09-23" : "2023-06-14";
  const editParameters = amountScenario ? { ...purchase, quantity: 3 } : { ...purchase, purchaseDate: "2022-06-13" };
  const otherPurchase = { ...purchase, quantity: 1, firstYearRate: "7.30" };
  const created = await request({ ...purchase, submissionId: randomUUID() });
  const otherCreated = await request({ ...otherPurchase, submissionId: randomUUID() });
  requireThat(
    created.status === 201 && otherCreated.status === 201 && !Object.hasOwn(created.body.purchase, "revision"),
    "Controlled valuation fixture preserves the POST response without a list revision",
  );
  const { id } = created.body.purchase;
  const readList = async () => {
    const response = await request();
    requireThat(
      response.status === 200 && response.body.valuationDate === valuationDate,
      "GET uses the fixture's Warsaw date",
    );
    return response.body;
  };
  const readRow = async (rowId = id) => {
    const { data, error } = await owner.from("purchases").select("*").eq("id", rowId).single();
    requireThat(!error && data?.revision, "Read the purchase and stored valuation through owner RLS");
    return data;
  };
  const patch = (parameters, expectedRevision, options = {}) =>
    request({ ...parameters, expectedRevision }, { method: "PATCH", id, ...options });

  const before = await readList();
  const beforeRow = await readRow();
  const beforeInterest = amountScenario ? "2.00" : "7.28";
  expectValuation({
    list: before,
    row: beforeRow,
    parameters: purchase,
    valuationDate,
    capitalPln: "200.00",
    interestPln: beforeInterest,
    requireThat,
  });
  expectSummary(before, "300.00", amountScenario ? "4.00" : "14.56", 0, requireThat);
  const oldRevision = beforeRow.revision;

  const noOp = await patch({ ...purchase, firstYearRate: "3.650000" }, oldRevision);
  requireThat(
    noOp.status === 200 &&
      isDeepStrictEqual(noOp.body, { purchaseId: id, revision: oldRevision }) &&
      isDeepStrictEqual(await readRow(), beforeRow),
    "A valid PATCH with equivalent parameters preserves the row and revision",
  );

  const edited = await patch(editParameters, oldRevision);
  const afterRow = await readRow();
  requireThat(
    edited.status === 200 &&
      afterRow.revision !== oldRevision &&
      isDeepStrictEqual(edited.body, { purchaseId: id, revision: afterRow.revision }) &&
      afterRow.created_at === beforeRow.created_at,
    "Successful PATCH returns the new persisted revision and leaves the row identity intact",
  );
  const after = await readList();
  expectValuation({
    list: after,
    row: afterRow,
    parameters: editParameters,
    valuationDate,
    capitalPln: amountScenario ? "300.00" : "200.00",
    interestPln: amountScenario ? "3.00" : null,
    requireThat,
  });
  if (amountScenario) expectSummary(after, "400.00", "5.00", 0, requireThat);
  else expectSummary(after, "300.00", "7.28", 1, requireThat);
  requireThat(
    after.purchases.length === 2 && after.purchases.some((entry) => entry.id === otherCreated.body.purchase.id),
    "Changing one purchase preserves the other row and the list size",
  );

  const stale = await patch(editParameters, oldRevision);
  requireThat(
    stale.status === 409 &&
      stale.body.error === "purchase_revision_conflict" &&
      isDeepStrictEqual(await readRow(), afterRow),
    "Retrying the previous revision returns 409 and preserves the successful write",
  );

  if (amountScenario) {
    const anonymous = await patch(editParameters, afterRow.revision, { who: null });
    const badOrigin = await patch(editParameters, afterRow.revision, { originHeader: "https://foreign.example" });
    const foreign = await patch(editParameters, afterRow.revision, { who: 1 });
    const missing = await patch(editParameters, afterRow.revision, { id: randomUUID() });
    const invalidDate = await patch({ ...purchase, purchaseDate: "2022-07-01" }, afterRow.revision);
    requireThat(
      anonymous.status === 401 &&
        badOrigin.status === 403 &&
        foreign.status === 404 &&
        missing.status === 404 &&
        isDeepStrictEqual(foreign.body, missing.body) &&
        invalidDate.status === 400 &&
        invalidDate.body.fieldErrors?.purchaseDate?.length &&
        isDeepStrictEqual(await readRow(), afterRow),
      "PATCH enforces session, Origin, ownership and the sale window through the real route",
    );

    const legacyId = randomUUID();
    const { error } = await owner.from("purchases").insert({
      id: legacyId,
      bond_type: purchase.bondType,
      issue: purchase.issue,
      purchase_date: "2022-07-01",
      quantity: purchase.quantity,
      first_year_rate: purchase.firstYearRate,
      margin: purchase.margin,
    });
    requireThat(!error, "Seed a historical row outside the sale window");
    const legacy = (await readList()).purchases.find((entry) => entry.id === legacyId);
    requireThat(
      legacy?.valuation.unavailableReason === "invalid_purchase_data",
      "GET retains the invalid historical row with its revision",
    );
    const corrected = await patch(purchase, legacy.revision, { id: legacyId });
    const correctedRow = await readRow(legacyId);
    requireThat(
      corrected.status === 200 &&
        correctedRow.revision !== legacy.revision &&
        isDeepStrictEqual(corrected.body, { purchaseId: legacyId, revision: correctedRow.revision }),
      "PATCH repairs the existing legacy row using its revision",
    );
    expectValuation({
      list: await readList(),
      row: correctedRow,
      parameters: purchase,
      valuationDate,
      capitalPln: "200.00",
      interestPln: "2.00",
      requireThat,
    });
    pass("Workerd PATCH stores exact amounts, repairs a historical row and preserves access and revision controls");
  } else {
    pass("Workerd PATCH and GET preserve capital and expose missing CPI after correcting the purchase date");
  }

  const sibling = await readRow(otherCreated.body.purchase.id);
  const remove = (expectedRevision, options = {}) =>
    request({ expectedRevision }, { method: "DELETE", id, ...options });
  const denied = await remove(afterRow.revision, { who: null });
  const crossOrigin = await remove(afterRow.revision, { originHeader: "https://foreign.example" });
  requireThat(denied.status === 401 && crossOrigin.status === 403, "DELETE requires session and same origin");
  const missing = await remove(afterRow.revision, { id: randomUUID() });
  const foreign = await remove(afterRow.revision, { who: 1 });
  const outdated = await remove(oldRevision);
  requireThat(
    missing.status === 404 &&
      isDeepStrictEqual(foreign, missing) &&
      isDeepStrictEqual(outdated, missing) &&
      isDeepStrictEqual(await readRow(), afterRow) &&
      isDeepStrictEqual(await readRow(sibling.id), sibling),
    "DELETE rejects stale, missing and foreign IDs identically and preserves both rows",
  );
  pass("Stale DELETE preserved edited purchase and sibling");
  const removed = await remove(afterRow.revision);
  requireThat(
    removed.status === 200 && isDeepStrictEqual(removed.body, { purchaseId: id }),
    "DELETE confirms exact ID",
  );
  const absent = await owner.from("purchases").select("id").eq("id", id);
  requireThat(
    !absent.error &&
      absent.data.length === 0 &&
      isDeepStrictEqual(await remove(afterRow.revision), missing) &&
      isDeepStrictEqual(await readRow(sibling.id), sibling),
    "DELETE removes only the chosen row and rejects replay",
  );
  pass("Workerd DELETE removed only the selected revision, including when interest is unavailable");
}

export function expectValuation({ list, row, parameters, valuationDate, capitalPln, interestPln, requireThat }) {
  const entry = list.purchases.find((purchase) => purchase.id === row.id);
  const available = interestPln !== null;
  const status = available ? "available" : "unavailable";
  const reason = available ? null : "missing_cpi";
  requireThat(
    row.valuation_date === valuationDate &&
      row.purchase_date === parameters.purchaseDate &&
      row.quantity === parameters.quantity &&
      row.valuation_status === status &&
      row.unavailable_reason === reason &&
      row.interest_pln === (available ? Number(interestPln) : null),
    "Purchase row stores the expected inputs and exact interest or missing CPI",
  );
  requireThat(
    entry?.revision === row.revision &&
      entry.purchaseDate === row.purchase_date &&
      entry.quantity === row.quantity &&
      entry.valuation.valuationDate === valuationDate &&
      entry.valuation.capitalPln === capitalPln &&
      entry.valuation.interestPln === interestPln &&
      entry.valuation.status === status &&
      (entry.valuation.unavailableReason ?? null) === reason,
    "GET returns the same revision and the expected server-valued purchase",
  );
}

export function expectSummary(list, capitalPln, interestPln, unavailableInterestCount, requireThat) {
  requireThat(
    isDeepStrictEqual(summarizePortfolio(list), {
      valuationDate: list.valuationDate,
      capitalPln,
      interestPln,
      unavailableInterestCount,
    }),
    "The portfolio summary uses the corrected values and retains the missing CPI count",
  );
}
