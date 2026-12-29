# Aktualność CPI — Implementation Plan

## Overview

Faza 1 strategii testowej AssetLedger obejmuje ryzyko #1 (opóźnienie po zmianie nazwy CSV) i #4 (utrata poprawnych danych lub pomylenie braku odsetek z zerem). Poniższe trzy etapy dotyczą tej jednej zmiany.

## Current State Analysis

Worker rozpoznaje sufiksy liczbowe. Obecny test sprawdza zwykły URL i miesiąc. W integracji awaria 503 ustępuje przed odczytem aplikacji. Przy standardowej bazie z CPI do października 2026 przebieg kończy się potwierdzeniem istniejącej wersji. Brakuje dowodu, że po konflikcie użytkownik widzi ostrzeżenie i że po odzyskaniu działania faktycznie aktywowano nowy zbiór.

## Desired End State

Lokalne testy wykrywają błędny wybór publikacji, podmianę historii, utratę ostrzeżenia i zamianę braku na zero. Raport czasu wskazuje, kiedy przekroczono 24 h. Poprawne wykrycie przekroczenia spełnia kryterium testowe. Wymaganie produktu pozostaje w mocy, a S-06 pozostaje zablokowane.

### Key Discoveries:

- `workers/jobs/gus.ts:116–132,189–218` rozdziela wybór URL, porównanie i utworzenie zbioru. `scripts/inflation-source.mjs:211–229,257–293` chroni historię i filtruje serię.
- `scripts/test-portfolio-jobs.mjs:174–205,266–305` dopuszcza dwa końce historii. Gałąź październikowa nie dowodzi aktywacji.
- `src/lib/services/purchases.ts:157–205` przelicza listę, dlatego GET nie potwierdza zapisu. `scripts/fixtures/purchase-valuation.mjs:26–65` rozdziela zegary zapisu i odczytu.
- `supabase/migrations/20261121125307_cpi_publications_and_job_runs.sql:244–262` odmawia kolejnego przydziału po sukcesie tego samego dnia warszawskiego.

## What We're NOT Doing

Bez zmian kodu produkcyjnego, schematu, rzeczywistych danych, częstotliwości, gwarancji 24 h i zasad D8. Bez połączeń z GUS, preview i produkcją, konfiguracji CI, monitoringu S-08, testów przeglądarkowych i porównań z PKO. Ujawnioną wadę opisać osobno wraz z przypadkiem odtwarzającym. Nie osłabiać kryteriów.

## Implementation Approach

Najtańszy sygnał daje kontrakt na zapisanych odpowiedziach. Koszt workerd i Supabase ponosimy dla zachowania danych, publikacji i spójności widoków. Wykorzystujemy istniejące polecenia z `package.json:33–39`. Po automatycznej weryfikacji każdego etapu zatrzymać się do ręcznego odbioru.

## Critical Implementation Details

Stan awarii odczytać przed ponowieniem. Ustawić czas GET i SSR na dzień błędu, aby ostrzeżenia o pominiętym przebiegu nie pomylić z błędem źródła. SQL weryfikuje prawdziwy dzień warszawski przy publikacji (`supabase/migrations/20261121153000_guard_valuation_freshness.sql:61–90`). Symulowany zegar odczytu nie może zastępować tej kontroli.

## Phase 1: Kontrakt GUS i czas

### Overview

Sprawdzić dane przekazywane do wyceny i moment ich zastosowania.

### Changes Required:

#### 1. Nazwa pliku i wiarygodność publikacji

**File** `scripts/fixtures/portfolio-jobs-gus.ts`, `scripts/portfolio-jobs-gus.test.mjs`

**Intent** Rozszerzyć istniejący test `checkGus` o warianty tej samej publikacji z kontrolowanym transportem. Nieznany URL ma kończyć próbę błędem.

**Contract** Dla historii do 2026-09 osobno podać zwykły URL i `_2.csv`. Sprawdzić pobrany adres, polską serię ogółem r/r, miesiąc 2026-10, publikację 2026-11-13, indeks 103,5 i przypisanie do 2026-12. Porównać pola biznesowe, ponieważ czas pobrania wpływa na skrót. Powtórzenie URL jest dopuszczalne. Oba różne adresy naraz lub brak pasującego adresu oznaczają odmowę przed pobraniem CSV.

- Przy odpowiedzi 200 odrzucić brak wymaganej serii lub miesiąca, pustą wartość i duplikat miesiąca. Zachować istniejące próby błędów transportu.
- Dla nowego miesiąca z komunikatem 103,5 i CSV 103,6 przyjąć 103,5, zalogować rozbieżność z miesiącem i nie sygnalizować użytkownikowi awarii. Sprawdzić również zgodność 103,50 z 103,5 po normalizacji.
- Rewizja tabeli nie zmienia ustalonej stopy. Zmieniony indeks datowanego komunikatu już zapisanego lub inna tożsamość publikacji dla tego miesiąca wymagają odrzucenia. Zachować oryginalną obserwację i jej źródło.

#### 2. Czas od publikacji do odczytu

**File** `scripts/portfolio-jobs-freshness.test.mjs` (nowy), wzorzec w `scripts/portfolio-jobs-monitor.test.mjs:191–193`

**Intent** Prześledzić kontrolowane zdarzenia przez istniejący handler z podstawionym zegarem i odpowiedziami RPC. Samo odejmowanie stałych nie wykryje przedwczesnego uznania sukcesu.

**Contract** Oprzeć scenariusz na harmonogramie preview z `workers/jobs/wrangler.jsonc:22`. Początek to syntetyczna chwila publikacji. Koniec to pierwszy potwierdzony odczyt nowej wersji wraz ze zgodnymi wycenami po udanym zapisie. Akceptacja źródła, nieudany zapis, odczyt starej wersji lub brak przebiegu nie kończą pomiaru. Raportować brak potwierdzenia aż do odczytu. Dla czasu oczekiwania powyżej limitu wykazać przekroczenie również bez sukcesu.

Przy sprawdzeniu o 02:00:00 UTC i publikacji sekundę później do kolejnego startu mija 23 h 59 min 59 s. Odczyt sekundę po tym starcie daje dokładnie 24 h i mieści się w limicie. Sekundę później limit jest przekroczony. Po pominięciu startu do następnego mija 47 h 59 min 59 s. Oddzielić czas do startu od wyniku po zapisie. Ten model nie potwierdza produkcyjnego czasu publikacji.

### Success Criteria:

#### Automated Verification:

- `npm run test:portfolio-jobs:unit` potwierdza równoważność nazw, rozbieżność 103,5/103,6, ochronę historii i odrzucenie wadliwych wejść.
- Ta sama komenda sprawdza widoczność wersji, próg 24 h i przekroczenie po pominięciu przebiegu bez sieci i oczekiwania.

#### Manual Verification:

- Potwierdzić na wynikach, że symulacja rozróżnia czas sprawdzenia i zastosowania oraz pozostawia blokadę S-06.

## Phase 2: Lokalna integracja

### Overview

Powiązać błędną publikację, odzyskanie działania i brak potrzebnego indeksu z obserwacjami w bazie oraz w aplikacji.

### Changes Required:

#### 1. Stan początkowy i kolejność prób

**File** `scripts/test-portfolio-jobs.mjs`, `scripts/fixtures/portfolio-jobs-worker.ts`, `scripts/fixtures/portfolio-jobs-gus.ts`

**Intent** Wydzielić powtarzalny wariant aktywacji. Zachować dotychczasowe próby 503, przerwanego strumienia, braku zmiany, konfliktu edycji i ponowienia zapisu.

**Contract** W odrębnej, pustej instancji testowej przygotować historię do września 2026 z odpowiadającymi jej powiązaniami i prawidłową wersją przed pierwszym importem. Użyć testowej kopii zasilenia i rzeczywistej funkcji importu. Nie skracać aktywnej historii ani nie edytować migracji repozytorium. Zachować oddzielny przebieg z domyślną historią do października. Polecenie lokalne ma objąć oba warianty po kolejnym przygotowaniu izolowanego środowiska. Brak dowodu aktywacji uniemożliwia odbiór.

- Zapisać stan odniesienia zakupów, wycen, wersji i czasu sprawdzenia. Podać konflikt datowanego komunikatu dla września z poprawną strukturalnie tabelą. Przy odrzuceniu przed rejestracją kontroli sprawdzić `invalid_source` w wyniku workera, `failed` w RPC, niezmienioną treść, wersję, czas sprawdzenia i zapisane wyceny.
- Przed ponowieniem wywołać aplikację w trybie odczytu. Po tym odczycie ponowić próbę z poprawnym październikowym komunikatem i nazwą `_2.csv`. Sprawdzić `completed`, aktualizację czasu kontroli, nową wersję w zbiorze i wycenach, zachowanie rewizji zakupów i pierwotnych obserwacji. Dla domyślnego zasilenia oczekiwać niezmienionej wersji.
- Używać rzeczywistego workerd i RPC, lokalnego JWT zadania oraz syntetycznych kont. Zachować odmowę dla celu spoza `127.0.0.1:55421`, niepustej bazy i brakujących poświadczeń. Ograniczyć czas uruchamiania, działania i sprzątania również po nieudanym starcie.

#### 2. Dane użytkownika przed ponowieniem i po nim

**File** `scripts/purchase-integration-worker.mjs`, `scripts/fixtures/purchase-valuation.mjs`, `scripts/purchase-edit-http.mjs`, `scripts/portfolio-ui.test.mjs`

**Intent** Powiązać przyczynę w konkretnym wierszu z zapisem i sumą. Wykorzystać kontrolę rekordu i listy z `scripts/purchase-edit-http.mjs:156–193`.

**Contract** Przed ponowieniem GET i HTML dashboardu mają pokazać ostatnią zatwierdzoną wersję, wycenę dla dnia odczytu i komunikat o awarii z informacją o ostatnim zatwierdzonym CPI. Po odzyskaniu sprawdzić zanik ostrzeżenia o awarii w tym samym dniu. Osobno sprawdzić brak potwierdzenia źródła przy wieku co najmniej 24 h. Nie mylić tego progu z opóźnieniem publikacji.

W odrębnym odczycie po aktywacji użyć daty 2027-01-12 i EDO0136 kupionej 2026-01-09. Przy historii do października brakuje CPI za listopad dla styczniowego okresu. Dwie sztuki pozostawiają 200,00 PLN kapitału. W dniu rozpoczęcia okresu nowy indeks nie jest jeszcze potrzebny. Sprawdzić też datę po rozpoczęciu. Dla trwałego zapisu braku użyć rzeczywistego PATCH z kontrolowaną datą i aktualną wersją, zweryfikować rekord po operacji oraz ponowny GET. Zachować oddzielnie dotychczasowe zegary prób POST i ponowienia.

- W bazie i API potwierdzić `unavailable`, `missing_cpi` i odsetki null. W wierszu sprawdzić „Brak danych o inflacji”.
- Przy samych brakach oczekiwać sumy null i „Odsetki niedostępne”. Dodać pozycję z dostępnymi odsetkami. Potwierdzić pełny kapitał, sumę dostępnych odsetek wyliczoną niezależnie dla danych przykładu, licznik braków i „Wynik niepełny”. Porównać z dostępnym 0,00 PLN bez oznaczenia braku.
- Zależności testowe wstrzykiwać lokalnie. Brak pasującego miejsca wstrzyknięcia ma kończyć próbę błędem. Nie dodawać przełączników do API.

### Success Criteria:

#### Automated Verification:

- `npm run test:portfolio-jobs:local` potwierdza zachowanie danych i ostrzeżenie przed ponowieniem oraz aktywację innej wersji po sukcesie.
- Ten sam przebieg potwierdza zapis braku CPI, GET, przyczynę w wierszu, kapitał, częściową sumę i licznik oraz niedostępną sumę przy samych brakach.
- `npm run test:portfolio-ui`, `npm run test:purchases:unit` i `npm run lint` przechodzą, w tym rozróżnienie zera i braku oraz nadzór procesów.

#### Manual Verification:

- Sprawdzić w lokalnym HTML treść ostrzeżenia przy awarii i rozróżnienie wyniku niepełnego od niedostępnego po ponowieniu.

## Phase 3: Odbiór i §6.1

### Overview

Utrwalić sprawdzony sposób odtworzenia przypadków po zakończeniu integracji.

### Changes Required:

#### 1. Wzorzec publikacji GUS

**File** `context/foundation/test-plan.md`, §6.1 „Publikacja GUS”

**Intent** Zastąpić wpis tymczasowy krótkim przepisem, który kolejna osoba wykona na świeżym środowisku.

**Contract** Podać lokalizację, nazewnictwo, referencyjne przypadki i działające komendy. Opisać przygotowanie obu historii, wymagane nazwy zmiennych bez wartości sekretów, odtworzenie i sprzątanie jednorazowej bazy. Przypisać ryzykom #1 i #4 oczekiwane wyniki oraz granice symulacji. Zachować §1–§5 i pozostałe wpisy. Wskazać pytanie 3 roadmapy bez zmiany statusu S-06.

### Success Criteria:

#### Automated Verification:

- Po odtworzeniu jednorazowej bazy przechodzą `npm run test:portfolio-jobs:unit` i `npm run test:portfolio-jobs:local` według §6.1.
- `git diff --check` przechodzi, a zmiana w `context/foundation/test-plan.md` ogranicza się do §6.1.

#### Manual Verification:

- Porównać §6.1 z wynikami dla #1 i #4 oraz potwierdzić, że wykrycie przekroczenia pozostawia S-06 zablokowane.

## Testing Strategy

### Unit Tests:

Uruchomić kontrakty na zapisanych odpowiedziach i symulację z kontrolowanym czasem. Sprawdzać pola publikacji oraz skutek błędu. Nie wymagać zgodności całych logów ani identycznego czasu pobrania.

### Integration Tests:

Uruchomić warianty lokalne na oddzielnie przygotowanych danych. Zachować dowody stanu przed błędem, po błędzie i po odzyskaniu oraz wyniki dla niepełnego portfela. Odczyty opierać na prawdziwych handlerach, bez połączeń z zewnętrznymi usługami.

### Manual Testing Steps:

1. Odczytać czasy scenariuszy granicznych i potwierdzić rozróżnienie wyniku testu od spełnienia wymagania.
2. Porównać lokalny HTML z odpowiedzią API i stanem bazy dla tego samego zakupu i dnia. Sprawdzić treść bez porównań wizualnych.
3. Odtworzyć przypadki według §6.1 i potwierdzić, że przykład nowej wersji nie przechodzi ścieżką bez zmian.

## Performance Considerations

Bez rzeczywistego oczekiwania do kolejnego dnia. Utrzymać nadzór procesów z `scripts/test-portfolio-jobs.mjs:292–305`. Nie uruchamiać obu wariantów równolegle na tym samym porcie.

## Migration Notes

Bez migracji aplikacji. Przy wycofaniu usunąć zmiany testowe i wpis §6.1 z tej zmiany, przywracając poprzednią treść. Sprzątać wyłącznie instancję utworzoną na potrzeby testu.

## References

- [Research](research.md) i [zakres](change.md)
- [Plan testów](../../foundation/test-plan.md), [PRD](../../foundation/prd.md), [roadmapa](../../foundation/roadmap.md) i [lekcje](../../foundation/lessons.md)
- `src/lib/portfolio-summary.ts:9–51`, `src/components/portfolio/PortfolioSummary.tsx:48–85`, `src/components/portfolio/PurchaseList.tsx:23–25`
- Decyzje właściciela z 2026-12-28 dotyczące różnicy źródeł i odbioru symulacji.

## Progress

> Oznaczaj wykonane kroki i dopisuj ` — <commit sha>`. Zachowaj numery i tytuły.

### Phase 1: Kontrakt GUS i czas

#### Automated

- [x] 1.1 `npm run test:portfolio-jobs:unit` potwierdza równoważność nazw, rozbieżność 103,5/103,6, ochronę historii i odrzucenie wadliwych wejść. — 9bcf992
- [x] 1.2 Ta sama komenda sprawdza widoczność wersji, próg 24 h i przekroczenie po pominięciu przebiegu bez sieci i oczekiwania. — 9bcf992

#### Manual

- [x] 1.3 Potwierdzić na wynikach, że symulacja rozróżnia czas sprawdzenia i zastosowania oraz pozostawia blokadę S-06. — 9bcf992

### Phase 2: Lokalna integracja

#### Automated

- [x] 2.1 `npm run test:portfolio-jobs:local` potwierdza zachowanie danych i ostrzeżenie przed ponowieniem oraz aktywację innej wersji po sukcesie. — d30439a
- [x] 2.2 Ten sam przebieg potwierdza zapis braku CPI, GET, przyczynę w wierszu, kapitał, częściową sumę i licznik oraz niedostępną sumę przy samych brakach. — d30439a
- [x] 2.3 `npm run test:portfolio-ui`, `npm run test:purchases:unit` i `npm run lint` przechodzą, w tym rozróżnienie zera i braku oraz nadzór procesów. — d30439a

#### Manual

- [x] 2.4 Sprawdzić w lokalnym HTML treść ostrzeżenia przy awarii i rozróżnienie wyniku niepełnego od niedostępnego po ponowieniu. — d30439a

### Phase 3: Odbiór i §6.1

#### Automated

- [x] 3.1 Po odtworzeniu jednorazowej bazy przechodzą `npm run test:portfolio-jobs:unit` i `npm run test:portfolio-jobs:local` według §6.1. — 1e5db48
- [x] 3.2 `git diff --check` przechodzi, a zmiana w `context/foundation/test-plan.md` ogranicza się do §6.1. — 1e5db48

#### Manual

- [x] 3.3 Porównać §6.1 z wynikami dla #1 i #4 oraz potwierdzić, że wykrycie przekroczenia pozostawia S-06 zablokowane. — 1e5db48
