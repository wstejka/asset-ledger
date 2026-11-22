import { useCallback, useEffect, useRef, useState } from "react";
import type { PurchaseList } from "@/types";
import {
  createPortfolioClock,
  createPortfolioReader,
  createPortfolioRefresher,
  type PortfolioReadError,
  type PortfolioRefreshMode,
  type PortfolioRefreshState,
} from "@/lib/portfolio-client";

export interface PortfolioInitialState {
  list: PurchaseList | null;
  serverInstantUtc: string;
  valuationDate: string;
  error: PortfolioReadError | null;
}

export function usePortfolio(initial: PortfolioInitialState) {
  const [state, setState] = useState<PortfolioRefreshState>(() => ({
    list: initial.list,
    today: initial.valuationDate,
    error: initial.error,
    refreshing: false,
    awaitingSavedPurchase: false,
  }));
  const [reader] = useState(() => createPortfolioReader(initial.list));
  const refreshRef = useRef<ReturnType<typeof createPortfolioRefresher>>(null);
  const refresh = useCallback((mode?: PortfolioRefreshMode) => refreshRef.current?.(mode) ?? Promise.resolve(null), []);

  useEffect(() => {
    // Navigation may have started before Warsaw midnight, even if hydration finished after it.
    const clock = createPortfolioClock(initial.serverInstantUtc, performance.timeOrigin);
    let mounted = true;
    refreshRef.current = createPortfolioRefresher(reader, clock, setState, () => mounted);
    let checkedDay = initial.valuationDate;
    let checkedDeadline = Date.parse(initial.serverInstantUtc) >= Date.parse(`${checkedDay}T04:30:00Z`);
    const check = (resume: boolean) => {
      if (document.visibilityState !== "visible") return;
      const today = clock.today();
      const deadlinePassed = clock.instant().getTime() >= Date.parse(`${today}T04:30:00Z`);
      const changed = today !== checkedDay || deadlinePassed !== checkedDeadline;
      checkedDay = today;
      checkedDeadline = deadlinePassed;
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
      mounted = false;
      reader.cancel();
      refreshRef.current = null;
    };
  }, [initial.serverInstantUtc, initial.valuationDate, refresh, reader]);

  return {
    ...state,
    stale: state.list !== null && state.list.valuationDate < state.today,
    catalogReady:
      state.list !== null && state.error === null && !state.refreshing && state.list.valuationDate >= state.today,
    refresh,
  };
}
