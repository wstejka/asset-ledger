<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: F-01. Potwierdzone reguły wyceny i przypadki odniesienia

- **Plan**: [plan.md](../plan.md)
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3
- **Date**: 2026-11-19
- **Verdict**: APPROVED
- **Findings**: 0 critical, 1 warning, 1 observation
- **Git scope**: `942d3bf..d170e33`, sześć commitów F-01, 12 zmienionych plików. Zakres wyznaczono na podstawie bazowego SHA planu i wiadomości commitów.

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | PASS    |
| Scope Discipline    | PASS    |
| Safety & Quality    | WARNING |
| Architecture        | PASS    |
| Pattern Consistency | PASS    |
| Success Criteria    | PASS    |

Wynik APPROVED obejmuje jedno wąskie ostrzeżenie dotyczące skuteczności danych testowych i jedną obserwację dokumentacyjną. Nie znaleziono problemu krytycznego, brakującego artefaktu ani istotnego odstępstwa od planu. Zalecane poprawki pozostają do rozpatrzenia przed archiwizacją; ten raport nie oznacza ich zastosowania ani odbioru przyszłego silnika.

## Findings

### F1 — Zerowa stopa osłabia przypadki końca emisji

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: `docs/reference/bond-calculation-cases.json:956`, także `:868`
- **Detail**: Plan wymaga przypadków końca emisji i dnia po nim. Oba istnieją, ale `edo1124-synthetic-maturity` i `edo1124-synthetic-after-maturity` używają marży `0.00` i dziewięciu późniejszych indeksów `100.0`. Ostatni okres ma więc stopę 0%. Błędna implementacja przedłużająca ostatni okres poza termin nadal może zwrócić oczekiwane `3.00`. Poprawna kwota nie dowodzi w tych przypadkach zatrzymania naliczania. To luka skuteczności zestawu dla przyszłych testów S-01, nie wykryty błąd istniejącego silnika, który jeszcze nie powstał.
- **Fix**: Nadać parze syntetycznych przypadków dodatnią stopę końcową, niezależnie wyprowadzić oczekiwane kwoty i potwierdzić, że dalsze naliczanie zmieni wynik po zaokrągleniu. Zachować oznaczenia syntetyczne i zaktualizować odpowiadający opis w `verification.md`.
- **Decision**: FIXED. Właściciel zatwierdził dokładną zmianę. W obu przypadkach zastosowano marżę 2,00% i oczekiwane odsetki 23,09 PLN oraz uaktualniono wyprowadzenia i opis w `verification.md`. Kontrola na dokładnych ułamkach potwierdziła 23,09 PLN po zatrzymaniu i 23,10 PLN przy błędnym przedłużeniu ostatniego okresu do 367 dni. `npm run validate:bond-references`: PASS, 36 wycen i 12 dat.

### F2 — Dokumentacja nadal oczekuje zakończonych odbiorów

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: `context/foundation/roadmap.md:203`, także `:110`; powiązany opis `docs/reference/bond-calculation-rules.md:895`
- **Detail**: Backlog Handoff mówi „Pozostają odbiór fazy 3”, choć właściciel odebrał fazę, `plan.md:244` ma `[x] 3.4`, a stan sprzed tego przeglądu to `implemented`. Podobnie opis S-01 oczekuje końcowego odbioru. Formalne zamknięcie i archiwizacja rzeczywiście pozostają osobnym krokiem. D2 dokumentu zasad nadal zapowiada dowody ROS/ROD i PKO w fazie 2; końcowy raport już opisuje ich uzyskanie. Sam wynik badania i ręczne potwierdzenia mają pokrycie, ale czytelnik pojedynczego dokumentu może otrzymać nieaktualną informację.
- **Fix**: Uaktualnić bieżący opis przekazania po odbiorze i dodać w D2 odnośnik do dowodów fazy 2. Pozostawić jawny historyczny zapis odbioru fazy 1 oraz statusy F-01 i S-01 do właściwego kroku zamknięcia.
- **Decision**: ACCEPTED-AS-RULE: Aktualizuj opisy przekazania po odbiorze. Właściciel zatwierdził pełną treść wpisu; dopisano go do `context/foundation/lessons.md`. Właściciel następnie wybrał „Nie, tylko lekcja”. Bieżące opisy F2 pozostają świadomie bez zmian; uwaga nie jest oznaczona jako FIXED.

## Plan i zakres

- Faza 1: MATCH. Dokument zasad zawiera wymagane sekcje, trzy tabele z nazwanymi kolumnami, 389 emisji, 412 źródeł i trzy grupy reguł. Opisuje reguły, początek CPI `2015-09`, procedurę dopuszczania przyszłych emisji i rozbieżności D1–D8.
- Faza 2: MATCH z ostrzeżeniem F1. JSON v1 zawiera 36 wycen i 12 przypadków UTC. Walidator sprawdza strukturę, odwołania, daty, jednostki, kapitał w groszach przez BigInt i deklarowane pokrycie. Nie oblicza oczekiwanych odsetek ani nie udaje testu produkcyjnej konwersji czasu. `package.json` dodaje jedną komendę, bez zależności. Raport zachowuje anonimową metodę i osobne wyniki PKO.
- Faza 3: MATCH z obserwacją F2. PRD i roadmapa odpowiadają na pytania 1–2, pozostawiając pytanie 3 otwarte. Rejestr kontraktów określa JSON v1, jednostki, znaczenie kwot, wersje publikacji CPI, walidację i obowiązki S-01. Raport mapuje pięć kryteriów issue na dowody.
- Pliki `change.md`, `plan.md`, `plan-brief.md` i przegląd planu to oczekiwane artefakty workflow. Nie stanowią nieplanowanego zakresu produktu.
- Nie dodano silnika, importera, migracji, API, UI, zmian logowania lub RLS, aktywacji zadań, podatku ani wcześniejszego wykupu.
- Porównanie wzorców z `scripts/check-worker-build.mjs` i `scripts/auth-validation.test.mjs` nie wykazało istotnych odstępstw. Natywne API Node i synchroniczny odczyt małych plików pasują do lokalnego CLI. Brak lodash i nowych zależności odpowiada regule z `lessons.md`.

## Automated verification

Wszystkie poniższe komendy uruchomiono podczas tego przeglądu. Każda zakończyła się kodem 0.

- Faza 1: `npx --no-install prettier --check docs/reference/bond-calculation-rules.md`. PASS. Wynik: `All matched files use Prettier code style!`.
- Faza 2: `npm run validate:bond-references`. PASS. Wynik: `Validated 36 valuation cases, 12 date-selection cases and 3 rule groups. This checks data contracts, not financial correctness.`.
- Faza 2: `npx --no-install eslint scripts/validate-bond-reference-cases.mjs`. PASS. Brak komunikatów błędów.
- Faza 2: `npx --no-install prettier --check docs/reference/bond-calculation-cases.json scripts/validate-bond-reference-cases.mjs package.json context/changes/verified-bond-calculation-rules/verification.md`. PASS. Wynik: `All matched files use Prettier code style!`.
- Faza 3: `npm run validate:bond-references`. PASS. Ponownie potwierdzono 36 wycen, 12 dat i trzy grupy, z jawnym ograniczeniem do kontraktu danych.
- Faza 3: `npx --no-install prettier --check docs/reference/bond-calculation-rules.md docs/reference/contract-surfaces.md context/foundation/prd.md context/foundation/roadmap.md context/changes/verified-bond-calculation-rules/verification.md`. PASS. Wynik: `All matched files use Prettier code style!`.
- Faza 3: `git diff --check`. PASS. Brak komunikatów.

W bezpośrednio poprzedzającym przeglądzie tej samej wersji `d170e33` niezależnie przeliczono publiczne przypadki przez Python `Fraction` i daty przez `zoneinfo`: zgodne wszystkie 35 dostępnych wycen, jeden wynik niedostępny i 12 dat UTC. Tam również `git diff --check 942d3bf HEAD` przeszedł bez komunikatów. Kontrole te nie rozstrzygają skuteczności każdego scenariusza wobec błędnego silnika; F1 jest przykładem tego ograniczenia.

## Manual verification

- Punkt 1.2: `[x]`, SHA `096acc7`. Właściciel jawnie odebrał grupy emisji, reguły, początek CPI i interpretację D6. Dokument D5/D6 zachowuje decyzję i ograniczenie cache EDO1125.
- Punkt 2.4: `[x]`, SHA `8774fba`. Właściciel jawnie odebrał dwie kontrole PKO osobno dla kapitału i odsetek, wystarczalność materiału i brak prywatnych danych w diffie. `verification.md` zawiera metodę, datę i anonimowe wyniki PASS. Odbiór obejmował D8 dotyczące właściwej wersji publikacji CPI.
- Punkt 3.4: `[x]`, SHA `d23f89a`. Właściciel jawnie odebrał wszystkie pięć kryteriów, odpowiedzi 1–2 i przekazanie do S-01. Raport zawiera mapowanie dowodów. Nie ma zaległego ręcznego kryterium ani podstaw do zarzutu oznaczenia odbioru bez potwierdzenia.

## Ograniczenia przeglądu

Przegląd obejmuje kontrakty, treść i kod w repozytorium oraz decyzje właściciela w tej rozmowie. Dwa równoległe przeglądy niezależnie sprawdziły zgodność z planem oraz jakość i wzorce. Nie pobierano ponownie 388 PDF ani nie odtwarzano od nowa prywatnego porównania PKO. Zaakceptowane ograniczenie EDO1125 i interpretacja D6 pozostają jawne. Istniejące dowody nie oznaczają sprawdzenia każdej możliwej wartości przyszłego silnika. Reguła zachowania wersji publikacji CPI z D8 pozostaje obowiązkiem przyszłego zasilania S-01/S-05.

## Triage

F1: FIXED, poprawka zatwierdzona i zweryfikowana. F2: ACCEPTED-AS-RULE: Aktualizuj opisy przekazania po odbiorze. Właściciel wybrał wyłącznie zapis lekcji i pozostawienie bieżących opisów bez zmian. Triage zakończone; brak decyzji PENDING. Zapis realizacji poprawki: [review-fixes.md](../follow-ups/review-fixes.md). Status `change.md` ustawiono na `impl_reviewed` zgodnie z workflow skilla; nie oznacza on rozstrzygnięcia uwag, archiwizacji, ustawienia roadmapy na `done`, pushu ani zamknięcia issue.
