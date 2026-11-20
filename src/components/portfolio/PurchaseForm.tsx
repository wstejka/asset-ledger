import { useEffect, useRef, useState, type ComponentProps, type SubmitEvent } from "react";
import { Button } from "@/components/ui/button";
import catalog from "@/data/bond-issues.json";
import { getBondIssue } from "@/lib/bonds/validation";
import {
  makeSubmission,
  sendPurchase,
  validatePurchaseDraft,
  type FieldErrors,
  type PurchaseDraft,
  type PurchaseFormField,
} from "@/lib/portfolio-client";
import { formatPortfolioDate } from "@/lib/portfolio-format";
import { cn } from "@/lib/utils";
import type { PurchaseSubmission } from "@/types";

const emptyDraft: PurchaseDraft = { issue: "", purchaseDate: "", quantity: "", firstYearRate: "", margin: "" };
const issues = [...catalog.issues].sort(
  (a, b) => b.saleStart.localeCompare(a.saleStart) || a.issue.localeCompare(b.issue),
);

interface Notice {
  message: string;
  fields?: FieldErrors;
}

interface Props {
  today: string;
  sessionExpired: boolean;
  onSessionExpired: () => void;
  onSaved: () => void;
  onClose: () => void;
  onReview: () => Promise<boolean>;
}

const fieldClass =
  "min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900 focus-visible:border-indigo-600 focus-visible:outline-2 focus-visible:outline-indigo-600 aria-invalid:border-red-600 disabled:bg-slate-100";

export default function PurchaseForm({ today, sessionExpired, onSessionExpired, onSaved, onClose, onReview }: Props) {
  const [draft, setDraft] = useState(emptyDraft);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pending, setPending] = useState<"save" | "review" | null>(null);
  const [uncertain, setUncertain] = useState<PurchaseSubmission | null>(null);
  const [reviewed, setReviewed] = useState(false);
  const requestInFlight = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  const issueInput = useRef<HTMLInputElement>(null);
  const summary = useRef<HTMLParagraphElement>(null);
  const issue = getBondIssue(draft.issue.trim().toUpperCase());

  useEffect(() => {
    issueInput.current?.focus();
  }, []);

  useEffect(() => {
    if (!notice) return;
    const firstError = form.current?.querySelector<HTMLInputElement>('input[aria-invalid="true"]:enabled');
    (firstError ?? summary.current)?.focus();
  }, [notice]);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (requestInFlight.current || sessionExpired) return;

    let attempt = uncertain;
    if (!attempt) {
      const validated = validatePurchaseDraft(draft, today);
      if (!validated.input) {
        setNotice({ message: "Popraw dane zakupu.", fields: validated.errors });
        return;
      }
      attempt = makeSubmission(validated.input);
    }
    requestInFlight.current = true;
    setPending("save");
    setNotice(null);
    setReviewed(false);
    const result = await sendPurchase(attempt);
    requestInFlight.current = false;
    setPending(null);

    if (result.status === "saved") {
      onSaved();
      return;
    }
    if (result.status === "uncertain") setUncertain(attempt);
    if (result.status === "session") onSessionExpired();
    if (result.status === "rejected" && !uncertain) {
      setNotice({ message: result.message, fields: result.fieldErrors });
      return;
    }
    setNotice({
      message:
        result.status === "session"
          ? "Sesja wygasła. Zaloguj się ponownie."
          : "Zakup mógł się zapisać. Ponów to samo wysłanie lub sprawdź listę zakupów.",
    });
  }

  async function review() {
    if (requestInFlight.current) return;
    requestInFlight.current = true;
    setPending("review");
    const loaded = await onReview();
    requestInFlight.current = false;
    setPending(null);
    setReviewed(loaded);
    setNotice({
      message: loaded
        ? "Lista została odświeżona. Sprawdź, czy zakup już się pojawił, zanim odblokujesz pola."
        : "Nie udało się sprawdzić listy. Możesz ponowić to samo wysłanie.",
    });
  }

  function unlockDraft() {
    setUncertain(null);
    setReviewed(false);
    setNotice(null);
    requestAnimationFrame(() => issueInput.current?.focus());
  }

  function field(name: PurchaseFormField, label: string, hint?: string, props: ComponentProps<"input"> = {}) {
    const id = `purchase-${name}`;
    const error = notice?.fields?.[name]?.[0];
    const descriptionId = hint || error ? `${id}-description` : undefined;
    return (
      <div className="min-w-0">
        <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-slate-800">
          {label}
        </label>
        <input
          {...props}
          id={id}
          value={draft[name]}
          onChange={(event) => {
            setDraft({ ...draft, [name]: event.target.value });
          }}
          className={fieldClass}
          aria-invalid={Boolean(error)}
          aria-describedby={descriptionId}
          required
        />
        {descriptionId && (
          <p id={descriptionId} className={cn("mt-1.5 text-xs", error ? "text-red-700" : "text-slate-600")}>
            {error ?? hint}
          </p>
        )}
      </div>
    );
  }

  const issueHint = issue
    ? `Sprzedaż ${formatPortfolioDate(issue.saleStart)} – ${formatPortfolioDate(issue.saleEnd)}.`
    : "Wpisz symbol, np. EDO1136, lub wybierz emisję z listy.";

  return (
    <form
      ref={form}
      id="dodaj-zakup"
      method="post"
      noValidate
      aria-labelledby="purchase-form-title"
      aria-busy={pending !== null}
      onSubmit={submit}
      className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6"
    >
      <h2 id="purchase-form-title" className="text-lg font-semibold">
        Nowy zakup
      </h2>
      {notice && (
        <p
          ref={summary}
          tabIndex={-1}
          role="alert"
          className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-950"
        >
          {notice.message}
        </p>
      )}
      <fieldset
        disabled={pending !== null || uncertain !== null || sessionExpired}
        className="mt-4 grid min-w-0 gap-4 sm:grid-cols-2"
      >
        {field("issue", "Emisja", issueHint, {
          ref: issueInput,
          list: "portfolio-issues",
          autoComplete: "off",
          autoCapitalize: "characters",
          spellCheck: false,
          maxLength: 7,
        })}
        <datalist id="portfolio-issues">
          {issues.map(({ issue }) => (
            <option key={issue} value={issue} />
          ))}
        </datalist>
        {field("purchaseDate", "Data zakupu", undefined, {
          type: "date",
          min: issue?.saleStart ?? "2014-11-15",
          max: issue && issue.saleEnd < today ? issue.saleEnd : today,
        })}
        {field("quantity", "Liczba obligacji", "W sztukach.", { inputMode: "numeric" })}
        {field("firstYearRate", "Oprocentowanie pierwszego roku", "W procentach, np. 6,50.", { inputMode: "decimal" })}
        {field("margin", "Marża", "W punktach procentowych, np. 1,25.", { inputMode: "decimal" })}
      </fieldset>
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <Button type="submit" size="lg" disabled={pending !== null || sessionExpired}>
          {pending === "save" ? "Zapisywanie…" : uncertain ? "Ponów zapis" : "Zapisz zakup"}
        </Button>
        {uncertain ? (
          <>
            <Button
              type="button"
              size="lg"
              variant="outline"
              onClick={review}
              disabled={pending !== null || sessionExpired}
            >
              {pending === "review" ? "Pobieranie…" : "Sprawdź listę zakupów"}
            </Button>
            {reviewed && (
              <>
                <a href="#lista-zakupow" className="px-2 text-sm font-medium text-indigo-700 underline">
                  Przejdź do listy
                </a>
                <Button type="button" size="lg" variant="ghost" onClick={unlockDraft} disabled={sessionExpired}>
                  Odblokuj pola
                </Button>
                <Button type="button" size="lg" variant="ghost" onClick={onClose}>
                  Zamknij formularz
                </Button>
              </>
            )}
          </>
        ) : (
          <Button type="button" size="lg" variant="ghost" onClick={onClose} disabled={pending !== null}>
            Anuluj
          </Button>
        )}
      </div>
    </form>
  );
}
