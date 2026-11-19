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
- Koniec EDO1124 na 2024-11-15 i dzień po nim sprawdzamy na kontrolowanym profilu: pierwszy rok 3%, marża 0%, dziewięć późniejszych indeksów 100,0. Wynik końcowy to `100 × 1.03 × 1^9 − 100 = 3.00` PLN w obu datach. Nie jest to historyczna wycena EDO1124. Wszystkie te indeksy i daty publikacji są założeniami scenariusza. Nie tworzymy fikcyjnej przyszłej historii ROD.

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

Do repozytorium nie przeniesiono danych zakupów właściciela ani powiązania kontroli z jego emisjami, datami, liczbą sztuk lub kwotami. Identyfikatory emisji występujące w rejestrze i publicznych tabelach opisują źródła. Nie zapisano zrzutów konta ani ścieżek do materiałów właściciela. Nie kopiowano tych danych do issue lub commitów. Właściciel odebrał fazę 2 dnia 2026-11-19: potwierdził wyniki porównania PKO, wystarczalność dowodów i brak prywatnych danych w staged diff. Punkt 2.4 planu oznaczono jako spełniony. Odbiór obejmuje udokumentowane wymaganie zachowania wersji publikacji CPI właściwej przy ustalaniu okresu. Faza 3 pozostaje do realizacji.
