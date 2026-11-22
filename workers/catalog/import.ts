import { z } from "zod";
import { isCalendarDate, selectValuationDate, shiftCalendarMonth } from "../../src/lib/bonds/calendar.ts";
import { deploymentTargets, isPublicSupabaseKey } from "../../src/lib/deployment-config.ts";
import { sha256, verifyLetter, type LetterExpectation, type LetterVerification } from "./letters.ts";
import {
  CatalogSourceError,
  currentOffers,
  downloadLetter,
  earlyOffers,
  issueLetterUrl,
  officialLetterUrl,
  type MonthlyOffer,
} from "./source.ts";

type Fetch = typeof fetch;
type IssueReason = Extract<LetterVerification, { status: "review" }>["reason"] | "source_disagreement";
type Publication = Extract<LetterVerification, { status: "verified" }> & { letterUrl: string };
type IssueResult =
  | { status: "verified"; evidence: Publication }
  | { status: "review"; reason: IssueReason; evidence?: { letterUrl: string; letterSha256: string } }
  | { status: "waiting_for_letter" | "unavailable" | "format_changed" };

type SourceSnapshot =
  { status: "recognized"; offers: MonthlyOffer[] } | { status: "unavailable" | "format_changed"; offers: [] };

export interface CatalogEnvironment {
  CATALOG_ENABLED?: string;
  APP_ENV?: string;
  EXPECTED_SUPABASE_PROJECT_REF?: string;
  SUPABASE_URL?: string;
  SUPABASE_KEY?: string;
  SUPABASE_CATALOG_JWT?: string;
}

export interface CatalogDependencies {
  request?: Fetch;
  verify?: typeof verifyLetter;
}

const jobRole = "asset_ledger_catalog_job";
const outcome = z.enum([
  "published",
  "unchanged",
  "conflict",
  "waiting_for_letter",
  "review",
  "unavailable",
  "format_changed",
]);
const candidateSchema = z
  .array(
    z.object({
      month: z.string().refine((value) => isCalendarDate(value + "-01")),
      issue: z.string().regex(/^(EDO|ROS|ROD)(0[1-9]|1[0-2])[0-9]{2}$/),
    }),
  )
  .max(12);

export const isCatalogMonth = (value: string): boolean =>
  isCalendarDate(value + "-01") && value >= "2014-11" && value < "2100-01";

export function createCatalogRpc(env: CatalogEnvironment, request: Fetch = fetch, now = Date.now()) {
  const { SUPABASE_URL, SUPABASE_KEY, SUPABASE_CATALOG_JWT } = env;
  const url = SUPABASE_URL ? URL.parse(SUPABASE_URL) : null;
  if (!url || !SUPABASE_KEY || !isPublicSupabaseKey(SUPABASE_KEY) || !SUPABASE_CATALOG_JWT) {
    throw new Error("Catalog import requires a public API key and a scoped catalog JWT");
  }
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
  ) {
    throw new Error("Catalog import Supabase environment mismatch");
  }
  const token = SUPABASE_CATALOG_JWT.split(".");
  try {
    const claims: unknown =
      token.length === 3 ? JSON.parse(atob(token[1].replace(/-/gu, "+").replace(/_/gu, "/"))) : null;
    z.object({ role: z.literal(jobRole), exp: z.number().gt(now / 1000) }).parse(claims);
  } catch {
    throw new Error("Catalog JWT must have the catalog job role and a future expiry");
  }

  return async function catalogRpc(name: string, args: Record<string, unknown>): Promise<unknown> {
    const response = await request(new URL("/rest/v1/rpc/" + name, url), {
      method: "POST",
      redirect: "manual",
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: "Bearer " + SUPABASE_CATALOG_JWT,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error("Catalog database request failed: " + name);
    }
    const result: unknown = await response.json();
    return result;
  };
}

type CatalogRpc = ReturnType<typeof createCatalogRpc>;

async function captureSource(read: () => Promise<MonthlyOffer[]>): Promise<SourceSnapshot> {
  try {
    return { status: "recognized", offers: await read() };
  } catch (error) {
    return { status: error instanceof CatalogSourceError ? error.code : "unavailable", offers: [] };
  }
}

export async function inspectOfficialLetter(
  location: string,
  expected: LetterExpectation,
  { request = fetch, verify = verifyLetter }: CatalogDependencies = {},
): Promise<IssueResult> {
  try {
    const url = officialLetterUrl(location);
    const bytes = await downloadLetter(request, url);
    if (!bytes) return { status: "waiting_for_letter" };
    const result = await verify(bytes, expected);
    if (result.status === "review") {
      return { ...result, evidence: { letterUrl: url.href, letterSha256: await sha256(bytes) } };
    }
    return { status: "verified", evidence: { ...result, letterUrl: url.href } };
  } catch (error) {
    return { status: error instanceof CatalogSourceError ? error.code : "unavailable" };
  }
}

function announcedFor(month: string, mf: SourceSnapshot, news: SourceSnapshot) {
  return [
    ...new Set(
      [...mf.offers, ...news.offers]
        .filter((offer) => offer.month === month)
        .flatMap((offer) => offer.issues.map(({ issue }) => issue)),
    ),
  ].sort();
}

async function inspectScheduledIssue(
  expected: { issue: string; saleMonth: string },
  mf: SourceSnapshot,
  news: SourceSnapshot,
  request: Fetch,
  verify: typeof verifyLetter,
): Promise<IssueResult> {
  const mfIssues = mf.offers.find(({ month }) => month === expected.saleMonth)?.issues ?? [];
  const newsIssues = news.offers.find(({ month }) => month === expected.saleMonth)?.issues ?? [];
  const family = expected.issue.slice(0, 3);
  if ([...mfIssues, ...newsIssues].some(({ issue }) => issue.startsWith(family) && issue !== expected.issue)) {
    return { status: "review", reason: "source_disagreement" };
  }
  const advertised = mfIssues.find(({ issue }) => issue === expected.issue);
  const letterLink = advertised?.letterLink;
  if (letterLink && "error" in letterLink) return { status: letterLink.error };
  try {
    const link = letterLink?.url ?? (await issueLetterUrl(request, expected.issue))?.href;
    if (!link) return { status: "waiting_for_letter" };
    const result = await inspectOfficialLetter(link, expected, { request, verify });
    if (
      result.status === "verified" &&
      ((advertised?.firstYearRate !== undefined && advertised.firstYearRate !== result.evidence.firstYearRate) ||
        (advertised?.margin !== undefined && advertised.margin !== result.evidence.margin))
    ) {
      const { letterUrl, letterSha256 } = result.evidence;
      return { status: "review", reason: "source_disagreement", evidence: { letterUrl, letterSha256 } };
    }
    return result;
  } catch (error) {
    return { status: error instanceof CatalogSourceError ? error.code : "unavailable" };
  }
}

async function withRun<T>(
  rpc: CatalogRpc,
  mode: "scheduled" | "operator",
  at: Date,
  month: string,
  execute: (run: string) => Promise<T>,
) {
  if (!isCatalogMonth(month)) throw new Error("Unsupported catalog sale month");
  const run = z
    .uuid()
    .parse(await rpc("start_bond_catalog_run", { p_mode: mode, p_at: at.toISOString(), p_month: month + "-01" }));
  const finish = async (status: "completed" | "failed") => {
    const finished = await rpc("finish_bond_catalog_run", { p_run: run, p_outcome: status });
    if (finished !== true) throw new Error("Catalog run could not be finalized");
  };
  let result: T;
  try {
    result = await execute(run);
  } catch (error) {
    try {
      await finish("failed");
    } catch (finishError) {
      throw new AggregateError([error, finishError], "Catalog run and its finalization failed", { cause: finishError });
    }
    throw error;
  }
  await finish("completed");
  return { run, result };
}

async function recordIssue(rpc: CatalogRpc, run: string, saleMonth: string, issue: string, result: IssueResult) {
  return outcome.parse(
    await rpc("record_bond_catalog_issue", {
      p_run: run,
      p_month: saleMonth + "-01",
      p_issue: issue,
      p_status: result.status,
      p_reason: result.status === "review" ? result.reason : null,
      p_evidence: "evidence" in result ? (result.evidence ?? null) : null,
    }),
  );
}

export async function importScheduledCatalog(
  at: Date,
  env: CatalogEnvironment,
  { request = fetch, verify = verifyLetter }: CatalogDependencies = {},
) {
  const month = selectValuationDate(at).slice(0, 7);
  const requestedMonths = [month, shiftCalendarMonth(month, 1)];
  const rpc = createCatalogRpc(env, request);
  return withRun(rpc, "scheduled", at, month, async (run) => {
    const [mf, news] = await Promise.all([
      captureSource(() => currentOffers(request)),
      captureSource(() => earlyOffers(request)),
    ]);
    const offers = requestedMonths.flatMap((observedMonth) => {
      const issues = announcedFor(observedMonth, mf, news);
      return issues.length ? [{ month: observedMonth + "-01", issues }] : [];
    });
    const expected = candidateSchema.parse(
      await rpc("record_bond_catalog_discovery", {
        p_run: run,
        p_mf: mf.status,
        p_news: news.status,
        p_offers: offers,
      }),
    );
    const results = [];
    // At most six distinct candidates per window, processed one at a time to bound PDF memory.
    for (const candidate of expected) {
      const result = await inspectScheduledIssue(
        { issue: candidate.issue, saleMonth: candidate.month },
        mf,
        news,
        request,
        verify,
      );
      results.push({ ...candidate, outcome: await recordIssue(rpc, run, candidate.month, candidate.issue, result) });
    }
    return { mf: mf.status, news: news.status, offers, issues: results };
  });
}

export async function recoverCatalogIssue(
  month: string,
  location: string,
  env: CatalogEnvironment,
  apply: boolean,
  dependencies: CatalogDependencies = {},
) {
  if (!isCatalogMonth(month)) throw new Error("Expected a supported sale month as YYYY-MM");
  const officialUrl = officialLetterUrl(location);
  const rpc = apply ? createCatalogRpc(env, dependencies.request) : null;
  const result = await inspectOfficialLetter(officialUrl.href, { saleMonth: month }, dependencies);
  if (!rpc || result.status !== "verified") return { result, saved: null };
  const saved = await withRun(rpc, "operator", new Date(), month, (run) =>
    recordIssue(rpc, run, month, result.evidence.issue, result),
  );
  return { result, saved };
}
