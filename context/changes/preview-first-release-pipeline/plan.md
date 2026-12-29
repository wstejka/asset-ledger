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

## Weryfikacja z 22 listopada 2026

- `git ls-remote` potwierdził `master` na `9d5a53c` i `feat/preview-first-release-pipeline` na `339b5f1`. GitHub nie zwrócił gałęzi `feature/current-bond-catalog`. W lokalnym worktree S-07 kod kończy się na `af6604e`, a kryteria hostowane 4.1–4.3 są otwarte. Przełączenie czeka na merge S-07 i zapisane sprzątanie próby katalogu.
- Na kodzie `339b5f1` przeszły `npm run test:preview-release` (13 testów) i `npm run test:production-release` (6 testów). Testy szybkich pushy, retry i przerwania używają atrap i stanowią dowód lokalny.
- W osobistym Chrome Worker `asset-ledger-preview` wyświetlił przycisk `Connect`, a lista w kreatorze pokazała `Create new token` i `AssetLedger Builds User`. Utworzony wcześniej token `AssetLedger Builds probe read-only` nie pojawił się na liście. Kreator nie pokazał pola importu. Ustawienia połączenia pozostały niezapisane.
- Udokumentowana ścieżka rejestracji to `POST /accounts/{account_id}/builds/tokens`. Wymaga osobnego tokena użytkownika z `Workers CI Write` (`Workers Builds Configuration: Edit` w panelu). Żądanie przekazuje nazwę, identyfikator i wartość tokena odczytowego, a odpowiedź zwraca `build_token_uuid`. Właściciel zatwierdził użycie API. Rejestracja ma użyć lokalnego promptu bez echa, który wysyła wartości wyłącznie do Cloudflare i wypisuje UUID. Przyjęcie tokena odczytowego przez usługę oraz wynik hostowanego buildu pozostają do sprawdzenia. [Rejestracja tokena](https://developers.cloudflare.com/api/resources/workers_builds/subresources/tokens/methods/create/) · [Uprawnienia API Builds](https://developers.cloudflare.com/workers/ci-cd/builds/api-reference/#create-an-api-token)
- Po potwierdzeniu właściciela Cloudflare potwierdził utworzenie tymczasowego tokena użytkownika `AssetLedger Builds registration temporary`. W podsumowaniu widniało wyłącznie `Workers Builds Configuration: Edit` na koncie AssetLedger, z terminem wygaśnięcia 22 listopada 2026 o 14:15 czasu warszawskiego. Rejestracja tokena odczytowego i próba Workers Builds pozostają otwarte.
- Odczyt stanu przed próbą wskazał aktywne wersje `452262c0-1fb4-493b-a5fe-3f4acb914173` dla aplikacji preview i `9944dd9b-8175-4152-acc3-ccfe819ab652` dla zadań preview. `checkPreviewAccess` potwierdził anonimowe przekierowania do Cloudflare Access dla `/dashboard`, `/api/purchases` i `/auth/callback`. To punkt odniesienia sprzed próby.
- Po synchronizacji z `master` (`1d1d213`, zawiera merge i archiwizację S-07) gałąź próby wskazuje `8bdd867`. API Cloudflare zarejestrowało token odczytowy `AssetLedger Builds probe read-only` i zwróciło UUID `e9b65295-6b9b-4e87-bd15-675ffcc93a57`. Sekrety przeszły przez jednorazowy formularz lokalny do oficjalnego API. Kryterium 1.2 nadal wymaga hostowanego buildu oraz odrębnych tokenów ograniczonych do aplikacji i zadań preview.
- Utworzono dwa tokeny z rolą `Individual Workers Editor`, po jednym na Worker preview. Każdy odczytał listę wdrożeń własnego Workera, a dla drugiego Workera preview i obu Workerów produkcyjnych API zwróciło HTTP 403. Weryfikacja korzystała z odczytów i zakresów pokazanych w podsumowaniu Cloudflare.
- Próbne połączenie wskazuje wyłącznie `feat/preview-first-release-pipeline`, używa odczytowego tokena Builds i polecenia wdrożenia `true`. Ręczny build `a7fb8982-0904-4430-8c41-0e44269b0296` dla `8bdd867` zatrzymał się na teście nadzorcy procesów przed wywołaniami Wrangler. Test oczekiwał `ESRCH`, choć Linux może zachować wpis po zakończeniu procesu. `5bea278` sprawdza, czy proces przestał wykonywać kod, i przeszedł 20 testów lokalnych. Push uruchomił build `808bf6ce-5cbd-4f48-9598-62a1310ba9b6`. Po zakolejkowaniu automat ponownie wstrzymano i odczytano zapisane ustawienie.
- Drugi build zakończył się sukcesem. Log potwierdza dwa dry-runy, odczyty wdrożeń przez odrębne tokeny Wrangler, anonimowe odpowiedzi Access oraz odczyt prywatnego `master` (`1d1d213`) bez dodatkowego tokena GitHub. Komenda wdrożenia `true` nie publikowała wersji. [Log Workers Builds](https://dash.cloudflare.com/936a9645b96bf09e856bc35ab042e058/workers/services/view/asset-ledger-preview/production/builds/808bf6ce-5cbd-4f48-9598-62a1310ba9b6)
- Odczyt bazy preview potwierdził, że nadal istnieją syntetyczna emisja `ROS0822` i powiązany zakup z próby S-07. Migracja przeglądowa `20261122130500` pozostaje do zastosowania przez bramkę wydania.
- Po udanej próbie odczyt Wrangler potwierdził aktywną parę z odbioru S-07, `7587d614-3391-48b4-b0a3-8a1bdbcddc85` dla aplikacji i `9944dd9b-8175-4152-acc3-ccfe819ab652` dla zadań. Schemat blokady utworzono tym samym repozytoryjnym SQL bezpośrednio przez Supabase CLI z jawnym refem preview. Odczyt potwierdził RLS i zero blokad. Dostęp procesu wydania przez Session pooler pozostaje otwarty.
- Po zgodzie właściciela w projekcie preview `uuzarnpwhugwbqymxxoz` pod blokadą wydania usunięto wyłącznie syntetyczną emisję `ROS0822` i zakup `46f244a0-bce8-421e-af42-5b9955450605`. Transakcja porównała odciski tabel historii przed i po usunięciu. Osobny odczyt potwierdził brak obu rekordów, zachowane trzy przebiegi importu, pięć wyników importu i trzy przebiegi wyceny, w tym wpisy próby. Po tym odczycie zwolniono blokadę sprzątania.
- Wstrzymano oba produkcyjne połączenia Builds na `master` i odczytano zapisane przełączniki. Po wstrzymaniu panel nie pokazał buildów aktywnych ani zakolejkowanych. Aktywne wersje produkcyjne to `a4a094ab-8fb2-42d0-9e86-036a2ff2e4e1` dla aplikacji i `dc1bfd32-ab14-4d81-b407-8355de777085` dla zadań. Historia produkcji ma siedem migracji do `20261121153000`, a preview jedenaście do `20261121180003` i pustą blokadę. Zmieniono gałąź wstrzymanego połączenia preview na `master`. Komendy wydania i sekret bazy czekają na zapis.
- Po zgodzie właściciela panel Cloudflare potwierdził zapis obu komend wydania na `master` oraz trzech zaszyfrowanych sekretów, po jednym dla bazy preview i obu Workerów preview. Połączenie nadal było wstrzymane i używało tokena Builds `AssetLedger Builds probe read-only`. Przed przełączeniem anonimowe żądania do dashboardu, API zakupów i callbacku przekierowano do Cloudflare Access. Panel potwierdził wyłączone adresy wersji obu Workerów oraz wyłączony adres `workers.dev` Workera zadań. Połączenie bazy z runnera i odczyt po wdrożeniu wymagają pierwszego buildu z `master`.
- Panel potwierdził włączenie automatu dla `master` na `asset-ledger-preview` i wyłączenie buildów z pozostałych gałęzi. Merge PR #14 utworzył `524272dbfb5d7a682f1f6e22b5c24edc2fd050e7` z drzewem identycznym jak w próbie `5bea278`. Merge uruchomił build `7a6fdfae-ef1e-4638-8310-feb8eba64f98`. Odczyt po merge’u pokazał te same dwie wersje produkcyjne i tę samą historię migracji produkcyjnych co przed merge’em. [PR #14](https://github.com/wstejka/asset-ledger/pull/14) · [Workers Builds](https://dash.cloudflare.com/936a9645b96bf09e856bc35ab042e058/workers/services/view/asset-ledger-preview/production/builds/7a6fdfae-ef1e-4638-8310-feb8eba64f98)
- Build `7a6fdfae` przeszedł oba dry-runy, ale po zapisie blokady zatrzymał się na odczycie odpowiedzi Supabase CLI. Odczyt potwierdził poprzednie wersje obu Workerów preview i historię migracji kończącą się na `20261121180003`. Wstrzymano automat, potwierdzono zakończenie wszystkich buildów preview, zwolniono wyłącznie blokadę tego buildu i osobnym zapytaniem potwierdzono pustą tabelę blokad.
- Na lokalnym Postgresie CLI `2.122.0` zwrócił obiekt z `rows` dla `--agent yes` i tablicę dla `--agent no`. Poprawka jawnie wybiera `--agent no` dla zapytań SQL i oczekuje tablicy, a 19 testów wydania preview i produkcji przeszło. Automat preview wznowiono przed merge’em PR #15, który uruchomił `3417fad6-d015-458c-b5a8-0d5b107ad008` dla `86219f83d6245875bb5302b37ede5ec925251923`. [PR #15](https://github.com/wstejka/asset-ledger/pull/15) · [Ponowny build](https://dash.cloudflare.com/936a9645b96bf09e856bc35ab042e058/workers/services/view/asset-ledger-preview/production/builds/3417fad6-d015-458c-b5a8-0d5b107ad008)
- Build zakończył się sukcesem i wypisał `PREVIEW_RELEASE_RECEIPT`. Odczyt Wrangler potwierdził 100% ruchu na wersjach `51f8f713-c8c6-4eb1-a6ee-944fc094c42a` dla aplikacji i `08fb40cc-04b1-40cd-b361-019c3ae66a29` dla zadań. Obie mają pełny tag `86219f83d6245875bb5302b37ede5ec925251923` i adnotację wskazującą build `3417fad6-d015-458c-b5a8-0d5b107ad008`. Odczyt bazy preview potwierdził migrację `20261122130500` i pustą tabelę blokad. Dashboard, API zakupów i callback nadal przekierowują anonimowe żądania do Access. Obie wersje produkcyjne zgadzają się z odczytem sprzed przełączenia, a produkcyjna baza ma siedem migracji do `20261121153000`. Ta para preview stanowi punkt odniesienia przed odbiorem właściciela.

## Wycena preview 28 grudnia 2026

Pierwsza próba zakończyła się błędem `invalid_source`. GUS opublikował tabelę z końcówką `_2.csv`. Po dopuszczeniu liczbowego sufiksu i porównaniu publikacji z tabelą GUS ręczne uruchomienie lokalnego kodu przez RPC w roli `asset_ledger_portfolio_job` zakończyło się powodzeniem. Supabase preview zapisał przebieg `1b3a17ce-7fb5-473b-ba56-e5f8083ef51c` z wynikiem `completed`, sprawdzenie źródła o 11:54:48 UTC z wynikiem `new_publication`, indeks 103,1 za listopad i trzy dostępne wyceny na 28 grudnia. Ten przebieg potwierdza ręczną wycenę. Automatyczne wykonanie przez Cloudflare wymaga osobnego potwierdzenia.

Cloudflare potwierdził 28 grudnia aktywną wersję `32e6d50c-c841-4223-bbc1-4d35fa462fae` (100%) na `asset-ledger-jobs-preview`, `JOBS_ENABLED=true`, harmonogram `0 2 * * *` oraz wyłączone workers.dev i adresy wersji. Token roli wycen przeszedł odczyt `get_portfolio_cpi` w projekcie preview i wygasa 27 stycznia 2027 o 12:05:50 UTC. Wymaga odnowienia. Pierwszy oczekiwany automatyczny przebieg przypada 29 grudnia o 02:00 UTC. Wdrożenie ręczne dotyczyło tylko Workera wycen preview. Przed kolejnym buildem trzeba uwzględnić zmienione reguły weryfikacji harmonogramu w repozytorium.

Po merge [PR #16](https://github.com/wstejka/asset-ledger/pull/16) do `master` na `5cd095a` [build preview 59531057](https://dash.cloudflare.com/936a9645b96bf09e856bc35ab042e058/workers/services/view/asset-ledger-preview/production/builds/59531057-c387-41f1-86b1-385e040f9051) zakończył się błędem. W czystym checkoutcie tego SHA lokalne `npm ci` i `npm run build:preview-release` z oboma dry-runami przeszły. Po błędzie blokada była pusta. Aplikacja preview nadal obsługiwała `86219f8`, a Worker wycen zachował wersję `32e6d50c`, sekret roli, `JOBS_ENABLED=true` i `0 2 * * *`. Wersje produkcyjne pozostały bez zmian. W tej próbie nie doszło do wdrożenia.

Log Cloudflare potwierdził nieważny token Builds przed klonowaniem. Po rejestracji tokena z prawem Workers Scripts Read [próba 611e0562](https://dash.cloudflare.com/936a9645b96bf09e856bc35ab042e058/workers/services/view/asset-ledger-preview/production/builds/611e0562-2da6-4907-90ee-c14ce0c63d8c) przeszła kompilację i zatrzymała się na `Wrangler jobs deployments status`. Usunięto tymczasowy token rejestracji. W ustawieniach buildu wymieniono oba sekrety Wrangler. Każdy token ma rolę Individual Workers Editor dla jednego Workera preview. Token odczytowy i oba tokeny wdrożeniowe mają ważność 90 dni do 28 marca 2027. Token wycen Supabase ma osobny termin odnowienia 27 stycznia 2027.

[Build 92174f42](https://dash.cloudflare.com/936a9645b96bf09e856bc35ab042e058/workers/services/view/asset-ledger-preview/production/builds/92174f42-5917-4e28-ad9e-57959687426c) zakończył się wynikiem `success`. API Cloudflare potwierdziło ten sam identyfikator buildu i SHA `5cd095a81308405825a1f27ec3354c42ee789d66` dla 100% ruchu aplikacji preview (`24553f6e-eb18-49c2-b80a-9e0d3ecb950e`) i zadań preview (`855572c0-6a13-48b4-bdf9-e0e911f2cb6e`). Po wdrożeniu zachowano `JOBS_ENABLED=true`, sekret `SUPABASE_JOB_JWT`, jedyny cron `0 2 * * *` oraz wyłączone workers.dev i adresy wersji Workera zadań. Blokada preview była pusta. Produkcyjne wersje aplikacji `a4a094ab` i zadań `dc1bfd32` pozostały bez zmian. Potwierdzono konfigurację harmonogramu. Pierwsze automatyczne przeliczenie wymaga osobnego odczytu historii.

## Progress

Po odbiorze kroku zaznacz go i dopisz SHA commita implementacji lub odnośnik do weryfikacji.

### Phase 1: Przygotowanie ścieżki preview

#### Automated

- [x] 1.1 Testy, oba dry-runy i asercje potwierdzają poprawne cele preview oraz odrzucają błędny SHA, konto i zamienione nazwy Workerów. — 118bcaa

#### Manual

- [x] 1.2 Próba w Workers Builds potwierdza działanie obu wywołań Wrangler i brak prawa zapisu do produkcji dla wszystkich tokenów builda. — 5bea278, build `808bf6ce-5cbd-4f48-9598-62a1310ba9b6`

### Phase 2: Migracje i przełączenie automatu

#### Automated

- [x] 2.1 Błędny ref, rozbieżna historia albo nieudana migracja zatrzymują wydanie przed publikacją któregoś Workera. — 904c938
- [ ] 2.2 Dwa szybkie pushe, ponowienie starszego buildu i przerwanie po pierwszym deployu wykazują wyłączność zapisu, odzyskiwalność i zgodność końcowej pary z aktualnym SHA.
- [x] 2.3 Po merge aktywne wersje obu Workerów preview mają pełny SHA z buildu, a wersje produkcyjne są takie same jak przed merge’em. — `86219f8`, build `3417fad6-d015-458c-b5a8-0d5b107ad008`, odczyty Wrangler po zakończeniu

#### Manual

- [x] 2.4 Dashboard, API i callback bez sesji wymagają Access, adresy wersji są wyłączone, a właściciel przechodzi Google OAuth i sprawdza odczyt oraz zapis syntetycznego zakupu. — `86219f83d6245875bb5302b37ede5ec925251923`, build `3417fad6-d015-458c-b5a8-0d5b107ad008`

22 listopada 2026 właściciel potwierdził logowanie przez Google, odczyt listy zakupów, zapis zakupu testowego i jego widoczność po odświeżeniu. Kontrole wydania potwierdziły przekierowania do Cloudflare Access i wyłączone adresy wersji obu Workerów. Przed testem i po potwierdzeniu odbioru Wrangler pokazał tę samą aktywną parę preview przy 100% ruchu: aplikacja `51f8f713-c8c6-4eb1-a6ee-944fc094c42a` i zadania `08fb40cc-04b1-40cd-b361-019c3ae66a29`. [Workers Builds](https://dash.cloudflare.com/936a9645b96bf09e856bc35ab042e058/workers/services/view/asset-ledger-preview/production/builds/3417fad6-d015-458c-b5a8-0d5b107ad008)

### Phase 3: Odbiór i ręczne wydanie produkcyjne

#### Automated

- [x] 3.1 Preflight odrzuca nieodebrane SHA, próbę zwykłego downgrade'u i rozbieżną historię produkcyjnej bazy, zanim pojawi się zapis. — 339b5f1

#### Manual

- [ ] 3.2 Na zaakceptowanym SHA właściciel przechodzi procedurę produkcyjną co najmniej do dry-runów, weryfikuje plan migracji i wskazuje zgodną parę do powrotu. Pierwszy rzeczywisty deploy następuje z osobną decyzją o wydaniu.

#### Produkcyjne dry-runy i para do rollbacku, 22 listopada 2026

- Czysty checkout `86219f83d6245875bb5302b37ede5ec925251923` zgadzał się ze zdalnym `master`. Na Node `26.13.0` przeszły build Astro, kontrola celu produkcyjnego i dwa dry-runy Wrangler `4.156.0`: `asset-ledger-jobs` bez aktywnego harmonogramu oraz `asset-ledger` z wygenerowanym plikiem konfiguracji produkcyjnej. Oba cele wskazywały projekt `kiruoobulahahucgdkgy`.
- Odczyt produkcyjnego Supabase potwierdził siedem zastosowanych migracji, od `20261117190000` do `20261121153000`, zgodnych z początkiem historii checkoutu. `supabase db push --dry-run --skip-vault` zwrócił dokładnie pięć kolejnych plików, bez osobnych plików seedów ani ról.
  1. `20261121180000_create_bond_catalog.sql`
  2. `20261121180001_seed_bond_catalog.sql`
  3. `20261121180002_bond_catalog_import_runs.sql`
  4. `20261121180003_check_purchase_catalog_membership.sql`
  5. `20261122130500_preserve_catalog_coverage_findings.sql`
- Para do rollbacku obsługuje obecnie 100% ruchu. Logi obu udanych buildów zawierają dokładne identyfikatory aktywnych wersji i wspólny pełny SHA `1d1d2134e69a352a70ec54c680694d775774eee3`, który jest przodkiem `86219f8`.
  - Aplikacja `a4a094ab-8fb2-42d0-9e86-036a2ff2e4e1`, build `9082e5c6-490d-4c04-8b2c-234d5b8dfc40`. [Log aplikacji](https://dash.cloudflare.com/936a9645b96bf09e856bc35ab042e058/workers/services/view/asset-ledger/production/builds/9082e5c6-490d-4c04-8b2c-234d5b8dfc40)
  - Zadania `dc1bfd32-ab14-4d81-b407-8355de777085`, build `b16ecf56-cdbc-4f48-94c8-dbd15bdfc22a`. [Log zadań](https://dash.cloudflare.com/936a9645b96bf09e856bc35ab042e058/workers/services/view/asset-ledger-jobs/production/builds/b16ecf56-cdbc-4f48-94c8-dbd15bdfc22a)
- Porównanie obu SHA wykazało identyczny kod aplikacji i Workerów, historię migracji oraz plik blokady zależności. Zmiana w konfiguracji Wrangler dotyczy wyłącznie adresów wersji preview. To potwierdza zgodność kodu pary z katalogiem po migracjach, sprawdzonym na preview, bez wykonywania rollbacku na produkcji.
- Powyższe kontrole odczytowe wykonano osobno. Pełne `release:production` nadal wymaga odnośnika do komentarza właściciela w PR w formacie z instrukcji oraz lokalnych poświadczeń do skryptu. Produkcyjnych migracji i wdrożeń nie uruchamiano.

#### Ponowna weryfikacja punktów 2.2 i 3.2

- GitHub potwierdził `86219f83d6245875bb5302b37ede5ec925251923` na zdalnym `master`. W czystym checkoutcie przeszło 13 testów wydania preview i 6 testów wydania produkcyjnego, build Astro, kontrola celu produkcyjnego i oba dry-runy Wrangler.
- **2.2** Testy lokalne odtworzyły współbieżne wydania, pominięcie starego SHA i wznowienie po częściowym wdrożeniu. Supabase zwrócił dla preview status `INACTIVE`, a odczyt blokady zakończył się błędem 544. Sesja Wrangler wygasła. Próba hostowana nadal wymaga dwóch pushy, retry starszego buildu, kontrolowanego przerwania po publikacji zadań i weryfikacji odzyskanej pary.
- **3.2** Przygotowano lokalnie projekt komentarza odbioru dla PR #15 i plik z wcześniej zweryfikowaną parą do rollbacku. PR #14 i #15 nie zawierały komentarza odbioru. Supabase wskazał `INACTIVE` również dla produkcji, a ponowiony dry-run bazy zatrzymał się na braku IPv6. Pięć migracji powyżej pochodzi z poprzedniej próby. Do pełnego preflightu potrzebne są komentarz właściciela, dostęp przez produkcyjny Session pooler i lokalne poświadczenia Cloudflare.

Po wznowieniu oba projekty Supabase osiągnęły `ACTIVE_HEALTHY`. Baza preview potwierdziła migrację `20261122130500` i zero blokad. Kontrola Access przeszła dla dashboardu, API i callbacku. Wrangler potwierdził dotychczasowe wersje wszystkich czterech Workerów. Ponowiony dry-run produkcyjnej bazy z checkoutu `86219f8` wskazał te same pięć migracji. Sesja OAuth Wrangler umożliwiła odczyt Workerów, ale odczyt obu produkcyjnych konfiguracji Builds zwrócił HTTP 403 (kod 10000). PR #15 nadal nie miał komentarza odbioru.
