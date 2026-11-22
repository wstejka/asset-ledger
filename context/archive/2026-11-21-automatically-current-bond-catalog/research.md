---
date: 2026-11-21T18:08:25+01:00
researcher: Codex
git_commit: 6de2fc02887c464f06884fe44973d6b8f5cedf46
branch: feature/current-bond-catalog
repository: asset-ledger
topic: "S-07 Automatycznie aktualny katalog emisji"
tags: [research, codebase, bond-catalog, supabase, scheduled-jobs]
status: complete
last_updated: 2026-11-21
last_updated_by: Codex
---

# Research: S-07 Automatycznie aktualny katalog emisji

**Data** 2026-11-21, 18:08:25 Europe/Warsaw

**Autor** Codex

**Stan repozytorium** `asset-ledger`, `feature/current-bond-catalog`, `6de2fc02887c464f06884fe44973d6b8f5cedf46`

## Pytanie badawcze

Jak zastąpić statyczny katalog ROS, EDO i ROD katalogiem w Supabase, wykrywać i bezpiecznie publikować nowe emisje oraz zachować zgodność formularza, API i wycen S-05? FR-008 i issue #10 wymagają zachowania historycznych zakupów, obsługi nowej emisji po imporcie oraz idempotencji. Źródło i harmonogram pozostają decyzjami planu. [FR-008](../../foundation/prd.md#L66) · [Roadmapa](../../foundation/roadmap.md#L185) · [Issue #10](https://github.com/wstejka/asset-ledger/issues/10)

## Podsumowanie

- Miesięczne komunikaty MF są kandydatem do wykrywania serii i porównania warunków. Oficjalne listy emisyjne z załącznikami są podstawą przypisania nowej emisji do obsługiwanej grupy. Dla oferty listopadowej sprawdzono komunikat i listy EDO1136, ROS1132 i ROD1138. [Komunikat MF](https://www.gov.pl/web/finanse/oferta-oszczednosciowych-obligacji-skarbowych--listopad-2026-r) · [EDO1136](https://www.obligacjeskarbowe.pl/media_files/25f35d9b-0ea3-4cb9-b3c2-cd9200473a57.pdf) · [ROS1132](https://www.obligacjeskarbowe.pl/media_files/581f165f-9947-412b-8fb5-35a4cb1a8365.pdf) · [ROD1138](https://www.obligacjeskarbowe.pl/media_files/979d708a-899c-4f3c-93bf-b68f7419a6b5.pdf) · [Reguła weryfikacji F-01](../../../docs/reference/bond-calculation-rules.md#L405)
- JSON nadaje się do odtworzenia zweryfikowanych kodów, okien sprzedaży, terminów i pochodzenia. Migracja danych historycznych oraz zatwierdzanie warunków nowych emisji mają różne dane wejściowe. [Generator](../../../scripts/build-bond-issues.mjs#L10) · [Katalog](../../../src/data/bond-issues.json#L1)
- Prace nad źródłem, schematem i importerem mogą trwać równolegle z odbiorem S-05. Przed udostępnieniem emisji obecnej wyłącznie w bazie aplikacja i Worker wycen muszą obsługiwać ten sam katalog. Przy wspólnym preview próby mają wspólne ustawienia wdrożenia. [Plan S-05](../automatically-current-portfolio/plan.md#L234) · [Worker wycen](../../../workers/jobs/index.ts#L121) · [Procedura preview](../../deployment/deploy-plan.md#L726)

## Ustalenia

### Wykrywanie publikacji i weryfikacja warunków

- Komunikaty MF dla sprzedaży we wrześniu, październiku i listopadzie 2026 zostały opublikowane odpowiednio 25 sierpnia, 24 września i 26 października. Każdy z tych trzech komunikatów opisuje odrębny miesiąc sprzedaży. To uzasadnia sprawdzanie następnego miesiąca przed jego rozpoczęciem i ponowienie po zmianie miesiąca, jeśli danych nadal brakuje. Próbka nie ustanawia stałego dnia publikacji. Adresy dwóch sprawdzonych artykułów różnią się konstrukcją sluga, więc plan potrzebuje sposobu odkrywania rzeczywiście opublikowanego URL. [Wrzesień](https://www.gov.pl/web/finanse/oferta-oszczednosciowych-obligacji-skarbowych--wrzesien-2026-r) · [Październik](https://www.gov.pl/web/finanse/oferta-oszczednosciowych-obligacji-skarbowych---pazdziernik-2026-r) · [Listopad](https://www.gov.pl/web/finanse/oferta-oszczednosciowych-obligacji-skarbowych--listopad-2026-r)
- W listopadowej ofercie EDO1136 ma 5,35% w pierwszym roku i 2,00 p.p. marży, ROS1132 odpowiednio 5,00% i 2,00 p.p., a ROD1138 5,60% i 2,50 p.p. Ich listy potwierdzają standardową sprzedaż od 1 do 30 listopada 2026 i roczną kapitalizację. Załącznik nr 1 każdego z tych listów stosuje dolną granicę zero do składnika CPI przed dodaniem marży. EDO1136 ma osobną datę rozpoczęcia przyjmowania dyspozycji zamiany, co pokazuje, dlaczego okno sprzedaży trzeba odczytać z właściwej klauzuli. [Oferta MF](https://www.gov.pl/web/finanse/oferta-oszczednosciowych-obligacji-skarbowych--listopad-2026-r) · [List 108/2026](https://www.obligacjeskarbowe.pl/media_files/25f35d9b-0ea3-4cb9-b3c2-cd9200473a57.pdf) · [List 109/2026](https://www.obligacjeskarbowe.pl/media_files/581f165f-9947-412b-8fb5-35a4cb1a8365.pdf) · [List 110/2026](https://www.obligacjeskarbowe.pl/media_files/979d708a-899c-4f3c-93bf-b68f7419a6b5.pdf)
- F-01 wymaga dla nowej emisji porównania sześciu postanowień oraz wzorów z odpowiednią grupą i sprawdzenia faktycznych dat sprzedaży. Rodzaj papieru i zgodność dwóch stawek z komunikatem nie wystarczają do przypisania grupy. Strony listów z parametrem `id` dostarczyły link PDF dla trzech badanych serii. Brak listu, sprzeczność danych lub zmiana zasad wymagają ścieżki weryfikacji przed udostępnieniem danej emisji. Nie sprawdzano ekstrakcji PDF w workerd ani trwałości automatycznego odkrywania artykułów. [Warunek F-01](../../../docs/reference/bond-calculation-rules.md#L405) · [Strona listu EDO1136](https://www.obligacjeskarbowe.pl/listy-emisyjne/?id=edo1136) · [ROS1132](https://www.obligacjeskarbowe.pl/listy-emisyjne/?id=ros1132) · [ROD1138](https://www.obligacjeskarbowe.pl/listy-emisyjne/?id=rod1138)
- Import potrzebuje osobnych wyników dla poprawnej publikacji bez zmian, oczekiwania na publikację, niepełnych danych lub konfliktu oraz awarii pobrania. Kod emisji daje klucz idempotencji. Przy identycznych zweryfikowanych danych ponowienie nie tworzy rekordu. Zmiana pod tym samym kodem wymaga decyzji o korekcie, szczególnie jeśli zmienia okno sprzedaży lub model wyceny. Warto zapisać identyfikator i datę listu, URL oraz odcisk dokumentu, tak jak rejestr dokumentuje pochodzenie. Polityka nadrabiania opuszczonych miesięcy pozostaje do ustalenia. [Kryteria issue #10](https://github.com/wstejka/asset-ledger/issues/10) · [Pochodzenie F-01](../../../docs/reference/bond-calculation-rules.md#L409)

### Dane startowe i dotychczasowe zakupy

- Odczyt tablicy `issues` z pliku na badanym commicie dał 389 pozycji: 145 EDO, 122 ROS i 122 ROD. Najpóźniejsze okna dla tych typów obejmują w seedzie listopad 2026, w tym EDO1136, ROS1132 i ROD1138. Generator zachowuje kod, typ, grupę, lata, okno i odwołania do źródeł z ograniczeniami. Nie generuje nazwy opisowej ani stawek pierwszego roku i marży. Ofertę listopadową można wykorzystać jako próbkę parsera lub zweryfikowanego wzbogacenia, lecz te trzy serie są już w seedzie. Test faktycznego dodania potrzebuje emisji nieobecnej w danych startowych. [JSON](../../../src/data/bond-issues.json#L1) · [Generator](../../../scripts/build-bond-issues.mjs#L10) · [Listopadowe wiersze rejestru](../../../docs/reference/bond-calculation-rules.md#L401)
- Zachować rzeczywiste okna i wyjątki, np. źródło cache dla EDO1125, rozstrzygnięcie ROS1022 i drugie źródło dla końca sprzedaży EDO0728. Dolna granica daty zakupu w aplikacji to 2014-11-15, niezależnie od udokumentowanej daty startu konkretnej emisji. Do planu pozostaje polityka historycznego wzbogacenia, w tym odróżnienie stawki niezweryfikowanej od rzeczywistego zera. [Wyjątki F-01](../../../docs/reference/bond-calculation-rules.md#L897) · [Regresje danych](../../../scripts/reference-data.test.mjs#L50) · [Walidacja daty](../../../src/lib/bonds/validation.ts#L36)
- Stopa pierwszego roku i marża są dziś polami zapisywanego zakupu, a silnik używa tych wartości i terminu z katalogu. FR-002 nadal opisuje ręczne wprowadzanie. Pobranie warunków przez S-07 nie wymaga przepisywania istniejących zakupów ani ich kwitów POST. Użycie stawek katalogowych jako podpowiedzi lub wartości domyślnych formularza jest decyzją planu. Zmiana semantyki obliczeń wymaga aktualizacji `engineVersion`; `datasetVersion` wyceny identyfikuje CPI. [FR-002](../../foundation/prd.md#L56) · [Typy zakupu i emisji](../../../src/types.ts#L1) · [Silnik](../../../src/lib/bonds/calculate.ts#L16) · [Kontrakt wersji i kwitów](../../../docs/reference/contract-surfaces.md#L65)

### Konsumenci katalogu

- Datalist i wybór emisji w `PurchaseForm` oraz walidacja szkicu w `portfolio-client` używają importu statycznego. Ten sam klient waliduje też wartości przy uzgadnianiu niepewnego PATCH. Dostarczenie katalogu do formularza musi objąć zwykły zapis, edycję, ponowienie i odświeżanie otwartego widoku. Serwer nadal rozstrzyga typ i dopuszczalne daty. [Formularz](../../../src/components/portfolio/PurchaseForm.tsx#L28) · [Walidacja klienta](../../../src/lib/portfolio-client.ts#L22) · [Uzgadnianie edycji](../../../src/lib/portfolio-client.ts#L305)
- SSR i GET używają serwisu zakupów. POST/PATCH walidują wejście przed zapisem, a serwis i silnik ponownie je sprawdzają. Worker S-05 waliduje każde wejście z własnego RPC. Zmieści się tu jawnie przekazywany, zweryfikowany katalog lub resolver ładowany raz na operację. Silnik pozostaje deterministyczny, jeśli dostaje dane, a nie połączenie HTTP. [SSR](../../../src/pages/dashboard.astro#L20) · [Handlery](../../../src/lib/purchase-api.ts#L91) · [Serwis](../../../src/lib/services/purchases.ts#L147) · [Worker](../../../workers/jobs/index.ts#L121)

### Spójność wycen, uprawnienia i wdrożenie

- Jeśli katalog zostanie odczytany przed stronami zakupów, między odczytami może pojawić się nowa emisja i jej zakup. Zakup wejdzie do partii z prawidłową rewizją, więc obecne porównanie rekordów i rewizji nie wykryje starszego katalogu. Przy `invalid_purchase_data` finalizator może wyczyścić snapshot. Analogiczna kolejność odczytu może dać chwilowy fałszywy brak odsetek w SSR/GET. Dla dopisywanych, niezmiennych warunków jedną opcją jest odczyt katalogu po zebraniu odpowiadających mu zakupów i utrzymanie kontroli zestawu oraz rewizji przy zapisie. Jeśli zatwierdzone warunki mogą się zmieniać, plan potrzebuje przypięcia i sprawdzenia generacji lub innego mechanizmu zapewniającego spójność. Awaria odczytu katalogu powinna przerwać obliczenie wykorzystujące ten katalog i zachować wcześniejszy snapshot. [Kolejność odczytu w SSR](../../../src/pages/dashboard.astro#L20) · [Stronicowanie Workera](../../../workers/jobs/index.ts#L121) · [Kontrola i zapis SQL](../../../supabase/migrations/20261121153000_guard_valuation_freshness.sql#L54)
- Prywatny schemat i jawny odczyt przez RPC mają wzorzec w S-05. Zalogowana aplikacja i rola wycen potrzebują odczytu, a importer zapisu katalogu. Publiczna tabela z RLS też jest możliwa, ale wymaga obsługi stronicowania wraz ze wzrostem katalogu. Bezpośredni Data API już dopuszcza operacje na własnych zakupach pod RLS i sprawdza składnię kodu. Jeśli plan rozszerzy walidację do bazy, potrzebuje audytu starszych wierszy i ochrony dotychczasowego replay przed dodaniem FK lub triggera. [Role i granty S-05](../../../supabase/migrations/20261121125307_cpi_publications_and_job_runs.sql#L336) · [Konfiguracja Data API](../../../supabase/config.toml#L7) · [Tabela i granty zakupów](../../../supabase/migrations/20261117190000_create_purchases.sql#L4)
- Obecny `scheduled` uruchamia logikę portfela dla otrzymanego zdarzenia przy włączonym `JOBS_ENABLED`. Jeżeli importer współdzieli Worker, potrzebuje jawnego rozdzielenia zdarzeń, przełączników, uprawnień i stanu przebiegu. Osobny Worker omija wspólny kod dispatchu, lecz dodaje cel wdrożenia. Rekord i heartbeat S-05 świadczą o ukończeniu wyceny, więc import katalogu potrzebuje własnego wyniku. [Scheduled handler](../../../workers/jobs/index.ts#L168) · [Heartbeat](../../../workers/jobs/index.ts#L245) · [Konfiguracja](../../../workers/jobs/wrangler.jsonc#L1) · [Kontrakt zadań](../../../docs/reference/contract-surfaces.md#L93)
- Punkt przełączenia to pierwsza możliwość zapisu zakupu emisji spoza JSON. Najpierw można zastosować addytywną migrację i sprawdzić seed, następnie wdrożyć zgodne wersje aplikacji i Workera, a dopiero potem udostępnić nowe pozycje. Po pierwszym takim zakupie rollback wymaga wersji obu Workerów, które wciąż rozumieją katalog w bazie, i zachowania jego danych. Wspólne preview trzeba zwolnić po próbie S-05 lub użyć osobnego środowiska. [Budowanie aplikacji i zadań](../../deployment/deploy-plan.md#L596) · [Próba i sprzątanie preview](../../deployment/deploy-plan.md#L726) · [Aktualne punkty odbioru S-05](../automatically-current-portfolio/plan.md#L234)

## Odniesienia do kodu i weryfikacji

- [`scripts/build-bond-issues.mjs:10`](../../../scripts/build-bond-issues.mjs#L10) i [`src/lib/bonds/validation.ts:19`](../../../src/lib/bonds/validation.ts#L19) pokazują granicę między źródłem danych a walidacją.
- [`scripts/isolated-migration-database.mjs:5`](../../../scripts/isolated-migration-database.mjs#L5) oraz [`scripts/test-portfolio-jobs.mjs:267`](../../../scripts/test-portfolio-jobs.mjs#L267) dają wzorce izolacji SQL i realnego workerd. Pomocnik migracji ma listę dopuszczonych zakresów, a runner S-05 wymaga konkretnego lokalnego portu. Równoległe worktree nie izolują wspólnego Supabase.
- Odbiór przekrojowy powinien objąć: import spoza seedu, powtórkę, prowadzący do tego samego wyniku zapis i edycję w UI/API oraz SSR, GET i dzienny Worker. Dodać kontrolowany wyścig publikacji katalogu z pobraniem zakupów, niedostępny katalog, odrzucenie zapisu katalogu z roli użytkownika i regresję wyceny historycznej oraz oryginalnego kwitu POST. Reużyć testy referencyjne silnika, porównanie dokładnych kwot i kontrolowany zegar. [Skrypty testowe](../../../package.json#L23) · [Lekcje o integracji i replay](../../foundation/lessons.md#L26)

## Kontekst historyczny i powiązane badania

- F-01 dostarcza kwalifikację do grup, oryginalne źródła i jawne wyjątki. S-01 generuje zweryfikowany katalog z rejestru. S-05 daje wzorzec wersjonowanego odczytu danych, lecz jego CPI i rejestr przeliczeń pozostają osobnymi kontraktami. [F-01](../../../docs/reference/bond-calculation-rules.md#L405) · [S-01, dane referencyjne](../../archive/2026-11-19-add-purchase-with-current-interest/plan.md#L85) · [Research S-05](../automatically-current-portfolio/research.md)

## Pytania do rozstrzygnięcia w planie

1. Jak odkrywać oficjalny komunikat i listy, gdzie czytać PDF oraz jaki dowód zgodności z grupą wystarcza do automatycznej publikacji? Przed wyborem parsera sprawdzić reprezentatywne PDF w docelowym runtime. Jeśli sprawdzanie wzorów wymaga weryfikacji ręcznej, uzgodnić obsługę wyjątków i jej zgodność z automatycznym przebiegiem FR-008.
2. Jak często sprawdzać miesiąc następny i bieżący oraz jak nadrabiać pominięte publikacje? Wybrać po sprawdzeniu odkrywania źródła, bez zakładania stałego dnia publikacji.
3. Jak potraktować brak stawek dla rekordów historycznych, nazwę opisową i domyślne wypełnianie formularza? Czy bezpośredni zapis zakupów przez Data API powinien mieć dodatkową kontrolę katalogu?
4. Czy zatwierdzone informacje wpływające na wycenę są niezmienne po publikacji, a jeśli istnieje korekta, jak wpływa na wcześniejsze zakupy? Od tego zależy mechanizm spójnego odczytu i rollback.
5. Czy importer ma oddzielny Worker, czy jawne rozdzielenie cronów we wspólnym Workerze? Ustalić odpowiedzialność za wdrożenie i slot preview po S-05.

Zakres sprawdzenia obejmuje kod, dokumenty i issue #10, próbkowanie oficjalnych publikacji oraz odczyt danych startowych. Odkrywanie URL w maszynowym imporcie, ekstrakcja PDF w workerd i dostarczenie crona wymagają weryfikacji na etapie planu lub implementacji.
