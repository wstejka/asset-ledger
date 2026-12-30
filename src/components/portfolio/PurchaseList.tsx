import { useId, useState, type Ref } from "react";
import { Button } from "@/components/ui/button";
import type { PurchaseValuation, ValuedPurchase } from "@/types";
import { formatPln, formatPortfolioDate } from "@/lib/portfolio-format";
import { filterPurchasesByDate } from "@/lib/purchase-date-filter";
import { cn } from "@/lib/utils";

const inputClass =
  "min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900 focus-visible:border-indigo-600 focus-visible:outline-2 focus-visible:outline-indigo-600 aria-invalid:border-red-600";

const dateErrors = {
  from: "Wpisz poprawną datę w polu „Od”.",
  to: "Wpisz poprawną datę w polu „Do”.",
  range: "Data „Od” musi być wcześniejsza lub taka sama jak data „Do”.",
};

const emptyRange = { from: "", to: "" };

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

interface Props {
  purchases: readonly ValuedPurchase[];
  headingRef: Ref<HTMLHeadingElement>;
  onDelete: (purchase: ValuedPurchase, trigger: HTMLButtonElement) => void;
  onEdit: (purchase: ValuedPurchase, trigger: HTMLButtonElement) => void;
  editorOpen: boolean;
  editingId?: string;
}

export default function PurchaseList({ purchases, headingRef, onEdit, onDelete, editorOpen, editingId }: Props) {
  const [range, setRange] = useState<{ from: string | null; to: string | null }>(emptyRange);
  const result = filterPurchasesByDate(purchases, range.from, range.to);
  const statusId = useId();
  const active = range.from !== "" || range.to !== "";
  const empty = result.purchases?.length === 0;
  let status = "";

  if (result.error) {
    status = dateErrors[result.error];
  } else if (purchases.length === 0) {
    status = "Brak zapisanych zakupów.";
  } else if (empty) {
    status = "Brak zakupów w wybranym zakresie.";
  } else if (active) {
    status = `Widoczne zakupy: ${result.purchases.length} z ${purchases.length}.`;
  }

  return (
    <>
      <h2 ref={headingRef} tabIndex={-1} className="text-lg font-semibold text-slate-900">
        Zapisane zakupy
      </h2>
      <form
        className="mt-3"
        onSubmit={(event) => {
          event.preventDefault();
        }}
        onReset={() => {
          setRange(emptyRange);
        }}
      >
        <fieldset>
          <legend className="text-sm font-medium text-slate-900">Data zakupu</legend>
          <div className="mt-2 grid items-end gap-3 sm:grid-cols-[minmax(0,12rem)_minmax(0,12rem)_auto] sm:justify-start">
            {(["from", "to"] as const).map((bound) => {
              const invalid = result.error === bound || result.error === "range";
              return (
                <label key={bound} className="grid min-w-0 gap-1 text-sm text-slate-700">
                  {bound === "from" ? "Od" : "Do"}
                  <input
                    type="date"
                    className={inputClass}
                    aria-invalid={invalid || undefined}
                    aria-describedby={invalid ? statusId : undefined}
                    onInput={(event) => {
                      const input = event.currentTarget;
                      const value = input.validity.badInput ? null : input.value;
                      setRange((current) => ({ ...current, [bound]: value }));
                    }}
                  />
                </label>
              );
            })}
            <Button type="reset" variant="outline" className="min-h-11 justify-self-start">
              Wyczyść filtr
            </Button>
          </div>
        </fieldset>
      </form>
      <p
        id={statusId}
        role="status"
        className={cn(
          "text-sm text-slate-600",
          status && "mt-3",
          empty && "rounded-xl border border-slate-200 bg-white p-6",
          result.error && "text-red-700",
        )}
      >
        {status}
      </p>
      {result.purchases && !empty && (
        <ul
          className="mt-3 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"
          aria-label="Lista zakupów"
        >
          {result.purchases.map((purchase) => {
            const { id, issue, purchaseDate, valuation } = purchase;
            return (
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
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-3 min-h-11"
                  aria-label={`Edytuj zakup ${issue} z ${formatPortfolioDate(purchaseDate)}`}
                  aria-expanded={editingId === id}
                  aria-controls={editingId === id ? "edytuj-zakup" : undefined}
                  disabled={editorOpen}
                  onClick={(event) => {
                    onEdit(purchase, event.currentTarget);
                  }}
                >
                  Edytuj
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-3 ml-3 min-h-11 text-red-700 hover:bg-red-50 hover:text-red-800"
                  aria-haspopup="dialog"
                  aria-label={`Usuń zakup ${issue} z ${formatPortfolioDate(purchaseDate)}, ${purchase.quantity} szt.`}
                  disabled={editorOpen}
                  onClick={(event) => {
                    onDelete(purchase, event.currentTarget);
                  }}
                >
                  Usuń
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
