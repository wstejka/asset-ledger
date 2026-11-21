# Automatyczne wdrożenie na preview i ręczne wydanie produkcyjne

## Overview

Po aktualizacji `master` Cloudflare Workers Builds wdraża dany commit na stabilny adres preview chroniony przez Cloudflare Access. Właściciel odbiera tę wersję w przeglądarce i ręcznie wydaje dokładnie ten sam pełny SHA na produkcję. W każdym środowisku jeden krok migracji Supabase poprzedza oba wdrożenia.

## Current State Analysis

Cloudflare uruchamia osobne automatyczne buildy produkcyjne dla `asset-ledger` i `asset-ledger-jobs`. Osobne Workery preview mają odrębny projekt Supabase. Raport S-05 potwierdza ręczne wdrożenie aplikacji preview za Access, próbę crona i migracje preview przez `20261121153000`. Historię produkcyjnej bazy trzeba odczytać przy przełączeniu. [Szablon Builds](../../deployment/cloudflare-builds-config.template.json) · [Dowody S-05](../../archive/2026-11-21-automatically-current-portfolio/verification.md#preview)

### Key Discoveries

- Astro wybiera cel podczas budowania przez `CLOUDFLARE_ENV=preview`. Skrypt sprawdzający build zakłada dziś, że preview ma włączone Version URLs. [Procedura builda](../../../README.md#deployment) · [Asercje buildu](../../../scripts/check-worker-build.mjs)
- Wrangler rozpoznaje nazwę i tag Workera powiązanego z Builds. W drugim wywołaniu odziedziczona nazwa może skierować deploy na aplikację, a odziedziczony tag zatrzymać deploy Workera zadań. [Reguły nazwy Cloudflare](https://developers.cloudflare.com/workers/ci-cd/builds/troubleshoot/#workers-name-requirement)
- S-05 używa RPC `get_portfolio_cpi`. Trigger wymaga aktualnego `datasetVersion` dla zapisów użytkownika. Wersję sprzed S-05 wolno przywrócić dopiero po sprawdzeniu jej zgodności z aktywnym zestawem CPI i schematem. [Odczyt CPI](../../../src/lib/services/purchases.ts#L52) · [Trigger zapisu](../../../supabase/migrations/20261121153000_guard_valuation_freshness.sql#L94)

## Desired End State

- Aktualizacja `master` przez merge uruchamia jeden Workers Build podpięty do `asset-ledger-preview`. Bezpośredni push na `master` ma ten sam skutek, gdy repozytorium na niego pozwala. Odbiór odbywa się pod stałym adresem preview po zalogowaniu przez Access.
- Jeden przebieg publikuje `asset-ledger-jobs-preview` i `asset-ledger-preview` z tego samego SHA. Raport zapisuje identyfikator buildu, wersje obu Workerów, zestaw migracji i wynik kontroli dostępu.
- Ręczne wydanie wymaga zapisanego odbioru pełnego SHA. Aplikacja i zadania powstają z tego samego kodu źródłowego z konfiguracją produkcyjną. Gotowość publicznego adresu oraz stałego harmonogramu zadań ocenia S-06. [Roadmapa S-06](../../foundation/roadmap.md#s-06-korzystanie-z-uruchomionego-portfela-na-różnych-urządzeniach)

## Implementation Approach

Użyć jednego połączenia Workers Builds z repozytorium i jednego polecenia wdrożenia preview. Branch control oznacza `master` jako gałąź wdrażaną na podłączony Worker `asset-ledger-preview`. Buildy innych gałęzi pozostają wyłączone. Produkcja używa lokalnych Wrangler i Supabase CLI z przypiętego checkoutu, uruchamianych przez właściciela. [Branch control](https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/) · [Konfiguracja Builds](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)

## Phase 1: Przygotowanie ścieżki preview

### Overview

Przygotować polecenie wydania i zweryfikować cele oraz uprawnienia przed włączeniem automatu.

### Changes Required

#### 1. Jeden build i dwa jawne cele

**Pliki** `package.json`, nowy skrypt w `scripts/`, `wrangler.jsonc`, `scripts/check-worker-build.mjs`, `workers/jobs/wrangler.jsonc`, szablon Builds.

**Intent** Uruchomić istniejące kontrole i zbudować oba cele, zanim przebieg dotknie bazy. Udostępnić odbiór na stałym adresie aplikacji.

**Contract** Użyj Node z `.nvmrc`, `npm ci`, `verify:cloudflare`, właściwych testów zakupu i zadań oraz obu dry-runów Wranglera. Sprawdź `WORKERS_CI_BRANCH=master` i zgodność pełnego `WORKERS_CI_COMMIT_SHA` z checkoutem. Dla aplikacji użyj `CLOUDFLARE_ENV=preview`, sprawdź wygenerowany target i zachowaj jej sprawdzenie nazwy oraz tagu Builds. Deploy i odczyt Workera zadań wykonuj z jawnym configiem i `--env preview` w osobnym procesie, który usuwa odziedziczone `WRANGLER_CI_OVERRIDE_NAME` i `WRANGLER_CI_MATCH_TAG`. Przed deployem sprawdź konto, nazwę, ref Supabase i pusty harmonogram. Ustaw `preview_urls: false` w preview aplikacji i zaktualizuj asercję. Przed publikacją potwierdź politykę Access na stabilnym hoście aplikacji. [Cloudflare Access](https://developers.cloudflare.com/workers/configuration/cloudflare-access/)

#### 2. Poświadczenia z ograniczonym zakresem

**Intent** Oddzielić dostęp procesu builda od dostępu operatora produkcji.

**Contract** Przed podłączeniem `master` użyj kontrolowanego buildu z zaufanej gałęzi i polecenia weryfikacji uprawnień bez migracji. Natywne ustawienie Builds obsługuje dziś token użytkownika. Sprawdź, czy akceptuje token bez prawa zapisu do produkcji, wystarczający do powiązania buildu z Workerem. Faktyczne wywołania Wrangler mają używać odrębnych tokenów API ograniczonych do właściwych istniejących Workerów preview. Jeżeli potrzeba, przypisz je jako sekrety builda i jawnie przekaż właściwy `CLOUDFLARE_API_TOKEN` do każdego procesu potomnego. Zweryfikuj odczytem konfiguracji uprawnień, że również token wstrzykiwany przez Builds nie ma dostępu zapisu do produkcji. Jeśli Builds wymaga szerszego tokena, pozostaw automat wyłączony i przedstaw właścicielowi ograniczenie do rozstrzygnięcia. Podczas próby sprawdź też, czy runner może odczytać pełny SHA `master` z prywatnego repozytorium. W razie potrzeby użyj poświadczenia ograniczonego do odczytu tego repozytorium. Przekazuj połączenie DDL tylko do procesu obsługującego bazę preview i maskuj wartości poświadczeń w logach. Sekrety aplikacji i zadań pozostają bindingami runtime. [Token Builds](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/#api-token) · [Uprawnienia Wrangler](https://developers.cloudflare.com/workers/authorization/#use-granular-permissions-with-wrangler)

### Success Criteria

#### Automated Verification

- Testy, oba dry-runy i asercje potwierdzają poprawne cele preview oraz odrzucają błędny SHA, konto i zamienione nazwy Workerów.

#### Manual Verification

- Próba w Workers Builds potwierdza działanie obu wywołań Wrangler i brak prawa zapisu do produkcji dla wszystkich tokenów builda.

## Phase 2: Migracje i przełączenie automatu

### Overview

Ustalić stan obu baz, włączyć jeden przebieg preview i sprawdzić, jak zachowuje się przy błędzie oraz przy szybkich merge’ach.

### Changes Required

#### 1. Jedna bramka migracji na środowisko

**Pliki** skrypt wydania w `scripts/`, `supabase/migrations/`, `context/deployment/deploy-plan.md`.

**Intent** Publikować kod dopiero po przygotowaniu odpowiadającej mu bazy.

**Contract** W preview używaj przypiętej wersji Supabase CLI i dedykowanego połączenia PostgreSQL przez TLS. Dla runnera IPv4 użyj Supabase Session pooler i sprawdź projekt na podstawie hosta i nazwy użytkownika połączenia przed pierwszą komendą DB. W produkcji wykonaj tę samą procedurę z lokalnych poświadczeń i jawnie zweryfikowanego celu. Odczytaj `migration list`, porównaj historię z plikami z wydawanego SHA, wykonaj `db push --dry-run --skip-vault`, a zwykłym `db push --skip-vault` zastosuj tylko oczekujące, zrecenzowane migracje. Dla pustej kolejki pomiń zapis. Odrzuć obce wpisy, luki w historii i rozbieżności. Po migracji potwierdź kompletną historię, pusty dry-run i wymagane obiekty lub dane z migrowanego zakresu, np. RPC, granty, trigger i zestaw CPI dla S-05. Wersjonowany seed CPI z `supabase/migrations/` jest częścią tego wydania. Flagi automatycznej naprawy historii, dodatkowych seedów i ról pozostają poza zwykłą procedurą. [Migracje Supabase](https://supabase.com/docs/guides/deployment/database-migrations) · [Session pooler](https://supabase.com/docs/guides/database/connecting-to-postgres#shared-pooler-session-mode)

#### 2. Kolejność i odporność na przerwanie

**Intent** Jeden przebieg przeprowadza całą zmianę preview, od kontroli historii bazy po odczyt aktywnych wersji.

**Contract** Użyj trwałej blokady z identyfikatorem buildu w wydzielonym schemacie operacyjnym tylko w bazie preview. Załóż ją atomowo przed migracją i zwolnij po zakończeniu kroków modyfikujących. Blokada pozostaje po przerwanym runie. Operator zwalnia ją dopiero po potwierdzeniu, że build i jego operacje się zakończyły, oraz po odczycie historii migracji i wersji Workerów. Przebieg czekający na blokadę ma ograniczony czas oczekiwania. Pod blokadą sprawdza, czy SHA jest nadal aktualnym `master`, pobranym odczytowo z GitHub. Opóźniony build i jego retry pomijają wdrożenie, jeśli `master` już poszedł dalej. Ta sama blokada obejmuje ręczne operacje na preview. Po bramce DB wdrażaj kolejno jobs i app, oznacz oba pełnym SHA, odczytaj aktywne wersje oraz sprawdź publiczne odpowiedzi Access. Raport sukcesu powstaje po potwierdzeniu obu wersji. W razie przerwania późniejszy przebieg odczytuje stan faktyczny przed ponowieniem. [Limity Builds](https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/)

#### 3. Przełączenie na `master`

**Intent** Wyznaczyć jeden automatyczny cel i zachować drogę powrotu do poprzednich wersji.

**Contract** Zapisz obecne ustawienia Builds, aktywne wersje Workerów, tryb Access i historię obu baz. Przed pushem zmiany pipeline’u wstrzymaj oba automaty produkcyjne i odczytaj ich stan, następnie poczekaj na terminalny status wszystkich aktywnych lub zakolejkowanych buildów. Włącz jedno połączenie dla `asset-ledger-preview` i sprawdź pierwszy merge. Zachowaj wyłączone automaty produkcyjne podczas naprawy preview. Zaktualizuj szablon Builds, README oraz sekcje 5–8 runbooka, rozróżniając nową procedurę od dowodów historycznych. [Przećwiczona procedura wstrzymania](../../deployment/deploy-plan.md#coordinated-rollback-verified-paused-checkpoint-2026-11-18)

### Success Criteria

#### Automated Verification

- Błędny ref, rozbieżna historia albo nieudana migracja zatrzymują wydanie przed publikacją któregoś Workera.
- Dwa szybkie pushe, ponowienie starszego buildu i przerwanie po pierwszym deployu wykazują wyłączność zapisu, odzyskiwalność i zgodność końcowej pary z aktualnym SHA.
- Po merge aktywne wersje obu Workerów preview mają pełny SHA z buildu, a wersje produkcyjne są takie same jak przed merge’em.

#### Manual Verification

- Dashboard, API i callback bez sesji wymagają Access, adresy wersji są wyłączone, a właściciel przechodzi Google OAuth i sprawdza odczyt oraz zapis syntetycznego zakupu.

## Phase 3: Odbiór i ręczne wydanie produkcyjne

### Changes Required

#### 1. Wiążące potwierdzenie kandydata

**Intent** Powiązać decyzję właściciela z wersją rzeczywiście sprawdzoną na preview.

**Contract** Zapisz w powiązanym PR lub wpisie wydania pełny SHA, ID buildu, wersje app i jobs, zestaw migracji z tego SHA oraz wynik odbioru. Porównaj aktywną parę przed i po teście. Jeśli zmieniła się w trakcie, powtórz odbiór dla nowej pary. Kolejny automatyczny deploy preview po zapisaniu odbioru pozwala nadal wydać zatwierdzony SHA, jeśli jest zgodny ze stanem produkcji.

#### 2. Produkcyjna kolejność i powrót

**Intent** Operator może zatrzymać wydanie przed zmianą bazy i odzyskać działanie po częściowym wdrożeniu.

**Contract** W czystej kopii pobierz i przypnij zaakceptowany pełny SHA. Zweryfikuj, że należy do historii `origin/master`, odpowiada przyjętemu raportowi i nie cofa normalnego wydania względem bieżącej produkcji. Dla pierwszego wydania ustal bieżący SHA z historii Builds i właściwych wersji. Wykonaj produkcyjny build i oba dry-runy, odczytaj poprzednią parę wersji, sprawdź zgodność istniejącego kodu z migracją i potwierdź plan odzyskania. Właściciel sprawdza dry-run właściwej bazy i inicjuje zastosowanie migracji. Po odczycie ich wyniku wdraża jobs, potem aplikację, używając wersji z tego SHA i odrębnych poświadczeń. Potwierdza obie aktywne wersje, bindingi i stan routingu oraz cronów. Przy częściowym błędzie odczytuje stan, kończy to samo wydanie albo wraca do potwierdzonej pary zgodnej z bieżącą bazą. Cofanie schematu lub odzyskiwanie danych wymaga osobnej decyzji. [Rollback Workers](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)

### Success Criteria

#### Automated Verification

- Preflight odrzuca nieodebrane SHA, próbę zwykłego downgrade'u i rozbieżną historię produkcyjnej bazy, zanim pojawi się zapis.

#### Manual Verification

- Na zaakceptowanym SHA właściciel przechodzi procedurę produkcyjną co najmniej do dry-runów, weryfikuje plan migracji i wskazuje zgodną parę do powrotu. Pierwszy rzeczywisty deploy następuje z osobną decyzją o wydaniu.

## Testing Strategy

- Testuj walidację celu, SHA i historii oraz źródło konfiguracji obu Workerów. Użyj testowej bazy do prób z brakującą, zbędną i częściowo wykonaną migracją.
- W preview sprawdź rzeczywisty przebieg Builds, odrzucenie anonimowego ruchu, OAuth w przeglądarce i odczyt powiązanych wersji. Użyj istniejącego testu purchase/RLS na danych testowych przy odbiorze zmian DB.
- Obserwuj przełączenie na co najmniej jednym merge’u bez migracji i wydaniu z kontrolowaną migracją w bazie testowej. Przy odbiorze produkcji porównaj rzeczywiste wersje i harmonogram z runbookiem S-06.

## Performance Considerations

Kompilację i dry-runy wykonuj przed zajęciem blokady. Oczekiwanie na blokadę, migracja i deploy muszą mieć limity uwzględniające 20 minut na build. Jeśli planowana migracja może przekroczyć ten limit albo zerwać zgodność z aktywnym kodem, wykonaj ją według osobnej procedury wstrzymanej automatyzacji i wdrożenia etapowego. [Limity Builds](https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/)

## Migration Notes

Pipeline korzysta z istniejących katalogów i projektów. Schemat blokady należy do infrastruktury tylko na preview. Przy standardowej zmianie schematu stary i nowy kod muszą działać z bazą po migracji. Jeśli potrzeba usunąć kolumnę, zmienić kontrakt RPC lub przeprowadzić duży backfill, najpierw dodaj zgodny wariant, przełącz kod, a porządki wydaj jako osobny krok. Rollback kodu pozostawia zgodne migracje na miejscu.

## References

- [Plan wdrożenia i dowody wcześniejszych prób](../../deployment/deploy-plan.md)
- [Procedura ręcznego wydania S-01 i S-02](../../deployment/s01-s02-production-release.md)
- [Raport odbioru S-05](../../archive/2026-11-21-automatically-current-portfolio/verification.md)

## Progress

Po odbiorze kroku zaznacz go i dopisz SHA commita implementacji lub odnośnik do weryfikacji.

### Phase 1: Przygotowanie ścieżki preview

#### Automated

- [x] 1.1 Testy, oba dry-runy i asercje potwierdzają poprawne cele preview oraz odrzucają błędny SHA, konto i zamienione nazwy Workerów. — 118bcaa

#### Manual

- [ ] 1.2 Próba w Workers Builds potwierdza działanie obu wywołań Wrangler i brak prawa zapisu do produkcji dla wszystkich tokenów builda.

### Phase 2: Migracje i przełączenie automatu

#### Automated

- [x] 2.1 Błędny ref, rozbieżna historia albo nieudana migracja zatrzymują wydanie przed publikacją któregoś Workera. — 904c938
- [ ] 2.2 Dwa szybkie pushe, ponowienie starszego buildu i przerwanie po pierwszym deployu wykazują wyłączność zapisu, odzyskiwalność i zgodność końcowej pary z aktualnym SHA.
- [ ] 2.3 Po merge aktywne wersje obu Workerów preview mają pełny SHA z buildu, a wersje produkcyjne są takie same jak przed merge’em.

#### Manual

- [ ] 2.4 Dashboard, API i callback bez sesji wymagają Access, adresy wersji są wyłączone, a właściciel przechodzi Google OAuth i sprawdza odczyt oraz zapis syntetycznego zakupu.

### Phase 3: Odbiór i ręczne wydanie produkcyjne

#### Automated

- [x] 3.1 Preflight odrzuca nieodebrane SHA, próbę zwykłego downgrade'u i rozbieżną historię produkcyjnej bazy, zanim pojawi się zapis.

#### Manual

- [ ] 3.2 Na zaakceptowanym SHA właściciel przechodzi procedurę produkcyjną co najmniej do dry-runów, weryfikuje plan migracji i wskazuje zgodną parę do powrotu. Pierwszy rzeczywisty deploy następuje z osobną decyzją o wydaniu.
