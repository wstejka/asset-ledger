<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: S-05. Automatycznie aktualny stan portfela

- **Plan**: [plan.md](../plan.md)
- **Scope**: Phase 2 of 3
- **Reviewed phases**: 2
- **Date**: 2026-11-21
- **Verdict**: APPROVED
- **Findings**: 4 warnings resolved, 1 observation open
- **Revision**: lokalne commity `c5d3134` oraz `dc9cb0b` względem `c23aade`

## Verdicts

- **Plan Adherence** — PASS. Testy obejmują zmianę składu zakupów podczas przebiegu, przeterminowaną datę i wersję CPI zmienioną między odczytem a zapisem.
- **Scope Discipline** — PASS. Faza obejmuje lokalny Worker, publikację SQL i widok portfela. Próba crona, połączenie Workera z rzeczywistym GUS i alerty należą do fazy 3.
- **Safety & Quality** — PASS. Publikacja wymaga bieżącej daty warszawskiej, a zapis właściciela aktywnej wersji CPI. Worker wybiera najnowszy miesiąc w indeksie i ponawia przejściowy błąd strumienia.
- **Architecture** — PASS. Publikacja CPI, zapis wycen i ukończenie przebiegu korzystają z jednej transakcji i wydzielonej roli Workera.
- **Pattern Consistency** — PASS. Wyliczanie korzysta ze wspólnego silnika i resolvera, a zapis zakupów zachowuje kontrolę rewizji i semantykę replay.
- **Success Criteria** — PASS. Testy fazy i regresje F1–F4 przeszły. Odbiór ręczny 2.4 potwierdził właściciel.

## Findings

### F1 — Opóźniony przebieg cofa datę zapisanej wyceny

- **Severity**: WARNING (P2)
- **Impact**: MEDIUM — poprawka wymaga reguły obsługi opóźnionych wywołań i ponowień.
- **Dimension**: Plan Adherence
- **Location**: [20261121150000_publish_daily_valuations.sql:65](../../../../supabase/migrations/20261121150000_publish_daily_valuations.sql#L65)
- **Detail**: Worker używa warszawskiej daty nominalnego wywołania. Jeżeli opóźniony przebieg pobierze zakup już po dzisiejszym zapisie właściciela, zobaczy aktualną rewizję. SQL blokuje publikację wyłącznie wtedy, gdy istnieje nowszy ukończony przebieg Workera. Odtworzono zapis wyceny z 20 listopada w miejsce wyceny z 21 listopada przez właściwe RPC w izolowanym Supabase. Zakup dokonany 21 listopada może dodatkowo zostać uznany za nieprawidłowy z perspektywy wyceny 20 listopada, a jego snapshot wyczyszczony. [Data Workera](../../../../workers/jobs/index.ts#L144), [zapis SQL](../../../../supabase/migrations/20261121150000_publish_daily_valuations.sql#L91)
- **Fix**: Ustal aktualność nominalnej daty z zaufanego zegara w Warszawie przed publikacją. Zapisz przeterminowaną próbę w rejestrze, a ponowienie wyceń dla bieżącego dnia. Dodaj odtworzony przypadek do testu integracyjnego.
  - Strength: Chroni nowsze wyceny także wtedy, gdy zapis właściciela poprzedza odczyt Workera.
  - Tradeoff: Procedura wznowienia musi uwzględnić zmianę daty.
  - Confidence: HIGH. Potwierdzono cofnięcie daty przez RPC.
  - Blind spot: Procedura ponowienia po zmianie dnia będzie ćwiczona na preview w fazie 3.
- **Decision**: FIXED. Worker kończy opóźnioną próbę jako konflikt publikacji przed pobraniem GUS. SQL sprawdza bieżącą datę w Warszawie według zegara bazy przed zapisem i ponownie przed ukończeniem. Integracja potwierdza, że zgodna rewizja zakupu nie pozwala nadpisać dzisiejszej wyceny starszym przebiegiem.

### F2 — Zapis zakupu może przywrócić starszą wersję CPI po publikacji

- **Severity**: WARNING (P2)
- **Impact**: MEDIUM — zmiana dotyczy kontraktów RPC i semantyki ponowień.
- **Dimension**: Safety & Quality
- **Location**: [purchase-api.ts:126](../../../../src/lib/purchase-api.ts#L126)
- **Detail**: POST i PATCH odczytują aktywny zbiór CPI przed oddzielnym wywołaniem RPC. W międzyczasie Worker może opublikować nową wersję i wyceny, zachowując rewizje danych wejściowych. RPC edycji zaakceptuje zgodną rewizję i zapisze snapshot przygotowany na starym CPI. Odtworzono tę kolejność przez RPC w izolowanym Supabase. POST ma analogiczną lukę na ścieżce tworzenia. GET i SSR przeliczają z zatwierdzonego zbioru, więc odczyt ekranu może ukryć rozbieżność utrwalonej wyceny. [POST](../../../../src/lib/purchase-api.ts#L100), [edycja SQL](../../../../supabase/migrations/20261120190000_edit_purchase_with_valuation.sql#L242), [zapis Workera](../../../../supabase/migrations/20261121150000_publish_daily_valuations.sql#L91)
- **Fix**: Sprawdź wersję aktywnego CPI przy nowym zapisie w transakcji zsynchronizowanej z publikacją Workera. Przy konflikcie przeładuj dane i przelicz przed ograniczonym ponowieniem. Zachowaj oryginalny rezultat replay POST.
  - Strength: Uniemożliwia zapisanie wyceny z poprzedniej wersji po ukończeniu zadania.
  - Tradeoff: Wymaga wspólnej kolejności blokad i odróżnienia nowego zapisu od replay.
  - Confidence: HIGH. Odtworzono regresję snapshotu dla PATCH.
  - Blind spot: Dokładna kolejność pozyskania blokad wymaga testu obu ścieżek zapisu.
- **Decision**: FIXED. Trigger sprawdza aktywną wersję CPI przy zapisie snapshotu właściciela. Używa blokady tabeli utrzymywanej przez INSERT lub UPDATE, która wyklucza się z publikacją Workera. POST i PATCH raz przeładowują CPI i przeliczają wycenę po odrzuceniu zapisu. Oryginalny rezultat replay POST pozostaje dostępny.

### F3 — Kolejność linków może ukryć nową publikację GUS

- **Severity**: WARNING (P2)
- **Impact**: LOW — zmiana w wyborze publikacji i danych testowych.
- **Dimension**: Safety & Quality
- **Location**: [gus.ts:114](../../../../workers/jobs/gus.ts#L114)
- **Detail**: Parser zachowuje kolejność odnośników w HTML, a Worker pobiera tylko pierwszy pasujący artykuł. Test z linkami w kolejności październik, listopad i zatwierdzonym CPI za październik zwrócił `unchanged` bez pobrania listopada. Potwierdza to zależność od kolejności HTML. Próba użyła lokalnej atrapy GUS. [Odkrywanie linków](../../../../scripts/inflation-source.mjs#L71), [sprawdzenie nowej publikacji](../../../../workers/jobs/gus.ts#L138)
- **Fix**: Wybierz najwyższy poprawny miesiąc ze wszystkich regularnych publikacji w indeksie, odrzuć niejednoznaczne linki dla wybranego miesiąca i dodaj fixture ze starszym artykułem na początku.
- **Decision**: FIXED. Worker wybiera maksymalny miesiąc ze wszystkich poprawnych linków. Dwa różne linki do najnowszego miesiąca kończą sprawdzenie błędem. Atrapa workerd umieszcza starszy link na początku.

### F4 — Zerwany odczyt body GUS omija ponowienie

- **Severity**: WARNING (P2)
- **Impact**: LOW — zmiana ogranicza się do transportu GUS i danych testowych.
- **Dimension**: Safety & Quality
- **Location**: [gus.ts:77](../../../../workers/jobs/gus.ts#L77)
- **Detail**: Ochrona transportu obejmuje `fetch` do momentu otrzymania nagłówków. Zerwanie strumienia lub timeout podczas `reader.read()` wychodzi z funkcji od razu. W lokalnej próbie wykonano jedno żądanie, a wyjątek ominął `GusUnavailable`, przez co Worker oznaczy go jako `invalid_source`. Dla HTTP 429 i 5xx opóźnienie jest dodatkowo ograniczone do dwóch sekund także wtedy, gdy GUS poda dłuższy `Retry-After`. Oba zachowania odbiegają od zapisanej polityki ponowień. [Klasyfikacja błędu](../../../../workers/jobs/index.ts#L183), [reguła transportu](../../../deployment/deploy-plan.md#L281)
- **Fix**: Ponawiaj przejściowe błędy odczytu strumienia w ramach budżetu transportu. Zachowaj natychmiastową odmowę dla nieprawidłowego formatu i limitu rozmiaru. Gdy `Retry-After` przekracza budżet, zakończ próbę bez wysyłania żądania przed wskazanym czasem. Dodaj scenariusz zerwanego odczytu zakończony udanym ponowieniem.
- **Decision**: FIXED. Błąd odczytu treści ma tę samą ograniczoną obsługę ponowienia co błąd przed nagłówkami. Po wyczerpaniu prób Worker klasyfikuje go jako niedostępność źródła. Przy Retry-After przekraczającym budżet Worker kończy próbę bez ponownego żądania.

### F5 — Status na otwartej karcie może pozostać nieaktualny

- **Severity**: OBSERVATION (P3)
- **Impact**: LOW — poprawka ogranicza się do odświeżania widoku w oczekiwaniu na wynik.
- **Dimension**: Success Criteria
- **Location**: [usePortfolio.ts:36](../../../../src/components/hooks/usePortfolio.ts#L36)
- **Detail**: Interwał sprawdza wyłącznie zmianę dnia i przekroczenie 04:30 UTC. Jeżeli po tym progu karta pobierze stan oczekujący lub awarię, może nadal pokazywać ten stan po ukończeniu Workera, aż do odzyskania fokusu, zmiany widoczności lub kolejnej granicy czasu. Ręczny odbiór 2.4 potwierdza rozróżnienie stanów.
- **Fix**: Odświeżaj z ograniczoną częstotliwością widoczną kartę, dopóki bieżący przebieg oczekuje na ukończenie lub ostatnia próba jest nieudana.
- **Decision**: PENDING

## Verification

- `npm run test:portfolio-jobs:local` — PASS w osobnym Supabase i lokalnym workerd. Zweryfikowano blokadę wygasłej próby, konflikty edycji, dodania i usunięcia po odczycie, nową publikację, przeliczenie bez nowego CPI, trwały HTTP 503, SSR, GET, POST, PATCH, replay i izolację właścicieli.
- Próba awarii SQL po imporcie CPI — PASS. Wymuszony błąd aktualizacji zakupu wycofał import publikacji, a zapisany snapshot i stan próby pozostały sprzed wywołania RPC. Próbę oraz oba odtworzenia F1–F2 wykonano w wycofywanych transakcjach w jednorazowym Supabase.
- `npm run test:bonds:workerd` — PASS, 36 wycen i 12 dat warszawskich.
- `npm run test:purchases:local` — PASS, scenariusze baseline, amounts i missing-cpi.
- `npm run test:portfolio-ui` — PASS, 28 testów. `npm run verify:cloudflare` — PASS, build, lint, Astro check, testy konfiguracji i logowania.
- Dodatkowo przeszły `test:reference-data`, `test:purchases:unit`, `test:bonds` i `git diff --check c23aade..dc9cb0b`.
- Punkt 2.4 został przyjęty przez właściciela po sprawdzeniu trzech stanów dashboardu. [Odbiór](../plan.md#L230-L232)

## Weryfikacja po poprawkach

- `npm run test:portfolio-jobs:local` przeszło dwukrotnie na jednorazowym Supabase z lokalnym workerd. Przy nowej publikacji Worker pobrał nowszy artykuł mimo kolejności linków i ponowił odczyt po zerwaniu strumienia. Przy niezmienionym CPI zapisał udane sprawdzenie i przeliczył wycenę bez nowej wersji zbioru. Obie próby sprawdziły zachowanie po trwałym HTTP 503 oraz odrzucenie publikacji za wczoraj.
- Na izolowanym Supabase POST i PATCH obliczone na poprzedniej wersji zostały odrzucone bez zmian w zakupach. Zapis na aktywnej wersji przeszedł. Ponowienia pierwotnego POST przed i po edycji zachowały pierwsze potwierdzenie.
- `npm run test:portfolio-jobs:unit` przeszło 6 testów, w tym niejednoznaczny najnowszy miesiąc, awaria obu prób pobierania, limit rozmiaru i Retry-After poza budżetem. `npm run test:purchases:unit` przeszło 20 testów, w tym ponowną kalkulację POST i PATCH oraz limit jednego ponowienia.
- `npm run verify:cloudflare` przeszło bez błędów i ostrzeżeń Astro. Próba z rzeczywistym GUS w środowisku Cloudflare jest częścią fazy 3.
- Przeszły również `test:portfolio-jobs:data`, `test:purchases:local`, `test:bonds:workerd`, `test:reference-data` i `test:portfolio-ui`. Test migracji sprawdził zachowanie istniejącego snapshotu i potwierdzenia zakupu oraz granty funkcji Workera po instalacji triggera.
