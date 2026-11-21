# S-05. Automatycznie aktualny stan portfela

## Overview

Worker `asset-ledger-jobs` raz dziennie sprawdzi standardową miesięczną publikację CPI GUS i przeliczy odsetki na dzień warszawski. Supabase przechowa publikacje i ich pochodzenie oraz rejestr prób. Gdy GUS nie opublikuje nowego odczytu, Worker zapisze udane sprawdzenie bez dodawania rekordu CPI i przeliczy odsetki z ostatniej zatwierdzonej wersji. [Kryteria S-05](https://github.com/wstejka/asset-ledger/issues/6)

## Current State Analysis

SSR i GET używają jednego serwisu, który przy odczycie przelicza pozycje z CPI wbudowanego w aplikację. POST i PATCH korzystają z tego samego silnika. `purchaseCalculationContext` przyjmuje resolver, ale przypisuje mu wersję manifestu z paczki. Worker zadań ma wyłączony harmonogram i szkielet handlera. [Research S-05](research.md#detailed-findings), [serwis zakupów](../../../src/lib/services/purchases.ts#L35-L45), [konfiguracja jobs](../../../workers/jobs/wrangler.jsonc)

## Desired End State

Lista i podsumowanie pokazują odsetki na wspólną datę warszawską. Aplikacja wskazuje brak odsetek przy brakującym CPI, sygnalizuje nieudane lub przeterminowane sprawdzenie źródła i pokazuje, czy dzienny przebieg został ukończony. Wycena na dziś pozostaje możliwa przed cronem oraz po dodaniu lub edycji. Ukończenie zadania potwierdza trwały zapis w Supabase i niezależny monitor w preview. [Roadmapa](../../foundation/roadmap.md#s-05-automatycznie-aktualny-stan-portfela)

### Key Discoveries:

- D8 ustala wersję CPI według miesiąca ogłoszenia poprzedzającego rozpoczęcie okresu odsetkowego. Bieżąca tabela CSV służy do porównania z datowaną publikacją. [PRD](../../foundation/prd.md#L89-L90), [resolver](../../../src/lib/bonds/inflation.ts#L9-L33)
- `revision` chroni wejście wyceny przed edycją. Nie zmienia się przy zapisie samej wyceny, więc kolejność publikacji między przebiegami wymaga osobnego warunku w bazie. Właściciel może bezpośrednio aktualizować poprawne pola snapshotu w swoim wierszu. [Kontrakt](../../../docs/reference/contract-surfaces.md#L65-L69), [RLS](../../../supabase/migrations/20261117190000_create_purchases.sql#L17-L38)
- Dzień wyceny, ostatnie udane sprawdzenie GUS, ukończenie przebiegu i kompletność kwot mogą się różnić. Sam wynik z datą dzisiejszą nie informuje o stanie źródła ani o wykonaniu crona. [Research](research.md#architecture-insights)

## What We're NOT Doing

Włączenie stałego crona produkcyjnego, odbiór rzeczywistego przebiegu w produkcji i rozstrzygnięcie gwarancji 24 godzin od publikacji należą do S-06. S-05 przyjmuje uzgodniony rytm raz dziennie i zachowuje otwarte wymaganie PRD. [PRD](../../foundation/prd.md#L69-L71), [pytanie 3 roadmapy](../../foundation/roadmap.md#L222-L224)

## Implementation Approach

Faza 1 trafia do osobnego PR z migracją, importem historii, uprawnieniami i testami bazy. Faza 2 łączy Worker i aplikację. Aplikacja nadal przelicza na żądanie, teraz z zatwierdzonego zbioru w bazie. Dzięki temu kwoty przed cronem, po edycji i po awarii zadania pozostają wyceną bieżących parametrów. Worker używa tego samego silnika i zapisuje dzienne snapshoty w transakcji z publikacją wyniku i ukończeniem przebiegu. Faza 3 sprawdza harmonogram, odzyskanie i alert w izolowanym preview.

## Critical Implementation Details

**Kolejność zapisu.** Pomyślne sprawdzenie źródła może być zapisane przed przeliczeniem, także przy niezmienionej wersji CPI. Rekord sprawdzenia nie oznacza ukończenia wycen. Zatwierdzenie nowego zestawu, akceptacja snapshotów i potwierdzenie ukończenia muszą być widoczne razem. Weryfikacja posiadania blokady, rewizji, wersji wyceny i składu zbioru zakupów odbywa się w bazie przy zapisie, także po przejęciu wygasłej blokady. [Plan wdrożenia](../../deployment/deploy-plan.md#L282-L288)

## Phase 1: CPI i rejestr przebiegów

### Overview

Addytywnie przygotować dane i kontrakty bazy. Osobny PR obejmuje migracje, dane startowe, testy i opis uprawnień. Odwołanie do issue ma postać `Refs #6`.

### Changes Required:

#### 1. Historia i zatwierdzony zestaw CPI

**File** `supabase/migrations/<timestamp>_cpi_publications_and_job_runs.sql`, `src/data/inflation-publications.json`, `docs/reference/contract-surfaces.md`

**Intent**: Udostępnić aplikacji i zadaniu tę samą zatwierdzoną historię po migracji.

**Contract**: Osobna tabela `cpi_publications` przechowuje identyfikator obserwacji, serię, miesiąc danych, datę publikacji, indeks dziesiętny bez utraty precyzji, URL, identyfikator i lokalizator źródła, czas pobrania i SHA-256. Import inicjalizuje całą zweryfikowaną historię od 2015-09 wraz z jawnymi przypisaniami okresów. Zatwierdzony zestaw identyfikuje deterministyczna wersja z obserwacji i przypisań, z możliwością odtworzenia wcześniejszych wersji. Ponowny import tej samej publikacji jest idempotentny. Konflikt wersji lub treści zatrzymuje aktywację, pozostawiając wcześniejszą obserwację i ustaloną stopę. Format wejścia utrzymuje zgodność z resolverem F-01. [Walidator](../../../scripts/validate-inflation-history.mjs), [resolver](../../../src/lib/bonds/inflation.ts)

#### 2. Rejestr i uprawnienia

**File** `supabase/migrations/<timestamp>_cpi_publications_and_job_runs.sql`, `docs/reference/contract-surfaces.md`

**Intent**: Trwale rozróżnić planowane uruchomienie, próbę, sprawdzenie GUS i ukończenie wycen.

**Contract**: `portfolio_job_runs` rozróżnia klucz uruchomienia i kolejne próby. Zachowuje nominalny czas, warszawską datę, start, koniec, ostatnie udane sprawdzenie, wynik źródła (`unchanged` albo `new_publication` przy sukcesie), wersje danych i silnika, liczniki oraz stan ukończenia lub bezpieczny kod błędu. Rejestr udostępnia warunek atomowego przejęcia blokady z wygaśnięciem. Tabele mają RLS i jawne granty. Zalogowany użytkownik otrzymuje z RPC zatwierdzony zbiór i zredagowany stan przebiegu, bez dostępu do operacji zapisu lub pełnego rejestru. Uprawnienie Workera jest zawężone do operacji zadania, weryfikowane w runtime przed użyciem w preview. [Kontrakt wdrożenia](../../deployment/deploy-plan.md#L237-L245), [Supabase Data API](https://supabase.com/docs/guides/api/securing-your-api)

#### 3. Odbiór migracji

**File** `scripts/test-portfolio-jobs-data.mjs` (nowy), `package.json`

**Intent**: Sprawdzić migrację i uprawnienia niezależnie od wdrożenia Workera.

**Contract**: Test używa lokalnej bazy po S-03 z kontrolowanymi danymi. Weryfikuje zawartość, powtórzenie importu, niezmienność ustaleń, uprawnienia ról i zapis sprawdzenia bez nowej publikacji.

### Success Criteria:

#### Automated Verification:

- Migracja na bazie po S-03 zachowuje zakupy, rewizje i pierwsze odpowiedzi POST. Import odtwarza obserwacje, przypisania i wersję zweryfikowanego manifestu.
- Ponowny import jest idempotentny, konflikt publikacji pozostawia aktywną wersję bez zmian, a udane sprawdzenie bez nowej publikacji zmienia rejestr bez dodawania CPI.
- Testy ról potwierdzają ograniczony odczyt przez aplikację i brak dostępu anon lub zwykłego użytkownika do zapisu CPI, operacji zadania i pełnego rejestru. Przechodzą `npm run test:reference-data` i `npm run verify:cloudflare`.

#### Manual Verification:

- Właściciel przegląda osobny PR fazy 1 i potwierdza zgodność importu historii oraz zakres uprawnień przed rozpoczęciem fazy 2.

**Implementation Note**: Po zaliczeniu testów automatycznych uzyskać odbiór ręczny tej fazy przed rozpoczęciem kolejnej.

## Phase 2: Worker i widok portfela

### Overview

Podłączyć GUS, dzienne wyceny, bezpieczną publikację i czytelny stan w aplikacji. Utrzymać pusty harmonogram wdrożeniowy do prób fazy 3.

### Changes Required:

#### 1. Pobranie CPI i wykonanie zadania

**File** `workers/jobs/index.ts`, nowe moduły w `workers/jobs/` i współdzielone reguły źródła na bazie `scripts/inflation-source.mjs`

**Intent**: Wykonać sprawdzenie GUS i wycenę pod wspólną datą nominalnego uruchomienia.

**Contract**: Handler bierze datę warszawską z `scheduledTime`, sprawdza tożsamość środowiska i bazy oraz używa ograniczonego uprawnienia zadania. Sprawdza zatwierdzoną serię GUS, pozyskuje datowane standardowe publikacje z metadanymi i porównuje z tabelą. Waliduje finalny adres źródła, odpowiedź, kodowanie, serię, ciągłość, przypisania oraz konflikty datowanych obserwacji. Sieć ma jawny timeout i ograniczone ponowienia dla błędów przejściowych. Uszkodzone dane zatrzymują aktywację. Brak nowej publikacji zapisuje udane sprawdzenie i uruchamia wycenę z ostatnim zatwierdzonym CPI. [Reguły źródła](research.md#cpi-i-silnik-wycen), [plan GUS](../../deployment/deploy-plan.md#L278-L288), [Scheduled Handler](https://developers.cloudflare.com/workers/runtime-apis/handlers/scheduled/)

#### 2. Publikacja i kontrolowane ponowienia

**File** `supabase/migrations/<timestamp>_publish_daily_valuations.sql`, `workers/jobs/`, `docs/reference/contract-surfaces.md`

**Intent**: Zapisać spójne dzienne wyceny i chronić nowsze dane przed opóźnionym przebiegiem.

**Contract**: Zadanie czyta zakupy porcjami w stabilnej kolejności, wraz z rewizją, i przypina jeden zestaw CPI oraz wersję silnika. Finalizacja w bazie warunkowo potwierdza aktywną próbę, aktualność daty i zestawu, skład zakupów i rewizje, także przy równoległym dodaniu, edycji lub usunięciu. Zmiana wejścia odrzuca publikację i dopuszcza ograniczone ponowne pobranie i przeliczenie. Transakcja utrwala spójne snapshoty, ewentualny nowy zestaw CPI i ukończenie przebiegu. Stara próba po nowszej dacie lub wersji nie może się opublikować. Braki z silnika są jawne w wyniku i licznikach. Snapshot z brakującym CPI zachowuje znany kapitał i `null` odsetek. Dla starszego rekordu z niepoprawnym wejściem wyczyścić poprzedni snapshot przy zgodnej rewizji i odnotować powód w liczniku. Odczyt nadal pokazuje kapitał i `invalid_purchase_data`. Przerwana praca nie może oznaczyć przebiegu jako ukończonego. Kontrolowane ponowienie używa tego samego logicznego klucza i nowej próby, zachowując dowód poprzedniej awarii. Metadane utworzenia zakupów zostają zachowane. [Kontrakt rewizji](../../../docs/reference/contract-surfaces.md#L65-L69), [warunki wdrożenia](../../deployment/deploy-plan.md#L282-L285)

#### 3. Wspólny zbiór CPI i status w aplikacji

**File** `src/lib/services/purchases.ts`, `src/lib/purchase-api.ts`, `src/pages/dashboard.astro`, `src/types.ts`, `src/lib/portfolio-client.ts`, `src/components/Portfolio*.tsx`

**Intent**: Pokazać dzisiejsze wyceny na aktualnych parametrach kupującego i stan ich danych wejściowych.

**Contract**: SSR, GET, POST i PATCH ładują zatwierdzony zestaw z jednym `datasetVersion` i odpowiadającym mu resolverem. GET i SSR przeliczają aktualne własne pozycje na żądanie, również przed cronem. Zachowują znany kapitał, `null` odsetek z powodem przy braku danych, semantykę podsumowania i filtr dat ograniczony do listy. Widok rozróżnia dzień wyceny, ostatni udany check GUS, przerwany lub pominięty przebieg i brak części kwot. Przed nominalnym uruchomieniem i upływem okna na wykonanie sam brak ukończenia bieżącego dnia nie jest pominiętym cronem. Awaria sygnalizuje użycie ostatniej zatwierdzonej wersji, jeśli jest dostępna. Przy braku wiarygodnych danych lub odpowiedzi uruchamia się jawna ścieżka niedostępności z istniejącą ochroną sesji. [Odczyt](../../../src/lib/services/purchases.ts#L124-L157), [agregacja](../../../src/lib/portfolio-summary.ts#L9-L29), [odświeżanie](../../../src/lib/portfolio-client.ts#L165-L202)

#### 4. Odbiór lokalny

**File** `scripts/test-portfolio-jobs.mjs` (nowy), `scripts/test-purchases.mjs`, `scripts/portfolio-ui.test.mjs`, `package.json`

**Intent**: Sprawdzić rzeczywiste handlery, SQL i zachowanie aplikacji na przewidywalnych danych i zegarze.

**Contract**: Test jednorazowego wywołania harmonogramu w workerd sprawdza utrwalony wynik w lokalnym Supabase. Atrapa GUS jest wstrzykiwana wyłącznie w teście. Użyć istniejącego supervisora procesu z limitem startu, wykonania i sprzątania.

### Success Criteria:

#### Automated Verification:

- Rzeczywisty handler w lokalnym workerd przy nowej publikacji aktywuje zwalidowany zbiór, zapisuje wyceny i ukończenie, a SSR i API używają zatwierdzonej wersji. Przy niezmienionym CPI zapisuje udane sprawdzenie i wyceny na nową datę bez nowego rekordu CPI.
- Błąd GUS i przerwanie publikacji zachowują ostatni zatwierdzony zestaw i oznaczają awarię. Ponowienie, nakładające się próby, przejęcie wygasłej blokady, opóźniona publikacja oraz dodanie, edycja lub usunięcie zakupu w trakcie przebiegu nie publikują przestarzałego ani częściowego wyniku jako ukończonego.
- Test pełnej ścieżki potwierdza zmianę dnia w Warszawie przed cronem, brakujące CPI, nieaktualne źródło przy dzisiejszej dacie, wspólny wynik listy i podsumowania, poprawny add/edit, replay POST i izolację właścicieli. Przechodzą `npm run test:bonds:workerd`, `npm run test:purchases:local`, `npm run test:portfolio-ui` i `npm run verify:cloudflare`.

#### Manual Verification:

- W lokalnym widoku właściciel potwierdza, że potrafi odróżnić aktualną wycenę, awarię sprawdzenia CPI i brak odsetek dla części zakupów.

**Implementation Note**: Po zaliczeniu testów automatycznych uzyskać odbiór ręczny tej fazy przed rozpoczęciem kolejnej.

## Phase 3: Cron na preview i monitoring

### Overview

Odtworzyć pełny przebieg od GUS do wyceny i odebranego alertu na zatwierdzonym preview. Udokumentować próbę i odtworzenie ustawień środowiska.

### Changes Required:

#### 1. Próba crona i odzyskanie

**File** `workers/jobs/wrangler.jsonc`, `context/deployment/deploy-plan.md`, `context/changes/automatically-current-portfolio/verification.md` (dowody implementacji)

**Intent**: Potwierdzić realne wywołanie Workera oraz ścieżkę bezpiecznego ponowienia.

**Contract**: Po zweryfikowaniu środowiska i migracji użyć tymczasowego crona wyłącznie w preview i syntetycznych zakupów. Sprawdzić pobranie GUS z Workera, kontrolowaną awarię, ponowienie ze wskazanym kluczem i przywrócenie konfiguracji z pustym harmonogramem. Potwierdzić ukończenie w bazie i zgodność SSR/GET. Chroniona procedura uruchomienia nie wymaga otwartego endpointu Workera zadań. Harmonogram produkcyjny do S-06 ma pozostać wyłączony. Proponowany harmonogram do wydania to `0 2 * * *`, czyli 02:00 UTC, 03:00 zimą i 04:00 latem w Warszawie. [Próba preview](../../deployment/deploy-plan.md#L346-L347), [cron i odbiór](../../deployment/deploy-plan.md#L406-L430)

#### 2. Niezależny monitor ukończenia

**File** `workers/jobs/`, `context/deployment/deploy-plan.md`, `context/changes/automatically-current-portfolio/verification.md` (dowody implementacji)

**Intent**: Wykryć brak ukończenia także wtedy, gdy platforma w ogóle nie wywoła zadania.

**Contract**: Po utrwalonym ukończeniu zadanie wysyła heartbeat bez danych portfela do monitora działającego poza harmonogramem Workera. Dobór i dopuszczenie usługi należy do właściciela przed odbiorem tej fazy. Oczekiwanie na przebieg ma wykryć brak ukończenia do 04:30 UTC w docelowym harmonogramie, a w próbie preview używa uzgodnionego tymczasowego okna. Heartbeat musi dotyczyć oczekiwanego dnia. Spóźniona lub ponowiona próba poprzedniego dnia nie może maskować pominięcia bieżącego. Właściciel potwierdza odbiór alertu po celowo pominiętym uruchomieniu. Awaria wysyłki heartbeat pozostawia trwały wynik zadania i daje się zdiagnozować w logach. [Plan monitorowania](../../deployment/deploy-plan.md#L284-L288), [odbiorca](../../deployment/deploy-plan.md#L720-L724)

### Success Criteria:

#### Automated Verification:

- Izolowany przebieg preview pokazuje w rejestrze udane wywołanie przez cron, kontrolowaną awarię i udane ponowienie. Zatwierdzony zestaw CPI i wyceny z bazy są zgodne z GET, a odczyt konfiguracji po próbie potwierdza pusty harmonogram preview.
- Pomiar workerd przy reprezentatywnej liczbie zakupów dokumentuje czas, CPU, pamięć i liczbę subrequestów w stosunku do limitów środowiska, z potwierdzeniem ograniczonej pracy przy ponowieniu.

#### Manual Verification:

- Właściciel potwierdza odbiór alertu z niezależnego monitora po celowo pominiętym przebiegu preview oraz czytelny stan po powrocie zadania do działania.
- Właściciel potwierdza zgodność odsetek na dziś w widoku preview i w wyniku przebiegu dla kontrolowanych zakupów oraz sprawdza informację widoczną podczas awarii.

## Testing Strategy

### Unit Tests:

- Pokryć wybór serii GUS, korekty CSV, sprzeczną lub niepełną odpowiedź, niezmienione CPI i ograniczone ponowienia. Zachować istniejące przypadki F-01 dla kalendarza i silnika.
- Sprawdzić prezentację daty warszawskiej, częściowych odsetek i stanu źródła, także przed nominalnym cronem.

### Integration Tests:

- Odtworzyć migrację z danymi istniejącymi, zweryfikować RLS, bezpośredni dostęp przez Data API, idempotencję i ewidencję prób.
- Uruchomić rzeczywisty handler z kontrolowanym czasem i źródłem. Potwierdzić atomowość publikacji, odporność na zmianę wejścia, brak CPI, replay i datę na liście oraz w podsumowaniu.

### Manual Testing Steps:

1. W preview sprawdzić zwykły przebieg, aktualizację portfela i odczyt prawdziwego GUS.
2. Wywołać kontrolowaną awarię, potwierdzić komunikat, ponowić zadanie i odebrać przywrócenie aktualności.
3. Celowo pominąć przebieg i potwierdzić alert, następnie przywrócić konfigurację preview.

## Performance Considerations

Ładować jeden spójny zestaw CPI na zakres przeliczenia. Odczyt zakupów przez zadanie porcjować ze stabilnym kursorem. Potwierdzić możliwości pojedynczej transakcji publikacji na reprezentatywnych danych w workerd. Jeżeli pomiar nie mieści się w budżecie środowiska, użyć przygotowania wyników porcjami i atomowego opublikowania wersji, zachowując kontrolę rewizji oraz kolejności.

## Migration Notes

Najpierw stosować i sprawdzić addytywną migrację i dane startowe S-05 w izolacji na schemacie po S-03. Następnie włączyć odczyt aktywnego zbioru i dopiero później próbę cyklicznego zadania. Przy powrocie odtworzyć zgodne wersje obu Workerów oraz pozostawić historię i rejestr w bazie. Zweryfikować cel, migracje, bindingi i pusty harmonogram przed wznowieniem wspólnych wdrożeń. [Plan powrotu](../../deployment/deploy-plan.md#coordinated-rollback-verified-paused-checkpoint-2026-11-18)

## References

- [Research S-05](research.md)
- [Issue #6](https://github.com/wstejka/asset-ledger/issues/6)
- [Roadmapa S-05](../../foundation/roadmap.md#s-05-automatycznie-aktualny-stan-portfela)
- [Reguła D8 i zakres CPI](../../foundation/prd.md#L89-L90)
- [Kontrakt zakupu i wycen](../../../docs/reference/contract-surfaces.md#L65-L69)
- [Plan zadań i monitoringu](../../deployment/deploy-plan.md#phase-4-daily-jobs-gus-and-calculation-safeguards)
- [Cloudflare Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/)
- [Supabase Data API](https://supabase.com/docs/guides/api/securing-your-api)

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles.

### Phase 1: CPI i rejestr przebiegów

#### Automated

- [x] 1.1 Migracja na bazie po S-03 zachowuje zakupy, rewizje i pierwsze odpowiedzi POST. Import odtwarza obserwacje, przypisania i wersję zweryfikowanego manifestu. — 47ba8fc
- [x] 1.2 Ponowny import jest idempotentny, konflikt publikacji pozostawia aktywną wersję bez zmian, a udane sprawdzenie bez nowej publikacji zmienia rejestr bez dodawania CPI. — 47ba8fc
- [x] 1.3 Testy ról potwierdzają ograniczony odczyt przez aplikację i brak dostępu anon lub zwykłego użytkownika do zapisu CPI, operacji zadania i pełnego rejestru. Przechodzą `npm run test:reference-data` i `npm run verify:cloudflare`. — 47ba8fc

#### Manual

- [x] 1.4 Właściciel przegląda osobny PR fazy 1 i potwierdza zgodność importu historii oraz zakres uprawnień przed rozpoczęciem fazy 2. — 727668e

### Phase 2: Worker i widok portfela

#### Automated

- [x] 2.1 Rzeczywisty handler w lokalnym workerd przy nowej publikacji aktywuje zwalidowany zbiór, zapisuje wyceny i ukończenie, a SSR i API używają zatwierdzonej wersji. Przy niezmienionym CPI zapisuje udane sprawdzenie i wyceny na nową datę bez nowego rekordu CPI. — c5d3134
- [x] 2.2 Błąd GUS i przerwanie publikacji zachowują ostatni zatwierdzony zestaw i oznaczają awarię. Ponowienie, nakładające się próby, przejęcie wygasłej blokady, opóźniona publikacja oraz dodanie, edycja lub usunięcie zakupu w trakcie przebiegu nie publikują przestarzałego ani częściowego wyniku jako ukończonego. — c5d3134
- [x] 2.3 Test pełnej ścieżki potwierdza zmianę dnia w Warszawie przed cronem, brakujące CPI, nieaktualne źródło przy dzisiejszej dacie, wspólny wynik listy i podsumowania, poprawny add/edit, replay POST i izolację właścicieli. Przechodzą `npm run test:bonds:workerd`, `npm run test:purchases:local`, `npm run test:portfolio-ui` i `npm run verify:cloudflare`. — c5d3134

#### Manual

- [x] 2.4 W lokalnym widoku właściciel potwierdza, że potrafi odróżnić aktualną wycenę, awarię sprawdzenia CPI i brak odsetek dla części zakupów. — c5d3134

### Phase 3: Cron na preview i monitoring

#### Automated

- [x] 3.1 Izolowany przebieg preview pokazuje w rejestrze udane wywołanie przez cron, kontrolowaną awarię i udane ponowienie. Zatwierdzony zestaw CPI i wyceny z bazy są zgodne z GET, a odczyt konfiguracji po próbie potwierdza pusty harmonogram preview. [Wyniki próby](verification.md#przebieg-crona-21-listopada-2026)
- [x] 3.2 Pomiar workerd przy reprezentatywnej liczbie zakupów dokumentuje czas, CPU, pamięć i liczbę subrequestów w stosunku do limitów środowiska, z potwierdzeniem ograniczonej pracy przy ponowieniu.

#### Manual

- [ ] 3.3 Właściciel potwierdza odbiór alertu z niezależnego monitora po celowo pominiętym przebiegu preview oraz czytelny stan po powrocie zadania do działania.
- [ ] 3.4 Właściciel potwierdza zgodność odsetek na dziś w widoku preview i w wyniku przebiegu dla kontrolowanych zakupów oraz sprawdza informację widoczną podczas awarii.
  - Zgodność odsetek potwierdzona 21 listopada 2026. Właściciel odłożył sprawdzenie komunikatu podczas awarii na późniejszy termin.
