import { useEffect, useMemo, useRef, useState, type ComponentProps, type SubmitEvent } from "react";
import { Button } from "@/components/ui/button";
import { bondCatalogLookup } from "@/lib/bonds/catalog";
import {
  draftFromPurchase,
  draftWithIssue,
  makeSubmission,
  reconcilePurchaseEdit,
  sendPurchase,
  sendPurchaseEdit,
  validatePurchaseDraft,
  type FieldErrors,
  type PurchaseDraft,
  type PurchaseFormField,
} from "@/lib/portfolio-client";
import { formatPortfolioDate } from "@/lib/portfolio-format";
import { cn } from "@/lib/utils";
import type { BondIssue, PurchaseEdit, PurchaseList, PurchaseSubmission, ValuedPurchase } from "@/types";

const emptyDraft: PurchaseDraft = { issue: "", purchaseDate: "", quantity: "", firstYearRate: "", margin: "" };
const fieldLabels = {
  issue: "Emisja",
  purchaseDate: "Data zakupu",
  quantity: "Liczba obligacji",
  firstYearRate: "Oprocentowanie pierwszego roku",
  margin: "Marża",
} satisfies Record<PurchaseFormField, string>;
interface Notice {
  message: string;
  fields?: FieldErrors;
}

interface Props {
  purchase?: ValuedPurchase;
  today: string;
  issues: readonly BondIssue[];
  catalogReady: boolean;
  catalogLoading: boolean;
  sessionExpired: boolean;
  onSessionExpired: () => void;
  onSaved: (result?: "confirmed" | "matches") => void;
  onClose: () => void;
  onReview: () => Promise<PurchaseList | null>;
}

interface EditReview {
  status: "review";
  reason: "conflict" | "uncertain";
  attempt: PurchaseEdit;
  current?: ValuedPurchase;
}

type EditState = { status: "ready"; revision: string } | EditReview | { status: "missing" };

const fieldClass =
  "min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900 focus-visible:border-indigo-600 focus-visible:outline-2 focus-visible:outline-indigo-600 aria-invalid:border-red-600 disabled:bg-slate-100";

export default function PurchaseForm({
  purchase,
  today,
  issues,
  catalogReady,
  catalogLoading,
  sessionExpired,
  onSessionExpired,
  onSaved,
  onClose,
  onReview,
}: Props) {
  const [draft, setDraft] = useState(() => (purchase ? draftFromPurchase(purchase) : emptyDraft));
  const [editState, setEditState] = useState<EditState | null>(() =>
    purchase ? { status: "ready", revision: purchase.revision } : null,
  );
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pending, setPending] = useState<"save" | "review" | null>(null);
  const [uncertain, setUncertain] = useState<PurchaseSubmission | null>(null);
  const [reviewed, setReviewed] = useState(false);
  const requestInFlight = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  const issueInput = useRef<HTMLInputElement>(null);
  const summary = useRef<HTMLParagraphElement>(null);
  const lastSelectedIssue = useRef("");
  const focusedIssue = useRef(false);
  const catalog = useMemo(() => bondCatalogLookup(issues), [issues]);
  const orderedIssues = useMemo(
    () => issues.toSorted((a, b) => b.saleStart.localeCompare(a.saleStart) || a.issue.localeCompare(b.issue)),
    [issues],
  );
  const issue = catalog.get(draft.issue.trim().toUpperCase());

  function changeField(name: PurchaseFormField, value: string) {
    if (name === "issue" && !purchase && catalogReady) {
      const next = catalog.get(value.trim().toUpperCase());
      if (next && next.issue !== lastSelectedIssue.current) {
        lastSelectedIssue.current = next.issue;
        setDraft((previous) => draftWithIssue(previous, value, next));
        return;
      }
    }
    setDraft((previous) => ({ ...previous, [name]: value }));
  }

  useEffect(() => {
    if (!catalogReady || focusedIssue.current) return;
    focusedIssue.current = true;
    const formId = purchase ? "edytuj-zakup" : "dodaj-zakup";
    if (document.activeElement === document.body || document.activeElement?.getAttribute("aria-controls") === formId) {
      issueInput.current?.focus();
    }
  }, [catalogReady, purchase]);

  useEffect(() => {
    if (!notice) return;
    const firstError = form.current?.querySelector<HTMLInputElement>('input[aria-invalid="true"]:enabled');
    (firstError ?? summary.current)?.focus();
  }, [notice]);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (requestInFlight.current || sessionExpired || (editState && editState.status !== "ready")) return;

    let attempt = uncertain;
    if (!attempt) {
      if (!catalogReady) return;
      const validated = validatePurchaseDraft(draft, today, catalog);
      if (!validated.input) {
        setNotice({ message: "Popraw dane zakupu.", fields: validated.errors });
        return;
      }
      if (purchase && editState?.status === "ready") {
        await saveEdit(purchase.id, { ...validated.input, expectedRevision: editState.revision });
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

  async function saveEdit(id: string, attempt: PurchaseEdit) {
    requestInFlight.current = true;
    setPending("save");
    setNotice(null);
    const result = await sendPurchaseEdit(id, attempt);
    requestInFlight.current = false;
    setPending(null);

    switch (result.status) {
      case "saved":
        onSaved();
        return;
      case "session":
        onSessionExpired();
        return;
      case "missing":
        showMissing();
        void onReview();
        return;
      case "rejected":
        setNotice({ message: result.message, fields: result.fieldErrors });
        return;
      case "conflict":
      case "uncertain":
        await checkEdit(id, { status: "review", reason: result.status, attempt });
    }
  }

  async function checkEdit(id: string, review: EditReview) {
    requestInFlight.current = true;
    setPending("review");
    setEditState(review);
    const list = await onReview();
    requestInFlight.current = false;
    setPending(null);

    const result = reconcilePurchaseEdit(id, review.attempt, list, review.reason);
    switch (result.status) {
      case "matches":
        onSaved("matches");
        return;
      case "missing":
        showMissing();
        return;
      case "read_failed":
        setNotice({
          message:
            review.reason === "conflict"
              ? "Zakup się zmienił. Nie udało się pobrać aktualnej wersji. Ponów odczyt."
              : "Nie udało się potwierdzić zapisu ani pobrać aktualnej wersji. Ponów odczyt.",
        });
        return;
      case "review":
        setEditState({ ...review, current: result.current });
        setNotice({
          message:
            review.reason === "conflict"
              ? "Zakup się zmienił. Porównaj swój szkic z aktualną wersją."
              : "Aktualne dane różnią się od wysłanego szkicu. Porównaj obie wersje przed ponownym zapisem.",
        });
    }
  }

  function showMissing() {
    setEditState({ status: "missing" });
    setNotice({ message: "Zakup jest niedostępny. Możesz zamknąć formularz." });
  }

  function acceptCurrentRevision(current: ValuedPurchase) {
    setEditState({ status: "ready", revision: current.revision });
    setNotice({ message: "Szkic zachowany. Sprawdź pola i zapisz zmiany, gdy będą gotowe." });
  }

  async function review() {
    if (requestInFlight.current) return;
    requestInFlight.current = true;
    setPending("review");
    const loaded = (await onReview()) !== null;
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
            changeField(name, event.target.value);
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
  const editReview = editState?.status === "review" ? editState : null;
  const current = editReview?.current;
  const editBlocked = editState !== null && editState.status !== "ready";

  return (
    <form
      ref={form}
      id={purchase ? "edytuj-zakup" : "dodaj-zakup"}
      method="post"
      noValidate
      aria-labelledby="purchase-form-title"
      aria-busy={pending !== null || catalogLoading}
      onSubmit={submit}
      className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6"
    >
      <h2 id="purchase-form-title" className="text-lg font-semibold">
        {purchase ? "Edytuj zakup" : "Nowy zakup"}
      </h2>
      {!catalogReady && !catalogLoading && !sessionExpired && !uncertain && !editBlocked && (
        <p role="status" className="mt-3 text-sm text-slate-700">
          Ponów odczyt portfela, aby wczytać katalog emisji.
        </p>
      )}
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
      <div className={cn("mt-4 grid min-w-0 gap-4", current && "lg:grid-cols-2")}>
        <fieldset
          disabled={pending !== null || uncertain !== null || sessionExpired || editBlocked}
          className="grid min-w-0 gap-4 sm:grid-cols-2"
        >
          {current && <legend className="mb-3 text-sm font-semibold text-slate-800">Twój szkic</legend>}
          {field("issue", fieldLabels.issue, issueHint, {
            ref: issueInput,
            disabled: !catalogReady,
            list: "portfolio-issues",
            autoComplete: "off",
            autoCapitalize: "characters",
            spellCheck: false,
            maxLength: 7,
          })}
          <datalist id="portfolio-issues">
            {orderedIssues.map(({ issue }) => (
              <option key={issue} value={issue} />
            ))}
          </datalist>
          {field("purchaseDate", fieldLabels.purchaseDate, undefined, {
            type: "date",
            min: issue?.saleStart ?? "2014-11-15",
            max: issue && issue.saleEnd < today ? issue.saleEnd : today,
          })}
          {field("quantity", fieldLabels.quantity, "W sztukach.", { inputMode: "numeric" })}
          {field("firstYearRate", fieldLabels.firstYearRate, "W procentach, np. 6,50.", { inputMode: "decimal" })}
          {field("margin", fieldLabels.margin, "W punktach procentowych, np. 1,25.", { inputMode: "decimal" })}
        </fieldset>
        {current && <CurrentPurchase purchase={current} />}
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <Button
          type="submit"
          size="lg"
          disabled={pending !== null || sessionExpired || editBlocked || (!catalogReady && !uncertain)}
        >
          {pending === "save"
            ? "Zapisywanie…"
            : uncertain
              ? "Ponów zapis"
              : purchase
                ? "Zapisz zmiany"
                : "Zapisz zakup"}
        </Button>
        {current && (
          <Button
            type="button"
            size="lg"
            variant="outline"
            onClick={() => {
              acceptCurrentRevision(current);
            }}
          >
            Użyj aktualnej wersji
          </Button>
        )}
        {purchase && editReview && !current && (
          <Button
            type="button"
            size="lg"
            variant="outline"
            disabled={pending !== null || sessionExpired}
            onClick={() => {
              if (!requestInFlight.current) void checkEdit(purchase.id, editReview);
            }}
          >
            {pending === "review" ? "Pobieranie…" : "Ponów odczyt zakupu"}
          </Button>
        )}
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

function CurrentPurchase({ purchase }: { purchase: ValuedPurchase }) {
  return (
    <section
      aria-labelledby="current-purchase-title"
      className="min-w-0 rounded-lg border border-slate-200 bg-slate-50 p-4"
    >
      <h3 id="current-purchase-title" className="text-sm font-semibold text-slate-900">
        Aktualne dane zakupu
      </h3>
      <dl className="mt-3 grid gap-y-2 text-sm sm:grid-cols-2 sm:gap-x-4">
        <div>
          <dt className="text-slate-600">{fieldLabels.issue}</dt>
          <dd>{purchase.issue}</dd>
        </div>
        <div>
          <dt className="text-slate-600">{fieldLabels.purchaseDate}</dt>
          <dd>
            <time dateTime={purchase.purchaseDate}>{formatPortfolioDate(purchase.purchaseDate)}</time>
          </dd>
        </div>
        <div>
          <dt className="text-slate-600">{fieldLabels.quantity}</dt>
          <dd>{purchase.quantity}</dd>
        </div>
        <div>
          <dt className="text-slate-600">{fieldLabels.firstYearRate}</dt>
          <dd>{purchase.firstYearRate}%</dd>
        </div>
        <div>
          <dt className="text-slate-600">{fieldLabels.margin}</dt>
          <dd>{purchase.margin} p.p.</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-slate-600">Wersja</dt>
          <dd className="break-all">{purchase.revision}</dd>
        </div>
      </dl>
    </section>
  );
}
