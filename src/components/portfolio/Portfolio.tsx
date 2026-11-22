import { useEffect, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { usePortfolio, type PortfolioInitialState } from "@/components/hooks/usePortfolio";
import { Button } from "@/components/ui/button";
import type { BondIssue, ValuedPurchase } from "@/types";
import PortfolioSummary from "./PortfolioSummary";
import PurchaseForm from "./PurchaseForm";
import PurchaseList from "./PurchaseList";

const emptyCatalog: readonly BondIssue[] = [];

export default function Portfolio({ initial }: { initial: PortfolioInitialState }) {
  const { list, today, error, refreshing, stale, catalogReady, awaitingSavedPurchase, refresh } = usePortfolio(initial);
  const [editor, setEditor] = useState<{ purchase: ValuedPurchase | null } | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [saveSessionExpired, setSaveSessionExpired] = useState(false);
  const formTrigger = useRef<HTMLButtonElement>(null);
  const listHeading = useRef<HTMLHeadingElement>(null);
  const login = useRef<HTMLAnchorElement>(null);

  const sessionExpired = error === "session" || saveSessionExpired;

  useEffect(() => {
    if (sessionExpired) login.current?.focus();
  }, [sessionExpired]);

  function openForm(purchase: ValuedPurchase | null, trigger: HTMLButtonElement) {
    formTrigger.current = trigger;
    setSaved(null);
    setEditor({ purchase });
    void refresh("replace");
  }

  function closeForm() {
    const trigger = formTrigger.current;
    setEditor(null);
    requestAnimationFrame(() => {
      if (document.activeElement === document.body) {
        (trigger?.isConnected ? trigger : listHeading.current)?.focus();
      }
    });
  }

  function handleSaved(result: "confirmed" | "matches" = "confirmed") {
    const trigger = formTrigger.current;
    const saveMessage = editor?.purchase ? "Zmiany zapisano." : "Zakup zapisano.";
    setSaved(
      result === "confirmed" ? saveMessage : "Odczyt potwierdza, że aktualne dane zakupu są zgodne z wysłanym szkicem.",
    );
    closeForm();
    if (result === "confirmed") {
      void refresh("after-save").then(() => {
        requestAnimationFrame(() => {
          if (trigger && !trigger.isConnected && document.activeElement === document.body) {
            listHeading.current?.focus();
          }
        });
      });
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">Zakupy obligacji</h1>
        <Button
          type="button"
          size="lg"
          aria-expanded={editor?.purchase === null}
          aria-controls={editor?.purchase === null ? "dodaj-zakup" : undefined}
          disabled={sessionExpired || editor !== null}
          onClick={(event) => {
            openForm(null, event.currentTarget);
          }}
          className="bg-indigo-700 text-white hover:bg-indigo-800"
        >
          <Plus aria-hidden="true" />
          Dodaj nowe
        </Button>
      </div>

      {sessionExpired && (
        <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          {saved && `${saved} `}Sesja wygasła.{" "}
          <a ref={login} href="/auth/signin" className="font-semibold underline">
            Zaloguj się ponownie
          </a>
        </p>
      )}
      {saved && !sessionExpired && (
        <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-950">
          {saved}
        </p>
      )}
      {editor && (!sessionExpired || !editor.purchase) && (
        <PurchaseForm
          purchase={editor.purchase ?? undefined}
          today={today}
          issues={list?.catalog ?? emptyCatalog}
          catalogReady={catalogReady}
          catalogLoading={refreshing}
          sessionExpired={sessionExpired}
          onSessionExpired={() => {
            setSaveSessionExpired(true);
          }}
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
              {awaitingSavedPurchase && <p>Widok może jeszcze nie uwzględniać ostatniego zapisu.</p>}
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
                <PurchaseList
                  purchases={list.purchases}
                  headingRef={listHeading}
                  onEdit={openForm}
                  editorOpen={editor !== null}
                  editingId={editor?.purchase?.id}
                />
              </section>
            </>
          )}
        </>
      )}
    </div>
  );
}
