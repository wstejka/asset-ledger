import { extractLetterPages, sha256, verifyLetter, verifyPositionedLetter } from "../../../workers/catalog/letters.ts";
import {
  importScheduledCatalog,
  recoverCatalogIssue,
  type CatalogEnvironment,
} from "../../../workers/catalog/import.ts";

interface TestEnvironment extends CatalogEnvironment {
  LETTER: string;
}

const novemberOffers = `<h2>Oferta na listopad 2026 r.</h2>
<p>Od 1 do 30 listopada w ofercie Ministerstwa Finansów znajdują się obligacje:</p>
<h4>EDO1136</h4><p>W pierwszym, rocznym okresie odsetkowym jest równe 5,35%. Stała marża to marża w wysokości 2,00%.</p>
<h3>Na czym polega zamiana</h3>`;
const decemberOffers = `<h2>Oferta na grudzień 2026 r.</h2>
<p>W ofercie Ministerstwa Finansów znajdują się obligacje:</p>
<h4>EDO1236</h4><h4>ROS1232</h4>
<h3>Na czym polega zamiana</h3>
<a href="/attachment/11111111-1111-1111-1111-111111111111">Grudzień 2026 List emisyjny obligacji EDO1236</a>
<a href="/attachment/22222222-2222-2222-2222-222222222222">Grudzień 2026 List emisyjny 6 letnich obligacji ROS1232</a>`;
const marchOffers = `<h2>Oferta na marzec 2027 r.</h2>
<p>W ofercie Ministerstwa Finansów znajdują się obligacje:</p>
<h4>EDO0337</h4>
<h3>Na czym polega zamiana</h3>`;
const decemberNews = `<div class="article-box__listing"><div class="article-box">
<p>Z dniem 1 grudnia 2026 r. rozpoczyna się sprzedaż obligacji: EDO1236, ROS1232</p>
</div></div>`;
const decemberHeadline = "Z dniem 1 grudnia 2026 r. rozpoczyna się sprzedaż obligacji: EDO1236, ROS1232";
const noNews = `<div class="article-box__listing"><p>Informacje o oszczędzaniu</p></div>`;
const officialOperatorUri = "https://www.gov.pl/attachment/33333333-3333-3333-3333-333333333333";

export default {
  async fetch(request: Request, env: TestEnvironment) {
    const url = new URL(request.url);
    const scenario = url.searchParams.get("scenario");
    const now = url.searchParams.get("instant") ?? "2026-11-23T06:00:00Z";
    const letter = Uint8Array.from(atob(env.LETTER), (byte) => byte.charCodeAt(0));
    const html = (body: string, status = 200) =>
      new Response(body, { status, headers: { "Content-Type": "text/html" } });
    const source: typeof fetch = async (input, init) => {
      const target = new URL(input instanceof Request ? input.url : input);
      if (target.origin === env.SUPABASE_URL) {
        // This isolated PostgREST instance listens directly without the Supabase gateway prefix.
        return fetch(new URL(target.pathname.replace(/^\/rest\/v1/, ""), target), init);
      }
      if (target.href === "https://www.gov.pl/web/finanse/biezaca-oferta2") {
        switch (scenario) {
          case "format":
            return html("<h2>Site redesign</h2>");
          case "network":
            return html("down", 503);
          case "gap":
            return html(marchOffers);
          case "present":
          case "conflict":
            return html(decemberOffers);
          case "bad-mf-link":
            return html(
              decemberOffers.replace("/attachment/22222222-2222-2222-2222-222222222222", "/web/finanse/aktualnosci"),
            );
          default:
            return html(novemberOffers);
        }
      }
      if (target.origin === "https://www.obligacjeskarbowe.pl" && target.pathname === "/") {
        switch (scenario) {
          case null:
          case "gap":
          case "bad-mf-link":
            return html(noNews);
          case "outside-news":
            return html(
              noNews + "<aside><p>Z dniem 1 grudnia 2026 r. rozpoczyna się sprzedaż obligacji: EDO1236</p></aside>",
            );
          case "heading-news":
            return html(`<div class="article-box__listing">
              <div class="article-box">Informacje o oszczędzaniu</div><h3>${decemberHeadline}</h3>
            </div>`);
          case "broken-news":
            return html(decemberNews.replace(": EDO1236, ROS1232", ""));
          default:
            return html(decemberNews);
        }
      }
      if (target.pathname === "/listy-emisyjne/") {
        const issue = target.searchParams.get("id");
        if (issue === "edo1136") {
          return html(`<h3>List emisyjny obligacji EDO1136</h3>
            <a href="/media_files/44444444-4444-4444-4444-444444444444.pdf">Pobierz list emisyjny PDF</a>`);
        }
        return html("not yet", 404);
      }
      if (!target.pathname.startsWith("/attachment/") && !target.pathname.startsWith("/media_files/")) {
        throw new Error("Unexpected test request");
      }
      const ros = target.pathname.startsWith("/attachment/2222");
      const bytes = ros ? new TextEncoder().encode("not a PDF") : letter.slice();
      return new Response(bytes, { headers: { "Content-Type": "application/pdf" } });
    };
    const verify: typeof verifyLetter = async (bytes, expectation) => {
      if (expectation.issue === "EDO1136" || expectation.issue === "ROS1232") return verifyLetter(bytes, expectation);
      const pages = await extractLetterPages(bytes);
      const january = expectation.saleMonth === "2027-01";
      const replacements = january
        ? [
            ["108/2026", "5/2027"],
            ["z dnia 26", "z dnia 1"],
            ["30 listopada 2036", "31 stycznia 2037"],
            ["30 listopada 2026", "31 stycznia 2027"],
            ["EDO1136", "EDO0137"],
          ]
        : [
            ["108/2026", "116/2026"],
            ["z dnia 26", "z dnia 23"],
            ["30 listopada 2036", "31 grudnia 2036"],
            ["30 listopada 2026", "31 grudnia 2026"],
            ["EDO1136", "EDO1236"],
          ];
      for (const item of pages[0].slice(0, 6)) {
        if (item.str === "października") item.str = january ? "stycznia" : "listopada";
        if (january && item.str === "2026 r.") item.str = "2027 r.";
      }
      if (scenario === "conflict") replacements.push(["5,35%", "5,75%"]);
      for (const item of pages.flat()) {
        for (const [before, after] of replacements) item.str = item.str.replace(before, after);
      }
      const result = await verifyPositionedLetter(pages, expectation);
      if (result.status === "review") return result;
      // Fixture digests distinguish controlled letter variations without editing source PDFs.
      return { ...result, letterSha256: await sha256(new TextEncoder().encode(JSON.stringify(result))) };
    };
    try {
      if (scenario === "operator" || scenario === "operator-check") {
        const result = await recoverCatalogIssue("2027-01", officialOperatorUri, env, scenario === "operator", {
          request: source,
          verify,
        });
        return Response.json(result);
      }
      return Response.json(await importScheduledCatalog(new Date(now), env, { request: source, verify }));
    } catch (error) {
      return new Response(error instanceof Error ? error.message : "Catalog scenario failed", { status: 500 });
    }
  },
};
