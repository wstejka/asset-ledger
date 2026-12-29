# Weryfikacja monitoringu wycen

## 1.1 Testy lokalne — 49 z 49 przeszło

29 grudnia 2026, 10:15:17–10:15:18 UTC, Node.js 26.13.0. Polecenie `npm run test:portfolio-jobs:unit` uruchomiono w kopii z zainstalowanymi zależnościami. Przed uruchomieniem porównano kod, testy, konfigurację Vitest i pliki zależności z rewizją `19a80b84c82523fa6f21e7ef11a6b8a91b0eca4b`. Nie było różnic w tym zakresie.

- **CPI — 31 testów Vitest.** [Obie nazwy CSV](../../../scripts/portfolio-jobs-gus.test.mjs#L31-L51) dały indeks 103,5 za październik 2026 dla okresu od grudnia. W [symulacji](../../../scripts/portfolio-jobs-freshness.test.mjs#L174-L203) 24 h mieściły się w limicie, 24 h 1 s i 48 h po pominięciu przekraczały go. Odrzucony zapis nie potwierdził zastosowania CPI.
- **Sygnał Workera — 18 testów z podtestami.** [Atrapy bazy i monitora](../../../scripts/portfolio-jobs-monitor.test.mjs#L109-L204) potwierdziły brak sygnału przy błędzie przed zapisem, wysłanie samej daty po skutecznym ponowieniu oraz brak powtórnego sygnału po duplikacie.
