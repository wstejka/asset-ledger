# F-01: Weryfikacja przypadków odniesienia

Data przygotowania materiału publicznego: 2026-11-19. Zestaw obejmuje 36 przypadków wyceny i 12 przypadków wyboru daty Europe/Warsaw. Źródłem reguł pozostaje [rejestr zasad](../../../docs/reference/bond-calculation-rules.md). Zapis wykonania faz i odbioru znajduje się wyłącznie w `## Progress` planu.

## Publiczne dowody liczbowe

Każdy przypadek ma identyfikatory źródeł, lokalizator i opis wyprowadzenia w `evidence`. `official-table` oznacza odczyt konkretnej komórki oficjalnej tabeli, a `synthetic-derived` niezależnie wyprowadzony przykład z jawnymi założeniami. Nie są to pomiary z konta właściciela w PKO.

- EDO0234, okres 1: zakup 2024-02-01, 6,80%, rzeczywisty okres 366 dni. Tabela potwierdza zero w dniu zakupu, 0,02 PLN po jednym dniu, 0,52 PLN na 29 lutego, 0,54 PLN na 1 marca oraz 6,80 PLN na pierwszą rocznicę. Źródło: `mf-table-edo0234-p1`.
- ROS0230, okres 1: zakup 2024-02-01, 6,75%. Tabela potwierdza odpowiednio 0,00, 0,02, 0,52 i 0,53 PLN oraz 6,75 PLN na pierwszą rocznicę. Dnia 2024-08-02 po 183 z 366 dni odsetki wynoszą dokładnie 3,375 PLN przed zaokrągleniem, tabela podaje 3,38 PLN. Źródło `mf-table-ros0230-p1`, tabela 20233 z 2024-01-29; sprawdzono tekst i obraz strony.
- ROD0236, okres 1: zakup 2024-02-01, 7,05%. Tabela potwierdza odpowiednio 0,00, 0,02, 0,54 i 0,56 PLN oraz 7,05 PLN na pierwszą rocznicę. Dnia 2024-08-02: `7.05 × 183 / 366 = 3.525` PLN, a tabela podaje 3,53 PLN. Ten przypadek odróżnia half-up od half-even, które dałoby 3,52 PLN. Źródło `mf-table-rod0236-p1`, tabela 20231 z 2024-01-29; sprawdzono tekst i obraz strony.
- EDO0333: dokładne 3,625 PLN na 2023-08-31 daje tabelaryczne 3,63 PLN. Przypadek odróżnia half-up od half-even. Źródło `mf-table-edo0333-p1`.
- EDO0425, drugi okres: `102.5 × (1 + 0.015 × 146 / 365) − 100 = 3.115` PLN na 2016-08-25, tabela podaje 3,12 PLN. Dane CPI za luty 2016, indeks 99,2, opublikowano 2016-03-15. Oddzielono miesiąc danych od publikacji, a ujemny składnik inflacyjny ograniczono do zera. Źródła `mf-table-edo0425-p2` i `gus-cpi-feb2016-publication`.
- EDO1124, trzeci okres: tabela dla zakupu 2014-11-01 podaje 4,55 PLN na 2016-11-03. Zgodnie z przypisem przesunięto oba dni o 14: wejście aplikacji to zakup 2014-11-15 i wycena 2016-11-17. Pozostaje okres 365-dniowy i dwa upłynięte dni. `104.545 × (1 + 0.015 × 2 / 365) − 100 = 4.5535927397…`, czyli 4,55 PLN. Przedwczesne zaokrąglenie podstawy do 104,55 dałoby 4,56 PLN. Źródło `mf-table-edo1124-p3`. W JSON nie ma zakupu sprzed granicy 2014-11-15.

Publikacje GUS dla rzeczywistych obserwacji mają daty odczytane z artykułów, nie założenie stałego piętnastego dnia: wrzesień 2015 opublikowano 2015-10-15, luty 2016 dnia 2016-03-15, a wrzesień 2016 dnia 2016-10-11. Wartości indeksów 99,2, 99,2 i 99,5 są zgodne z historycznym CSV GUS. Rejestr źródeł uzupełniono także o tabele ROS/ROD i datowane publikacje GUS; późniejszą kontrolę styczniowych rewizji opisano poniżej.

## Pokrycie przykładami syntetycznymi

- Przed i na drugiej rocznicy EDO1124 oraz po niej sprawdzamy zamknięcie okresu, kapitalizację i zachowanie precyzji pośredniej. Opisy podają daty początku i końca okresów, ACT oraz liczbę upłyniętych dni.
- Stopy 7,249998% i 7,250002% dają przy połowie roku odpowiednio 3,624999 i 3,625001 PLN. Są to celowo zmienione dane wejściowe, nie historyczne stopy emisji. Przypadki sąsiadują z dokładnym remisem i oczekują odpowiednio 3,62 oraz 3,63 PLN.
- Trzy sztuki z zaokrąglonym wynikiem 3,63 PLN na sztukę dają 10,89 PLN odsetek; błędne zaokrąglenie dopiero zbiorczego 10,875 PLN dałoby 10,88 PLN.
- Dodatni i zerowy CPI to jawne scenariusze ze sztucznymi indeksami 102,0 oraz 100,0. Rzeczywista deflacja ma odrębne przykłady oparte na indeksie 99,2. Brak CPI oczekuje `unavailable` i `null`, a nie zerowych odsetek.
- Koniec EDO1124 na 2024-11-15 i dzień po nim sprawdzamy na kontrolowanym profilu: pierwszy rok 3%, marża 2%, dziewięć późniejszych indeksów 100,0. Wartość końcowa `100 × 1.03 × 1.02^9 = 123.094534568098023936` po HALF_UP wynosi 123,09 PLN, czyli 23,09 PLN odsetek w obu datach. Ostatni okres 2023-11-15…2024-11-15 ma 366 dni. Błędne przedłużenie go do 367 dni daje po zaokrągleniu 123,10 PLN, czyli 23,10 PLN odsetek. Przypadek dnia po wykupie wykrywa więc ten błąd. Nie jest to historyczna wycena EDO1124; indeksy i daty publikacji pozostają jawnymi założeniami syntetycznymi.

Obserwacja CPI z `synthetic: true` jest dopuszczona wyłącznie w `synthetic-derived`. Jej `sourceId` wskazuje list wspierający zastosowaną regułę, a nie publikację rzekomo zawierającą wymyśloną wartość. To jawne rozróżnienie dotyczy wejść testowych, nie kontraktu produkcyjnego importera GUS. Rzeczywiste obserwacje wskazują rzeczywisty artykuł GUS. Nie wolno zamieniać tych dwóch rodzajów danych przy późniejszym wykorzystaniu zestawu.

29 lutego występuje jako data wyceny. Zakupy 29 lutego są poza zweryfikowanymi oknami sprzedaży i nie są wprowadzane do zestawu jako poprawne zakupy. Syntetyczne scenariusze nadal korzystają z rzeczywistych identyfikatorów emisji i dopuszczalnych dat zakupu.

## Wybór daty w Warszawie

Dwanaście przypadków `dateSelectionCases` ma ręcznie określone oczekiwane daty na podstawie reguł strefy, niezależnie od przyszłej funkcji aplikacji. Źródło techniczne: [IANA tzdb, plik europe](https://data.iana.org/time-zones/tzdb/europe), wpis `Europe/Warsaw` i reguły `EU` stosowane po 1988 roku. Warszawa ma standardowy offset +01:00, latem +02:00; reguły EU przełączają czas o 01:00 UTC ostatniej niedzieli marca i października.

- Zimą 2024-01-14 o 22:59:59 UTC jest jeszcze 14 stycznia lokalnie, o 23:00 UTC zaczyna się 15 stycznia.
- Latem 2024-07-14 o 21:59:59 UTC jest jeszcze 14 lipca lokalnie, o 22:00 UTC zaczyna się 15 lipca.
- Zmiana marcowa 2024-03-31 o 01:00 UTC przesuwa lokalną godzinę z 01:59:59 na 03:00, bez zmiany daty.
- Zmiana październikowa 2024-10-27 o 01:00 UTC cofa lokalną godzinę z 02:59:59 na 02:00, bez zmiany daty. Chwile 00:30 i 01:30 UTC to dwa różne wystąpienia lokalnej godziny 02:30.
- Na granicy roku 2024-12-31 o 22:59:59 UTC nadal jest lokalny 31 grudnia, o 23:00 UTC zaczyna się 2025-01-01.

Tagi `before-boundary` i `after-boundary` nazywają stronę granicy; każdy przypadek ma dokładnie jeden z nich. Walidator kontroluje format i pokrycie, ale nie dowodzi poprawności powyższych oczekiwanych dat. S-01 użyje tych wejść przeciw rzeczywistej funkcji i w workerd. Przypadki wyceny z samymi datami dotyczą liczenia dni kalendarzowych przez zmianę czasu, a nie przeliczania chwil UTC.

## Walidator i odtwarzanie kontroli

`npm run validate:bond-references` odczytuje JSON i trzy tabele Markdown: źródła, grupy reguł oraz inwentaryzację emisji. Nie korzysta z sieci, bazy, sekretów ani zegara bieżącego. Odrzuca między innymi brak wymaganych pól, duplikaty ID, nieistniejące daty, niewłaściwe jednostki i formaty, zakup poza granicą obsługi lub oknem emisji, nieznane źródła i grupy, niespójny kapitał nominalny, pomieszanie zera z niedostępnością oraz niepełne deklarowane pokrycie. Kwoty kapitału sprawdza w całkowitych groszach z BigInt. Nie liczy oczekiwanych odsetek.

Do kontroli negatywnych można użyć tymczasowych kopii poza repozytorium: `node scripts/validate-bond-reference-cases.mjs /absolute/path/cases.json /absolute/path/rules.md`. Moduł eksportuje również `validateReferenceData(data, rulesMarkdown)` do niezależnych, lokalnych kontroli mutacyjnych. Dodatkowy framework nie jest potrzebny. Zmiana kolejności kolumn lub wyrównania Markdowna nie zmienia kontraktu odczytu; escapowane pionowe kreski w komórkach są obsługiwane.

Kontrole wykonane przez agenta nadrzędnego 2026-11-19:

- `npm run validate:bond-references`: PASS, 36 przypadków wyceny, 12 przypadków daty i 3 grupy.
- `npx --no-install eslint scripts/validate-bond-reference-cases.mjs`: PASS po dodaniu jawnego importu `URL` z `node:url`; pierwsza próba wskazała dwa błędy `no-undef`.
- Prettier dla JSON-a, walidatora, `package.json`, tego raportu i rejestru zasad: PASS.
- Osiemnaście niezależnych kontroli mutacyjnych i parsera w skrypcie tymczasowym poza repozytorium: PASS. Obejmują duplikat ID, błędną datę, brak źródła, nieznaną grupę, usuniętą kategorię pokrycia, zero zamiast `null`, niespójny lub liczbowy kapitał, duplikat między tablicami, niepoprawną chwilę UTC, inną strefę, oba oznaczenia strony granicy naraz, syntetyczny CPI opisany jako oficjalny oraz escapowaną pionową kreskę w komórce rejestru. Dodatkowe kontrole obejmują usunięcie przypadku wersji publikacji CPI, przekroczenie zakresu SQL integer, zbyt krótki separator tabeli oraz poprawny odczyt po zamianie kolejności kolumn.
- Niezależna kontrola na dokładnych ułamkach: zgodne wszystkie 35 dostępnych wyników wyceny; osobno potwierdzono `null` dla brakującego CPI. Kontrola używa jawnych wyprowadzeń dla tych konkretnych scenariuszy, nie nowego produkcyjnego silnika jako źródła oczekiwań.
- Dwanaście oczekiwanych dat sprawdzono niezależnie za pomocą Python `zoneinfo`: PASS.
- `ASTRO_TELEMETRY_DISABLED=1 npm run verify:cloudflare`: PASS, lint i diagnostyka Astro bez błędów, wszystkie 12 istniejących testów przeszły.

Walidacja formatu, kontrole publicznych przykładów i testy repozytorium są oddzielne od opisanego niżej porównania prywatnych danych PKO. Faza 2 nie dodaje testów produkcyjnego algorytmu; nie istnieje on jeszcze. Celowe uszkodzenia danych wejściowych sprawdzono lokalnymi kontrolami mutacyjnymi, bez pozostawienia tych uszkodzeń w plikach zestawu.

## Wersja publikacji CPI

Dodatkowa kontrola ujawniła konieczność użycia odczytu ogłoszonego przy ustalaniu okresu, a nie późniejszej korekty tego samego miesiąca w bieżącym CSV. To zastosowanie istniejącej zasady miesiąca publikacji i niezmienności ogłoszonej stopy. Dla marca potrzebny jest odczyt styczniowy opublikowany w lutym. Pięć takich pierwotnych publikacji GUS z lat 2022–2026 i oficjalna stopa okresu 6 w tabeli `mf-table-rod0333-p6` potwierdzają tę różnicę. Szczegóły oraz ograniczenie dla przyszłego zasilania historii S-01/S-05 zapisano w D8 rejestru zasad.

Dodano publiczny, hipotetyczny przypadek `rod0336-original-january-publication`, niezależny od danych właściciela. Dla pierwszej stopy 7,05%, marży 2,00% i styczniowego indeksu 105,3 opublikowanego 2025-02-14 drugi okres ma stopę 7,3%. Po 100 z 365 dni wartość jednej obligacji wynosi dokładnie `107.05 × (1 + 0.073 × 100/365) = 109.191`, co daje 9,19 PLN odsetek. Użycie skorygowanego indeksu 104,9 dałoby 9,07 PLN. Obserwacja wskazuje pierwotną publikację, a opis wyprowadzenia wyraźnie rozróżnia obie wersje. Walidator wymaga kategorii `publication-vintage`.

## Porównanie z PKO

Dnia 2026-11-19 wykonano dwie kontrole na danych przekazanych przez właściciela w prywatnym pliku poza repozytorium. Datę odniesienia 2026-11-19 i dzienny charakter wyceny przyjęto zgodnie z deklaracją właściciela, bez wymagania godziny odczytu. Szczegółowe wyprowadzenia, źródła poszczególnych stóp oraz kwoty są zapisane wyłącznie w prywatnym raporcie poza projektem.

Kapitał porównano jako nominał 100 PLN razy liczba sztuk z wartością nominalną PKO. Odsetki odniesienia wyznaczono jako różnicę dostarczonych pól „Wartość obligacji Aktualna” i „Wartość obligacji Nominalna”. Zastosowano dokładne ułamki, roczną kapitalizację bez pośredniego zaokrąglenia, faktyczną liczbę dni okresu, wyłączenie dnia wyceny i zaokrąglenie końcowej wartości jednej obligacji HALF_UP przed mnożeniem przez liczbę sztuk. Dla okresów indeksowanych odczyty pochodzą z publikacji GUS właściwych dla momentu ustalania stopy; późniejsze rewizje nie nadpisują tych wartości. Nie używano przyszłego produkcyjnego silnika jako źródła wyniku.

| Identyfikator kontroli | Kapitał | Odsetki | Porównywalność                                              |
| ---------------------- | ------- | ------- | ----------------------------------------------------------- |
| pko-check-01           | PASS    | PASS    | Potwierdzona liczbowo dla zadeklarowanej daty i kwot brutto |
| pko-check-02           | PASS    | PASS    | Potwierdzona liczbowo dla zadeklarowanej daty i kwot brutto |

W obu kontrolach otrzymano dokładną zgodność po zaokrągleniu do groszy, osobno dla kapitału i odsetek. Wyniki spełniają tolerancję najwyżej 0,1% względem niezerowego odniesienia. Regułę dokładnego zera dla zerowego odniesienia zachowano; nie twierdzimy, że prywatne przykłady obejmowały taki przypadek. Te dwie kontrole wraz z oficjalnymi tabelami wszystkich trzech grup i przypadkami syntetycznymi stanowią materiał do odbioru; nie są dowodem każdej możliwej wartości całego przyszłego silnika.

Do repozytorium nie przeniesiono danych zakupów właściciela ani powiązania kontroli z jego emisjami, datami, liczbą sztuk lub kwotami. Identyfikatory emisji występujące w rejestrze i publicznych tabelach opisują źródła. Nie zapisano zrzutów konta ani ścieżek do materiałów właściciela. Nie kopiowano tych danych do issue lub commitów. Właściciel odebrał fazę 2 dnia 2026-11-19: potwierdził wyniki porównania PKO, wystarczalność dowodów i brak prywatnych danych w staged diff. Punkt 2.4 planu oznaczono jako spełniony. Odbiór obejmuje udokumentowane wymaganie zachowania wersji publikacji CPI właściwej przy ustalaniu okresu.

## Mapowanie pięciu kryteriów issue #1

Poniższe dowody służą końcowemu odbiorowi [issue #1](https://github.com/wstejka/asset-ledger/issues/1). Wyniki kontroli pochodzą z faz 1–2, opisanych wyżej; nie są deklaracją testów przyszłego silnika. Zapis wykonania i ręcznego odbioru fazy 3 pozostaje wyłącznie w `## Progress` [planu](plan.md).

1. Potwierdzenie inflacji, kapitalizacji, deflacji, dni i zaokrągleń dla ROS, EDO i ROD. [Calculation rules](../../../docs/reference/bond-calculation-rules.md#calculation-rules) podaje reguły i wyprowadzenia, a `Scope and coverage` przypisuje 389 emisji do grup `edo-annual-capitalized-10`, `ros-annual-capitalized-6` i `rod-annual-capitalized-12`. Kontrola klauzul i reprezentatywnych wzorów jest opisana jawnie, bez deklaracji ręcznego sprawdzenia każdej grafiki. Tabele `mf-table-edo0234-p1`, `mf-table-ros0230-p1` i `mf-table-rod0236-p1` potwierdzają dzienny przyrost wszystkich grup. EDO1124 potwierdza pełną precyzję między latami, a EDO0425 deflacyjną podłogę. Kontrole liczbowe i walidacja 36 przypadków opisane wyżej mają wynik PASS.
2. Przypadki graniczne. [Zestaw JSON v1](../../../docs/reference/bond-calculation-cases.json) obejmuje zakup dziś, pierwszy dzień, rocznicę i sąsiednie dni, 365/366 dni, wycenę 29 lutego, koniec emisji i dzień po nim, dokładnie pół grosza i wartości sąsiednie oraz zaokrąglenie przed mnożeniem sztuk. Przykładowe ID to `edo0234-purchase-day`, `edo0234-leap-day`, `edo1124-before-second-anniversary`, `edo1124-second-anniversary`, `edo1124-day-after-second-anniversary`, `edo1124-synthetic-maturity`, `edo1124-synthetic-after-maturity`, `edo0333-exact-half`, `rod0236-exact-half` i `edo0333-three-bonds-half`. Oficjalne tabele rozstrzygają HALF_UP, także względem half-even. Granice UTC mają osobne 12 `dateSelectionCases`, sprawdzone niezależnie przez `zoneinfo`. D4 wyjaśnia brak dopuszczalnego zakupu 29 lutego w zinwentaryzowanych oknach sprzedaży. Przykłady syntetyczne są oznaczone i nie udają historycznej oferty lub pomiaru PKO.
3. Najwcześniejszy odczyt inflacji. [Inflation coverage](../../../docs/reference/bond-calculation-rules.md#inflation-coverage) wyprowadza **2015-09** z zakupu EDO1124 dnia 2014-11-15, pierwszego indeksowanego okresu od 2015-11-15 i publikacji `gus-cpi-sep2015-publication` z 2015-10-15. Odczyt 99,2 jest wymagany mimo zerowego składnika inflacji po zastosowaniu podłogi. Potwierdzono niepuste wartości miesięczne od 2015-09 do 2026-09 w odczytanym CSV. D8 dodatkowo wymaga historycznie właściwych wersji publikacji, których nie zastępuje aktualny CSV.
4. Osobne odniesienia kapitału i odsetek względem PKO. Sekcja [Porównanie z PKO](#porównanie-z-pko) opisuje znaczenie kwot, datę, metodę i dwie anonimowe kontrole z PASS dla kapitału i odsetek osobno, z dokładną zgodnością do grosza. Zachowano tolerancję najwyżej 0,1% dla niezerowego odniesienia i dokładne zero przy zerowym. Publiczne przypadki zakupu dziś dostarczają zerowych oczekiwań; nie twierdzimy, że prywatne kontrole PKO obejmowały zero. Prywatne materiały i szczegółowe kwoty pozostają poza repozytorium.
5. Odpowiedzi na pytania 1–2 i prywatność. [PRD](../../foundation/prd.md#open-questions) i [roadmapa](../../foundation/roadmap.md#open-roadmap-questions) zachowują numery pytań i zapisują odpowiedzi z dowodami. Pytanie 3 roadmapy o limit 24 godzin pozostaje otwarte. Rejestr źródeł i publiczne scenariusze nie zawierają prywatnego portfela. Odbiór fazy 2 potwierdził brak danych zakupów i kwot właściciela w staged diff; końcowy przegląd dokumentacji należy do odbioru fazy 3.

## Rozstrzygnięcia i ograniczenia materiału

D1 rozstrzyga HALF_UP na podstawie tabel, a dowody ROS/ROD i porównanie PKO z fazy 2 uzupełniają zakres wymagany w D2. D3 zachowuje zaakceptowane ograniczenie EDO1125 do pełnego tekstu oficjalnego listu odczytanego w cache, bez deklaracji pobranego PDF lub jego odcisku. Odzyskanie działającego oficjalnego pliku poprawiłoby odtwarzalność; nie ukrywamy tego ograniczenia. D4 rozdziela wycenę 29 lutego od niepotwierdzonego zakupu w tym dniu. D5 dokumentuje zakres wcześniejszego odbioru.

W D6 właściciel 2026-11-19 zaakceptował interpretację pojedynczego znaku dodawania w ROS1022 jako literówki i zachowanie mnożenia zgodnego z opisem kapitalizacji oraz załącznikiem 2. Nie jest to oficjalna errata emitenta ani zmiana wzoru PRD. D7 wyjaśnia zapis końca sprzedaży EDO0728 przez jednoznaczną oficjalną ofertę. D8 i przyjęty w fazie 2 wymóg zachowania wersji publikacji CPI mają publiczną regresję `rod0336-original-january-publication`; skorygowany CSV daje w tym scenariuszu inny wynik niż właściwa pierwotna publikacja. Szczegóły i źródła pozostają w [Discrepancies](../../../docs/reference/bond-calculation-rules.md#discrepancies).

Materiał nie pozostawia nierozstrzygniętej reguły obliczeń dla zbadanych trzech grup. Jawne ograniczenie reprodukowalności EDO1125 i zakres reprezentatywnych kontroli nie znikają przez poprawny format JSON. Nowy brak źródła lub sprzeczność wymagająca korekty PRD musi zostać udokumentowana i rozstrzygnięta przez właściciela przed odbiorem odpowiadającej reguły. Ostatecznej oceny wystarczalności pięciu kryteriów dokonuje właściciel w ręcznym odbiorze fazy 3.

## Przekazanie do S-01

Wejściem jest [rejestr kontraktów](../../../docs/reference/contract-surfaces.md#bond-calculation-reference-contract), [dokument zasad](../../../docs/reference/bond-calculation-rules.md) oraz [JSON v1](../../../docs/reference/bond-calculation-cases.json). Kapitał oznacza nominał `100 PLN × quantity`; odsetki oznaczają cały zgromadzony wynik brutto, łącznie z kapitalizowanymi odsetkami. `available` z `0.00` różni się od `unavailable` z `null`, a brak CPI nie pozbawia informacji o kapitale.

S-01 ma zastosować 36 przypadków przeciw rzeczywistemu silnikowi, 12 przypadków daty przeciw rzeczywistej konwersji UTC na dzień Europe/Warsaw i sprawdzić oba rodzaje również w workerd. Przy zasilaniu historii od CPI 2015-09 musi zachować źródło i wersję publikacji użytej do ustalenia rocznej stopy. S-05 przejmie tę samą regułę przy automatycznej aktualizacji przez `asset-ledger-jobs`. Publiczny JSON jest trwałym zestawem odniesienia, nie źródłem cyklicznie pobieranych danych produkcyjnych. F-01 nie implementuje silnika, zasilania ani harmonogramu.

Walidator kontraktu nie zastępuje tych testów ani odbioru produktu według PKO. Po końcowym potwierdzeniu właściciela obowiązuje proces [zamykania issues](../../../docs/github-workflow.md#zamykanie-issues): zakończenie i archiwizacja osobnym `/10x-archive`, następnie `done` w roadmapie, przeliczenie gotowości S-01 i synchronizacja GitHuba. Do tego czasu F-01 pozostaje `in-progress`, a issue otwarte; odnośniki commitów mają postać `Refs #1` bez automatycznego zamykania.
