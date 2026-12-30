<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Usuwanie zakupu obligacji w AssetLedger

- **Plan**: context/changes/delete-bond-purchase/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2
- **Date**: 2026-12-30
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 2 warnings, 1 observation

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | WARNING |
| Scope Discipline | PASS |
| Safety & Quality | WARNING |
| Architecture | PASS |
| Pattern Consistency | WARNING |
| Success Criteria | PASS |

## Findings

### F1 — Zawieszone żądanie blokuje portfel

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — trzeba rozróżnić przekroczenie czasu od odmowy i potwierdzonego usunięcia.
- **Dimension**: Safety & Quality
- **Location**: src/lib/portfolio-client.ts:119,363–367, src/components/portfolio/Portfolio.tsx:37–69, src/components/portfolio/DeletePurchaseDialog.tsx:26–29,43–51
- **Detail**: Gdy DELETE pozostaje w toku, oba przyciski są wyłączone, Escape jest blokowany i okno modalne uniemożliwia dalszą pracę. W próbie z nierozstrzygniętą obietnicą klient nie przekazał sygnału przerwania i pozostał w oczekiwaniu. Również GET po operacji nie ma limitu czasu. Do jego zakończenia akcje pozostają zablokowane. Test utraty odpowiedzi symuluje natychmiastowe odrzucenie żądania.
- **Fix**: Ograniczyć czas DELETE i odczytu kontrolnego. Po przekroczeniu czasu DELETE przejść do stanu niepewnego i odczytać listę bez ponawiania mutacji. Po przekroczeniu czasu GET umożliwić ponowienie odczytu. Przetestować opóźnienie obu odpowiedzi.
  - Strength: Użytkownik odzyskuje kontrolę bez ryzyka automatycznego powtórzenia operacji.
  - Tradeoff: Przerwanie oczekiwania nie anuluje transakcji po stronie serwera. Opóźniona zmiana może być widoczna dopiero w następnym odczycie.
  - Confidence: HIGH — blokada zależy od zakończenia obu obietnic.
  - Blind spot: Nie mierzono czasu oczekiwania na wdrożonym środowisku.
- **Decision**: ACCEPTED — zaakceptowano ryzyko oczekiwania bez limitu czasu. Lokalny wariant z limitami wycofano zgodnie z decyzją o ograniczeniu poprawek do F2.

### F2 — Diagnostyka nie rozróżnia przyczyn awarii

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — trzeba zachować informację o błędzie bez danych portfela i sesji.
- **Dimension**: Plan Adherence
- **Location**: src/lib/purchase-api.ts:103–108,148–155, src/lib/portfolio-client.ts:119–136, src/lib/services/purchases.ts:282–294
- **Detail**: Fazy 1 i 2 wymagają bezpiecznego raportowania przyczyn. Dla błędu transportu Supabase bez kodu i odpowiedzi z obcym ID uzyskałem identyczny log Error/unconfirmed_result. Kod SQL 23503 jest zachowywany. Istniejący GET używany po DELETE zwraca read_failed bez raportu przyczyny. Lokalne próby klienta z HTTP 503, niepoprawnym schematem oraz wyjątkiem sieciowym dały wyłącznie error=read. Komunikat dla użytkownika może pozostać wspólny.
- **Fix**: Rozróżnić w diagnostyce etap, błąd transportu, status HTTP, nieprawidłowy wynik i bezpieczny kod bazy. Przetestować klasyfikację oraz brak treści wierszy, cookies i tokenów w logach.
  - Strength: Pozwala rozpoznać, czy zawiodło usunięcie, czy odświeżenie.
  - Tradeoff: Zmiana obejmuje współdzieloną ścieżkę odczytu. Należy pominąć celowe anulowanie zastąpionego odczytu.
  - Confidence: HIGH — odtworzono identyczne wyniki dla różnych przyczyn.
  - Blind spot: Nie sprawdzano zewnętrznej telemetrii infrastruktury.
- **Decision**: FIXED — po stronie API rozróżniono błędy transportu, kod bazy i błędny wynik. Klient raportuje m.in. status HTTP, błędny JSON i schemat oraz pomija anulowane odczyty. Dwa testy regresji sprawdzają dokładną zawartość logów.

### F3 — Spóźnione odświeżenie może przejąć fokus

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🏃 LOW — lokalna zmiana zgodna z istniejącym wzorcem.
- **Dimension**: Pattern Consistency
- **Location**: src/components/portfolio/Portfolio.tsx:62–69,85–93,103–110
- **Detail**: Między zamknięciem okna a końcem GET użytkownik może przejść do filtra dat. Po odpowiedzi kod przenosi fokus na nagłówek, nawet gdy użytkownik zaczął już wprowadzać datę. Wniosek z kodu. Obecne E2E sprawdza przeniesienie fokusu w sytuacji bez konkurencyjnej interakcji.
- **Fix**: Jak w closeForm, przenieść fokus tylko wtedy, gdy pozostał na body. Dodać test z opóźnionym GET i aktywnym polem daty.
- **Decision**: ACCEPTED — zaakceptowano ryzyko przejęcia fokusu po odświeżeniu.

## Zakres i dowody

Porównano a3f1df8..0f6decd, 19 plików. Drzewo odpowiada master po scaleniu PR #29 (ca138df). Progress 10/10. Zachowano uzgodnione ograniczenie dotyczące ponowienia POST po usunięciu submissionId.

| Obszar | Ocena |
|---|---|
| 1.1 | FR-009 i ryzyko 5 zapisane. Test DELETE wykonuje scripts/purchase-edit-http.mjs:155–186 przez scripts/purchase-integration-worker.mjs:209–212 w amounts i missing-cpi zamiast baseline. Pozwala wykorzystać rzeczywistą zmianę wersji i przypadek bez wyceny. HTTP sprawdza brak sesji, wygasłą sesję symuluje Vitest. |
| 1.2–1.3 | Warunkowa operacja po ID i rewizji, RLS, walidacja i odpowiedzi zgodne. Wyjątek diagnostyczny opisuje F2. |
| 2.1–2.2 | Sprzątanie po sprawdzeniu nieobecności, potwierdzenie, anulowanie, ochrona przed ponownym wysłaniem. Ryzyka opisują F1 i F3. |
| 2.3 | Zachowany filtr i sumy, ponowny GET, obsługa 401 i konfliktu. Istniejący usePortfolio obsługuje wymuszony odczyt bez zmian w hooku. Diagnostyka objęta F2. |

## Weryfikacja lokalna przed poprawką F2

Wszystkie polecenia zakończyły się kodem 0. Polecenia wspólne dla obu faz wykonano raz na końcowym drzewie.

| Polecenie | Wynik |
|---|---|
| npm run test:vitest | 106 passed, 6 plików |
| npm run test:purchases:local | baseline, amounts, missing-cpi passed. Dwukrotnie PASS Stale DELETE preserved edited purchase and sibling |
| npm run test:rls:local | RLS API checks passed, dane syntetyczne usunięte |
| npm run test:purchases:unit | 20 pass |
| npm run test:portfolio-ui | 30 pass |
| npm run test:e2e | 7 passed, w tym 4 scenariusze FR-009 |
| npm run verify:cloudflare | ESLint 0 błędów i 4 ostrzeżenia, Astro 0 błędów, testy wdrożenia 8 i auth 4 zaliczone |

Pozycje ręczne oznaczono jako zakończone. Dowody pochodzą z integracji i automatyzacji przeglądarki. Nie ma odrębnego protokołu ręcznego odbioru.

- 1.5 potwierdzają oba wyniki integracji i odczyty obu rekordów w scripts/purchase-edit-http.mjs:164–172.
- 2.4 pokrywają łącznie tests/e2e/portfolio-delete.spec.ts:50–59 i 81–110. Anulowanie i powrót na przycisk sprawdzono w standardowym widoku, filtr, klawiaturę i powrót na nagłówek przy szerokości 375 px. Brak osobnego potwierdzenia anulowania przy 375 px.
- 2.5 potwierdza test dwóch kart, zmiany 2 → 20 i ponownego potwierdzenia w tests/e2e/portfolio-delete.spec.ts:88–104.

## Weryfikacja po poprawce F2

Dwa testy regresji nie przeszły przed zmianą i przeszły po niej. Zaktualizowano też oba wzorce w scripts/fixtures/purchase-valuation.mjs, aby testy integracyjne rozpoznawały instrukcje zachowujące przyczynę błędu katalogu i CPI.

- Vitest 108/108, testy jednostkowe zakupów 20/20, testy interfejsu 30/30.
- Integracja lokalna przeszła w wariantach baseline, amounts i missing-cpi. Testy RLS przeszły.
- Playwright 7/7. Weryfikacja Cloudflare zakończona pomyślnie. ESLint zgłosił 5 ostrzeżeń i 0 błędów.
- F1 i F3 pozostają zaakceptowanymi ryzykami.
