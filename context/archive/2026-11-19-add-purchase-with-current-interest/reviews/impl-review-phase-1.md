<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Add purchase with current interest

- **Plan**: `context/changes/add-purchase-with-current-interest/plan.md`
- **Scope**: Phase 1 of 5, Dane odniesienia
- **Reviewed phases**: 1
- **Date**: 2026-11-20
- **Commit**: `bcd1ae2a39c0a77a8d08ddfb48a82e9827c8af9d`, porównany z rodzicem `8d7f76761dec3127104edec4878b459db43a68c4`
- **Working tree**: wcześniejsza zmiana `plan.md` dopisująca SHA do czterech ukończonych pozycji fazy 1; zachowana bez edycji.
- **Verdict**: APPROVED
- **Findings**: 0 critical, 0 open warnings, 0 observations; 1 warning fixed (F1)

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | PASS    |
| Scope Discipline    | PASS    |
| Safety & Quality    | PASS    |
| Architecture        | PASS    |
| Pattern Consistency | PASS    |
| Success Criteria    | PASS    |

APPROVED dotyczy fazy 1 po poprawce F1; brak otwartych uwag. Fazy 2–5 nie były przedmiotem tego przeglądu. Zapis statusu `impl_reviewed` oznacza wykonanie tego przeglądu, nie ukończenie całego S-01. Roadmapa pozostaje `in-progress`.

## Findings

### F1: Testy aktualizowanego manifestu wymagają na stałe obecnej daty i liczności

- **Severity**: WARNING
- **Impact**: LOW, szybka decyzja; poprawka ogranicza się do organizacji danych wejściowych i asercji testów, bez zmiany reguł finansowych.
- **Dimension**: Plan Adherence / Safety & Quality
- **Location**: `scripts/reference-data.test.mjs:17`, `scripts/reference-data.test.mjs:21`, `scripts/reference-data.test.mjs:114`, `package.json:22`
- **Detail**: Regresje czytają aktualizowany plik `src/data/inflation-publications.json`, ale walidują go dla stałej daty `2026-11-20`. Oczekują dokładnie 134 obserwacji i przypisań, końca danych `2026-10` i braku okresu `2027-01`. Tymczasem przygotowanie nowej publikacji rozszerza manifest i ustawia późniejsze `preparedForDate`, zgodnie z `scripts/prepare-inflation-history.mjs:161`. Ponieważ `npm run validate:inflation-history` uruchamia te regresje przed właściwym walidatorem, poprawne rozszerzenie historii zostanie odrzucone. Bieżący pakiet 134 publikacji pozostaje poprawny.
- **Evidence**: W kontrolowanej próbie wyłącznie w pamięci dodano hipotetyczną obserwację za `2026-11`, opublikowaną `2026-12-15`, z datą przygotowania `2026-12-16` i przypisaniem do okresu `2027-01`. `validateInflationHistory(candidate, "2026-12-16")` zaakceptował 135 obserwacji i 135 przypisań. Ten sam kandydat przy testowej dacie `2026-11-20` zwrócił `Invalid preparation date`. Zmiana samej daty testu nie usuwa sztywnych oczekiwań liczności i braku stycznia 2027. To syntetyczna próba przepływu sterowania; nie pobrano ani nie zapisano fikcyjnej publikacji i nie stwierdzono istnienia przyszłego źródła.
- **Fix**: Oddzielić stałe dane regresji od aktualizowanego manifestu. Dla bieżącego pakietu sprawdzać pokrycie i inwarianty z uwzględnieniem jego rzeczywistej daty przygotowania i zakresu. Zachować negatywne testy braków i historyczne oczekiwane wartości, a także dodać przypadek potwierdzający akceptację prawidłowego rozszerzenia bez edycji testów.
- **Decision**: FIXED — 2026-11-20, na wyraźne polecenie użytkownika. Testy używają daty przygotowania pakietu, wyliczają liczność z zakresu miesięcy i sprawdzają pierwszy brakujący okres względem końca historii. Wspólne asercje przechodzą także dla hipotetycznego rozszerzenia w pamięci; zachowano negatywne regresje oraz dokładne historyczne wartości styczniowe.

## Plan coverage

- **MATCH, katalog i generator**: 389 emisji, okna sprzedaży, terminy, grupy, źródła oraz ograniczenie EDO1125 do odczytu cache są zachowane. Generator współdzieli istniejący parser nazwanych kolumn.
- **MATCH, aktualny pakiet CPI**: odczyt obu pełnych plików JSON i kontroli źródeł potwierdza 134 publikacje `2015-09..2026-10` i 134 przypisania `2015-11..2026-12`, wymagane metadane oraz brak syntetycznych obserwacji w pakiecie.
- **MATCH, pozyskanie i niezmienność**: dane publikacji są odrębne od porównawczego CSV. Skrypt zachowuje przyjęte obserwacje, aktualizuje źródła odkrywania i porównania oraz waliduje kandydata przed atomowym zastąpieniem manifestu.
- **MATCH po poprawce F1, późniejsze rozszerzanie**: test obejmuje późniejszą publikację i datę przygotowania bez zmiany oczekiwań zakresu.
- **MATCH, raport**: 40 ekstrakcji z tabel, 94 z jednoznacznego opisu YoY i 10 różnic względem CSV odpowiadają danym pakietu. Źródła styczniowe zachowują właściwe pierwotne wersje.
- **EXTRA, uzasadnione wsparcie fazy**: helper parsera, regresje, eksport wspólnego parsera i ignorowanie cache służą realizacji fazy 1. Dokumenty planowania i aktualizacja roadmapy zostały jawnie włączone do commita przez użytkownika. Nie rozszerzono funkcji aplikacji o elementy faz 2–5.

## Success criteria verification

Przegląd ponownie uruchomił trzy polecenia wymagane w fazie 1:

- `node scripts/build-bond-issues.mjs --check`: PASS, `Verified 389 bond issues against named registry columns.`
- `npm run validate:inflation-history`: PASS, 15 testów, 0 błędów; `Validated 134 real CPI publications 2015-09..2026-10; 134 explicit rate fixings; required through 2026-09.`
- `npm run validate:bond-references`: PASS, `Validated 36 valuation cases, 12 date-selection cases and 3 rule groups.` To walidacja kontraktu danych, nie test przyszłego silnika.

Krok ręczny 1.4 jest oznaczony jako ukończony. Ma dowód w zaakceptowanym przez użytkownika raporcie `docs/reference/inflation-coverage.md` i w jawnej akceptacji w tym czacie przed commitem. Nie stwierdzono pozornego odhaczenia. Pozycje innych faz pozostają niewykonane. Stan planu w chwili przeglądu to 4 ukończone pozycje z 21, a następną niewykonaną fazą jest 2.

Nie powtarzano szerokiego lintowania i diagnostyki Astro, które zakończyły się sukcesem przed commitem. Nie zmieniano produkcyjnego kodu, danych, Progress ani zdalnych usług.

## Scope and limitations

Dwóch niezależnych recenzentów sprawdziło zgodność z planem oraz bezpieczeństwo, niezawodność i wzorce skryptów. Obaj zgłosili ten sam problem F1; nie policzono go podwójnie. Sprawdzono skrypty fazy, package.json, gitignore, raport i oba kompletne JSON-y. Porównano wzorce z wcześniejszym walidatorem F-01, testami konfiguracji wdrożenia i kontrolą buildu Workera. Główny agent zweryfikował scenariusz F1 niezależną próbą w pamięci.

Przegląd nie jest odbiorem silnika, wycen PKO, API ani środowiska produkcyjnego. Ignorowany cache jest potrzebny do powtórnego sprawdzenia pierwotnych bajtów; ograniczenie to jest opisane w raporcie i nie stanowi osobnego błędu obecnego pakietu. Nie uruchamiano nowego pobierania sieciowego ani nie rozszerzano badania o przyszłe publikacje.

## Weryfikacja poprawki F1 — 2026-11-20

Na polecenie użytkownika zmieniono wyłącznie testy oraz dokumentację przeglądu. Opis ustalenia F1 powyżej zachowuje dowód pierwotnego problemu.

- `node scripts/build-bond-issues.mjs --check`: PASS, 389 emisji.
- `npm run validate:inflation-history`: PASS, 16 testów; 134 publikacje i 134 przypisania.
- `npm run validate:bond-references`: PASS, 36 przypadków wyceny, 12 przypadków wyboru dat i 3 grupy reguł.
- `npx eslint scripts/reference-data.test.mjs`: PASS.

Kontrola aktualności dla bieżącej daty nadal działa w produkcyjnym poleceniu walidacji. Data przygotowania służy tylko do deterministycznych regresji. Dane produkcyjne pozostały bez zmian; hipotetyczne rozszerzenie istnieje wyłącznie w pamięci testu.
