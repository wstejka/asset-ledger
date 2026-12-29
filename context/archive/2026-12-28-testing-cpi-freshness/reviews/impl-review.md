<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Aktualność CPI

- **Plan**: context/changes/testing-cpi-freshness/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3
- **Date**: 2026-12-29
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 2 warnings, 3 observations

## Decyzje po przeglądzie

F1 poprawiono, F2–F5 właściciel zaakceptował bez zmian. Nie zostały otwarte decyzje. Werdykt i tabela poniżej opisują stan z chwili przeglądu.

### Weryfikacja poprawki zegara

- `npm run test:portfolio-jobs:local` przeszedł na obu świeżych bazach. Dla historii do września 2026 test przesuwa czas zadań w prywatnych kopiach SQL, workerze i odczytach aplikacji na 20.12.2026. Po aktywacji października EDO1235 odzyskała 13,30 PLN odsetek.
- W drugiej bazie nie zmieniono zegara ani migracji. SQL i worker potwierdziły 29.12.2026 dla EDO1124, bez zmiany wersji CPI. W obu wariantach SQL odrzucił publikację za poprzedni dzień. Tokeny i nadzór procesów używają rzeczywistego czasu.
- Dodatkowe wywołania silnika na domyślnych danych zwróciły dla EDO1124 dostępne odsetki 151,10 PLN w dniach 29.12.2026, 16.06.2027, 10.12.2027 i 01.01.2041. Przyszłe daty sprawdzono w silniku, pełną integrację uruchomiono w obu trybach opisanych wyżej.
- Przeszły też `test:portfolio-jobs:unit`, `test:portfolio-ui`, `test:purchases:unit`, `verify:cloudflare` i `git diff --check`. Pozostało wcześniejsze ostrzeżenie ESLint w symulacji.

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | WARNING |
| Scope Discipline | WARNING |
| Safety & Quality | WARNING |
| Architecture | PASS |
| Pattern Consistency | WARNING |
| Success Criteria | PASS |

## Findings

### F1 — Stała historia CPI wygaśnie przy bieżącej dacie wyceny

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — trzeba pogodzić powtarzalność z kontrolą dnia w SQL.
- **Dimension**: Safety & Quality
- **Location**: scripts/test-portfolio-jobs.mjs:12–18,50–53,215–216,234–235 oraz src/lib/bonds/calculate.ts:29–39
- **Detail**: Worker wycenia na dzień warszawski z zegara systemowego. Historia kończy się na październiku 2026, a test wymaga dostępnych odsetek. Wywołanie calculatePurchase na danych z migracji dało dla EDO0632 82,22 PLN 15.06.2027 i missing_cpi 16.06.2027. EDO1235 dała 23,12 PLN 09.12.2027 i missing_cpi 10.12.2027. Prawidłowa wycena spowoduje niepowodzenie testu.
- **Fix**: Rozdziel próbę z bieżącym dniem SQL od scenariusza historycznego. W pierwszej użyj danych wystarczających na dzień wykonania. W drugiej zapewnij spójny czas odizolowanej bazy i workera, zachowując produkcyjną kontrolę dnia.
  - **Strength**: Zachowuje asercje dostępności i ochronę przed publikacją ze złą datą.
  - **Tradeoff**: Wymaga utrzymania dwóch zestawów danych lub izolacji zegara.
  - **Confidence**: HIGH dla diagnozy. Obie granice odtworzono w silniku wycen.
  - **Blind spot**: Nie uruchomiono całej bazy z przyszłą datą.
- **Decision**: FIXED — 2026-12-29. Rozdzielono historyczną aktywację i wycenę według bieżącej daty SQL. Wyniki poniżej.

### F2 — Nowy test progu 24 h pomija zestaw Vitest

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — lokalna zmiana rejestracji testu.
- **Dimension**: Pattern Consistency
- **Location**: scripts/portfolio-ui.test.mjs:635–648, CLAUDE.md:79–83, vitest.config.ts:3
- **Detail**: Nowy test sourceStale działa w starszym zestawie node:test. Ani test:cpi, ani test:vitest go nie uruchamiają. Obowiązuje Vitest dla nowych testów jednostkowych. Starsze przypadki mogą pozostać w dotychczasowym zestawie.
- **Fix**: Przenieś ten przypadek do zestawu Vitest CPI i zachowaj uruchamianie w test:portfolio-ui, bez duplikacji asercji.
- **Decision**: ACCEPTED — decyzja właściciela z 2026-12-29.

### F3 — Instrukcja pomija port aplikacji

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — uzupełnienie jednego zdania.
- **Dimension**: Plan Adherence
- **Location**: context/foundation/test-plan.md:89, scripts/purchase-integration-worker.mjs:53–61
- **Detail**: §6.1 wymienia porty 55421 i 55422. Aplikacja odmawia startu również wtedy, gdy pod localhost:4322 odpowiada inny serwer.
- **Fix**: Dodaj 4322 do listy wolnych portów.
- **Decision**: ACCEPTED — decyzja właściciela z 2026-12-29.

### F4 — Widoczność ostrzeżenia o wieku źródła można utracić bez błędu testu

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — pojedynczy przypadek renderowania.
- **Dimension**: Safety & Quality
- **Location**: scripts/daily-cpi-http.mjs:167,207–215, scripts/portfolio-ui.test.mjs:635–648
- **Detail**: Próg 24 h chroni asercja flagi sourceStale. HTML sprawdzany jest pod kątem zniknięcia ostrzeżenia po odzyskaniu. Przy starym źródle komunikat widać w logu, ale usunięcie go z widoku nie naruszy asercji.
- **Fix**: Przy kontrolowanej różnicy co najmniej 24 h sprawdź obecność komunikatu „Brak aktualnego potwierdzenia źródła CPI” w podsumowaniu. Unikaj zależności od kalendarza hosta.
- **Decision**: ACCEPTED — decyzja właściciela z 2026-12-29.

### F5 — Commit odbioru zawiera również wcześniejsze zmiany dokumentacji

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — zakres został jawnie zatwierdzony.
- **Dimension**: Scope Discipline
- **Location**: 1e5db48, context/foundation/test-plan.md:43,48, CLAUDE.md:11, context/changes/preview-first-release-pipeline/plan.md:145
- **Detail**: Względem stanu roboczego z początku etapu zmienił się tylko §6.1 planu testów. Na polecenie właściciela do commita weszły także zastane zmiany §3, zasada gałęzi 10x i weryfikacja preview. Różnica względem rodzica commita wykracza poza §6.1.
- **Fix**: W opisie PR wyodrębnij zatwierdzone dodatki dokumentacyjne.
- **Decision**: ACCEPTED — decyzja właściciela z 2026-12-29.

## Dowody odbioru sprzed poprawki

Przejrzano 9bcf992, 3257f4e, d30439a, 1e5db48 i aad3e54. Plan ma 10/10 zaznaczonych punktów. Migrację na Vitest i Stryker zlecono osobno. Kod produkcyjny pozostał bez zmian.

| Kontrola | Wynik |
|---|---|
| npm run test:portfolio-jobs:unit | PASS, 31 CPI i 18 monitora |
| npm run test:portfolio-jobs:local | PASS dwukrotnie, każdorazowo dwie świeże bazy |
| npm run test:portfolio-ui | PASS, 30 |
| npm run test:purchases:unit | PASS, 20 |
| npm run lint | PASS z ostrzeżeniem o zbędnym eslint-disable w scripts/portfolio-jobs-freshness.test.mjs:165 |
| git diff --check | PASS, także dla master..HEAD |

- **1.3** Zwykła nazwa i _2.csv dają 103,5. W symulacji sprawdzenie po 86 399 s poprzedza potwierdzenie po 86 400 s lub 86 401 s. Pominięcie przebiegu daje 172 800 s. Nieudany zapis nie potwierdza zastosowania.
- **2.4** Konflikt wrześniowy zachował dane i ostrzeżenie do ponowienia. Po aktywacji października wycena EDO1235 wróciła do 13,56 PLN w dniu przeglądu. W drugiej bazie wersja pozostała bez zmian. Grudniowy PATCH, RPC i GET wykazały brak CPI z kapitałem 200,00 PLN. Osobny odczyt styczniowy potwierdził odsetki niedostępne, dostępne zero i wynik niepełny 0,60 PLN przy 400,00 PLN kapitału i jednym braku.
- **3.3** Odbiór potwierdzony. §6.1 odróżnia symulację od gwarancji. Pytanie 3 roadmapy wciąż blokuje S-06.
