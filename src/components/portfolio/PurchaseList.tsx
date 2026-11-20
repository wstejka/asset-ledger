import type { PurchaseList as PurchaseListData, PurchaseValuation } from "@/types";
import { formatPln, formatPortfolioDate } from "@/lib/portfolio-format";

function Interest({ valuation }: { valuation: PurchaseValuation }) {
  if (valuation.status === "available") return <>{formatPln(valuation.interestPln)}</>;
  return (
    <span className="text-sm font-normal text-slate-700">
      Odsetki niedostępne
      <span className="block text-xs text-slate-600">
        {valuation.unavailableReason === "missing_cpi" ? "Brak danych o inflacji" : "Nieprawidłowe dane zakupu"}
      </span>
    </span>
  );
}

export default function PurchaseList({ list, stale }: { list: PurchaseListData; stale: boolean }) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600">
        <p>
          Odsetki brutto na <time dateTime={list.valuationDate}>{formatPortfolioDate(list.valuationDate)}</time>
        </p>
        {stale && (
          <p role="status" className="rounded-md bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-950">
            Nieaktualna wycena
          </p>
        )}
      </div>
      {list.purchases.length === 0 ? (
        <p className="mt-4 rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
          Brak zapisanych zakupów.
        </p>
      ) : (
        <ul
          className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"
          aria-label="Lista zakupów"
        >
          {list.purchases.map(({ id, issue, purchaseDate, valuation }) => (
            <li key={id} className="border-b border-slate-200 p-4 last:border-b-0 sm:px-5">
              <dl className="grid min-w-0 grid-cols-2 gap-x-5 gap-y-3 md:grid-cols-[0.9fr_0.9fr_1.15fr_1.15fr]">
                <div>
                  <dt className="text-xs text-slate-600">Emisja</dt>
                  <dd className="mt-1 font-semibold text-slate-900">{issue}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-600">Data zakupu</dt>
                  <dd className="mt-1 text-sm tabular-nums">
                    <time dateTime={purchaseDate}>{formatPortfolioDate(purchaseDate)}</time>
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-600">Kapitał nominalny</dt>
                  <dd className="mt-1 text-sm font-medium break-words tabular-nums">
                    {formatPln(valuation.capitalPln)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-600">Odsetki brutto</dt>
                  <dd className="mt-1 font-semibold break-words text-indigo-800 tabular-nums">
                    <Interest valuation={valuation} />
                  </dd>
                </div>
              </dl>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
