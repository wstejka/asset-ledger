# Add purchase with current interest implementation plan

## Overview

S-01 dostarcza dodanie zakupu ROS, EDO lub ROD oraz prywatną listę z kapitałem nominalnym i odsetkami brutto na początek dzisiejszego dnia Europe/Warsaw. Rozszerza istniejącą aplikację Astro, Supabase i React bez uruchamiania produkcji ani harmonogramu zadań.

Plan przygotowano 2026-11-19 przy HEAD `8d7f76761dec3127104edec4878b459db43a68c4`, branch `master`. Podstawą jest istniejący research, PRD i roadmapa. Użytkownik przekazał agentowi rutynowe decyzje projektowe i zatwierdził pięć faz. Zmiany produktowe poza tym zakresem wymagają osobnej decyzji.

## Current State Analysis

- `public.purchases` przechowuje parametry zakupu, nie wynik wyceny. `numeric(10,6)` oznacza stopy w punktach procentowych; istniejące ograniczenia SQL nie sprawdzają okna sprzedaży ani przyszłej daty. Źródło: `supabase/migrations/20261117190000_create_purchases.sql:1`.
- RLS ma odrębne polityki właściciela dla operacji CRUD. Request-scoped klient i zweryfikowany użytkownik trafiają do locals, ale przekierowanie middleware obejmuje prefiks `/dashboard`, nie przyszłe API zakupów. Źródła: migracja zakupów `:17`, `src/middleware.ts:32`, `src/middleware.ts:44`.
- Dashboard pokazuje konto i wylogowanie. Nie ma formularza, listy zakupów, silnika ani importera CPI w zakresie opisanym w researchu. Źródła: `src/pages/dashboard.astro:7`, `workers/jobs/index.ts:6`, `research.md`.
- F-01 dostarcza przyjęte reguły, rejestr 389 emisji na 2026-11-19 i JSON v1 z 36 wycenami oraz 12 przypadkami daty. Test struktury fixture nie zastępuje sprawdzenia rzeczywistego silnika. Źródła: `docs/reference/contract-surfaces.md:55`, `docs/reference/contract-surfaces.md:63`.
- Historia od CPI `2015-09` nie została jeszcze dostarczona jako kompletny pakiet runtime. D8 wyklucza użycie później zrewidowanego CSV zamiast publikacji właściwej dla ustalonego okresu. Źródła: `docs/reference/bond-calculation-rules.md:879`, `docs/reference/bond-calculation-rules.md:931`.
- Lokalny REST ma `max_rows=1000`; limit hostowany nie został sprawdzony. Nowa lista nie może zależeć od domyślnego limitu liczby wierszy. Źródła: `supabase/config.toml:18`, `context/foundation/prd.md:58`.

Odczytano [issue #2](https://github.com/wstejka/asset-ledger/issues/2) jako `wstejka`. Jego kryteria są zgodne z lokalnym zakresem S-01; w chwili odczytu nie było komentarzy. Po zmianie roadmapy na `planning` usunięto etykietę `status:ready`, pozostawiając issue otwarte oraz etykiety `roadmap` i `enhancement`.

## Desired End State

Zalogowany użytkownik otwiera `/dashboard`, widzi własną pełną listę i przycisk "Dodaj nowe". Przycisk pokazuje formularz na tej samej stronie. Poprawny zakup zostaje zapisany wraz z pierwszym wynikiem, a lista po zapisie zawiera ten zakup. Brak wymaganego CPI pozwala zapisać zakup, pokazuje znany kapitał i "Odsetki niedostępne", nigdy zastępcze zero.

Kolejność listy to `purchase_date DESC, created_at DESC, id DESC`. Tytuł daty dotyczy odsetek, nie podsumowania portfela. Lista zawiera emisję, datę zakupu, kapitał nominalny i odsetki brutto. Etykieta "Kapitał nominalny" odróżnia `100 PLN × quantity` od historycznej ceny zakupu po dyskoncie. Zakończone emisje pozostają widoczne z zamrożonymi odsetkami.

Przyjęte decyzje:

- Obsługiwane są emisje z wygenerowanego, sprawdzonego katalogu F-01; data mieści się w oknie sprzedaży, nie poprzedza `2014-11-15` i nie przekracza dzisiejszej daty Warszawy. Nieznana emisja lub data spoza okna to błąd wejścia. Nowa emisja wymaga weryfikacji i aktualizacji katalogu.
- Użytkownik ręcznie wpisuje pierwszą stopę i marżę. Nie wymuszamy zgodności tych liczb z historyczną ofertą. Stopy są nieujemne, najwyżej `9999.999999`, z maksymalnie sześcioma miejscami po separatorze, zgodnie z istniejącym `numeric(10,6)`. Liczba sztuk jest całkowita od 1 do 2147483647, zgodnie z PostgreSQL integer.
- Interfejs portfela jest po polsku. Wejście stóp akceptuje jeden separator dziesiętny, przecinek albo kropkę, bez separatorów tysięcy i notacji wykładniczej. API używa znormalizowanych stringów z kropką. Data input to natywne pole date, przesyłane jako `YYYY-MM-DD`. Wyświetlanie dat ma postać `DD.MM.YYYY`, kwot polską notację z dokładnie dwoma miejscami i PLN.
- Odsetki i stopy nie przechodzą przez JS Number jako reprezentację obliczeń lub kwot. Ilość sztuk jest bezpiecznym integerem; kalendarz operuje datami, nie ułamkami dni UTC.
- Idempotencja dotyczy tego samego wysłania, nie parametrów zakupu. Ten sam `submissionId` i te same znormalizowane parametry zwracają ten sam zakup. Zmiana parametrów przy ponownym użyciu klucza daje konflikt. Nowy klucz pozwala celowo dodać drugi identyczny zakup.
- Każdy odczyt listy liczy bieżący wynik z aktualnych parametrów i pakietu CPI. Zapisana pierwsza wycena pozostaje dowodem wyniku przy zapisie, nie źródłem dzisiejszej wartości. S-01 nie zapisuje przeliczeń podczas GET.
- Otwarta karta odświeża listę po zmianie warszawskiej daty, ponownym uzyskaniu widoczności/focus oraz po zapisie. Timer jest pomocniczy; po wznowieniu karty sprawdzamy dzień ponownie. Stary wynik zachowuje datę i otrzymuje oznaczenie nieaktualności, jeśli pobranie nowego się nie powiedzie.

### Key Discoveries:

- Na pierwszej rocznicy zakończony pierwszy rok jest dostępny bez CPI nowego okresu przy zerowej liczbie upłyniętych dni. Źródło: `docs/reference/bond-calculation-cases.json:101`.
- Zaokrąglenie następuje na końcowej wartości jednej obligacji przed mnożeniem liczby sztuk. Brak pośredniego zaokrąglenia jest istotny liczbowo. Źródła: `docs/reference/bond-calculation-rules.md:855`, `docs/reference/bond-calculation-rules.md:867`.
- GUS publikuje również podobnie zatytułowane komunikaty miesiąc do miesiąca. Dane wymagają identyfikacji serii "Ogółem, analogiczny miesiąc poprzedniego roku = 100", a nie pobrania pierwszej liczby ze strony.

## What We're NOT Doing

- Podsumowanie portfela, edycja, filtr, historia wycen, import zakupów i prognozy pozostają poza S-01.
- Nie uruchamiamy cronów, cyklicznego importu, produkcyjnego ingressu ani produkcyjnych migracji. Jobs pozostaje wyłączony.
- Nie zmieniamy przyjętych reguł F-01, D6, D8, tolerancji PKO ani własności danych.
- Nie dopuszczamy hipotetycznych zakupów poza zweryfikowanymi oknami, w tym niepotwierdzonego zakupu 29 lutego. Nie dodajemy biznesowego zakazu identycznych zakupów.
- Nie wprowadzamy globalnego limitu zakupów, współdzielenia portfela, aktywnej synchronizacji między urządzeniami ani nowej biblioteki stanów lub arytmetyki.
- Nie umieszczamy danych właściciela z PKO, jego kwot ani danych logowania w repozytorium i logach.

## Implementation Approach

Publiczne, wersjonowane pliki JSON dostarczają katalog emisji i publikacje CPI. Przygotowanie danych jest osobną kontrolowaną czynnością; runtime nie pobiera GUS podczas dodawania zakupu ani odczytu listy. Provider CPI pozostaje oddzielony od czystego silnika, aby późniejszy S-05 mógł zmienić sposób dostarczania danych.

Silnik używa dokładnej arytmetyki wymiernej na BigInt w niewielkim module domenowym. Dziesiętne stopy i indeksy stają się dokładnymi ułamkami; pełne lata mnożą czynniki bez zaokrągleń, a niepełny okres dodaje proporcję dni. Jedyna operacja zaokrąglania do groszy jest dziesiętnym HALF_UP na końcowej wartości sztuki. Wynik ma string kapitału i string odsetek albo jawny brak odsetek. BigInt nie jest serializowany bezpośrednio do JSON.

Astro weryfikuje sesję, Origin i zod input, wylicza wynik i wywołuje RPC działające z uprawnieniami zalogowanego użytkownika. Zakup i pierwszy wynik trafiają do jednego wiersza w jednej transakcji. RLS pozostaje granicą własności. Snapshot jest danymi właściciela, nie dowodem autentyczności wobec osób trzecich; aplikacja przy odczycie ponownie oblicza wynik.

Odczyt używa jednej funkcji SQL agregującej własne zakupy do obiektu JSON z tablicą `purchases`. Jeden wynik RPC unika limitu wierszy REST i wyścigów między stronami odczytu. Wewnątrz SELECT obowiązują RLS, jawny filtr `auth.uid()` i ustalona kolejność. Brak danych daje pustą tablicę; błąd nie daje pozornie pustego portfela. Zwrócone parametry oraz pieniądze są stringami dziesiętnymi. Przy dużej liście trzeba potwierdzić limity pamięci/czasu, bez obiecywania nieograniczonej pojemności.

## Critical Implementation Details

### State sequencing

Przy współbieżnym ponowieniu RPC po `INSERT ... ON CONFLICT DO NOTHING` wykonuje osobne odczytanie istniejącego wiersza i porównuje parametry zakupu. Nie używać pojedynczego insert-or-select CTE zakładającego widoczność konkurencyjnego inserta. Retry nie nadpisuje wcześniejszej wyceny nawet po północy. Błąd transportu po RPC oznacza niepewny wynik zapisu, dlatego klient zachowuje klucz i umożliwia ponowienie.

### Timing & lifecycle

Serwer wybiera datę Warszawy na początku obliczenia całej odpowiedzi i zwraca ją jako `valuationDate` wraz z `serverInstantUtc`. Jeśli przetwarzanie przekroczyło warszawską północ, wynik zachowuje faktyczną datę i klient pobiera nowy stan. Odpowiedzi zaczęte wcześniej nie mogą nadpisać nowszej odpowiedzi w React. Błąd odświeżenia nie usuwa niezapisanych pól formularza.

## Phase 1: Dane odniesienia

### Overview

Przygotować rzeczywisty katalog emisji i pierwszą zweryfikowaną historię CPI. Brak dowodu danych blokuje odbiór tej fazy, mimo że późniejsza aplikacja ma poprawnie obsługiwać brak CPI.

### Changes Required:

#### 1. Katalog emisji

**File**: `src/data/bond-issues.json`, `scripts/build-bond-issues.mjs`

**Intent**: Wyprowadzić dane runtime z przyjętego rejestru F-01 bez ręcznego kopiowania reguł do formularza.

**Contract**: Wersjonowany katalog zawiera symbol, typ, grupę, okres lat, okno sprzedaży i sourceId. Generowanie czyta nazwane kolumny rejestru, zachowuje EDO1125 oraz jawne ograniczenie cache. Weryfikator porównuje katalog z bieżącym rejestrem; stan bazowy na datę planu to 389 emisji.

#### 2. Pozyskanie i manifest CPI

**File**: `src/data/inflation-publications.json`, `scripts/prepare-inflation-history.mjs`, `docs/reference/inflation-coverage.md`

**Intent**: Zbudować sprawdzalną historię publikacji właściwych przy ustalaniu rocznych stóp, rozdzielając pobieranie źródeł od zatwierdzonego pakietu.

**Contract**: Obserwacja ma stabilne id, dataMonth, publicationDate, index jako string, sourceId, publiczny URL, locator komórki/serii, retrievedAt i SHA-256 pobranych bajtów. Manifest zawiera schemaVersion, niezmienny datasetVersion oraz jawne mapowanie miesiąca rozpoczęcia okresu na id właściwej obserwacji. SHA identyfikuje bajty, nie dowodzi poprawnej interpretacji. Cache pobrań pozostaje lokalny i ignorowany; raport podaje pochodzenie, pokrycie i rozstrzygnięcia rozbieżności. Import nie nadpisuje zatwierdzonej publikacji późniejszą rewizją.

#### 3. Zakres i wiarygodność historii

**File**: `scripts/validate-inflation-history.mjs`, `package.json`

**Intent**: Odrzucać syntetyczne dane i niepełne zasilenie przed oddaniem S-01.

**Contract**: Dla wyceny w listopadzie 2026 minimalne pokrycie danych to 2015-09..2026-09, 133 kolejne miesiące, wraz z właściwymi publikacjami i mapowaniem okresów. Przy późniejszym wykonaniu zakres rośnie do miesiąca danych potrzebnego dla rozpoczętych okresów, z zachowaniem wcześniejszych. Dołączyć również nowsze potwierdzone publikacje dostępne w dniu przygotowania. Skrypt sprawdza serię YoY base 100, ciągłość, źródła, brak synthetic, konfliktów i nieudokumentowanego mapowania. CSV jest pomocniczym źródłem porównania. Oficjalna tabela stóp może potwierdzać wybór zgodnie z D8, lecz stopa przy podłodze deflacyjnej nie odtwarza dokładnego ujemnego indeksu; bez pierwotnego indeksu nie deklarować pełnej historii. Nierozwiązana luka zatrzymuje odbiór, bez wymyślania dat lub liczb.

### Success Criteria:

#### Automated Verification:

- Katalog zgadza się z bieżącym rejestrem: `node scripts/build-bond-issues.mjs --check`.
- Historia i mapowanie okresów przechodzą kontrolę: `npm run validate:inflation-history`.
- Kontrakt F-01 pozostaje poprawny: `npm run validate:bond-references`.

#### Manual Verification:

- Odebrano raport pokrycia CPI z dowodami źródeł; sprawdzono dolną granicę, rewizje styczniowe D8 oraz ostatni wymagany okres.

**Implementation Note**: Po testach automatycznych zatrzymaj fazę na odbiór jej kryteriów ręcznych. Wyników kontroli i zgody nie domniemuj; kolejną fazę rozpocznij po odbiorze.

## Phase 2: Silnik wyceny

### Overview

Zaimplementować obliczenia oraz wybór daty niezależnie od UI i bazy. Nie zmieniać oczekiwań fixture, aby dopasować je do nowego silnika.

### Changes Required:

#### 1. Typy i kalendarz

**File**: `src/types.ts`, `src/lib/bonds/calendar.ts`, `src/lib/bonds/validation.ts`

**Intent**: Zdefiniować wspólny kontrakt i rygorystyczną walidację kalendarza oraz parametrów.

**Contract**: PurchaseInput zawiera bondType, issue, purchaseDate, quantity, firstYearRate i margin. ValuationResult rozróżnia available z odsetkami jako PLN string i unavailable z null oraz powodem missing_cpi. Kapitał jest znany w obu wariantach. Kalendarz pracuje na poprawnych datach YYYY-MM-DD i rzeczywistych dniach. Wybór Europe/Warsaw ma wstrzykiwany instant do testów; zegar użytkownika nie wyznacza serwerowej daty finansowej.

#### 2. Dokładne obliczenia i provider

**File**: `src/lib/bonds/exact-arithmetic.ts`, `src/lib/bonds/calculate.ts`, `src/lib/bonds/inflation.ts`

**Intent**: Odzwierciedlić przyjęty wzór bez błędów binarnych i zależności od transportu danych.

**Contract**: Czyste calculatePurchase przyjmuje parametry, datę i resolver CPI. Resolver wybiera jawnie powiązaną publikację z miesiąca poprzedzającego rozpoczęcie okresu; nie zamienia daty publikacji na nieudokumentowane stałe przesunięcie danych. Przy a=0 nie żąda CPI niepotrzebnego do ukończonych lat. Obejmuje nominał 100 PLN, roczną kapitalizację, max(index-100,0), ACT365/366, koniec naliczania na planowej dacie końca i HALF_UP wartości sztuki przed mnożeniem quantity. Dokładna arytmetyka ogranicza się do potrzeb wzoru, bez ogólnego frameworka matematycznego.

#### 3. Odbiór w Node i workerd

**File**: `scripts/bond-calculation.test.mjs`, `scripts/test-bonds-workerd.mjs`, `scripts/fixtures/bonds-worker.ts`, `scripts/fixtures/bonds-wrangler.jsonc`, `package.json`

**Intent**: Sprawdzić produkcyjny moduł w obu runtime, bez publikowania testowego endpointu.

**Contract**: Dodać test:bonds i test:bonds:workerd. Lokalny runner testowy używa istniejącego Wrangler w trybie lokalnym oraz importuje rzeczywisty moduł, nie jego kopię. Przekazuje 36 przypadków wyceny i 12 przypadków daty F-01, porównuje wynik i kończy proces z czytelnym statusem. Testowy Worker i konfiguracja służą wyłącznie lokalnym testom, bez remote i bez sekretów. Dodatkowe testy obejmują zakres quantity/rates, nieprawidłowe daty oraz rozróżnienie brakującego i zerowego CPI.

### Success Criteria:

#### Automated Verification:

- Silnik przechodzi przypadki F-01 i walidację granic wejścia: `npm run test:bonds`.
- Ten sam silnik i konwersja UTC przechodzą przypadki F-01 w lokalnym workerd: `npm run test:bonds:workerd`.
- Lint, typy i dotychczasowe testy przechodzą: `npm run verify:cloudflare`.

#### Manual Verification:

- Odebrano wyniki silnika dla wszystkich grup; brak CPI, zaokrąglenie na sztukę i zatrzymanie po końcu są jawnie rozróżnione.

**Implementation Note**: Po testach automatycznych zatrzymaj fazę na odbiór jej kryteriów ręcznych. Wyników kontroli i zgody nie domniemuj; kolejną fazę rozpocznij po odbiorze.

## Phase 3: Baza i API

### Overview

Dostarczyć bezpieczny, atomowy zapis i pełny odczyt pod sesją użytkownika, ze spójną obsługą ponowień.

### Changes Required:

#### 1. Migracja danych i funkcje SQL

**File**: `supabase/migrations/<YYYYMMDDHHmmss>_purchase_valuation.sql`

**Intent**: Rozszerzyć istniejące zakupy bez utraty rekordów i bez udostępniania uprzywilejowanego klucza aplikacji.

**Contract**: Dodać nullable submission_id UUID dla zgodności starych rekordów, UNIQUE(user_id,submission_id) oraz nullable zestaw pól valuation_date, valuation_status, interest_pln numeric bez arbitralnego wąskiego limitu precyzji, unavailable_reason, engine_version i dataset_version. Snapshot jest albo całkowicie pusty dla starego rekordu, albo spójny: available ma nieujemną skończoną kwotę w pełnych groszach, unavailable ma null i missing_cpi. Zmiana parametrów zakupu unieważnia snapshot przez trigger. Nowe pola mają sprawdzane kombinacje, a anonimowe uprawnienia pozostają cofnięte.

#### 2. Atomowość, idempotencja i pełny odczyt

**File**: ta sama migracja; `src/lib/services/purchases.ts`

**Intent**: Zamknąć zapis w jednej transakcji i zapewnić pełną listę bez polegania na max_rows.

**Contract**: create_purchase_with_valuation jest VOLATILE SECURITY INVOKER, search_path pusty, relacje kwalifikowane schematem. Nie przyjmuje user_id; używa auth.uid(). Sprawdza typy, zakres stóp i ich precyzję przed castem, zapisuje zakup i snapshot, obsługuje konflikt klucza zgodnie z opisem State sequencing. get_own_purchases jest STABLE SECURITY INVOKER i zwraca jeden jsonb obiekt z pełną, uporządkowaną tablicą purchases przez pojedynczy SELECT. Nie ma parametru user_id ani cichego LIMIT. Pola dziesiętne są jawnie konwertowane do text przed konstrukcją JSON. PUBLIC/anon bez EXECUTE; authenticated z EXECUTE. RLS i jawny filtr właściciela obowiązują wewnątrz funkcji.

#### 3. Endpoint i odpowiedzi

**File**: `src/pages/api/purchases/index.ts`, `src/lib/purchase-validation.ts`, `src/lib/services/purchases.ts`, `src/types.ts`

**Intent**: Zapewnić serwerowy kontrakt używany przez dashboard i React, bez zaufania wynikom przesłanym przez przeglądarkę.

**Contract**: Eksportować prerender=false oraz GET/POST. POST przyjmuje application/json z PurchaseInput i submissionId UUID, odrzuca obce pola, w szczególności owner i wynik wyceny. Weryfikuje locals.user oraz locals.supabase, a dla mutacji Origin równy skonfigurowanemu APP_ORIGIN; brak/obcy/null Origin daje 403. SameSite i domyślne zabezpieczenia Astro nie zastępują tej kontroli. Sesja nieważna daje 401 JSON, wejście 400 z błędami pól, konflikt tokena 409, niedozwolony content-type 415, błąd serwera 500 z ustalonym komunikatem. Sukces nowego zapisu daje 201, replay 200. JSON sukcesu zawiera purchase z id i wynikiem zapisu oraz created; replay zachowuje datę pierwotnego snapshotu. Klient następnie pobiera aktualną listę. Brak CPI jest sukcesem z unavailable, nie błędem HTTP.

#### 4. Aktualność i niepewny zapis

**File**: `src/lib/services/purchases.ts`, `src/pages/api/purchases/index.ts`

**Intent**: Pokazywać wynik na dzień odpowiedzi i odróżniać brak danych od awarii.

**Contract**: GET liczy wynik każdego zakupu z aktualnych wejść i wersji pakietu, niezależnie od zapisanego snapshotu, i zwraca valuationDate, serverInstantUtc, engineVersion, datasetVersion oraz purchases. Nie przyjmuje daty wyceny od klienta. Nie zapisuje cache przy odczycie. Błędny historyczny rekord z bezpośredniego REST pozostaje widoczny z kapitałem i osobnym stanem invalid_purchase_data; nie jest maskowany jako missing_cpi. Awaria odczytu źródła lub silnika daje błąd odpowiedzi, nie listę zer. Nagłówki private/no-store pochodzą również z middleware. Po błędzie transportu nie twierdzić, że nic nie zapisano; retry używa tego samego klucza. Logi nie zawierają parametrów portfela ani sesji.

#### 5. Testy integracyjne i RPC

**File**: `scripts/purchase-api.test.mjs`, `scripts/test-purchases.mjs`, `scripts/test-rls.mjs`, `package.json`

**Intent**: Przetestować nowy przebieg z syntetycznymi kontami, nie tylko starymi bezpośrednimi CRUD.

**Contract**: Dodać test:purchases:unit dla kontraktów oraz test:purchases:local dla uruchomionej lokalnej aplikacji workerd i lokalnej bazy. Wykorzystać security-test-support, tworzyć i usuwać własne syntetyczne fixture. Sprawdzić dwa równoległe POST z jednym tokenem, dwa różne tokeny z tymi samymi danymi, konflikt zmienionych danych, brak CPI, błędne snapshoty w SQL, błędy sesji/Origin, odmowę anon i drugiego użytkownika oraz odczyt co najmniej 1001 własnych rekordów z remisami dat bez zgubienia lub zdublowania ID. Baza po wyjątku RPC nie zawiera częściowo zapisanego zakupu. Stare rekordy bez snapshotu muszą działać.

### Success Criteria:

#### Automated Verification:

- Migracja stosuje się do lokalnej bazy bez resetowania danych: `npx supabase migration up`.
- Walidacja i kontrakty odpowiedzi przechodzą: `npm run test:purchases:unit`.
- Atomowość, ponowienia, pełna lista i izolacja przechodzą w uruchomionym local: `npm run test:purchases:local` oraz `npm run test:rls:local`.
- Lint, typy i dotychczasowe testy przechodzą: `npm run verify:cloudflare`.

#### Manual Verification:

- Odebrano kontrakt API i próbę błędu/ponowienia bez podwójnego zapisu; potwierdzono, że klucz uprzywilejowany nie trafił do aplikacji.

**Implementation Note**: Po testach automatycznych zatrzymaj fazę na odbiór jej kryteriów ręcznych. Wyników kontroli i zgody nie domniemuj; kolejną fazę rozpocznij po odbiorze.

## Phase 4: Interfejs

### Overview

Połączyć działający zapis i odczyt w prywatnym dashboardzie z czytelnymi stanami błędów.

### Changes Required:

#### 1. Dashboard i komponenty portfela

**File**: `src/pages/dashboard.astro`, `src/components/portfolio/Portfolio.tsx`, `src/components/portfolio/PurchaseForm.tsx`, `src/components/portfolio/PurchaseList.tsx`, `src/components/hooks/usePortfolio.ts`, `src/layouts/Layout.astro`

**Intent**: Wyświetlić listę po wejściu i umożliwić dodanie zakupu bez opuszczania ekranu.

**Contract**: SSR dashboard korzysta z tego samego serwisu co GET API i przekazuje pierwszy wynik do React client:load. Wyspa obsługuje formularz i odświeżenie, bez dublowania algorytmu finansowego w przeglądarce. Formularz jest rozwijany przyciskiem Dodaj nowe, zawiera wymagane pola i hint jednostek; typ wynika z symbolu wybranej emisji, bez niespójnego drugiego selektora. Nazwa emisji pozostaje ręcznym wyborem użytkownika, katalog pomaga przez wyszukiwanie/listę. Layout dostaje opcjonalny lang, dashboard ustawia pl, ekrany auth zachowują obecny język.

#### 2. Błędy, pending i klucz wysłania

**File**: `src/components/portfolio/PurchaseForm.tsx`, `src/components/hooks/usePortfolio.ts`, `src/lib/portfolio-format.ts`

**Intent**: Zachować wpisane dane przy błędzie i zapewnić jednoznaczną reakcję na wynik zapisu.

**Contract**: Klient jawnie obsługuje pending dla fetch, nie opiera ochrony na useFormStatus auth. Po niepewnym zapisie zachowuje token i treść wysłanego żądania do ponowienia; świadoma zmiana treści rozpoczyna nową próbę z nowym kluczem po wyjaśnieniu niepewnego wyniku przez odczyt. Po potwierdzonym zapisie zamyka i czyści formularz, generuje nowy klucz, pobiera listę. Gdy zapis się udał, ale odczyt listy nie, komunikat mówi o zapisanym zakupie i błędzie odświeżenia, nie zachęca do ponownego dodania. Błędy mają powiązania aria, focus trafia na podsumowanie/pierwsze błędne pole. Sesja wygasła daje komunikat i możliwość ponownego logowania; niezapisane wartości nie są wysyłane w URL ani utrwalane w localStorage.

#### 3. Północ i formaty

**File**: `src/components/hooks/usePortfolio.ts`, `src/lib/portfolio-format.ts`, `src/components/portfolio/PurchaseList.tsx`, `scripts/portfolio-ui.test.mjs`, `package.json`

**Intent**: Utrzymać prawdziwą datę wyniku również po uśpieniu karty i przy błędzie sieci.

**Contract**: Wstrzykiwalny zegar synchronizuje się z serverInstantUtc. Pomocniczy timer sprawdza zmianę warszawskiej daty co 60 sekund w widocznej karcie; visibilitychange i focus sprawdzają ją natychmiast. Po zmianie dnia oznaczyć poprzedni stan datą i nieaktualnością do sukcesu pobrania. Równoległe odpowiedzi obsłużyć identyfikatorem żądania/abort, bez cofania nowszej daty. Nie odświeżać całej strony kosztem otwartego formularza. Pieniądze formatować ze stringów dokładnie, bez utraty groszy przy dużych kwotach. Brak CPI, stary wynik, błąd pobrania i pusta lista mają odrębne komunikaty.

### Success Criteria:

#### Automated Verification:

- Formaty, zegar i stany odświeżenia przechodzą testy: `npm run test:portfolio-ui`.
- Lint, typy i dotychczasowe testy przechodzą: `npm run verify:cloudflare`.

#### Manual Verification:

- W przeglądarce odebrano dodanie każdego typu, walidację pól, zachowanie danych po błędzie, pending, klawiaturę oraz widok mobilny.
- W przeglądarce odebrano zakup z dzisiaj, brak CPI, koniec emisji oraz zmianę daty i powrót do uśpionej karty bez podpisania starego wyniku jako dzisiejszego.

**Implementation Note**: Po testach automatycznych zatrzymaj fazę na odbiór jej kryteriów ręcznych. Wyników kontroli i zgody nie domniemuj; kolejną fazę rozpocznij po odbiorze.

## Phase 5: Odbiór na preview

### Overview

Potwierdzić pełny przebieg w odizolowanym środowisku oraz zgodność finansową bez otwierania produkcji.

### Changes Required:

#### 1. Weryfikacja i przekazanie

**File**: `context/changes/add-purchase-with-current-interest/verification.md`, `docs/reference/contract-surfaces.md`, `package.json`, `scripts/test-purchases.mjs`

**Intent**: Zebrać dowody kryteriów S-01 i udokumentować kontrakty dla kolejnych etapów.

**Contract**: Raport mapuje wymagania S-01/PRD na testy, środowisko, commit i wyniki. Dodaje nazwane API/RPC, format danych i zasady wersjonowania do rejestru kontraktów. Preview wariant testu używa wyłącznie istniejącego stałego projektu preview i syntetycznych kont; test auth w przeglądarce potwierdza Google. Właściciel dostarcza prywatne odniesienie PKO poza repo; zapisać wyłącznie anonimowy werdykt i datę, osobno dla kapitału i odsetek.

#### 2. Wydanie preview i bezpieczne zatrzymanie

**File**: `context/changes/add-purchase-with-current-interest/verification.md`, `context/deployment/deploy-plan.md`

**Intent**: Wykorzystać istniejącą procedurę wdrożeń, rozdzielając migrację bazy od wydania aplikacji.

**Contract**: Przed zdalną mutacją sprawdzić bieżący cel i schemat preview, rozpisaną migrację oraz dostęp. Przed merge/push do master przedstawić diff i wynik kontroli, ponieważ uruchamia to Builds dla obu środowisk. Stosować istniejące bramki release; ten plan nie stanowi zgody na produkcyjną migrację ani publiczne otwarcie. Migracja jest addytywna; rollback kodu pozostawia nowe nullable pola, indeks i RPC, nie usuwa zakupów. Wadliwy pakiet danych cofnąć zgodnym wydaniem; GET przelicza wynik bieżącym kodem i jawnie podaje wersję. Nie wykonywać destrukcyjnego resetu bazy.

### Success Criteria:

#### Automated Verification:

- Pełne lokalne sprawdzenia przechodzą: `npm run validate:inflation-history`, `npm run validate:bond-references`, `npm run test:bonds`, `npm run test:bonds:workerd`, `npm run test:purchases:unit`, `npm run test:portfolio-ui`, `npm run verify:cloudflare`.
- Po migracji preview izolacja i nowe RPC przechodzą na syntetycznych kontach: `npm run test:rls:preview` oraz `npm run test:purchases:preview`.

#### Manual Verification:

- Na preview odebrano Google, dodanie i ponowne logowanie z trwałą prywatną listą, dostęp z drugiego urządzenia oraz brak dostępu anon i drugiego konta.
- Odebrano porównanie PKO osobno dla kapitału i odsetek tych samych zakupów i dnia, z błędem najwyżej 0,1% lub dokładnym zerem przy zerowym odniesieniu; dane prywatne pozostały poza repo.

**Implementation Note**: Po testach automatycznych zatrzymaj fazę na odbiór jej kryteriów ręcznych. Wyników kontroli i zgody nie domniemuj; kolejną fazę rozpocznij po odbiorze.

## Testing Strategy

### Unit Tests:

Fixture F-01 jest wejściem do produkcyjnego silnika i konwersji dat w Node oraz lokalnym workerd. Dodatkowe przypadki sprawdzają walidację emisji/dat, precyzję stóp, duże quantity, dokładne formatowanie kwot, brakujący CPI i brak potrzeby CPI nowego okresu przy a=0. Testy UI skupiają się na ryzykownych stanach zegara, ponowień i błędów, bez snapshotów powielających markup.

### Integration Tests:

Lokalny Supabase i rzeczywista aplikacja workerd sprawdzają transakcję RPC, dwa konkurencyjne żądania, niepewny transport, 401/403/400/409/415/500, listę powyżej 1000 rekordów i izolację dwóch kont. Do testów można wstrzyknąć provider CPI i zegar w warstwie modułu/harnessu; nie dodawać produkcyjnego parametru API wybierającego fikcyjną datę lub dane. Fixture są syntetyczne i sprzątane w finally. Nie uruchamiać skróconego TTL sesji, jeśli nowe testy nie wykazały potrzeby powtórzenia osobnego istniejącego testu sesji.

### Manual Testing Steps:

1. Sprawdzić pokrycie i pochodzenie historii CPI przed podłączeniem jej do wyników użytkownika.
2. Dodać ROS, EDO i ROD; sprawdzić kapitał, odsetki, kolejność i powrót po ponownym logowaniu.
3. Sprawdzić odrzucenie obcej emisji, przyszłej daty i dnia poza oknem sprzedaży oraz zachowanie pól po błędzie.
4. Zasymulować utratę odpowiedzi po zapisie, ponowić z tym samym kluczem, a następnie świadomie dodać identyczny zakup z nowym kluczem.
5. Sprawdzić brak CPI, zmianę dnia Warszawy, focus po uśpieniu karty i awarię odświeżenia przy otwartym formularzu.
6. Potwierdzić prywatność i zgodność PKO na preview według kryteriów fazy 5.

## Performance Considerations

Wycena zakupu przetwarza najwyżej okresy jego grupy, w bazowym katalogu 6, 10 lub 12 lat. W runtime nie ma zapytań do GUS ani zapytania bazy osobno dla każdego zakupu. Jedna odpowiedź listy zawiera komplet danych i kosztuje pamięć proporcjonalną do liczby zakupów; próba 1001 rekordów ma wykryć ciche ucięcie i praktyczne problemy runtime, nie dowodzić dowolnej skali. Jeśli przekroczone zostaną rzeczywiste limity środowiska, nie maskować tego pustą/częściową listą ani arbitralnym limitem produktu; wrócić do kontraktu transportu przed odbiorem fazy 3.

Dane i silnik są współdzielone między SSR a API. React dostaje gotowe kwoty; nie wykonuje BigInt obliczeń finansowych podczas renderu. Timer nie wysyła żądań co minutę, jeśli dzień się nie zmienił.

## Migration Notes

Migracja rozszerza istniejącą tabelę, zachowuje dane i aktualne polityki RLS. Stare rekordy bez snapshotu są wyceniane przy odczycie. Legacy dane spoza rzeczywistych okien nie są kasowane automatycznie; ich stan jest jawny. RLS test fixtures dostosować do katalogu, jeśli dotychczasowe parametry były hipotetyczne.

W pierwszej kolejności sprawdzić i zastosować migrację lokalnie. Preview jest osobnym krokiem realizacji po przeglądzie SQL i celu; produkcja pozostaje poza planem. Po wdrożeniu addytywnego schematu stary kod powinien nadal działać. Usunięcie funkcji/kolumn nie jest strategią rollbacku. Przed zastosowaniem migracji sprawdzić unikalny timestamp nazwy, nie kopiować placeholdera z planu.

Stan po zapisaniu planu: change.md ma `planned`, S-01 w roadmapie `planning`. Zgodnie z docs/github-workflow.md issue #2 pozostaje otwarte bez etykiety `status:*`; synchronizację zweryfikowano. Nie zmieniono globalnego konta GitHuba. Następne przejście statusu należy znów wykonać w kierunku roadmapa → GitHub.

## References

- Research: [research.md](research.md), w tym zakres inspekcji i ograniczenia środowisk zdalnych.
- Wymagania: `context/foundation/prd.md:56`, `context/foundation/prd.md:58`, `context/foundation/prd.md:81`, `context/foundation/roadmap.md:101`.
- Reguły i dane: `docs/reference/bond-calculation-rules.md:837`, `docs/reference/bond-calculation-rules.md:879`, `docs/reference/bond-calculation-rules.md:925`, `docs/reference/bond-calculation-cases.json`, `docs/reference/contract-surfaces.md:55`.
- Integracja: `supabase/migrations/20261117190000_create_purchases.sql`, `src/middleware.ts`, `src/lib/supabase.ts`, `scripts/security-test-support.mjs`.
- Konwencje: `AGENTS.md`, `docs/github-workflow.md`, `context/foundation/lessons.md`. Bez nowego lodash; po odbiorze aktualizować bieżące opisy przekazania, bez przepisywania archiwum.
- [GUS, publikacja za wrzesień 2015](https://stat.gov.pl/obszary-tematyczne/ceny-handel/wskazniki-cen/wskazniki-cen-towarow-i-uslug-konsumpcyjnych-we-wrzesniu-2015-r-%2C2%2C46.html), data 15.10.2015 i właściwa seria YoY 99,2.
- [GUS, datowany materiał z lutego 2025](https://ssgk.stat.gov.pl/02.2025/Ceny_towarow_i_uslug_konsumpcyjnych.html), zachowany pierwotny styczniowy indeks 105,3. To kontrola punktowa ścieżki danych, nie pozyskanie całej historii.
- [PostgREST, transakcje](https://docs.postgrest.org/en/stable/references/transactions.html), transakcyjna granica żądania RPC.
- [PostgreSQL 17, izolacja transakcji](https://www.postgresql.org/docs/17/transaction-iso.html), zachowanie ON CONFLICT DO NOTHING i kolejnych instrukcji przy Read Committed.
- [PostgreSQL 17, numeric](https://www.postgresql.org/docs/17/datatype-numeric.html), dokładne typy dziesiętne, oraz [funkcje JSON](https://www.postgresql.org/docs/17/functions-json.html), jawne rozróżnienie stringów i liczb przy serializacji.

## Progress

### Phase 1: Dane odniesienia

#### Automated

- [x] 1.1 Katalog zgadza się z bieżącym rejestrem: `node scripts/build-bond-issues.mjs --check`. — bcd1ae2
- [x] 1.2 Historia i mapowanie okresów przechodzą kontrolę: `npm run validate:inflation-history`. — bcd1ae2
- [x] 1.3 Kontrakt F-01 pozostaje poprawny: `npm run validate:bond-references`. — bcd1ae2

#### Manual

- [x] 1.4 Odebrano raport pokrycia CPI z dowodami źródeł; sprawdzono dolną granicę, rewizje styczniowe D8 oraz ostatni wymagany okres. — bcd1ae2

### Phase 2: Silnik wyceny

#### Automated

- [x] 2.1 Silnik przechodzi przypadki F-01 i walidację granic wejścia: `npm run test:bonds`. — abea28f
- [x] 2.2 Ten sam silnik i konwersja UTC przechodzą przypadki F-01 w lokalnym workerd: `npm run test:bonds:workerd`. — abea28f
- [x] 2.3 Lint, typy i dotychczasowe testy przechodzą: `npm run verify:cloudflare`. — abea28f

#### Manual

- [x] 2.4 Odebrano wyniki silnika dla wszystkich grup; brak CPI, zaokrąglenie na sztukę i zatrzymanie po końcu są jawnie rozróżnione. — abea28f

### Phase 3: Baza i API

#### Automated

- [x] 3.1 Migracja stosuje się do lokalnej bazy bez resetowania danych: `npx supabase migration up`. — e8bdb9b
- [x] 3.2 Walidacja i kontrakty odpowiedzi przechodzą: `npm run test:purchases:unit`. — e8bdb9b
- [x] 3.3 Atomowość, ponowienia, pełna lista i izolacja przechodzą w uruchomionym local: `npm run test:purchases:local` oraz `npm run test:rls:local`. — e8bdb9b
- [x] 3.4 Lint, typy i dotychczasowe testy przechodzą: `npm run verify:cloudflare`. — e8bdb9b

#### Manual

- [x] 3.5 Odebrano kontrakt API i próbę błędu/ponowienia bez podwójnego zapisu; potwierdzono, że klucz uprzywilejowany nie trafił do aplikacji. — e8bdb9b

### Phase 4: Interfejs

#### Automated

- [x] 4.1 Formaty, zegar i stany odświeżenia przechodzą testy: `npm run test:portfolio-ui`. — e017025
- [x] 4.2 Lint, typy i dotychczasowe testy przechodzą: `npm run verify:cloudflare`. — e017025

#### Manual

- [x] 4.3 W przeglądarce odebrano dodanie każdego typu, walidację pól, zachowanie danych po błędzie, pending, klawiaturę oraz widok mobilny. — e017025
- [x] 4.4 W przeglądarce odebrano zakup z dzisiaj, brak CPI, koniec emisji oraz zmianę daty i powrót do uśpionej karty bez podpisania starego wyniku jako dzisiejszego. — e017025

### Phase 5: Odbiór na preview

#### Automated

- [x] 5.1 Pełne lokalne sprawdzenia przechodzą: `npm run validate:inflation-history`, `npm run validate:bond-references`, `npm run test:bonds`, `npm run test:bonds:workerd`, `npm run test:purchases:unit`, `npm run test:portfolio-ui`, `npm run verify:cloudflare`. — f2c431e
- [x] 5.2 Po migracji preview izolacja i nowe RPC przechodzą na syntetycznych kontach: `npm run test:rls:preview` oraz `npm run test:purchases:preview`. — f2c431e

#### Manual

- [x] 5.3 Na preview odebrano Google, dodanie i ponowne logowanie z trwałą prywatną listą, dostęp z drugiego urządzenia oraz brak dostępu anon i drugiego konta. — f2c431e
- [x] 5.4 Odebrano porównanie PKO osobno dla kapitału i odsetek tych samych zakupów i dnia, z błędem najwyżej 0,1% lub dokładnym zerem przy zerowym odniesieniu; dane prywatne pozostały poza repo. — f2c431e
