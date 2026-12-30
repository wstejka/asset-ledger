import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { formatPln, formatPortfolioDate } from "@/lib/portfolio-format";
import type { ValuedPurchase } from "@/types";

interface Props {
  purchase: ValuedPurchase;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export default function DeletePurchaseDialog({ purchase, busy, onCancel, onConfirm }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="delete-title"
      aria-describedby="delete-details delete-warning"
      className="m-auto w-[min(26rem,92vw)] rounded-xl bg-white p-6 text-slate-900 shadow-xl backdrop:bg-slate-950/50"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onCancel();
      }}
    >
      <h2 id="delete-title" className="text-xl font-semibold">
        Usunąć zakup?
      </h2>
      <p id="delete-details" className="mt-4 rounded-lg bg-slate-50 p-3 text-sm leading-6">
        <strong>{purchase.issue}</strong> · {formatPortfolioDate(purchase.purchaseDate)}
        <br />
        {purchase.quantity} szt. · Kapitał {formatPln(purchase.valuation.capitalPln)}
      </p>
      <p id="delete-warning" className="mt-4 text-sm">
        Usunięcia wpisu z portfela nie można cofnąć.
      </p>
      <div className="mt-6 flex flex-wrap justify-end gap-3">
        <Button type="button" className="min-h-11" variant="outline" disabled={busy} onClick={onCancel}>
          Anuluj
        </Button>
        <Button
          type="button"
          className="min-h-11 bg-red-700 hover:bg-red-800"
          variant="destructive"
          disabled={busy}
          onClick={onConfirm}
        >
          {busy ? "Usuwanie…" : "Usuń trwale"}
        </Button>
      </div>
    </dialog>
  );
}
