import { z } from "zod";
import { parseApprovedCpi } from "../../src/lib/bonds/approved-cpi.ts";
import { calculatePurchase, ENGINE_VERSION } from "../../src/lib/bonds/calculate.ts";
import { bondCatalogLookup, parseBondCatalog } from "../../src/lib/bonds/catalog.ts";
import { selectValuationDate } from "../../src/lib/bonds/calendar.ts";
import { purchaseInputSchema } from "../../src/lib/bonds/validation.ts";
import { createInflationResolver } from "../../src/lib/bonds/inflation.ts";
import { deploymentTargets, isPublicSupabaseKey } from "../../src/lib/deployment-config.ts";
import { checkGus, GusUnavailable, type CheckGus } from "./gus.ts";
import { sendCompletionHeartbeat } from "./heartbeat.ts";

interface JobsEnvironment {
  JOBS_ENABLED?: string;
  APP_ENV?: string;
  EXPECTED_SUPABASE_PROJECT_REF?: string;
  SUPABASE_URL?: string;
  SUPABASE_KEY?: string;
  SUPABASE_JOB_JWT?: string;
  JOBS_HEARTBEAT_URL?: string;
  JOBS_HEARTBEAT_FROM_UTC?: string;
  JOBS_PREVIEW_FAIL_AT?: string;
}

interface JobDependencies {
  request?: typeof fetch;
  now?: () => number;
}

const jobRole = "asset_ledger_portfolio_job";
const claimSchema = z.object({
  attemptId: z.uuid(),
  attemptNumber: z.number().int().positive(),
  valuationDate: z.string(),
  datasetVersion: z.string(),
});
const purchasePageSchema = z.array(
  z.object({
    id: z.uuid(),
    revision: z.uuid(),
    bondType: z.string(),
    issue: z.string(),
    purchaseDate: z.string(),
    quantity: z.number(),
    firstYearRate: z.string(),
    margin: z.string(),
  }),
);
interface Snapshot {
  id: string;
  revision: string;
  status: "available" | "missing_cpi" | "invalid_purchase_data";
  interest_pln: string | null;
}

class JobRpcError extends Error {
  readonly code: string;

  constructor(code: string) {
    super("Daily portfolio database request failed");
    this.code = code;
  }
}

function makeJobRpc(env: JobsEnvironment, request: typeof fetch, now: number) {
  const apiKey = env.SUPABASE_KEY;
  const jobJwt = env.SUPABASE_JOB_JWT;
  if (!env.SUPABASE_URL || !apiKey || !isPublicSupabaseKey(apiKey) || !jobJwt) {
    throw new Error("Daily job requires a public API key and a scoped job JWT");
  }
  const url = new URL(env.SUPABASE_URL);
  const local =
    env.APP_ENV === "local" &&
    env.EXPECTED_SUPABASE_PROJECT_REF === "local" &&
    url.protocol === "http:" &&
    ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  const target = env.APP_ENV === "production" || env.APP_ENV === "preview" ? deploymentTargets[env.APP_ENV] : null;
  if (
    (!local &&
      (!target ||
        env.EXPECTED_SUPABASE_PROJECT_REF !== target.projectRef ||
        url.href !== `https://${target.projectRef}.supabase.co/`)) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  )
    throw new Error("Daily job Supabase environment mismatch");

  const parts = jobJwt.split(".");
  const claims: unknown = parts.length === 3 ? JSON.parse(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/"))) : null;
  z.object({ role: z.literal(jobRole), exp: z.number().gt(now / 1000) }).parse(claims);

  return async function rpc(name: string, args: Record<string, unknown> = {}): Promise<unknown> {
    const response = await request(new URL(`/rest/v1/rpc/${name}`, url), {
      method: "POST",
      redirect: "manual",
      headers: {
        apikey: apiKey,
        Authorization: `Bearer ${jobJwt}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) {
      const error = z
        .object({ code: z.string(), message: z.string() })
        .safeParse(await response.json().catch(() => null));
      const code = error.success
        ? error.data.code === "P0001"
          ? error.data.message
          : error.data.code
        : "database_failed";
      throw new JobRpcError(code);
    }
    const body = await response.text();
    return body ? (JSON.parse(body) as unknown) : null;
  };
}

async function collectSnapshots(
  rpc: ReturnType<typeof makeJobRpc>,
  attemptId: string,
  date: string,
  resolve: ReturnType<typeof createInflationResolver>,
) {
  const inputs: z.infer<typeof purchasePageSchema> = [];
  let after: string | null = null;
  for (;;) {
    const page = purchasePageSchema.parse(
      await rpc("get_portfolio_job_purchases", { p_attempt_id: attemptId, p_after: after }),
    );
    for (const purchase of page) {
      if (after && purchase.id <= after) throw new Error("Daily job purchase page was not ordered");
      after = purchase.id;
      inputs.push(purchase);
    }
    if (page.length < 250) break;
  }

  // Read after the pages: an issue purchased while paging was already in this append-only catalog.
  const catalog = bondCatalogLookup(parseBondCatalog(await rpc("get_bond_catalog")));
  const schema = purchaseInputSchema(date, catalog);
  return inputs.map(({ id, revision, ...fields }): Snapshot => {
    const parsed = schema.safeParse(fields);
    if (!parsed.success) return { id, revision, status: "invalid_purchase_data", interest_pln: null };
    const result = calculatePurchase(parsed.data, date, resolve, catalog);
    return {
      id,
      revision,
      status: result.status === "available" ? "available" : "missing_cpi",
      interest_pln: result.interestPln,
    };
  });
}

function isPreviewFailure(env: JobsEnvironment, scheduledTime: number): boolean {
  if (!env.JOBS_PREVIEW_FAIL_AT) return false;
  const value = env.JOBS_PREVIEW_FAIL_AT;
  const instant = Date.parse(value);
  if (
    env.APP_ENV !== "preview" ||
    !Number.isFinite(instant) ||
    !value.endsWith(":00.000Z") ||
    new Date(instant).toISOString() !== value
  ) {
    throw new Error("Controlled failure requires a preview-only UTC scheduled minute");
  }
  return Math.floor(scheduledTime / 60_000) === instant / 60_000;
}

export function createScheduledPortfolioHandler(source: CheckGus = checkGus, dependencies: JobDependencies = {}) {
  return async function scheduled(event: { scheduledTime: number; cron: string }, env: JobsEnvironment): Promise<void> {
    if (env.JOBS_ENABLED === "false") return;
    if (env.JOBS_ENABLED !== "true") throw new Error("Daily jobs require JOBS_ENABLED=true to run");

    const now = dependencies.now ?? Date.now;
    const started = now();
    const injectFailure = isPreviewFailure(env, event.scheduledTime);
    let subrequests = 0;
    const request: typeof fetch = (input, init) => {
      subrequests++;
      return (dependencies.request ?? fetch)(input, init);
    };
    const rpc = makeJobRpc(env, request, started);
    const scheduled = new Date(event.scheduledTime);
    const date = selectValuationDate(scheduled);
    const log = (result: Record<string, string | number | boolean>) => {
      // eslint-disable-next-line no-console -- These fields are limited to operational metadata.
      console.info({ event: "portfolio_job", valuationDate: date, wallMs: now() - started, subrequests, ...result });
    };
    for (let retry = 0; retry < 2; retry++) {
      const leased = await rpc("begin_portfolio_job", {
        p_scheduled_at: scheduled.toISOString(),
        p_engine_version: ENGINE_VERSION,
        p_lease_seconds: 240,
      });
      if (leased === null) {
        log({ outcome: "unclaimed" });
        return;
      }
      const attempt = claimSchema.parse(leased);
      const args = { p_attempt_id: attempt.attemptId };
      const metadata = { attemptId: attempt.attemptId, attemptNumber: attempt.attemptNumber };
      let errorCode = "valuation_failed";
      let shouldRetry = false;
      let published = false;
      try {
        if (date !== attempt.valuationDate || date !== selectValuationDate(new Date(now()))) {
          throw new JobRpcError("portfolio_job_date_superseded");
        }
        if (injectFailure) throw new GusUnavailable("Controlled preview source failure");
        const { dataset: active } = await parseApprovedCpi(await rpc("get_portfolio_cpi"));
        if (active.datasetVersion !== attempt.datasetVersion) {
          errorCode = "publication_conflict";
          throw new Error("Daily attempt has stale inputs");
        }
        errorCode = "invalid_source";
        const { dataset, content } = await source(active, date, request);
        errorCode = "valuation_failed";
        if (
          (await rpc("record_portfolio_cpi_check", {
            ...args,
            p_outcome: content ? "new_publication" : "unchanged",
          })) !== true
        ) {
          throw new Error("Daily attempt could not record a source check");
        }
        const valuations = await collectSnapshots(rpc, attempt.attemptId, date, createInflationResolver(dataset));
        await rpc("publish_portfolio_job", {
          ...args,
          p_dataset_version: dataset.datasetVersion,
          p_content: content,
          p_valuations: valuations,
        });
        published = true;
      } catch (error) {
        if (error instanceof GusUnavailable) errorCode = "source_unavailable";
        if (error instanceof JobRpcError) {
          shouldRetry = ["portfolio_job_purchases_changed", "40P01", "40001"].includes(error.code);
          if (
            shouldRetry ||
            error.code === "portfolio_job_dataset_changed" ||
            error.code === "portfolio_job_date_superseded"
          ) {
            errorCode = "publication_conflict";
          }
        }
        const failed = await rpc("fail_portfolio_job", { ...args, p_error_code: errorCode }).catch(() => false);
        const willRetry = shouldRetry && failed === true && retry === 0;
        log({ ...metadata, outcome: "failed", errorCode, failureRecorded: failed === true, willRetry, injectFailure });
        if (willRetry) continue;
      }

      if (!published) throw new Error(`Daily portfolio job failed: ${errorCode}`);
      const heartbeatOutcome = await sendCompletionHeartbeat(env, date, event.scheduledTime, now(), request);
      log({ ...metadata, outcome: "completed", heartbeat: heartbeatOutcome });
      return;
    }
  };
}

export default { scheduled: createScheduledPortfolioHandler() };
