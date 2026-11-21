import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";

export async function verifyPurchaseEdits({ owner, other, anonymous, ownerId, input, request, requireThat, pass }) {
  const approved = await owner.rpc("get_portfolio_cpi");
  const legacy = approved.error?.code === "PGRST202";
  requireThat(legacy || (!approved.error && approved.data?.datasetVersion), "Load approved CPI for stored snapshots");
  const firstValuation = {
    valuationDate: "2025-01-01",
    status: "available",
    interestPln: "50.12",
    engineVersion: "edit-fixture-engine",
    datasetVersion: legacy ? "edit-fixture-first" : approved.data.datasetVersion,
  };
  const editedValuation = {
    ...firstValuation,
    valuationDate: "2025-01-02",
    interestPln: "75.33",
  };
  const save = (params, valuation) =>
    owner.rpc("create_purchase_with_valuation", { p_input: params, p_valuation: valuation });
  const created = await save(input, firstValuation);
  requireThat(!created.error && created.data?.created, "Create edit fixture with a known first valuation");
  const first = created.data.purchase;
  const id = first.id;
  const currentRow = async () => {
    const result = await owner.from("purchases").select().eq("id", id).single();
    requireThat(!result.error && result.data?.revision, "Stored purchase has an input revision");
    return result.data;
  };
  const before = await currentRow();
  const { submissionId, ...parameters } = input;
  const edit = (account, revision, quantity, snapshot = editedValuation, purchaseId = id) =>
    account.rpc("update_purchase_with_valuation", {
      p_id: purchaseId,
      p_expected_revision: revision,
      p_input: { ...parameters, quantity },
      p_valuation: snapshot,
    });

  const denied = await edit(anonymous, before.revision, 3);
  const foreign = await edit(other, before.revision, 3);
  const absent = await edit(owner, before.revision, 3, editedValuation, randomUUID());
  requireThat(denied.error?.code === "42501", "Anonymous edit RPC is denied");
  requireThat(
    foreign.error?.code === "P0001" &&
      foreign.error?.message === "purchase_not_found" &&
      foreign.error.code === absent.error?.code &&
      foreign.error.message === absent.error?.message,
    "Other owner gets the same result as an absent purchase",
  );

  for (const payload of [
    { revision: randomUUID() },
    { creation_result: {} },
    { submission_id: randomUUID() },
    { id: randomUUID() },
    { created_at: "2025-02-01T00:00:00Z" },
  ]) {
    const mutation = await owner.from("purchases").update(payload).eq("id", id);
    requireThat(mutation.error?.code === "42501", "Owner cannot replace persisted revision or creation metadata");
  }
  requireThat(isDeepStrictEqual(await currentRow(), before), "Rejected writes preserve the original row");

  const concurrent = await Promise.all([edit(owner, before.revision, 3), edit(owner, before.revision, 3)]);
  const winner = concurrent.filter((result) => !result.error);
  const conflicts = concurrent.filter(
    (result) => result.error?.code === "P0001" && result.error?.message === "purchase_revision_conflict",
  );
  const updated = await currentRow();
  requireThat(
    winner.length === 1 &&
      conflicts.length === 1 &&
      winner[0].data?.purchaseId === id &&
      winner[0].data?.revision === updated.revision &&
      updated.revision !== before.revision,
    "One concurrent edit succeeds and the other fails with a stale revision",
  );
  requireThat(
    updated.quantity === 3 &&
      String(updated.interest_pln) === editedValuation.interestPln &&
      updated.valuation_date === editedValuation.valuationDate &&
      updated.dataset_version === editedValuation.datasetVersion &&
      updated.engine_version === editedValuation.engineVersion &&
      updated.valuation_status === "available" &&
      updated.unavailable_reason === null &&
      updated.created_at === before.created_at &&
      isDeepStrictEqual(updated.creation_result, first),
    "Edit commits new inputs and snapshot while preserving first result and identity",
  );
  const different = {
    ...editedValuation,
    valuationDate: "2025-01-03",
    interestPln: "200.34",
    datasetVersion: "edit-fixture-replay",
  };
  const noOp = await edit(owner, updated.revision, 3, different);
  requireThat(
    !noOp.error && noOp.data?.revision === updated.revision && isDeepStrictEqual(await currentRow(), updated),
    "No-op edit preserves the row even with a different valid valuation",
  );
  const invalid = await edit(owner, updated.revision, 4, { ...different, interestPln: "1.001" });
  requireThat(
    invalid.error?.code === "22023" && isDeepStrictEqual(await currentRow(), updated),
    "Invalid valuation is rejected without persisting parameter changes",
  );
  requireThat(
    verifyEditRollback({ id, ownerId, revision: updated.revision, parameters, valuation: different }),
    "Local snapshot-write rollback check failed",
  );
  requireThat(isDeepStrictEqual(await currentRow(), updated), "Failed snapshot write rolls back the edited row");
  pass("Edit checks ownership, revision, snapshot validation and transaction rollback");

  const replay = await save({ ...input, firstYearRate: "6.500000" }, different);
  requireThat(
    !replay.error && replay.data?.created === false && isDeepStrictEqual(replay.data.purchase, first),
    "RPC replay after edit preserves the first valuation under a different date, amount and dataset",
  );
  const httpReplay = await request(input);
  const httpConflict = await request({ ...input, quantity: 3 });
  // The service schema intentionally drops the SQL-only null unavailableReason on an available snapshot.
  const { unavailableReason: _unavailableReason, ...firstApiValuation } = first.valuation;
  requireThat(
    httpReplay.status === 200 &&
      httpReplay.body.created === false &&
      isDeepStrictEqual(httpReplay.body.purchase, { ...first, valuation: firstApiValuation }) &&
      httpConflict.status === 409,
    "HTTP replay returns the original result and conflicts on the edited inputs",
  );
  const keyedRows = await owner.from("purchases").select().eq("submission_id", submissionId);
  requireThat(
    !keyedRows.error && isDeepStrictEqual(keyedRows.data, [updated]),
    "RPC and HTTP replays leave one edited row and both stored valuations intact",
  );

  const direct = await owner.from("purchases").update({ quantity: 4 }).eq("id", id);
  const rawEdit = await currentRow();
  requireThat(
    !direct.error &&
      rawEdit.quantity === 4 &&
      rawEdit.revision !== updated.revision &&
      rawEdit.valuation_date === null &&
      rawEdit.valuation_status === null &&
      rawEdit.interest_pln === null &&
      rawEdit.engine_version === null &&
      rawEdit.dataset_version === null &&
      rawEdit.unavailable_reason === null &&
      isDeepStrictEqual(rawEdit.creation_result, first),
    "Direct input change rotates revision, clears current valuation and preserves the creation result",
  );
  const ownList = await owner.rpc("get_own_purchases");
  requireThat(
    !ownList.error && ownList.data?.purchases.find((purchase) => purchase.id === id)?.revision === rawEdit.revision,
    "Owner list exposes the current revision",
  );
  pass(
    "RPC and HTTP replay preserve first values after edits while direct writes invalidate only the current valuation",
  );
}

function verifyEditRollback({ id, ownerId, revision, parameters, valuation }) {
  // All identifiers and payloads here come from the synthetic fixtures above.
  const sql = `
    begin;
    set local statement_timeout = '10s';
    create function pg_temp.purchase_test_before_snapshot() returns trigger language plpgsql as $trigger$
    begin
      if new.id = '${id}'::uuid then
        if old.quantity <> 4 or old.valuation_status is not null then
          raise exception 'snapshot write did not follow parameter update';
        end if;
        raise exception using errcode = 'P0002', message = 'controlled_snapshot_failure';
      end if;
      return new;
    end;
    $trigger$;
    create trigger purchase_test_before_snapshot before update of valuation_status on public.purchases
      for each row execute function pg_temp.purchase_test_before_snapshot();
    set local role authenticated;
    select set_config('request.jwt.claim.sub', '${ownerId}', true);
    do $test$
    declare
      before_edit public.purchases%rowtype;
      after_edit public.purchases%rowtype;
    begin
      select * into strict before_edit from public.purchases where id = '${id}'::uuid;
      begin
        perform public.update_purchase_with_valuation(
          '${id}', '${revision}', '${JSON.stringify({ ...parameters, quantity: 4 })}'::jsonb,
          '${JSON.stringify(valuation)}'::jsonb
        );
        raise exception 'expected snapshot failure';
      exception when sqlstate 'P0002' then
        if sqlerrm <> 'controlled_snapshot_failure' then raise; end if;
      end;
      select * into strict after_edit from public.purchases where id = '${id}'::uuid;
      if before_edit is distinct from after_edit then
        raise exception 'partial edit survived RPC exception';
      end if;
    end;
    $test$;
    rollback;
  `;
  try {
    execFileSync(
      "docker",
      ["exec", "-i", "supabase_db_asset-ledger", "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1"],
      { input: sql, timeout: 15_000, stdio: ["pipe", "pipe", "pipe"] },
    );
    return true;
  } catch {
    return false;
  }
}

export async function verifyCatalogMembership({ request, ownedPurchase, legacyId, unknown }) {
  const table = "/rest/v1/purchases";
  const rejected = (response) =>
    response.status === 400 &&
    response.body.code === "23514" &&
    response.body.message === "purchase_issue_not_in_catalog";
  requireMembership(
    rejected(await request(table, "POST", unknown)),
    "Direct write must reject new purchases of an unpublished issue",
  );
  requireMembership(
    rejected(await request(table + "?id=eq." + ownedPurchase, "PATCH", { issue: unknown.issue })),
    "Direct write must reject identity changes to an unpublished issue",
  );
  const legacy = await request(table + "?id=eq." + legacyId, "PATCH", { issue: unknown.issue, quantity: 7 });
  requireMembership(
    legacy.status === 200 && legacy.body[0]?.issue === unknown.issue && legacy.body[0]?.quantity === 7,
    "Legacy purchase retains its unpublished identity on unrelated changes",
  );
}

function requireMembership(condition, message) {
  if (!condition) throw new Error(message);
}
