---
date: 2026-12-28T14:49:06+01:00
researcher: Codex
git_commit: 5cd095a81308405825a1f27ec3354c42ee789d66
branch: master
repository: wstejka/asset-ledger
topic: "Aktualność CPI — kontrakt GUS i lokalna integracja dla ryzyk #1 i #4"
tags: [research, codebase, cpi, portfolio-jobs]
status: complete
last_updated: 2026-12-28
last_updated_by: Codex
---

# Research — aktualność CPI

**Data** 2026-12-28T14:49:06+01:00 · **Autor** Codex · **Repozytorium** wstejka/asset-ledger · **Gałąź** master · **Commit** 5cd095a81308405825a1f27ec3354c42ee789d66

## Research Question

Jak lokalnie wykryć opóźnienie po zmianie nazwy CSV, zastąpienie poprawnego CPI i przedstawienie braku odsetek jako zera? Zakres wyznacza [plan testów](../../foundation/test-plan.md#L33) w wierszach 33–43 i 79–86. Analiza statyczna lokalnego drzewa, w tym nieśledzonego planu testów. Bez uruchamiania testów, odpytywania GUS i kontroli wdrożeń.

## Summary

- **#1.** Ścieżka CSV dopuszcza już sufiks liczbowy. W badanym kontrakcie brakuje porównania wyniku dla zwykłej nazwy i `_2` przy identycznej publikacji (`workers/jobs/gus.ts:13–18,116–132`, `scripts/portfolio-jobs-gus.test.mjs:17–73`).
- **#4.** Rewizja tabeli, konflikt z zapisaną publikacją i brak indeksu potrzebnego zakupowi mają różne skutki. Lokalny scenariusz bada aplikację po odzyskaniu działania. Nie dowodzi, że w czasie awarii użytkownik widzi ostrzeżenie i właściwe kwoty (`scripts/test-portfolio-jobs.mjs:174–194,292–305`, `scripts/purchase-integration-worker.mjs:198–255`).
- **Granica odbioru.** Udany import nie rozstrzyga limitu 24 h od publikacji. Pytanie 3 nadal blokuje S-06 (`context/foundation/prd.md:72,120`, `context/foundation/roadmap.md:262–264`).

## Detailed Findings

### Kontrakt publikacji GUS

`checkGus` wybiera najnowszy miesiąc komunikatu, sprawdza jego zgodność z URL i datą wyceny, a przy luce szuka pośrednich publikacji w archiwum. Z elementów `span.file-url` wybiera jeden unikalny oficjalny adres. Powtórzenie adresu jest dopuszczalne. Zwykła nazwa i `_2` na tej samej stronie to dwa różne adresy i błąd niejednoznaczności (`workers/jobs/gus.ts:116–191`).

Dla kontrolowanego źródła z historią do września 2026 warto sprawdzić osobno każdą nazwę, faktycznie pobrany URL oraz ten sam wynik biznesowy. Dane za **2026-10**, komunikat **2026-11-13**, indeks **103.5** i powiązanie z okresem **2026-12** wynikają z `scripts/fixtures/portfolio-jobs-gus.ts:3–28`, `scripts/portfolio-jobs-gus.test.mjs:17–43` i `workers/jobs/gus.ts:204–218`. Czas pobrania jest tworzony podczas odczytu, więc porównanie skrótów między niezależnymi pobraniami może dać fałszywy alarm (`workers/jobs/gus.ts:134–139,211–214`).

HTTP 200 z błędną zawartością nie wystarcza. Parser CSV odczytuje Windows-1250, wymaga kolumn i wybiera Polskę, CPI ogółem oraz podstawę „Analogiczny miesiąc poprzedniego roku = 100”. Pomija nienumeryczne wartości i odrzuca zduplikowany miesiąc. Brak wymaganego miesiąca po filtracji przerywa sprawdzenie (`scripts/inflation-source.mjs:257–293`, `workers/jobs/gus.ts:189–196`). Warto rozdzielić błędną serię, pusty indeks, duplikat i brak pliku od awarii transportu.

### Kiedy zachować dane, a kiedy pokazać brak

- **Rewizja CSV.** Gdy istnieje wiersz, lecz wartość różni się od datowanego komunikatu, worker loguje miesiąc i używa komunikatu. D8 chroni uprzednio ustaloną stopę. Sama rozbieżność liczby nie wywołuje w tej ścieżce ostrzeżenia o awarii (`context/foundation/prd.md:91,99`, `workers/jobs/gus.ts:192–205`).
- **Konflikt publikacji.** Przy ponownym odczycie zapisanego miesiąca inny identyfikator publikacji lub zmieniony indeks tego samego identyfikatora powoduje wyjątek. Dla błędu walidacji źródła worker próbuje zapisać `invalid_source` przed publikacją wycen. Przy skutecznym zapisie błędu oczekiwane są `failed`, poprzednia treść i wersja CPI, zachowane wyceny w bazie oraz niezmieniony czas sprawdzenia. Zweryfikować odczyt przed ponowieniem. Błąd po zarejestrowaniu sprawdzenia może już zmienić ten czas (`scripts/inflation-source.mjs:211–229`, `workers/jobs/index.ts:219–257`, `supabase/migrations/20261121125307_cpi_publications_and_job_runs.sql:223–234,284–334`).
- **Brak potrzebnego CPI w zatwierdzonej historii.** Po rozpoczęciu naliczania w okresie indeksowanym brak powiązania daje kapitał, `interestPln: null` i `missing_cpi`. W dniu rozpoczęcia okresu upłynęło zero dni i nowy indeks nie jest jeszcze wymagany (`src/lib/bonds/calculate.ts:25–42`). Przebieg może wtedy zakończyć się sukcesem z niedostępnymi wycenami. SQL zapisuje przyczynę, wartość null i liczbę niedostępnych pozycji (`supabase/migrations/20261121153000_guard_valuation_freshness.sql:42–90`).

### Lokalny zapis, lista i podsumowanie

Worker liczy wyceny z kandydującego zbioru. Końcowe RPC wiąże import, wersję danych, rewizje zakupów i zakończenie przebiegu w jednej transakcji. Sprawdza też dzień warszawski przed zapisem i po nim (`workers/jobs/index.ts:142–155,230–237`, `supabase/migrations/20261121153000_guard_valuation_freshness.sql:16–90`). GET przelicza zakupy na dzień odczytu. Trzeba osobno sprawdzić trwały zapis i odpowiedź dla kontrolowanego dnia. Zachowanie zbioru CPI po awarii nie zamraża kwoty odsetek na kolejny dzień (`src/lib/services/purchases.ts:55–68,157–205`, `src/pages/dashboard.astro:20`).

Po błędzie dzisiejszego przebiegu dashboard informuje o korzystaniu z ostatniego zatwierdzonego CPI. Brak potwierdzenia źródła lub wiek sprawdzenia co najmniej 24 h stanowi odrębny sygnał (`src/lib/portfolio-summary.ts:32–51`, `src/components/portfolio/PortfolioSummary.tsx:48–65`). Dla portfela mieszanego sprawdzić łączny kapitał, sumę dostępnych odsetek, licznik braków, „Wynik niepełny” i przyczynę na właściwym zakupie. Gdy w niepustym portfelu brakuje odsetek dla wszystkich pozycji, suma to null i „Odsetki niedostępne”. Dostępne zero zachowuje wartość liczbową (`src/lib/portfolio-summary.ts:9–29`, `src/components/portfolio/PortfolioSummary.tsx:69–86`, `src/components/portfolio/PurchaseList.tsx:23–25`).

### Czas uwzględnienia publikacji

W konfiguracji repozytorium preview ma harmonogram 02:00 UTC, produkcja ma wyłączone zadanie i pusty harmonogram. To koryguje opis preview w `AGENTS.md` w zakresie konfiguracji pliku (`workers/jobs/wrangler.jsonc:10–27`). Po ukończeniu przebiegu kolejne wywołanie dla tego samego dnia warszawskiego nie uzyska przydziału (`supabase/migrations/20261121125307_cpi_publications_and_job_runs.sql:244–262`). Samo dodanie wywołań nie rozwiązuje tej blokady.

Dla syntetycznej publikacji o 02:00:01 UTC po sprawdzeniu o 02:00:00 UTC do kolejnego planowego startu pozostaje 23 h 59 min 59 s. Przy pominięciu tego startu do następnego upływa 47 h 59 min 59 s, jeszcze przed zapisem. To model harmonogramu preview przy punktualnych startach bez dodatkowego uruchomienia (`workers/jobs/wrangler.jsonc:22`, `context/foundation/test-plan.md:79`).

W scenariuszu z kontrolowanym czasem liczyć od chwili udostępnienia komunikatu do potwierdzonego odczytu nowej wersji i odpowiadających jej wycen po zatwierdzeniu transakcji. W badanym modelu `published_on` ma dokładność dnia, `lastSourceCheckAt` opisuje sprawdzenie, a `finished_at` powstaje wewnątrz transakcji. Te pola nie dają dokładnej godziny publikacji GUS ani chwili widoczności zmiany dla czytelnika (`supabase/migrations/20261121125307_cpi_publications_and_job_runs.sql:42–43,223–234`, `supabase/migrations/20261121153000_guard_valuation_freshness.sql:84–90`).

## Code References

Polecenia z `package.json:33–39` i zakres istniejących prób do wykorzystania w planie.

- `npm run test:portfolio-jobs:unit` — kontrolowany fetch, wybór URL, niejednoznaczność i transport (`scripts/portfolio-jobs-gus.test.mjs:25–147`). Ochronę historii i wybór serii sprawdza też osobny plik `scripts/reference-data.test.mjs:265–295`.
- `npm run test:portfolio-jobs:local` — workerd, odpowiedź 503, ponowienie i odczyt aplikacji po sukcesie (`scripts/fixtures/portfolio-jobs-worker.ts:14–54`, `scripts/test-portfolio-jobs.mjs:168–205,292–305`). Przy standardowym zasileniu do 2026-10 przykład październikowy wchodzi w gałąź bez zmiany danych. Do obserwacji aktywacji potrzeba historii kończącej się wcześniej lub nowszej kontrolowanej publikacji (`supabase/migrations/20261121125308_seed_cpi_publications.sql:1–5,274–277`, `scripts/test-portfolio-jobs.mjs:53–54,198–205`).
- `npm run test:purchases:local` i `npm run test:portfolio-ui` — wzorce kontroli PATCH, rekordu, GET, sumy i stanów widoku (`scripts/purchase-edit-http.mjs:14–54,156–193`, `scripts/portfolio-ui.test.mjs:151–194,606–625`). W scenariuszu dziennym ogólny tekst w HTML nie wiąże braku z konkretnym zakupem ani sumą (`scripts/purchase-integration-worker.mjs:215–255`).

## Architecture Insights

Zachować lokalną izolację. Runner zadań wymaga pustej jednorazowej bazy pod `127.0.0.1:55421`, lokalnych poświadczeń i danych startowych do września albo października 2026. Nadzoruje osobno worker i aplikację (`scripts/test-portfolio-jobs.mjs:266–305`). Kontrolować źródło w module testowym, zachować rzeczywiste handlery, RPC, limit czasu i sprzątanie procesów (`context/foundation/lessons.md:17–33`). Zegar workera nie steruje zegarem SQL. Model opóźnienia i próbę rzeczywistego zapisu trzeba oceniać oddzielnie.

## Historical Context

W S-01 odnotowano odbiór historii i rewizji styczniowych D8 (`context/archive/2026-11-19-add-purchase-with-current-interest/plan.md:368`). Przykłady różnic zachowuje `docs/reference/inflation-coverage.md:44–61`. Dla fazy 1 rozróżnienie rewizji i konfliktu jest istotne przy interpretacji skrótu „sprzeczność” w planie testów.

## Related Research

[Analiza S-01](../../archive/2026-11-19-add-purchase-with-current-interest/research.md#L38) opisuje ówczesną lukę w zasileniu. Obecna migracja startowa dostarcza historię do października 2026 (`supabase/migrations/20261121125308_seed_cpi_publications.sql:1–5,274–277`).

## Open Questions

- Jak spełnić limit przy pominięciu przebiegu i skąd uzyskać dokładną chwilę publikacji do odbioru S-06? Zmiana częstotliwości lub gwarancji wymaga decyzji właściciela (`context/foundation/roadmap.md:262–264`). Odbiór alertu należy do fazy 2 (`context/foundation/test-plan.md:43–44,79`).
- Czy dla nowego miesiąca rozbieżność CSV z datowanym komunikatem powinna wywołać dodatkowe ostrzeżenie? Kod loguje różnicę. D8 rozstrzyga ochronę ustalonej stopy, a sam opis ryzyka nie rozstrzyga komunikatu dla nowej rozbieżności (`context/foundation/prd.md:91`, `context/foundation/test-plan.md:36`, `workers/jobs/gus.ts:197–201`).
