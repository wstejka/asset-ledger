import { useCallback, useEffect, useRef, useState } from "react";
import type { PurchaseList } from "@/types";
import {
  createPortfolioClock,
  createPortfolioReader,
  type PortfolioReadError,
  type PortfolioRefreshMode,
} from "@/lib/portfolio-client";

export interface PortfolioInitialState {
  list: PurchaseList | null;
  serverInstantUtc: string;
  valuationDate: string;
  error: PortfolioReadError | null;
}

export function usePortfolio(initial: PortfolioInitialState) {
  const [state, setState] = useState(() => ({
    list: initial.list,
    today: initial.valuationDate,
    error: initial.error,
    refreshing: false,
    awaitingSavedPurchase: false,
  }));
  const [reader] = useState(() => createPortfolioReader(initial.list));
  const clockRef = useRef<ReturnType<typeof createPortfolioClock>>(null);
  const replacement = useRef(0);

  const refresh = useCallback(
    async (mode?: PortfolioRefreshMode): Promise<boolean> => {
      const clock = clockRef.current;
      if (!clock) return false;
      if (mode) replacement.current++;
      const currentReplacement = replacement.current;

      // A read started before midnight can finish on the next Warsaw day.
      for (const readMode of [mode, undefined]) {
        const result = reader.read(readMode);
        const observedDay = clock.today();
        const awaitingSavedPurchase = reader.awaitingSavedPurchase;
        setState((current) => ({ ...current, today: observedDay, refreshing: true, awaitingSavedPurchase }));
        const next = await result;
        if (!next || currentReplacement !== replacement.current || clockRef.current !== clock) return false;
        if (next.error) {
          const today = clock.today();
          const error = next.error;
          setState((current) => ({
            ...current,
            list: error === "session" ? null : current.list,
            today,
            error: current.error === "session" ? "session" : error,
            refreshing: false,
          }));
          return false;
        }

        clock.sync(next.list.serverInstantUtc, next.startedAt);
        const today = clock.today();
        setState({
          list: next.list,
          today,
          error: null,
          refreshing: false,
          awaitingSavedPurchase: reader.awaitingSavedPurchase,
        });
        if (next.list.valuationDate >= today) return true;
      }
      return false;
    },
    [reader],
  );

  useEffect(() => {
    // Navigation may have started before Warsaw midnight, even if hydration finished after it.
    const clock = createPortfolioClock(initial.serverInstantUtc, performance.timeOrigin);
    clockRef.current = clock;
    let checkedDay = initial.valuationDate;
    const check = (resume: boolean) => {
      if (document.visibilityState !== "visible") return;
      const today = clock.today();
      const changed = today !== checkedDay;
      checkedDay = today;
      if (resume || changed) void refresh();
    };
    const resume = () => {
      check(true);
    };
    const interval = window.setInterval(() => {
      check(false);
    }, 60_000);
    check(false);
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("focus", resume);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("focus", resume);
      reader.cancel();
      clockRef.current = null;
    };
  }, [initial.serverInstantUtc, initial.valuationDate, refresh, reader]);

  return {
    ...state,
    stale: state.list !== null && state.list.valuationDate < state.today,
    refresh,
  };
}
