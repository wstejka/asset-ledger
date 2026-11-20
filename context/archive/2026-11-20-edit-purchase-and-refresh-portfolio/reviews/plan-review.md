<!-- PLAN-REVIEW-REPORT -->

# Plan Review: S-03. Edycja zakupu i odświeżenie portfela

- **Plan** [plan.md](../plan.md)
- **Brief** [plan-brief.md](../plan-brief.md)
- **Mode** Deep
- **Date** 2026-11-20
- **Verdict** REVISE → SOUND po poprawkach
- **Findings** 0 krytycznych, 6 ostrzeżeń, 0 obserwacji. Wszystkie 6 rozwiązane.

## Verdicts

| Dimension             | Przed poprawkami | Po poprawkach |
| --------------------- | ---------------- | ------------- |
| End-State Alignment   | WARNING          | PASS          |
| Lean Execution        | PASS             | PASS          |
| Architectural Fitness | WARNING          | PASS          |
| Blind Spots           | WARNING          | PASS          |
| Plan Completeness     | WARNING          | PASS          |

## Grounding

Przegląd na kodzie z `8a3724a`. Sprawdzono 15 istniejących ścieżek i 8 symboli. Trasę planowanego PATCH porównano z istniejącą trasą zakupów i granicą sesji w middleware. Po poprawkach plan i brief uzgodniono ponownie, a wszystkie 12 kryteriów odpowiada pozycjom w `Progress`. Powtórzono obliczenia kontrolnych kwot istniejącym silnikiem na syntetycznych danych. Werdykt dotyczy planu i zakresu jego weryfikacji. [Trasa zakupów](../../../../src/pages/api/purchases/index.ts) · [Middleware](../../../../src/middleware.ts#L27-L48)

## Findings

### F1 — Ponowienie dla zakupów sprzed migracji

- **Severity** ⚠️ WARNING
- **Impact** 🔎 MEDIUM. Reguła zmienia kontrakt migracji.
- **Dimension** End-State Alignment
- **Location** Faza 1, kontrakt dodawania
- **Detail** Bezpośrednia zmiana parametrów przed migracją zastępuje pola zakupu i może wyczyścić snapshot. Sam bieżący wiersz nie pozwala odtworzyć danych sprzed tej zmiany. [Trigger](../../../../supabase/migrations/20261120120000_purchase_valuation.sql#L28-L51) · [Test zmiany](../../../../scripts/purchase-integration-worker.mjs#L353-L362)
- **Fix** Istniejące klucze zachowują stan dostępny przy migracji, w tym `null` po usuniętym snapshocie. Nowe klucze zachowują pełny pierwszy wynik i jego powiązanie z zakupem. Przypadek 2 → 3 przed migracją określa osobno ponowienie obu ilości.
  - Strength: Każdy typ klucza ma jawne zasady i sprawdzalny wynik.
  - Tradeoff: Wcześniej zmieniony zakup dalej podlega ograniczeniom danych sprzed migracji.
  - Confidence: HIGH. Obecny schemat zapisuje wiersz z bieżącymi danymi.
  - Blind spot: Nie weryfikowano występowania takich rekordów w środowiskach hostowanych.
- **Decision**: FIXED

### F2 — Porównanie na podstawie zaakceptowanego GET

- **Severity** ⚠️ WARNING
- **Impact** 🔎 MEDIUM. Dotyczy kontraktu hooka i formularza.
- **Dimension** Blind Spots
- **Location** Faza 3, konflikt i utracona odpowiedź
- **Detail** `refresh()` zwraca flagę i kolejkuje aktualizację stanu. Formularz może użyć wartości z poprzedniego renderu przy porównaniu szkicu. [Hook](../../../../src/components/hooks/usePortfolio.ts#L29-L68)
- **Fix** Edytor otrzymuje zaakceptowany `PurchaseList` z odczytu po próbie zapisu i używa jego pól oraz wersji. Zestaw testów obejmuje spóźnioną odpowiedź i zmianę dnia Warszawy.
  - Strength: Wynik porównania i następna wersja do zapisu pochodzą z jednego odczytu.
  - Tradeoff: Wywołanie sprawdzające listę w formularzu dodawania potrzebuje adaptacji do wyniku odczytu.
  - Confidence: HIGH. Obecna sygnatura zwraca `boolean`.
  - Blind spot: Zachowanie docelowego hooka potwierdzą testy fazy 3.
- **Decision**: FIXED

### F3 — Zakres pola revision

- **Severity** ⚠️ WARNING
- **Impact** 🏃 LOW. Lokalna zmiana schematu.
- **Dimension** Architectural Fitness
- **Location** Faza 2, endpoint i usługa
- **Detail** GET i POST współdzielą parser wiersza. Obowiązkowe pole we wspólnym schemacie spowodowałoby błąd parsowania dotychczasowej odpowiedzi POST. [Schematy](../../../../src/lib/services/purchases.ts#L60-L72)
- **Fix** Wymagaj `revision` w schemacie i typie listy używanej przez GET i SSR. Zweryfikuj kompletne odpowiedzi 201 i 200 bez zmiany formatu POST.
- **Decision**: FIXED

### F4 — Dowód aktualizacji istniejącej bazy

- **Severity** ⚠️ WARNING
- **Impact** 🏃 LOW. Doprecyzowanie kolejności oraz asercji.
- **Dimension** Plan Completeness
- **Location** Faza 1, kryterium 1.1
- **Detail** Obecny runner rozpoczyna pracę na gotowej bazie. Dane utworzone po migracji same nie potwierdzają zachowania wcześniej zapisanych zakupów. [Runner](../../../../scripts/test-purchases.mjs#L26-L53)
- **Fix** Zaplanuj uruchomienie na oddzielnej lokalnej bazie: utworzenie trzech wariantów na poprzednim schemacie, aktualizacja bez resetu i porównanie danych oraz ponowień przed i po aktualizacji.
- **Decision**: FIXED

### F5 — Deterministyczna weryfikacja ponowienia

- **Severity** ⚠️ WARNING
- **Impact** 🏃 LOW. Zastosowanie istniejącego wzorca testu RPC.
- **Dimension** Plan Completeness
- **Location** Faza 1, kryterium 1.3
- **Detail** Stary lokalny test HTTP ponawia żądanie w tym samym kontekście. Wzorzec na preview zmienia datę, kwotę i wersję danych zgodnie z lekcją projektu. [Test lokalny](../../../../scripts/purchase-integration-worker.mjs#L208-L235) · [Test RPC](../../../../scripts/purchase-preview-rpcs.mjs#L66-L85) · [Lekcja](../../../foundation/lessons.md#sprawdzaj-idempotencję-przy-zmianie-wyniku-wyceny)
- **Fix** Lokalny test rzeczywistego RPC po edycji wymusza wszystkie trzy zmiany i sprawdza wycenę pierwszą oraz bieżącą. Oddzielny przebieg HTTP potwierdza statusy 200 i 409.
- **Decision**: FIXED

### F6 — Asercje odsetek i kompletności po edycji

- **Severity** ⚠️ WARNING
- **Impact** 🏃 LOW. Jawne wartości oczekiwane.
- **Dimension** End-State Alignment
- **Location** Fazy 2 i 3, odbiór wyceny
- **Detail** Asercje kapitału trafiają w inną część kontraktu niż asercje odsetek. GET przelicza wycenę niezależnie od zapisanego snapshotu. [Odczyt](../../../../src/lib/services/purchases.ts#L106-L139) · [Podsumowanie](../../../../src/lib/portfolio-summary.ts#L9-L29)
- **Fix** Sprawdź odsetki pozycji 2,00 → 3,00 PLN i portfela 4,00 → 5,00 PLN. Osobny scenariusz przechodzi z dostępnej wyceny do `missing_cpi`. Ten sam testowy zegar i resolver obsługują PATCH i GET. W podsumowaniu pozostaje częściowy wynik 7,28 PLN i informacja o jednej niedostępnej wycenie.
- **Decision**: FIXED
