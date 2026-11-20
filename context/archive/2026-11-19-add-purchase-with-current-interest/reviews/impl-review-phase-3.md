<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Add purchase with current interest

- **Plan**: context/changes/add-purchase-with-current-interest/plan.md
- **Scope**: Phase 3 of 5, Baza i API
- **Reviewed phases**: 3
- **Date**: 2026-11-20
- **Commit**: e8bdb9b
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 2 warnings, 0 observations
- **Triage**: CLOSED, 2026-11-20. Użytkownik polecił pominąć oba ustalenia i zapisać je jako lekcje. F1 i F2 pozostają niepoprawione; pierwotny werdykt NEEDS ATTENTION zachowuje ocenę pokrycia testami.

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | WARNING |
| Scope Discipline    | PASS    |
| Safety & Quality    | PASS    |
| Architecture        | PASS    |
| Pattern Consistency | PASS    |
| Success Criteria    | WARNING |

## Findings

### F1 — Brak CPI omija API w teście integracyjnym

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Plan Adherence
- **Location**: scripts/purchase-integration-worker.mjs:331
- **Detail**: Plan fazy 3 wymaga testów brakującego CPI w lokalnym przebiegu workerd i bazy, z możliwością wstrzyknięcia providera w module lub harnessie. Obecny test od linii 331 przekazuje gotowy snapshot `unavailable` bezpośrednio do RPC. Sprawdza przechowanie null, ale omija obliczenie i POST API. Wszystkie rzeczywiste POST w tym runnerze korzystają z kompletnego pakietu CPI. `scripts/purchase-api.test.mjs:155` poprawnie sprawdza obliczenie i odpowiedź API w Node, lecz wynik bazy jest atrapą. Z kolei workerd F-01 sprawdza silnik, ale bez integracji API i zapisu. Te testy dostarczają dowodów poszczególnych warstw, nie wymaganego połączenia dla tej ścieżki. Nie znaleziono błędu w obecnej implementacji; bramka nie wykryje jednak regresji występującej dopiero przy zapisie niedostępnej wyceny przez API w workerd.
- **Fix**: Dodaj lokalny harness workerd importujący rzeczywiste handlery z wstrzykniętym resolverem zwracającym null i rzeczywistym klientem testowej bazy. Sprawdź POST 201, zapisane null i `missing_cpi`, znany kapitał oraz replay 200. Zegar i provider pozostają zależnościami testowego modułu, bez nowych parametrów produkcyjnego endpointu.
  - Strength: Sprawdza całą ścieżkę handler → silnik → RPC w docelowym runtime, zgodnie z planem.
  - Tradeoff: Wymaga małego testowego punktu wejścia lub rozszerzenia istniejącego runnera; nie zmienia kontraktu produktu.
  - Confidence: HIGH — bezpośrednie wywołanie RPC i atrapę bazy widać w obu testach.
  - Blind spot: Proponowany harness nie został jeszcze zaimplementowany ani uruchomiony.
- **Decision**: SKIPPED + ACCEPTED-AS-RULE: Testuj brak danych przez pełną ścieżkę zapisu. Na polecenie użytkownika z 2026-11-20 pominięto poprawkę i zapisano regułę w `context/foundation/lessons.md`. Nie zmieniono kodu ani testów.

### F2 — Ponowienie po zmianie wyceny nie sprawdza rzeczywistego RPC

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: scripts/purchase-integration-worker.mjs:219
- **Detail**: Plan wymaga, aby ponowienie nie nadpisywało pierwszego snapshotu również po północy. Lokalny test ponawia ten sam POST przy tej samej dacie i obliczeniu, więc błędne nadpisanie snapshotu identyczną wartością nie zostałoby wykryte. Test `scripts/purchase-api.test.mjs:134` zmienia zegar i wynik nowego obliczenia, ale atrapa RPC z linii 146 bezwarunkowo zwraca z góry ustalony stary snapshot. Potwierdza obsługę odpowiedzi przez serwis, nie zachowanie funkcji SQL. Kod SQL obecnie zachowuje pierwotny snapshot poprawnie; brakuje regresji chroniącej tę własność przy zmianie daty, wartości lub wersji.
- **Fix**: Dodaj test rzeczywistego RPC: zapisz zakup, ponów ten sam submissionId i parametry z inną poprawną datą wyceny, kwotą i wersją, a następnie sprawdź `created: false`, ten sam ID i niezmieniony pierwszy snapshot w odpowiedzi oraz w bazie. Nie czekaj na rzeczywistą północ.
- **Decision**: SKIPPED + ACCEPTED-AS-RULE: Sprawdzaj idempotencję przy zmianie wyniku wyceny. Na polecenie użytkownika z 2026-11-20 pominięto poprawkę i zapisano regułę w `context/foundation/lessons.md`. Nie zmieniono kodu ani testów.

## Verification

- `npx supabase migration up`: PASS, `applied: []`. Lokalna baza ma już migrację `20261120120000`; polecenie nie resetowało danych. Pierwotne zastosowanie addytywnej migracji potwierdzono podczas implementacji tej fazy.
- `npm run test:purchases:unit`: PASS, 15/15, w tym test kontrolowanego timeoutu przed uzyskaniem uchwytu runtime i sprzątania procesu potomnego.
- `npm run test:purchases:local`: PASS. Rzeczywiste Astro/workerd i lokalny Supabase potwierdziły kontrakt HTTP, współbieżną idempotencję, świadome duplikaty, konflikt, ponowienie po zignorowanej odpowiedzi, uprawnienia RPC, błędne snapshoty, rollback po wyjątku AFTER INSERT, unieważnianie snapshotu, historyczne rekordy i pełną listę 1006 własnych zakupów, w tym 1001 rekordów z remisami dat. Runner zakończył się kodem 0 i posprzątał procesy, pliki tymczasowe oraz syntetyczne konta.
- `npm run test:rls:local`: PASS, 25 sprawdzeń izolacji i uprawnień; syntetyczne konta i zakupy usunięto.
- `ASTRO_TELEMETRY_DISABLED=1 WRANGLER_WRITE_LOGS=false npm run verify:cloudflare`: PASS. Lint czysty; Astro: 0 błędów, 0 ostrzeżeń i 0 hints w 67 plikach; 8 testów konfiguracji i 4 testy auth przeszły. Zmienne ograniczają zapisy telemetrii/logów poza sandboxem, nie zakres sprawdzeń.
- Manual 3.5: PASS na podstawie jawnego odbioru użytkownika w tej rozmowie przed zatwierdzeniem commita. Obserwowalne testy wspierają odbiór kontraktu, ponowień i oddzielenia klucza uprzywilejowanego od aplikacji. Nie domniemywano odbioru UI, preview, Google ani PKO.
- Wszystkie polecenia przeszły. WARNING dla Success Criteria dotyczy zakresu dowodów testowych F2, nie nieudanego wykonania bramki.

## Scope and evidence

- Przejrzano 16 plików z commita `e8bdb9b`; zakres jednoznacznie wynika z punktów 3.1–3.5 w Progress. Postęp całego planu wynosi 13/21; fazy 4–5 pozostają poza zakresem.
- Dwa niezależne przeglądy sprawdziły zgodność z planem oraz bezpieczeństwo, niezawodność i wzorce repozytorium. Nie znaleziono błędu wykonania SQL/API ani problemu izolacji danych. Dwa ustalenia dotyczą brakującej ochrony regresyjnej, a nie potwierdzonego błędnego wyniku produktu.
- MATCH: nullable snapshot legacy, kompletność kombinacji pól z ochroną przed SQL NULL, nieujemne skończone kwoty w groszach, invalidation trigger, owner/submission uniqueness i zachowanie dotychczasowych rekordów.
- MATCH: VOLATILE/STABLE SECURITY INVOKER, pusty search_path, kwalifikowane relacje, auth.uid zamiast parametru właściciela, RLS i jawny filtr właściciela, authenticated-only EXECUTE, walidacja typów i precyzji przed castem.
- MATCH: osobny SELECT po konflikcie konkurencyjnego inserta, spójny zakup ze snapshotem w jednej transakcji, brak nadpisania snapshotu w kodzie replay, uporządkowany JSON jednego wiersza bez cichego limitu oraz dziesiętne stringi.
- MATCH: ścisłe JSON wejściowe i odpowiedzi HTTP, weryfikacja sesji i Origin, serwerowa wycena i data jednej odpowiedzi, GET bez zapisów, jawne invalid_purchase_data oraz missing_cpi, bez maskowania awarii pustą listą.
- EXTRA, accepted: testowalny moduł handlerów, nadzorca grupy procesów i oddzielny worker integracyjny. Rozszerzenia zostały opisane przy implementacji, odpowiadają przyjętej lekcji o czasie życia runtime i nie rozszerzają zakresu produktu. Brak zmian w `scripts/test-rls.mjs` jest uzasadniony, bo dotychczasowy fixture nadal jest poprawny.
- Nie dodano lodash ani zależności. Nie zmieniono UI, harmonogramu, archiwum ani produkcji. Testy tej sesji dotyczyły wyłącznie lokalnego środowiska i własnych syntetycznych danych.
- Zastana zmiana robocza to wpisanie SHA `e8bdb9b` do punktów 3.1–3.5 po commicie. Pozostawiono ją bez zmian; review nie edytuje Progress. Nowymi zmianami przeglądu są ten raport i `change.md` → `impl_reviewed`. Nie wykonano poprawek ani commita.

## Triage summary

- Fixed: none.
- Skipped: F1, F2, na jawne polecenie użytkownika.
- Accepted as rules: obie reguły dopisano do `context/foundation/lessons.md`; pozostałe wpisy zachowano bez zmian.
- Pending decisions: none.
- W tej aktualizacji zmieniono wyłącznie dokumentację. Nie powtarzano zielonych testów bez zmiany kodu; wyniki z sekcji Verification dotyczą wykonanego przeglądu.
