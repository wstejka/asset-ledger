import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { selectValuationDate } from "../src/lib/bonds/calendar.ts";
import { expectValuation, expectSummary } from "./purchase-edit-http.mjs";

const december = {
  bondType: "EDO",
  issue: "EDO1235",
  purchaseDate: "2025-12-09",
  quantity: 2,
  firstYearRate: "6.5",
  margin: "1.25",
};
const january = { ...december, issue: "EDO0136", purchaseDate: "2026-01-09" };

// Scope assertions to the rendered summary and individual rows. The hydration payload also contains the catalog.
const text = (markup) =>
  markup
    .replace(/<!--.*?-->/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const missing = "Odsetki niedostępne Brak danych o inflacji";
const warning = "Dzienne przeliczenie nie powiodło się. Wycena korzysta z ostatniego zatwierdzonego CPI.";

export async function verifyDailyCpiHttp({
  scenario,
  instant,
  submissionId,
  request,
  dashboard,
  other,
  requireThat,
  pass,
}) {
  const who = 1;
  const { data: cpi, error } = await other.rpc("get_portfolio_cpi");
  requireThat(!error && cpi?.latestRun, "Read the job status under the second owner's session");
  const valuationDate = selectValuationDate(instant);
  const read = async () => {
    const { status, body } = await request(undefined, { who });
    requireThat(
      status === 200 &&
        body.serverInstantUtc === instant &&
        body.valuationDate === valuationDate &&
        body.datasetVersion === cpi.datasetVersion &&
        body.cpiStatus.latestRun.status === cpi.latestRun.status &&
        body.cpiStatus.lastSourceCheckAt === cpi.lastSourceCheckAt &&
        body.purchases.every(
          ({ valuation }) =>
            valuation.datasetVersion === cpi.datasetVersion && valuation.valuationDate === valuationDate,
        ),
      "GET uses the approved version, source status and controlled Warsaw date",
    );
    return body;
  };
  const rendered = async () => {
    const page = await dashboard(who);
    const section = page.match(
      /<section[^>]*aria-labelledby="portfolio-summary-title"[^>]*>([\s\S]*?)<\/section>/,
    )?.[1];
    requireThat(
      page.includes(cpi.datasetVersion) && section?.includes(valuationDate),
      "SSR contains the active CPI version and renders the valuation date",
    );
    const rows = [...page.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g)].map((match) => text(match[1]));
    return { summary: text(section), row: (issue) => rows.find((line) => line.includes("Emisja " + issue)) ?? "" };
  };
  const post = async (input) => {
    const result = await request(input, { who });
    requireThat(
      result.status === 201 &&
        result.body.purchase.valuation.valuationDate === "2026-11-21" &&
        result.body.purchase.valuation.datasetVersion === cpi.datasetVersion &&
        result.body.purchase.valuation.status === "available",
      "POST uses the separate creation clock and current dataset",
    );
    return result.body.purchase;
  };
  const stored = async (id) => {
    const result = await other.from("purchases").select("*").eq("id", id).single();
    requireThat(
      !result.error && result.data.dataset_version === cpi.datasetVersion,
      "Stored snapshot uses the current dataset",
    );
    return result.data;
  };
  if (scenario === "daily-cpi-patch") {
    const input = { ...december, quantity: 1, submissionId };
    const created = await post(input);
    const original = await stored(created.id);
    const edit = await request(
      { ...december, expectedRevision: original.revision },
      { who, method: "PATCH", id: created.id },
    );
    const row = await stored(created.id);
    requireThat(
      edit.status === 200 &&
        edit.body.purchaseId === created.id &&
        edit.body.revision === row.revision &&
        row.revision !== original.revision &&
        valuationDate === "2026-12-12",
      "PATCH persists the December revision",
    );
    const list = await read();
    expectValuation({
      list,
      row,
      parameters: december,
      valuationDate,
      capitalPln: "200.00",
      interestPln: null,
      requireThat,
    });
    expectSummary(list, "200.00", null, 1, requireThat);
    const replay = await request(input, { who });
    requireThat(
      replay.status === 200 &&
        !replay.body.created &&
        isDeepStrictEqual(replay.body.purchase, created) &&
        isDeepStrictEqual(await stored(created.id), row),
      "Replay returns the original receipt without changing the missing-CPI snapshot",
    );
    pass("EDO1235 PATCH and GET preserve 200.00 PLN and missing_cpi with null interest on 2026-12-12");
    return;
  }

  const list = await read();
  if (scenario === "daily-cpi-failed" || scenario === "daily-cpi-recovered") {
    const failed = scenario === "daily-cpi-failed";
    const [item] = list.purchases;
    requireThat(
      cpi.latestRun.status === (failed ? "failed" : "completed") &&
        cpi.latestRun.valuationDate === valuationDate &&
        item?.issue === december.issue &&
        item.valuation.capitalPln === "200.00",
      "Today's run and December purchase are visible",
    );
    const { summary, row } = await rendered();
    if (failed) {
      requireThat(
        item.valuation.status === "unavailable" &&
          item.valuation.unavailableReason === "missing_cpi" &&
          item.valuation.interestPln === null &&
          row(december.issue).includes(missing) &&
          summary.includes(warning),
        "The failed run warns about the last approved CPI and identifies the missing fixing",
      );
    } else {
      const record = await stored(item.id);
      expectValuation({
        list,
        row: record,
        parameters: december,
        valuationDate,
        capitalPln: "200.00",
        interestPln: item.valuation.interestPln,
        requireThat,
      });
      requireThat(
        item.valuation.status === "available" &&
          row(december.issue).includes("Odsetki brutto " + item.valuation.interestPln.replace(".", ",") + " PLN") &&
          summary.includes("Dzienne przeliczenie zakończone.") &&
          !summary.includes("nie powiodło się") &&
          !summary.includes("ostatniego zatwierdzonego CPI") &&
          !summary.includes("Brak aktualnego potwierdzenia"),
        "Recovery restores December interest and clears the failure and freshness warnings",
      );
    }
    pass("SSR " + summary + " / " + row(december.issue));
    return;
  }

  requireThat(cpi.latestRun.status === "completed", "January read follows a successful publication");
  if (scenario === "daily-cpi-start") {
    requireThat(
      list.purchases.length === 0 && valuationDate === "2027-01-09",
      "January case starts with a separate empty portfolio",
    );
    const created = await post({ ...january, submissionId: randomUUID() });
    const atStart = await read();
    const [item] = atStart.purchases;
    // The full first year contributes 6.50 per bond. No days of the indexed period have elapsed.
    requireThat(
      item?.id === created.id && item.valuation.status === "available" && item.valuation.interestPln === "13.00",
      "On the anniversary EDO0136 still has 13.00 PLN without November CPI",
    );
    expectSummary(atStart, "200.00", "13.00", 0, requireThat);
    pass("EDO0136 needs no November CPI on the first day of the new period");
    return;
  }
  const [item] = list.purchases;
  requireThat(
    scenario === "daily-cpi" &&
      valuationDate === "2027-01-12" &&
      list.purchases.length === 1 &&
      item.issue === january.issue &&
      item.purchaseDate === january.purchaseDate &&
      item.valuation.status === "unavailable" &&
      item.valuation.capitalPln === "200.00" &&
      item.valuation.interestPln === null &&
      item.valuation.unavailableReason === "missing_cpi",
    "EDO0136 needs November CPI after the anniversary",
  );
  expectSummary(list, "200.00", null, 1, requireThat);
  const allMissing = await rendered();
  requireThat(
    allMissing.row(january.issue).includes(missing) &&
      allMissing.summary.includes("Kapitał nominalny 200,00 PLN Odsetki brutto Odsetki niedostępne") &&
      allMissing.summary.includes("Zakupy bez wyceny odsetek: 1.") &&
      !allMissing.summary.includes("Wynik niepełny"),
    "SSR shows unavailable interest in both the summary and the January purchase",
  );
  pass("SSR " + allMissing.summary + " / " + allMissing.row(january.issue));

  const november = {
    ...january,
    quantity: 1,
    issue: "EDO1136",
    purchaseDate: "2026-11-13",
    firstYearRate: "0",
    submissionId: randomUUID(),
  };
  await post(november);
  expectSummary(await read(), "300.00", "0.00", 1, requireThat);
  const zero = await rendered();
  requireThat(
    zero.row(november.issue).includes("Odsetki brutto 0,00 PLN") &&
      !zero.row(november.issue).includes("niedostępne") &&
      zero.summary.includes("Odsetki brutto 0,00 PLN Wynik niepełny. Zakupy bez wyceny odsetek: 1."),
    "Available zero remains numeric alongside missing CPI",
  );
  pass("SSR " + zero.row(november.issue));

  // 100 PLN at 3.65% for 60 days out of 365 yields exactly 60 grosze.
  await post({ ...november, firstYearRate: "3.65", submissionId: randomUUID() });
  const mixed = await read();
  expectSummary(mixed, "400.00", "0.60", 1, requireThat);
  const partial = await rendered();
  requireThat(
    partial.row(january.issue).includes(missing) &&
      partial.summary.includes(
        "Kapitał nominalny 400,00 PLN Odsetki brutto 0,60 PLN Wynik niepełny. Zakupy bez wyceny odsetek: 1.",
      ),
    "SSR sums all capital, only available interest and counts one missing January valuation",
  );
  const outside = await request();
  requireThat(
    outside.status === 200 && outside.body.purchases.length === 1 && outside.body.purchases[0].issue === "EDO0632",
    "The first owner does not see the second owner's purchases",
  );
  pass("SSR " + partial.summary + " / " + partial.row(january.issue));
}
