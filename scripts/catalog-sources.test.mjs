import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { currentOffers, earlyOffers } from "../workers/catalog/source.ts";
import { verifyLetter } from "../workers/catalog/letters.ts";

const response = (html) => new globalThis.Response(html, { headers: { "content-type": "text/html" } });
const issues = [
  ["grudzień 2026", "EDO1236", "ROS1232", "ROD1238"],
  ["styczeń 2027", "EDO0137", "ROS0133", "ROD0139"],
];
const offer =
  issues
    .map(
      ([month, ...codes]) => `<h3>Oferta oszczędnościowych obligacji skarbowych - ${month} r.</h3>
<h4>Zamiana EDO0127</h4>
${codes.map((code) => `<h4>10-letnie ${code}</h4><ul><li>Pierwszy roczny okres odsetkowy: 5,35%</li><li>suma stałej marży 2,00% i inflacji</li></ul>`).join("")}`,
    )
    .join("") + '<a href="/attachment/936c0af2-ab7f-40a4-9fcf-0532d392d0fc">Grudzień 2026 List emisyjny EDO1236</a>';
test("MF separates adjacent months, ignores redemptions and retains rate, margin and letter", async () => {
  const offers = await currentOffers(async () => response(offer));
  assert.deepEqual(
    offers.map((o) => [o.month, ...o.issues.map((i) => i.issue)]),
    [
      ["2026-12", ...issues[0].slice(1)],
      ["2027-01", ...issues[1].slice(1)],
    ],
  );
  assert.deepEqual(offers[0].issues[0], {
    issue: "EDO1236",
    firstYearRate: "5.35",
    margin: "2",
    letterLink: { url: "https://www.gov.pl/attachment/936c0af2-ab7f-40a4-9fcf-0532d392d0fc" },
  });
  await assert.rejects(
    currentOffers(async () => response(offer.replace("ROD1238", "ROD1239"))),
    /format_changed/,
  );
});
test("news reads issue codes from the linked official announcement only", async () => {
  const title = "Z dniem 1 stycznia 2027 r. rozpoczyna się sprzedaż obligacji:";
  const page =
    '<a data-cy="RecentNews-X" href="/aktualnosci/1-stycznia-2027-r-rozpoczyna-sie-sprzedaz-obligacji">' +
    title +
    "</a>";
  const result = await earlyOffers(async (url) =>
    response(url.pathname === "/" ? page : "<main>" + title + " ( EDO 0137 ) ( ROS 0133 ) ( ROD 0139 )</main>"),
  );
  assert.deepEqual(result, [{ month: "2027-01", issues: issues[1].slice(1).map((issue) => ({ issue })) }]);
  await assert.rejects(
    earlyOffers(async () => response(page.replace("/aktualnosci/", "https://invalid.example/"))),
    /format_changed/,
  );
});
for (const [, ...codes] of issues)
  for (const issue of codes)
    test("official MF letter " + issue, async () => {
      const bytes = await readFile(
        new globalThis.URL("./fixtures/bond-catalog-letters/" + issue + "-official.pdf", import.meta.url),
      );
      const result = await verifyLetter(new Uint8Array(bytes), {
        issue,
        saleMonth: issue.slice(3, 5) === "12" ? "2026-12" : "2027-01",
      });
      assert.equal(result.status, "verified");
      assert.equal(result.issue, issue);
      assert.deepEqual(
        [result.firstYearRate, result.margin],
        { EDO: ["5.35", "2"], ROS: ["5", "2"], ROD: ["5.6", "2.5"] }[issue.slice(0, 3)],
      );
    });
