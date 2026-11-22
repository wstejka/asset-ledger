<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: S-07. Automatycznie aktualny katalog emisji

- **Plan**: [S-07](../plan.md)
- **Scope**: Full plan, `9d5a53c..a4e5c90` po scaleniu S-05
- **Reviewed phases**: 1, 2, 3, 4
- **Date**: 2026-11-22
- **Verdict at review**: NEEDS ATTENTION
- **Follow-up status**: COMPLETE. F1–F4 fixed and verified. F5–F7 accepted as observations.
- **Findings**: 0 critical, 4 warnings, 3 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | WARNING |
| Scope Discipline | PASS |
| Safety & Quality | WARNING |
| Architecture | PASS |
| Pattern Consistency | WARNING |
| Success Criteria | WARNING |

## Findings

### F1 — Wadliwy odnośnik MF zatrzymuje import pozostałych emisji

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — wymaga doprecyzowania zachowania na granicy parsera i importera
- **Dimension**: Plan Adherence
- **Location**: [Parser oferty MF](../../../../workers/catalog/source.ts#L225) · [Przechwytywanie błędu całego źródła](../../../../workers/catalog/import.ts#L119)
- **Detail**: Niepoprawny URL pojedynczego załącznika, zdublowany odnośnik albo niezgodna etykieta miesiąca zgłasza wyjątek w parserze oferty. Importer odrzuca wtedy wszystkie kody z MF. Jeżeli aktualności nie ogłosiły tego miesiąca lub są niedostępne, poprawne listy pozostałych emisji nie zostaną sprawdzone. Na lokalnym wejściu parser rozpoznał trzy kody, po czym jeden błędny odnośnik zmienił wynik całej oferty na `format_changed`. Plan wymaga niezależnej publikacji poprawnych emisji.
- **Fix**: Weryfikuj wspólną strukturę i kody oferty, a usterkę odnośnika zapisuj dla konkretnej emisji. Dodaj przypadek z jednym wadliwym i jednym poprawnym listem oraz bez drugiego źródła dla tego miesiąca.
  - Strength: Pozostałe pozycje mogą przejść zwykłą weryfikację. Wadliwy URL pozostaje odrzucony.
  - Tradeoff: Wynik parsera musi przenosić informację o błędzie odnośnika do importera.
  - Confidence: HIGH — zachowanie potwierdzone na wejściu parsera i w obsłudze wyjątku.
  - Blind spot: Próba preview używała poprawnych odnośników.
- **Decision**: FIXED. Odrzucono błędny odnośnik na poziomie emisji. W teście workerd z listą MF i bez grudniowej zapowiedzi ROS1232 otrzymał `format_changed`, a EDO1236 przeszedł porównanie z opublikowanym wpisem i otrzymał `unchanged`.

### F2 — Przejściowa niedostępność ukrywa nierozwiązany konflikt

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — trzeba rozdzielić ostatnią próbę od ostatniego rozstrzygnięcia
- **Dimension**: Safety & Quality
- **Location**: [Widok pokrycia katalogu](../../../../supabase/migrations/20261121180002_bond_catalog_import_runs.sql#L47) · [Zapytanie operatora](../../../../workers/catalog/README.md#L5)
- **Detail**: Widok bierze pod uwagę tylko ostatni wynik dla emisji. Jeśli zapisane warunki pozostają aktywne po `conflict`, późniejsze `unavailable`, `waiting_for_letter` lub `format_changed` może spowodować status miesiąca `complete`. W odizolowanym PostgreSQL miesiąc miał `incomplete` po konflikcie i `complete` po `unavailable`, choć nadal istniał wpis konfliktu. Zapytanie operatora filtruje takie miesiące z listy do odzyskania.
- **Fix**: Zachowaj w widoku ostatnią próbę i ostatni rozstrzygający wynik. Konflikt powinien pozostawać widoczny do potwierdzenia zgodnych warunków. Dodaj test sekwencji konflikt, przejściowa niedostępność, rozstrzygnięcie.
  - Strength: Operator widzi jednocześnie brak aktualnego odczytu i wcześniejszy konflikt. Opublikowane dane oraz historia są zachowane.
  - Tradeoff: Zmianę widoku trzeba przeprowadzić kolejną migracją i ustalić listę rozstrzygających wyników.
  - Confidence: HIGH — potwierdzone lokalnie na docelowym SQL.
  - Blind spot: Próba hostowana nie wprowadzała konfliktu.
- **Decision**: FIXED. Widok pokazuje wynik ostatniej próby oraz ostatni rozstrzygający wynik. Test PostgreSQL potwierdził `incomplete` po każdym z trzech przejściowych wyników i `complete` po ponownym potwierdzeniu zgodnych warunków. [Migracja widoku](../../../../supabase/migrations/20261122130500_preserve_catalog_coverage_findings.sql)

### F3 — Zmiana formatu aktualności może wyglądać jak brak zapowiedzi

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — wymaga odróżnienia pustej listy od nierozpoznanej zapowiedzi
- **Dimension**: Plan Adherence
- **Location**: [Parser wczesnych ofert](../../../../workers/catalog/source.ts#L249) · [Klasyfikacja źródła](../../../../workers/catalog/import.ts#L119)
- **Detail**: Klasa listy wystarcza do rozpoznania strony, a wyszukiwanie zapowiedzi przebiega wyłącznie w elementach `<p>`. Lokalny przykład z poprawną zapowiedzią umieszczoną w nagłówku listy zwrócił pustą ofertę, którą importer klasyfikuje jako `recognized`. To może opóźnić wczesny import do publikacji oferty MF i ukryć zmianę formatu w rejestrze.
- **Fix**: Rozpoznawaj tekst zapowiedzi w obrębie elementów listy i zwracaj `format_changed`, jeśli znaleziony komunikat ma nierozpoznany format. Testuj oddzielnie pustą listę, komunikat w innym elemencie i przebudowaną listę.
  - Strength: Zachowuje oczekiwanie dla listy bez zapowiedzi i daje czytelny sygnał awarii parsera.
  - Tradeoff: Wymaga udokumentowania oczekiwanej struktury i jej dopuszczalnych wariantów.
  - Confidence: HIGH dla zachowania parsera — potwierdzone lokalnie.
  - Blind spot: Zmiana struktury w serwisie jest scenariuszem przyszłym, a hostowana próba rozpoznała źródło.
- **Decision**: FIXED. Parser rozpoznaje pełną zapowiedź w nagłówku listy i zgłasza `format_changed` dla niekompletnego komunikatu. Test obejmuje też listę bez zapowiedzi oraz komunikat spoza listy.

### F4 — Zapytanie z instrukcji pomija udaną wycenę z danej minuty

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — poprawka ogranicza się do zapytania odczytowego i opisu parametru
- **Dimension**: Success Criteria
- **Location**: [Zapytanie kontrolne S-05](../../../deployment/deploy-plan.md#L834) · [Rzeczywisty czas przebiegu](../verification.md#L44)
- **Detail**: Zapytanie porównuje `scheduled_at` przez równość z początkiem zaplanowanej minuty UTC. Potwierdzony przebieg dla minuty 11:51 zapisał `11:51:26.963Z`. Wykonanie zapytania zgodnie z instrukcją pominie go, choć w bazie istnieje wynik oraz wycena. Ten sam problem ujawnił się podczas pierwszego odczytu wyniku importu.
- **Fix**: Pobieraj przebieg po zweryfikowanym `attempt_id` albo użyj przedziału od początku minuty włącznie do początku następnej minuty wyłącznie.
- **Decision**: FIXED. Zapytanie używa całej minuty UTC. W izolowanym PostgreSQL objęło początek minuty i znacznik z próby `11:51:26.963Z`, a pominęło rekordy z sąsiednich minut.

### F5 — Brak pomiarów zasobów importera na reprezentatywnej ofercie

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🏃 LOW — trzeba uzupełnić dowód przed oceną budżetu wykonania
- **Dimension**: Success Criteria
- **Location**: [Wymóg wydajności](../plan.md#L216) · [Dowody preview](../verification.md#L39) · [Log importera](../../../../workers/catalog/index.ts#L7)
- **Detail**: Plan przewiduje rozmiar bundla, czas, liczbę subrequestów i zużycie zasobów. Dowody zawierają rozmiary bundli oraz czasy rejestrowe. Brakuje w nich liczby subrequestów i pomiaru zasobów importera, a log Workera nie rejestruje tych danych. Rozmiar odpowiedzi powyżej limitu wierszy zmierzono dodatkowo w tym przeglądzie, w sekcji Weryfikacja.
- **Fix**: Przed aktywacją produkcyjną dołącz pomiary subrequestów, CPU i dostępnej telemetrii pamięci do reprezentatywnego przebiegu importu.
- **Decision**: ACCEPTED na podstawie upoważnienia właściciela. Pomiary subrequestów, CPU i pamięci pozostają otwartą obserwacją.

### F6 — Brak odcisku kodu poprawionej wersji próbnej

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🏃 LOW — jedna adnotacja do dowodów albo do procedury następnej próby
- **Dimension**: Success Criteria
- **Location**: [Odcisk przygotowania](../verification.md#L31) · [Wersja użyta do odzyskiwania](../verification.md#L42)
- **Detail**: Odcisk diffu z 21 listopada opisuje przygotowanie wcześniejszego buildu. Dla fixture wdrożonego po poprawce tolerancji sekund dostępny jest identyfikator wersji Cloudflare. Raport próby nie wiąże go jawnie z odciskiem źródła lub bundla po poprawce. Odcisk PDF potwierdza materiał wejściowy, a odczyt bazy potwierdza wynik fixture.
- **Fix**: Dołącz wcześniejszy, zweryfikowany odcisk bundla fixture do identyfikatora wersji, jeśli można go odzyskać. Przy kolejnym wdrożeniu zapisuj ten odcisk razem z wersją.
- **Decision**: ACCEPTED na podstawie upoważnienia właściciela. Dowody próby identyfikują wersję Cloudflare oraz odcisk PDF, a odcisk poprawionego bundla pozostaje nieudokumentowany.

### F7 — Sekcje przygotowania nadal mówią o oczekującym odbiorze

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🏃 LOW — doprecyzowanie stanu w dokumencie odbioru
- **Dimension**: Pattern Consistency
- **Location**: [Stan hostowanego preview](../verification.md#L15) · [Koniec próby](../verification.md#L46) · [Potwierdzenie właściciela](../plan.md#L276)
- **Detail**: Sekcja stanu preview zapowiada migracje i próbę, a ostatni punkt mówi o danych pozostawionych do odbioru. Późniejsze dowody i plan potwierdzają wykonanie oraz akceptację. Bez daty przy nagłówku stanu lub odsyłacza te sformułowania utrudniają ustalenie aktualnego statusu.
- **Fix**: Oznacz stan sprzed próby i podlinkuj końcowy odbiór, zachowując historyczne wyniki.
- **Decision**: ACCEPTED na podstawie upoważnienia właściciela. Chronologię próby i ręczny odbiór dokumentują końcowe punkty planu.

## Weryfikacja napraw

- PASS wszystkie 12 poleceń z przeglądu, w tym regresje importera `test:catalog:import`, integracja katalogu i wycen `test:catalog:integration`, testy S-05 oraz `verify:cloudflare`.
- PASS dry-run bundla importera dla Cloudflare preview i lokalny odczyt przedziału minuty S-05 na znaczniku czasu z próby. Naprawy zweryfikowano lokalnie.

## Weryfikacja pierwotnego przeglądu

- **Faza 1.** PASS `npm run test:catalog:data`, `npm run test:reference-data` (16 testów) i `npm run test:catalog:letters`. Baza potwierdziła 389 pozycji, wyjątki historyczne i granty. workerd sprawdził oficjalne listy EDO, ROS i ROD oraz odrzucenie zmienionych elementów wzoru.
- **Faza 2.** PASS `npm run test:catalog:import`. Izolowane workerd i Supabase potwierdziły publikację, duplikaty, równoległość, zachowanie aktywnej pozycji po konflikcie i odzyskiwanie. Dodatkowe próby potwierdziły F1–F3. Istniejące scenariusze nie obejmują tych ścieżek.
- **Faza 3.** PASS `npm run test:catalog:integration`, `npm run test:bonds` (57 testów), `npm run test:bonds:workerd` (36 wycen i 12 dat), `npm run test:purchases:unit` (20 testów), `npm run test:portfolio-ui` (29 testów) i `npm run verify:cloudflare` (lint, Astro, 8 testów konfiguracji i 4 auth). PASS również `npm run test:portfolio-jobs:unit` (27 testów) oraz `npm run test:portfolio-jobs:data`.
- **Integracja z S-05.** SSR i GET odczytują zakupy przed katalogiem. Worker czyta katalog raz po zebraniu wszystkich stron w danej próbie. Integracja potwierdza dokładnie jedno ponowienie po zakupie spoza wcześniej pobranego zestawu, ochronę rewizji i CPI oraz zachowanie wcześniejszych wycen przy błędzie katalogu. Trigger członkostwa obejmuje faktyczny INSERT i zmianę pary kod–typ, zachowując zachowanie replay po konflikcie klucza żądania.
- **Rozmiar odpowiedzi.** W kopii testu integracyjnego, dla 1445 pozycji katalogu, zmierzono 288 778 bajtów serializowanego katalogu, 414 858 bajtów odpowiedzi GET i 1 213 156 bajtów HTML dashboardu w UTF-8, przed kompresją HTTP. Wynik dotyczy całego lokalnego scenariusza testowego, łącznie z jego zakupami.
- **Faza 4.** Build i kontrola wygenerowanej konfiguracji przeszły dla preview i produkcji. Przeszły dry-runy aplikacji, Workera wycen i importera dla obu celów oraz fixture dla preview. Supabase preview potwierdził cztery migracje, `recognized` dla obu oficjalnych źródeł, trzy oficjalne wyniki `unchanged` i dokładnie jedną `ROS0822` po `published` / `unchanged`. Dzienna wycena miała `completed`, trzy pozycje oraz zapis testowego zakupu w tej samej transakcji co ukończenie zadania. Kwota 32,58 PLN, data, silnik i CPI zgodziły się z zapisanym wynikiem.
- **Rollback i sprzątanie.** Odczyt Cloudflare potwierdził bazową parę wersji aplikacji i Workera wycen oraz wyłączonego importera. Oba Workery zadań mają puste harmonogramy, bazowy zestaw bindingów, wyłączone adresy i brak tras lub domen. Anonimowe żądania do dashboardu i API zwróciły 302 do Cloudflare Access. Zgodność uwierzytelnionego GET i dashboardu po rollbacku wynika z zachowanego zapisu próby. W ramach przeglądu nie powtarzano rollbacku ani czynności zmieniających preview. [Dowody próby](../verification.md#L39)
- **Odbiór ręczny.** Plan ma 12/12 punktów. Punkt 1.3 potwierdzono w weryfikacji fazy 1. Punkty 2.3, 3.3 i 4.3 mają zbiorcze potwierdzenie właściciela z 22 listopada w commicie `a4e5c90`. Funkcjonalne dowody zapisu oraz odzyskiwania uzupełniają to potwierdzenie.
- **Zakres.** Zmiany pomocników, testów i fixture wspierają planowane fazy. Produkcyjny importer pozostaje wyłączony. Przegląd objął wyłącznie commity S-07 i zachował lokalną zmianę roadmapy poza zakresem.
