import { useMemo } from "react";
import { formatPln, formatPortfolioDate } from "@/lib/portfolio-format";
import { portfolioJobStatus, summarizePortfolio } from "@/lib/portfolio-summary";
import type { PurchaseList } from "@/types";

const jobMessages = {
  pending: "Dzienne przeliczenie jeszcze się nie rozpoczęło.",
  running: "Trwa dzienne przeliczenie portfela.",
  completed: "Dzienne przeliczenie zakończone.",
  failed: "Dzienne przeliczenie nie powiodło się.",
  overdue: "Dzienne przeliczenie nie zakończyło się w terminie.",
  missed: "Dzienne przeliczenie nie zostało uruchomione w terminie.",
};
const checkFormat = new Intl.DateTimeFormat("pl-PL", {
  timeZone: "Europe/Warsaw",
  dateStyle: "medium",
  timeStyle: "short",
});

export default function PortfolioSummary({ list, stale }: { list: PurchaseList; stale: boolean }) {
  const { valuationDate, capitalPln, interestPln, unavailableInterestCount } = useMemo(
    () => summarizePortfolio(list),
    [list],
  );

  const job = portfolioJobStatus(list);

  return (
    <section
      aria-labelledby="portfolio-summary-title"
      className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="portfolio-summary-title" className="text-lg font-semibold text-slate-900">
            Podsumowanie portfela
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Stan na <time dateTime={valuationDate}>{formatPortfolioDate(valuationDate)}</time>
          </p>
        </div>
        {stale && (
          <p role="status" className="rounded-md bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-950">
            Nieaktualna wycena
          </p>
        )}
      </div>
      {job && (
        <div role="status" className="mt-3 space-y-1 text-sm text-slate-700">
          <p>
            {jobMessages[job.outcome]}{" "}
            {(job.sourceStale || job.outcome === "failed" || job.outcome === "overdue" || job.outcome === "missed") && (
              <>Wycena korzysta z ostatniego zatwierdzonego CPI.</>
            )}
          </p>
          <p>
            {job.sourceStale && <strong>Brak aktualnego potwierdzenia źródła CPI. </strong>}
            Ostatnie udane sprawdzenie CPI{" "}
            {job.lastSourceCheckAt ? (
              <time dateTime={job.lastSourceCheckAt}>{checkFormat.format(new Date(job.lastSourceCheckAt))}</time>
            ) : (
              "nie zostało odnotowane"
            )}
            .
          </p>
        </div>
      )}
      <dl className="mt-4 grid gap-4 border-t border-slate-200 pt-4 sm:grid-cols-2">
        <div className="min-w-0">
          <dt className="text-sm text-slate-600">Kapitał nominalny</dt>
          <dd className="mt-1 text-xl font-semibold break-words tabular-nums">{formatPln(capitalPln)}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-sm text-slate-600">Odsetki brutto</dt>
          <dd className="mt-1">
            {interestPln === null ? (
              <p className="font-semibold text-slate-700">Odsetki niedostępne</p>
            ) : (
              <p className="text-xl font-semibold break-words text-indigo-800 tabular-nums">{formatPln(interestPln)}</p>
            )}
            {unavailableInterestCount > 0 && (
              <p className="mt-1 text-sm text-slate-700">
                {interestPln !== null && <strong>Wynik niepełny. </strong>}
                Zakupy bez wyceny odsetek: {unavailableInterestCount}.
              </p>
            )}
          </dd>
        </div>
      </dl>
    </section>
  );
}
