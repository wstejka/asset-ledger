# S-07. Automatycznie aktualny katalog emisji

## Overview

Zastąpić katalog ROS, EDO i ROD dołączony do aplikacji katalogiem w Supabase. Osobny Worker codziennie sprawdzi oficjalne źródła i udostępni każdą zweryfikowaną emisję. Ten sam katalog posłuży do wyboru i zapisu zakupu oraz do wyceny. [FR-008](../../foundation/prd.md#L66) · [Issue #10](https://github.com/wstejka/asset-ledger/issues/10)

## Current State Analysis

JSON zawiera 389 emisji z oknami sprzedaży, grupami i źródłami. Nie zawiera zweryfikowanej stopy pierwszego roku ani marży. Silnik używa stawek z zapisu zakupu oraz terminu z katalogu. Formularz, app SSR/API i Worker S-05 mają zależność od statycznego lookupu. W bazie własne wiersze można dziś zapisać bezpośrednio pod RLS, a kod emisji jest sprawdzany składniowo. [Research](research.md) · [Generator](../../../scripts/build-bond-issues.mjs#L10) · [Silnik](../../../src/lib/bonds/calculate.ts#L16) · [Granty zakupów](../../../supabase/migrations/20261117190000_create_purchases.sql#L20)

## Desired End State

Można dodać lub edytować zakup historycznej emisji i zapisać zakup nowej po imporcie bez wdrażania aplikacji na nowo. Zatwierdzone stawki wstępnie uzupełniają formularz dodawania i pozostają edytowalne. Wyceny zapisu, SSR/GET oraz S-05 zgadzają się dla danej daty i zestawu CPI. Ponowienie importu nie tworzy duplikatu. Konflikt, brak listu i pominięty miesiąc mają trwały wynik pozwalający na odzyskanie.

### Key Discoveries:

- Oficjalna bieżąca oferta MF linkuje do PDF dla trzech sprawdzonych emisji listopadowych. Komunikat o sprzedaży opublikowano przed początkiem tego miesiąca. Brak oficjalnej gwarancji dnia publikacji uzasadnia codzienne sprawdzenie i nadrabianie luk. [Oferta MF](https://www.gov.pl/web/finanse/biezaca-oferta2) · [Komunikat listopadowy](https://www.obligacjeskarbowe.pl/komunikaty/z-dniem-1-listopada-2026-r-rozpoczyna-sie-sprzedaz-obligacji/)
- Wstępna próba techniczna z `unpdf` 2.2.1 w lokalnym workerd odczytała pozycje tekstu z oficjalnych listów EDO1136, ROS1132 i ROD1138. Obecne są daty, stawki i podstawa CPI, ale liniowa ekstrakcja gubi ułożenie części wzorów. Potwierdzenie pełnej zgodności jest osobnym kryterium fazy 1. [Reguła nowych emisji F-01](../../../docs/reference/bond-calculation-rules.md#L405) · [unpdf](https://github.com/unjs/unpdf#extract-text)

## What We're NOT Doing

- Pełne wzbogacanie stawek historycznych, automatyczna aktualizacja zatwierdzonych warunków emisji i nowe grupy obliczeniowe są poza zakresem.
- Produkcyjna aktywacja harmonogramu jest częścią S-06. S-07 obejmuje próbę importu i wyceny na preview.

## Implementation Approach

Najpierw odtworzyć katalog w prywatnym schemacie i dowieść, że weryfikator rozpoznaje wymagane klauzule i wzory. Następnie dodać niezależny import, rejestr i odzyskiwanie. Przełączyć konsumentów na bazę razem z egzekwowaniem SQL. Odbiór z hostowanym cronem przeprowadzić dopiero na zgodnych wersjach. Fazy 1–2 mogą przebiegać w worktree S-07 równolegle do odbioru S-05. Integrację fazy 3 oprzeć na aktualnym, uzgodnionym kodzie S-05 i przed wspólnym wdrożeniem ponownie sprawdzić ścieżki zakupów, Workera i migracji po uwzględnieniu zmian z gałęzi S-05.

## Critical Implementation Details

### Kolejność odczytów i publikacji

Pobranie starego katalogu przed pobraniem zakupów pozwala zobaczyć nowszy zakup, którego rewizja nadal pasuje, i błędnie usunąć snapshot. Wczytać zatwierdzony katalog po odczycie odpowiadających mu zakupów w ścieżkach wyceny. Przy przyjętym modelu dopisywania kodów i niezmienności ich warunków zachowuje to zgodność. S-05 nadal potwierdza zestaw i rewizje przy zapisie. [S-05 Worker](../../../workers/jobs/index.ts#L121) · [Finalizator](../../../supabase/migrations/20261121153000_guard_valuation_freshness.sql#L54)

## Phase 1: Katalog i wzorzec weryfikacji

### Overview

Przygotować niezależną migrację oraz parser, którego zachowanie można sprawdzić na oficjalnych listach.

### Changes Required:

#### 1. Schemat i seed

**File** `supabase/migrations/<timestamp>_create_bond_catalog.sql`, `supabase/migrations/<timestamp>_seed_bond_catalog.sql`, `scripts/build-bond-issues.mjs`, `scripts/test-bond-catalog-data.mjs`, `package.json`

**Intent** Przenieść istniejący katalog do Supabase i wprowadzić kontrakt potrzebny importerowi i czytelnikom.

**Contract** Prywatny schemat `bond_catalog` z RLS przechowuje opublikowane emisje po unikalnym kodzie. Seed zachowuje dokładny stan zweryfikowanego JSON, klucze grup, terminy oraz wszystkie identyfikatory i ograniczenia źródeł. Nieznane stawki historyczne zapisuje jako `null`. Nie dopisuje fikcyjnego zera ani domyślnego modelu spoza F-01. Wiersz z nowego importu wymaga kodu, nazwy z listu, typu, rzeczywistego okna sprzedaży, terminu, grupy, dziesiętnych stawek i pochodzenia. Nazwą identyfikującą w UI pozostaje kod. Dla nowych emisji przechować także nazwę opisową z listu. Pochodzenie obejmuje URL, numer, datę i SHA-256 listu. Aktywne warunki istniejącego kodu są niezmienne w tym przebiegu. Kontrakt odczytu `get_bond_catalog()` zwraca pełną, uporządkowaną projekcję bieżących pozycji jako jeden wynik. Pola operacyjne i dowody importu nie wchodzą do publicznej projekcji formularza. Odczyt przyznać sesji `authenticated` i roli `asset_ledger_portfolio_job`. Osobna rola importera może wywoływać tylko przydzielone operacje katalogu i nie ma dostępu do zakupów ani zapisu CPI.

**Contract migracji** Import początkowy wykonuje się z przypiętej zawartości seedu, zachowując jego wersję, kod i pochodzenie. Przed egzekwowaniem katalogu w fazie 3 wykonać audyt liczby i kodów brakujących emisji na bazie po dotychczasowych migracjach. Dowody umieszczone w repozytorium zachowują wyłącznie agregaty i dane syntetyczne. Audyt nie usuwa ani nie poprawia zastanych zakupów.

#### 2. Weryfikator przyszłej emisji

**File** `workers/catalog/letters.ts`, `scripts/bond-catalog-letters.test.mjs`, `scripts/fixtures/bond-catalog-letters/`, `package.json`, `package-lock.json`

**Intent** Sprawdzić, czy z listu można bezpiecznie odczytać dane i potwierdzić zgodność z F-01, zanim import udostępni pozycje.

**Contract** Użyć przypiętego `unpdf` 2.2.1 do odczytu elementów wraz z pozycjami w workerd. Odczyt na trzech listopadowych listach przeszedł próbę lokalną. Tekst wzorów z załączników 2 i 3 częściowo używa znaków prywatnych i przy spłaszczeniu traci kolejność. Dowodem zgodności ma być porównanie wymaganych klauzul i rozpoznanego układu symboli ze sprawdzonym wzorcem grupy. Uwzględnić warunki z F-01, w tym roczną kapitalizację, okresy, podstawę i dolną granicę CPI, ustalenie i niezmienność stopy, liczbę dni i właściwe zaokrąglenia, oraz standardowe okno sprzedaży z odrębnej klauzuli. Dokument nieczytelny, niejednoznaczny lub spoza sprawdzonych grup trafia do przeglądu z powodem. Przegląd nie stanowi mechanizmu obejścia kontroli. Dla rzeczywiście nowego modelu potrzebne są nowe dane referencyjne i uzgodniona zmiana modelu wyceny. Przejście dodatnich i ujemnych prób formuł jest warunkiem wejścia w fazę 2. [Wymóg F-01](../../../docs/reference/bond-calculation-rules.md#L405) · [unpdf](https://github.com/unjs/unpdf#extract-text)

### Success Criteria:

#### Automated Verification:

- Odczyt i migracja na izolowanej bazie zachowują 389 pozycji seedu, ich dokładne terminy, źródła i wyjątki. Powtórzony seed niczego nie zmienia. Test grantów potwierdza odczyt aplikacji i roli S-05 oraz brak zapisu katalogu przez sesję aplikacji i rolę S-05 oraz brak dostępu importera do danych portfela. Przechodzą `npm run test:catalog:data` i `npm run test:reference-data`.
- `npm run test:catalog:letters` uruchamia parser w lokalnym workerd na sprawdzonych listach EDO1136, ROS1132 i ROD1138. Potwierdza warunki i przypisanie grup, a zmieniony operator, indeks, mianownik ACT, granica deflacji, reguła zaokrąglenia, niezgodna data sprzedaży lub brak fragmentu blokują weryfikację.

#### Manual Verification:

- Właściciel przegląda porównanie listów i wzorów z F-01, dowody zachowania wyjątków historycznych oraz sposób raportowania istniejących zakupów z nieznaną emisją.

**Implementation Note** Po automatycznych sprawdzeniach uzyskać ręczne potwierdzenie fazy przed rozpoczęciem kolejnej.

## Phase 2: Cykliczny import i odzyskiwanie

### Overview

Pobierać i zatwierdzać nowe emisje cyklicznie oraz odzyskać pominięty miesiąc na żądanie operatora.

### Changes Required:

#### 1. Źródła i czas

**File** `workers/catalog/{index,source,import}.ts`, `workers/catalog/wrangler.jsonc`, `workers/catalog/.dev.vars.example`

**Intent** Sprawdzać codziennie brakujące emisje nowego miesiąca bez uzależniania aktualizacji portfela od tego przebiegu.

**Contract** Osobny Worker `asset-ledger-catalog` i jego odpowiednik preview. Docelowy cron `0 6 * * *` UTC, czyli 07:00 zimą i 08:00 latem w Warszawie. Miesiąc bieżący i następny wyprowadzać z nominalnej chwili zdarzenia w Europe/Warsaw. W konfiguracji repo cron pozostaje pusty do kontrolowanej próby, a uruchomienie stałe należy do S-06. Czytać oficjalną [bieżącą ofertę MF](https://www.gov.pl/web/finanse/biezaca-oferta2) z odnośnikami do załączników oraz [aktualności na stronie Obligacji Skarbowych](https://www.obligacjeskarbowe.pl/) jako wczesny sygnał. Odczytać miesiąc i kody z właściwej oferty lub komunikatu. Wczesną zapowiedź dopasować do [strony listu danej emisji](https://www.obligacjeskarbowe.pl/listy-emisyjne/?id=edo1136). List odczytać z odnośnika, sprawdzić źródło i zgodność tożsamości, także gdy URL ma nieprzezroczysty identyfikator. Okno sprzedaży pochodzi z klauzuli standardowej sprzedaży. Aktualna oferta starszego miesiąca nie jest dowodem sprzeczności z zapowiedzią kolejnego. Jeśli dokumentu dla zapowiedzi jeszcze nie ma, odnotować oczekiwanie i ponowić następnego dnia. Ograniczyć czas i rozmiar odpowiedzi, liczbę odnośników i ponowienia, sprawdzać host, końcowy URL i typ odpowiedzi, weryfikować PDF nawet bez rozszerzenia w adresie. Prawidłowo rozpoznana strona bez przyszłej oferty daje oczekiwanie, a nieczytelna lub niespójna strona daje błąd źródła.

#### 2. Idempotencja i stan odzyskiwania

**File** `supabase/migrations/<timestamp>_bond_catalog_import_runs.sql`, `workers/catalog/import.ts`, `scripts/import-bond-catalog.mjs`, `scripts/test-bond-catalog-import.mjs`, `package.json`

**Intent** Publikować poprawne rekordy bez duplikatów, zachować ślad nierozwiązanych spraw i umożliwić odzyskanie konkretnego miesiąca.

**Contract** Trwały rejestr rozróżnia okno, próbę, wynik źródła i wynik pozycji. Pozytywna weryfikacja publikuje każdą emisję osobno. Brak listu lub nieobsługiwany wzór jednej serii nie blokuje pozostałych. W ramach pojedynczej transakcji sprawdzić istniejący kod, dołączyć dowód i utrwalić wynik pozycji. Identyczne zweryfikowane warunki to brak zmian. Nowsza treść o tych samych warunkach może być dołączona jako dowód bez zmiany opublikowanych danych. Zmiana terminu, stawki, zasad lub okna sprzedaży dla opublikowanego kodu zapisuje konflikt z dowodem do przeglądu i zachowuje aktywne warunki. Bez automatycznego ich nadpisania. Równoległe i ponowione importy mają ten sam efekt dzięki ograniczeniu unikalności i atomowemu porównaniu po konflikcie.

**Contract odzyskiwania** Dla miesięcy po ostatnim miesiącu seedu utworzyć obserwowalny stan pokrycia przy przejściu miesiąca, także jeśli pominięto cron i bieżąca oferta przeskoczyła niezbadany miesiąc. Dla znanego miesiąca porównać z listą ogłoszonych kodów. Brak wiarygodnej informacji o ofercie oznaczyć jako lukę do wyjaśnienia. Rozpoznane braki bieżącego i następnego miesiąca ponawiać w cyklu. Dla starszej luki użyć lokalnego polecenia `npm run import:catalog -- --month YYYY-MM --letter <oficjalny-URL>`; polecenie jest wielokrotnie uruchamialne, waliduje oczekiwany miesiąc lub udokumentowane nakładające się okno i korzysta z tych samych reguł oraz uprawnień publikacji. Domyślnie pokazuje wynik walidacji, a zapis wymaga jawnego `--apply`, dopasowania projektu i roli importera. Harmonogram i tryb operatorski nie korzystają z rejestru ani heartbeat S-05. Nie udostępniać endpointu HTTP do uruchamiania importu.

### Success Criteria:

#### Automated Verification:

- `npm run test:catalog:import` w workerd i na izolowanym Supabase potwierdza odkrycie wczesnej zapowiedzi, późniejsze pojawienie się listu i publikację wyłącznie zweryfikowanych emisji. Powtórzenie i równoległe uruchomienie dają po jednym rekordzie, a zmieniona treść tego samego kodu zapisuje konflikt bez modyfikacji opublikowanej pozycji.
- `npm run test:catalog:import` odróżnia oczekiwanie na następny miesiąc, brak zmian, brakującą emisję, zmianę formatu i awarię źródła. Wykrywa pominięty miesiąc po zmianie oferty, a import operatorski odzyskuje wskazaną pozycję z oficjalnego listu przez te same kontrole.

#### Manual Verification:

- Właściciel sprawdza instrukcję odzyskiwania i potwierdza w rejestrze, że wiadomo, której emisji dotyczy oczekiwanie, brak dokumentu lub konflikt.

**Implementation Note** Po automatycznych sprawdzeniach uzyskać ręczne potwierdzenie fazy przed rozpoczęciem kolejnej.

## Phase 3: Integracja aplikacji i S-05

### Overview

Zastąpić JSON na ścieżkach używanych przez klientów i S-05 oraz domknąć zapis bezpośredni w SQL.

### Changes Required:

#### 1. Walidacja i wyceny

**File** `src/lib/bonds/{catalog,validation,calculate}.ts`, `src/lib/{purchase-api,purchase-validation}.ts`, `src/lib/services/purchases.ts`, `src/types.ts`, `workers/jobs/index.ts`, `docs/reference/contract-surfaces.md`

**Intent** Przełączyć formularz, API, SSR/GET i dzienne wyceny na wspólne zatwierdzone informacje, zachowując istniejący model wyceny.

**Contract** Jeden jawnie przekazywany, zweryfikowany lookup na operację i brak sieci w silniku. POST i PATCH używają tego samego lookupu do walidacji i obliczenia zapisu. SSR i GET pobierają zakupione pozycje przed odczytem katalogu wykorzystywanego do wyceny. S-05 pobiera wszystkie strony wejść przed odczytem wspólnego katalogu dla tej próby i zachowuje kontrolę zestawu wejść oraz rewizji podczas publikacji. W scenariuszu gdy kupno nastąpi po pobraniu ostatniej strony, finalizator nadal odrzuca niepełny zestaw i pozwala na obecne ograniczone ponowienie. Niepoprawny lub niedostępny odczyt katalogu oznacza błąd operacyjny bez publikacji snapshotów, a nie nieznaną emisję. Potwierdzony brak pojedynczego kodu po prawidłowym odczycie zachowuje istniejące zachowanie dla nieprawidłowych danych historycznych. Zachować stawki zapisane w zakupie, dzień warszawski, kalkulację, wersję silnika, znaczenie wersji CPI, egzekwowanie sesji, Origin, ochronę świeżości CPI i oryginalną odpowiedź replay. JSON służy do seedu i deterministycznych testów, a w aplikacji, formularzu i Workerze S-05 produkcyjny odczyt pochodzi z bazy.

#### 2. Egzekwowanie członkostwa w katalogu

**File** `supabase/migrations/<timestamp>_check_purchase_catalog_membership.sql`, `scripts/test-bond-catalog-data.mjs`, `scripts/purchase-edit-rpcs.mjs`

**Intent** Egzekwować ten sam zbiór kodów również dla bezpośrednich zapisów uwierzytelnionych przez Data API.

**Contract** Po audycie istniejących zakupów dodać wąską kontrolę dla faktycznie wstawionych rekordów oraz zmian pary `(bond_type, issue)`. Odrzucić kod nieobecny w zatwierdzonym katalogu. Istniejące wiersze spoza katalogu zachowują dane i możliwość zapisu innych pól w SQL zgodnie z dotychczasowymi grantami. Zachować invoker RPC, właścicielski RLS i ochronę snapshotów. Sprawdzenie po skutecznym INSERT zachowuje ścieżkę `ON CONFLICT DO NOTHING` dla istniejącego identyfikatora żądania. Powtórka z pierwotnymi danymi nie tworzy rekordu, a zmienione dane pod tym samym kluczem dają konflikt. Kontrola członkostwa nie zastępuje aplikacyjnych reguł dat.

#### 3. Formularz i odświeżenie

**File** `src/pages/dashboard.astro`, `src/lib/portfolio-client.ts`, `src/components/hooks/usePortfolio.ts`, `src/components/portfolio/{Portfolio,PurchaseForm}.tsx`, `scripts/portfolio-ui.test.mjs`, `scripts/test-bond-catalog-integration.mjs`

**Intent** Umożliwić wybór zweryfikowanej emisji i zapis bez nowego buildu aplikacji.

**Contract** Sesyjny SSR i `GET /api/purchases` przekazują tę samą minimalną projekcję katalogu dla wyboru, reguł dat i stawek formularza. Używać istniejącego odświeżenia przy otwarciu formularza, zachowując prywatny cache i rozróżnienie między błędem odczytu a sesją. Brak wiarygodnego katalogu blokuje rozpoczęcie nowego zapisu z tym formularzem i daje możliwość ponowienia odczytu. Istniejąca niepewna próba zachowuje ten sam klucz i pola. W nowym zakupie świadomy wybór innego rozpoznanego kodu zastępuje wartości domyślne poprzedniego kodu. Przy brakujących stawkach nowo wybranej emisji pola są puste. Odświeżenie katalogu dla tego samego wyboru nie nadpisuje szkicu. W edycji zainicjować wartości z zakupu i pozostawić stawki do świadomej edycji, również przy zmianie kodu. Walidacja klienta, datalist i uzgodnienie niepewnego PATCH używają projekcji z bazy. Zakup z przyszłą datą nadal odrzuca walidacja, nawet jeśli kod przyszłej sprzedaży już jest w katalogu.

### Success Criteria:

#### Automated Verification:

- `npm run test:catalog:integration` na połączonym schemacie S-05 i S-07 odrzuca nowy zapis nieznanego kodu i podmianę kodu w SQL, zachowuje starszy wiersz przy edycji bez zmiany tożsamości i zwraca oryginalny rezultat ponowionego POST. Rzeczywiste SSR, GET, POST, PATCH i Worker wycen obsługują tę samą nową emisję obecną wyłącznie w bazie.
- `npm run test:catalog:integration` sprawdza zakup powstały podczas pobierania stron przez S-05, awarię odczytu katalogu bez wyczyszczenia snapshotów oraz zachowanie blokady rewizji, granicy dnia i aktualności CPI. Przechodzą także `npm run test:bonds`, `npm run test:bonds:workerd`, `npm run test:purchases:unit`, `npm run test:portfolio-ui` i `npm run verify:cloudflare`.

#### Manual Verification:

- Właściciel dodaje zakup historyczny i zakup z nowej emisji. Potwierdza ręczne stawki dla historycznej pozycji, edytowalne wartości domyślne dla nowej i zachowanie zapisanych stawek przy otwarciu edycji.

**Implementation Note** Po automatycznych sprawdzeniach uzyskać ręczne potwierdzenie fazy przed rozpoczęciem kolejnej.

## Phase 4: Próba preview i przełączenie

### Overview

Odtworzyć pełny przepływ w chronionym środowisku i zapisać zgodną ścieżkę przywrócenia.

### Changes Required:

#### 1. Odbiór i zgodność wersji

**File** `context/deployment/deploy-plan.md`, `workers/catalog/wrangler.jsonc`, `context/changes/automatically-current-bond-catalog/verification.md`

**Intent** Udowodnić działanie harmonogramu i integrację zamkniętego preview bez zmiany konfiguracji S-05 w trakcie jego odbioru.

**Contract** Użyć wspólnego preview dopiero po sprzątnięciu próby S-05 lub użyć odizolowanej pary instancji z osobnymi danymi. Zweryfikować migracje oraz dry-run obu docelowych konfiguracji. Najpierw zastosować migracje i potwierdzić seed. Przed dopuszczeniem nowych kodów potwierdzić wdrożone wersje aplikacji i Workera S-05 odczytujące katalog w bazie. Do tego momentu zarówno harmonogram, jak i zapis przez import operatorski pozostają wyłączone na docelowej bazie. Worker katalogu ma oddzielny harmonogram, sekrety i tożsamość, z wyłączonymi `workers.dev`, adresami wersji i bez publicznych tras. Dopuścić tymczasowe uruchomienie wyłącznie w preview. Na rzeczywistej ofercie sprawdzić łańcuch odkrycia i odczyt listów. Na kontrolowanej emisji spoza seedu w odizolowanym preview sprawdzić publikację, zapis, brak duplikatu, późniejszą wycenę S-05 oraz odzyskanie po przerwie. Jeśli nie ma nowej emisji oficjalnej, potwierdzić testową ścieżkę na kontrolowanym wejściu dostępnym wyłącznie w wersji próbnej, przy uprzedniej kontroli docelowej bazy i danych syntetycznych. Wersja wdrożeniowa nie zawiera danych testowych ani próbnego wyzwalacza. Po próbie opróżnić harmonogram, usunąć tymczasowe sekrety i potwierdzić konfigurację odczytem. Utrwalić dowody użytych migracji, wersji i przebiegów oraz instrukcję odtworzenia po pominięciu miesiąca. Końcowe uruchomienie produkcyjne pozostawić S-06.

#### 2. Punkt powrotu

**File** `context/deployment/deploy-plan.md`, `context/changes/automatically-current-bond-catalog/verification.md`

**Intent** Zachować wyceny po cofnięciu aplikacji lub importera.

**Contract** Przed włączeniem importu zapisać działającą parę wersji aplikacji i Workera S-05 zgodną z bazą. Od pierwszej publikacji kodu spoza seedu można zatrzymać import i wrócić do tej zgodnej pary, zachowując dane katalogu, zakupy i obowiązujące uprawnienia. Powrót do JSON jest dopuszczalny przed udostępnieniem kodu spoza seedu. Od tego momentu taki zakup może już trafić do bazy, także bezpośrednio przez Data API podczas zmiany wersji. Przy zmianie wersji potwierdzić kompatybilność migracji i brak nieplanowanego uruchomienia zadań.

### Success Criteria:

#### Automated Verification:

- Odczyt konfiguracji i trwałego rejestru potwierdza rzeczywiste uruchomienie katalogu przez cron w preview, wyniki pobrań z oficjalnych źródeł oraz brak publicznego wyzwalacza. Po przywróceniu ustawień katalogowy harmonogram jest pusty, a dostępy użyte wyłącznie do próby są usunięte.
- Na odizolowanym preview potwierdzono wdrożenie zgodnych wersji aplikacji i Workera S-05 przed publikacją próbnej emisji, zakup oraz dzienną wycenę dla tej pozycji i poprawny odczyt po próbie rollbacku do zgodnej pary.

#### Manual Verification:

- Właściciel potwierdza przebieg od wyboru emisji obecnej wyłącznie w bazie do zgodnej wyceny w widoku i w dziennym zadaniu, a także czytelność instrukcji odzyskiwania bez kasowania zakupów.

**Implementation Note** Po automatycznych sprawdzeniach uzyskać ręczne potwierdzenie fazy.

## Testing Strategy

### Unit Tests:

- Pokryć rozpoznawanie oferty, miesiąca i kandydata, granicę miesiąca w Europe/Warsaw, dopasowywanie okna sprzedaży, kanonizację dziesiętną, rozpoznanie postanowień i wzorów oraz decyzje formularza po zmianie kodu.
- Pokryć cofnięty lub niepełny zestaw danych źródłowych, brak publikacji, różnicę warunków tego samego kodu, pusty historyczny domyślny input oraz ochronę nadpisania szkicu przy odświeżeniu.

### Integration Tests:

- Użyć nadzorowanego uruchomienia workerd i izolowanego Supabase zgodnie z istniejącymi runnerami. Użyć wydzielonych danych syntetycznych i osobnych uprawnień zadań. Rozdzielić lokalne projekty i porty albo wykonać zestawy S-05 i S-07 kolejno. [Supervisor](../../../scripts/local-process-supervisor.mjs) · [S-05 integration](../../../scripts/test-portfolio-jobs.mjs#L267)
- Potwierdzić migrację z wierszem historycznym, brak dostępu anonimowego oraz wzajemną izolację ról zadań. W teście replay zmienić datę i kwotę przekazanego przeliczenia i sprawdzić pierwotny wynik, ten sam identyfikator i pojedynczy wiersz.
- Przepuścić tę samą nową emisję przez import, wybór, POST, PATCH, SSR, GET i S-05. Atrapę publikacji i zegara wstrzyknąć w testach, bez parametrów testowych w produkcyjnych endpointach.

### Manual Testing Steps:

1. Odczytać aktualne oficjalne listy i wynik próby katalogu w preview.
2. Zobaczyć zapis historycznej i nowej emisji z poprawnymi stawkami i wyceną na dzień warszawski.
3. Przejść odzyskanie luki, cofnięcie do wersji zgodnych z katalogiem oraz przywrócenie pustego harmonogramu preview.

## Performance Considerations

Pobierać katalog raz na operację wyceny lub odpowiedź listy. Jedna zwarta projekcja przechodzi w SSR i GET bez osobnej serii zapytań na zakupy. W fazie 3 sprawdzić jej rozmiar i brak obcięcia na próbce powyżej domyślnego limitu Data API. Ograniczyć pamięć, rozmiar wejść, pracę na PDF i liczbę ponowień na jedno uruchomienie. W fazach 1 i 4 udokumentować rozmiar bundla, czas, subrequesty i użycie zasobów dla reprezentatywnej oferty. Wstępna lokalna próbka potwierdziła ekstrakcję, a koszty docelowego importera i żywy fetch podlegają weryfikacji.

## Migration Notes

Stosować addytywne migracje w kolejności po S-05. Rejestrować brakujące historyczne kody bez zmiany zachowanych zakupów i sprawdzić je przed uruchomieniem kontroli zapisów. Publikację nowej emisji uruchomić po odczycie katalogu przez wdrożoną aplikację i Worker wycen. Od pierwszego udostępnienia kodu spoza seedu zatrzymanie importu lub wycofanie wdrożenia zachowuje katalog i zgodne odczyty zakupów.

## References

- [Research](research.md) · [Roadmapa S-07](../../foundation/roadmap.md#L185) · [Issue #10](https://github.com/wstejka/asset-ledger/issues/10)
- [Reguły i dowody F-01](../../../docs/reference/bond-calculation-rules.md#L405) · [Kontrakty zakupów i zadań](../../../docs/reference/contract-surfaces.md#L53)
- [Plan S-05](../../archive/2026-11-21-automatically-current-portfolio/plan.md) · [Próba preview S-05](../../deployment/deploy-plan.md#s-05-preview-cron-rehearsal)

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles.

### Phase 1: Katalog i wzorzec weryfikacji

#### Automated

- [x] 1.1 Odczyt i migracja na izolowanej bazie zachowują 389 pozycji seedu, ich dokładne terminy, źródła i wyjątki. Powtórzony seed niczego nie zmienia. Test grantów potwierdza odczyt aplikacji i roli S-05 oraz brak zapisu katalogu przez sesję aplikacji i rolę S-05 oraz brak dostępu importera do danych portfela. Przechodzą `npm run test:catalog:data` i `npm run test:reference-data`. — aefb6f2
- [x] 1.2 `npm run test:catalog:letters` uruchamia parser w lokalnym workerd na sprawdzonych listach EDO1136, ROS1132 i ROD1138. Potwierdza warunki i przypisanie grup, a zmieniony operator, indeks, mianownik ACT, granica deflacji, reguła zaokrąglenia, niezgodna data sprzedaży lub brak fragmentu blokują weryfikację. — aefb6f2

#### Manual

- [x] 1.3 Właściciel przegląda porównanie listów i wzorów z F-01, dowody zachowania wyjątków historycznych oraz sposób raportowania istniejących zakupów z nieznaną emisją. — aefb6f2

### Phase 2: Cykliczny import i odzyskiwanie

#### Automated

- [x] 2.1 `npm run test:catalog:import` w workerd i na izolowanym Supabase potwierdza odkrycie wczesnej zapowiedzi, późniejsze pojawienie się listu i publikację wyłącznie zweryfikowanych emisji. Powtórzenie i równoległe uruchomienie dają po jednym rekordzie, a zmieniona treść tego samego kodu zapisuje konflikt bez modyfikacji opublikowanej pozycji. — a888810
- [x] 2.2 `npm run test:catalog:import` odróżnia oczekiwanie na następny miesiąc, brak zmian, brakującą emisję, zmianę formatu i awarię źródła. Wykrywa pominięty miesiąc po zmianie oferty, a import operatorski odzyskuje wskazaną pozycję z oficjalnego listu przez te same kontrole. — a888810

#### Manual

- [x] 2.3 Właściciel sprawdza instrukcję odzyskiwania i potwierdza w rejestrze, że wiadomo, której emisji dotyczy oczekiwanie, brak dokumentu lub konflikt.

### Phase 3: Integracja aplikacji i S-05

#### Automated

- [x] 3.1 `npm run test:catalog:integration` na połączonym schemacie S-05 i S-07 odrzuca nowy zapis nieznanego kodu i podmianę kodu w SQL, zachowuje starszy wiersz przy edycji bez zmiany tożsamości i zwraca oryginalny rezultat ponowionego POST. Rzeczywiste SSR, GET, POST, PATCH i Worker wycen obsługują tę samą nową emisję obecną wyłącznie w bazie. — af6604e
- [x] 3.2 `npm run test:catalog:integration` sprawdza zakup powstały podczas pobierania stron przez S-05, awarię odczytu katalogu bez wyczyszczenia snapshotów oraz zachowanie blokady rewizji, granicy dnia i aktualności CPI. Przechodzą także `npm run test:bonds`, `npm run test:bonds:workerd`, `npm run test:purchases:unit`, `npm run test:portfolio-ui` i `npm run verify:cloudflare`. — af6604e

#### Manual

- [x] 3.3 Właściciel dodaje zakup historyczny i zakup z nowej emisji. Potwierdza ręczne stawki dla historycznej pozycji, edytowalne wartości domyślne dla nowej i zachowanie zapisanych stawek przy otwarciu edycji.

### Phase 4: Próba preview i przełączenie

#### Automated

- [x] 4.1 Odczyt konfiguracji i trwałego rejestru potwierdza rzeczywiste uruchomienie katalogu przez cron w preview, wyniki pobrań z oficjalnych źródeł oraz brak publicznego wyzwalacza. Po przywróceniu ustawień katalogowy harmonogram jest pusty, a dostępy użyte wyłącznie do próby są usunięte. — 6d41418
- [x] 4.2 Na odizolowanym preview potwierdzono wdrożenie zgodnych wersji aplikacji i Workera S-05 przed publikacją próbnej emisji, zakup oraz dzienną wycenę dla tej pozycji i poprawny odczyt po próbie rollbacku do zgodnej pary. — 6d41418

#### Manual

- [x] 4.3 Właściciel potwierdza przebieg od wyboru emisji obecnej wyłącznie w bazie do zgodnej wyceny w widoku i w dziennym zadaniu, a także czytelność instrukcji odzyskiwania bez kasowania zakupów.

Odbiór ręczny punktów 2.3, 3.3 i 4.3 potwierdzony przez właściciela 22 listopada 2026.
