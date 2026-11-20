import { useRef, useState } from "react";
import { Plus } from "lucide-react";
import { usePortfolio, type PortfolioInitialState } from "@/components/hooks/usePortfolio";
import { Button } from "@/components/ui/button";
import PortfolioSummary from "./PortfolioSummary";
import PurchaseForm from "./PurchaseForm";
import PurchaseList from "./PurchaseList";

export default function Portfolio({ initial }: { initial: PortfolioInitialState }) {
  const { list, today, error, refreshing, stale, awaitingSavedPurchase, refresh } = usePortfolio(initial);
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveSessionExpired, setSaveSessionExpired] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const login = useRef<HTMLAnchorElement>(null);

  const sessionExpired = error === "session" || saveSessionExpired;

  function closeForm() {
    setOpen(false);
    requestAnimationFrame(() => toggle.current?.focus());
  }

  function handleSaved() {
    setSaved(true);
    closeForm();
    void refresh("after-save");
  }

  function handleSessionExpired() {
    setSaveSessionExpired(true);
    requestAnimationFrame(() => login.current?.focus());
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">Zakupy obligacji</h1>
        <Button
          ref={toggle}
          type="button"
          size="lg"
          aria-expanded={open}
          aria-controls={open ? "dodaj-zakup" : undefined}
          disabled={sessionExpired}
          onClick={() => {
            setSaved(false);
            setOpen(true);
          }}
          className="bg-indigo-700 text-white hover:bg-indigo-800"
        >
          <Plus aria-hidden="true" />
          Dodaj nowe
        </Button>
      </div>

      {sessionExpired && (
        <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          {saved ? "Zakup zapisano. " : ""}Sesja wygasła.{" "}
          <a ref={login} href="/auth/signin" className="font-semibold underline">
            Zaloguj się ponownie
          </a>
        </p>
      )}
      {saved && !sessionExpired && (
        <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-950">
          Zakup zapisano.
        </p>
      )}
      {open && (
        <PurchaseForm
          today={today}
          sessionExpired={sessionExpired}
          onSessionExpired={handleSessionExpired}
          onSaved={handleSaved}
          onClose={closeForm}
          onReview={() => refresh("replace")}
        />
      )}

      {!sessionExpired && (
        <>
          {(refreshing || awaitingSavedPurchase) && (
            <div role="status" className="space-y-1 text-sm text-slate-700">
              {refreshing && <p>Trwa odświeżanie portfela…</p>}
              {awaitingSavedPurchase && <p>Widok może jeszcze nie uwzględniać zapisanego zakupu.</p>}
            </div>
          )}
          {error === "read" && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
              <p role="alert">Nie udało się {list ? "odświeżyć" : "pobrać danych"} portfela.</p>
              <Button type="button" variant="outline" disabled={refreshing} onClick={() => void refresh()}>
                Ponów odczyt
              </Button>
            </div>
          )}
          {list && (
            <>
              <PortfolioSummary list={list} stale={stale} />
              <section id="lista-zakupow" aria-label="Zapisane zakupy" tabIndex={-1} aria-busy={refreshing}>
                <PurchaseList list={list} />
              </section>
            </>
          )}
        </>
      )}
    </div>
  );
}
